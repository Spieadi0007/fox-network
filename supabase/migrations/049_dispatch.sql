-- 049: dispatch. Picking the right technician for a job.
--
-- A job goes to the nearest technician who is available, holds every
-- certification its service type requires, and is within their travel
-- radius. This adds what that needs:
--   * which certifications each service type requires;
--   * where each technician is: a base (home or depot address, set by staff)
--     and their last reported position from the technician app;
--   * an organisation switch to offer new jobs automatically.

-- ── Certifications required per service type ─────────────────────────────
create table if not exists public.service_type_certifications (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  action_type_code text not null,
  certification_id uuid not null references public.certifications(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (organization_id, action_type_code, certification_id)
);

alter table public.service_type_certifications enable row level security;

drop policy if exists "Org members can read service_type_certifications" on public.service_type_certifications;
create policy "Org members can read service_type_certifications"
  on public.service_type_certifications for select
  using (organization_id = public.get_my_org_id());

drop policy if exists "Managers can write service_type_certifications" on public.service_type_certifications;
create policy "Managers can write service_type_certifications"
  on public.service_type_certifications for all
  using (organization_id = public.get_my_org_id() and public.is_manager_or_admin())
  with check (organization_id = public.get_my_org_id() and public.is_manager_or_admin());

-- ── Where technicians are ────────────────────────────────────────────────
alter table public.profiles
  add column if not exists base_address text,
  add column if not exists base_lat double precision,
  add column if not exists base_lng double precision,
  add column if not exists last_lat double precision,
  add column if not exists last_lng double precision,
  add column if not exists last_located_at timestamptz;

-- A technician reports their own position from the app. Profiles are only
-- writable by admins, so this goes through a function scoped to the caller.
create or replace function public.set_my_position(p_lat double precision, p_lng double precision)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'not signed in';
  end if;
  if p_lat is null or p_lng is null or p_lat not between -90 and 90 or p_lng not between -180 and 180 then
    raise exception 'invalid position' using errcode = '22023';
  end if;
  update public.profiles
    set last_lat = p_lat, last_lng = p_lng, last_located_at = now()
    where id = auth.uid();
end;
$$;

revoke all on function public.set_my_position(double precision, double precision) from public;
grant execute on function public.set_my_position(double precision, double precision) to authenticated;

-- ── Auto-dispatch switch ─────────────────────────────────────────────────
alter table public.organizations
  add column if not exists auto_dispatch boolean not null default false;
