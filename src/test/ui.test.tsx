import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AppShell } from '../components/AppShell'
import { CompactCashflowBars, ExpenseCategoryComparisonChart } from '../components/Charts'
import { MonthSelectorBar } from '../components/MonthSelectorBar'
import { useAsyncData } from '../hooks/useAsyncData'
import { DompetkuProvider } from '../hooks/useDompetkuData'
import { clearStoreCache } from '../services/dataStore'
import {
  formatPeriodLabel,
  getCurrentMonthPeriod,
  getPreviousMonthPeriod,
} from '../lib/formatters'
import { AnalyticsPage } from '../pages/AnalyticsPage'
import { BudgetsPage } from '../pages/BudgetsPage'
import { DashboardPage } from '../pages/DashboardPage'
import { LoginPage } from '../pages/LoginPage'
import { SettingsPage } from '../pages/SettingsPage'
import { WalletFormModal } from '../components/WalletFormModal'

const mockSignIn = vi.hoisted(() => vi.fn())
const mockSignInWithGoogleToken = vi.hoisted(() => vi.fn())
const mockSignInWithEmail = vi.hoisted(() => vi.fn())
const mockRegisterWithEmail = vi.hoisted(() => vi.fn())
const mockSignOut = vi.hoisted(() => vi.fn())
const mockResetAllUserData = vi.hoisted(() => vi.fn())
const mockCreateWallet = vi.hoisted(() => vi.fn())
const mockFetchBudgetOverview = vi.hoisted(() => vi.fn())
const mockUpsertBudget = vi.hoisted(() => vi.fn())
const mockDeleteBudget = vi.hoisted(() => vi.fn())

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
    signIn: mockSignIn,
    signInWithGoogleToken: mockSignInWithGoogleToken,
    signInWithEmail: mockSignInWithEmail,
    registerWithEmail: mockRegisterWithEmail,
    signOut: mockSignOut,
    clearAuthError: vi.fn(),
  }),
}))

vi.mock('../services/analyticsService', () => ({
  fetchMonthlySummary: vi.fn().mockResolvedValue({
    year: 2026,
    month: 12,
    totalIncome: 6_500_000,
    totalExpense: 3_850_000,
    netCashflow: 2_650_000,
    prevMonthIncome: 6_000_000,
    prevMonthExpense: 3_500_000,
    totalWalletBalance: 14_320_000,
    expenseChangePercent: 10,
    incomeChangePercent: 8.3,
  }),
  fetchCashflowTrend: vi.fn().mockResolvedValue([
    { year: 2026, month: 11, totalIncome: 6_000_000, totalExpense: 3_500_000, netCashflow: 2_500_000 },
    { year: 2026, month: 12, totalIncome: 6_500_000, totalExpense: 3_850_000, netCashflow: 2_650_000 },
  ]),
  fetchCategoryBreakdown: vi.fn().mockResolvedValue([
    {
      categoryId: 'c1',
      categoryName: 'Makan & Minum',
      iconName: 'restaurant',
      colorHex: '#EA580C',
      totalAmount: 1_500_000,
      transactionCount: 4,
      percentage: 100,
    },
  ]),
  fetchExpenseCategoryComparison: vi.fn().mockResolvedValue({
    period: { year: 2026, month: 12 },
    previousPeriod: { year: 2026, month: 11 },
    currentTotal: 1_500_000,
    previousTotal: 1_200_000,
    deltaAmount: 300_000,
    deltaPercent: 25,
    items: [
      {
        categoryId: 'c1',
        categoryName: 'Makan & Minum',
        iconName: 'restaurant',
        colorHex: '#EA580C',
        currentAmount: 1_500_000,
        previousAmount: 1_200_000,
        deltaAmount: 300_000,
        deltaPercent: 25,
        currentCount: 4,
      },
    ],
  }),
}))

vi.mock('../services/walletService', () => ({
  createWallet: mockCreateWallet,
  updateWallet: vi.fn(),
  fetchWallets: vi.fn().mockResolvedValue([
    {
      id: 'w1',
      userId: 'u1',
      name: 'BCA Utama',
      type: 'bank',
      initialBalance: 11_200_000,
      currentBalance: 11_200_000,
      colorHex: '#0F766E',
      iconName: 'account_balance',
      sortOrder: 0,
      isArchived: false,
      createdAt: null,
      updatedAt: null,
    },
    {
      id: 'w2',
      userId: 'u1',
      name: 'GoPay',
      type: 'ewallet',
      initialBalance: 1_670_000,
      currentBalance: 1_670_000,
      colorHex: '#0D9488',
      iconName: 'wallet',
      sortOrder: 1,
      isArchived: false,
      createdAt: null,
      updatedAt: null,
    },
  ]),
}))

