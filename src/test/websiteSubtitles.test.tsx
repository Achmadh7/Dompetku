import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AppShell } from '../components/AppShell'
import { DompetkuProvider } from '../hooks/useDompetkuData'
import { AnalyticsPage } from '../pages/AnalyticsPage'
import { BudgetsPage } from '../pages/BudgetsPage'
import { DashboardPage } from '../pages/DashboardPage'
import { ReportsPage } from '../pages/ReportsPage'
import { SettingsPage } from '../pages/SettingsPage'
import { WalletsPage } from '../pages/WalletsPage'

const mockIsNativePlatform = vi.hoisted(() => vi.fn(() => false))

vi.mock('@capacitor/core', async () => {
  const actual = await vi.importActual<typeof import('@capacitor/core')>('@capacitor/core')
  return {
    ...actual,
    Capacitor: {
      ...actual.Capacitor,
      isNativePlatform: mockIsNativePlatform,
    },
  }
})

vi.mock('../hooks/useAuth', () => ({
  useAuth: () => ({
    user: {
      id: 'u1',
      email: 'user@example.com',
      fullName: 'Pengguna Uji',
      avatarUrl: null,
      displayName: 'Pengguna Uji',
    },
    initializing: false,
    authError: null,
    isSigningIn: false,
    isSigningOut: false,
    signIn: vi.fn(),
    signInWithGoogleToken: vi.fn(),
    signInWithEmail: vi.fn(),
    registerWithEmail: vi.fn(),
    signOut: vi.fn(),
    clearAuthError: vi.fn(),
  }),
}))

vi.mock('../services/walletService', () => ({
  fetchWallets: vi.fn().mockResolvedValue([]),
  setWalletArchived: vi.fn(),
}))

vi.mock('../services/categoryService', () => ({
  fetchCategories: vi.fn().mockResolvedValue([]),
}))

vi.mock('../services/budgetService', async () => {
  const actual = await vi.importActual<typeof import('../services/budgetService')>(
    '../services/budgetService',
  )
  return {
    ...actual,
    fetchBudgetOverview: vi.fn().mockResolvedValue({
      year: 2026,
      month: 12,
      totalLimit: 0,
      totalSpent: 0,
      totalRemaining: 0,
      overallPercent: 0,
      warningCount: 0,
      exceededCount: 0,
      items: [],
    }),
  }
})

vi.mock('../services/analyticsService', () => ({
  fetchMonthlySummary: vi.fn().mockResolvedValue({
    year: 2026,
    month: 12,
    totalIncome: 0,
    totalExpense: 0,
    netCashflow: 0,
    prevMonthIncome: 0,
    prevMonthExpense: 0,
    totalWalletBalance: 0,
    expenseChangePercent: null,
    incomeChangePercent: null,
  }),
  fetchCashflowTrend: vi.fn().mockResolvedValue([]),
  fetchCategoryBreakdown: vi.fn().mockResolvedValue([]),
  fetchExpenseCategoryComparison: vi.fn().mockResolvedValue({
    period: { year: 2026, month: 12 },
    previousPeriod: { year: 2026, month: 11 },
    currentTotal: 0,
    previousTotal: 0,
    deltaAmount: 0,
    deltaPercent: null,
    items: [],
  }),
}))

vi.mock('../services/transactionService', () => ({
  fetchMonthlyTransactions: vi.fn().mockResolvedValue([]),
  fetchTransactionsInRange: vi.fn().mockResolvedValue([]),
  syncPendingOutboxTransactions: vi.fn().mockResolvedValue(0),
}))

vi.mock('../services/billService', () => ({
  fetchBills: vi.fn().mockResolvedValue([]),
}))

vi.mock('../services/installmentService', () => ({
  fetchInstallments: vi.fn().mockResolvedValue([]),
}))

vi.mock('../services/goalService', () => ({
  fetchGoals: vi.fn().mockResolvedValue([]),
}))

function renderAllRoutes(initialPath: string) {
  return render(
    <DompetkuProvider>
      <MemoryRouter initialEntries={[initialPath]}>
        <Routes>
          <Route element={<AppShell />}>
            <Route path="/beranda" element={<DashboardPage />} />
            <Route path="/analitik" element={<AnalyticsPage />} />
            <Route path="/anggaran" element={<BudgetsPage />} />
            <Route path="/dompet" element={<WalletsPage />} />
            <Route path="/laporan" element={<ReportsPage />} />
            <Route path="/pengaturan" element={<SettingsPage />} />
          </Route>
        </Routes>
      </MemoryRouter>
    </DompetkuProvider>,
  )
}

