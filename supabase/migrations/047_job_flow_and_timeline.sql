-- 047: the technician's job flow, the SLA clock, and a timeline per job.
--
-- A job assigned to a technician is now "offered" until they accept it.
-- Accepting, setting off and arriving are recorded as timestamps rather than
-- new action_status values: the status enum is shared with client requests,
-- filters and the request sync (042), and adding values there would ripple
-- through all of them. Arrival reuses actual_start.
--
--   offered   assigned_to set, accepted_at null
--   accepted  accepted_at set
--   en route  en_route_at set
--   on site   actual_start set (status in_progress)
--
-- The SLA runs from requested_at: when the client asked, not when Fox
-- approved. Fox's copy of a client request takes the request's time.

-- ── Columns ──────────────────────────────────────────────────────────────
alter table public.actions
  add column if not exists requested_at timestamptz,
  add column if not exists accepted_at timestamptz,
  add column if not exists en_route_at timestamptz,
  add column if not exists declined_by uuid[] not null default '{}';

update public.actions set requested_at = created_at where requested_at is null;
alter table public.actions alter column requested_at set default now();
alter table public.actions alter column requested_at set not null;

-- Jobs already assigned before this existed were never "offered": treat
-- them as accepted so nobody has to accept work they are halfway through.
update public.actions
  set accepted_at = coalesce(actual_start, updated_at)
  where assigned_to is not null and accepted_at is null;

create or replace function public.set_requested_at_from_request()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.client_request_id is not null then
    select r.created_at into new.requested_at
    from public.actions r where r.id = new.client_request_id;
    new.requested_at := coalesce(new.requested_at, now());
  end if;
  return new;
end;
$$;

drop trigger if exists set_requested_at on public.actions;
create trigger set_requested_at
  before insert on public.actions
  for each row execute function public.set_requested_at_from_request();

-- A new assignee has not accepted yet; clearing the assignee clears the flow.
create or replace function public.reset_job_flow_on_reassign()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.assigned_to is distinct from old.assigned_to then
    new.accepted_at := null;
    new.en_route_at := null;
  end if;
  return new;
end;
$$;

drop trigger if exists reset_job_flow on public.actions;
create trigger reset_job_flow
  before update of assigned_to on public.actions
  for each row execute function public.reset_job_flow_on_reassign();

-- ── Timeline ─────────────────────────────────────────────────────────────
create table if not exists public.action_events (
  id uuid primary key default gen_random_uuid(),
  action_id uuid not null references public.actions(id) on delete cascade,
  kind text not null,
  note text,
  actor_id uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists idx_action_events_action on public.action_events(action_id, created_at);

alter table public.action_events enable row level security;

-- Whoever can read the job can read its timeline: the subquery goes through
-- the actions policies (org members, assigned technician, Fox staff).
drop policy if exists "Read events of readable jobs" on public.action_events;
create policy "Read events of readable jobs"
  on public.action_events for select
  using (exists (select 1 from public.actions a where a.id = action_id));

-- Events are written by the trigger below and the technician RPC only.

create or replace function public.log_action_events()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := auth.uid();
begin
  if tg_op = 'INSERT' then
    insert into public.action_events (action_id, kind, actor_id)
      values (new.id, 'created', actor);
    if new.assigned_to is not null then
      insert into public.action_events (action_id, kind, actor_id, note)
        values (new.id, 'assigned', actor, new.assigned_to::text);
    end if;
    return new;
  end if;

  if new.assigned_to is distinct from old.assigned_to then
    if new.assigned_to is null and actor = old.assigned_to then
      insert into public.action_events (action_id, kind, actor_id)
        values (new.id, 'declined', actor);
    elsif new.assigned_to is null then
      insert into public.action_events (action_id, kind, actor_id)
        values (new.id, 'unassigned', actor);
    else
      insert into public.action_events (action_id, kind, actor_id, note)
        values (new.id, 'assigned', actor, new.assigned_to::text);
    end if;
  end if;
  if new.accepted_at is not null and old.accepted_at is null then
    insert into public.action_events (action_id, kind, actor_id) values (new.id, 'accepted', actor);
  end if;
  if new.en_route_at is not null and old.en_route_at is null then
    insert into public.action_events (action_id, kind, actor_id) values (new.id, 'en_route', actor);
  end if;
  if new.actual_start is not null and old.actual_start is null then
    insert into public.action_events (action_id, kind, actor_id) values (new.id, 'arrived', actor);
  end if;
  if new.status is distinct from old.status then
    insert into public.action_events (action_id, kind, actor_id, note)
      values (new.id, 'status', actor, new.status::text);
  end if;
  return new;
end;
$$;

drop trigger if exists log_action_events on public.actions;
create trigger log_action_events
  after insert or update on public.actions
  for each row execute function public.log_action_events();

-- ── Technician steps ─────────────────────────────────────────────────────
-- One entry point for accept / decline / en_route / arrive. Security definer
-- because declining clears assigned_to, which the technician's own update
-- policy (003) would refuse: after the change the row is no longer theirs.
create or replace function public.technician_job_step(p_action_id uuid, p_step text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  job public.actions%rowtype;
begin
  select * into job from public.actions where id = p_action_id for update;
  if not found or job.assigned_to is distinct from auth.uid() then
    raise exception 'not your job' using errcode = '42501';
  end if;
  if job.status in ('completed', 'cancelled') then
    raise exception 'job is closed' using errcode = '22023';
  end if;

  if p_step = 'accept' then
    update public.actions set accepted_at = coalesce(accepted_at, now()),
      status = case when status = 'pending' then 'scheduled'::public.action_status else status end
      where id = p_action_id;
  elsif p_step = 'decline' then
    if job.accepted_at is not null then
      raise exception 'already accepted' using errcode = '22023';
    end if;
    update public.actions set assigned_to = null,
      declined_by = array_append(declined_by, auth.uid()),
      status = 'pending'
      where id = p_action_id;
  elsif p_step = 'en_route' then
    update public.actions set accepted_at = coalesce(accepted_at, now()),
      en_route_at = coalesce(en_route_at, now())
      where id = p_action_id;
  elsif p_step = 'arrive' then
    update public.actions set accepted_at = coalesce(accepted_at, now()),
      en_route_at = coalesce(en_route_at, now()),
      actual_start = coalesce(actual_start, now()),
      status = 'in_progress'
      where id = p_action_id;
  else
    raise exception 'unknown step %', p_step using errcode = '22023';
  end if;
  return p_step;
end;
$$;

revoke all on function public.technician_job_step(uuid, text) from public;
grant execute on function public.technician_job_step(uuid, text) to authenticated;