vi.mock('../services/seeder', () => ({
  resetAllUserData: mockResetAllUserData,
}))

vi.mock('../services/budgetService', async () => {
  const actual = await vi.importActual<typeof import('../services/budgetService')>(
    '../services/budgetService',
  )
  mockFetchBudgetOverview.mockResolvedValue({
    year: 2026,
    month: 12,
    totalLimit: 0,
    totalSpent: 0,
    totalRemaining: 0,
    overallPercent: 0,
    warningCount: 0,
    exceededCount: 0,
    items: [],
  })
  return {
    ...actual,
    fetchBudgetOverview: mockFetchBudgetOverview,
    upsertBudget: mockUpsertBudget,
    deleteBudget: mockDeleteBudget,
  }
})

vi.mock('../services/categoryService', () => ({
  fetchCategories: vi.fn().mockResolvedValue([
    {
      id: 'c1',
      userId: 'u1',
      name: 'Makan & Minum',
      type: 'expense',
      iconName: 'restaurant',
      colorHex: '#EA580C',
      sortOrder: 1,
      isDefault: true,
      isArchived: false,
    },
    {
      id: 'c2',
      userId: 'u1',
      name: 'Transportasi',
      type: 'expense',
      iconName: 'directions_car',
      colorHex: '#0284C7',
      sortOrder: 2,
      isDefault: true,
      isArchived: false,
    },
  ]),
}))

vi.mock('../services/transactionService', () => ({
  fetchMonthlyTransactions: vi.fn().mockResolvedValue([
    {
      id: 'tx1',
      userId: 'u1',
      walletId: 'w1',
      destinationWalletId: null,
      categoryId: 'c1',
      type: 'expense',
      amount: 45_000,
      transactionDate: new Date(2026, 11, 5, 12, 30),
      note: 'Makan siang',
      walletName: 'BCA Utama',
      destinationWalletName: null,
      categoryName: 'Makan & Minum',
      categoryIconName: 'restaurant',
      categoryColorHex: '#DC2626',
    },
  ]),
}))

describe('MonthSelectorBar', () => {
  it('displays current month and selects previous month from dropdown list', () => {
    const current = getCurrentMonthPeriod()
    const prev = getPreviousMonthPeriod(current)

    render(
      <DompetkuProvider>
        <MonthSelectorBar />
      </DompetkuProvider>,
    )

    const trigger = screen.getByRole('button', {
      name: `Pilih bulan: ${formatPeriodLabel(current)}`,
    })
    expect(trigger).toBeInTheDocument()

    fireEvent.click(trigger)
    const listbox = screen.getByRole('listbox', { name: 'Daftar periode bulan' })
    expect(listbox).toBeInTheDocument()

    fireEvent.click(within(listbox).getByRole('option', { name: new RegExp(formatPeriodLabel(prev)) }))
    expect(screen.queryByRole('listbox', { name: 'Daftar periode bulan' })).not.toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: `Pilih bulan: ${formatPeriodLabel(prev)}` }),
    ).toBeInTheDocument()
  })
})

