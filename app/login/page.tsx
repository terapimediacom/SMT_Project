'use client'

import { useState } from 'react'
import Image from 'next/image'
import { useRouter } from 'next/navigation'
import { supabase } from '@/lib/supabase/client'
import { getLabels } from '@/lib/i18n'

export default function LoginPage() {
  const t = getLabels('en')
  const router = useRouter()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    const { error } = await supabase().auth.signInWithPassword({ email, password })
    setBusy(false)
    if (error) return setError(t.loginFailed)
    router.replace('/dashboard')
    router.refresh()
  }

  return (
    <div className="min-h-screen flex items-center justify-center p-4">
      <form onSubmit={onSubmit} className="card w-full max-w-sm p-8 space-y-4">
        <div className="text-center mb-2">
          <Image src="/logo-smt.png" alt="Safe Medical Travel" width={126} height={50} priority className="mx-auto" />
          <div className="mt-2 text-sm" style={{ color: 'var(--muted)' }}>Patient Follow-up</div>
        </div>
        <div>
          <label className="label">{t.email}</label>
          <input className="input" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
        <div>
          <label className="label">{t.password}</label>
          <input className="input" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
        </div>
        {error && <p className="text-sm text-red-600">{error}</p>}
        <button className="btn btn-primary w-full justify-center" disabled={busy}>{busy ? t.loading : t.signIn}</button>
      </form>
    </div>
  )
}
