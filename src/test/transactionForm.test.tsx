import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { TransactionFormModal } from '../components/TransactionFormModal'
import { DompetkuProvider, useDompetku } from '../hooks/useDompetkuData'

const mockCreateTransaction = vi.fn()
const mockFetchBudgetOverview = vi.fn()

vi.mock('../services/walletService', () => ({
  fetchWallets: vi.fn().mockResolvedValue([
    {
      id: 'w1',
      userId: 'u1',
      name: 'Tunai',
      type: 'cash',
      initialBalance: 0,
      currentBalance: 500_000,
      colorHex: '#0F766E',
      iconName: 'payments',
      sortOrder: 1,
      isArchived: false,
      createdAt: null,
      updatedAt: null,
    },
    {
      id: 'w2',
      userId: 'u1',
      name: 'BCA',
      type: 'bank',
      initialBalance: 0,
      currentBalance: 1_000_000,
      colorHex: '#0284C7',
      iconName: 'account_balance',
      sortOrder: 2,
      isArchived: false,
      createdAt: null,
      updatedAt: null,
    },
  ]),
}))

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
      name: 'Gaji',
      type: 'income',
      iconName: 'work',
      colorHex: '#059669',
      sortOrder: 1,
      isDefault: true,
      isArchived: false,
    },
  ]),
}))

vi.mock('../services/transactionService', () => ({
  createTransaction: (...args: unknown[]) => mockCreateTransaction(...args),
  updateTransaction: vi.fn(),
  deleteTransaction: vi.fn(),
  fetchMonthlyTransactions: vi.fn().mockResolvedValue([]),
}))

vi.mock('../services/budgetService', async () => {
  const actual = await vi.importActual<typeof import('../services/budgetService')>(
    '../services/budgetService',
  )
  return {
    ...actual,
    fetchBudgetOverview: (...args: unknown[]) => mockFetchBudgetOverview(...args),
  }
})

function ModalHarness() {
  const { openCreateTransaction } = useDompetku()
  return (
    <>
      <button type="button" onClick={() => openCreateTransaction('expense')}>
        Buka Form Pengeluaran
      </button>
      <button type="button" onClick={() => openCreateTransaction('income')}>
        Buka Form Pemasukan
      </button>
      <TransactionFormModal />
    </>
  )
}

describe('TransactionFormModal', () => {
  beforeEach(() => {
    mockCreateTransaction.mockReset()
    mockCreateTransaction.mockResolvedValue({ id: 'tx-new' })
    mockFetchBudgetOverview.mockReset()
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
    Object.defineProperty(navigator, 'onLine', { value: true, configurable: true })
  })

  it('validates nominal > 0, formats Rupiah input, and submits expense transaction', async () => {
    render(
      <DompetkuProvider>
        <ModalHarness />
      </DompetkuProvider>,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Buka Form Pengeluaran' }))
    await waitFor(() => {
      expect(screen.getByRole('option', { name: 'Makan & Minum' })).toBeInTheDocument()
    })

    expect(screen.getByRole('heading', { name: 'Catat Pengeluaran' })).toBeInTheDocument()
    expect(screen.queryByRole('group', { name: 'Jenis transaksi' })).not.toBeInTheDocument()

    // Empty amount triggers validation message
    fireEvent.click(screen.getByRole('button', { name: 'Simpan Pengeluaran' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Nominal harus lebih besar dari Rp 0.')

    const amountInput = screen.getByLabelText('Nominal pengeluaran (Rp)')
    expect(amountInput).not.toHaveAttribute('placeholder')
    fireEvent.change(amountInput, { target: { value: '75000' } })
    expect(amountInput).toHaveValue('75.000')

    fireEvent.click(screen.getByRole('button', { name: 'Simpan Pengeluaran' }))

    await waitFor(() => {
      expect(mockCreateTransaction).toHaveBeenCalledWith(
        expect.objectContaining({
          walletId: 'w1',
          destinationWalletId: null,
          categoryId: 'c1',
          type: 'expense',
          amount: 75000,
        }),
      )
    })
  })

  it('opens dedicated Pemasukan form without type switcher and submits income transaction', async () => {
    render(
      <DompetkuProvider>
        <ModalHarness />
      </DompetkuProvider>,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Buka Form Pemasukan' }))
    await waitFor(() => {
      expect(screen.getByRole('option', { name: 'Gaji' })).toBeInTheDocument()
    })

    expect(screen.getByRole('heading', { name: 'Catat Pemasukan' })).toBeInTheDocument()
    expect(screen.queryByRole('group', { name: 'Jenis transaksi' })).not.toBeInTheDocument()
    expect(screen.queryByRole('option', { name: 'Makan & Minum' })).not.toBeInTheDocument()

    const amountInput = screen.getByLabelText('Nominal pemasukan (Rp)')
    expect(amountInput).not.toHaveAttribute('placeholder')
    fireEvent.change(amountInput, { target: { value: '250000' } })
    fireEvent.click(screen.getByRole('button', { name: 'Simpan Pemasukan' }))

    await waitFor(() => {
      expect(mockCreateTransaction).toHaveBeenCalledWith(
        expect.objectContaining({
          walletId: 'w1',
          destinationWalletId: null,
          categoryId: 'c2',
          type: 'income',
          amount: 250000,
        }),
      )
    })
  })

  it('displays non-blocking budget warning when expense crosses category limit', async () => {
    mockFetchBudgetOverview.mockResolvedValue({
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
        <ModalHarness />
      </DompetkuProvider>,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Buka Form Pengeluaran' }))
    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent(/Mendekati batas anggaran Makan & Minum/i)
    })

    fireEvent.change(screen.getByLabelText('Nominal pengeluaran (Rp)'), {
      target: { value: '200000' },
    })

    expect(screen.getByRole('status')).toHaveTextContent(/akan mencapai 105%/i)
  })

  it('omits quick amount chips and applies quick note presets', async () => {
    render(
      <DompetkuProvider>
        <ModalHarness />
      </DompetkuProvider>,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Buka Form Pengeluaran' }))
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Kopi' })).toBeInTheDocument()
    })

    expect(screen.queryByRole('group', { name: 'Pilih cepat nominal' })).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Kopi' }))
    expect(screen.getByPlaceholderText('Contoh: Makan siang kantor')).toHaveValue('Kopi')
  })
})
