'use client'

import { Suspense, useEffect, useState } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import {
  BarChart3, Building2, CalendarDays, HandCoins, LayoutDashboard, LogOut, PanelLeftClose, PanelLeftOpen,
  Receipt, Settings, Users,
} from 'lucide-react'
import { LangProvider, useLang } from '@/lib/i18n'
import { LookupsProvider, useLookups } from '@/lib/lookups'
import { supabase } from '@/lib/supabase/client'

const SIDEBAR_OPEN = 'w-56'
const SIDEBAR_CLOSED = 'w-16'

function Sidebar({ collapsed }: { collapsed: boolean }) {
  const { t } = useLang()
  const pathname = usePathname()
  const router = useRouter()

  const items = [
    { href: '/dashboard', label: t.dashboard, icon: LayoutDashboard },
    { href: '/dashboard/patients', label: t.patients, icon: Users },
    { href: '/dashboard/calendar', label: t.calendar, icon: CalendarDays },
    { href: '/dashboard/commissions', label: t.commissions, icon: HandCoins },
    { href: '/dashboard/expenses', label: t.expenses, icon: Receipt },
    { href: '/dashboard/partners', label: t.partners, icon: Building2 },
    { href: '/dashboard/reports', label: t.reports, icon: BarChart3 },
    { href: '/dashboard/admin', label: t.admin, icon: Settings },
  ]

  async function signOut() {
    await supabase().auth.signOut()
    router.replace('/login')
    router.refresh()
  }

  return (
    <aside
      className={`fixed inset-y-0 left-0 z-30 flex flex-col border-r bg-white transition-all ${collapsed ? SIDEBAR_CLOSED : SIDEBAR_OPEN}`}
      style={{ borderColor: 'var(--border)' }}
    >
      <Link href="/dashboard" className={`flex h-14 items-center ${collapsed ? 'justify-center' : 'px-4'}`} aria-label="Safe Medical Travel">
        {collapsed
          ? <Image src="/logo-smt-sm.png" alt="Safe Medical Travel" width={34} height={34} priority />
          : <Image src="/logo-smt.png" alt="Safe Medical Travel" width={113} height={45} priority />}
      </Link>
      <nav className="flex-1 space-y-0.5 px-2 pt-2">
        {items.map(({ href, label, icon: Icon }) => {
          const active = href === '/dashboard' ? pathname === href : pathname.startsWith(href)
          return (
            <Link
              key={href}
              href={href}
              title={collapsed ? label : undefined}
              className={`flex items-center gap-2.5 rounded-lg py-2 text-sm ${collapsed ? 'justify-center px-0' : 'px-3'}`}
              style={active ? { background: '#F0FDFA', color: 'var(--brand)', fontWeight: 600 } : { color: '#4B5563' }}
            >
              <Icon size={18} className="shrink-0" /> {!collapsed && label}
            </Link>
          )
        })}
      </nav>
      <div className="border-t p-2" style={{ borderColor: 'var(--border)' }}>
        <button
          onClick={signOut}
          title={collapsed ? t.signOut : undefined}
          className={`flex w-full items-center gap-2.5 rounded-lg py-2 text-sm hover:bg-gray-50 ${collapsed ? 'justify-center' : 'px-3'}`}
          style={{ color: '#4B5563' }}
        >
          <LogOut size={18} /> {!collapsed && t.signOut}
        </button>
      </div>
    </aside>
  )
}

function Header({ collapsed, onToggle }: { collapsed: boolean; onToggle: () => void }) {
  const { t, lang, setLang } = useLang()
  const { profiles } = useLookups()
  const [user, setUser] = useState<{ id: string; email: string } | null>(null)

  useEffect(() => {
    supabase().auth.getUser().then(({ data }) => {
      if (data.user) setUser({ id: data.user.id, email: data.user.email ?? '' })
    })
  }, [])

  const profileName = profiles.find((p) => p.id === user?.id)?.full_name
  const name = profileName && profileName !== user?.email ? profileName : ''
  const initial = (name || user?.email || '?').charAt(0).toUpperCase()

  return (
    <header
      className={`fixed right-0 top-0 z-20 flex h-14 items-center justify-between border-b bg-white px-4 transition-all ${collapsed ? 'left-16' : 'left-56'}`}
      style={{ borderColor: 'var(--border)' }}
    >
      <button onClick={onToggle} className="rounded-lg p-2 hover:bg-gray-100" title={collapsed ? t.openMenu : t.closeMenu} aria-label={collapsed ? t.openMenu : t.closeMenu}>
        {collapsed ? <PanelLeftOpen size={19} color="#4B5563" /> : <PanelLeftClose size={19} color="#4B5563" />}
      </button>

      <div className="flex items-center gap-4">
        <div className="flex overflow-hidden rounded-lg border text-xs font-semibold" style={{ borderColor: 'var(--border)' }}>
          {(['en', 'tr'] as const).map((l) => (
            <button
              key={l}
              onClick={() => setLang(l)}
              className="px-2.5 py-1 uppercase"
              style={lang === l ? { background: 'var(--brand)', color: '#fff' } : { color: '#6B7280' }}
            >
              {l}
            </button>
          ))}
        </div>

        {user && (
          <div className="flex items-center gap-2.5">
            <div className="text-right leading-tight">
              {name && <div className="text-sm font-medium">{name}</div>}
              <div className={name ? 'text-xs' : 'text-sm'} style={{ color: name ? 'var(--muted)' : undefined }}>{user.email}</div>
            </div>
            <div className="flex h-8 w-8 items-center justify-center rounded-full text-sm font-semibold text-white" style={{ background: 'var(--brand)' }}>
              {initial}
            </div>
          </div>
        )}
      </div>
    </header>
  )
}

function Shell({ children }: { children: React.ReactNode }) {
  const [collapsed, setCollapsed] = useState(false)

  useEffect(() => {
    // localStorage is only available after hydration.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (localStorage.getItem('smt-sidebar') === 'closed') setCollapsed(true)
  }, [])

  function toggle() {
    setCollapsed((c) => {
      localStorage.setItem('smt-sidebar', c ? 'open' : 'closed')
      return !c
    })
  }

  return (
    <>
      {/* usePathname() is dynamic on [id] routes, so the sidebar streams in behind a boundary. */}
      <Suspense fallback={<aside className={`fixed inset-y-0 left-0 border-r bg-white ${collapsed ? SIDEBAR_CLOSED : SIDEBAR_OPEN}`} style={{ borderColor: 'var(--border)' }} />}>
        <Sidebar collapsed={collapsed} />
      </Suspense>
      <Header collapsed={collapsed} onToggle={toggle} />
      <main className={`min-h-screen p-6 pt-20 transition-all ${collapsed ? 'ml-16' : 'ml-56'}`}>{children}</main>
    </>
  )
}

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return (
    <LangProvider>
      <LookupsProvider>
        <Shell>{children}</Shell>
      </LookupsProvider>
    </LangProvider>
  )
}