describe('AppShell Apple Top Dock & Account Dropdown', () => {
  it('renders 6 categorized links in website sidebar and 4 primary tabs in mobile dock without Pengaturan', () => {
    localStorage.clear()

    render(
      <DompetkuProvider>
        <MemoryRouter initialEntries={['/pengaturan/kategori']}>
          <Routes>
            <Route element={<AppShell />}>
              <Route path="/pengaturan/kategori" element={<div>Halaman Kategori</div>} />
            </Route>
          </Routes>
        </MemoryRouter>
      </DompetkuProvider>,
    )

    const topDock = screen.getByRole('navigation', { name: 'Navigasi utama' })
    expect(within(topDock).getByText('Ringkasan')).toBeInTheDocument()
    expect(within(topDock).getByText('Keuangan')).toBeInTheDocument()
    expect(within(topDock).getByText('Sistem')).toBeInTheDocument()
    expect(within(topDock).getAllByRole('link')).toHaveLength(6)
    expect(within(topDock).getByRole('link', { name: 'Dashboard' })).toHaveAttribute(
      'href',
      '/beranda',
    )
    expect(within(topDock).getByRole('link', { name: 'Ekspor Excel' })).toHaveAttribute(
      'href',
      '/laporan',
    )
    expect(within(topDock).getByRole('link', { name: 'Kategori' })).toHaveClass('active')
    expect(within(topDock).queryByRole('link', { name: 'Pengaturan' })).not.toBeInTheDocument()

    const mobileDock = screen.getByRole('navigation', { name: 'Navigasi bawah' })
    expect(within(mobileDock).getAllByRole('link')).toHaveLength(4)
    expect(within(mobileDock).getByRole('link', { name: 'Dashboard' })).toHaveAttribute(
      'href',
      '/beranda',
    )
    expect(within(mobileDock).getByRole('link', { name: 'Anggaran' })).toHaveAttribute(
      'href',
      '/anggaran',
    )
    expect(within(mobileDock).queryByRole('link', { name: 'Pengaturan' })).not.toBeInTheDocument()
    expect(within(mobileDock).queryByRole('link', { name: 'Ekspor Excel' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Catat transaksi' })).not.toBeInTheDocument()
  })

  it('renders month dropdown inside top chrome only on Analitik and Anggaran, not Beranda', () => {
    const currentLabel = formatPeriodLabel(getCurrentMonthPeriod())

    const beranda = render(
      <DompetkuProvider>
        <MemoryRouter initialEntries={['/beranda']}>
          <Routes>
            <Route element={<AppShell />}>
              <Route path="/beranda" element={<div>Konten Beranda</div>} />
            </Route>
          </Routes>
        </MemoryRouter>
      </DompetkuProvider>,
    )
    expect(
      screen.queryByRole('button', { name: `Pilih bulan: ${currentLabel}` }),
    ).not.toBeInTheDocument()
    beranda.unmount()

    for (const path of ['/analitik', '/anggaran']) {
      const { unmount } = render(
        <DompetkuProvider>
          <MemoryRouter initialEntries={[path]}>
            <Routes>
              <Route element={<AppShell />}>
                <Route path="/analitik" element={<div>Konten Analitik</div>} />
                <Route path="/anggaran" element={<div>Konten Anggaran</div>} />
              </Route>
            </Routes>
          </MemoryRouter>
        </DompetkuProvider>,
      )

      expect(
        screen.getByRole('button', { name: `Pilih bulan: ${currentLabel}` }),
      ).toBeInTheDocument()
      unmount()
    }
  })

  it('opens account dropdown from avatar, navigates to Pengaturan, and opens SignOut confirmation', async () => {
    mockSignOut.mockResolvedValue(undefined)
    render(
      <DompetkuProvider>
        <MemoryRouter initialEntries={['/beranda']}>
          <Routes>
            <Route element={<AppShell />}>
              <Route path="/beranda" element={<div>Konten Beranda</div>} />
              <Route path="/pengaturan" element={<div>Halaman Pengaturan</div>} />
            </Route>
          </Routes>
        </MemoryRouter>
      </DompetkuProvider>,
    )

    const avatarBtn = screen.getByRole('button', { name: /Menu akun/i })
    expect(avatarBtn).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(avatarBtn)

    expect(avatarBtn).toHaveAttribute('aria-expanded', 'true')
    const menu = screen.getByRole('menu', { name: /Menu akun dan pengaturan/i })
    expect(within(menu).getByText('Pengguna Uji')).toBeInTheDocument()
    expect(within(menu).getByText('user@example.com')).toBeInTheDocument()
    expect(within(menu).getByRole('menuitem', { name: /Ekspor Excel/i })).toHaveAttribute(
      'href',
      '/laporan',
    )
    expect(within(menu).getByRole('menuitem', { name: /Kelola Kategori/i })).toHaveAttribute(
      'href',
      '/pengaturan/kategori',
    )

    fireEvent.click(within(menu).getByRole('menuitem', { name: /Pengaturan/i }))
    await waitFor(() => {
      expect(screen.getByText('Halaman Pengaturan')).toBeInTheDocument()
    })
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /Menu akun/i }))
    fireEvent.click(screen.getByRole('menuitem', { name: /Keluar dari Akun/i }))
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByText('Keluar dari Dompetku?')).toBeInTheDocument()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Keluar' }))
    await waitFor(() => {
      expect(mockSignOut).toHaveBeenCalledTimes(1)
    })
  })
})

