# SMT — Patient Follow-up Panel

Next.js 16 (App Router) · Supabase · TanStack Table v8 · Tailwind 4 · Lucide · TypeScript
Plan: see [TASLAK.md](TASLAK.md).

## First-time setup

1. **Database** — Supabase → SQL Editor, run in order:
   - `supabase/migrations/001_schema.sql`
   - `supabase/migrations/002_seed_lookups.sql`
2. **Users** — Supabase → Authentication → Users → *Add user* (email + password) for each coordinator.
   A `profiles` row is created automatically; set `full_name` in Table Editor → `profiles`.
3. **Env** — `.env.local` holds `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (see `.env.example`).
4. Run:

```bash
npm install
npm run dev     # http://localhost:3000
```

## Structure

| Path | What |
|---|---|
| `proxy.ts` | Session refresh + `/dashboard` guard (Next 16 replaces `middleware`) |
| `lib/i18n.tsx` | EN/TR labels; `SHOW_LANG_SWITCH` turns on the language switch |
| `lib/lookups.tsx` | Loads lookups / partners / profiles once; `list()`, `byId()`, `showName()` |
| `app/dashboard/admin` | Lookup management (countries→cities, categories→treatments, …) |
| `app/dashboard/partners` | Clinics & agencies |
| `app/dashboard/patients` | Patient list + detail (`[id]`) with notes |
