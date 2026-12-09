// Server-only: talks to Google Calendar with a service account (no extra npm package).
//
// Env (Vercel → Settings → Environment Variables, NOT prefixed with NEXT_PUBLIC_):
//   GOOGLE_SERVICE_ACCOUNT_EMAIL  smt-calendar@<project>.iam.gserviceaccount.com
//   GOOGLE_PRIVATE_KEY            the "private_key" from the JSON key file (\n kept as-is)
//   GOOGLE_CALENDAR_ID            the calendar's ID (Calendar settings → "Integrate calendar")
// The calendar must be shared with the service-account email ("Make changes to events").
import { createSign } from 'node:crypto'

export function gcalConfigured(): boolean {
  return !!(process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL && process.env.GOOGLE_PRIVATE_KEY && process.env.GOOGLE_CALENDAR_ID)
}

/**
 * Accepts the key however it was pasted into Vercel — with or without surrounding quotes, with literal "\n",
 * real line breaks, flattened onto one line, or even the whole JSON key file — and rebuilds a clean PEM.
 */
export function normalizePrivateKey(raw: string): string {
  let k = raw.trim()
  if (k.startsWith('{')) {
    try { k = String(JSON.parse(k).private_key ?? '') } catch { /* not JSON */ }
  }
  k = k.replace(/^["']+|["']+$/g, '').replace(/\\+n/g, '\n').replace(/\r/g, '')
  const m = k.match(/-----BEGIN ([A-Z ]*PRIVATE KEY)-----([\s\S]*?)-----END \1-----/)
  if (!m) throw new Error('GOOGLE_PRIVATE_KEY does not look like a private key (missing BEGIN/END PRIVATE KEY lines)')
  const body = m[2].replace(/[^A-Za-z0-9+/=]/g, '')
  return `-----BEGIN ${m[1]}-----\n${body.match(/.{1,64}/g)!.join('\n')}\n-----END ${m[1]}-----\n`
}

let cached: { token: string; exp: number } | null = null

async function accessToken(): Promise<string> {
  if (cached && cached.exp > Date.now() + 60_000) return cached.token
  const email = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL!
  const key = normalizePrivateKey(process.env.GOOGLE_PRIVATE_KEY!)
  const now = Math.floor(Date.now() / 1000)
  const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url')
  const unsigned = `${b64({ alg: 'RS256', typ: 'JWT' })}.${b64({
    iss: email,
    scope: 'https://www.googleapis.com/auth/calendar.events',
    aud: 'https://oauth2.googleapis.com/token',
    iat: now,
    exp: now + 3600,
  })}`
  const signature = createSign('RSA-SHA256').update(unsigned).sign(key).toString('base64url')
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${unsigned}.${signature}` }),
  })
  if (!res.ok) throw new Error(`Google auth failed: ${res.status} ${await res.text()}`)
  const json = (await res.json()) as { access_token: string; expires_in: number }
  cached = { token: json.access_token, exp: Date.now() + json.expires_in * 1000 }
  return cached.token
}

const base = () => `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(process.env.GOOGLE_CALENDAR_ID!)}/events`

async function call(path: string, init: RequestInit = {}) {
  const res = await fetch(base() + path, {
    ...init,
    headers: { Authorization: `Bearer ${await accessToken()}`, 'Content-Type': 'application/json', ...(init.headers ?? {}) },
  })
  return res
}

export type GEvent = {
  id: string
  summary?: string
  colorId?: string
  start: { date?: string; dateTime?: string }
  end: { date?: string; dateTime?: string }
  htmlLink?: string
  extendedProperties?: { private?: Record<string, string> }
}

export async function listEvents(timeMin: string, timeMax: string): Promise<GEvent[]> {
  const out: GEvent[] = []
  let pageToken: string | undefined
  do {
    const q = new URLSearchParams({ timeMin, timeMax, singleEvents: 'true', orderBy: 'startTime', maxResults: '2500' })
    if (pageToken) q.set('pageToken', pageToken)
    const res = await call(`?${q}`)
    if (!res.ok) throw new Error(`Google list failed: ${res.status} ${await res.text()}`)
    const json = (await res.json()) as { items: GEvent[]; nextPageToken?: string }
    out.push(...json.items)
    pageToken = json.nextPageToken
  } while (pageToken)
  return out
}

/** Create (eventId null) or update an event; returns its id. Recreates it if it was deleted in Google. */
export async function upsertEvent(eventId: string | null, body: object): Promise<string> {
  if (eventId) {
    const res = await call(`/${encodeURIComponent(eventId)}`, { method: 'PATCH', body: JSON.stringify(body) })
    if (res.ok) return ((await res.json()) as GEvent).id
    if (res.status !== 404 && res.status !== 410) throw new Error(`Google update failed: ${res.status} ${await res.text()}`)
  }
  const res = await call('', { method: 'POST', body: JSON.stringify(body) })
  if (!res.ok) throw new Error(`Google create failed: ${res.status} ${await res.text()}`)
  return ((await res.json()) as GEvent).id
}

export async function deleteEvent(eventId: string): Promise<void> {
  const res = await call(`/${encodeURIComponent(eventId)}`, { method: 'DELETE' })
  if (!res.ok && res.status !== 404 && res.status !== 410) throw new Error(`Google delete failed: ${res.status} ${await res.text()}`)
}

/** Google Calendar event colours (colorId 1–11): 4 = Flamingo (planned), 1 = Lavender (confirmed), 8 = Graphite (done). */
export const GCAL_COLOR = { planned: '4', confirmed: '1', done: '8' } as const