describe('LoginPage Liquid Glass & Email Auth', () => {
  afterEach(() => {
    mockSignIn.mockReset()
    mockSignInWithGoogleToken.mockReset()
    mockSignInWithEmail.mockReset()
    mockRegisterWithEmail.mockReset()
  })

  it('supports email sign-in, Google sign-in, and liquid curtain slide to register', async () => {
    render(<LoginPage />)

    const portal = screen.getByRole('main', { name: 'Autentikasi Dompetku' })
    expect(portal).not.toHaveClass('is-flipped')

    fireEvent.click(screen.getByRole('button', { name: /Lanjutkan dengan Google/i }))
    expect(mockSignIn).toHaveBeenCalledTimes(1)

    const loginPane = screen.getByRole('region', { name: 'Masuk' })
    fireEvent.change(within(loginPane).getByLabelText('Email'), {
      target: { value: 'budi@example.com' },
    })
    fireEvent.change(within(loginPane).getByLabelText('Kata Sandi'), {
      target: { value: 'rahasia123' },
    })
    fireEvent.click(within(loginPane).getByRole('button', { name: /^Masuk$/i }))

    await waitFor(() => {
      expect(mockSignInWithEmail).toHaveBeenCalledWith('budi@example.com', 'rahasia123')
    })

    fireEvent.click(within(loginPane).getByRole('button', { name: 'Buat akun' }))
    expect(portal).toHaveClass('is-flipped')

    const registerPane = screen.getByRole('region', { name: 'Buat Akun' })
    fireEvent.change(within(registerPane).getByLabelText('Nama Lengkap'), {
      target: { value: 'Budi Santoso' },
    })
    fireEvent.change(within(registerPane).getByLabelText('Email'), {
      target: { value: 'budi@example.com' },
    })
    fireEvent.change(within(registerPane).getByLabelText('Kata Sandi'), {
      target: { value: 'rahasia123' },
    })
    fireEvent.click(within(registerPane).getByRole('button', { name: /Buat Akun/i }))

    await waitFor(() => {
      expect(mockRegisterWithEmail).toHaveBeenCalledWith(
        'Budi Santoso',
        'budi@example.com',
        'rahasia123',
      )
    })

    fireEvent.click(within(registerPane).getByRole('button', { name: 'Masuk' }))
    expect(portal).not.toHaveClass('is-flipped')
  })

  it('supports Konsep 4 Botanical Mint Mist welcome flow, auth flows, and validation shake parity on mobile', async () => {
    const origMatchMedia = window.matchMedia
    try {
      window.matchMedia = vi.fn().mockImplementation((query: string) => ({
        matches: query.includes('639px'),
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      }))

      const { container, unmount } = render(<LoginPage />)
      const page = container.querySelector('.k4-page') as HTMLElement
      expect(page).not.toBeNull()
      expect(page.dataset.view).toBe('welcome')

      // Tap Masuk on Welcome screen -> opens Login form
      const welcomeView = screen.getByRole('region', { name: 'Selamat Datang' })
      expect(within(welcomeView).getByText(/Data pribadi aman/i)).toBeInTheDocument()
      expect(within(welcomeView).getByRole('button', { name: 'Daftar Akun Baru' })).toBeInTheDocument()
      fireEvent.click(within(welcomeView).getByRole('button', { name: 'Masuk' }))
      expect(page.dataset.view).toBe('login')

      // Repeated invalid submit alternates shake-b / shake-a without clearing form
      const loginView = screen.getByRole('region', { name: 'Masuk' })
      fireEvent.click(within(loginView).getByRole('button', { name: /^Masuk$/i }))
      const emailShell = within(loginView).getByLabelText('Email').closest('.k4-inp-shell')
      expect(emailShell).toHaveClass('is-invalid')
      expect(emailShell).toHaveClass('shake-b')

      fireEvent.click(within(loginView).getByRole('button', { name: /^Masuk$/i }))
      expect(emailShell).toHaveClass('shake-a')

      fireEvent.change(within(loginView).getByLabelText('Email'), {
        target: { value: 'sari@example.com' },
      })
      fireEvent.change(within(loginView).getByLabelText('Kata Sandi'), {
        target: { value: 'rahasia123' },
      })
      fireEvent.click(within(loginView).getByRole('button', { name: /^Masuk$/i }))
      await waitFor(() => {
        expect(mockSignInWithEmail).toHaveBeenCalledWith('sari@example.com', 'rahasia123')
      })

      // Switch to Daftar Sekarang -> register view -> back button returns to welcome
      fireEvent.click(within(loginView).getByRole('button', { name: 'Daftar Sekarang' }))
      expect(page.dataset.view).toBe('register')

      const registerView = screen.getByRole('region', { name: 'Buat Akun' })
      fireEvent.click(within(registerView).getByRole('button', { name: 'Kembali' }))
      expect(page.dataset.view).toBe('welcome')

      unmount()
    } finally {
      window.matchMedia = origMatchMedia
    }
  })

  it('opens mobile Google bottom sheet on web HP (<=639px) before falling back to OAuth page', () => {
    const origMatchMedia = window.matchMedia
    try {
      window.matchMedia = vi.fn().mockImplementation((query: string) => ({
        matches: query.includes('639px'),
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      }))

      const { unmount } = render(<LoginPage />)
      const welcomeSheet = screen.getByRole('region', { name: 'Selamat Datang' })
      fireEvent.click(within(welcomeSheet).getByRole('button', { name: 'Masuk' }))

      const loginSheet = screen.getByRole('region', { name: 'Masuk' })
      fireEvent.click(within(loginSheet).getByRole('button', { name: /Lanjutkan dengan Google/i }))

      expect(mockSignIn).not.toHaveBeenCalled()
      const dialog = screen.getByRole('dialog', { name: 'Masuk dengan Google' })
      expect(dialog).toBeInTheDocument()

      fireEvent.click(within(dialog).getByRole('button', { name: /Masuk lewat Akun Google|Lanjutkan lewat Akun Google/i }))
      expect(mockSignIn).toHaveBeenCalledTimes(1)
      unmount()
    } finally {
      window.matchMedia = origMatchMedia
    }
  })
})

