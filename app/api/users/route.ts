import { currentAdmin, supabaseAdmin } from '@/lib/supabase/admin'

// Login management for the Users screen. Admins only.
//   GET   → e-mail, last sign-in and blocked state of every login
//   POST  → create a login with a starting password, name and role
//   PATCH → change name / role, set a new password, or block / unblock

const ROLES = ['admin', 'coordinator', 'agent']
const noKey = () => Response.json({ error: 'missing_key' }, { status: 501 })
const forbidden = () => Response.json({ error: 'forbidden' }, { status: 403 })
const bad = (error: string) => Response.json({ error }, { status: 400 })

export async function GET() {
  if (!(await currentAdmin())) return forbidden()
  const admin = supabaseAdmin()
  if (!admin) return noKey()
  const { data, error } = await admin.auth.admin.listUsers({ perPage: 1000 })
  if (error) return Response.json({ error: error.message }, { status: 500 })
  return Response.json(data.users.map((u) => ({
    id: u.id,
    email: u.email ?? '',
    last_sign_in_at: u.last_sign_in_at ?? null,
    blocked: !!u.banned_until && new Date(u.banned_until) > new Date(),
  })))
}

export async function POST(req: Request) {
  if (!(await currentAdmin())) return forbidden()
  const admin = supabaseAdmin()
  if (!admin) return noKey()
  const { email, password, full_name, role } = await req.json()
  if (!email || !password || String(password).length < 8) return bad('E-mail and a password of at least 8 characters are required')
  if (role && !ROLES.includes(role)) return bad('Unknown role')
  const { data, error } = await admin.auth.admin.createUser({
    email: String(email).trim().toLowerCase(), password, email_confirm: true,
    user_metadata: { full_name },
  })
  if (error) return bad(error.message)
  // the database trigger made the profile; set the chosen name and role
  const { error: e2 } = await admin.from('profiles')
    .upsert({ id: data.user.id, full_name: full_name || email, role: role ?? 'coordinator' })
  if (e2) return Response.json({ error: e2.message }, { status: 500 })
  return Response.json({ id: data.user.id })
}

export async function PATCH(req: Request) {
  const me = await currentAdmin()
  if (!me) return forbidden()
  const admin = supabaseAdmin()
  if (!admin) return noKey()
  const { id, password, blocked, role, full_name } = await req.json()
  if (!id) return bad('id is required')
  if (id === me.user.id && (blocked || (role && role !== 'admin'))) return bad('You cannot lock yourself out or remove your own admin role')
  if (password !== undefined && String(password).length < 8) return bad('Password must be at least 8 characters')
  if (role !== undefined && !ROLES.includes(role)) return bad('Unknown role')

  const attrs: { password?: string; ban_duration?: string } = {}
  if (password !== undefined) attrs.password = password
  if (blocked !== undefined) attrs.ban_duration = blocked ? '876000h' : 'none'
  if (Object.keys(attrs).length) {
    const { error } = await admin.auth.admin.updateUserById(id, attrs)
    if (error) return bad(error.message)
  }
  const prof: { role?: string; full_name?: string } = {}
  if (role !== undefined) prof.role = role
  if (full_name !== undefined) prof.full_name = full_name
  if (Object.keys(prof).length) {
    const { error } = await admin.from('profiles').update(prof).eq('id', id)
    if (error) return bad(error.message)
  }
  return Response.json({ ok: true })
}
