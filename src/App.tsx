import { lazy, Suspense, useEffect } from 'react'
import { BrowserRouter, Navigate, Route, Routes, useNavigate, useSearchParams } from 'react-router-dom'
import { AppLockGate } from './components/AppLockGate'
import { AppShell } from './components/AppShell'
import { ErrorBoundary } from './components/ErrorBoundary'
import { StateLoadingCard } from './components/StateViews'
import { AuthProvider, useAuth } from './hooks/useAuth'
import { DompetkuProvider, useDompetku } from './hooks/useDompetkuData'
import { parseBankNotificationText } from './lib/mutationParser'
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

function ShareTargetHandler() {
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const { openCreateTransaction } = useDompetku()

  useEffect(() => {
    const raw = [searchParams.get('title'), searchParams.get('text'), searchParams.get('url')]
      .filter(Boolean)
      .join(' ')
      .trim()

    if (raw) {
      const parsed = parseBankNotificationText(raw)
      if (parsed) {
        openCreateTransaction(parsed.draft.type, parsed.draft)
      } else {
        openCreateTransaction('expense', { note: raw.slice(0, 140) })
      }
    }
    navigate('/beranda', { replace: true })
  }, [searchParams, openCreateTransaction, navigate])

  return <FullScreenLoading />
}

function AppRoutes() {
  const { user, initializing } = useAuth()

  if (initializing) {
    return <FullScreenLoading />
  }

  return (
    <DompetkuProvider key={user?.id ?? 'guest'}>
      <BrowserRouter>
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
              <Route path="/share-target" element={<ShareTargetHandler />} />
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
