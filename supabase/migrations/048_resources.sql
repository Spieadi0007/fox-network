-- 048: Resources — teams, certifications, technician availability, vans and
-- their stock.
--
-- Stage 4 of the FoxPlatform prototype. Dispatch (stage 5) reads all of this
-- to pick the right technician: available, certified for the job, with the
-- parts in their van.
--
-- Everything is per organisation: members read, managers and admins write.
-- A technician can set their own availability through set_my_availability().

-- ============================================================
-- Teams
-- ============================================================

create table if not exists public.teams (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations(id) on delete cascade,
  name             text not null,
  -- Free text: "Paris 8e–20e, Saint-Denis".
  zone             text not null default '',
  lead_id          uuid references public.profiles(id) on delete set null,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create unique index if not exists idx_teams_org_name on public.teams (organization_id, lower(name));

-- ============================================================
-- Certifications catalogue, and who holds which
-- ============================================================

create table if not exists public.certifications (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations(id) on delete cascade,
  name             text not null,
  issuer           text not null default '',
  -- Default validity when a technician is given it; their own expiry wins.
  validity_months  integer check (validity_months is null or validity_months > 0),
  required_by      text not null default 'law'
                   check (required_by in ('law', 'manufacturer', 'client', 'internal')),
  description      text not null default '',
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create unique index if not exists idx_certifications_org_name
  on public.certifications (organization_id, lower(name));

create table if not exists public.technician_certifications (
  id                uuid primary key default gen_random_uuid(),
  organization_id   uuid not null references public.organizations(id) on delete cascade,
  technician_id     uuid not null references public.profiles(id) on delete cascade,
  certification_id  uuid not null references public.certifications(id) on delete cascade,
  -- Null: does not expire.
  expires_on        date,
  created_at        timestamptz not null default now(),
  unique (technician_id, certification_id)
);
create index if not exists idx_tech_certs_tech on public.technician_certifications (technician_id);

-- ============================================================
-- Technician profile fields
-- ============================================================

alter table public.profiles
  -- Whether they can take new work. "Busy" isn't stored: it follows from
  -- having an accepted job, so it can never be stale.
  add column if not exists availability text not null default 'available'
    check (availability in ('available', 'off')),
  add column if not exists team_id uuid references public.teams(id) on delete set null,
  add column if not exists phone text,
  add column if not exists max_radius_km integer check (max_radius_km is null or max_radius_km > 0);

-- ============================================================
-- Warehouses and vans, and what's in them
-- ============================================================

create table if not exists public.warehouses (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations(id) on delete cascade,
  name             text not null,
  -- A van is a warehouse that drives around with its technician.
  kind             text not null default 'van' check (kind in ('van', 'warehouse')),
  driver_id        uuid references public.profiles(id) on delete set null,
  plate            text not null default '',
  location_id      uuid references public.locations(id) on delete set null,
  team_id          uuid references public.teams(id) on delete set null,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index if not exists idx_warehouses_org on public.warehouses (organization_id);
-- One van per technician.
create unique index if not exists idx_warehouses_one_van_per_driver
  on public.warehouses (driver_id) where kind = 'van' and driver_id is not null;

create table if not exists public.warehouse_stock (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations(id) on delete cascade,
  warehouse_id     uuid not null references public.warehouses(id) on delete cascade,
  part_id          uuid not null references public.parts(id) on delete cascade,
  quantity         numeric not null default 0 check (quantity >= 0),
  -- Restock below this.
  min_quantity     numeric not null default 0 check (min_quantity >= 0),
  updated_at       timestamptz not null default now(),
  unique (warehouse_id, part_id)
);
create index if not exists idx_warehouse_stock_wh on public.warehouse_stock (warehouse_id);

-- ============================================================
-- RLS: members read, managers and admins write
-- ============================================================

do $$
declare t text;
begin
  foreach t in array array['teams', 'certifications', 'technician_certifications', 'warehouses', 'warehouse_stock']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "Org members can read %1$s" on public.%1$I', t);
    execute format(
      'create policy "Org members can read %1$s" on public.%1$I for select
         using (organization_id = public.get_my_org_id())', t);
    execute format('drop policy if exists "Managers can write %1$s" on public.%1$I', t);
    execute format(
      'create policy "Managers can write %1$s" on public.%1$I for all
         using (organization_id = public.get_my_org_id() and public.is_manager_or_admin())
         with check (organization_id = public.get_my_org_id() and public.is_manager_or_admin())', t);
  end loop;
end $$;

drop trigger if exists on_teams_updated on public.teams;
create trigger on_teams_updated before update on public.teams
  for each row execute function public.handle_updated_at();
drop trigger if exists on_certifications_updated on public.certifications;
create trigger on_certifications_updated before update on public.certifications
  for each row execute function public.handle_updated_at();
drop trigger if exists on_warehouses_updated on public.warehouses;
create trigger on_warehouses_updated before update on public.warehouses
  for each row execute function public.handle_updated_at();
drop trigger if exists on_warehouse_stock_updated on public.warehouse_stock;
create trigger on_warehouse_stock_updated before update on public.warehouse_stock
  for each row execute function public.handle_updated_at();

-- ============================================================
-- A technician sets their own availability
-- ============================================================

create or replace function public.set_my_availability(p_availability text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_availability not in ('available', 'off') then
    raise exception 'unknown availability %', p_availability using errcode = '22023';
  end if;
  update public.profiles set availability = p_availability where id = auth.uid();
end;
$$;

revoke all on function public.set_my_availability(text) from public;
grant execute on function public.set_my_availability(text) to authenticated;
