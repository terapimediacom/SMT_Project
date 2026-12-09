'use client'

import { useCallback, useEffect, useState } from 'react'
import { KeyRound, Lock, Pencil, Plus, ShieldCheck, Unlock, Wand2 } from 'lucide-react'
import { Field, Modal, PageHeader, fmtDate } from '@/components/ui'
import { useLang } from '@/lib/i18n'
import { useLookups } from '@/lib/lookups'
import { ROLE_COLOR, useMe } from '@/lib/me'
import type { Profile } from '@/lib/types'

type Login = { id: string; email: string; last_sign_in_at: string | null; blocked: boolean }
type Role = Profile['role']
const ROLES: Role[] = ['admin', 'coordinator', 'agent']

async function api(method: 'GET' | 'POST' | 'PATCH', body?: object) {
  const res = await fetch('/api/users', { method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined })
  const data = await res.json().catch(() => ({}))
  return { ok: res.ok, status: res.status, data }
}

/** A readable random password: 12 characters, no look-alikes (0/O, 1/l). */
function makePassword() {
  const chars = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  const a = new Uint32Array(12)
  crypto.getRandomValues(a)
  return [...a].map((n) => chars[n % chars.length]).join('')
}

/** Admin → Users: coordinators and their logins (create, role, password, block). */
export default function UsersPage() {
  const { t } = useLang()
  const { profiles, reload } = useLookups()
  const me = useMe()
  const [logins, setLogins] = useState<Login[] | null>(null)
  const [missingKey, setMissingKey] = useState(false)
  const [modal, setModal] = useState<{ mode: 'new' } | { mode: 'edit' | 'password'; profile: Profile } | null>(null)
  const [msg, setMsg] = useState('')

  const loadLogins = useCallback(async () => {
    const r = await api('GET')
    if (r.status === 501) setMissingKey(true)
    else if (r.ok) setLogins(r.data as Login[])
  }, [])
  useEffect(() => {
    let alive = true
    api('GET').then((r) => {
      if (!alive) return
      if (r.status === 501) setMissingKey(true)
      else if (r.ok) setLogins(r.data as Login[])
    })
    return () => { alive = false }
  }, [])

  const refresh = async () => { await Promise.all([reload(), loadLogins()]) }

  async function toggleBlock(p: Profile, blocked: boolean) {
    if (!confirm(blocked ? t.confirmBlock : t.confirmUnblock)) return
    const r = await api('PATCH', { id: p.id, blocked })
    setMsg(r.ok ? '' : r.data.error)
    refresh()
  }

  if (me.ready && !me.isAdmin) return <div className="card p-10 text-center text-sm" style={{ color: 'var(--muted)' }}>{t.adminsOnly}</div>

  const login = (id: string) => logins?.find((l) => l.id === id)
  const sorted = [...profiles].sort((a, b) => (a.full_name ?? '').localeCompare(b.full_name ?? ''))

  return (
    <div className="space-y-3">
      <PageHeader title={t.users}>
        <button className="btn btn-primary" disabled={missingKey} onClick={() => setModal({ mode: 'new' })}><Plus size={16} /> {t.newUser}</button>
      </PageHeader>

      {missingKey && (
        <div className="card p-4 text-sm" style={{ background: '#FFF7ED', borderColor: '#FED7AA' }}>
          <p className="font-semibold" style={{ color: '#9A3412' }}>{t.secretKeyMissing}</p>
          <p className="mt-1" style={{ color: '#9A3412' }}>{t.secretKeyHint}</p>
          <code className="mt-2 block rounded bg-white p-2 text-xs">SUPABASE_SECRET_KEY=sb_secret_…</code>
        </div>
      )}
      {msg && <p className="text-sm text-red-600">{msg}</p>}

      <div className="card overflow-hidden">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs" style={{ background: 'var(--page-tint)', color: 'var(--tint-text)', borderBottom: '1px solid var(--border)' }}>
              <th className="px-4 py-3 font-semibold">{t.fullName}</th>
              <th className="px-4 py-3 font-semibold">{t.email}</th>
              <th className="px-4 py-3 font-semibold">{t.role}</th>
              <th className="px-4 py-3 font-semibold">{t.lastSignIn}</th>
              <th className="px-4 py-3 font-semibold">{t.status}</th>
              <th className="w-32 px-4 py-3" />
            </tr>
          </thead>
          <tbody>
            {sorted.map((p) => {
              const l = login(p.id)
              const self = p.id === me.id
              return (
                <tr key={p.id} style={{ borderBottom: '1px solid #E5E7EB', opacity: l?.blocked ? 0.55 : 1 }}>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2.5">
                      <span className="flex h-8 w-8 items-center justify-center rounded-full text-xs font-bold text-white" style={{ background: ROLE_COLOR[p.role] ?? '#9CA3AF' }}>
                        {(p.full_name || l?.email || '?').split(/[\s@.]+/).filter(Boolean).map((w) => w[0]).join('').slice(0, 2).toUpperCase()}
                      </span>
                      <span className="font-medium">{p.full_name || '—'}</span>
                      {self && <span className="rounded-full px-2 py-0.5 text-[10px] font-semibold" style={{ background: 'var(--bg)', color: '#6B7280' }}>{t.you}</span>}
                    </div>
                  </td>
                  <td className="px-4 py-3" style={{ color: '#4B5563' }}>{l?.email ?? '…'}</td>
                  <td className="px-4 py-3">
                    <span className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold" style={{ background: `${ROLE_COLOR[p.role]}1a`, color: ROLE_COLOR[p.role] }}>
                      {p.role === 'admin' && <ShieldCheck size={12} />} {t.roles[p.role] ?? p.role}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-xs" style={{ color: '#6B7280' }}>{l?.last_sign_in_at ? `${fmtDate(l.last_sign_in_at)} ${new Date(l.last_sign_in_at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}` : '—'}</td>
                  <td className="px-4 py-3">
                    {l && (l.blocked
                      ? <span className="rounded-full px-2 py-0.5 text-xs font-semibold" style={{ background: '#FEE2E2', color: '#B91C1C' }}>{t.blocked}</span>
                      : <span className="rounded-full px-2 py-0.5 text-xs font-semibold" style={{ background: '#DCFCE7', color: '#166534' }}>{t.active}</span>)}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex justify-end gap-1">
                      <button className="rounded p-1.5 hover:bg-gray-100" disabled={missingKey} onClick={() => setModal({ mode: 'edit', profile: p })} title={t.edit}><Pencil size={15} color="#6B7280" /></button>
                      <button className="rounded p-1.5 hover:bg-gray-100" disabled={missingKey} onClick={() => setModal({ mode: 'password', profile: p })} title={t.setPassword}><KeyRound size={15} color="#6B7280" /></button>
                      {!self && l && (
                        <button className="rounded p-1.5 hover:bg-gray-100" disabled={missingKey} onClick={() => toggleBlock(p, !l.blocked)} title={l.blocked ? t.unblock : t.block}>
                          {l.blocked ? <Unlock size={15} color="#15803D" /> : <Lock size={15} color="#DC2626" />}
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      <div className="card p-4 text-xs" style={{ color: '#6B7280' }}>
        <p className="mb-1 font-semibold" style={{ color: '#374151' }}>{t.rolesTitle}</p>
        {ROLES.map((r) => <p key={r}><span className="font-semibold" style={{ color: ROLE_COLOR[r] }}>{t.roles[r]}</span> — {t.roleHelp[r]}</p>)}
      </div>

      {modal && (
        <UserModal
          mode={modal.mode}
          profile={'profile' in modal ? modal.profile : null}
          email={'profile' in modal ? login(modal.profile.id)?.email ?? '' : ''}
          isSelf={'profile' in modal && modal.profile.id === me.id}
          onClose={() => setModal(null)}
          onSaved={() => { setModal(null); refresh() }}
        />
      )}
    </div>
  )
}

function UserModal({ mode, profile, email, isSelf, onClose, onSaved }: {
  mode: 'new' | 'edit' | 'password'; profile: Profile | null; email: string; isSelf: boolean; onClose: () => void; onSaved: () => void
}) {
  const { t } = useLang()
  const [name, setName] = useState(profile?.full_name ?? '')
  const [mail, setMail] = useState(email)
  const [role, setRole] = useState<Role>(profile?.role ?? 'coordinator')
  const [password, setPassword] = useState(mode === 'edit' ? '' : makePassword())
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState(false)

  async function save() {
    setBusy(true); setError('')
    const r = mode === 'new'
      ? await api('POST', { email: mail, password, full_name: name, role })
      : mode === 'edit'
        ? await api('PATCH', { id: profile!.id, full_name: name, role })
        : await api('PATCH', { id: profile!.id, password })
    setBusy(false)
    if (!r.ok) return setError(r.data.error ?? `Error ${r.status}`)
    if (mode === 'edit') return onSaved()
    setDone(true) // show the password once so it can be passed on
  }

  const title = mode === 'new' ? t.newUser : mode === 'edit' ? t.editUser : `${t.setPassword} · ${profile?.full_name ?? ''}`

  if (done) {
    return (
      <Modal title={title} onClose={onSaved}>
        <p className="text-sm">{t.passwordReady}</p>
        <div className="mt-3 rounded-xl p-3 text-sm" style={{ background: 'var(--bg)', border: '1px solid var(--border)' }}>
          <div><span style={{ color: '#6B7280' }}>{t.email}:</span> <b>{mail || email}</b></div>
          <div><span style={{ color: '#6B7280' }}>{t.password}:</span> <b className="font-mono">{password}</b></div>
        </div>
        <p className="mt-2 text-xs" style={{ color: '#6B7280' }}>{t.passwordOnce}</p>
        <div className="mt-4 flex justify-end gap-2">
          <button className="btn btn-ghost" onClick={() => navigator.clipboard.writeText(`${mail || email}\n${password}`)}>{t.copy}</button>
          <button className="btn btn-primary" onClick={onSaved}>{t.done}</button>
        </div>
      </Modal>
    )
  }

  return (
    <Modal title={title} onClose={onClose}>
      <div className="space-y-3">
        {mode !== 'password' && (
          <>
            <Field label={t.fullName}><input className="input" autoFocus value={name} onChange={(e) => setName(e.target.value)} /></Field>
            <Field label={t.email}><input className="input" type="email" value={mail} disabled={mode !== 'new'} onChange={(e) => setMail(e.target.value)} /></Field>
            <Field label={t.role}>
              <select className="input" value={role} disabled={isSelf} onChange={(e) => setRole(e.target.value as Role)}>
                {ROLES.map((r) => <option key={r} value={r}>{t.roles[r]}</option>)}
              </select>
            </Field>
          </>
        )}
        {mode !== 'edit' && (
          <Field label={mode === 'new' ? t.startPassword : t.newPassword}>
            <div className="flex gap-2">
              <input className="input font-mono" value={password} onChange={(e) => setPassword(e.target.value)} />
              <button className="btn btn-ghost" type="button" onClick={() => setPassword(makePassword())} title={t.generate}><Wand2 size={15} /></button>
            </div>
            <p className="mt-1 text-xs" style={{ color: 'var(--muted)' }}>{t.passwordRule}</p>
          </Field>
        )}
      </div>
      {error && <p className="mt-3 text-sm text-red-600">{error}</p>}
      <div className="mt-5 flex justify-end gap-2">
        <button className="btn btn-ghost" onClick={onClose}>{t.cancel}</button>
        <button className="btn btn-primary" disabled={busy || (mode === 'new' && (!mail || password.length < 8)) || (mode === 'password' && password.length < 8)} onClick={save}>
          {busy ? t.saving : t.save}
        </button>
      </div>
    </Modal>
  )
}
