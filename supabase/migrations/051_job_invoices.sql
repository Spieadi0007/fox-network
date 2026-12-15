-- 051: invoices built from completed jobs.
--
-- Until now an invoice was a reference, an amount and maybe a PDF (037).
-- These ones are made from the jobs: a line per price item, a credit when the
-- SLA was missed, VAT, and the seller's and client's details as they stood
-- the day it was sent. Hand-raised invoices keep working as before.
--
-- Two rules live here rather than in the app:
--   * a job is on one live invoice at most (primary key of invoice_jobs)
--   * a number is given when the invoice is sent, not when it is drafted, so
--     deleting a draft never leaves a hole in the sequence
--
-- Safe to run more than once.

-- ── Billing details ──────────────────────────────────────────────────────
-- Kept off `organizations` on purpose: a client admin can update their own
-- organization row, and must not be able to set their own credit or terms.
create table if not exists public.billing_profiles (
  organization_id     uuid primary key references public.organizations(id) on delete cascade,
  legal_name          text not null default '',
  address             text not null default '',
  siret               text not null default '',
  vat_number          text not null default '',
  email               text not null default '',
  -- Printed at the foot of the invoice; only used on Fox's own profile.
  payment_details     text not null default '',
  payment_terms_days  int not null default 30 check (payment_terms_days between 0 and 120),
  vat_rate            numeric(5,2) not null default 20 check (vat_rate between 0 and 100),
  sla_credit_pct      numeric(5,2) not null default 10 check (sla_credit_pct between 0 and 100),
  updated_at          timestamptz not null default now()
);
alter table public.billing_profiles enable row level security;

drop policy if exists "Managers read billing profiles" on public.billing_profiles;
create policy "Managers read billing profiles" on public.billing_profiles for select
  using (public.is_fox_staff() and public.is_manager_or_admin());
drop policy if exists "Managers write billing profiles" on public.billing_profiles;
create policy "Managers write billing profiles" on public.billing_profiles for all
  using (public.is_fox_staff() and public.is_manager_or_admin())
  with check (public.is_fox_staff() and public.is_manager_or_admin());

drop trigger if exists set_updated_at on public.billing_profiles;
create trigger set_updated_at before update on public.billing_profiles
  for each row execute function public.handle_updated_at();

-- ── Invoices ─────────────────────────────────────────────────────────────
-- amount_cents stays what the client owes, so it is incl. VAT here.
alter table public.invoices
  add column if not exists from_jobs boolean not null default false,
  add column if not exists period text,
  add column if not exists net_cents bigint,
  add column if not exists vat_rate numeric(5,2),
  add column if not exists vat_cents bigint,
  add column if not exists seller jsonb,
  add column if not exists buyer jsonb;

create table if not exists public.invoice_lines (
  id            uuid primary key default gen_random_uuid(),
  invoice_id    uuid not null references public.invoices(id) on delete cascade,
  position      int not null,
  action_id     uuid references public.actions(id) on delete set null,
  kind          text not null default 'job' check (kind in ('job', 'extra', 'sla_credit')),
  done_on       date,
  job_name      text not null default '',
  site          text not null default '',
  description   text not null,
  quantity      numeric not null,
  unit          text not null default '',
  unit_cents    bigint not null,
  amount_cents  bigint not null
);
create index if not exists idx_invoice_lines_invoice on public.invoice_lines (invoice_id, position);
alter table public.invoice_lines enable row level security;

-- Whoever can read the invoice can read its lines. The subquery goes through
-- the invoices policies, so a client never sees a draft's lines. There is no
-- write policy: lines are written by the functions below and never edited.
drop policy if exists "Read lines of readable invoices" on public.invoice_lines;
create policy "Read lines of readable invoices" on public.invoice_lines for select
  using (exists (select 1 from public.invoices i where i.id = invoice_id));

create table if not exists public.invoice_jobs (
  action_id   uuid primary key references public.actions(id) on delete cascade,
  invoice_id  uuid not null references public.invoices(id) on delete cascade
);
create index if not exists idx_invoice_jobs_invoice on public.invoice_jobs (invoice_id);
alter table public.invoice_jobs enable row level security;
drop policy if exists "Fox staff read invoiced jobs" on public.invoice_jobs;
create policy "Fox staff read invoiced jobs" on public.invoice_jobs for select
  using (public.is_fox_staff());

-- Last number given per year. No policies: only send_job_invoice touches it.
create table if not exists public.invoice_counters (
  year  int primary key,
  last  int not null
);
alter table public.invoice_counters enable row level security;

-- ── Create a draft ───────────────────────────────────────────────────────
create or replace function public.create_job_invoice(
  p_client uuid, p_period text, p_jobs uuid[], p_lines jsonb
) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_id    uuid := gen_random_uuid();
  v_org   uuid := public.get_my_org_id();
  v_rate  numeric;
  v_net   bigint;
  v_vat   bigint;
  v_valid int;
