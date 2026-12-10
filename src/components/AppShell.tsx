import { Capacitor } from '@capacitor/core'
import {
  BarChart3,
  ChevronDown,
  CreditCard,
  FileSpreadsheet,
  Home,
  LogOut,
  Settings,
  Tag,
  Target,
  Wallet as WalletIcon,
} from 'lucide-react'
import { Suspense, useEffect, useRef, useState } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../hooks/useAuth'
import { useDialogFocusTrap } from '../hooks/useDialogFocusTrap'
import { useOnlineStatus } from '../hooks/useOnlineStatus'
import { useSwipeTabs } from '../hooks/useSwipeTabs'
import { preloadRoute, schedulePrimaryRoutesPreload } from '../lib/routePreload'
import { BrandLogo } from './BrandLogo'
import { IosInstallBanner } from './IosInstallBanner'
import { LazyGlassLens } from './liquid-glass/LazyLiquidGlass'
import { MonthSelectorBar } from './MonthSelectorBar'
import { OfflineBanner, StateLoadingCard } from './StateViews'
import { TransactionFormModal } from './TransactionFormModal'

const SIDEBAR_CATEGORIES = [
  {
    label: 'Ringkasan',
    items: [
      { to: '/beranda', label: 'Dashboard', icon: Home },
      { to: '/analitik', label: 'Analitik', icon: BarChart3 },
    ],
  },
  {
    label: 'Keuangan',
    items: [
      { to: '/anggaran', label: 'Anggaran', icon: Target },
      { to: '/dompet', label: 'Dompet', icon: CreditCard },
    ],
  },
  {
    label: 'Sistem',
    items: [
      { to: '/laporan', label: 'Ekspor Excel', icon: FileSpreadsheet },
      { to: '/pengaturan/kategori', label: 'Kategori', icon: Tag },
    ],
  },
] as const

const PRIMARY_NAV_ITEMS = [
  ...SIDEBAR_CATEGORIES[0].items,
  ...SIDEBAR_CATEGORIES[1].items,
] as const
const PRIMARY_NAV_PATHS = PRIMARY_NAV_ITEMS.map((item) => item.to)
const SIDEBAR_PATHS: readonly string[] = SIDEBAR_CATEGORIES.flatMap((group) =>
  group.items.map((item) => item.to),
)
const NAV_TRANSITION_ORDER: readonly string[] = [...SIDEBAR_PATHS, '/pengaturan']

