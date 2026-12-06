import { lazy, Suspense } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AppLockGate } from './components/AppLockGate'
import { AppShell } from './components/AppShell'
import { ErrorBoundary } from './components/ErrorBoundary'
import { StateLoadingCard } from './components/StateViews'
import { ToastHost } from './components/ToastHost'
import { AuthProvider, useAuth } from './hooks/useAuth'
import { DompetkuProvider } from './hooks/useDompetkuData'
import { LoginPage } from './pages/LoginPage'

const DashboardPage = lazy(() =>
  import('./pages/DashboardPage').then((m) => ({ default: m.DashboardPage })),
)
const AnalyticsPage = lazy(() =>
  import('./pages/AnalyticsPage').then((m) => ({ default: m.AnalyticsPage })),
)
const BudgetsPage = lazy(() =>
  import('./pages/BudgetsPage').then((m) => ({ default: m.BudgetsPage })),
)
const WalletsPage = lazy(() =>
  import('./pages/WalletsPage').then((m) => ({ default: m.WalletsPage })),
)
const SettingsPage = lazy(() =>
  import('./pages/SettingsPage').then((m) => ({ default: m.SettingsPage })),
)
const CategoriesPage = lazy(() =>
  import('./pages/CategoriesPage').then((m) => ({ default: m.CategoriesPage })),
)

function FullScreenLoading() {
  return (
    <div
      style={{
        minHeight: '100dvh',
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
  const { user, initializing } = useAuth()

  if (initializing) {
    return <FullScreenLoading />
  }

  return (
    <DompetkuProvider key={user?.id ?? 'guest'}>
      <BrowserRouter>
        <ToastHost />
        <Suspense fallback={<FullScreenLoading />}>
          <Routes>
            <Route
              path="/login"
              element={user ? <Navigate to="/beranda" replace /> : <LoginPage />}
            />

            <Route
              element={
                user ? (
                  <AppLockGate>
                    <AppShell />
                  </AppLockGate>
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
            </Route>

            <Route
              path="*"
              element={<Navigate to={user ? '/beranda' : '/login'} replace />}
            />
          </Routes>
        </Suspense>
      </BrowserRouter>
    </DompetkuProvider>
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
