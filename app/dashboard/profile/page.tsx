'use client'

import { useState } from 'react'
import { KeyRound, Languages, UserRound } from 'lucide-react'
import { Field, PageHeader } from '@/components/ui'
import { useLang } from '@/lib/i18n'
import { useLookups } from '@/lib/lookups'
import { ROLE_COLOR, useMe } from '@/lib/me'
import { supabase } from '@/lib/supabase/client'

/** My profile: account details, my name, language and password. */
export default function ProfilePage() {
  const { t, lang, setLang } = useLang()
  const { reload } = useLookups()
  const me = useMe()
  const [name, setName] = useState<string | null>(null)
  const [pw, setPw] = useState('')
  const [pw2, setPw2] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [nameMsg, setNameMsg] = useState('')

  const shownName = name ?? me.name

  async function saveName() {
    if (!me.id || !shownName.trim()) return
    const { error } = await supabase().from('profiles').update({ full_name: shownName.trim() }).eq('id', me.id)
    setNameMsg(error ? error.message : '✓')
    if (!error) reload()
  }

  async function changePassword() {
    if (pw.length < 8) return setMsg({ ok: false, text: t.passwordRule })
    if (pw !== pw2) return setMsg({ ok: false, text: t.passwordsDiffer })
    setBusy(true)
    const { error } = await supabase().auth.updateUser({ password: pw })
    setBusy(false)
    if (error) return setMsg({ ok: false, text: error.message })
    setPw(''); setPw2('')
    setMsg({ ok: true, text: t.passwordChanged })
  }

  const head = (icon: React.ReactNode, title: string) => (
    <div className="flex items-center gap-2 px-4 py-3 text-sm font-semibold" style={{ background: 'var(--page-tint)', borderBottom: '1px solid var(--border)' }}>{icon} {title}</div>
  )

  return (
    <div className="max-w-xl space-y-3">
      <PageHeader title={t.myProfile} />

      <section className="card overflow-hidden">
        {head(<UserRound size={16} color="var(--brand)" />, t.accountDetails)}
        <div className="space-y-3 p-4">
          <Field label={t.fullName}>
            <div className="flex gap-2">
              <input className="input" value={shownName} onChange={(e) => { setName(e.target.value); setNameMsg('') }} />
              <button className="btn btn-ghost" onClick={saveName}>{t.save}</button>
            </div>
            {nameMsg && <p className="mt-1 text-xs" style={{ color: nameMsg === '✓' ? '#15803D' : '#DC2626' }}>{nameMsg}</p>}
          </Field>
          <div className="flex justify-between text-sm"><span style={{ color: '#6B7280' }}>{t.email}</span><span className="font-semibold">{me.email || '—'}</span></div>
          <div className="flex justify-between text-sm">
            <span style={{ color: '#6B7280' }}>{t.role}</span>
            <span className="font-semibold" style={{ color: me.role ? ROLE_COLOR[me.role] : undefined }}>{me.role ? t.roles[me.role] : '—'}</span>
          </div>
          <p className="text-[11px]" style={{ color: 'var(--muted)' }}>{t.roleAskAdmin}</p>
        </div>
      </section>

      <section className="card overflow-hidden">
        {head(<Languages size={16} color="var(--brand)" />, t.language)}
        <div className="flex gap-2 p-4">
          {(['en', 'tr'] as const).map((l) => (
            <button key={l} onClick={() => setLang(l)} className="rounded-xl px-4 py-2 text-sm font-semibold"
              style={lang === l ? { background: 'var(--brand)', color: '#fff' } : { border: '1px solid var(--border)' }}>
              {l === 'tr' ? 'Türkçe' : 'English'}
            </button>
          ))}
        </div>
      </section>

      <section className="card overflow-hidden">
        {head(<KeyRound size={16} color="var(--brand)" />, t.changePassword)}
        <div className="space-y-3 p-4">
          <Field label={t.newPassword}><input className="input" type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} /></Field>
          <Field label={t.newPasswordAgain}><input className="input" type="password" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} /></Field>
          {msg && <p className="text-sm" style={{ color: msg.ok ? '#15803D' : '#DC2626' }}>{msg.text}</p>}
          <button className="btn btn-primary" disabled={busy || !pw} onClick={changePassword}>{busy ? t.saving : t.changePassword}</button>
        </div>
      </section>
    </div>
  )
}
