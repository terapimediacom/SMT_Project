'use client'

import { Suspense, useEffect, useState } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import {
  BarChart3, Building2, CalendarDays, ChevronDown, HandCoins, LayoutDashboard, LogOut, Menu, Receipt, Settings, UserCog, UserRound, Users, X,
} from 'lucide-react'
import { LangProvider, useLang, type Labels } from '@/lib/i18n'
import { LookupsProvider, useLookups } from '@/lib/lookups'
import { supabase } from '@/lib/supabase/client'
import { C, TINT } from '@/lib/theme'

type MenuItem = { href: string; label: keyof Labels; icon: typeof LayoutDashboard; tint: string; adminOnly?: boolean }

// Grouped like Bondlio; every page keeps its own pastel tint (same as its table headers).
const MENU: { group: keyof Labels; items: MenuItem[] }[] = [
  { group: 'menuWork', items: [
    { href: '/dashboard', label: 'dashboard', icon: LayoutDashboard, tint: TINT.dashboard },
    { href: '/dashboard/calendar', label: 'calendar', icon: CalendarDays, tint: TINT.calendar },
  ] },
  { group: 'menuPeople', items: [
    { href: '/dashboard/patients', label: 'patients', icon: Users, tint: TINT.patients },
    { href: '/dashboard/partners', label: 'partners', icon: Building2, tint: TINT.partners },
  ] },
  { group: 'menuMoney', items: [
    { href: '/dashboard/commissions', label: 'commissions', icon: HandCoins, tint: TINT.commissions },
    { href: '/dashboard/expenses', label: 'expenses', icon: Receipt, tint: TINT.expenses },
  ] },
  { group: 'menuInsights', items: [
    { href: '/dashboard/reports', label: 'reports', icon: BarChart3, tint: TINT.reports },
  ] },
  { group: 'menuSettings', items: [
    { href: '/dashboard/admin', label: 'admin', icon: Settings, tint: TINT.admin, adminOnly: true },
    { href: '/dashboard/users', label: 'users', icon: UserCog, tint: TINT.admin, adminOnly: true },
  ] },
]

const HEADER = 'h-16'

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return (
    <LangProvider>
      <LookupsProvider>
        <Shell>{children}</Shell>
      </LookupsProvider>
    </LangProvider>
  )
}

