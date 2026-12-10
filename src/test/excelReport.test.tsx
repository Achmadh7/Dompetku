import { Capacitor } from '@capacitor/core'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mockSaveBase64File = vi.hoisted(() => vi.fn())
const mockOpenOrShareFile = vi.hoisted(() => vi.fn())

vi.mock('@capacitor/core', async () => {
  const actual = await vi.importActual<typeof import('@capacitor/core')>('@capacitor/core')
  return {
    ...actual,
    Capacitor: {
      ...actual.Capacitor,
      isNativePlatform: vi.fn(() => false),
    },
    registerPlugin: vi.fn((name: string) => {
      if (name === 'FileExport') {
        return {
          saveBase64File: mockSaveBase64File,
          openOrShareFile: mockOpenOrShareFile,
        }
      }
      return actual.registerPlugin(name)
    }),
  }
})

import { AppShell } from '../components/AppShell'
import { DompetkuProvider } from '../hooks/useDompetkuData'
import { ReportsPage } from '../pages/ReportsPage'
import {
  XLSX_MIME_TYPE,
  buildExcelReportSheets,
  generateExcelReportBlob,
  resolveReportRange,
  sanitizeExcelText,
  saveExcelReport,
} from '../services/excelReportService'
import type {
  BillItem,
  InstallmentItem,
  MonthlyBudgetOverview,
  SavingsGoal,
  TransactionItem,
  Wallet,
} from '../types/dompetku'

const mockFetchWallets = vi.fn()
const mockFetchTransactionsInRange = vi.fn()
const mockFetchGoals = vi.fn()
const mockFetchBudgetOverview = vi.fn()
const mockFetchBills = vi.fn()
const mockFetchInstallments = vi.fn()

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
  fetchWallets: (...args: unknown[]) => mockFetchWallets(...args),
}))

vi.mock('../services/transactionService', () => ({
  fetchTransactionsInRange: (...args: unknown[]) => mockFetchTransactionsInRange(...args),
  syncPendingOutboxTransactions: vi.fn().mockResolvedValue({ flushed: 0, remaining: 0 }),
}))

vi.mock('../services/goalService', () => ({
  fetchGoals: (...args: unknown[]) => mockFetchGoals(...args),
}))

vi.mock('../services/budgetService', () => ({
  fetchBudgetOverview: (...args: unknown[]) => mockFetchBudgetOverview(...args),
}))

vi.mock('../services/billService', () => ({
  fetchBills: (...args: unknown[]) => mockFetchBills(...args),
}))

vi.mock('../services/installmentService', () => ({
  fetchInstallments: (...args: unknown[]) => mockFetchInstallments(...args),
}))

vi.mock('../services/outboxService', () => ({
  listOutboxEntries: vi.fn().mockResolvedValue([]),
  subscribeOutbox: vi.fn().mockReturnValue(() => {}),
}))

const sampleWallets: Wallet[] = [
  {
    id: 'w1',
    userId: 'u1',
    name: 'BCA',
    type: 'bank',
    initialBalance: 5_000_000,
    currentBalance: 8_200_000,
    colorHex: '#2563eb',
    iconName: 'credit-card',
    sortOrder: 0,
    isArchived: false,
    createdAt: null,
    updatedAt: null,
  },
  {
    id: 'w2',
    userId: 'u1',
    name: 'Tunai',
    type: 'cash',
    initialBalance: 500_000,
    currentBalance: 300_000,
    colorHex: '#047857',
    iconName: 'wallet',
    sortOrder: 1,
    isArchived: false,
    createdAt: null,
    updatedAt: null,
  },
]

const sampleTransactions: TransactionItem[] = [
  {
    id: 't1',
    userId: 'u1',
    walletId: 'w1',
    destinationWalletId: null,
    categoryId: 'c-inc',
    type: 'income',
    amount: 6_000_000,
    transactionDate: new Date('2026-12-01T02:00:00Z'), // 09:00 WIB
    note: 'Gaji Desember',
    walletName: 'BCA',
    destinationWalletName: null,
    categoryName: 'Gaji',
    categoryIconName: 'briefcase',
    categoryColorHex: '#047857',
  },
  {
    id: 't2',
    userId: 'u1',
    walletId: 'w2',
    destinationWalletId: null,
    categoryId: 'c-food',
    type: 'expense',
    amount: 75_000,
    transactionDate: new Date('2026-12-02T12:30:00Z'), // 19:30 WIB
    note: '=SUM(A1:A2)',
    walletName: 'Tunai',
    destinationWalletName: null,
    categoryName: 'Makan & Minum',
    categoryIconName: 'utensils',
    categoryColorHex: '#f97316',
  },
]

