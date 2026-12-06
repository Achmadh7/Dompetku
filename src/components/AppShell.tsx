import {
  BarChart3,
  CreditCard,
  Home,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  Tag,
  Target,
  Wallet as WalletIcon,
} from 'lucide-react'
import { useCallback, useLayoutEffect, useRef, useState } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '../hooks/useAuth'
import { useOnlineStatus } from '../hooks/useOnlineStatus'
import { IosInstallBanner } from './IosInstallBanner'
import { MonthSelectorBar } from './MonthSelectorBar'
import { OfflineBanner } from './StateViews'
import { TransactionFormModal } from './TransactionFormModal'

const NAV_GROUPS = [
  {
    label: 'Utama',
    items: [
      { to: '/beranda', label: 'Beranda', icon: Home, end: true },
      { to: '/analitik', label: 'Analitik', icon: BarChart3, end: true },
      { to: '/anggaran', label: 'Anggaran', icon: Target, end: true },
      { to: '/dompet', label: 'Dompet', icon: CreditCard, end: true },
    ],
  },
  {
    label: 'Sistem',
    items: [
      { to: '/pengaturan/kategori', label: 'Kategori', icon: Tag, end: true },
      { to: '/pengaturan', label: 'Pengaturan', icon: Settings, end: true },
    ],
  },
] as const

const MOBILE_NAV_ITEMS = [
  { to: '/beranda', label: 'Beranda', icon: Home },
  { to: '/analitik', label: 'Analitik', icon: BarChart3 },
  { to: '/anggaran', label: 'Anggaran', icon: Target },
  { to: '/dompet', label: 'Dompet', icon: CreditCard },
  { to: '/pengaturan', label: 'Pengaturan', icon: Settings },
] as const

const PAGE_HEADERS: Record<
  string,
  { title: string; subtitle: string; icon: typeof Home }
> = {
  '/beranda': {
    title: 'Beranda',
    subtitle: 'Ringkasan saldo & arus kas',
    icon: Home,
  },
  '/analitik': {
    title: 'Analitik',
    subtitle: 'Tren 6 bulan & proporsi kategori',
    icon: BarChart3,
  },
  '/anggaran': {
    title: 'Anggaran',
    subtitle: 'Batas pengeluaran bulanan per kategori',
    icon: Target,
  },
  '/dompet': {
    title: 'Dompet',
    subtitle: 'Kelola dompet & saldo aktif',
    icon: CreditCard,
  },
  '/pengaturan': {
    title: 'Pengaturan',
    subtitle: 'Akun & preferensi aplikasi',
    icon: Settings,
  },
  '/pengaturan/kategori': {
    title: 'Kelola Kategori',
    subtitle: 'Atur kategori pemasukan & pengeluaran',
    icon: Tag,
  },
}

const SIDEBAR_COLLAPSED_KEY = 'dompetku.sidebarCollapsed'

