import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { formatShortDueDate } from '../components/DayCalendarPicker'
import { DompetkuProvider } from '../hooks/useDompetkuData'
import { getCurrentMonthPeriod } from '../lib/formatters'
import { DashboardPage } from '../pages/DashboardPage'
import { SettingsPage } from '../pages/SettingsPage'
import { WalletsPage } from '../pages/WalletsPage'

const mockFetchWallets = vi.hoisted(() => vi.fn())
const mockFetchCategories = vi.hoisted(() => vi.fn())
const mockFetchBills = vi.hoisted(() => vi.fn())
const mockCreateBill = vi.hoisted(() => vi.fn())
const mockUpdateBill = vi.hoisted(() => vi.fn())
const mockPayBill = vi.hoisted(() => vi.fn())
const mockDeleteBill = vi.hoisted(() => vi.fn())
const mockFetchInstallments = vi.hoisted(() => vi.fn())
const mockCreateInstallment = vi.hoisted(() => vi.fn())
const mockPayInstallment = vi.hoisted(() => vi.fn())
const mockDeleteInstallment = vi.hoisted(() => vi.fn())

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
  fetchWallets: mockFetchWallets,
  setWalletArchived: vi.fn(),
}))

vi.mock('../services/categoryService', () => ({
  fetchCategories: mockFetchCategories,
}))

vi.mock('../services/billService', () => ({
  fetchBills: mockFetchBills,
  createBill: mockCreateBill,
  updateBill: mockUpdateBill,
  payBill: mockPayBill,
  deleteBill: mockDeleteBill,
}))

vi.mock('../services/installmentService', () => ({
  fetchInstallments: mockFetchInstallments,
  createInstallment: mockCreateInstallment,
  payInstallment: mockPayInstallment,
  deleteInstallment: mockDeleteInstallment,
}))

vi.mock('../services/analyticsService', () => ({
  fetchMonthlySummary: vi.fn().mockResolvedValue({
    period: { year: 2026, month: 12 },
    totalIncome: 5_000_000,
    totalExpense: 1_200_000,
    netCashflow: 3_800_000,
    totalWalletBalance: 5_000_000,
    categoryTotals: [],
  }),
  fetchCashflowTrend: vi.fn().mockResolvedValue([]),
}))

