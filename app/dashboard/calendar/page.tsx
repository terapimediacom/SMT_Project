'use client'

import { useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import FullCalendar from '@fullcalendar/react'
import dayGridPlugin from '@fullcalendar/react/daygrid'
import timeGridPlugin from '@fullcalendar/react/timegrid'
import interactionPlugin from '@fullcalendar/react/interaction'
import classicThemePlugin from '@fullcalendar/react/themes/classic'
import trLocale from '@fullcalendar/react/locales/tr'
import type { EventDropInfo, EventInput } from '@fullcalendar/react'
import '@fullcalendar/react/skeleton.css'
import '@fullcalendar/react/themes/classic/theme.css'
import '@fullcalendar/react/themes/classic/palette.css'
import { PageHeader } from '@/components/ui'
import { useLang } from '@/lib/i18n'
import { showName, useLookups } from '@/lib/lookups'
import { supabase } from '@/lib/supabase/client'
import { syncVisit } from '@/lib/gcal-client'
import type { Visit, VisitStatus } from '@/lib/types'
import { STATUS_COLORS, visitStart } from '@/lib/visits'

type CalVisit = Visit & {
  patient: { id: number; full_name: string } | null
  visit_treatments: { treatment_id: number | null }[]
}

async function fetchCalendarVisits() {
  const { data } = await supabase()
    .from('visits')
    .select('*, patient:patients(id, full_name), visit_treatments(treatment_id)')
  return (data ?? []) as CalVisit[]
}

/** 'YYYY-MM-DD' + n days, computed in UTC so time zones / DST can't shift the date. */
function addDays(d: string, n: number): string {
  const [y, m, day] = d.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, day + n)).toISOString().slice(0, 10)
}

function dayDiff(a: Date, b: Date): number {
  return Math.round((Date.UTC(b.getFullYear(), b.getMonth(), b.getDate()) - Date.UTC(a.getFullYear(), a.getMonth(), a.getDate())) / 86400000)
}

const VISIBLE: VisitStatus[] = ['planned', 'confirmed', 'done']
const HIDDEN: VisitStatus[] = ['cancelled', 'postponed']

export default function CalendarPage() {
  const { t, lang } = useLang()
  const { byId, partners, clinics } = useLookups()
  const router = useRouter()
  const [visits, setVisits] = useState<CalVisit[]>([])
  const [clinic, setClinic] = useState<number | null>(null)
  const [statuses, setStatuses] = useState<VisitStatus[]>(VISIBLE)
  const [showHidden, setShowHidden] = useState(false)

  useEffect(() => {
    let alive = true
    fetchCalendarVisits().then((v) => { if (alive) setVisits(v) })
    return () => { alive = false }
  }, [])

  const events = useMemo<EventInput[]>(() => visits
    .filter((v) => visitStart(v))
    .filter((v) => statuses.includes(v.status) || (showHidden && HIDDEN.includes(v.status)))
    .filter((v) => clinic == null || v.clinic_id === clinic)
    .map((v) => {
      const start = visitStart(v)!
      const end = v.completed_date && v.completed_date >= start ? addDays(v.completed_date, 1) : addDays(start, 1)
      const clinicName = partners.find((p) => p.id === v.clinic_id)?.company
      const treatments = [...new Set(v.visit_treatments.map((x) => showName(byId(x.treatment_id), lang)).filter(Boolean))].join(', ')
      const c = STATUS_COLORS[v.status]
      return {
        id: String(v.id),
        title: [v.patient?.full_name, clinicName, treatments].filter(Boolean).join(' — '),
        start,
        end,
        allDay: true,
        // FullCalendar v7 takes `color` + `contrastColor` (v6's backgroundColor/textColor are ignored)
        color: c.solid,
        contrastColor: c.text,
        editable: v.status === 'planned' || v.status === 'confirmed',
        extendedProps: { visitId: v.id, patientId: v.patient_id },
      }
    }), [visits, statuses, showHidden, clinic, partners, byId, lang])

  /** Dragging moves the date that drives the event (confirmed or planned) and keeps the stay length. */
  async function onDrop(info: EventDropInfo) {
    const v = visits.find((x) => x.id === Number(info.event.id))
    if (!v || !info.event.start || !info.oldEvent.start) return info.revert()
    const n = dayDiff(info.oldEvent.start, info.event.start)
    if (n === 0) return
    const patch: Partial<Visit> = v.confirmed_date
      ? { confirmed_date: addDays(v.confirmed_date, n) }
      : { planned_date: addDays(v.planned_date!, n) }
    if (v.completed_date) patch.completed_date = addDays(v.completed_date, n)

    const { error } = await supabase().from('visits').update(patch).eq('id', v.id)
    if (error) { alert(error.message); return info.revert() }
    setVisits((all) => all.map((x) => (x.id === v.id ? { ...x, ...patch } : x)))
    syncVisit(v.id)
  }

  const toggleStatus = (s: VisitStatus) =>
    setStatuses((cur) => (cur.includes(s) ? cur.filter((x) => x !== s) : [...cur, s]))

  return (
    <div>
      <PageHeader title={t.calendar}>
        {VISIBLE.map((s) => {
          const on = statuses.includes(s)
          const c = STATUS_COLORS[s]
          return (
            <button
              key={s}
              onClick={() => toggleStatus(s)}
              className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium"
              style={on ? { background: c.bg, color: c.fg, borderColor: c.solid } : { color: '#9CA3AF', borderColor: 'var(--border)' }}
            >
              <span className="h-2 w-2 rounded-full" style={{ background: on ? c.solid : '#D1D5DB' }} />
              {t.statusLabels[s]}
            </button>
          )
        })}
        <label className="flex items-center gap-1.5 text-xs" style={{ color: '#6B7280' }}>
          <input type="checkbox" checked={showHidden} onChange={(e) => setShowHidden(e.target.checked)} /> {t.showHidden}
        </label>
        <select className="input !w-52" value={clinic ?? ''} onChange={(e) => setClinic(e.target.value ? Number(e.target.value) : null)}>
          <option value="">{t.clinic}: {t.all}</option>
          {clinics.map((c) => <option key={c.id} value={c.id}>{c.company}</option>)}
        </select>
      </PageHeader>

      <div className="card p-4 smt-calendar">
        <FullCalendar
          plugins={[dayGridPlugin, timeGridPlugin, interactionPlugin, classicThemePlugin]}
          initialView="dayGridMonth"
          locale={lang === 'tr' ? trLocale : 'en-gb'}
          firstDay={1}
          headerToolbar={{ start: 'prev,next today', center: 'title', end: 'dayGridMonth,dayGridWeek,timeGridDay' }}
          height="auto"
          dayMaxEvents={4}
          events={events}
          editable
          eventDurationEditable={false}
          eventDrop={onDrop}
          eventClick={(info) => router.push(`/dashboard/patients/${info.event.extendedProps.patientId}`)}
        />
      </div>
      <p className="mt-2 text-xs" style={{ color: 'var(--muted)' }}>{t.dragHint}</p>
    </div>
  )
}
