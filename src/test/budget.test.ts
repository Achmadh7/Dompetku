import { describe, expect, it } from 'vitest'
import { computeBudgetOverview, getBudgetHealthStatus } from '../services/budgetService'
import type { BudgetRule, Category, TransactionItem } from '../types/dompetku'

const SAMPLE_CATEGORIES: Category[] = [
  {
    id: 'c-food',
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
    id: 'c-transport',
    userId: 'u1',
    name: 'Transportasi',
    type: 'expense',
    iconName: 'directions_car',
    colorHex: '#0284C7',
    sortOrder: 2,
    isDefault: true,
    isArchived: false,
  },
  {
    id: 'c-bill',
    userId: 'u1',
    name: 'Tagihan',
    type: 'expense',
    iconName: 'receipt_long',
    colorHex: '#7C3AED',
    sortOrder: 3,
    isDefault: true,
    isArchived: false,
  },
]

const SAMPLE_BUDGETS: BudgetRule[] = [
  {
    id: 'c-food',
    userId: 'u1',
    categoryId: 'c-food',
    monthlyLimit: 1_000_000,
    alertThresholdPct: 80,
    createdAt: null,
    updatedAt: null,
  },
  {
    id: 'c-transport',
    userId: 'u1',
    categoryId: 'c-transport',
    monthlyLimit: 500_000,
    alertThresholdPct: 80,
    createdAt: null,
    updatedAt: null,
  },
  {
    id: 'c-bill',
    userId: 'u1',
    categoryId: 'c-bill',
    monthlyLimit: 800_000,
    alertThresholdPct: 80,
    createdAt: null,
    updatedAt: null,
  },
]

const SAMPLE_TX: Pick<TransactionItem, 'type' | 'amount' | 'categoryId' | 'transactionDate'>[] = [
  {
    type: 'expense',
    amount: 850_000,
    categoryId: 'c-food',
    transactionDate: new Date(2026, 11, 4),
  },
  {
    type: 'expense',
    amount: 600_000,
    categoryId: 'c-transport',
    transactionDate: new Date(2026, 11, 12),
  },
  {
    type: 'expense',
    amount: 300_000,
    categoryId: 'c-bill',
    transactionDate: new Date(2026, 11, 15),
  },
  // Previous month must not leak into December budget calculations (clean monthly reset)
  {
    type: 'expense',
    amount: 999_000,
    categoryId: 'c-bill',
    transactionDate: new Date(2026, 10, 20),
  },
  // Income must not be counted against expense budgets
  {
    type: 'income',
    amount: 5_000_000,
    categoryId: 'c-bill',
    transactionDate: new Date(2026, 11, 2),
  },
]

describe('budgetService calculations', () => {
  it('computes safe, warning, and exceeded statuses strictly within the selected month', () => {
    const overview = computeBudgetOverview({
      period: { year: 2026, month: 12 },
      budgets: SAMPLE_BUDGETS,
      categories: SAMPLE_CATEGORIES,
      transactions: SAMPLE_TX,
    })

    expect(overview.totalLimit).toBe(2_300_000)
    expect(overview.totalSpent).toBe(1_750_000)
    expect(overview.totalRemaining).toBe(550_000)
    expect(overview.warningCount).toBe(1)
    expect(overview.exceededCount).toBe(1)

    // Sorted highest usagePercent first
    expect(overview.items[0].categoryId).toBe('c-transport')
    expect(overview.items[0].status).toBe('exceeded')
    expect(overview.items[0].remainingAmount).toBe(-100_000)

    expect(overview.items[1].categoryId).toBe('c-food')
    expect(overview.items[1].status).toBe('warning')
    expect(overview.items[1].usagePercent).toBeCloseTo(85, 1)

    expect(overview.items[2].categoryId).toBe('c-bill')
    expect(overview.items[2].status).toBe('safe')
    expect(overview.items[2].spentAmount).toBe(300_000)
  })

  it('evaluates threshold boundaries consistently', () => {
    expect(getBudgetHealthStatus(799_999, 1_000_000, 80)).toBe('safe')
    expect(getBudgetHealthStatus(800_000, 1_000_000, 80)).toBe('warning')
    expect(getBudgetHealthStatus(1_000_000, 1_000_000, 80)).toBe('exceeded')
  })
})