describe('DashboardPage Konsep 1 Solid Layout', () => {
  it('renders balance hero, 4 full-rupiah KPI cards, 6-month cashflow, and mint filter pills', async () => {
    render(
      <DompetkuProvider>
        <MemoryRouter>
          <DashboardPage />
        </MemoryRouter>
      </DompetkuProvider>,
    )

    await waitFor(() => {
      expect(screen.getByText('Total Saldo Semua Dompet')).toBeInTheDocument()
    })

    expect(screen.getByText('Arus Kas 6 Bulan')).toBeInTheDocument()
    expect(screen.getByText('Tagihan & Jatuh Tempo')).toBeInTheDocument()
    expect(screen.getByText('Aktivitas Terkini')).toBeInTheDocument()

    const kpiQuad = screen.getByLabelText('Ringkasan metrik bulanan')
    expect(within(kpiQuad).getByText('Pemasukan')).toBeInTheDocument()
    expect(within(kpiQuad).getByText('Pengeluaran')).toBeInTheDocument()
    expect(within(kpiQuad).getByText('Surplus Bersih')).toBeInTheDocument()
    expect(within(kpiQuad).getByText('Rp 6.500.000')).toBeInTheDocument()
    expect(within(kpiQuad).getByText('Rp 3.850.000')).toBeInTheDocument()
    expect(within(kpiQuad).getByText('Rp 2.650.000')).toBeInTheDocument()

    const quickActions = screen.getByRole('group', { name: 'Aksi cepat pencatatan' })
    const incomeBtn = within(quickActions).getByRole('button', { name: '+ Pemasukan' })
    const expenseBtn = within(quickActions).getByRole('button', { name: '- Pengeluaran' })
    expect(incomeBtn).toHaveClass('btn-mint-in')
    expect(expenseBtn).toHaveClass('btn-red-out')

    const filterGroup = screen.getByRole('group', { name: 'Filter jenis transaksi' })
    expect(within(filterGroup).getByRole('button', { name: 'Semua' })).toHaveClass(
      'dash-mint-pill',
      'active',
    )
    expect(within(filterGroup).getByRole('button', { name: 'Pengeluaran' })).toHaveClass(
      'dash-mint-pill',
    )
    expect(within(filterGroup).getByRole('button', { name: 'Pemasukan' })).toHaveClass(
      'dash-mint-pill',
    )

    const eyeBtn = screen.getByRole('button', { name: 'Sembunyikan saldo' })
    expect(eyeBtn).toHaveAttribute('aria-pressed', 'false')
    fireEvent.click(eyeBtn)
    const showBtn = screen.getByRole('button', { name: 'Tampilkan saldo' })
    expect(showBtn).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getAllByText('Rp ••••••').length).toBeGreaterThan(0)
    fireEvent.click(showBtn)
    expect(screen.getByRole('button', { name: 'Sembunyikan saldo' })).toHaveAttribute(
      'aria-pressed',
      'false',
    )

    const walletPair = screen.getByRole('group', { name: 'Ringkasan dompet utama' })
    expect(
      within(walletPair).getByRole('button', { name: /BCA Utama/i }),
    ).toBeInTheDocument()
    expect(within(walletPair).getByRole('button', { name: /GoPay/i })).toBeInTheDocument()
    expect(screen.queryByRole('combobox', { name: 'Filter dompet' })).not.toBeInTheDocument()
  })
})

describe('CompactCashflowBars Persistent Info', () => {
  it('renders separate income/expense bars and displays full Rupiah summary on click', () => {
    const { container } = render(
      <CompactCashflowBars
        points={[
          { year: 2026, month: 11, totalIncome: 1_000_000, totalExpense: 400_000, netCashflow: 600_000 },
          { year: 2026, month: 12, totalIncome: 5_000_000, totalExpense: 1_500_000, netCashflow: 3_500_000 },
        ]}
      />,
    )

    expect(container.querySelectorAll('.seg-cap-in')).toHaveLength(2)
    expect(container.querySelectorAll('.seg-base-out')).toHaveLength(2)

    expect(screen.getByText('Des 2026')).toBeInTheDocument()
    expect(screen.getByText('+Rp 5.000.000')).toBeInTheDocument()
    expect(screen.getByText('-Rp 1.500.000')).toBeInTheDocument()

    const novBar = screen.getByRole('button', { name: /Nov 2026/i })
    fireEvent.click(novBar)
    expect(screen.getByText('Nov 2026')).toBeInTheDocument()
    expect(screen.getByText('+Rp 1.000.000')).toBeInTheDocument()
    expect(screen.getByText('-Rp 400.000')).toBeInTheDocument()
  })
})

