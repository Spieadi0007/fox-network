-- ============================================================
-- 042: Link a client's request to the job Fox dispatches for it
-- ============================================================
-- Approving a request copies it into Fox's own organization as a new
-- action, and that copy is what technicians open and report against. The
-- client's row was left behind: nothing pointed from one to the other, so
-- the client saw "Approved" forever — no schedule, no steps, no closing
-- comment, never "Completed".
--
-- This adds the missing pointer, keeps the client's row in step with the
-- job, and lets the client read the steps recorded on that job.
-- Safe to run more than once.

-- 1) The pointer: the dispatched action remembers which request it serves.
alter table public.actions
  add column if not exists client_request_id uuid
    references public.actions(id) on delete set null;

create unique index if not exists actions_client_request_id_key
  on public.actions (client_request_id)
  where client_request_id is not null;

-- 2) Link requests approved before this migration. The copy was made with
--    the same name and description, after the request, by a Fox member, so
--    take the earliest such action that isn't linked yet.
with requests as (
  select r.id, r.name, r.description, r.created_at
  from public.actions r
  join public.profiles p on p.organization_id = r.organization_id
                        and p.account_type = 'client'
  where r.approval_status = 'approved'
  group by r.id
),
matches as (
  select distinct on (req.id) req.id as request_id, job.id as job_id
  from requests req
  join public.actions job
    on job.name = req.name
   and job.description is not distinct from req.description
   and job.created_at >= req.created_at
   and job.id <> req.id
   and job.client_request_id is null
  join public.profiles staff on staff.id = job.created_by and staff.fox_staff
  order by req.id, job.created_at
)
update public.actions job
set client_request_id = m.request_id
from matches m
where job.id = m.job_id
  and not exists (
    select 1 from public.actions other where other.client_request_id = m.request_id
  );

-- 3) Mirror progress onto the client's row. Clients can't read Fox's
--    organization, so their own row is where the portal looks. Runs as the
--    definer because the technician updating the job has no right to write
--    to the client's organization.
create or replace function public.sync_client_request()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.client_request_id is null then
    return new;
  end if;

  update public.actions req
  set status = new.status,
      scheduled_start = new.scheduled_start,
      scheduled_end = new.scheduled_end,
      actual_start = new.actual_start,
      actual_end = new.actual_end,
      completion_notes = new.completion_notes,
      updated_at = now()
  where req.id = new.client_request_id
    and (
      req.status is distinct from new.status
      or req.scheduled_start is distinct from new.scheduled_start
      or req.scheduled_end is distinct from new.scheduled_end
      or req.actual_start is distinct from new.actual_start
      or req.actual_end is distinct from new.actual_end
      or req.completion_notes is distinct from new.completion_notes
    );

  return new;
end;
$$;

drop trigger if exists sync_client_request on public.actions;
create trigger sync_client_request
  after insert or update of status, scheduled_start, scheduled_end, actual_start, actual_end, completion_notes, client_request_id
  on public.actions
  for each row
  when (new.client_request_id is not null)
  execute function public.sync_client_request();

-- Bring already-linked requests up to date once.
update public.actions job
set client_request_id = job.client_request_id
where job.client_request_id is not null;

-- 4) The steps recorded on the job, for the client who owns the request.
--    Checks the caller belongs to the request's organization (or is Fox
--    staff) before returning anything.
create or replace function public.client_request_steps(p_request uuid)
returns table (
  id uuid,
  step_label text,
  section_title text,
  is_failure boolean,
  completed_at timestamptz
)
language sql
stable
security definer
set search_path = public
as $$
  select s.id, s.step_label, s.section_title, s.is_failure, s.completed_at
  from public.actions req
  join public.actions job on job.client_request_id = req.id
  join public.action_entries e on e.action_id = job.id
  join public.action_entry_steps s on s.entry_id = e.id
  where req.id = p_request
    and (
      req.organization_id = (select organization_id from public.profiles where id = auth.uid())
      or public.is_fox_staff()
    )
  order by e.created_at, s.section_position, s.step_position;
$$;

revoke all on function public.client_request_steps(uuid) from public;
grant execute on function public.client_request_steps(uuid) to authenticated;
