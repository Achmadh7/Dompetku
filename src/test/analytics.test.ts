import { describe, expect, it } from 'vitest'
import {
  computeCashflowTrend,
  computeCategoryBreakdown,
  computeExpenseCategoryComparison,
  computeMonthlySummary,
} from '../services/analyticsService'
import type { Category, TransactionItem, Wallet } from '../types/dompetku'

const wallets: Wallet[] = [
  {
    id: 'w1',
    userId: 'u1',
    name: 'Tunai',
    type: 'cash',
    initialBalance: 100_000,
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
    name: 'Arsip',
    type: 'bank',
    initialBalance: 0,
    currentBalance: 9_000_000,
    colorHex: '#0284C7',
    iconName: 'account_balance',
    sortOrder: 2,
    isArchived: true,
    createdAt: null,
    updatedAt: null,
  },
]

const categories: Category[] = [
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
]

const transactions: TransactionItem[] = [
  {
    id: 't1',
    userId: 'u1',
    walletId: 'w1',
    destinationWalletId: null,
    categoryId: null,
    type: 'income',
    amount: 5_000_000,
    transactionDate: new Date(2026, 11, 2, 9, 0),
    note: 'Gaji',
    walletName: 'Tunai',
    destinationWalletName: null,
    categoryName: 'Gaji',
    categoryIconName: 'work',
    categoryColorHex: '#059669',
  },
  {
    id: 't2',
    userId: 'u1',
    walletId: 'w1',
    destinationWalletId: null,
    categoryId: 'c1',
    type: 'expense',
    amount: 300_000,
    transactionDate: new Date(2026, 11, 3, 12, 0),
    note: 'Makan',
    walletName: 'Tunai',
    destinationWalletName: null,
    categoryName: 'Makan & Minum',
    categoryIconName: 'restaurant',
    categoryColorHex: '#EA580C',
  },
  {
    id: 't3',
    userId: 'u1',
    walletId: 'w1',
    destinationWalletId: null,
    categoryId: 'c2',
    type: 'expense',
    amount: 100_000,
    transactionDate: new Date(2026, 11, 4, 8, 0),
    note: 'Bensin',
    walletName: 'Tunai',
    destinationWalletName: null,
    categoryName: 'Transportasi',
    categoryIconName: 'directions_car',
    categoryColorHex: '#0284C7',
  },
  // Internal transfer must NOT affect income/expense totals
  {
    id: 't4',
    userId: 'u1',
    walletId: 'w1',
    destinationWalletId: 'w2',
    categoryId: null,
    type: 'transfer',
    amount: 1_000_000,
    transactionDate: new Date(2026, 11, 4, 15, 0),
    note: 'Pindah dana',
    walletName: 'Tunai',
    destinationWalletName: 'Arsip',
    categoryName: null,
    categoryIconName: null,
    categoryColorHex: null,
  },
  // Previous month expense for MoM comparison
  {
    id: 't5',
    userId: 'u1',
    walletId: 'w1',
    destinationWalletId: null,
    categoryId: 'c1',
    type: 'expense',
    amount: 500_000,
    transactionDate: new Date(2026, 10, 15, 12, 0),
    note: 'Bulan lalu',
    walletName: 'Tunai',
    destinationWalletName: null,
    categoryName: 'Makan & Minum',
    categoryIconName: 'restaurant',
    categoryColorHex: '#EA580C',
  },
]

describe('Analytics Aggregations', () => {
  it('excludes transfers from income/expense and excludes archived wallets from active balance', () => {
    const summary = computeMonthlySummary({
      period: { year: 2026, month: 12 },
      wallets,
      transactions,
    })

    expect(summary.totalIncome).toBe(5_000_000)
    expect(summary.totalExpense).toBe(400_000)
    expect(summary.netCashflow).toBe(4_600_000)
    expect(summary.totalWalletBalance).toBe(500_000)
    expect(summary.expenseChangePercent).toBeCloseTo(-20)
    expect(summary.incomeChangePercent).toBeNull()
  })

  it('computes 6-month cashflow trend ordered oldest to newest', () => {
    const trend = computeCashflowTrend({
      endPeriod: { year: 2026, month: 12 },
      transactions,
      months: 6,
    })

    expect(trend).toHaveLength(6)
    expect(trend[0]).toMatchObject({ year: 2026, month: 7 })
    expect(trend[4]).toMatchObject({ year: 2026, month: 11, totalExpense: 500_000 })
    expect(trend[5]).toMatchObject({
      year: 2026,
      month: 12,
      totalIncome: 5_000_000,
      totalExpense: 400_000,
    })
  })

  it('computes category breakdown sorted by amount descending', () => {
    const breakdown = computeCategoryBreakdown({
      period: { year: 2026, month: 12 },
      type: 'expense',
      categories,
      transactions,
    })

    expect(breakdown).toHaveLength(2)
    expect(breakdown[0].categoryName).toBe('Makan & Minum')
    expect(breakdown[0].percentage).toBeCloseTo(75)
    expect(breakdown[1].categoryName).toBe('Transportasi')
    expect(breakdown[1].percentage).toBeCloseTo(25)
  })

  it('compares expense categories against previous month with delta amount and percent', () => {
    const cmp = computeExpenseCategoryComparison({
      period: { year: 2026, month: 12 },
      categories,
      transactions,
    })

    expect(cmp.currentTotal).toBe(400_000)
    expect(cmp.previousTotal).toBe(500_000)
    expect(cmp.deltaAmount).toBe(-100_000)
    expect(cmp.deltaPercent).toBeCloseTo(-20)
    expect(cmp.items).toHaveLength(2)

    expect(cmp.items[0]).toMatchObject({
      categoryId: 'c1',
      currentAmount: 300_000,
      previousAmount: 500_000,
      deltaAmount: -200_000,
      currentCount: 1,
    })
    expect(cmp.items[0].deltaPercent).toBeCloseTo(-40)

    expect(cmp.items[1]).toMatchObject({
      categoryId: 'c2',
      currentAmount: 100_000,
      previousAmount: 0,
      deltaAmount: 100_000,
      deltaPercent: null,
      currentCount: 1,
    })
  })

  it('supports aggregate previousCategoryTotals fast path including categories spent only last month', () => {
    const cmp = computeExpenseCategoryComparison({
      period: { year: 2026, month: 12 },
      categories,
      transactions: transactions.filter((t) => t.id === 't2'),
      previousCategoryTotals: { c1: 200_000, c2: 450_000 },
    })

    expect(cmp.currentTotal).toBe(300_000)
    expect(cmp.previousTotal).toBe(650_000)
    expect(cmp.items[0]).toMatchObject({
      categoryId: 'c2',
      currentAmount: 0,
      previousAmount: 450_000,
      deltaAmount: -450_000,
      currentCount: 0,
    })
    expect(cmp.items[1]).toMatchObject({
      categoryId: 'c1',
      currentAmount: 300_000,
      previousAmount: 200_000,
      deltaAmount: 100_000,
    })
    expect(cmp.items[1].deltaPercent).toBeCloseTo(50)
  })
})