export function AppShell() {
  const location = useLocation()
  const { user, isSigningOut } = useAuth()
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(
    () => localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === 'true',
  )
  const toggleSidebarCollapsed = () => {
    setSidebarCollapsed((prev) => {
      const next = !prev
      localStorage.setItem(SIDEBAR_COLLAPSED_KEY, String(next))
      return next
    })
  }
  const isOnline = useOnlineStatus()

  const [instantTooltip, setInstantTooltip] = useState(false)
  const tooltipTimerRef = useRef<number | null>(null)
  const navGroupsRef = useRef<HTMLElement | null>(null)
  const [indicator, setIndicator] = useState<{ top: number; height: number; visible: boolean }>({
    top: 0,
    height: 0,
    visible: false,
  })
  const [indicatorReady, setIndicatorReady] = useState(false)

  const measureNavIndicator = useCallback(() => {
    const container = navGroupsRef.current
    if (!container) return
    const activeLink = container.querySelector<HTMLElement>('.nav-item.active')
    if (!activeLink) {
      setIndicator((prev) => (prev.visible ? { ...prev, visible: false } : prev))
      return
    }
    const containerRect = container.getBoundingClientRect()
    const linkRect = activeLink.getBoundingClientRect()
    const nextTop = linkRect.top - containerRect.top
    const nextHeight = linkRect.height
    setIndicator((prev) =>
      prev.visible && Math.abs(prev.top - nextTop) < 0.5 && Math.abs(prev.height - nextHeight) < 0.5
        ? prev
        : { top: nextTop, height: nextHeight, visible: true },
    )
    setIndicatorReady((ready) => {
      if (!ready) {
        requestAnimationFrame(() => setIndicatorReady(true))
      }
      return ready
    })
  }, [])

  useLayoutEffect(() => {
    measureNavIndicator()
  }, [location.pathname, sidebarCollapsed, measureNavIndicator])

  useLayoutEffect(() => {
    const container = navGroupsRef.current
    if (!container || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(() => measureNavIndicator())
    observer.observe(container)
    return () => observer.disconnect()
  }, [measureNavIndicator])

  const activeMobileIndex = MOBILE_NAV_ITEMS.findIndex((item) =>
    location.pathname === item.to || location.pathname.startsWith(`${item.to}/`),
  )

  const pageMeta = PAGE_HEADERS[location.pathname] ?? {
    title: 'Dompetku',
    subtitle: 'Ringkasan keuangan pribadi',
    icon: WalletIcon,
  }
  const PageIcon = pageMeta.icon
  const headerSubtitle =
    location.pathname === '/pengaturan' && user?.email ? user.email : pageMeta.subtitle
  const initials = (user?.displayName ?? 'D').slice(0, 1).toUpperCase()

  const handleNavMouseEnter = () => {
    if (tooltipTimerRef.current !== null) {
      window.clearTimeout(tooltipTimerRef.current)
    }
    tooltipTimerRef.current = window.setTimeout(() => setInstantTooltip(true), 260)
  }

  const handleNavMouseLeave = () => {
    if (tooltipTimerRef.current !== null) {
      window.clearTimeout(tooltipTimerRef.current)
    }
    tooltipTimerRef.current = window.setTimeout(() => setInstantTooltip(false), 120)
  }

  return (
    <div className={`app-stage${isSigningOut ? ' auth-exiting' : ''}`}>
      <a href="#mainWorkspace" className="skip-link">
        Lewati ke konten utama
      </a>

      <div className="shell">
        <div className="sidebar-slot">
          <aside
            className={`floating-sidebar auth-stagger-1 ${sidebarCollapsed ? 'collapsed' : ''}`}
            aria-label="Navigasi utama"
          >
            <div className="sidebar-top">
              <div className="brand-cluster">
                <div className="brand-mark">
                  <WalletIcon size={18} aria-hidden="true" />
                </div>
                <span className="brand-text">Dompetku</span>
              </div>

              <button
                type="button"
                className="icon-btn"
                onClick={toggleSidebarCollapsed}
                aria-expanded={!sidebarCollapsed}
                title={sidebarCollapsed ? 'Perluas sidebar' : 'Ciutkan sidebar'}
                aria-label={sidebarCollapsed ? 'Perluas sidebar' : 'Ciutkan sidebar'}
              >
                {sidebarCollapsed ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}
              </button>
            </div>

            <nav
              ref={navGroupsRef}
              className="nav-groups"
              data-instant={instantTooltip ? 'true' : 'false'}
              onPointerEnter={handleNavMouseEnter}
              onPointerLeave={handleNavMouseLeave}
              aria-label="Menu aplikasi"
            >
              <div
                className={`nav-indicator${indicator.visible ? ' visible' : ''}${indicatorReady ? ' ready' : ''}`}
                aria-hidden="true"
                style={{
                  height: indicator.height,
                  transform: `translateY(${indicator.top}px)`,
                }}
              />
              {NAV_GROUPS.map((group, groupIndex) => (
                <div key={group.label} className="nav-group">
                  {groupIndex > 0 && <div className="group-divider" aria-hidden="true" />}
                  <div className="group-label">{group.label}</div>

                  {group.items.map(({ to, label, icon: Icon, end }) => (
                    <NavLink
                      key={to}
                      to={to}
                      end={end}
                      aria-label={label}
                      className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
                    >
                      <Icon size={18} aria-hidden="true" />
                      <span className="nav-label">{label}</span>
                      <span className="nav-tooltip" role="tooltip">
                        {label}
                      </span>
                    </NavLink>
                  ))}
                </div>
              ))}
            </nav>

            <div className="sidebar-footer">
              <div className="avatar-dot">
                {user?.avatarUrl ? (
                  <img src={user.avatarUrl} alt={user.displayName} referrerPolicy="no-referrer" />
                ) : (
                  initials
                )}
              </div>
              <div className="footer-meta">
                <div
                  style={{
                    fontSize: 13,
                    fontWeight: 600,
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                >
                  {user?.displayName ?? 'Pengguna Dompetku'}
                </div>
                {user?.email && (
                  <div
                    style={{
                      fontSize: 12,
                      color: 'var(--text-muted)',
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                  >
                    {user.email}
                  </div>
                )}
              </div>
            </div>
          </aside>
        </div>

        <div className="main-area">
          <header className="floating-header auth-stagger-1">
            <div className="header-left">
              <div className="header-title-icon" aria-hidden="true">
                <PageIcon size={16} />
              </div>
              <div style={{ minWidth: 0 }}>
                <h1 className="page-title">{pageMeta.title}</h1>
                <div className="page-subtitle">{headerSubtitle}</div>
              </div>
            </div>
            {(location.pathname === '/analitik' ||
              location.pathname === '/anggaran' ||
              location.pathname === '/pengaturan') && (
              <div className="header-actions">
                {(location.pathname === '/analitik' || location.pathname === '/anggaran') && (
                  <MonthSelectorBar compact />
                )}
                {location.pathname === '/pengaturan' && (
                  <span className="pill-badge">
                    <span
                      className={`status-dot ${isOnline ? 'online' : 'offline'}`}
                      aria-hidden="true"
                    />
                    {isOnline ? 'Sinkron Aktif' : 'Offline'}
                  </span>
                )}
              </div>
            )}
          </header>

          <main id="mainWorkspace" className="scroll-content">
            <div className="content-container">
              {!isOnline && <OfflineBanner />}
              <IosInstallBanner />
              <Outlet />
            </div>
          </main>
        </div>

        <div className="mobile-dock-wrap auth-stagger-3">
          <nav className="mobile-floating-dock" aria-label="Navigasi bawah">
            {activeMobileIndex >= 0 && (
              <div
                className="mobile-dock-indicator"
                aria-hidden="true"
                style={{
                  transform: `translateX(calc(${activeMobileIndex} * (100% + 4px)))`,
                }}
              />
            )}
            {MOBILE_NAV_ITEMS.map(({ to, label, icon: Icon }) => (
              <NavLink
                key={to}
                to={to}
                className={({ isActive }) => `mobile-dock-btn ${isActive ? 'active' : ''}`}
              >
                <Icon size={18} aria-hidden="true" />
                <span>{label}</span>
              </NavLink>
            ))}
          </nav>
        </div>
      </div>

      <TransactionFormModal />
    </div>
  )
}