vi.mock('../services/transactionService', () => ({
  fetchMonthlyTransactions: vi.fn().mockResolvedValue([]),
  syncPendingOutboxTransactions: vi.fn().mockResolvedValue(0),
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

describe('Monthly Bills UI & Reminder Settings', () => {
  beforeEach(() => {
    localStorage.clear()
    mockFetchWallets.mockReset().mockResolvedValue([
      {
        id: 'w1',
        userId: 'u1',
        name: 'BCA',
        type: 'bank',
        initialBalance: 5_000_000,
        currentBalance: 5_000_000,
        colorHex: '#0F766E',
        iconName: 'account_balance',
        sortOrder: 0,
        isArchived: false,
        createdAt: null,
        updatedAt: null,
      },
    ])
    mockFetchCategories.mockReset().mockResolvedValue([
      {
        id: 'c1',
        userId: 'u1',
        name: 'Tagihan & Utilitas',
        type: 'expense',
        iconName: 'receipt_long',
        colorHex: '#B91C1C',
        sortOrder: 1,
        isDefault: true,
        isArchived: false,
      },
    ])
    mockFetchBills.mockReset().mockResolvedValue([])
    mockCreateBill.mockReset()
    mockUpdateBill.mockReset()
    mockPayBill.mockReset()
    mockDeleteBill.mockReset()
    mockFetchInstallments.mockReset().mockResolvedValue([])
    mockCreateInstallment.mockReset()
    mockPayInstallment.mockReset()
    mockDeleteInstallment.mockReset()
    Object.defineProperty(navigator, 'onLine', { value: true, configurable: true })
  })

  it('switches to Tagihan tab inside WalletsPage and creates a monthly bill', async () => {
    mockCreateBill.mockResolvedValueOnce({
      id: 'b-new',
      userId: 'u1',
      title: 'Listrik PLN',
      amount: 350_000,
      dueDay: 20,
      walletId: 'w1',
      categoryId: 'c1',
      nextDueDate: new Date('2026-12-20T09:00:00'),
      lastPaidAt: null,
      lastPaidPeriod: null,
      isActive: true,
      note: null,
      createdAt: null,
      updatedAt: null,
    })

    render(
      <DompetkuProvider>
        <MemoryRouter initialEntries={['/dompet?tab=tagihan']}>
          <WalletsPage />
        </MemoryRouter>
      </DompetkuProvider>,
    )

    await waitFor(() => {
      expect(screen.getByText('Belum ada tagihan bulanan tercatat')).toBeInTheDocument()
    })

    expect(screen.getByRole('tab', { name: 'Tagihan' })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'Cicilan' })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Tambah Tagihan' }))
    fireEvent.change(screen.getByLabelText('Nama tagihan'), {
      target: { value: 'Listrik PLN' },
    })
    fireEvent.change(screen.getByLabelText('Nominal tagihan (Rp)'), {
      target: { value: '350000' },
    })
    fireEvent.change(screen.getByLabelText('Dibayar setiap tanggal'), {
      target: { value: '20/12/26' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Simpan Tagihan' }))

    await waitFor(() => {
      expect(mockCreateBill).toHaveBeenCalledWith(
        expect.objectContaining({
          title: 'Listrik PLN',
          amount: 350_000,
          dueDay: 20,
          walletId: 'w1',
          categoryId: 'c1',
          paidThisMonth: false,
          isActive: true,
        }),
      )
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })
  })

  it('opens calendar picker on Dibayar setiap tanggal, closes only popover on Escape, and picks a date', async () => {
    render(
      <DompetkuProvider>
        <MemoryRouter initialEntries={['/dompet?tab=tagihan']}>
          <WalletsPage />
        </MemoryRouter>
      </DompetkuProvider>,
    )

    await waitFor(() => {
      expect(screen.getByText('Belum ada tagihan bulanan tercatat')).toBeInTheDocument()
    })

    fireEvent.click(screen.getByRole('button', { name: 'Tambah Tagihan' }))
    const dueDayInput = screen.getByLabelText('Dibayar setiap tanggal')
    fireEvent.click(dueDayInput)

    expect(
      screen.getByRole('dialog', { name: 'Pilih tanggal tagihan bulanan' }),
    ).toBeInTheDocument()

    // Escape should close the calendar popover while keeping the Tambah Tagihan modal open.
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(
      screen.queryByRole('dialog', { name: 'Pilih tanggal tagihan bulanan' }),
    ).not.toBeInTheDocument()
    expect(screen.getByRole('dialog', { name: 'Tambah Tagihan' })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Buka kalender tanggal' }))
    fireEvent.click(screen.getByRole('button', { name: /^Tanggal 25 / }))

    expect(dueDayInput).toHaveValue(formatShortDueDate(25, getCurrentMonthPeriod()))
    expect(
      screen.queryByRole('dialog', { name: 'Pilih tanggal tagihan bulanan' }),
    ).not.toBeInTheDocument()
  })

  it('records payment date when paying a monthly bill', async () => {
    const existingBill = {
      id: 'b1',
      userId: 'u1',
      title: 'WiFi IndiHome',
      amount: 385_000,
      dueDay: 15,
      walletId: 'w1',
      categoryId: 'c1',
      nextDueDate: new Date('2026-12-15T09:00:00'),
      lastPaidAt: null,
      lastPaidPeriod: null,
      isActive: true,
      note: null,
      createdAt: null,
      updatedAt: null,
    }
    mockFetchBills.mockResolvedValue([existingBill])
    mockPayBill.mockResolvedValueOnce({
      ...existingBill,
      lastPaidAt: new Date('2026-12-07T12:00:00'),
      lastPaidPeriod: '2026-12',
      nextDueDate: new Date('2027-01-15T09:00:00'),
    })

    render(
      <DompetkuProvider>
        <MemoryRouter initialEntries={['/dompet?tab=tagihan']}>
          <WalletsPage />
        </MemoryRouter>
      </DompetkuProvider>,
    )

    await waitFor(() => {
      expect(screen.getByText('WiFi IndiHome')).toBeInTheDocument()
    })

    fireEvent.click(screen.getByRole('button', { name: 'Bayar' }))
    fireEvent.change(screen.getByLabelText('Dibayar pada tanggal'), {
      target: { value: '2026-12-07' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Konfirmasi Bayar' }))

    await waitFor(() => {
      expect(mockPayBill).toHaveBeenCalledWith(
        expect.objectContaining({
          billId: 'b1',
          amount: 385_000,
          walletId: 'w1',
          categoryId: 'c1',
          date: expect.any(Date),
        }),
      )
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })
  })

  it('switches from Tagihan to separate Cicilan tab and creates an installment', async () => {
    mockCreateInstallment.mockResolvedValueOnce({
      id: 'i-new',
      userId: 'u1',
      title: 'Cicilan Laptop',
      installmentAmount: 900_000,
      totalTenor: 6,
      paidCount: 0,
      remainingCount: 6,
      remainingAmount: 5_400_000,
      frequency: 'monthly',
      walletId: 'w1',
      categoryId: 'c1',
      nextDueDate: new Date('2026-12-20T12:00:00'),
      status: 'active',
      note: null,
      createdAt: null,
      updatedAt: null,
    })

    render(
      <DompetkuProvider>
        <MemoryRouter initialEntries={['/dompet?tab=tagihan']}>
          <WalletsPage />
        </MemoryRouter>
      </DompetkuProvider>,
    )

    fireEvent.click(screen.getByRole('tab', { name: 'Cicilan' }))
    await waitFor(() => {
      expect(screen.getByText('Belum ada cicilan tercatat')).toBeInTheDocument()
    })

    fireEvent.click(screen.getByRole('button', { name: 'Tambah Cicilan' }))
    fireEvent.change(screen.getByLabelText('Nama cicilan'), {
      target: { value: 'Cicilan Laptop' },
    })
    fireEvent.change(screen.getByLabelText('Nominal per cicilan'), {
      target: { value: '900000' },
    })
    fireEvent.change(screen.getByLabelText('Total tenor (kali)'), {
      target: { value: '6' },
    })
    fireEvent.change(screen.getByLabelText('Sudah terbayar sebelumnya'), {
      target: { value: '1' },
    })
    expect(screen.getByText('Total nilai cicilan (6x)')).toBeInTheDocument()
    expect(screen.getByText('Rp 5.400.000')).toBeInTheDocument()
    expect(screen.getByText('Sudah dibayar (1x)')).toBeInTheDocument()
    expect(screen.getByText('Rp 900.000')).toBeInTheDocument()
    expect(screen.getByText('Sisa kewajiban (5x)')).toBeInTheDocument()
    expect(screen.getByText('Rp 4.500.000')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Sudah terbayar sebelumnya'), {
      target: { value: '0' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Simpan Cicilan' }))

    await waitFor(() => {
      expect(mockCreateInstallment).toHaveBeenCalledWith(
        expect.objectContaining({
          title: 'Cicilan Laptop',
          installmentAmount: 900_000,
          totalTenor: 6,
          walletId: 'w1',
          categoryId: 'c1',
        }),
      )
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })
  })

  it('saves reminder preferences inline from SettingsPage notification tab', async () => {
    render(
      <DompetkuProvider>
        <MemoryRouter>
          <SettingsPage />
        </MemoryRouter>
      </DompetkuProvider>,
    )

    fireEvent.click(screen.getByRole('tab', { name: /Pengingat & Notifikasi/i }))
    expect(screen.getByText('Pengingat Jatuh Tempo & Notifikasi')).toBeInTheDocument()
    expect(screen.queryByText(/H-1/i)).not.toBeInTheDocument()

    const dailySwitch = screen.getByRole('switch', { name: /Pengingat catat transaksi harian/i })
    fireEvent.click(dailySwitch)
    fireEvent.change(screen.getByLabelText('Jam pengingat harian'), { target: { value: '21' } })

    await waitFor(() => {
      expect(localStorage.getItem('dompetku.reminders.v1')).toContain('"dailyCheckinEnabled":true')
      expect(localStorage.getItem('dompetku.reminders.v1')).toContain('"dailyHour":21')
    })
  })

  it('renders Tagihan & Jatuh Tempo card on DashboardPage and records quick payment', async () => {
    const dueBill = {
      id: 'b-dash-1',
      userId: 'u1',
      title: 'Air PDAM',
      amount: 185_000,
      dueDay: 8,
      walletId: 'w1',
      categoryId: 'c1',
      nextDueDate: new Date('2026-12-08T09:00:00'),
      lastPaidAt: null,
      lastPaidPeriod: null,
      isActive: true,
      note: null,
      createdAt: null,
      updatedAt: null,
    }
    mockFetchBills.mockResolvedValue([dueBill])
    mockPayBill.mockResolvedValueOnce({
      ...dueBill,
      lastPaidAt: new Date('2026-12-07T12:00:00'),
      lastPaidPeriod: '2026-12',
      nextDueDate: new Date('2027-01-08T09:00:00'),
    })

    render(
      <DompetkuProvider>
        <MemoryRouter>
          <DashboardPage />
        </MemoryRouter>
      </DompetkuProvider>,
    )

    await waitFor(() => {
      expect(screen.getByText('Air PDAM')).toBeInTheDocument()
    })

    fireEvent.click(screen.getByRole('button', { name: 'Bayar' }))
    expect(screen.getByRole('dialog', { name: 'Bayar Air PDAM' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Konfirmasi Bayar' }))

    await waitFor(() => {
      expect(mockPayBill).toHaveBeenCalledWith(
        expect.objectContaining({
          billId: 'b-dash-1',
          amount: 185_000,
          walletId: 'w1',
          categoryId: 'c1',
        }),
      )
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })
  })

  it('displays detailed nominal breakdown in Cicilan summary and installment card', async () => {
    mockFetchInstallments.mockResolvedValue([
      {
        id: 'inst-1',
        userId: 'u1',
        title: 'Cicilan Motor',
        installmentAmount: 1_250_000,
        totalTenor: 12,
        paidCount: 4,
        remainingCount: 8,
        remainingAmount: 10_000_000,
        frequency: 'monthly',
        walletId: 'w1',
        categoryId: 'c1',
        nextDueDate: new Date('2026-12-20T12:00:00'),
        status: 'active',
        note: null,
        createdAt: null,
        updatedAt: null,
      },
    ])

    render(
      <DompetkuProvider>
        <MemoryRouter initialEntries={['/dompet?tab=cicilan']}>
          <WalletsPage />
        </MemoryRouter>
      </DompetkuProvider>,
    )

    await waitFor(() => {
      expect(screen.getByText('Cicilan Motor')).toBeInTheDocument()
    })

    expect(screen.getByText('Total Nilai Tenor')).toBeInTheDocument()
    expect(screen.getByText('Sudah Terbayar (33%)')).toBeInTheDocument()
    expect(screen.getByText('Angsuran per Siklus')).toBeInTheDocument()
    expect(screen.getByText('Total nilai (12x)')).toBeInTheDocument()
    expect(screen.getByText('Sudah dibayar (4x)')).toBeInTheDocument()
    expect(screen.getByText('Sisa kewajiban (8x)')).toBeInTheDocument()
    expect(screen.getAllByText('Rp 15.000.000').length).toBeGreaterThanOrEqual(1)
    expect(screen.getAllByText('Rp 5.000.000').length).toBeGreaterThanOrEqual(1)
    expect(screen.getAllByText('Rp 10.000.000').length).toBeGreaterThanOrEqual(1)
  })
})
