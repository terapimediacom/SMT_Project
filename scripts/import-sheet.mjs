// =====================================================================
// Google Sheet (CSV export) → Supabase import SQL
//
//   node scripts/import-sheet.mjs "<folder with the CSVs>" [--dry] [--patients "<file>"]
//
// Reads  "... - Patients.csv" and "... - -Expenses.csv"
// Writes supabase/import/004_import_sheet.sql  (contains patient data → git-ignored)
// --dry  only prints the report (unmatched values, totals) without writing SQL.
// =====================================================================
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const dir = process.argv[2]
const dry = process.argv.includes('--dry')
if (!dir) { console.error('usage: node scripts/import-sheet.mjs <csv folder> [--dry]'); process.exit(1) }

const findFile = (suffix) => {
  const f = fs.readdirSync(dir).find((n) => n.endsWith(suffix))
  if (!f) throw new Error(`no file ending with "${suffix}" in ${dir}`)
  return path.join(dir, f)
}

// ---------- CSV ----------
function parseCsv(text) {
  const rows = []
  let row = [], field = '', q = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (q) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++ }
      else if (c === '"') q = false
      else field += c
    } else if (c === '"') q = true
    else if (c === ',') { row.push(field); field = '' }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++
      row.push(field); rows.push(row); row = []; field = ''
    } else field += c
  }
  if (field || row.length) { row.push(field); rows.push(row) }
  return rows
}

// ---------- normalisers ----------
const clean = (s) => (s ?? '').replace(/\s+/g, ' ').trim()
const num = (s) => { const v = clean(s).replace(/[£€$₺,%\s]/g, ''); return v === '' ? null : Number(v) }
const date = (s) => { const m = clean(s).match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/); return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : null }
/** Name for matching: no accents (ą→a, ł→l), lower case, single spaces. */
const foldName = (s) => clean(s).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[łŁ]/g, 'l').toLowerCase()
const currency = (s) => { const m = clean(s).match(/(GBP|EUR|USD|TRY|AUD|CHF|CAD)/); return m ? m[1] : null }

const CITY_FIX = { Karakow: 'Krakow', Northamphton: 'Northampton', Seul: 'Seoul', Kopenhag: 'Copenhagen' }
const TREATMENT_FIX = { 'Implants - Zagomatic': 'Implants - Zygomatic' }
// confirmed by the user (2026-11-29): same person, spelled differently → import under the first name
const NAME_MERGE = {
  'Jacop Meller': 'Jakup Meller',
  'Mariusz Kozor': 'Mariusz Kaczor',
  'Slawomir Konarska': 'Slawomir Konarski',
  'Beata Zdunowski': 'Beata Zdunowska',
}

