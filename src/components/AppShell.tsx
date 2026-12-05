import {
  BarChart3,
  CreditCard,
  Home,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Settings,
  Sun,
  Wallet as WalletIcon,
} from 'lucide-react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '../hooks/useAuth'
import { useDompetku } from '../hooks/useDompetkuData'
import { useOnlineStatus } from '../hooks/useOnlineStatus'
import { useTheme } from '../hooks/useTheme'
import { IosInstallBanner } from './IosInstallBanner'
import { OfflineBanner } from './StateViews'
import { TransactionFormModal } from './TransactionFormModal'
import { VantaNetCanvas } from './VantaNetCanvas'

const NAV_ITEMS = [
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

export function AppShell() {
  const location = useLocation()
  const { user } = useAuth()
  const {
    resolvedTheme,
    setPreference,
    sidebarVariant,
    sidebarCollapsed,
    toggleSidebarCollapsed,
  } = useTheme()
  const { openCreateTransaction } = useDompetku()
  const isOnline = useOnlineStatus()

  const pageTitle = PAGE_TITLES[location.pathname] ?? 'Dompetku'
  const initials = (user?.displayName ?? 'D').slice(0, 1).toUpperCase()

  const sidebarClasses = [
    'floating-sidebar',
    sidebarCollapsed ? 'collapsed' : '',
    sidebarVariant === 'rim' ? 'variant-rim' : '',
    sidebarVariant === 'pill' ? 'variant-pill' : '',
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <div className="app-stage">
      <VantaNetCanvas />

      <div className="shell">
        <div className={`sidebar-slot ${sidebarVariant === 'pill' ? 'variant-pill' : ''}`}>
          <aside className={sidebarClasses} aria-label="Navigasi utama">
            <div className="sidebar-top">
              <div className="brand-cluster">
                <div className="brand-mark">
                  <WalletIcon size={19} aria-hidden="true" />
                </div>
                <span className="brand-text">Dompetku</span>
              </div>

              <button
                type="button"
                className="icon-btn"
                onClick={toggleSidebarCollapsed}
                title={sidebarCollapsed ? 'Perluas sidebar' : 'Ciutkan sidebar'}
                aria-label={sidebarCollapsed ? 'Perluas sidebar' : 'Ciutkan sidebar'}
              >
                {sidebarCollapsed ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}
              </button>
            </div>

            <button
              type="button"
              className="cta-btn"
              onClick={() => openCreateTransaction()}
              title="Catat transaksi"
            >
              <Plus size={18} strokeWidth={2.4} aria-hidden="true" />
              <span className="cta-label">Catat transaksi</span>
            </button>

            <nav className="nav-list">
              {NAV_ITEMS.map(({ to, label, icon: Icon }) => (
                <NavLink
                  key={to}
                  to={to}
                  data-tooltip={label}
                  className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
                >
                  <Icon size={18} aria-hidden="true" />
                  <span className="nav-label">{label}</span>
                </NavLink>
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
                      fontSize: 11,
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
          <header className="floating-header">
            <div className="header-left">
              <h1 className="page-title">{pageTitle}</h1>
            </div>

            <div className="header-actions">
              <button
                type="button"
                className="icon-btn"
                title={resolvedTheme === 'dark' ? 'Beralih ke tema terang' : 'Beralih ke tema gelap'}
                aria-label="Ubah tema"
                onClick={() => setPreference(resolvedTheme === 'dark' ? 'light' : 'dark')}
              >
                {resolvedTheme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
              </button>
            </div>
          </header>

          <main className="scroll-content">
            <div className="content-container">
              {!isOnline && <OfflineBanner />}
              <IosInstallBanner />
              <Outlet />
            </div>
          </main>
        </div>

        <div className="mobile-dock-wrap">
          <nav className="mobile-floating-dock" aria-label="Navigasi bawah">
            {NAV_ITEMS.map(({ to, label, icon: Icon }) => (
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

          <button
            type="button"
            className="mobile-dock-fab"
            aria-label="Catat transaksi"
            onClick={() => openCreateTransaction()}
          >
            <Plus size={22} strokeWidth={2.4} />
          </button>
        </div>
      </div>

      <TransactionFormModal />
    </div>
  )
}