begin
  if not coalesce(public.is_fox_staff() and public.is_manager_or_admin(), false) then
    raise exception 'Only Fox managers can create invoices';
  end if;
  if coalesce(array_length(p_jobs, 1), 0) = 0 then
    raise exception 'Choose at least one job';
  end if;

  select count(*) into v_valid
  from public.actions j
  join public.actions r on r.id = j.client_request_id
  where j.id = any(p_jobs)
    and j.organization_id = v_org
    and j.status = 'completed'
    and r.organization_id = p_client;
  if v_valid <> array_length(p_jobs, 1) then
    raise exception 'Some of these jobs are not completed jobs for this client';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_lines) l
    where (l->>'action_id')::uuid is null or (l->>'action_id')::uuid <> all(p_jobs)
  ) then
    raise exception 'An invoice line does not belong to the chosen jobs';
  end if;

  select coalesce((select b.vat_rate from public.billing_profiles b where b.organization_id = p_client), 20)
    into v_rate;
  select coalesce(sum((l->>'amount_cents')::bigint), 0) into v_net from jsonb_array_elements(p_lines) l;
  v_vat := round(v_net * v_rate / 100);

  insert into public.invoices
    (id, organization_id, reference, status, amount_cents, currency, from_jobs, period, net_cents, vat_rate, vat_cents)
  values
    (v_id, p_client, 'Draft ' || upper(left(v_id::text, 8)), 'draft', v_net + v_vat, 'EUR', true, p_period, v_net, v_rate, v_vat);

  -- Fails on the primary key if someone invoiced one of them meanwhile.
  insert into public.invoice_jobs (action_id, invoice_id) select unnest(p_jobs), v_id;

  insert into public.invoice_lines
    (invoice_id, position, action_id, kind, done_on, job_name, site, description, quantity, unit, unit_cents, amount_cents)
  select v_id, t.n, (t.l->>'action_id')::uuid, t.l->>'kind', (t.l->>'done_on')::date,
         coalesce(t.l->>'job_name', ''), coalesce(t.l->>'site', ''), t.l->>'description',
         (t.l->>'quantity')::numeric, coalesce(t.l->>'unit', ''),
         (t.l->>'unit_cents')::bigint, (t.l->>'amount_cents')::bigint
  from jsonb_array_elements(p_lines) with ordinality as t(l, n);

  return v_id;
end;
$$;

-- ── Send: number it, date it, freeze both parties' details ───────────────
create or replace function public.send_job_invoice(p_id uuid) returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_inv    public.invoices%rowtype;
  v_seller public.billing_profiles%rowtype;
  v_buyer  public.billing_profiles%rowtype;
  v_today  date := (now() at time zone 'Europe/Paris')::date;
  v_year   int := extract(year from (now() at time zone 'Europe/Paris'))::int;
  v_n      int;
  v_ref    text;
begin
  if not coalesce(public.is_fox_staff() and public.is_manager_or_admin(), false) then
    raise exception 'Only Fox managers can send invoices';
  end if;
  select * into v_inv from public.invoices where id = p_id for update;
  if not found or not v_inv.from_jobs or v_inv.status <> 'draft' then
    raise exception 'This invoice is not a draft';
  end if;

  select * into v_seller from public.billing_profiles where organization_id = public.get_my_org_id();
  if coalesce(btrim(v_seller.legal_name), '') = '' or btrim(v_seller.address) = '' or btrim(v_seller.siret) = '' then
    raise exception 'Fill in Fox''s legal name, address and SIRET under Billing details first';
  end if;
  select * into v_buyer from public.billing_profiles where organization_id = v_inv.organization_id;
  if coalesce(btrim(v_buyer.legal_name), '') = '' or btrim(v_buyer.address) = '' then
    raise exception 'Fill in this client''s legal name and address under Billing details first';
  end if;

  insert into public.invoice_counters as c (year, last) values (v_year, 1)
    on conflict (year) do update set last = c.last + 1
    returning c.last into v_n;
  v_ref := 'FN-' || v_year || '-' || lpad(v_n::text, greatest(4, length(v_n::text)), '0');

  update public.invoices set
    reference = v_ref,
    status = 'sent',
    issued_on = v_today,
    due_on = v_today + v_buyer.payment_terms_days,
    seller = jsonb_build_object(
      'name', v_seller.legal_name, 'address', v_seller.address, 'siret', v_seller.siret,
      'vat_number', v_seller.vat_number, 'email', v_seller.email, 'payment_details', v_seller.payment_details),
    buyer = jsonb_build_object(
      'name', v_buyer.legal_name, 'address', v_buyer.address, 'siret', v_buyer.siret,
      'vat_number', v_buyer.vat_number, 'email', v_buyer.email)
  where id = p_id;
  return v_ref;
end;
$$;

-- ── Cancel: a draft is deleted, a sent one stays on record as cancelled ──
-- Either way its jobs can be invoiced again.
create or replace function public.cancel_job_invoice(p_id uuid) returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_inv public.invoices%rowtype;
begin
  if not coalesce(public.is_fox_staff() and public.is_manager_or_admin(), false) then
    raise exception 'Only Fox managers can cancel invoices';
  end if;
  select * into v_inv from public.invoices where id = p_id for update;
  if not found or not v_inv.from_jobs then
    raise exception 'Invoice not found';
  end if;
  if v_inv.status = 'draft' then
    delete from public.invoices where id = p_id;
    return 'deleted';
  end if;
  if v_inv.status <> 'sent' then
    raise exception 'Only a draft or an unpaid invoice can be cancelled';
  end if;
  delete from public.invoice_jobs where invoice_id = p_id;
  update public.invoices set status = 'void' where id = p_id;
  return 'cancelled';
end;
$$;

revoke all on function public.create_job_invoice(uuid, text, uuid[], jsonb) from public, anon;
revoke all on function public.send_job_invoice(uuid) from public, anon;
revoke all on function public.cancel_job_invoice(uuid) from public, anon;
grant execute on function public.create_job_invoice(uuid, text, uuid[], jsonb) to authenticated;
grant execute on function public.send_job_invoice(uuid) to authenticated;
grant execute on function public.cancel_job_invoice(uuid) to authenticated;