const ACCOUNT_MENU_ITEMS = [
  {
    to: '/pengaturan',
    label: 'Pengaturan',
    sub: 'Akun, notifikasi, PIN & perangkat',
    icon: Settings,
    mobileOnly: false,
  },
  {
    to: '/laporan',
    label: 'Ekspor Excel (.xlsx)',
    sub: 'Unduh laporan keuangan',
    icon: FileSpreadsheet,
    mobileOnly: true,
  },
  {
    to: '/pengaturan/kategori',
    label: 'Kelola Kategori',
    sub: 'Atur kategori transaksi',
    icon: Tag,
    mobileOnly: true,
  },
] as const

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
  const { user, isSigningOut, signOut } = useAuth()
  const isOnline = useOnlineStatus()
  const [avatarFailed, setAvatarFailed] = useState(false)
  const [accountMenuOpen, setAccountMenuOpen] = useState(false)
  const [confirmSignOut, setConfirmSignOut] = useState(false)
  const [signingOut, setSigningOut] = useState(false)
  const [signOutError, setSignOutError] = useState<string | null>(null)
  const accountMenuRef = useRef<HTMLDivElement | null>(null)
  const accountTriggerRef = useRef<HTMLButtonElement | null>(null)
  const signOutPanelRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    setAvatarFailed(false)
  }, [user?.avatarUrl])

  useEffect(() => {
    setAccountMenuOpen(false)
  }, [location.pathname])

  useEffect(() => {
    if (!accountMenuOpen) return
    const handlePointerDown = (e: PointerEvent) => {
      if (accountMenuRef.current && e.target instanceof Node && !accountMenuRef.current.contains(e.target)) {
        setAccountMenuOpen(false)
      }
    }
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setAccountMenuOpen(false)
        accountTriggerRef.current?.focus()
      }
    }
    document.addEventListener('pointerdown', handlePointerDown)
    window.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown)
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [accountMenuOpen])

  useDialogFocusTrap({
    open: confirmSignOut,
    containerRef: signOutPanelRef,
    onClose: () => setConfirmSignOut(false),
    disabled: signingOut,
  })

  useEffect(() => schedulePrimaryRoutesPreload(), [])

  const activePrimaryIndex = PRIMARY_NAV_ITEMS.findIndex(
    (item) => location.pathname === item.to || location.pathname.startsWith(`${item.to}/`),
  )
  const activeSwipePath =
    activePrimaryIndex >= 0 ? PRIMARY_NAV_PATHS[activePrimaryIndex] : PRIMARY_NAV_PATHS[0]
  const activeSidebarPath = SIDEBAR_PATHS.includes(location.pathname) ? location.pathname : null

  const { ref: mainSwipeRef, motionRef: mainMotionRef } = useSwipeTabs<
    (typeof PRIMARY_NAV_PATHS)[number],
    HTMLElement
  >({
    items: PRIMARY_NAV_PATHS,
    activeItem: activeSwipePath,
    disabled: activePrimaryIndex < 0,
    transitionKey: location.pathname,
    transitionItems: NAV_TRANSITION_ORDER,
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
  const isNativePlatform = Capacitor.isNativePlatform()
  const displayName = user?.displayName?.trim() || 'Akun Dompetku'
  const initials = (Array.from(displayName)[0] ?? 'D').toUpperCase()
  const showPeriodBar =
    location.pathname === '/analitik' || location.pathname === '/anggaran'

  const handleConfirmSignOut = async () => {
    setSigningOut(true)
    setSignOutError(null)
    try {
      await signOut()
      setConfirmSignOut(false)
    } catch {
      setSignOutError('Gagal keluar dari akun. Silakan coba lagi.')
    } finally {
      setSigningOut(false)
    }
  }

  return (
    <div className={`app-stage${isSigningOut ? ' auth-exiting' : ''}`}>
      <a href="#mainWorkspace" className="skip-link">
        Lewati ke konten utama
      </a>

      <div className="shell shell-topnav">
        <aside className="web-floating-sidebar auth-stagger-1" aria-label="Menu samping website">
          <div className="web-sidebar-top">
            <Link
              to="/beranda"
              className="brand-cluster web-sidebar-brand"
              onMouseEnter={() => preloadRoute('/beranda')}
              onFocus={() => preloadRoute('/beranda')}
              onTouchStart={() => preloadRoute('/beranda')}
            >
              <div className="brand-mark">
                <BrandLogo size={24} variant="glyph" />
              </div>
              <span className="brand-text">Dompetku</span>
            </Link>

            <nav className="web-sidebar-nav" data-glass-host="" aria-label="Navigasi utama">
              <LazyGlassLens
                value={activeSidebarPath}
                itemSelector="a.web-sidebar-btn"
              />
              {SIDEBAR_CATEGORIES.map((group) => (
                <div key={group.label} className="web-sidebar-group">
                  <div className="web-sidebar-cat-label">{group.label}</div>
                  {group.items.map(({ to, label, icon: Icon }) => (
                    <NavLink
                      key={to}
                      to={to}
                      end
                      aria-label={label}
                      className={({ isActive }) => `web-sidebar-btn${isActive ? ' active' : ''}`}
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
                          <span className="web-sidebar-btn-icon" aria-hidden="true">
                            <Icon size={17} />
                          </span>
                          <span className="web-sidebar-btn-label">{label}</span>
                        </>
                      )}
                    </NavLink>
                  ))}
                </div>
              ))}
            </nav>
          </div>

          <div className="web-sidebar-foot">
            <span className="web-sidebar-status">
              <span
                className={`status-dot ${isOnline ? 'online' : 'offline'}`}
                aria-hidden="true"
              />
              {isOnline ? 'Sinkron Aktif' : 'Offline'}
            </span>
          </div>
        </aside>

        <div className="web-workspace">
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
              <div ref={accountMenuRef} className="account-menu-anchor">
                <button
                  ref={accountTriggerRef}
                  type="button"
                  className={`account-avatar-btn${accountMenuOpen ? ' is-open' : ''}`}
                  aria-haspopup="menu"
                  aria-expanded={accountMenuOpen}
                  aria-controls="account-menu-dropdown"
                  aria-label={user?.displayName ? `Menu akun: ${user.displayName}` : 'Menu akun'}
                  title={displayName}
                  onClick={() => setAccountMenuOpen((open) => !open)}
                >
                  <span className="avatar-dot top-avatar-badge">
                    {user?.avatarUrl && !avatarFailed ? (
                      <img
                        src={user.avatarUrl}
                        alt={displayName}
                        referrerPolicy="no-referrer"
                        onError={() => setAvatarFailed(true)}
                      />
                    ) : (
                      initials
                    )}
                  </span>
                  <span className="account-avatar-chevron" aria-hidden="true">
                    <ChevronDown size={10} />
                  </span>
                </button>

                {accountMenuOpen && (
                  <div
                    id="account-menu-dropdown"
                    role="menu"
                    aria-label="Menu akun dan pengaturan"
                    className="account-menu-dropdown"
                  >
                    <div className="account-menu-profile">
                      <span className="avatar-dot account-menu-profile-avatar" aria-hidden="true">
                        {user?.avatarUrl && !avatarFailed ? (
                          <img
                            src={user.avatarUrl}
                            alt=""
                            referrerPolicy="no-referrer"
                            onError={() => setAvatarFailed(true)}
                          />
                        ) : (
                          initials
                        )}
                      </span>
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div className="account-menu-name">{displayName}</div>
                        {user?.email && <div className="account-menu-email">{user.email}</div>}
                      </div>
                      <span className={`account-menu-status${isOnline ? ' online' : ''}`}>
                        {isOnline ? 'Aktif' : 'Offline'}
                      </span>
                    </div>

                    <div className="account-menu-sep" role="separator" />

                    <div className="account-menu-list">
                      {ACCOUNT_MENU_ITEMS.map(({ to, label, sub, icon: Icon, mobileOnly }) => {
                        const active = location.pathname === to
                        return (
                          <Link
                            key={to}
                            to={to}
                            role="menuitem"
                            className={`account-menu-item${active ? ' active' : ''}${mobileOnly ? ' account-menu-mobile-only' : ''}`}
                            onMouseEnter={() => preloadRoute(to)}
                            onFocus={() => preloadRoute(to)}
                            onTouchStart={() => preloadRoute(to)}
                            onClick={() => setAccountMenuOpen(false)}
                          >
                            <span className="account-menu-item-icon" aria-hidden="true">
                              <Icon size={15} />
                            </span>
                            <span style={{ minWidth: 0, flex: 1 }}>
                              <span className="account-menu-item-label">{label}</span>
                              <span className="account-menu-item-sub">{sub}</span>
                            </span>
                          </Link>
                        )
                      })}
                    </div>

                    <div className="account-menu-sep" role="separator" />

                    <button
                      type="button"
                      role="menuitem"
                      className="account-menu-item danger"
                      onClick={() => {
                        setAccountMenuOpen(false)
                        setSignOutError(null)
                        setConfirmSignOut(true)
                      }}
                    >
                      <span className="account-menu-item-icon" aria-hidden="true">
                        <LogOut size={15} />
                      </span>
                      <span className="account-menu-item-label">Keluar dari Akun</span>
                    </button>
                  </div>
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
                    {isNativePlatform && <div className="page-subtitle">{headerSubtitle}</div>}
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
              value={activePrimaryIndex >= 0 ? activeSwipePath : null}
              itemSelector="a.mobile-dock-btn"
            />
            {PRIMARY_NAV_ITEMS.map(({ to, label, icon: Icon }) => (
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
      </div>

      <TransactionFormModal />

      {confirmSignOut && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="shell-signout-title"
          onClick={() => !signingOut && setConfirmSignOut(false)}
        >
          <div
            ref={signOutPanelRef}
            tabIndex={-1}
            className="modal-panel stack-col"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 id="shell-signout-title" className="modal-title">
              Keluar dari Dompetku?
            </h3>
            <p style={{ margin: 0, fontSize: 14, color: 'var(--text-muted)', lineHeight: 1.5 }}>
              Anda perlu masuk kembali untuk mengakses catatan keuangan Anda. Cache lokal pada
              perangkat ini akan dibersihkan secara otomatis.
            </p>
            {signOutError && (
              <div className="error-box" role="alert">
                {signOutError}
              </div>
            )}
            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
              <button
                type="button"
                className="btn"
                disabled={signingOut}
                onClick={() => setConfirmSignOut(false)}
              >
                Batal
              </button>
              <button
                type="button"
                className="btn btn-danger"
                disabled={signingOut}
                onClick={() => void handleConfirmSignOut()}
              >
                {signingOut ? 'Keluar...' : 'Keluar'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