describe('Website subtitle removal vs native APK preservation', () => {
  beforeEach(() => {
    mockIsNativePlatform.mockReturnValue(false)
  })

  it('omits tab, sub-tab, and panel subtitles on the website', async () => {
    const dash = renderAllRoutes('/beranda')
    await waitFor(() => {
      expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument()
    })
    expect(screen.queryByText(/Pantau saldo, batas anggaran harian/i)).not.toBeInTheDocument()
    dash.unmount()

    const analytics = renderAllRoutes('/analitik')
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Analitik' })).toBeInTheDocument()
    })
    expect(screen.queryByText(/Perbandingan terhadap/i)).not.toBeInTheDocument()
    analytics.unmount()

    const budgets = renderAllRoutes('/anggaran')
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Anggaran' })).toBeInTheDocument()
    })
    expect(screen.queryByText('Batas pengeluaran bulanan per kategori')).not.toBeInTheDocument()
    budgets.unmount()

    const wallets = renderAllRoutes('/dompet')
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Dompet' })).toBeInTheDocument()
    })
    expect(screen.queryByText('Kelola dompet, tagihan, cicilan & target')).not.toBeInTheDocument()
    expect(screen.queryByText('Akun & saldo aktif')).not.toBeInTheDocument()
    expect(screen.queryByText('Rutin tiap bulan')).not.toBeInTheDocument()
    expect(screen.queryByText('Tenor berjalan')).not.toBeInTheDocument()
    expect(screen.queryByText('Tabungan impian')).not.toBeInTheDocument()
    wallets.unmount()

    const reports = renderAllRoutes('/laporan')
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Pratinjau Laporan' })).toBeInTheDocument()
    })
    expect(screen.queryByText('Unduh laporan keuangan multi-sheet (.xlsx)')).not.toBeInTheDocument()
    expect(
      screen.queryByText(/Pilih periode, filter data, dan sheet tambahan/i),
    ).not.toBeInTheDocument()
    reports.unmount()

    const settings = renderAllRoutes('/pengaturan')
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Pengaturan' })).toBeInTheDocument()
    })
    expect(
      screen.queryByText('Kelola akun, pengingat jatuh tempo, keamanan PIN, dan data keuangan.'),
    ).not.toBeInTheDocument()
    expect(
      screen.queryByText('Akses cepat laporan Excel, kategori transaksi, dan daftar tagihan rutin.'),
    ).not.toBeInTheDocument()
    expect(
      screen.queryByText('Ubah status pengingat langsung tanpa membuka jendela terpisah.'),
    ).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('tab', { name: /Pengingat & Notifikasi/i }))
    expect(
      screen.queryByText('Atur izin notifikasi perangkat dan jadwal pengingat latar belakang.'),
    ).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('tab', { name: /Keamanan & PIN/i }))
    expect(
      screen.queryByText('Lindungi akses Dompetku di perangkat ini dengan PIN 4 sampai 8 digit.'),
    ).not.toBeInTheDocument()
    settings.unmount()
  })

  it('keeps tab, sub-tab, and panel subtitles on native APK', async () => {
    mockIsNativePlatform.mockReturnValue(true)

    const dash = renderAllRoutes('/beranda')
    await waitFor(() => {
      expect(screen.getByText(/Pantau saldo, batas anggaran harian/i)).toBeInTheDocument()
    })
    dash.unmount()

    const wallets = renderAllRoutes('/dompet')
    await waitFor(() => {
      expect(screen.getByText('Kelola dompet, tagihan, cicilan & target')).toBeInTheDocument()
    })
    expect(screen.getByText('Akun & saldo aktif')).toBeInTheDocument()
    wallets.unmount()

    const reports = renderAllRoutes('/laporan')
    await waitFor(() => {
      expect(screen.getByText('Unduh laporan keuangan multi-sheet (.xlsx)')).toBeInTheDocument()
    })
    expect(
      screen.getByText(/Pilih periode, filter data, dan sheet tambahan/i),
    ).toBeInTheDocument()
    reports.unmount()

    const settings = renderAllRoutes('/pengaturan')
    await waitFor(() => {
      expect(
        screen.getByText('Kelola akun, pengingat jatuh tempo, keamanan PIN, dan data keuangan.'),
      ).toBeInTheDocument()
    })
    expect(
      screen.getByText('Akses cepat laporan Excel, kategori transaksi, dan daftar tagihan rutin.'),
    ).toBeInTheDocument()
    settings.unmount()
  })
})
