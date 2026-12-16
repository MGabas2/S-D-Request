-- Run once in Supabase > SQL Editor.
-- Lets fiscal_year be a single year ("2026") as well as the old "2026-2027" format,
-- so existing requests stay valid.
alter table public.requests drop constraint if exists requests_fiscal_year_check;
alter table public.requests
  add constraint requests_fiscal_year_check
  check (fiscal_year is null or fiscal_year ~ '^\d{4}(-\d{4})?$');
