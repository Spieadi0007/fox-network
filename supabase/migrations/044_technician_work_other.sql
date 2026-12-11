-- What a technician means by "Other equipment" on the sign-up form,
-- in their own words. Only set when they ticked "other".
alter table public.technician_applications
  add column if not exists work_other text
    check (work_other is null or char_length(work_other) <= 200);
