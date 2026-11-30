'use client'

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { supabase } from '@/lib/supabase/client'
import type { Lang } from '@/lib/i18n'
import type { Lookup, LookupType, Partner, Profile } from '@/lib/types'

type Ctx = {
  lookups: Lookup[]
  partners: Partner[]
  /** Active partners that are not agencies (sector ≠ Agency). */
  clinics: Partner[]
  profiles: Profile[]
  loading: boolean
  reload: () => Promise<void>
  /** Active lookups of a type (optionally under a parent), sorted. */
  list: (type: LookupType, parentId?: number | null) => Lookup[]
  byId: (id: number | null | undefined) => Lookup | undefined
}

const LookupsContext = createContext<Ctx | null>(null)

async function fetchAll() {
  const sb = supabase()
  const [l, p, u] = await Promise.all([
    sb.from('lookups').select('*').order('type').order('sort_order').order('name_en'),
    sb.from('partners').select('*').order('company'),
    sb.from('profiles').select('id, full_name, role').order('full_name'),
  ])
  return {
    lookups: (l.data ?? []) as Lookup[],
    partners: (p.data ?? []) as Partner[],
    profiles: (u.data ?? []) as Profile[],
  }
}

export function LookupsProvider({ children }: { children: ReactNode }) {
  const [lookups, setLookups] = useState<Lookup[]>([])
  const [partners, setPartners] = useState<Partner[]>([])
  const [profiles, setProfiles] = useState<Profile[]>([])
  const [loading, setLoading] = useState(true)

  const apply = useCallback((d: Awaited<ReturnType<typeof fetchAll>>) => {
    setLookups(d.lookups)
    setPartners(d.partners)
    setProfiles(d.profiles)
    setLoading(false)
  }, [])

  const reload = useCallback(async () => apply(await fetchAll()), [apply])

  useEffect(() => {
    let alive = true
    fetchAll().then((d) => { if (alive) apply(d) })
    return () => { alive = false }
  }, [apply])

  const value = useMemo<Ctx>(() => {
    const map = new Map(lookups.map((l) => [l.id, l]))
    const agency = lookups.find((l) => l.type === 'sector' && l.name_en === 'Agency')?.id
    return {
      lookups, partners, profiles,
      clinics: partners.filter((p) => p.is_active && p.sector_id !== agency), loading, reload,
      list: (type, parentId) =>
        lookups.filter((l) => l.type === type && l.is_active && (parentId === undefined || l.parent_id === parentId)),
      byId: (id) => (id == null ? undefined : map.get(id)),
    }
  }, [lookups, partners, profiles, loading, reload])

  return <LookupsContext.Provider value={value}>{children}</LookupsContext.Provider>
}

export function useLookups() {
  const ctx = useContext(LookupsContext)
  if (!ctx) throw new Error('useLookups must be used inside LookupsProvider')
  return ctx
}

/** Display name of a lookup in the current language (falls back to English). */
export function showName(l: Lookup | undefined | null, lang: Lang): string {
  if (!l) return ''
  return (lang === 'tr' && l.name_tr) || l.name_en
}
