import { lazy, Suspense, useEffect } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { ErrorBoundary } from './components/ErrorBoundary'
import { StateLoadingCard } from './components/StateViews'
import { ToastHost } from './components/ToastHost'
import { AuthProvider, useAuth } from './hooks/useAuth'
import { routeImporters } from './lib/routePreload'
import { LoginPage } from './pages/LoginPage'

const loadAuthenticatedShell = () => import('./components/AuthenticatedShell')
const AuthenticatedShell = lazy(() =>
  loadAuthenticatedShell().then((m) => ({ default: m.AuthenticatedShell })),
)

const DashboardPage = lazy(() =>
  routeImporters['/beranda']().then((m) => ({ default: m.DashboardPage })),
)
const AnalyticsPage = lazy(() =>
  routeImporters['/analitik']().then((m) => ({ default: m.AnalyticsPage })),
)
const BudgetsPage = lazy(() =>
  routeImporters['/anggaran']().then((m) => ({ default: m.BudgetsPage })),
)
const WalletsPage = lazy(() =>
  routeImporters['/dompet']().then((m) => ({ default: m.WalletsPage })),
)
const SettingsPage = lazy(() =>
  routeImporters['/pengaturan']().then((m) => ({ default: m.SettingsPage })),
)
const CategoriesPage = lazy(() =>
  routeImporters['/pengaturan/kategori']().then((m) => ({ default: m.CategoriesPage })),
)
const ReportsPage = lazy(() =>
  routeImporters['/laporan']().then((m) => ({ default: m.ReportsPage })),
)

function FullScreenLoading() {
  return (
    <div
      style={{
        minHeight: '100svh',
        display: 'grid',
        placeItems: 'center',
        padding: 24,
        background: 'var(--bg-fallback)',
      }}
    >
      <div style={{ width: '100%', maxWidth: 360 }}>
        <StateLoadingCard message="Menyiapkan sesi Dompetku..." minHeight={160} />
      </div>
    </div>
  )
}

function AppRoutes() {
  const { user, initializing, hasSessionHint } = useAuth()

  useEffect(() => {
    if (hasSessionHint || user) {
      void loadAuthenticatedShell()
    }
  }, [hasSessionHint, user])

  if (initializing && hasSessionHint) {
    return <FullScreenLoading />
  }

  return (
    <BrowserRouter>
      <Routes>
        <Route
          path="/login"
          element={
            user ? (
              <Navigate to="/beranda" replace />
            ) : (
              <>
                <ToastHost />
                <Suspense fallback={<FullScreenLoading />}>
                  <LoginPage />
                </Suspense>
              </>
            )
          }
        />

        <Route
          element={
            user ? (
              <Suspense fallback={<FullScreenLoading />}>
                <AuthenticatedShell userId={user.id} />
              </Suspense>
            ) : (
              <Navigate to="/login" replace />
            )
          }
        >
          <Route path="/beranda" element={<DashboardPage />} />
          <Route path="/analitik" element={<AnalyticsPage />} />
          <Route path="/anggaran" element={<BudgetsPage />} />
          <Route path="/dompet" element={<WalletsPage />} />
          <Route path="/pengaturan" element={<SettingsPage />} />
          <Route path="/pengaturan/kategori" element={<CategoriesPage />} />
          <Route path="/laporan" element={<ReportsPage />} />
        </Route>

        <Route
          path="*"
          element={<Navigate to={user ? '/beranda' : '/login'} replace />}
        />
      </Routes>
    </BrowserRouter>
  )
}

export function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <AppRoutes />
      </AuthProvider>
    </ErrorBoundary>
  )
}