const sampleGoals: SavingsGoal[] = [
  {
    id: 'g1',
    userId: 'u1',
    walletId: 'w1',
    name: 'Dana Darurat',
    targetAmount: 20_000_000,
    currentAmount: 8_000_000,
    targetDate: new Date('2027-06-01T00:00:00Z'),
    status: 'active',
    note: null,
    createdAt: null,
    updatedAt: null,
  },
]

const sampleBudget: MonthlyBudgetOverview = {
  year: 2026,
  month: 12,
  totalLimit: 2_000_000,
  totalSpent: 75_000,
  totalRemaining: 1_925_000,
  overallPercent: 3.75,
  warningCount: 0,
  exceededCount: 0,
  items: [
    {
      id: 'b1',
      categoryId: 'c-food',
      categoryName: 'Makan & Minum',
      iconName: 'utensils',
      colorHex: '#f97316',
      monthlyLimit: 2_000_000,
      alertThresholdPct: 80,
      spentAmount: 75_000,
      remainingAmount: 1_925_000,
      usagePercent: 3.75,
      status: 'safe',
    },
  ],
}

const sampleBills: BillItem[] = [
  {
    id: 'bill-1',
    userId: 'u1',
    title: 'Internet Rumah',
    amount: 350_000,
    dueDay: 20,
    walletId: 'w1',
    categoryId: 'c-util',
    nextDueDate: new Date('2026-12-20T00:00:00Z'),
    lastPaidAt: null,
    lastPaidPeriod: null,
    isActive: true,
    note: null,
    createdAt: null,
    updatedAt: null,
  },
]

const sampleInstallments: InstallmentItem[] = [
  {
    id: 'inst-1',
    userId: 'u1',
    title: 'Cicilan Laptop',
    installmentAmount: 1_000_000,
    totalTenor: 6,
    paidCount: 2,
    remainingCount: 4,
    remainingAmount: 4_000_000,
    frequency: 'monthly',
    walletId: 'w1',
    categoryId: 'c-tech',
    nextDueDate: new Date('2026-12-25T00:00:00Z'),
    status: 'active',
    note: null,
    createdAt: null,
    updatedAt: null,
  },
]

