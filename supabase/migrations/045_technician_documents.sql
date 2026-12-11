-- ============================================================
-- 045: Optional LinkedIn, qualifications, résumé and documents
--      on technician sign-up
-- ============================================================
-- "Additional info" on the website's technician form. Files land in a
-- private bucket: the website (anonymous) can only add to it, under
-- applications/<application id>/, and only Fox staff can read it.
-- Safe to run more than once.

alter table public.technician_applications
  add column if not exists linkedin_url text
    check (linkedin_url is null or char_length(linkedin_url) <= 300),
  -- Typed in by the technician, one entry each.
  add column if not exists qualifications text[] not null default '{}',
  add column if not exists resume_path text,
  add column if not exists document_paths text[] not null default '{}';

-- Up to 50 MB a file; PDFs, Word documents and photos of documents.
-- The browser uploads here directly, so no website request limit applies.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'technician-documents', 'technician-documents', false, 52428800,
  array[
    'application/pdf',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'image/jpeg', 'image/png', 'image/heic', 'image/webp'
  ]
)
on conflict (id) do nothing;

drop policy if exists "Anyone can upload technician sign-up documents" on storage.objects;
create policy "Anyone can upload technician sign-up documents"
on storage.objects for insert
to anon, authenticated
with check (
  bucket_id = 'technician-documents'
  and (storage.foldername(name))[1] = 'applications'
);

drop policy if exists "Fox staff can read technician documents" on storage.objects;
create policy "Fox staff can read technician documents"
on storage.objects for select
to authenticated
using (bucket_id = 'technician-documents' and public.is_fox_staff());
