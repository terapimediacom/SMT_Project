-- =====================================================================
-- SMT — 002 seed: lookups + partners (from Google Sheet "TLookups" / "Partners")
-- Safe to re-run: existing rows are skipped.
-- =====================================================================

-- helper: insert a flat list for one type
create or replace function pg_temp.seed(p_type text, p_names text[], p_tr text[] default null, p_extra jsonb[] default null)
returns void language plpgsql as $$
declare i int;
begin
  for i in 1 .. array_length(p_names, 1) loop
    insert into public.lookups (type, name_en, name_tr, sort_order, extra)
    values (p_type, p_names[i],
            case when p_tr is null then null else p_tr[i] end,
            i * 10,
            case when p_extra is null then '{}'::jsonb else p_extra[i] end)
    on conflict (type, name_en, parent_id) do nothing;
  end loop;
end $$;

-- helper: insert children under a parent (by parent's name_en)
create or replace function pg_temp.seed_children(p_type text, p_parent_type text, p_parent text, p_names text[])
returns void language plpgsql as $$
declare i int; pid bigint;
begin
  select id into pid from public.lookups where type = p_parent_type and name_en = p_parent;
  if pid is null then raise exception 'parent % / % not found', p_parent_type, p_parent; end if;
  for i in 1 .. array_length(p_names, 1) loop
    insert into public.lookups (type, parent_id, name_en, sort_order)
    values (p_type, pid, p_names[i], i * 10)
    on conflict (type, name_en, parent_id) do nothing;
  end loop;
end $$;

-- ---------- countries ----------
select pg_temp.seed('country',
  array['United Kingdom','Poland','Germany','Holland','Belgium','Czech Republic','Denmark','Hungary','Ireland','Norway','Spain','Switzerland','Turkey','U.A.E','USA','Canada','Australia','South Korea'],
  array['Birleşik Krallık','Polonya','Almanya','Hollanda','Belçika','Çekya','Danimarka','Macaristan','İrlanda','Norveç','İspanya','İsviçre','Türkiye','BAE','ABD','Kanada','Avustralya','Güney Kore']);

-- ---------- cities (under countries; sheet typos fixed) ----------
select pg_temp.seed_children('city','country','United Kingdom', array['London','Manchester','Birmingham','Bristol','Edinburgh','Glasgow','Liverpool','Luton','Northampton','Peterborough']);
select pg_temp.seed_children('city','country','Poland',         array['Warsaw','Krakow','Katowice','Poznan','Rzeszów']);
select pg_temp.seed_children('city','country','Germany',        array['Berlin','Düsseldorf','Frankfurt','Köln','München']);
select pg_temp.seed_children('city','country','Holland',        array['Amsterdam']);
select pg_temp.seed_children('city','country','Belgium',        array['Brussels']);
select pg_temp.seed_children('city','country','Czech Republic', array['Prague']);
select pg_temp.seed_children('city','country','Denmark',        array['Aalborg','Copenhagen']);
select pg_temp.seed_children('city','country','Hungary',        array['Budapest']);
select pg_temp.seed_children('city','country','Ireland',        array['Dublin']);
select pg_temp.seed_children('city','country','Norway',         array['Oslo']);
select pg_temp.seed_children('city','country','Spain',          array['Madrid']);
select pg_temp.seed_children('city','country','Switzerland',    array['Basel','Zurich']);
select pg_temp.seed_children('city','country','Turkey',         array['Antalya','İstanbul','Ankara']);
select pg_temp.seed_children('city','country','USA',            array['New York','Los Angeles']);
select pg_temp.seed_children('city','country','Canada',         array['Toronto','Calgary','Ottawa']);
select pg_temp.seed_children('city','country','Australia',      array['Sydney']);
select pg_temp.seed_children('city','country','South Korea',    array['Seoul']);

-- ---------- treatment categories + treatments ----------
select pg_temp.seed('treatment_category',
  array['Dental','Plastic Surgery','Hair Transplant','IVF','Heart Diseases'],
  array['Diş','Plastik Cerrahi','Saç Ekimi','Tüp Bebek','Kalp Hastalıkları']);

select pg_temp.seed_children('treatment','treatment_category','Dental', array[
  'All on 4','All on 6','Bone Graft','Composite Bonding','Crowns - General','Crowns - Zirconium',
  'Deep Cleaning','Dental Implant - Full Mouth','Dental Implant - General','Emax Veneers',
  'General Treatment','Gum Treatment','Hollywood Smile','Implants - Zygomatic','Laminate Veneers',
  'Root Canal Treatment','Sinus Lifting','Veneers - General','Veneers - Porcelain','Victim Treatment']);

select pg_temp.seed_children('treatment','treatment_category','Plastic Surgery', array[
  'BBL','Breast Augmentation','Breast Lifting','Breast Reduction','Ear Aesthetics','Eye surgery',
  'Eyelid Operation','Face Lifting','Liposuction','Neck Lifting','Rhinoplasty']);

select pg_temp.seed_children('treatment','treatment_category','Hair Transplant', array['Hair Transplantation']);

-- ---------- sources (default commission rate 20%) ----------
select pg_temp.seed('source',
  array['Event','TikTok','Instagram','Facebook','Ads - Google','Ads - Meta','Contact Form','Reference',
        'WhatsApp','Youtube','Personal Touch','Clinic Own Patient','Website - Organic'],
  null,
  array_fill('{"default_rate":20}'::jsonb, array[13]));

-- ---------- currencies ----------
insert into public.lookups (type, code, name_en, sort_order, extra) values
  ('currency','GBP','£ GBP',10,'{"symbol":"£"}'),
  ('currency','EUR','€ EUR',20,'{"symbol":"€"}'),
  ('currency','USD','$ USD',30,'{"symbol":"$"}'),
  ('currency','TRY','₺ TRY',40,'{"symbol":"₺"}'),
  ('currency','AUD','$ AUD',50,'{"symbol":"A$"}'),
  ('currency','CHF','F CHF',60,'{"symbol":"CHF"}'),
  ('currency','CAD','$ CAD',70,'{"symbol":"C$"}')
on conflict (type, name_en, parent_id) do nothing;

-- ---------- stages (Revision: 0% commission by default) ----------
insert into public.lookups (type, code, name_en, name_tr, sort_order, extra) values
  ('stage','VISIT_1','Visit - 1','Vizit - 1',10,'{}'),
  ('stage','VISIT_2','Visit - 2','Vizit - 2',20,'{}'),
  ('stage','VISIT_3','Visit - 3','Vizit - 3',30,'{}'),
  ('stage','REVISION','Revision','Revizyon',40,'{"default_rate":0}')
on conflict (type, name_en, parent_id) do nothing;

-- ---------- other flat lists ----------
select pg_temp.seed('payment_method', array['Bank Transfer','Cash'], array['Havale / EFT','Nakit']);

select pg_temp.seed('account', array['Bank Account - SMT','Bank Account - TRP','Locked Case','Office - Antalya',
                                     'Office - London','Personal Account - Adam','Personal Account - Magda']);

select pg_temp.seed('sector', array['Agency','Dental Clinic','ENT - KBB Clinic','Hair Transplant Clinic','Plastic Surgery Clinic']);

select pg_temp.seed('expense_type', array['Accountant - London','Ads Expenditure - META','Ads Expenditure - TikTok',
  'Food & Home & Shopping','Hotel','Office Expenditure - Antalya','Office Expenditure - London','Plane Ticket',
  'Rent - Antalya Office','Rent - London Office','SEO Works','Social Media Works','Taxes - UK','Transportation',
  'Wage','General Expense']);

select pg_temp.seed('service', array['Call Center Service','Patient Commission','Event Organization','Profit Share']);

select pg_temp.seed('position', array['Ads Manager','Call Center Agent','CEO / Founder','Co-Founder','Company',
  'Event Coordinator','General Coordinator','Lawyer']);

-- ---------- partners ----------
insert into public.partners (company, contact_name, sector_id, country_id, city_id, phone, website, since)
select v.company, v.contact, s.id, c.id, ci.id, v.phone, v.website, to_date(v.since, 'DD.MM.YYYY')
from (values
  ('Bora Yücel Plastic Surgery', 'Bora Yücel',        'Plastic Surgery Clinic', 'Turkey', 'Antalya',  null,                 null,                   '08.10.2025'),
  ('Seçkin Aydın Savaş',        'Seçkin Aydın Savaş', 'Plastic Surgery Clinic', 'Turkey', 'Antalya',  null,                 null,                   '07.11.2025'),
  ('Secil Dental',              'İbrahim Karalar',    'Dental Clinic',          'Turkey', 'Antalya',  '90 532 763 68 90',   'Secil Dental',         '01.05.2025'),
  ('Kuram Dental',              'Fuat Kuram',         'Dental Clinic',          'Turkey', 'Antalya',  '90 532 569 30 78',   'kuram dental clinic',  '01.05.2025'),
  ('Onur Oğan Plastic Surgery', 'Onur Oğan',          'Plastic Surgery Clinic', 'Turkey', 'Antalya',  '90 532 242 28 59',   'onur ogan',            '01.05.2025'),
  ('Ayşe Sezim Şafak',          'Ayşe Sezim Şafak',   'ENT - KBB Clinic',       'Turkey', 'İstanbul', '90 505 443 99 52',   'ayse sezim safak',     '01.08.2025'),
  ('De Clinic',                 'Fatih - Şafak Erkün','Dental Clinic',          'Turkey', 'Antalya',  '90 541 505 75 83',   'declinic',             '15.08.2025'),
  ('Terapi Media',              'Adem Tosun',         'Agency',                 'Turkey', 'Ankara',   '90 533 161 43 77',   null,                   '02.02.2025'),
  ('Safe Medical Travel',       'Magdalena Oska',     'Agency',                 'United Kingdom', 'London', null,             null,                   '01.03.2025'),
  ('Dental ART',                'Önder Yalçınkaya',   'Dental Clinic',          'Turkey', 'Antalya',  '971 50 168 5138',    'antalyadentalart.com', '22.04.2026'),
  ('AntlaraDental',             'Fırat Güler',        'Dental Clinic',          'Turkey', 'Antalya',  '90 530 349 40 41',   'antlara dental',       '01.05.2025'),
  ('Medical Dental Turkey',     'Selhan Kaya',        'Dental Clinic',          'Turkey', 'Antalya',  '90 537 478 16 41',   'MDT',                  '01.05.2025')
) as v(company, contact, sector, country, city, phone, website, since)
left join public.lookups s  on s.type  = 'sector'  and s.name_en  = v.sector
left join public.lookups c  on c.type  = 'country' and c.name_en  = v.country
left join public.lookups ci on ci.type = 'city'    and ci.name_en = v.city and ci.parent_id = c.id
where not exists (select 1 from public.partners p where p.company = v.company);
