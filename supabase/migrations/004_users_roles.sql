-- =====================================================================
-- SMT — 004: user roles for the Users screen
--   admin        everything, incl. Admin (lookups) and Users
--   coordinator  patients, visits, calendar, commissions, expenses, reports — no Admin / Users
--   agent        reserved for later (own patients only)
-- Only ADDs / changes rules on `profiles`; nothing is deleted. Safe to re-run.
-- =====================================================================

-- roles
alter table public.profiles drop constraint if exists profiles_role_check;
update public.profiles set role = 'admin' where role is null or role not in ('admin', 'coordinator', 'agent');
alter table public.profiles alter column role set default 'coordinator';
alter table public.profiles add constraint profiles_role_check check (role in ('admin', 'coordinator', 'agent'));

-- who is an admin (security definer: used inside policies without recursion)
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin')
$$;

-- profiles: everyone signed in can read; a user may edit their own row; admins may edit any row
drop policy if exists "authenticated full access" on public.profiles;
drop policy if exists "profiles read" on public.profiles;
drop policy if exists "profiles self update" on public.profiles;
drop policy if exists "profiles admin write" on public.profiles;
create policy "profiles read" on public.profiles for select to authenticated using (true);
create policy "profiles self update" on public.profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());
create policy "profiles admin write" on public.profiles for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- nobody but an admin can change a role (the Users screen's server key has no auth.uid() and is allowed)
create or replace function public.protect_role() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.role is distinct from old.role and auth.uid() is not null and not public.is_admin() then
    raise exception 'Only admins can change roles';
  end if;
  return new;
end $$;
drop trigger if exists profiles_protect_role on public.profiles;
create trigger profiles_protect_role before update on public.profiles
  for each row execute function public.protect_role();

-- check
select id, full_name, role from public.profiles order by full_name;
