export const routeImporters = {
  '/beranda': () => import('../pages/DashboardPage'),
  '/analitik': () => import('../pages/AnalyticsPage'),
  '/anggaran': () => import('../pages/BudgetsPage'),
  '/dompet': () => import('../pages/WalletsPage'),
  '/pengaturan': () => import('../pages/SettingsPage'),
  '/pengaturan/kategori': () => import('../pages/CategoriesPage'),
  '/laporan': () => import('../pages/ReportsPage'),
} as const

export type PreloadableRoute = keyof typeof routeImporters

const PRIMARY_ROUTES: readonly PreloadableRoute[] = [
  '/beranda',
  '/analitik',
  '/anggaran',
  '/dompet',
  '/laporan',
  '/pengaturan/kategori',
  '/pengaturan',
]

const preloaded = new Set<string>()

export function preloadRoute(path: string): void {
  if (preloaded.has(path)) return
  const loader = routeImporters[path as PreloadableRoute]
  if (!loader) return
  preloaded.add(path)
  void loader().catch(() => {
    preloaded.delete(path)
  })
}

export function schedulePrimaryRoutesPreload(): () => void {
  if (typeof window === 'undefined' || import.meta.env.MODE === 'test') {
    return () => undefined
  }

  const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection
  if (connection?.saveData) {
    return () => undefined
  }

  const run = () => {
    for (const path of PRIMARY_ROUTES) {
      preloadRoute(path)
    }
  }

  let idleId: number | null = null
  let timerId: number | null = null

  const scheduleAfterLoad = () => {
    timerId = window.setTimeout(() => {
      if (typeof window.requestIdleCallback === 'function') {
        idleId = window.requestIdleCallback(run, { timeout: 2500 })
      } else {
        run()
      }
    }, 2000)
  }

  if (document.readyState === 'complete') {
    scheduleAfterLoad()
  } else {
    window.addEventListener('load', scheduleAfterLoad, { once: true })
  }

  return () => {
    window.removeEventListener('load', scheduleAfterLoad)
    if (timerId !== null) window.clearTimeout(timerId)
    if (idleId !== null && typeof window.cancelIdleCallback === 'function') {
      window.cancelIdleCallback(idleId)
    }
  }
}