// what the seed (002) contains — used to report values that won't match
const SEED = {
  country: ['United Kingdom', 'Poland', 'Germany', 'Holland', 'Belgium', 'Czech Republic', 'Denmark', 'Hungary', 'Ireland', 'Norway', 'Spain', 'Switzerland', 'Turkey', 'U.A.E', 'USA', 'Canada', 'Australia', 'South Korea'],
  cityOf: {
    'United Kingdom': ['London', 'Manchester', 'Birmingham', 'Bristol', 'Edinburgh', 'Glasgow', 'Liverpool', 'Luton', 'Northampton', 'Peterborough'],
    Poland: ['Warsaw', 'Krakow', 'Katowice', 'Poznan', 'Rzeszów'], Germany: ['Berlin', 'Düsseldorf', 'Frankfurt', 'Köln', 'München'],
    Holland: ['Amsterdam'], Belgium: ['Brussels'], 'Czech Republic': ['Prague'], Denmark: ['Aalborg', 'Copenhagen'], Hungary: ['Budapest'],
    Ireland: ['Dublin'], Norway: ['Oslo'], Spain: ['Madrid'], Switzerland: ['Basel', 'Zurich'], Turkey: ['Antalya', 'İstanbul', 'Ankara'],
    USA: ['New York', 'Los Angeles'], Canada: ['Toronto', 'Calgary', 'Ottawa'], Australia: ['Sydney'], 'South Korea': ['Seoul'],
  },
  source: ['Event', 'TikTok', 'Instagram', 'Facebook', 'Ads - Google', 'Ads - Meta', 'Contact Form', 'Reference', 'WhatsApp', 'Youtube', 'Personal Touch', 'Clinic Own Patient', 'Website - Organic'],
  clinic: ['Bora Yücel Plastic Surgery', 'Seçkin Aydın Savaş', 'Secil Dental', 'Kuram Dental', 'Onur Oğan Plastic Surgery', 'Ayşe Sezim Şafak', 'De Clinic', 'Dental ART', 'AntlaraDental', 'Medical Dental Turkey'],
  treatment: ['All on 4', 'All on 6', 'Bone Graft', 'Composite Bonding', 'Crowns - General', 'Crowns - Zirconium', 'Deep Cleaning', 'Dental Implant - Full Mouth', 'Dental Implant - General', 'Emax Veneers', 'General Treatment', 'Gum Treatment', 'Hollywood Smile', 'Implants - Zygomatic', 'Laminate Veneers', 'Root Canal Treatment', 'Sinus Lifting', 'Veneers - General', 'Veneers - Porcelain', 'Victim Treatment', 'BBL', 'Breast Augmentation', 'Breast Lifting', 'Breast Reduction', 'Ear Aesthetics', 'Eye surgery', 'Eyelid Operation', 'Face Lifting', 'Liposuction', 'Neck Lifting', 'Rhinoplasty', 'Hair Transplantation'],
  expense_type: ['Accountant - London', 'Ads Expenditure - META', 'Ads Expenditure - TikTok', 'Food & Home & Shopping', 'Hotel', 'Office Expenditure - Antalya', 'Office Expenditure - London', 'Plane Ticket', 'Rent - Antalya Office', 'Rent - London Office', 'SEO Works', 'Social Media Works', 'Taxes - UK', 'Transportation', 'Wage', 'General Expense'],
}

const issues = []
const note = (msg) => issues.push(msg)
const check = (kind, value, list, where) => {
  if (value && !list.includes(value)) { note(`${kind} "${value}" not in lookups (${where}) → left empty`); return null }
  return value || null
}

// ---------- Patients.csv ----------
// Columns are read by header name, so new columns (e.g. PatientID) or a different order are fine.
const HEADER_ALIASES = { 'Patient Name': 'Name', 'Patient ID': 'PatientID', 'PatientNo': 'PatientID', 'Patient No': 'PatientID' }
// --patients "<file>" picks a specific export (e.g. "... - Patients (2).csv"); default: newest "... - Patients*.csv"
const pArg = process.argv.indexOf('--patients')
const patientsFile = pArg > 0 ? process.argv[pArg + 1] : (() => {
  const files = fs.readdirSync(dir).filter((n) => /- Patients( \(\d+\))?\.csv$/.test(n)).map((n) => path.join(dir, n))
  if (!files.length) throw new Error('no "... - Patients.csv" in ' + dir)
  return files.sort((x, y) => fs.statSync(y).mtimeMs - fs.statSync(x).mtimeMs)[0]
})()
console.log('Patients file: ' + path.basename(patientsFile))
const csv = parseCsv(fs.readFileSync(patientsFile, 'utf8'))
const header = csv[0].map((h) => HEADER_ALIASES[clean(h)] ?? clean(h))
for (const need of ['Name', 'Country', 'City', 'Source', 'Clinic', 'PlannedDate', 'ConfirmedDate', 'Completed', 'Treatment', 'Details', 'Currency', 'OfferPrice', 'RealPrice', 'ComRate', 'Commision', 'PaidTotal', 'Done']) {
  if (!header.includes(need)) throw new Error(`Patients.csv: column "${need}" not found. Columns: ${header.join(', ')}`)
}
const rows = csv.slice(1)
  .map((r) => Object.fromEntries(header.map((h, i) => [h, r[i] ?? ''])))
  .filter((r) => clean(r.Name))
if (header.includes('PatientID')) {
  const missing = rows.filter((r) => !clean(r.PatientID)).length
  if (missing) console.log(`⚠ ${missing} rows have no PatientID → grouped by name`)
}

