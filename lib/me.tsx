'use client'

import { useEffect, useState } from 'react'
import { useLookups } from '@/lib/lookups'
import { supabase } from '@/lib/supabase/client'

/** The signed-in user with their profile (name, role). */
export function useMe() {
  const { profiles } = useLookups()
  const [user, setUser] = useState<{ id: string; email: string } | null>(null)

  useEffect(() => {
    let alive = true
    supabase().auth.getUser().then(({ data }) => {
      if (alive && data.user) setUser({ id: data.user.id, email: data.user.email ?? '' })
    })
    return () => { alive = false }
  }, [])

  const profile = profiles.find((p) => p.id === user?.id)
  const name = profile?.full_name && profile.full_name !== user?.email ? profile.full_name : ''
  return {
    id: user?.id ?? null,
    email: user?.email ?? '',
    name,
    role: profile?.role ?? null,
    isAdmin: profile?.role === 'admin',
    ready: !!user && !!profile,
  }
}

export const ROLE_COLOR: Record<string, string> = { admin: '#0F766E', coordinator: '#0EA5E9', agent: '#8B5CF6' }
