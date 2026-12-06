import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AppShell } from '../components/AppShell'
import { CashflowTrendChart } from '../components/Charts'
import { MonthSelectorBar } from '../components/MonthSelectorBar'
import { DompetkuProvider } from '../hooks/useDompetkuData'
import {
  formatPeriodLabel,
  getCurrentMonthPeriod,
  getPreviousMonthPeriod,
} from '../lib/formatters'
import { DashboardPage } from '../pages/DashboardPage'
import { LoginPage } from '../pages/LoginPage'
import { SettingsPage } from '../pages/SettingsPage'
import { WalletFormModal } from '../components/WalletFormModal'

const mockSignIn = vi.hoisted(() => vi.fn())
const mockSignOut = vi.hoisted(() => vi.fn())
const mockResetAllUserData = vi.hoisted(() => vi.fn())
const mockCreateWallet = vi.hoisted(() => vi.fn())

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
    signOut: mockSignOut,
    clearAuthError: vi.fn(),
  }),
}))

vi.mock('../services/analyticsService', () => ({
  fetchMonthlySummary: vi.fn().mockResolvedValue({
    period: { year: 2026, month: 12 },
    totalIncome: 6_500_000,
    totalExpense: 3_850_000,
    netCashflow: 2_650_000,
    totalWalletBalance: 14_320_000,
    categoryTotals: [],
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

vi.mock('../services/seeder', () => ({
  resetAllUserData: mockResetAllUserData,
}))

describe('MonthSelectorBar', () => {
  it('displays current month and navigates to previous month on click', () => {
    const current = getCurrentMonthPeriod()
    const prev = getPreviousMonthPeriod(current)

    render(
      <DompetkuProvider>
        <MonthSelectorBar />
      </DompetkuProvider>,
    )

    expect(screen.getByText(formatPeriodLabel(current))).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Bulan sebelumnya' }))
    expect(screen.getByText(formatPeriodLabel(prev))).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Bulan ini' })).toBeInTheDocument()
  })
})

describe('AppShell Compact Pill Dock', () => {
  it('renders grouped navigation and toggles collapse state cleanly', () => {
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

    expect(screen.getByText('Utama')).toBeInTheDocument()
    expect(screen.getByText('Sistem')).toBeInTheDocument()

    // Desktop sidebar highlights only Kategori (not Pengaturan); mobile dock highlights parent Pengaturan
    const sidebar = screen.getByRole('complementary', { name: 'Navigasi utama' })
    expect(within(sidebar).getByRole('link', { name: 'Kategori' })).toHaveClass('active')
    expect(within(sidebar).getByRole('link', { name: 'Pengaturan' })).not.toHaveClass('active')

    const mobileDock = screen.getByRole('navigation', { name: 'Navigasi bawah' })
    expect(within(mobileDock).getByRole('link', { name: 'Pengaturan' })).toHaveClass('active')
    expect(screen.queryByRole('button', { name: 'Catat transaksi' })).not.toBeInTheDocument()

    const toggleBtn = screen.getByRole('button', { name: 'Ciutkan sidebar' })
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'true')

    fireEvent.click(toggleBtn)
    const expandBtn = screen.getByRole('button', { name: 'Perluas sidebar' })
    expect(expandBtn).toHaveAttribute('aria-expanded', 'false')
  })
})

describe('LoginPage Onboarding', () => {
  afterEach(() => {
    vi.useRealTimers()
    mockSignIn.mockReset()
  })

  it('switches between the 3 onboarding steps and triggers Google sign-in', () => {
    vi.useFakeTimers()

    render(<LoginPage />)

    expect(screen.getByText('Dompet Tunai')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('tab', { name: 'Lihat langkah 2: Transfer' }))
    act(() => {
      vi.advanceTimersByTime(200)
    })

    expect(screen.getByText('Laporan Bulanan')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /Masuk dengan Google/i }))
    expect(mockSignIn).toHaveBeenCalledTimes(1)
  })
})

describe('DashboardPage Pin Layout', () => {
  it('renders balance card stack, 4 quick actions, and single compact overview card', async () => {
    render(
      <DompetkuProvider>
        <MemoryRouter>
          <DashboardPage />
        </MemoryRouter>
      </DompetkuProvider>,
    )

    await waitFor(() => {
      expect(screen.getByText('Ringkasan Pengeluaran')).toBeInTheDocument()
    })

    expect(screen.getByText('Total Saldo Semua Dompet')).toBeInTheDocument()
    expect(screen.getByText('1 Kali')).toBeInTheDocument()
    expect(screen.getByText('2 Aktif')).toBeInTheDocument()

    const quickActions = screen.getByRole('group', { name: 'Aksi cepat pencatatan' })
    expect(within(quickActions).getByRole('button', { name: 'Masuk' })).toBeInTheDocument()
    expect(within(quickActions).getByRole('button', { name: 'Keluar' })).toBeInTheDocument()
    expect(within(quickActions).getByRole('button', { name: 'Transfer' })).toBeInTheDocument()
    expect(within(quickActions).getByRole('link', { name: 'Dompet' })).toHaveAttribute(
      'href',
      '/dompet',
    )

    const eyeBtn = screen.getByRole('button', { name: 'Sembunyikan saldo' })
    expect(eyeBtn).toHaveAttribute('aria-pressed', 'false')
    fireEvent.click(eyeBtn)
    const showBtn = screen.getByRole('button', { name: 'Tampilkan saldo' })
    expect(showBtn).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getAllByText('Rp ••••••').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Masuk Rp ••••••').length).toBeGreaterThan(0)
    fireEvent.click(showBtn)
    expect(screen.getByRole('button', { name: 'Sembunyikan saldo' })).toHaveAttribute(
      'aria-pressed',
      'false',
    )

    const walletPair = screen.getByRole('group', { name: 'Ringkasan dompet utama' })
    expect(
      within(walletPair).getByRole('button', { name: /Dompet BCA Utama:/i }),
    ).toBeInTheDocument()
    expect(within(walletPair).getByRole('button', { name: /Dompet GoPay:/i })).toBeInTheDocument()

    expect(screen.getByRole('button', { name: 'Bulan sebelumnya' })).toBeInTheDocument()
    expect(screen.queryByRole('combobox', { name: 'Filter dompet' })).not.toBeInTheDocument()
  })
})

describe('CashflowTrendChart Persistent Info', () => {
  it('always displays the selected period summary without hover and switches on hover/click', () => {
    render(
      <CashflowTrendChart
        points={[
          { year: 2026, month: 11, totalIncome: 1_000_000, totalExpense: 400_000, netCashflow: 600_000 },
          { year: 2026, month: 12, totalIncome: 5_000_000, totalExpense: 1_500_000, netCashflow: 3_500_000 },
        ]}
      />,
    )

    expect(screen.getByText('Des 2026')).toBeInTheDocument()
    expect(screen.getByText('+Rp 5.000.000')).toBeInTheDocument()
    expect(screen.getByText('-Rp 1.500.000')).toBeInTheDocument()

    const novBar = screen.getByRole('button', { name: /Nov 2026/i })
    fireEvent.mouseEnter(novBar)
    expect(screen.getByText('Nov 2026')).toBeInTheDocument()
    expect(screen.getByText('+Rp 1.000.000')).toBeInTheDocument()

    fireEvent.mouseLeave(novBar)
    expect(screen.getByText('Des 2026')).toBeInTheDocument()

    fireEvent.click(novBar)
    expect(screen.getByText('Nov 2026')).toBeInTheDocument()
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

  it('opens confirmation dialog and resets all user data when confirmed', async () => {
    mockResetAllUserData.mockResolvedValueOnce(undefined)

    render(
      <DompetkuProvider>
        <MemoryRouter>
          <SettingsPage />
        </MemoryRouter>
      </DompetkuProvider>,
    )

    fireEvent.click(screen.getByRole('button', { name: /Hapus semua data/i }))
    const dialog = screen.getByRole('dialog', { name: 'Hapus Semua Data?' })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Hapus Semua Data' }))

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