describe('excelReportService', () => {
  it('neutralizes formula injection characters without breaking normal text', () => {
    expect(sanitizeExcelText('=cmd|calc')).toBe("'=cmd|calc")
    expect(sanitizeExcelText('+123')).toBe("'+123")
    expect(sanitizeExcelText('-SUM(A1)')).toBe("'-SUM(A1)")
    expect(sanitizeExcelText('@HYPERLINK("x")')).toBe('\'@HYPERLINK("x")')
    expect(sanitizeExcelText('  =1+1')).toBe("'  =1+1")
    expect(sanitizeExcelText('Makan siang')).toBe('Makan siang')
    expect(sanitizeExcelText(null)).toBe('')
  })

  it('resolves timezone-safe date ranges in Asia/Jakarta', () => {
    // 2026-12-01 18:00 UTC is 2026-12-02 01:00 WIB.
    const now = new Date('2026-12-01T18:00:00Z')
    const thisMonth = resolveReportRange('this_month', '', '', now, 'Asia/Jakarta')
    expect(thisMonth.startDateKey).toBe('2026-12-01')
    expect(thisMonth.endDateKey).toBe('2026-12-31')
    expect(thisMonth.effectiveDays).toBe(2)

    const lastMonth = resolveReportRange('last_month', '', '', now, 'Asia/Jakarta')
    expect(lastMonth.startDateKey).toBe('2026-11-01')
    expect(lastMonth.endDateKey).toBe('2026-11-30')

    expect(() =>
      resolveReportRange('custom', '2026-12-10', '2026-12-05', now, 'Asia/Jakarta'),
    ).toThrow(/Tanggal mulai/)
  })

  it('builds 4 structured sheets with numeric amounts and formulas, or 2 sheets when extras omitted', () => {
    const full = buildExcelReportSheets({
      periodLabel: 'Bulan Ini (Desember 2026)',
      startDateKey: '2026-12-01',
      endDateKey: '2026-12-31',
      effectiveDays: 10,
      timeZone: 'Asia/Jakarta',
      walletFilterLabel: 'Semua Dompet',
      walletId: 'all',
      typeFilter: 'all',
      transactions: sampleTransactions,
      wallets: sampleWallets,
      goals: sampleGoals,
      budgetOverview: sampleBudget,
      bills: sampleBills,
      installments: sampleInstallments,
      includeWalletsAndGoals: true,
      includeBudgetsAndBills: true,
      generatedAt: new Date('2026-12-07T06:00:00Z'),
    })

    expect(full.sheets.map((s) => s.sheet)).toEqual([
      'Ringkasan',
      'Transaksi',
      'Dompet & Target',
      'Anggaran & Kewajiban',
    ])
    expect(full.stats.totalIncome).toBe(6_000_000)
    expect(full.stats.totalExpense).toBe(75_000)
    expect(full.stats.netCashflow).toBe(5_925_000)
    expect(full.stats.activeWalletBalance).toBe(8_500_000)

    const txRows = full.sheets[1].data
    const noteCell = txRows[2][7] as { value: string }
    const amountCell = txRows[2][6] as { value: number; type: unknown; format: string }
    const totalFormulaCell = txRows[3][6] as { value: string; type: string }

    expect(noteCell.value).toBe("'=SUM(A1:A2)")
    expect(amountCell.value).toBe(75_000)
    expect(amountCell.type).toBe(Number)
    expect(amountCell.format).toBe('#,##0')
    expect(totalFormulaCell.type).toBe('Formula')
    expect(totalFormulaCell.value).toBe('=SUM(G2:G3)')

    const minimal = buildExcelReportSheets({
      periodLabel: 'Desember 2026',
      startDateKey: '2026-12-01',
      endDateKey: '2026-12-31',
      effectiveDays: 10,
      timeZone: 'Asia/Jakarta',
      walletFilterLabel: 'Semua Dompet',
      walletId: 'all',
      typeFilter: 'all',
      transactions: sampleTransactions,
      wallets: sampleWallets,
      includeWalletsAndGoals: false,
      includeBudgetsAndBills: false,
    })
    expect(minimal.sheets.map((s) => s.sheet)).toEqual(['Ringkasan', 'Transaksi'])
  })

  it('generates a valid zip-compressed .xlsx blob without workers', async () => {
    const result = await generateExcelReportBlob({
      periodLabel: 'Bulan Ini',
      startDateKey: '2026-12-01',
      endDateKey: '2026-12-31',
      effectiveDays: 7,
      timeZone: 'Asia/Jakarta',
      walletFilterLabel: 'Semua Dompet',
      walletId: 'all',
      typeFilter: 'all',
      transactions: sampleTransactions,
      wallets: sampleWallets,
      goals: sampleGoals,
      budgetOverview: sampleBudget,
      bills: sampleBills,
      installments: sampleInstallments,
      includeWalletsAndGoals: true,
      includeBudgetsAndBills: true,
    })

    expect(result.fileName).toBe('Dompetku_Laporan_2026-12-01_2026-12-31.xlsx')
    expect(result.blob.type).toBe(XLSX_MIME_TYPE)
    expect(result.blob.size).toBeGreaterThan(1000)
    const headerBytes = new Uint8Array(await result.blob.slice(0, 2).arrayBuffer())
    expect(String.fromCharCode(headerBytes[0], headerBytes[1])).toBe('PK')
  })

  it('saves directly to Android device storage via native FileExport plugin on Capacitor', async () => {
    vi.mocked(Capacitor.isNativePlatform).mockReturnValueOnce(true)
    mockSaveBase64File.mockResolvedValueOnce({
      uri: 'content://media/external/downloads/42',
      fileName: 'Dompetku_Laporan_2026-12-01_2026-12-31.xlsx',
      savedPath: 'Download/Dompetku/Dompetku_Laporan_2026-12-01_2026-12-31.xlsx',
    })

    const saved = await saveExcelReport({
      periodLabel: 'Bulan Ini',
      startDateKey: '2026-12-01',
      endDateKey: '2026-12-31',
      effectiveDays: 7,
      timeZone: 'Asia/Jakarta',
      walletFilterLabel: 'Semua Dompet',
      walletId: 'all',
      typeFilter: 'all',
      transactions: sampleTransactions,
      wallets: sampleWallets,
      includeWalletsAndGoals: false,
      includeBudgetsAndBills: false,
    })

    expect(mockSaveBase64File).toHaveBeenCalledTimes(1)
    const payload = mockSaveBase64File.mock.calls[0][0] as {
      fileName: string
      mimeType: string
      base64Data: string
    }
    expect(payload.fileName).toBe('Dompetku_Laporan_2026-12-01_2026-12-31.xlsx')
    expect(payload.mimeType).toBe(XLSX_MIME_TYPE)
    expect(payload.base64Data.startsWith('UEs')).toBe(true) // ZIP PK header
    expect(saved.method).toBe('native')
    expect(saved.savedPath).toBe('Download/Dompetku/Dompetku_Laporan_2026-12-01_2026-12-31.xlsx')
    expect(saved.contentUri).toBe('content://media/external/downloads/42')
  })

  it('throws clear error instead of faking <a download> when native storage save fails', async () => {
    vi.mocked(Capacitor.isNativePlatform).mockReturnValueOnce(true)
    mockSaveBase64File.mockRejectedValueOnce(new Error('Storage penuh'))

    await expect(
      saveExcelReport({
        periodLabel: 'Bulan Ini',
        startDateKey: '2026-12-01',
        endDateKey: '2026-12-31',
        effectiveDays: 7,
        timeZone: 'Asia/Jakarta',
        walletFilterLabel: 'Semua Dompet',
        walletId: 'all',
        typeFilter: 'all',
        transactions: sampleTransactions,
        wallets: sampleWallets,
        includeWalletsAndGoals: false,
        includeBudgetsAndBills: false,
      }),
    ).rejects.toThrow(/Gagal menyimpan berkas Excel ke penyimpanan HP/i)
  })
})