describe('SettingsPage SignOut Modal', () => {
  afterEach(() => {
    mockSignOut.mockReset()
    mockResetAllUserData.mockReset()
  })

  it('displays error inside the confirmation dialog if sign-out fails', async () => {
    mockSignOut.mockRejectedValueOnce(new Error('network error'))

    render(
      <DompetkuProvider>
        <MemoryRouter>
          <SettingsPage />
        </MemoryRouter>
      </DompetkuProvider>,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Keluar dari Akun' }))
    const dialog = screen.getByRole('dialog')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Keluar' }))

    await waitFor(() => {
      expect(within(dialog).getByRole('alert')).toHaveTextContent(
        'Gagal keluar dari akun. Silakan coba lagi.',
      )
    })
  })

  it('renders Konsep 1 rail settings without H-1 or Atur detail, matches danger buttons, and resets user data', async () => {
    mockResetAllUserData.mockResolvedValueOnce(undefined)

    render(
      <DompetkuProvider>
        <MemoryRouter>
          <SettingsPage />
        </MemoryRouter>
      </DompetkuProvider>,
    )

    expect(screen.getByText('Pengingat jatuh tempo')).toBeInTheDocument()
    expect(screen.queryByText(/H-1/i)).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Atur detail/i })).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('tab', { name: /Perangkat & Bahaya/i }))
    const deleteDataBtn = screen.getByRole('button', { name: 'Hapus Data' })
    const deleteAccountBtn = screen.getByRole('button', { name: 'Hapus Akun' })
    expect(deleteDataBtn).toHaveClass('btn', 'btn-danger', 'btn-sm')
    expect(deleteAccountBtn).toHaveClass('btn', 'btn-danger', 'btn-sm')

    fireEvent.click(deleteDataBtn)
    const dialog = screen.getByRole('dialog', { name: 'Hapus Semua Data?' })
    const slider = await within(dialog).findByRole('slider', {
      name: /Geser untuk hapus semua data/i,
    })
    fireEvent.keyDown(slider, { key: 'End' })

    await waitFor(() => {
      expect(mockResetAllUserData).toHaveBeenCalledTimes(1)
      expect(screen.getByRole('status')).toHaveTextContent(
        'Seluruh data transaksi, dompet, dan kategori khusus telah dihapus.',
      )
    })
  })
})

