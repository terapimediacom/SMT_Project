-- =====================================================================
-- SMT — 003: add missing columns to the existing `profiles` table
-- Only ADDs columns. Nothing is dropped; existing columns (created_at etc.) stay as they are.
-- Run STEP 1 alone first, then STEP 2.
-- =====================================================================

-- ---------- STEP 1: add columns ----------
alter table public.profiles add column if not exists full_name text;
alter table public.profiles add column if not exists role text default 'admin';


-- ---------- STEP 2: fill full_name with the user's email where empty ----------
-- (edit the real names afterwards in Table Editor → profiles)
-- update public.profiles p
-- set full_name = u.email
-- from auth.users u
-- where u.id = p.id and (p.full_name is null or p.full_name = '');


-- ---------- If something still fails, run this and send me the result ----------
-- select column_name, data_type, is_nullable, column_default
-- from information_schema.columns
-- where table_schema = 'public' and table_name = 'profiles'
-- order by ordinal_position;
