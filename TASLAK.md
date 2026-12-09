# Safe Medical Travel — Hasta Takip & Komisyon Paneli (Taslak v0.6)

**Adres:** `smt.terapimedia.com` ✅
**Stack:** Next.js App Router + Supabase + TanStack Table v8 + Tailwind + Lucide + TypeScript (Bondlio ile aynı)
**Amaç:** Google Sheet "SMT Finance – Patients FollowUp" dosyasının yerine geçmek:
hasta sirkülasyonu (Visit-1/2/3), klinik, tedavi, teklif / gerçekleşen fiyat, **hasta hasta komisyon tahsilatı**, giderler ve takvim.

> **Bu aşamada yok:** PDF, teklif modülü, ilaç / Norwood gibi medikal detaylar (gerekirse Notes'a yazılır).

---

## 1. İş Modeli (sistemin temel varsayımı)

- Hasta tedavi ücretini **doğrudan kliniğe** öder.
- Klinik bize **komisyon (hakediş)** öder. Bizim gelirimiz sadece bu komisyondur.
- Klinikler ay ay öder ama aksatabilir. Bu yüzden her ödeme **hasta / visit bazında** kayda girer.
- **Giderler** elle girilir (kira, SEO, sosyal medya, otel, bilet…).
- **Net = Komisyon tahsilatı − Giderler**, her zaman para birimi bazında.

---

## 2. Dil (i18n)

- Şimdi arayüz **sadece İngilizce** açılır.
- Altyapı baştan **TR/EN hazır**: tüm metinler `labels.en.ts` / `labels.tr.ts` dosyalarında, tüm lookup'larda `name_en` + `name_tr` var.
- TR'yi açmak = dil seçiciyi göstermek. Kod değişikliği gerekmez.

---

## 3. Mevcut Google Sheet'ten Öğrendiklerimiz

| Sekme | İçerik | Panelde karşılığı |
|---|---|---|
| **Patients** | 450 satır, ~238 farklı hasta. **Her satır = 1 visit + 1 tedavi** | `patients` + `visits` + `visit_treatments` |
| **Visits_Collections** | Para birimi ve klinik bazında komisyon, ödenen, kalan; aylık özet; teklif ve gerçek fiyat farkı; kur tablosu | Dashboard + Commissions + raporlar (otomatik hesap) |
| **Expenses** | Gider türü, tarih, döviz, tutar, ödenen, kalan, not | `expenses` |
| **Partners** | Klinikler + ajanslar (sektör, şehir, iletişim, başlangıç tarihi) | `partners` |
| **PatientStatistics** | Klinik, ülke, kaynak, tedavi ve ay bazında hasta sayıları | Reports sayfası (otomatik) |
| **TLookups** | Services, ExpenseTypes, Currency, Positions, Kurlar, Cities, Countries, Treatments, Stages, PaymentMethod, Source, Sector, Where | `lookups` tablosu |

**Sheet'teki tarih mantığı (panelde aynen korunur):**
- `PlannedDate` var, `ConfirmedDate` yok → 🟠 **Planned**
- `ConfirmedDate` var (bilet alındı) → 🟣 **Confirmed**
- `Completed` var → ✅ **Done** (artık gerçekleşen fiyat girilir, komisyon kesinleşir)
- Stage ayrıca: `Visit - 1/2/3`, `Revision`, `Cancelled`, `Postponed`

---

## 4. Ana Akış

```
Lead (TikTok, Event, Meta Ads…)
  → Hasta kaydı (ülke, şehir, kaynak, başlangıç kliniği)
  → Visit-1 planlandı            🟠 Planned     → komisyon: TAHMİNİ (offer price × oran)
  → Bilet alındı                 🟣 Confirmed   → komisyon: TAHMİNİ
  → Tedavi bitti                 ✅ Done        → real price girilir → komisyon: KESİN
  → Klinik öder (hasta hasta)    → kalan komisyon düşer
  → Visit-2 / Visit-3 / Revision (farklı klinik olabilir)
```

---

## 5. Sayfalar

### 5.1 Dashboard
- Bugün ve bu hafta gelen hastalar, yaklaşan 🟠 ve 🟣 visitler
- **Para birimi bazında kartlar:**
  - **Expected:** planlı ve onaylı visitlerin tahmini komisyonu (gelecek gelir)
  - **Earned:** biten visitlerin kesin komisyonu
  - **Collected:** kliniklerin ödediği
  - **To be collected:** biten ama ödenmeyen ← en önemli rakam
  - **Expenses** ve **Net**
- Kur tablosuyla "toplam GBP / EUR / TRY karşılığı" satırı (Sheet'teki gibi, sadece bilgi amaçlı)
- Klinik bazında "To be collected" listesi, en çok borcu olan üstte

### 5.2 Patients — Hastalar
- **Liste:** ID (hover → eklenme tarihi) · Ad + tel + email · Ülke + şehir · Kaynak · Klinik(ler) · Tedaviler (badge) · Sonraki visit (tarih + 🟠/🟣) · Kalan komisyon · ⭐ Rating · Aksiyonlar
- **Filtre:** ülke, şehir, kaynak, klinik, kategori, tedavi, visit durumu, tarih aralığı, "komisyonu kalanlar"
- **Hasta detay sayfası:**
  - **General:** kişisel bilgiler, ülke, şehir, kaynak, rating, koordinatör
  - **Visits:** Visit-1/2/3/Revision kartları. Her kartta klinik, tarihler, durum ve altında tedaviler (offer / real / oran / komisyon)
  - **Commission:** bu hastadan doğan, ödenen ve kalan komisyon, para birimi bazında
  - **Notes:** tarihli notlar

### 5.3 Calendar — Takvim ⭐ (zorunlu)
- Ay / hafta / gün görünümü
- Etkinlik metni: **"Hasta — Klinik — Tedavi"**
- Etkinlik süresi: confirmed tarihinden (yoksa planned tarihinden) completed tarihine kadar
- Renkler: 🟠 **Planned** · 🟣 **Confirmed** · ⚪ Done (gri) · Cancelled / Postponed gizli (filtreyle açılır)
- Tıklayınca hasta detayı açılır. Sürükle-bırak ile tarih değiştirilir.
- **Google Calendar senkronu** → Bölüm 8

### 5.4 Commissions — Tahsilat
- Klinik seç → hastaları listelenir, her satırda hak edilen, ödenen ve kalan
- **Toplu ödeme girişi:** klinik + para birimi + tarih + ödeme yöntemi + hesap ("Where") seç → kalanı olan visitler listelenir → her satıra ödenen tutar yazılır → kaydet
- **Aylık görünüm:** yıl / ay / para birimi bazında price, commission, paid, remained (Sheet'teki "Financial Status" tablosu)
- **Plan değişikliği raporu:** klinik bazında teklif fiyatı ile gerçek fiyat farkı ve komisyon farkı

### 5.5 Expenses — Giderler
- Liste ve form: gider türü, tarih, para birimi, toplam, ödenen, kalan, ödeme yöntemi, hesap, not
- Aylık ve tür bazında özet

### 5.6 Partners — Klinikler & Ajanslar
- Firma, yetkili kişi, sektör (Dental Clinic, Plastic Surgery Clinic…), şehir, ülke, iletişim, başlangıç tarihi, web sitesi, ⭐ rating, not
- Klinik detayında: hastaları, cirosu ve kalan komisyonu

### 5.7 Reports — İstatistik
Sheet'teki PatientStatistics sekmesinin otomatik hali:
- Klinik bazında tekil hasta ve visit sayısı
- Ülke bazında hasta sayısı
- Ay bazında planlı ve onaylı visitler
- Kaynak bazında kapanan satışlar
- Tedavi bazında dağılım

### 5.8 Admin — Lookup Yönetimi
Bondlio admin kalıbı (`name_en`, `name_tr`, `sort_order`, `is_active`), hiyerarşili:
- **Countries → Cities**
- **Treatment Categories → Treatments**
- **Sources** (+ varsayılan komisyon oranı)
- **Currencies** (+ güncel kur)
- **Stages**, **Payment Methods**, **Accounts (Where)**, **Sectors**, **Expense Types**, **Services**, **Positions**
- **Users:** 3 koordinatör, hepsi admin

---

## 6. Veritabanı

### 6.1 `lookups` — tek, hiyerarşik tablo

```sql
create table lookups (
  id          bigint generated always as identity primary key,
  type        text not null,
  parent_id   bigint references lookups(id),   -- city → country, treatment → category
  code        text,                            -- 'GBP', 'VISIT_1', 'TIKTOK' … (kodda sabit referans için)
  name_en     text not null,
  name_tr     text,
  sort_order  int default 0,
  is_active   boolean default true,
  extra       jsonb default '{}'               -- source: {"default_rate":20}, currency: {"symbol":"£","rate_to_gbp":1}
);
create index on lookups (type, parent_id);
```

| `type` | Değerler (Sheet'ten) |
|---|---|
| `country` | Australia, Belgium, Canada, Czech Republic, Denmark, Germany, Holland, Hungary, Ireland, Norway, Poland, South Korea, Spain, Switzerland, Turkey, U.A.E, United Kingdom, USA |
| `city` (parent = country) | London, Manchester, Warsaw, Krakow, Berlin … 41 şehir. Her şehir bir ülkeye bağlanacak |
| `treatment_category` | **Dental · Plastic Surgery · Hair Transplant · IVF · Heart Diseases** |
| `treatment` (parent = category) | Listeyi sen vereceksin. Mevcut 33 tedavinin önerilen eşlemesi 6.3'te |
| `source` | Ads - Google, Ads - Meta, Contact Form, Event, Facebook, Instagram, Reference, TikTok, WhatsApp, Youtube, Personal Touch, Clinic Own Patient, Website - Organic |
| `currency` | TRY, EUR, GBP, USD, AUD, CHF, CAD |
| `stage` | Visit - 1, Visit - 2, Visit - 3, Revision, Cancelled, Postponed |
| `payment_method` | Bank Transfer, Cash |
| `account` (Where) | Bank Account - SMT, Bank Account - TRP, Locked Case, Office - Antalya, Office - London, Personal Account - Adam, Personal Account - Magda |
| `sector` | Agency, Dental Clinic, ENT - KBB Clinic, Hair Transplant Clinic, Plastic Surgery Clinic |
| `expense_type` | Accountant - London, Ads Expenditure - META / TikTok, Food & Home & Shopping, Hotel, Office Expenditure - Antalya / London, Plane Ticket, Rent - Antalya / London Office, SEO Works, Social Media Works, Taxes - UK, Transportation, Wage, General Expense |
| `service` | Call Center Service, Patient Commission, Event Organization, Profit Share |
| `position` | Ads Manager, Call Center Agent, CEO / Founder, Co-Founder, Company, Event Coordinator, General Coordinator, Lawyer |

### 6.2 Ana tablolar

```sql
partners (                               -- klinikler + ajanslar
  id, company, contact_name,
  sector_id → lookups, city_id → lookups, country_id → lookups,
  phone, email, website, since date,
  rating smallint (0–5), notes, is_active
)

patients (
  id, full_name, phone, email, birth_date,
  country_id → lookups, city_id → lookups, source_id → lookups,
  first_clinic_id → partners,            -- başladığı klinik
  coordinator_id → profiles, agent_id → profiles (ileride),
  rating smallint (0–5), blacklist boolean, created_at
)

visits (                                 -- Visit-1 / 2 / 3 / Revision
  id, patient_id → patients,
  stage_id → lookups,                    -- Visit - 1 … Revision / Cancelled / Postponed
  clinic_id → partners,                  -- her visitte farklı klinik olabilir
  planned_date date,                     -- 🟠
  confirmed_date date,                   -- 🟣 bilet alındı
  completed_date date,                   -- ✅ tedavi bitti
  status text generated:                 -- cancelled/postponed > done > confirmed > planned
  gcal_event_id text,
  notes, created_at
)

visit_treatments (                       -- bir visitte birden çok tedavi olabilir
  id, visit_id → visits,
  treatment_id → lookups,
  quantity int default 1,
  currency_id → lookups,
  offer_price numeric,                   -- teklif / planlanan fiyat
  real_price numeric,                    -- gerçekleşen fiyat (tedavi bitince)
  commission_rate numeric,               -- kaynaktan gelir (genelde %20), elle değişir (%10, %15, %0 …)
  commission_expected numeric generated as offer_price × rate / 100
  commission_real     numeric generated as real_price  × rate / 100   -- null ise henüz kesin değil
)

commission_payments (                    -- klinik → bize, HASTA / VISIT bazında
  id, partner_id → partners,
  patient_id → patients, visit_id → visits,
  currency_id → lookups, amount numeric,
  paid_at date, period text ('2026-11'),
  payment_method_id → lookups, account_id → lookups,
  notes, created_at
)

expenses (
  id, expense_type_id → lookups, expense_date date,
  currency_id → lookups, cost_total numeric, paid_total numeric,
  left_total numeric generated as cost_total − paid_total,
  payment_method_id → lookups, account_id → lookups, notes
)

patient_notes (id, patient_id, user_id, body, created_at)
profiles      (id = auth.users.id, full_name, role 'admin' | 'agent')
```

### 6.3 Tedavi → Kategori (seed, 32 tedavi)

| Kategori | Tedaviler |
|---|---|
| **Dental** (20) | All on 4 · All on 6 · Bone Graft · Composite Bonding · Crowns - General · Crowns - Zirconium · Deep Cleaning · Dental Implant - Full Mouth · Dental Implant - General · Emax Veneers · General Treatment · Gum Treatment · Hollywood Smile · Implants - Zygomatic · Laminate Veneers · Root Canal Treatment · Sinus Lifting · Veneers - General · Veneers - Porcelain · Victim Treatment |
| **Plastic Surgery** (11) | BBL · Breast Augmentation · Breast Lifting · Breast Reduction · Ear Aesthetics · Eye surgery · Eyelid Operation · Face Lifting · Liposuction · Neck Lifting · Rhinoplasty |
| **Hair Transplant** (1) | Hair Transplantation |
| **IVF** | *(şimdilik boş, Admin'den eklenir)* |
| **Heart Diseases** | *(şimdilik boş, Admin'den eklenir)* |

Notlar:
- **General Treatment** Sheet'te sadece diş kliniklerinde (Medical Dental Turkey, AntlaraDental) kullanılmış (18 satır) → Dental.
- **Victim Treatment** → Dental'e koydum. Yanlışsa Admin'den tek tıkla taşınır.
- **Eye surgery** → Plastic Surgery.
- `Implants - Zagomatic` yazımı → **Implants - Zygomatic** olarak düzeltilir.

### 6.4 Hesaplama kuralları

- **Komisyon gösterimi:** `real_price` varsa kesin komisyon, yoksa offer price üzerinden **tahmini** komisyon. Arayüzde tahmini olanlar italik ya da "est." etiketiyle ayrılır.
- **Kesinleşme:** visit `completed` olunca real price zorunlu hale gelir.
- **Kalan (to be collected)** = Σ kesin komisyon (done visitler) − Σ ödemeler
- **Revision visit:** tedavi satırı açılırken komisyon oranı **varsayılan %0** gelir. Gerekirse elle değiştirilir (esnek).
- **Varsayılan oran sırası:** stage = Revision → %0, aksi halde hastanın kaynağının varsayılan oranı (genelde %20). Her satırda elle değiştirilebilir.
- **Para birimleri asla toplanmaz.** Kur tablosuyla dönüştürülmüş toplam sadece ek bilgi satırı olarak gösterilir.
- **Kurlar elle girilir:** Admin → Currencies ekranında her para biriminin GBP / EUR / TRY karşılığı ve "son güncelleme tarihi" tutulur. Dashboard'da kurun hangi tarihli olduğu yazar.
- Supabase view'ları: `v_visit_commission`, `v_patient_balance`, `v_clinic_balance`, `v_monthly_finance`, `v_plan_difference`

---

## 7. Kullanıcılar & Yetki

- 3 koordinatör, **hepsi admin**, herkes her şeyi görür
- `role` ve `agent_id` baştan var. Agent'lar gelince RLS ile "sadece kendi hastaları" kuralı eklenir, tablo değişmez.

---

## 8. Google Calendar Senkronu

| Adım | Ne yapar |
|---|---|
| **8a. Tek seferlik içe aktarım** | Mevcut takvimdeki etkinlikler okunur. Turuncu → planned, mor → confirmed. Sheet'ten gelen visitlerle eşlenir, eşleşmeyenler listelenir. |
| **8b. Panel → Google** | Visit oluşturulunca ya da değişince Google Calendar'a yazılır. Planned = *Tangerine* (turuncu), Confirmed = *Grape* (mor). |
| **8c. Google → Panel** (opsiyonel) | Google'da tarih değişirse panele yansır. |

Ana kaynak panel olur, Google Calendar onun aynası. Telefondan eskisi gibi bakılmaya devam edilir.

---

## 9. Sheet → Supabase Migrasyonu

1. **Lookup'lar:** TLookups sekmesinden aktarılır. Yazım hataları düzeltilir (`Karakow` → Krakow, `Zagomatic` → Zygomatic, `Northamphton` → Northampton, `Seul` → Seoul, `Kopenhag` → Copenhagen). Şehirler ülkelere bağlanır.
2. **Partners:** 12 kayıt, sektörleriyle birlikte.
3. **Hastalar:** Sheet'teki `#` satır numarası, hasta numarası değil. Hastalar **isimden** tekilleştirilir (~238 kişi), şüpheli eşleşmeler listelenir.
4. **Visits + tedaviler:** her satır = 1 visit + 1 tedavi. Aynı hasta ve aynı stage'e ait 8 grup var; bunlar tek visit altında birden fazla tedavi olarak birleştirilir.
5. **Ödemeler:** `PaidTotal > 0` olan her satır için bir commission_payment kaydı açılır. Ödeme tarihi Sheet'te yok, completed tarihi kullanılır ve "migrated" olarak işaretlenir.
6. **Giderler:** 61 kayıt.
7. **Kontrol:** panelin hesapladığı toplamlar Sheet'teki "Financial Status" toplamlarıyla birebir karşılaştırılır.

**Tespit edilen veri sorunları (migrasyonda raporlanacak):**
- Done olup real price'ı boş 11 satır
- Kaynağı boş 15, tedavisi boş 16, şehri boş 51 satır
- Ülke ile şehrin uyuşmadığı satırlar var (ör. Germany / Amsterdam)
- 2 hasta farklı kliniklerde görünüyor (beklenen durum, sadece kontrol için)

---

## 10. Faz Planı

| Faz | İçerik |
|---|---|
| **1** | Kurulum, Auth, i18n altyapısı, `lookups` ve Admin, Partners, Patients (liste + detay + notlar) |
| **2** | Visits ve tedaviler (offer / real / oran), **Takvim** (🟠/🟣) |
| **3** | Commission ödemeleri (hasta hasta), Commissions sayfası, Expenses, Dashboard |
| **4** | Sheet migrasyonu ve toplamların doğrulanması → Sheet'ten panele geçiş |
| **5** | Google Calendar senkronu (8a → 8b → 8c) |
| **6** | Reports sayfası |
| **Sonra** | TR dilinin açılması, agent rolü ve RLS |

---

## 11. Açık Sorular

**Karar verildi:**
- ✅ Alan adı: `smt.terapimedia.com`
- ✅ Kurlar elle girilir
- ✅ Revision: varsayılan komisyon yok (%0), elle değiştirilebilir
- ✅ Tedaviler: 32 tedavi, Dental / Plastic Surgery / Hair Transplant olarak ayrıldı. IVF ve Heart Diseases boş başlar.

**Hâlâ açık (başlamayı engellemez):**
1. **Para birimleri:** Lookup'ta GBP, EUR, USD, TRY dışında AUD, CHF ve CAD de var. Varsayılan önerim: 7'si de lookup'ta kalsın, dashboard'da sadece kullanılanlar görünsün.
2. **Services / Positions lookup'ları:** Şimdilik sadece aktarılıyor, ekranı yok.