function Shell({ children }: { children: React.ReactNode }) {
  const { t, lang, setLang } = useLang()
  const { profiles } = useLookups()
  const router = useRouter()
  const [open, setOpen] = useState(true)
  const [isMobile, setIsMobile] = useState(false)
  const [userMenu, setUserMenu] = useState(false)
  const [user, setUser] = useState<{ id: string; email: string } | null>(null)

  useEffect(() => {
    const check = () => {
      const mobile = window.innerWidth < 768
      setIsMobile(mobile)
      setOpen(mobile ? false : localStorage.getItem('smt-sidebar') !== 'closed')
    }
    check()
    window.addEventListener('resize', check)
    supabase().auth.getUser().then(({ data }) => {
      if (data.user) setUser({ id: data.user.id, email: data.user.email ?? '' })
    })
    return () => window.removeEventListener('resize', check)
  }, [])

  function toggle() {
    setOpen((o) => {
      if (!isMobile) localStorage.setItem('smt-sidebar', o ? 'closed' : 'open')
      return !o
    })
  }

  async function signOut() {
    await supabase().auth.signOut()
    router.replace('/login')
    router.refresh()
  }

  const profile = profiles.find((p) => p.id === user?.id)
  const name = profile?.full_name && profile.full_name !== user?.email ? profile.full_name : ''
  const initials = (name || user?.email || '?').split(/[\s@.]+/).filter(Boolean).map((w) => w[0]).join('').slice(0, 2).toUpperCase()
  const width = open ? 240 : isMobile ? 0 : 64

  return (
    <div className="flex h-screen w-screen overflow-hidden" style={{ background: C.bg }}>
      {isMobile && open && <div className="fixed inset-0 z-20 bg-black/40" onClick={() => setOpen(false)} />}

      {/* Sidebar */}
      <aside
        className="flex h-full flex-shrink-0 flex-col shadow-sm transition-all duration-300"
        style={{ width, minWidth: width, background: '#fff', borderRight: `1px solid ${C.border}`, position: isMobile ? 'fixed' : 'relative', zIndex: isMobile ? 30 : 'auto', overflow: 'hidden' }}
      >
        <Link href="/dashboard" className={`${HEADER} flex flex-shrink-0 items-center px-4 ${open ? '' : 'justify-center'}`} style={{ borderBottom: `1px solid ${C.border}` }} aria-label="Safe Medical Travel">
          {open
            ? <Image src="/logo-smt.png" alt="Safe Medical Travel" width={113} height={45} priority />
            : !isMobile && <Image src="/logo-smt-sm.png" alt="Safe Medical Travel" width={34} height={34} priority />}
        </Link>
        <nav className="flex-1 overflow-y-auto py-4">
          {/* usePathname() is dynamic on [id] routes, so the menu streams in behind a boundary. */}
          <Suspense fallback={null}>
            <NavGroups open={open} t={t} isAdmin={profile?.role === 'admin'} onNavigate={() => { if (isMobile) setOpen(false) }} />
          </Suspense>
        </nav>
      </aside>

      {/* Main column */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <header className={`${HEADER} flex flex-shrink-0 items-center gap-3 bg-white px-4`} style={{ borderBottom: `1px solid ${C.border}` }}>
          <button onClick={toggle} className="rounded-lg p-1.5 hover:bg-[#F7F6FB]" style={{ color: C.text }} aria-label={open ? t.closeMenu : t.openMenu} title={open ? t.closeMenu : t.openMenu}>
            {isMobile && open ? <X size={20} /> : <Menu size={20} />}
          </button>
          <div className="flex-1" />

          <div className="flex flex-shrink-0 items-center gap-1 rounded-lg p-1" style={{ background: C.bg, border: `1px solid ${C.border}` }}>
            {(['tr', 'en'] as const).map((l) => (
              <button key={l} onClick={() => setLang(l)} className="rounded-md px-2.5 py-1 text-xs font-semibold uppercase transition-all"
                style={{ background: lang === l ? C.brand : 'transparent', color: lang === l ? '#fff' : C.muted }}>
                {l}
              </button>
            ))}
          </div>

          {/* signed-in user → menu with sign out */}
          <div className="relative ml-1 flex-shrink-0 pl-3" style={{ borderLeft: `1px solid ${C.border}` }}>
            <button onClick={() => setUserMenu((v) => !v)} className="flex items-center gap-2.5 rounded-xl px-1.5 py-1 transition-colors hover:bg-[#F7F6FB]">
              <div className="hidden text-right leading-tight sm:block">
                <p className="text-sm font-semibold" style={{ color: C.text }}>{name || user?.email || '—'}</p>
                <p className="text-[11px] font-semibold" style={{ color: C.brand }}>{profile?.role ? t.roles[profile.role] : ''}</p>
              </div>
              <div className="flex h-9 w-9 items-center justify-center rounded-full text-xs font-bold text-white" style={{ background: C.brand }}>{initials}</div>
              <ChevronDown size={14} color={C.muted} />
            </button>
            {userMenu && (
              <>
                <div className="fixed inset-0 z-40" onClick={() => setUserMenu(false)} />
                <div className="absolute right-0 top-full z-50 mt-2 w-56 rounded-xl bg-white py-1.5 shadow-lg" style={{ border: `1px solid ${C.border}` }}>
                  <div className="mb-1 px-3 py-2" style={{ borderBottom: `1px solid ${C.border}` }}>
                    {name && <p className="text-sm font-semibold" style={{ color: C.text }}>{name}</p>}
                    <p className="truncate text-xs" style={{ color: C.muted }}>{user?.email}</p>
                  </div>
                  <Link href="/dashboard/profile" onClick={() => setUserMenu(false)} className="flex w-full items-center gap-2.5 px-3 py-2 text-sm hover:bg-[#f5fbfa]" style={{ color: C.text }}>
                    <UserRound size={16} /> {t.myProfile}
                  </Link>
                  <button onClick={signOut} className="flex w-full items-center gap-2.5 px-3 py-2 text-sm hover:bg-[#f5fbfa]" style={{ color: C.brand }}>
                    <LogOut size={16} /> {t.signOut}
                  </button>
                </div>
              </>
            )}
          </div>
        </header>

        <main className="flex-1 overflow-y-auto overflow-x-hidden p-3 md:p-4">{children}</main>
      </div>
    </div>
  )
}

function NavGroups({ open, t, isAdmin, onNavigate }: { open: boolean; t: Labels; isAdmin: boolean; onNavigate: () => void }) {
  const pathname = usePathname()
  const isActive = (href: string) => (href === '/dashboard' ? pathname === href : pathname.startsWith(href))

  // The current page's tint colours its table and card headers (CSS var used across components).
  useEffect(() => {
    const item = MENU.flatMap((g) => g.items).find((i) => isActive(i.href))
    document.documentElement.style.setProperty('--page-tint', item?.tint ?? '#F9FAFB')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname])

  return (
    <>
      {MENU.map((g) => ({ ...g, items: g.items.filter((i) => isAdmin || !i.adminOnly) })).filter((g) => g.items.length).map((g) => (
        <div key={g.group} className="mb-3">
          {open && (
            <p className="mb-1 px-6 text-[10px] font-semibold uppercase tracking-wider" style={{ color: C.groupLabel }}>{t[g.group] as string}</p>
          )}
          {g.items.map((item) => {
            const active = isActive(item.href)
            const Icon = item.icon
            const label = t[item.label] as string
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={onNavigate}
                title={open ? undefined : label}
                className="mx-2 mb-0.5 flex items-center gap-3 rounded-xl px-2 py-1.5 transition-all"
                style={active ? { background: C.brand, color: '#fff' } : { color: C.text }}
                onMouseEnter={(e) => { if (!active) e.currentTarget.style.background = item.tint }}
                onMouseLeave={(e) => { if (!active) e.currentTarget.style.background = 'transparent' }}
              >
                <span className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg" style={{ background: active ? 'rgba(255,255,255,0.18)' : item.tint }}>
                  <Icon size={16} />
                </span>
                {open && <span className="whitespace-nowrap text-sm font-medium">{label}</span>}
              </Link>
            )
          })}
        </div>
      ))}
    </>
  )
}