const patients = new Map() // key → patient
for (const r of rows) {
  const ref = clean(r['#'])
  const where = `#${ref} ${clean(r.Name)}`
  const country = check('country', clean(r.Country), SEED.country, where)
  let city = CITY_FIX[clean(r.City)] ?? (clean(r.City) || null)
  if (city && country && !(SEED.cityOf[country] ?? []).includes(city)) {
    note(`city "${city}" is not under ${country} (${where}) → city left empty`)
    city = null
  } else if (city && !country) { note(`city "${city}" without country (${where}) → city left empty`); city = null }
  const treatment = check('treatment', TREATMENT_FIX[clean(r.Treatment)] ?? clean(r.Treatment), SEED.treatment, where)
  const clinic = check('clinic', clean(r.Clinic), SEED.clinic, where)
  const source = check('source', clean(r.Source), SEED.source, where)
  const details = clean(r.Details)
  const stage = /^Visit - [123]$/.test(details) || details === 'Revision' ? details : null
  let status = details === 'Cancelled' ? 'cancelled' : details === 'Postponed' ? 'postponed' : null
  const planned = date(r.PlannedDate), confirmed = date(r.ConfirmedDate)
  let completed = date(r.Completed)
  const done = clean(r.Done).toUpperCase() === 'TRUE'
  if (done && !completed) { completed = confirmed ?? planned; note(`Done but no Completed date (${where}) → completed = ${completed}`) }
  if (!status) status = completed ? 'done' : confirmed ? 'confirmed' : 'planned'
  // 1.00 is used in the sheet as "price not known yet" → import as empty (user decision)
  const placeholder = (n) => (n === 1 ? null : n)
  const real = placeholder(num(r.RealPrice)), offer = placeholder(num(r.OfferPrice))
  if (num(r.RealPrice) === 1 || num(r.OfferPrice) === 1) note(`price 1.00 = not known yet (${where}) → imported empty`)
  const startDate = confirmed ?? planned
  if (completed && startDate && completed < startDate) note(`Completed ${completed} is before start ${startDate} (${where})`)
  if (status === 'done' && real == null) note(`Done but RealPrice empty (${where}) → commission uses offer price`)
  if (!currency(r.Currency)) note(`no currency (${where}) → row skipped for prices`)

  // one patient = same PatientID (if the column exists) else same name ignoring case / accents (Mirosław = Miroslaw)
  const pid = clean(r.PatientID)
  const name = NAME_MERGE[clean(r.Name)] ?? clean(r.Name)
  const key = pid ? `id:${pid}` : `name:${foldName(name)}`
  let p = patients.get(key)
  if (!p) {
    p = { name, refs: [], country, city, source, firstClinic: null, firstDate: null, notes: [], visits: new Map() }
    patients.set(key, p)
  }
  p.refs.push(ref)
  p.country ??= country; p.city ??= city; p.source ??= source
  const start = confirmed ?? planned ?? '9999'
  if (clinic && (!p.firstDate || start < p.firstDate)) { p.firstDate = start; p.firstClinic = clinic }
  if (clean(r.Notes)) p.notes.push(`[Sheet #${ref}] ${clean(r.Notes)}`)

  const vkey = `${stage ?? details}|${clinic}|${status}`
  let v = p.visits.get(vkey)
  if (!v) { v = { stage, clinic, status, planned, confirmed, completed, rows: [] }; p.visits.set(vkey, v) }
  else {
    // same patient + stage + clinic → one visit with several treatments; keep earliest dates
    const min = (a, b) => (a && b ? (a < b ? a : b) : a ?? b)
    v.planned = min(v.planned, planned); v.confirmed = min(v.confirmed, confirmed); v.completed = min(v.completed, completed)
  }
  // the sheet's Commision column is the truth: if it was overridden by hand, derive the rate from it
  let rate = num(r.ComRate) ?? 20
  const sheetCom = num(r.Commision) ?? 0
  const base = real ?? offer
  if (base && Math.abs((base * rate) / 100 - sheetCom) > 0.01) {
    const fixed = Math.round((sheetCom / base) * 10000) / 100
    note(`commission ${sheetCom} ≠ ${base} × ${rate}% (${where}) → rate set to ${fixed}%`)
    rate = fixed
  }
  v.rows.push({
    ref, treatment, currency: currency(r.Currency), offer, real,
    rate, paid: num(r.PaidTotal) ?? 0, commissionSheet: sheetCom,
  })
}