describe('WalletFormModal Auto Icon', () => {
  afterEach(() => {
    mockCreateWallet.mockReset()
  })

  it('auto-assigns icon from wallet type without rendering manual icon picker', async () => {
    mockCreateWallet.mockResolvedValueOnce({ id: 'w-new' })

    render(<WalletFormModal open existing={null} onClose={vi.fn()} onSaved={vi.fn()} />)

    expect(screen.queryByText('Ikon')).not.toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('Nama dompet'), {
      target: { value: 'Bank Mandiri' },
    })
    fireEvent.change(screen.getByLabelText('Tipe sumber dana'), {
      target: { value: 'bank' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Tambah Dompet' }))

    await waitFor(() => {
      expect(mockCreateWallet).toHaveBeenCalledWith(
        expect.objectContaining({
          name: 'Bank Mandiri',
          type: 'bank',
          iconName: 'account_balance',
        }),
      )
    })
  })
})

describe('BudgetsPage & Beranda Status Anggaran', () => {
  afterEach(() => {
    mockUpsertBudget.mockReset()
    mockDeleteBudget.mockReset()
    mockFetchBudgetOverview.mockResolvedValue({
      year: 2026,
      month: 12,
      totalLimit: 0,
      totalSpent: 0,
      totalRemaining: 0,
      overallPercent: 0,
      warningCount: 0,
      exceededCount: 0,
      items: [],
    })
  })

  it('creates a monthly category budget on BudgetsPage', async () => {
    mockUpsertBudget.mockResolvedValueOnce({ id: 'c1' })

    render(
      <DompetkuProvider>
        <MemoryRouter>
          <BudgetsPage />
        </MemoryRouter>
      </DompetkuProvider>,
    )

    await waitFor(() => {
      expect(screen.getByText('Belum ada anggaran bulanan')).toBeInTheDocument()
    })

    fireEvent.click(screen.getByRole('button', { name: 'Buat Anggaran Pertama' }))
    const dialog = screen.getByRole('dialog', { name: 'Atur Anggaran Bulanan' })
    fireEvent.change(within(dialog).getByPlaceholderText('Contoh: 1.500.000'), {
      target: { value: '1500000' },
    })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Simpan Anggaran' }))

    await waitFor(() => {
      expect(mockUpsertBudget).toHaveBeenCalledWith({
        categoryId: 'c1',
        monthlyLimit: 1_500_000,
        alertThresholdPct: 80,
        periodKey: null,
        rolloverEnabled: false,
      })
    })
  })

  it('pre-fills baseLimit when editing a rollover budget and deletes default budgets without restricting docId', async () => {
    mockFetchBudgetOverview.mockResolvedValue({
      year: 2026,
      month: 12,
      totalLimit: 1_250_000,
      totalSpent: 500_000,
      totalRemaining: 750_000,
      overallPercent: 40,
      warningCount: 0,
      exceededCount: 0,
      items: [
        {
          id: 'default_c1',
          categoryId: 'c1',
          categoryName: 'Makan & Minum',
          iconName: 'restaurant',
          colorHex: '#EA580C',
          monthlyLimit: 1_250_000,
          baseLimit: 1_000_000,
          rolloverAmount: 250_000,
          rolloverEnabled: true,
          isMonthOverride: false,
          alertThresholdPct: 80,
          spentAmount: 500_000,
          remainingAmount: 750_000,
          usagePercent: 40,
          status: 'safe',
        },
      ],
    })
    mockDeleteBudget.mockResolvedValueOnce(undefined)

    render(
      <DompetkuProvider>
        <MemoryRouter>
          <BudgetsPage />
        </MemoryRouter>
      </DompetkuProvider>,
    )

    const editBtn = await screen.findByRole('button', { name: 'Ubah' })
    fireEvent.click(editBtn)
    const editDialog = screen.getByRole('dialog', { name: 'Ubah Anggaran Makan & Minum' })
    expect(within(editDialog).getByPlaceholderText('Contoh: 1.500.000')).toHaveValue('1.000.000')
    fireEvent.click(within(editDialog).getByRole('button', { name: 'Tutup' }))

    fireEvent.click(screen.getByRole('button', { name: 'Hapus anggaran Makan & Minum' }))
    const deleteDialog = screen.getByRole('dialog', { name: 'Hapus Anggaran Makan & Minum?' })
    fireEvent.click(within(deleteDialog).getByRole('button', { name: 'Hapus Anggaran' }))

    await waitFor(() => {
      expect(mockDeleteBudget).toHaveBeenCalledWith('c1', undefined)
    })
  })

  it('shows Status Anggaran card on DashboardPage only when budgets exist', async () => {
    mockFetchBudgetOverview.mockResolvedValueOnce({
      year: 2026,
      month: 12,
      totalLimit: 1_000_000,
      totalSpent: 850_000,
      totalRemaining: 150_000,
      overallPercent: 85,
      warningCount: 1,
      exceededCount: 0,
      items: [
        {
          id: 'c1',
          categoryId: 'c1',
          categoryName: 'Makan & Minum',
          iconName: 'restaurant',
          colorHex: '#EA580C',
          monthlyLimit: 1_000_000,
          alertThresholdPct: 80,
          spentAmount: 850_000,
          remainingAmount: 150_000,
          usagePercent: 85,
          status: 'warning',
        },
      ],
    })

    render(
      <DompetkuProvider>
        <MemoryRouter>
          <DashboardPage />
        </MemoryRouter>
      </DompetkuProvider>,
    )

    await waitFor(() => {
      expect(screen.getByText('Status Anggaran')).toBeInTheDocument()
    })
    expect(screen.getByText('1 mendekati batas')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Lihat semua' })).toHaveAttribute('href', '/anggaran')
  })
})

describe('ExpenseCategoryComparisonChart', () => {
  it('renders current vs previous month category bars, delta badges, and triggers drill-down only for current-month items', () => {
    const onSelect = vi.fn()
    render(
      <ExpenseCategoryComparisonChart
        comparison={{
          period: { year: 2026, month: 12 },
          previousPeriod: { year: 2026, month: 11 },
          currentTotal: 400_000,
          previousTotal: 650_000,
          deltaAmount: -250_000,
          deltaPercent: -38.46,
          items: [
            {
              categoryId: 'c1',
              categoryName: 'Makan & Minum',
              iconName: 'restaurant',
              colorHex: '#EA580C',
              currentAmount: 300_000,
              previousAmount: 500_000,
              deltaAmount: -200_000,
              deltaPercent: -40,
              currentCount: 2,
            },
            {
              categoryId: 'c2',
              categoryName: 'Transportasi',
              iconName: 'directions_car',
              colorHex: '#0284C7',
              currentAmount: 100_000,
              previousAmount: 0,
              deltaAmount: 100_000,
              deltaPercent: null,
              currentCount: 1,
            },
            {
              categoryId: 'c3',
              categoryName: 'Hiburan',
              iconName: 'movie',
              colorHex: '#7C3AED',
              currentAmount: 0,
              previousAmount: 150_000,
              deltaAmount: -150_000,
              deltaPercent: -100,
              currentCount: 0,
            },
          ],
        }}
        onSelectCategory={onSelect}
      />,
    )

    expect(screen.getByText('Des 2026')).toBeInTheDocument()
    expect(screen.getByText('Nov 2026')).toBeInTheDocument()
    expect(screen.getByText('-40%')).toBeInTheDocument()
    expect(screen.getByText('Baru')).toBeInTheDocument()
    expect(screen.getByText('-100%')).toBeInTheDocument()

    const makanBtn = screen.getByRole('button', { name: /Makan & Minum/i })
    fireEvent.click(makanBtn)
    expect(onSelect).toHaveBeenCalledTimes(1)
    expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ categoryId: 'c1' }))

    const hiburanBtn = screen.getByRole('button', { name: /Hiburan/i })
    expect(hiburanBtn).toBeDisabled()
  })
})

