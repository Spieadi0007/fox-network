-- 052: Match invitations to people the way Gmail does.
--
-- Gmail ignores dots: first.last@gmail.com and firstlast@gmail.com are one
-- mailbox. We compared the text, so inviting one spelling never reached an
-- account registered under the other.
--
-- Addresses are still stored and shown as typed. Only the comparison changes.

create or replace function public.email_key(p_email text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when lower(btrim(p_email)) ~ '^[^@]+@(gmail|googlemail)\.com$'
      then replace(split_part(lower(btrim(p_email)), '@', 1), '.', '') || '@gmail.com'
    else lower(btrim(p_email))
  end;
$$;

comment on function public.email_key(text) is
  'One key per mailbox. Keep in step with emailKey() in packages/supabase/src/email/email-key.ts.';

alter table public.profiles
  add column if not exists email_key text
  generated always as (public.email_key(email)) stored;

alter table public.invitations
  add column if not exists email_key text
  generated always as (public.email_key(email)) stored;

create index if not exists idx_profiles_email_key on public.profiles (email_key);

-- Two pending invitations may now turn out to be the same person. Keep the newest.
update public.invitations old
   set status = 'revoked'
 where old.status = 'pending'
   and exists (
     select 1 from public.invitations newer
      where newer.organization_id = old.organization_id
        and newer.email_key = old.email_key
        and newer.status = 'pending'
        and (newer.created_at, newer.id) > (old.created_at, old.id)
   );

drop index if exists public.invitations_org_email_pending_idx;
create unique index invitations_org_email_pending_idx
  on public.invitations (organization_id, email_key)
  where status = 'pending';

-- A brand-new account signing up. Same as 034, matching on email_key.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
declare
  new_org_id uuid;
  acct text;
  invite_record record;
begin
  -- ── Invited member (e.g. technician)? Link to inviter's org. ──
  select id, organization_id, role
    into invite_record
    from public.invitations
    where email_key = public.email_key(new.email)
      and status = 'pending'
      and expires_at > now()
    order by created_at desc
    limit 1;

  if invite_record is not null then
    insert into public.profiles (id, email, name, avatar_url, organization_id, role, account_type)
    values (
      new.id,
      new.email,
      coalesce(new.raw_user_meta_data ->> 'name', new.raw_user_meta_data ->> 'full_name'),
      new.raw_user_meta_data ->> 'avatar_url',
      invite_record.organization_id,
      invite_record.role,
      'company'::public.account_type
    );

    update public.invitations
      set status = 'accepted'
      where id = invite_record.id;

    return new;
  end if;

  acct := new.raw_user_meta_data ->> 'account_type';

  insert into public.profiles (id, email, name, avatar_url, account_type)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data ->> 'name', new.raw_user_meta_data ->> 'full_name'),
    new.raw_user_meta_data ->> 'avatar_url',
    case
      when acct = 'company' then 'company'::public.account_type
      when acct = 'partner' then 'partner'::public.account_type
      when acct = 'client'  then 'client'::public.account_type
      else null
    end
  );

  if acct in ('company', 'client')
     and new.raw_user_meta_data ->> 'company_name' is not null then
    insert into public.organizations (name, size, industry, website, description, logo_url, created_by)
    values (
      new.raw_user_meta_data ->> 'company_name',
      coalesce(
        nullif(new.raw_user_meta_data ->> 'company_size', '')::public.org_size,
        '1-10'::public.org_size
      ),
      nullif(new.raw_user_meta_data ->> 'company_industry', ''),
      nullif(new.raw_user_meta_data ->> 'company_website', ''),
      nullif(new.raw_user_meta_data ->> 'company_description', ''),
      nullif(new.raw_user_meta_data ->> 'company_logo_url', ''),
      new.id
    )
    returning id into new_org_id;

    update public.profiles
      set organization_id = new_org_id,
          role = 'admin'::public.app_role
      where id = new.id;
  end if;

  return new;
end;
$$;

-- An existing account signing in. Same as 034, matching on email_key. It also
-- always becomes a 'company' account: someone who began a client sign-up but
-- has no company would otherwise join the team and still get the client view.
create or replace function public.claim_pending_invitation()
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  me     record;
  invite record;
begin
  select id, email, organization_id
    into me
    from public.profiles
   where id = auth.uid();

  if me.id is null or me.organization_id is not null then
    return me.organization_id;
  end if;

  select id, organization_id, role
    into invite
    from public.invitations
   where email_key = public.email_key(me.email)
     and status = 'pending'
     and expires_at > now()
   order by created_at desc
   limit 1;

  if invite.id is null then
    return null;
  end if;

  update public.profiles
     set organization_id = invite.organization_id,
         role            = invite.role,
         account_type    = 'company'::public.account_type
   where id = me.id;

  update public.invitations
     set status = 'accepted'
   where id = invite.id;

  return invite.organization_id;
end;
$$;