// ---------- Expenses.csv ----------
const exRaw = parseCsv(fs.readFileSync(findFile('-Expenses.csv'), 'utf8'))
const exStart = exRaw.findIndex((r) => r[0] === '#')
const expenses = exRaw.slice(exStart + 1)
  .filter((r) => /^\d+$/.test(clean(r[0])) && clean(r[1]) && clean(r[1]) !== 'Select...')
  .map((r) => ({
    ref: clean(r[0]),
    type: check('expense_type', clean(r[1]), SEED.expense_type, `expense #${clean(r[0])}`),
    date: date(r[2]), currency: currency(r[3]), cost: num(r[4]) ?? 0, paid: num(r[5]) ?? 0, notes: clean(r[7]),
  }))

// ---------- report ----------
const allVisits = [...patients.values()].flatMap((p) => [...p.visits.values()])
const allRows = allVisits.flatMap((v) => v.rows.map((r) => ({ ...r, status: v.status })))
const tot = {}
for (const r of allRows) {
  if (!r.currency) continue
  const t = (tot[r.currency] ??= { sheetCommission: 0, appCommission: 0, paid: 0 })
  t.sheetCommission += r.commissionSheet
  const c = ((r.real ?? r.offer ?? 0) * r.rate) / 100
  if (r.status !== 'cancelled' && r.status !== 'postponed') t.appCommission += c
  else t.excluded = (t.excluded ?? 0) + c
  t.paid += r.paid
}
const round = (n) => Math.round(n * 100) / 100

console.log(`rows: ${rows.length}  →  patients: ${patients.size}, visits: ${allVisits.length}, treatments: ${allRows.length}, payments: ${allRows.filter((r) => r.paid).length}, notes: ${[...patients.values()].reduce((s, p) => s + p.notes.length, 0)}, expenses: ${expenses.length}`)
console.log('\nTotals per currency (sheet "Commision" column vs app formula = (real ?? offer) × rate, excl. cancelled/postponed):')
for (const [c, t] of Object.entries(tot)) console.log(`  ${c}: sheet ${round(t.sheetCommission)} | app ${round(t.appCommission)} + cancelled/postponed ${round(t.excluded ?? 0)} | paid ${round(t.paid)}`)
const grouped = {}
for (const i of issues) { const k = i.replace(/\(.*?\)/g, '()'); (grouped[k] ??= []).push(i) }
console.log(`\nIssues (${issues.length}):`)
for (const [k, list] of Object.entries(grouped)) {
  console.log(`  ${list.length}× ${k}`)
  for (const i of list.slice(0, 20)) console.log(`      ${i.match(/\((#[^)]*)\)/)?.[1] ?? ''}`)
}

// names that differ only slightly (typo / gender ending) — may be the same person or relatives
const lev = (a, b) => {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i])
  for (let j = 1; j <= b.length; j++) d[0][j] = j
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
  return d[a.length][b.length]
}
const plist = [...patients.values()]
const similar = []
for (let i = 0; i < plist.length; i++) for (let j = i + 1; j < plist.length; j++) {
  const a = foldName(plist[i].name), b = foldName(plist[j].name)
  if (a.split(' ').sort().join(' ') === b.split(' ').sort().join(' ') || lev(a, b) <= 2) similar.push(`${plist[i].name} (#${plist[i].refs.join(',#')})  ↔  ${plist[j].name} (#${plist[j].refs.join(',#')})`)
}
console.log(`\nSimilar names imported as SEPARATE patients (${similar.length}):`)
for (const s of similar) console.log('  ' + s)

if (dry) process.exit(0)

// ---------- SQL ----------
const q = (v) => (v == null || v === '' ? 'null' : typeof v === 'number' ? String(v) : `'${String(v).replace(/'/g, "''")}'`)
const lk = (type, name, parent) => (name == null ? 'null'
  : parent ? `pg_temp.lk('${type}', ${q(name)}, pg_temp.lk('country', ${q(parent)}))` : `pg_temp.lk('${type}', ${q(name)})`)
const cur = (c) => (c ? `pg_temp.cur(${q(c)})` : 'null')
const partner = (n) => (n ? `pg_temp.partner(${q(n)})` : 'null')

