-- ============================================================
-- 043: Technicians registering their interest from the website
-- ============================================================
-- The "Become a FoxNetwork technician" page on the landing site. No account
-- is created: this is a list of people we may onboard, with where they are
-- and what they work on. Staff read it; anyone can add to it.
-- Safe to run more than once.

create table if not exists public.technician_applications (
  id uuid primary key default gen_random_uuid(),
  first_name text not null,
  last_name text not null,
  email text not null,
  phone text not null,

  -- Picked from the OpenStreetMap (Photon) suggestions on the form, so the
  -- text is what the map calls it and the coordinates come with it.
  city text not null,
  address text,
  postcode text,
  country_code text,
  latitude double precision,
  longitude double precision,

  -- lockers, atms, ev_chargers, other
  work_types text[] not null default '{}',
  -- under_2, 2_5, 5_10, 10_plus
  experience text,

  locale text not null default 'fr' check (locale in ('fr', 'en')),
  status text not null default 'new',
  created_at timestamptz not null default now()
);

create index if not exists technician_applications_created_at_idx
  on public.technician_applications (created_at desc);

alter table public.technician_applications enable row level security;

drop policy if exists "Anyone can register as a technician" on public.technician_applications;
create policy "Anyone can register as a technician"
  on public.technician_applications for insert
  with check (true);

drop policy if exists "Fox staff can read technician applications" on public.technician_applications;
create policy "Fox staff can read technician applications"
  on public.technician_applications for select
  using (public.is_fox_staff());

drop policy if exists "Fox staff can update technician applications" on public.technician_applications;
create policy "Fox staff can update technician applications"
  on public.technician_applications for update
  using (public.is_fox_staff())
  with check (public.is_fox_staff());