describe('ReportsPage & Desktop Ekspor Excel Nav', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockFetchWallets.mockResolvedValue(sampleWallets)
    mockFetchTransactionsInRange.mockResolvedValue(sampleTransactions)
    mockFetchGoals.mockResolvedValue(sampleGoals)
    mockFetchBudgetOverview.mockResolvedValue(sampleBudget)
    mockFetchBills.mockResolvedValue(sampleBills)
    mockFetchInstallments.mockResolvedValue(sampleInstallments)
  })

  it('puts Ekspor Excel in website sidebar while keeping mobile bottom dock at 4 items', async () => {
    render(
      <DompetkuProvider>
        <MemoryRouter initialEntries={['/laporan']}>
          <Routes>
            <Route element={<AppShell />}>
              <Route path="/laporan" element={<ReportsPage />} />
            </Route>
          </Routes>
        </MemoryRouter>
      </DompetkuProvider>,
    )

    const topDock = screen.getByRole('navigation', { name: 'Navigasi utama' })
    expect(within(topDock).getAllByRole('link')).toHaveLength(6)
    const reportLink = within(topDock).getByRole('link', { name: 'Ekspor Excel' })
    expect(reportLink).toHaveAttribute('href', '/laporan')
    expect(reportLink).toHaveClass('active')

    const mobileDock = screen.getByRole('navigation', { name: 'Navigasi bawah' })
    expect(within(mobileDock).getAllByRole('link')).toHaveLength(4)
    expect(within(mobileDock).queryByRole('link', { name: 'Ekspor Excel' })).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /Menu akun/i }))
    const menu = screen.getByRole('menu', { name: /Menu akun dan pengaturan/i })
    const reportItem = within(menu).getByRole('menuitem', { name: /Ekspor Excel/i })
    expect(reportItem).toHaveAttribute('href', '/laporan')
    expect(reportItem).toHaveClass('account-menu-mobile-only')

    await waitFor(() => {
      expect(screen.getByText(/2 transaksi · 4 sheet/i)).toBeInTheDocument()
    })
  })

  it('updates sheet list, toggles custom range, and triggers Excel download', async () => {
    render(
      <DompetkuProvider>
        <MemoryRouter initialEntries={['/laporan']}>
          <Routes>
            <Route element={<AppShell />}>
              <Route path="/laporan" element={<ReportsPage />} />
            </Route>
          </Routes>
        </MemoryRouter>
      </DompetkuProvider>,
    )

    await waitFor(() => {
      expect(screen.getByText(/2 transaksi · 4 sheet/i)).toBeInTheDocument()
    })

    const budgetCheckbox = screen.getByLabelText(/Sertakan sheet Anggaran, Tagihan & Cicilan/i)
    fireEvent.click(budgetCheckbox)
    expect(screen.getByText(/2 transaksi · 3 sheet/i)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Kustom' }))
    expect(screen.getByLabelText('Dari Tanggal')).toBeInTheDocument()
    expect(screen.getByLabelText('Sampai Tanggal')).toBeInTheDocument()

    const downloadBtn = screen.getByRole('button', { name: /Unduh Excel \(\.xlsx\)/i })
    await waitFor(() => {
      expect(downloadBtn).not.toBeDisabled()
    })

    const downloadSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    if (!URL.createObjectURL) {
      Object.defineProperty(URL, 'createObjectURL', { value: vi.fn(() => 'blob:mock'), writable: true })
    }
    if (!URL.revokeObjectURL) {
      Object.defineProperty(URL, 'revokeObjectURL', { value: vi.fn(), writable: true })
    }

    fireEvent.click(downloadBtn)

    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent(/Berhasil membuat Dompetku_Laporan_/i)
    })
    downloadSpy.mockRestore()
  })
})
