-- =====================================================================
-- SMT Patient Follow-up — 001 schema
-- Run once in Supabase → SQL Editor.
-- =====================================================================

-- ---------- profiles (one row per auth user) ----------
create table if not exists public.profiles (
  id          uuid primary key references auth.users(id) on delete cascade,
  full_name   text,
  role        text not null default 'admin' check (role in ('admin', 'agent')),
  created_at  timestamptz not null default now()
);

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, full_name)
  values (new.id, coalesce(new.raw_user_meta_data->>'full_name', new.email))
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------- lookups (single hierarchical table) ----------
-- type: country | city | treatment_category | treatment | source | currency | stage
--       payment_method | account | sector | expense_type | service | position
create table if not exists public.lookups (
  id          bigint generated always as identity primary key,
  type        text not null,
  parent_id   bigint references public.lookups(id) on delete restrict,
  code        text,
  name_en     text not null,
  name_tr     text,
  sort_order  int not null default 0,
  is_active   boolean not null default true,
  extra       jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now(),
  unique nulls not distinct (type, name_en, parent_id)
);
create index if not exists lookups_type_parent_idx on public.lookups (type, parent_id);

-- ---------- manual exchange rates ----------
create table if not exists public.exchange_rates (
  id             bigint generated always as identity primary key,
  from_currency  bigint not null references public.lookups(id),
  to_currency    bigint not null references public.lookups(id),
  rate           numeric(14,6) not null,
  updated_at     timestamptz not null default now(),
  unique (from_currency, to_currency)
);

-- ---------- partners (clinics + agencies) ----------
create table if not exists public.partners (
  id            bigint generated always as identity primary key,
  company       text not null,
  contact_name  text,
  sector_id     bigint references public.lookups(id),
  country_id    bigint references public.lookups(id),
  city_id       bigint references public.lookups(id),
  phone         text,
  email         text,
  website       text,
  since         date,
  rating        smallint check (rating between 0 and 5),
  notes         text,
  is_active     boolean not null default true,
  created_at    timestamptz not null default now()
);

-- ---------- patients ----------
create table if not exists public.patients (
  id               bigint generated always as identity primary key,
  full_name        text not null,
  phone            text,
  email            text,
  birth_date       date,
  country_id       bigint references public.lookups(id),
  city_id          bigint references public.lookups(id),
  source_id        bigint references public.lookups(id),
  first_clinic_id  bigint references public.partners(id),
  coordinator_id   uuid references public.profiles(id),
  agent_id         uuid references public.profiles(id),
  rating           smallint check (rating between 0 and 5),
  blacklist        boolean not null default false,
  legacy_ref       text,               -- original Google Sheet row numbers (migration)
  created_at       timestamptz not null default now()
);
create index if not exists patients_name_idx on public.patients (lower(full_name));

-- ---------- visits ----------
create table if not exists public.visits (
  id              bigint generated always as identity primary key,
  patient_id      bigint not null references public.patients(id) on delete cascade,
  stage_id        bigint references public.lookups(id),   -- Visit - 1/2/3, Revision
  clinic_id       bigint references public.partners(id),
  planned_date    date,                                   -- 🟠
  confirmed_date  date,                                   -- 🟣 ticket bought
  completed_date  date,                                   -- ✅ treatment done
  status          text not null default 'planned'
                  check (status in ('planned', 'confirmed', 'done', 'cancelled', 'postponed')),
  gcal_event_id   text,
  notes           text,
  created_at      timestamptz not null default now()
);
create index if not exists visits_patient_idx on public.visits (patient_id);
create index if not exists visits_dates_idx on public.visits (planned_date, confirmed_date);

-- ---------- visit treatments (prices + commission) ----------
create table if not exists public.visit_treatments (
  id                   bigint generated always as identity primary key,
  visit_id             bigint not null references public.visits(id) on delete cascade,
  treatment_id         bigint references public.lookups(id),
  quantity             int not null default 1,
  currency_id          bigint references public.lookups(id),
  offer_price          numeric(12,2),
  real_price           numeric(12,2),
  commission_rate      numeric(5,2) not null default 20,
  commission_expected  numeric(12,2) generated always as (round(coalesce(offer_price, 0) * commission_rate / 100, 2)) stored,
  commission_real      numeric(12,2) generated always as (round(real_price * commission_rate / 100, 2)) stored,
  notes                text,
  created_at           timestamptz not null default now()
);
create index if not exists vt_visit_idx on public.visit_treatments (visit_id);

-- ---------- commission payments (clinic → SMT, per patient/visit) ----------
create table if not exists public.commission_payments (
  id                 bigint generated always as identity primary key,
  partner_id         bigint not null references public.partners(id),
  patient_id         bigint not null references public.patients(id) on delete cascade,
  visit_id           bigint references public.visits(id) on delete set null,
  currency_id        bigint not null references public.lookups(id),
  amount             numeric(12,2) not null,
  paid_at            date,
  period             text,                 -- '2026-11'
  payment_method_id  bigint references public.lookups(id),
  account_id         bigint references public.lookups(id),
  is_migrated        boolean not null default false,
  notes              text,
  created_at         timestamptz not null default now()
);
create index if not exists cp_patient_idx on public.commission_payments (patient_id);
create index if not exists cp_partner_idx on public.commission_payments (partner_id);

-- ---------- expenses ----------
create table if not exists public.expenses (
  id                 bigint generated always as identity primary key,
  expense_type_id    bigint references public.lookups(id),
  expense_date       date not null,
  currency_id        bigint references public.lookups(id),
  cost_total         numeric(12,2) not null default 0,
  paid_total         numeric(12,2) not null default 0,
  left_total         numeric(12,2) generated always as (cost_total - paid_total) stored,
  payment_method_id  bigint references public.lookups(id),
  account_id         bigint references public.lookups(id),
  notes              text,
  created_at         timestamptz not null default now()
);

-- ---------- patient notes ----------
create table if not exists public.patient_notes (
  id          bigint generated always as identity primary key,
  patient_id  bigint not null references public.patients(id) on delete cascade,
  user_id     uuid references public.profiles(id) default auth.uid(),
  body        text not null,
  created_at  timestamptz not null default now()
);
create index if not exists pn_patient_idx on public.patient_notes (patient_id);

-- =====================================================================
-- RLS — for now every signed-in user is an admin and sees everything.
-- When agents arrive: add "agent sees only agent_id = auth.uid()" policies.
-- =====================================================================
do $$
declare t text;
begin
  foreach t in array array['profiles','lookups','exchange_rates','partners','patients','visits',
                           'visit_treatments','commission_payments','expenses','patient_notes']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "authenticated full access" on public.%I', t);
    execute format('create policy "authenticated full access" on public.%I
                    for all to authenticated using (true) with check (true)', t);
  end loop;
end $$;
