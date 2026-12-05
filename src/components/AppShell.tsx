import {
  BarChart3,
  CreditCard,
  Home,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  Tag,
  Wallet as WalletIcon,
} from 'lucide-react'
import { useRef, useState } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '../hooks/useAuth'
import { useOnlineStatus } from '../hooks/useOnlineStatus'
import { IosInstallBanner } from './IosInstallBanner'
import { MonthSelectorBar } from './MonthSelectorBar'
import { OfflineBanner } from './StateViews'
import { TransactionFormModal } from './TransactionFormModal'
import { VantaNetCanvas } from './VantaNetCanvas'

const NAV_GROUPS = [
  {
    label: 'Utama',
    items: [
      { to: '/beranda', label: 'Beranda', icon: Home, end: true },
      { to: '/analitik', label: 'Analitik', icon: BarChart3, end: true },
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
  { to: '/dompet', label: 'Dompet', icon: CreditCard },
  { to: '/pengaturan', label: 'Pengaturan', icon: Settings },
] as const

const PAGE_TITLES: Record<string, string> = {
  '/beranda': 'Beranda',
  '/analitik': 'Analitik',
  '/dompet': 'Dompet',
  '/pengaturan': 'Pengaturan',
  '/pengaturan/kategori': 'Kelola Kategori',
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

  const pageTitle = PAGE_TITLES[location.pathname] ?? 'Dompetku'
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

      <VantaNetCanvas />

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
              className="nav-groups"
              data-instant={instantTooltip ? 'true' : 'false'}
              onPointerEnter={handleNavMouseEnter}
              onPointerLeave={handleNavMouseLeave}
              aria-label="Menu aplikasi"
            >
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
              <h1 className="page-title">{pageTitle}</h1>
            </div>
            {(location.pathname === '/beranda' || location.pathname === '/analitik') && (
              <div className="header-actions">
                <MonthSelectorBar compact />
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