describe('AnalyticsPage Konsep 1 Layout', () => {
  it('renders 4 KPI cards, category comparison, and category proportion without 6-month trend chart', async () => {
    render(
      <DompetkuProvider>
        <MemoryRouter initialEntries={['/analitik']}>
          <AnalyticsPage />
        </MemoryRouter>
      </DompetkuProvider>,
    )

    await waitFor(() => {
      expect(screen.getByText('Perbandingan Pengeluaran per Kategori')).toBeInTheDocument()
    })

    const kpiRow = screen.getByLabelText('Ringkasan analitik bulanan')
    expect(within(kpiRow).getByText('Pemasukan')).toBeInTheDocument()
    expect(within(kpiRow).getByText('Pengeluaran')).toBeInTheDocument()
    expect(within(kpiRow).getByText('Surplus Bersih')).toBeInTheDocument()
    expect(within(kpiRow).getByText('Rasio Tabungan')).toBeInTheDocument()
    expect(within(kpiRow).getByText('Rp 6.500.000')).toBeInTheDocument()
    expect(within(kpiRow).getByText('Rp 3.850.000')).toBeInTheDocument()

    expect(screen.getByText('Proporsi Pengeluaran')).toBeInTheDocument()
    expect(screen.queryByText(/Tren Arus Kas 6 Bulan/i)).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /Ekspor Excel/i })).not.toBeInTheDocument()
  })
})

describe('useAsyncData synchronous view cache', () => {
  afterEach(() => {
    clearStoreCache()
  })

  it('renders cached data synchronously on remount without loading flash and clears on clearStoreCache', async () => {
    const deferred: { resolve: ((value: string) => void) | null } = { resolve: null }
    const fetcher = vi
      .fn<() => Promise<string>>()
      .mockResolvedValueOnce('Saldo Rp 1.000.000')
      .mockImplementationOnce(
        () =>
          new Promise<string>((resolve) => {
            deferred.resolve = resolve
          }),
      )

    function Probe() {
      const state = useAsyncData(fetcher, [], 'probe:instant-tab')
      return (
        <div>
          <span data-testid="probe-loading">{state.loading ? 'loading' : 'ready'}</span>
          <span data-testid="probe-data">{state.data ?? 'empty'}</span>
        </div>
      )
    }

    const first = render(<Probe />)
    expect(screen.getByTestId('probe-loading')).toHaveTextContent('loading')
    await waitFor(() => {
      expect(screen.getByTestId('probe-data')).toHaveTextContent('Saldo Rp 1.000.000')
    })
    first.unmount()

    // Remounting the tab renders cached value synchronously (zero loading flash)
    const second = render(<Probe />)
    expect(screen.getByTestId('probe-loading')).toHaveTextContent('ready')
    expect(screen.getByTestId('probe-data')).toHaveTextContent('Saldo Rp 1.000.000')

    // Background revalidation updates cleanly when resolved
    deferred.resolve?.('Saldo Rp 1.250.000')
    await waitFor(() => {
      expect(screen.getByTestId('probe-data')).toHaveTextContent('Saldo Rp 1.250.000')
    })
    second.unmount()

    // Clearing store cache wipes synchronous view cache (e.g. on logout)
    clearStoreCache()
    fetcher.mockImplementationOnce(() => new Promise<string>(() => undefined))
    const third = render(<Probe />)
    expect(screen.getByTestId('probe-loading')).toHaveTextContent('loading')
    expect(screen.getByTestId('probe-data')).toHaveTextContent('empty')
    third.unmount()
  })
})
