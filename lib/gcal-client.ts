'use client'

/** Browser → /api/gcal. Sync calls are fire-and-forget: a Google outage never blocks saving a visit. */
export async function gcal<T = Record<string, unknown>>(payload: Record<string, unknown>): Promise<{ ok: boolean; status: number; data: T }> {
  const res = await fetch('/api/gcal', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) })
  return { ok: res.ok, status: res.status, data: (await res.json().catch(() => ({}))) as T }
}

export function syncVisit(visitId: number) {
  gcal({ action: 'sync', visitId }).then((r) => {
    if (!r.ok && r.status !== 501) console.warn('Google Calendar sync failed', r.data)
  }).catch(() => {})
}

export function deleteGcalEvent(eventId: string | null | undefined) {
  if (!eventId) return
  gcal({ action: 'delete', eventId }).catch(() => {})
}
