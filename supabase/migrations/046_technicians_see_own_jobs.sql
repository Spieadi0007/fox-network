-- 046: technicians read only the jobs assigned to them.
--
-- "Org members can read actions" (003) let every member of an organisation
-- read every job in it. For a technician that meant any job could be opened
-- by changing the id in /technician/<id>, with the site, the client's access
-- details and the costs that come with it. Managers, admins and viewers keep
-- reading the whole organisation; a technician now reads only what is
-- assigned to them. Fox staff keep their cross-organisation bypass (021).

create or replace function public.is_technician()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'technician'
  );
$$;

drop policy if exists "Org members can read actions" on public.actions;
create policy "Org members can read actions"
  on public.actions for select
  using (
    organization_id = public.get_my_org_id()
    and (not public.is_technician() or assigned_to = auth.uid())
  );
