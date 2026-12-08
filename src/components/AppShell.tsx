import {
  BarChart3,
  CreditCard,
  FileSpreadsheet,
  Home,
  Settings,
  Tag,
  Target,
  Wallet as WalletIcon,
} from 'lucide-react'
import { Fragment, Suspense, useEffect, useState } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../hooks/useAuth'
import { useOnlineStatus } from '../hooks/useOnlineStatus'
import { useSwipeTabs } from '../hooks/useSwipeTabs'
import { preloadRoute, schedulePrimaryRoutesPreload } from '../lib/routePreload'
import { BrandLogo } from './BrandLogo'
import { IosInstallBanner } from './IosInstallBanner'
import { LazyGlassLens } from './liquid-glass/LazyLiquidGlass'
import { MonthSelectorBar } from './MonthSelectorBar'
import { OfflineBanner, StateLoadingCard } from './StateViews'
import { TransactionFormModal } from './TransactionFormModal'

const NAV_GROUPS = [
  {
    label: 'Utama',
    items: [
      { to: '/beranda', label: 'Dashboard', icon: Home, end: true },
      { to: '/analitik', label: 'Analitik', icon: BarChart3, end: true },
      { to: '/anggaran', label: 'Anggaran', icon: Target, end: true },
      { to: '/dompet', label: 'Dompet', icon: CreditCard, end: true },
    ],
  },
  {
    label: 'Sistem',
    items: [
      { to: '/laporan', label: 'Ekspor Excel', icon: FileSpreadsheet, end: true },
      { to: '/pengaturan/kategori', label: 'Kategori', icon: Tag, end: true },
      { to: '/pengaturan', label: 'Pengaturan', icon: Settings, end: true },
    ],
  },
] as const

const MOBILE_NAV_ITEMS = [
  { to: '/beranda', label: 'Dashboard', icon: Home },
  { to: '/analitik', label: 'Analitik', icon: BarChart3 },
  { to: '/anggaran', label: 'Anggaran', icon: Target },
  { to: '/dompet', label: 'Dompet', icon: CreditCard },
  { to: '/pengaturan', label: 'Pengaturan', icon: Settings },
] as const

const MOBILE_NAV_PATHS = MOBILE_NAV_ITEMS.map((item) => item.to)

const PAGE_HEADERS: Record<
  string,
  { title: string; subtitle: string; icon: typeof Home }
> = {
  '/beranda': {
    title: 'Dashboard',
    subtitle: 'Ringkasan saldo & arus kas',
    icon: Home,
  },
  '/analitik': {
    title: 'Analitik',
    subtitle: 'Perbandingan pengeluaran & proporsi kategori',
    icon: BarChart3,
  },
  '/anggaran': {
    title: 'Anggaran',
    subtitle: 'Batas pengeluaran bulanan per kategori',
    icon: Target,
  },
  '/dompet': {
    title: 'Dompet',
    subtitle: 'Kelola dompet, tagihan, cicilan & target',
    icon: CreditCard,
  },
  '/pengaturan': {
    title: 'Pengaturan',
    subtitle: 'Kelola akun, pengingat jatuh tempo, keamanan PIN, dan data keuangan.',
    icon: Settings,
  },
  '/laporan': {
    title: 'Ekspor Excel',
    subtitle: 'Unduh laporan keuangan multi-sheet (.xlsx)',
    icon: FileSpreadsheet,
  },
  '/pengaturan/kategori': {
    title: 'Kelola Kategori',
    subtitle: 'Atur kategori pemasukan & pengeluaran',
    icon: Tag,
  },
}

