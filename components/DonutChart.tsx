'use client'

import { useState } from 'react'

/** Validated categorical palette (dataviz skill, light mode) — fixed order, never cycled. */
const SERIES = ['#2a78d6', '#eb6834', '#1baf7a', '#eda100', '#e87ba4', '#6250d6']
const OTHER = '#9CA3AF'

export type Slice = { label: string; value: number }

/**
 * Donut with a legend that names every slice with its count and share, so colour never carries the data alone.
 * Shows the top `max` slices; the rest fold into "Other".
 */
export function DonutChart({ data, otherLabel, centerLabel, max = 6 }: { data: Slice[]; otherLabel: string; centerLabel: string; max?: number }) {
  const [hover, setHover] = useState<number | null>(null)
  const sorted = [...data].filter((d) => d.value > 0).sort((a, b) => b.value - a.value)
  const top = sorted.slice(0, max)
  const rest = sorted.slice(max).reduce((s, d) => s + d.value, 0)
  const slices = rest > 0 ? [...top, { label: otherLabel, value: rest }] : top
  const total = slices.reduce((s, d) => s + d.value, 0)
  const color = (i: number) => (rest > 0 && i === slices.length - 1 ? OTHER : SERIES[i])

  const R = 42
  const C = 2 * Math.PI * R
  const GAP = slices.length > 1 ? 1.2 : 0 // surface gap between segments
  // where each segment starts along the circle
  const starts = slices.map((_, i) => slices.slice(0, i).reduce((a, d) => a + d.value, 0))

  if (!total) return null
  const shown = hover != null ? slices[hover] : null

  return (
    <div className="flex flex-wrap items-center gap-5">
      <svg viewBox="0 0 120 120" className="h-40 w-40 shrink-0 -rotate-90" role="img" aria-label={slices.map((s) => `${s.label} ${s.value}`).join(', ')}>
        <circle cx="60" cy="60" r={R} fill="none" stroke="#F3F4F6" strokeWidth="18" />
        {slices.map((s, i) => {
          const len = (s.value / total) * C
          const offset = (starts[i] / total) * C
          return (
            <circle key={s.label} cx="60" cy="60" r={R} fill="none" stroke={color(i)} strokeWidth={hover === i ? 21 : 18}
              strokeDasharray={`${Math.max(0, len - GAP)} ${C}`} strokeDashoffset={-offset}
              onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)} style={{ cursor: 'default', transition: 'stroke-width .15s' }}>
              <title>{`${s.label}: ${s.value} (${Math.round((s.value / total) * 100)}%)`}</title>
            </circle>
          )
        })}
        <g className="rotate-90" style={{ transformOrigin: '60px 60px' }}>
          <text x="60" y="58" textAnchor="middle" className="fill-[#374151] text-[20px] font-bold">{shown ? shown.value : total}</text>
          <text x="60" y="74" textAnchor="middle" className="fill-[#6B7280] text-[9px]">{shown ? `${Math.round((shown.value / total) * 100)}%` : centerLabel}</text>
        </g>
      </svg>
      <ul className="min-w-40 flex-1 space-y-1.5 text-sm">
        {slices.map((s, i) => (
          <li key={s.label} className="flex items-center gap-2 rounded px-1" style={{ background: hover === i ? '#F7F6FB' : undefined }}
            onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}>
            <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: color(i) }} />
            <span className="min-w-0 flex-1 truncate">{s.label}</span>
            <span className="tabular-nums font-semibold">{s.value}</span>
            <span className="w-10 text-right text-xs tabular-nums" style={{ color: '#6B7280' }}>{Math.round((s.value / total) * 100)}%</span>
          </li>
        ))}
      </ul>
    </div>
  )
}