const out = []
out.push(`-- Generated by scripts/import-sheet.mjs on ${new Date().toISOString()}
-- Google Sheet → Supabase. Run once in SQL Editor. Contains patient data: do not share.
-- Refuses to run twice (checks patients.legacy_ref like 'sheet:%').

create or replace function pg_temp.lk(p_type text, p_name text, p_parent bigint default null) returns bigint language sql stable as $$
  select id from public.lookups where type = p_type and name_en = p_name and (p_parent is null or parent_id = p_parent) limit 1 $$;
create or replace function pg_temp.cur(p_code text) returns bigint language sql stable as $$
  select id from public.lookups where type = 'currency' and code = p_code limit 1 $$;
create or replace function pg_temp.partner(p_name text) returns bigint language sql stable as $$
  select id from public.partners where company = p_name limit 1 $$;

do $$
declare p bigint; v bigint;
begin
  if exists (select 1 from public.patients where legacy_ref like 'sheet:%') then
    raise exception 'Sheet data was already imported (patients with legacy_ref sheet:...). Nothing done.';
  end if;
`)
for (const p of patients.values()) {
  out.push(`  -- ${p.name}`)
  out.push(`  insert into public.patients (full_name, country_id, city_id, source_id, first_clinic_id, legacy_ref) values (${q(p.name)}, ${lk('country', p.country)}, ${lk('city', p.city, p.country)}, ${lk('source', p.source)}, ${partner(p.firstClinic)}, ${q('sheet:' + p.refs.join(','))}) returning id into p;`)
  for (const n of p.notes) out.push(`  insert into public.patient_notes (patient_id, user_id, body) values (p, null, ${q(n)});`)
  for (const vis of p.visits.values()) {
    out.push(`  insert into public.visits (patient_id, stage_id, clinic_id, planned_date, confirmed_date, completed_date, status) values (p, ${lk('stage', vis.stage)}, ${partner(vis.clinic)}, ${q(vis.planned)}, ${q(vis.confirmed)}, ${q(vis.completed)}, ${q(vis.status)}) returning id into v;`)
    for (const r of vis.rows) {
      if (r.treatment || r.offer != null || r.real != null) {
        out.push(`  insert into public.visit_treatments (visit_id, treatment_id, currency_id, offer_price, real_price, commission_rate, notes) values (v, ${lk('treatment', r.treatment)}, ${cur(r.currency)}, ${q(r.offer)}, ${q(r.real)}, ${r.rate}, ${q('Sheet #' + r.ref)});`)
      }
      if (r.paid && r.currency && vis.clinic) {
        out.push(`  insert into public.commission_payments (partner_id, patient_id, visit_id, currency_id, amount, paid_at, period, is_migrated, notes) values (${partner(vis.clinic)}, p, v, ${cur(r.currency)}, ${r.paid}, ${q(vis.completed)}, ${q(vis.completed?.slice(0, 7))}, true, ${q('Sheet #' + r.ref)});`)
      }
    }
  }
}
out.push(`\n  -- expenses`)
for (const e of expenses) {
  out.push(`  insert into public.expenses (expense_type_id, expense_date, currency_id, cost_total, paid_total, notes) values (${lk('expense_type', e.type)}, ${q(e.date)}, ${cur(e.currency)}, ${e.cost}, ${e.paid}, ${q([e.notes, `Sheet #${e.ref}`].filter(Boolean).join(' · '))});`)
}
out.push(`end $$;

-- check: totals per currency (compare with the sheet's Financial Status)
select l.code as currency,
       round(sum(coalesce(vt.commission_real, vt.commission_expected)) filter (where v.status not in ('cancelled','postponed')), 2) as commission,
       (select round(sum(cp.amount), 2) from public.commission_payments cp where cp.currency_id = l.id) as paid
from public.visit_treatments vt
join public.visits v on v.id = vt.visit_id
join public.lookups l on l.id = vt.currency_id
group by l.id, l.code order by l.code;
`)

const outDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'supabase', 'import')
fs.mkdirSync(outDir, { recursive: true })
const outFile = path.join(outDir, '004_import_sheet.sql')
fs.writeFileSync(outFile, out.join('\n'))
console.log(`\nSQL written: ${outFile}`)