export function AppShell() {
  const location = useLocation()
  const navigate = useNavigate()
  const { user, isSigningOut } = useAuth()
  const isOnline = useOnlineStatus()
  const [avatarFailed, setAvatarFailed] = useState(false)

  useEffect(() => {
    setAvatarFailed(false)
  }, [user?.avatarUrl])

  useEffect(() => schedulePrimaryRoutesPreload(), [])

  const activeMobileIndex = MOBILE_NAV_ITEMS.findIndex(
    (item) => location.pathname === item.to || location.pathname.startsWith(`${item.to}/`),
  )
  const activeSwipePath =
    activeMobileIndex >= 0 ? MOBILE_NAV_PATHS[activeMobileIndex] : MOBILE_NAV_PATHS[0]

  const { ref: mainSwipeRef, motionRef: mainMotionRef } = useSwipeTabs<
    (typeof MOBILE_NAV_PATHS)[number],
    HTMLElement
  >({
    items: MOBILE_NAV_PATHS,
    activeItem: activeSwipePath,
    disabled: activeMobileIndex < 0,
    onChange: (nextPath) => {
      preloadRoute(nextPath)
      navigate(nextPath)
    },
  })

  const pageMeta = PAGE_HEADERS[location.pathname] ?? {
    title: 'Dompetku',
    subtitle: 'Ringkasan keuangan pribadi',
    icon: WalletIcon,
  }
  const PageIcon = pageMeta.icon
  const headerSubtitle = pageMeta.subtitle
  const initials = (Array.from((user?.displayName ?? '').trim())[0] ?? 'D').toUpperCase()
  const showPeriodBar =
    location.pathname === '/beranda' ||
    location.pathname === '/analitik' ||
    location.pathname === '/anggaran'

  return (
    <div className={`app-stage${isSigningOut ? ' auth-exiting' : ''}`}>
      <a href="#mainWorkspace" className="skip-link">
        Lewati ke konten utama
      </a>

      <div className="shell shell-topnav">
        <header className="top-chrome auth-stagger-1">
          <div className="top-chrome-inner">
            <Link
              to="/beranda"
              className="brand-cluster top-brand-link"
              onMouseEnter={() => preloadRoute('/beranda')}
              onFocus={() => preloadRoute('/beranda')}
              onTouchStart={() => preloadRoute('/beranda')}
            >
              <div className="brand-mark">
                <BrandLogo size={24} variant="glyph" />
              </div>
              <span className="brand-text">Dompetku</span>
            </Link>

            <nav className="apple-top-dock" data-glass-host="" aria-label="Navigasi utama">
              <LazyGlassLens value={location.pathname} itemSelector="a.apple-dock-btn" />
              {NAV_GROUPS.map((group, groupIndex) => (
                <Fragment key={group.label}>
                  {groupIndex > 0 && <span className="apple-dock-sep" aria-hidden="true" />}
                  {group.items.map(({ to, label, icon: Icon, end }) => (
                    <NavLink
                      key={to}
                      to={to}
                      end={end}
                      aria-label={label}
                      className={({ isActive }) => `apple-dock-btn${isActive ? ' active' : ''}`}
                      onMouseEnter={() => preloadRoute(to)}
                      onFocus={() => preloadRoute(to)}
                      onTouchStart={() => preloadRoute(to)}
                    >
                      {({ isActive }) => (
                        <>
                          {isActive && (
                            <span
                              data-glass-highlight=""
                              className="lg-lens-highlight"
                              aria-hidden="true"
                            />
                          )}
                          <Icon size={18} aria-hidden="true" />
                          <span className="apple-dock-tip" role="tooltip">
                            {label}
                          </span>
                        </>
                      )}
                    </NavLink>
                  ))}
                </Fragment>
              ))}
            </nav>

            <div className="top-chrome-right">
              {showPeriodBar && <MonthSelectorBar compact />}
              {location.pathname === '/pengaturan' && (
                <span className="pill-badge top-sync-pill">
                  <span
                    className={`status-dot ${isOnline ? 'online' : 'offline'}`}
                    aria-hidden="true"
                  />
                  {isOnline ? 'Sinkron Aktif' : 'Offline'}
                </span>
              )}
              <div
                className="avatar-dot top-avatar-badge"
                title={user?.displayName ?? 'Akun masuk'}
                aria-label={user?.displayName ? `Akun masuk: ${user.displayName}` : 'Akun masuk'}
              >
                {user?.avatarUrl && !avatarFailed ? (
                  <img
                    src={user.avatarUrl}
                    alt={user.displayName}
                    referrerPolicy="no-referrer"
                    onError={() => setAvatarFailed(true)}
                  />
                ) : (
                  initials
                )}
              </div>
            </div>
          </div>
        </header>

        <main ref={mainSwipeRef} id="mainWorkspace" className="scroll-content topnav-scroll">
          <div ref={mainMotionRef} className="content-container topnav-container">
            {!isOnline && <OfflineBanner />}
            <IosInstallBanner />
            {location.pathname !== '/beranda' && location.pathname !== '/analitik' && (
              <div className="page-intro-bar">
                <div className="header-left">
                  <div className="header-title-icon" aria-hidden="true">
                    <PageIcon size={16} />
                  </div>
                  <div style={{ minWidth: 0 }}>
                    <h1 className="page-title">{pageMeta.title}</h1>
                    <div className="page-subtitle">{headerSubtitle}</div>
                  </div>
                </div>
              </div>
            )}
            <Suspense fallback={<StateLoadingCard message="Memuat halaman..." minHeight={260} />}>
              <Outlet />
            </Suspense>
          </div>
        </main>

        <div className="mobile-dock-wrap auth-stagger-3">
          <nav className="mobile-floating-dock" data-glass-host="" aria-label="Navigasi bawah">
            <LazyGlassLens
              value={activeMobileIndex >= 0 ? activeMobileIndex : null}
              itemSelector="a.mobile-dock-btn"
            />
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
                onMouseEnter={() => preloadRoute(to)}
                onFocus={() => preloadRoute(to)}
                onTouchStart={() => preloadRoute(to)}
              >
                {({ isActive }) => (
                  <>
                    {isActive && (
                      <span
                        data-glass-highlight=""
                        className="lg-lens-highlight"
                        aria-hidden="true"
                      />
                    )}
                    <Icon size={18} aria-hidden="true" />
                    <span>{label}</span>
                  </>
                )}
              </NavLink>
            ))}
          </nav>
        </div>
      </div>

      <TransactionFormModal />
    </div>
  )
}
