import { GCAL_COLOR, deleteEvent, gcalConfigured, listEvents, upsertEvent } from '@/lib/google-calendar'
import { supabaseServer } from '@/lib/supabase/server'

/**
 * Google Calendar sync — the panel is the source of truth, Google Calendar is its mirror.
 *
 * POST { action: 'status' }                               → { configured }
 * POST { action: 'sync', visitId }                        → create / update / remove the visit's event
 * POST { action: 'delete', eventId }                      → remove an event (visit was deleted)
 * POST { action: 'list', from, to }                       → events in Google (for matching old events)
 * POST { action: 'link', links: [{ visitId, eventId }] }  → remember which existing event belongs to a visit
 * POST { action: 'pushAll' }                              → create events for future visits that have none
 */

type VisitRow = {
  id: number
  patient_id: number
  status: 'planned' | 'confirmed' | 'done' | 'cancelled' | 'postponed'
  planned_date: string | null
  confirmed_date: string | null
  completed_date: string | null
  gcal_event_id: string | null
  notes: string | null
  patient: { full_name: string } | null
  clinic: { company: string } | null
  stage: { name_en: string } | null
  visit_treatments: { treatment: { name_en: string } | null }[]
}

const VISIT_SELECT =
  'id, patient_id, status, planned_date, confirmed_date, completed_date, gcal_event_id, notes, ' +
  'patient:patients(full_name), clinic:partners(company), stage:lookups!visits_stage_id_fkey(name_en), ' +
  'visit_treatments(treatment:lookups!visit_treatments_treatment_id_fkey(name_en))'

function addDays(d: string, n: number) {
  const [y, m, day] = d.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, day + n)).toISOString().slice(0, 10)
}

function eventBody(v: VisitRow, origin: string) {
  const start = (v.confirmed_date ?? v.planned_date)!
  const end = v.completed_date && v.completed_date >= start ? addDays(v.completed_date, 1) : addDays(start, 1)
  const treatments = [...new Set(v.visit_treatments.map((t) => t.treatment?.name_en).filter(Boolean))].join(', ')
  const color = v.status === 'done' ? GCAL_COLOR.done : v.status === 'confirmed' ? GCAL_COLOR.confirmed : GCAL_COLOR.planned
  return {
    summary: [v.patient?.full_name, v.clinic?.company, treatments].filter(Boolean).join(' — '),
    description: [v.stage?.name_en, v.notes, `${origin}/dashboard/patients/${v.patient_id}?tab=visits`].filter(Boolean).join('\n'),
    start: { date: start },
    end: { date: end },
    colorId: color,
    extendedProperties: { private: { smtVisitId: String(v.id) } },
  }
}

export async function POST(request: Request) {
  const sb = await supabaseServer()
  const { data: { user } } = await sb.auth.getUser()
  if (!user) return Response.json({ error: 'unauthorized' }, { status: 401 })

  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>
  if (body.action === 'status') return Response.json({ configured: gcalConfigured() })
  if (!gcalConfigured()) return Response.json({ error: 'not_configured' }, { status: 501 })

  const origin = new URL(request.url).origin

  try {
    const syncOne = async (v: VisitRow) => {
      const hasDate = !!(v.confirmed_date ?? v.planned_date)
      if (v.status === 'cancelled' || v.status === 'postponed' || !hasDate) {
        if (v.gcal_event_id) {
          await deleteEvent(v.gcal_event_id)
          await sb.from('visits').update({ gcal_event_id: null }).eq('id', v.id)
        }
        return null
      }
      const id = await upsertEvent(v.gcal_event_id, eventBody(v, origin))
      if (id !== v.gcal_event_id) await sb.from('visits').update({ gcal_event_id: id }).eq('id', v.id)
      return id
    }

    switch (body.action) {
      case 'sync': {
        const { data, error } = await sb.from('visits').select(VISIT_SELECT).eq('id', Number(body.visitId)).maybeSingle()
        if (error) throw new Error(error.message)
        if (!data) return Response.json({ error: 'visit not found' }, { status: 404 })
        return Response.json({ eventId: await syncOne(data as unknown as VisitRow) })
      }
      case 'delete': {
        if (typeof body.eventId === 'string' && body.eventId) await deleteEvent(body.eventId)
        return Response.json({ ok: true })
      }
      case 'list': {
        const events = await listEvents(`${body.from}T00:00:00Z`, `${body.to}T23:59:59Z`)
        return Response.json({
          events: events.map((e) => ({
            id: e.id,
            summary: e.summary ?? '',
            colorId: e.colorId ?? null,
            start: (e.start.date ?? e.start.dateTime ?? '').slice(0, 10),
            visitId: e.extendedProperties?.private?.smtVisitId ?? null,
          })),
        })
      }
      case 'link': {
        const links = (body.links as { visitId: number; eventId: string }[]) ?? []
        for (const l of links) await sb.from('visits').update({ gcal_event_id: l.eventId }).eq('id', l.visitId)
        // bring the linked events in line with the panel (title, colour, dates)
        const { data } = await sb.from('visits').select(VISIT_SELECT).in('id', links.map((l) => l.visitId))
        for (const v of (data ?? []) as unknown as VisitRow[]) await syncOne(v)
        return Response.json({ linked: links.length })
      }
      case 'pushAll': {
        const today = new Date().toISOString().slice(0, 10)
        const { data, error } = await sb.from('visits').select(VISIT_SELECT)
          .is('gcal_event_id', null).in('status', ['planned', 'confirmed'])
        if (error) throw new Error(error.message)
        const todo = ((data ?? []) as unknown as VisitRow[]).filter((v) => (v.confirmed_date ?? v.planned_date ?? '') >= today)
        let created = 0
        for (const v of todo) if (await syncOne(v)) created++
        return Response.json({ created })
      }
      default:
        return Response.json({ error: 'unknown action' }, { status: 400 })
    }
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : String(e) }, { status: 502 })
  }
}
