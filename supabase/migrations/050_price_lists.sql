-- 050: price lists.
--
-- What a client pays for a job, excl. VAT:
--   the price for its service type at its SLA tier, from the client's own
--   price list if it sets one, otherwise from Fox's standard price list
--   (otherwise the website's per-tier price), plus extras.
-- The first hour on site is included in the price. Extras are counted:
--   on_site_time     hours on site beyond the included amount
--   travel_distance  km from the technician to the site beyond the included amount
--   manual           added on the job by staff (a stop, a part kit, ...)
-- Each price list sets its own price and included quantity per extra; a
-- client list falls back to the standard one for anything it leaves empty.
--
-- Price lists belong to Fox's organisation. A client can read the standard
-- list and their own, never another client's.

-- ── Lists ────────────────────────────────────────────────────────────────
create table if not exists public.price_lists (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  kind text not null check (kind in ('standard', 'client')),
  client_org_id uuid references public.organizations(id) on delete cascade,
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint price_lists_client_has_org check ((kind = 'client') = (client_org_id is not null))
);
create unique index if not exists price_lists_one_standard on public.price_lists(organization_id) where kind = 'standard';
create unique index if not exists price_lists_one_per_client on public.price_lists(organization_id, client_org_id) where kind = 'client';

create table if not exists public.price_list_prices (
  id uuid primary key default gen_random_uuid(),
  price_list_id uuid not null references public.price_lists(id) on delete cascade,
  action_type_code text not null,
  tier text not null check (tier in ('low', 'medium', 'high', 'critical')),
  price_cents bigint not null check (price_cents >= 0),
  unique (price_list_id, action_type_code, tier)
);

-- ── Extras ───────────────────────────────────────────────────────────────
create table if not exists public.extras (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  name text not null check (length(btrim(name)) > 0),
  unit text not null default 'unit',
  counting text not null default 'manual' check (counting in ('on_site_time', 'travel_distance', 'manual')),
  description text not null default '',
  created_at timestamptz not null default now(),
  unique (organization_id, name)
);

create table if not exists public.price_list_extras (
  id uuid primary key default gen_random_uuid(),
  price_list_id uuid not null references public.price_lists(id) on delete cascade,
  extra_id uuid not null references public.extras(id) on delete cascade,
  price_cents bigint check (price_cents >= 0),
  included numeric check (included >= 0),
  unique (price_list_id, extra_id)
);

-- Extras added to a job by hand, and how far the technician travelled.
create table if not exists public.action_extras (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  action_id uuid not null references public.actions(id) on delete cascade,
  extra_id uuid not null references public.extras(id) on delete cascade,
  quantity numeric not null default 1 check (quantity > 0),
  created_at timestamptz not null default now()
);
create index if not exists idx_action_extras_action on public.action_extras(action_id);

alter table public.actions add column if not exists distance_km numeric;

-- ── Security ─────────────────────────────────────────────────────────────
alter table public.price_lists enable row level security;
alter table public.price_list_prices enable row level security;
alter table public.extras enable row level security;
alter table public.price_list_extras enable row level security;
alter table public.action_extras enable row level security;

drop policy if exists "Read price lists" on public.price_lists;
create policy "Read price lists" on public.price_lists for select
  using (
    organization_id = public.get_my_org_id()
    or kind = 'standard'
    or client_org_id = public.get_my_org_id()
  );
drop policy if exists "Managers write price lists" on public.price_lists;
create policy "Managers write price lists" on public.price_lists for all
  using (organization_id = public.get_my_org_id() and public.is_manager_or_admin())
  with check (organization_id = public.get_my_org_id() and public.is_manager_or_admin());

-- Prices and list extras follow their list (the subquery applies its policy).
drop policy if exists "Read list prices" on public.price_list_prices;
create policy "Read list prices" on public.price_list_prices for select
  using (exists (select 1 from public.price_lists l where l.id = price_list_id));
drop policy if exists "Managers write list prices" on public.price_list_prices;
create policy "Managers write list prices" on public.price_list_prices for all
  using (exists (select 1 from public.price_lists l where l.id = price_list_id
                 and l.organization_id = public.get_my_org_id() and public.is_manager_or_admin()))
  with check (exists (select 1 from public.price_lists l where l.id = price_list_id
                 and l.organization_id = public.get_my_org_id() and public.is_manager_or_admin()));

drop policy if exists "Read list extras" on public.price_list_extras;
create policy "Read list extras" on public.price_list_extras for select
  using (exists (select 1 from public.price_lists l where l.id = price_list_id));
drop policy if exists "Managers write list extras" on public.price_list_extras;
create policy "Managers write list extras" on public.price_list_extras for all
  using (exists (select 1 from public.price_lists l where l.id = price_list_id
                 and l.organization_id = public.get_my_org_id() and public.is_manager_or_admin()))
  with check (exists (select 1 from public.price_lists l where l.id = price_list_id
                 and l.organization_id = public.get_my_org_id() and public.is_manager_or_admin()));

-- Extras are a short catalogue of names and units: anyone signed in can read
-- them (clients see them on their price list), only managers change them.
drop policy if exists "Read extras" on public.extras;
create policy "Read extras" on public.extras for select using (auth.uid() is not null);
drop policy if exists "Managers write extras" on public.extras;
create policy "Managers write extras" on public.extras for all
  using (organization_id = public.get_my_org_id() and public.is_manager_or_admin())
  with check (organization_id = public.get_my_org_id() and public.is_manager_or_admin());

drop policy if exists "Read job extras" on public.action_extras;
create policy "Read job extras" on public.action_extras for select
  using (exists (select 1 from public.actions a where a.id = action_id));
drop policy if exists "Managers write job extras" on public.action_extras;
create policy "Managers write job extras" on public.action_extras for all
  using (organization_id = public.get_my_org_id() and public.is_manager_or_admin())
  with check (organization_id = public.get_my_org_id() and public.is_manager_or_admin());

drop trigger if exists set_updated_at on public.price_lists;
create trigger set_updated_at before update on public.price_lists
  for each row execute function public.handle_updated_at();
