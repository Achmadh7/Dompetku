import { describe, expect, it } from 'vitest'
import { parseBankNotificationText } from '../lib/mutationParser'
import { computeBudgetOverview } from '../services/budgetService'
import { suggestCategoryForNote } from '../services/categoryRuleService'
import { computeNetWorthMetrics, deriveDebtStatus } from '../services/debtService'
import { computeGoalProgress } from '../services/goalService'
import { computeUpcomingReminders } from '../services/reminderService'
import type { BudgetRule, Category, DebtItem, RecurringRule, Wallet } from '../types/dompetku'

const CATEGORIES: Category[] = [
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
    id: 'c-bill',
    userId: 'u1',
    name: 'Tagihan & Utilitas',
    type: 'expense',
    iconName: 'receipt_long',
    colorHex: '#7C3AED',
    sortOrder: 2,
    isDefault: true,
    isArchived: false,
  },
  {
    id: 'c-unbudgeted',
    userId: 'u1',
    name: 'Hiburan',
    type: 'expense',
    iconName: 'movie',
    colorHex: '#D97706',
    sortOrder: 3,
    isDefault: true,
    isArchived: false,
  },
  {
    id: 'c-salary',
    userId: 'u1',
    name: 'Gaji',
    type: 'income',
    iconName: 'work',
    colorHex: '#059669',
    sortOrder: 1,
    isDefault: true,
    isArchived: false,
  },
]

describe('Phase 3 Per-Month Budgets, Rollover, Burn-Rate & Unbudgeted Spend', () => {
  it('prioritizes month override without altering past month, computes rollover, daily safe-to-spend, burn rate, and unbudgeted spend', () => {
    const budgets: BudgetRule[] = [
      {
        id: 'default_c-food',
        userId: 'u1',
        categoryId: 'c-food',
        periodKey: null,
        monthlyLimit: 1_000_000,
        alertThresholdPct: 80,
        rolloverEnabled: true,
        createdAt: null,
        updatedAt: null,
      },
      {
        id: '2026-12_c-food',
        userId: 'u1',
        categoryId: 'c-food',
        periodKey: '2026-12',
        monthlyLimit: 1_500_000,
        alertThresholdPct: 80,
        rolloverEnabled: true,
        createdAt: null,
        updatedAt: null,
      },
    ]

    const prevTx = [
      {
        type: 'expense' as const,
        amount: 700_000,
        categoryId: 'c-food',
        transactionDate: new Date('2026-11-15T10:00:00.000Z'),
      },
    ]
    const decTx = [
      {
        type: 'expense' as const,
        amount: 600_000,
        categoryId: 'c-food',
        transactionDate: new Date('2026-12-10T10:00:00.000Z'),
      },
      {
        type: 'expense' as const,
        amount: 250_000,
        categoryId: 'c-unbudgeted',
        transactionDate: new Date('2026-12-10T11:00:00.000Z'),
      },
    ]

    // Evaluate Nov 2026: must use default 1_000_000 (NOT Dec override 1_500_000)
    const novOverview = computeBudgetOverview({
      period: { year: 2026, month: 11 },
      budgets,
      categories: CATEGORIES,
      transactions: prevTx,
      now: new Date('2026-12-10T12:00:00.000Z'),
      timeZone: 'Asia/Jakarta',
    })
    expect(novOverview.items[0].monthlyLimit).toBe(1_000_000)

    // Evaluate Dec 2026: base 1_500_000 + rollover 300_000 (1_000_000 - 700_000) = 1_800_000
    const decOverview = computeBudgetOverview({
      period: { year: 2026, month: 12 },
      budgets,
      categories: CATEGORIES,
      transactions: decTx,
      previousPeriodTransactions: prevTx,
      now: new Date('2026-12-10T12:00:00.000Z'), // day 10 of 31 -> 22 remaining days
      timeZone: 'Asia/Jakarta',
    })

    const food = decOverview.items[0]
    expect(food.isMonthOverride).toBe(true)
    expect(food.baseLimit).toBe(1_500_000)
    expect(food.rolloverAmount).toBe(300_000)
    expect(food.monthlyLimit).toBe(1_800_000)
    expect(food.remainingAmount).toBe(1_200_000)
    expect(food.dailySafeToSpend).toBe(Math.floor(1_200_000 / 22))
    expect(food.projectedMonthEndSpend).toBe(Math.round((600_000 / 10) * 31))
    expect(decOverview.unbudgetedSpent).toBe(250_000)
    expect(decOverview.unbudgetedCategoryCount).toBe(1)
  })
})

describe('Phase 3 Debts, Goals, Net Worth & Auto-Categorization', () => {
  it('computes net worth, savings rate, debt status, and savings goal progress', () => {
    const wallets: Wallet[] = [
      {
        id: 'w1',
        userId: 'u1',
        name: 'BCA',
        type: 'bank',
        initialBalance: 0,
        currentBalance: 10_000_000,
        colorHex: '#0F766E',
        iconName: 'account_balance',
        sortOrder: 0,
        isArchived: false,
        createdAt: null,
        updatedAt: null,
      },
    ]
    const debts: DebtItem[] = [
      {
        id: 'd1',
        userId: 'u1',
        type: 'receivable',
        counterparty: 'Andi',
        totalAmount: 2_000_000,
        paidAmount: 500_000,
        remainingAmount: 1_500_000,
        dueDate: null,
        status: deriveDebtStatus(2_000_000, 500_000),
        note: null,
        createdAt: null,
        updatedAt: null,
      },
      {
        id: 'd2',
        userId: 'u1',
        type: 'payable',
        counterparty: 'Kartu Kredit',
        totalAmount: 3_000_000,
        paidAmount: 0,
        remainingAmount: 3_000_000,
        dueDate: null,
        status: deriveDebtStatus(3_000_000, 0),
        note: null,
        createdAt: null,
        updatedAt: null,
      },
    ]

    expect(debts[0].status).toBe('partial')
    expect(debts[1].status).toBe('open')
    expect(deriveDebtStatus(100_000, 100_000)).toBe('settled')

    const nw = computeNetWorthMetrics({
      wallets,
      debts,
      monthlyIncome: 8_000_000,
      monthlyExpense: 5_000_000,
    })
    expect(nw.totalAssets).toBe(10_000_000)
    expect(nw.totalReceivables).toBe(1_500_000)
    expect(nw.totalLiabilities).toBe(3_000_000)
    expect(nw.netWorth).toBe(8_500_000)
    expect(nw.savingsRatePct).toBeCloseTo(37.5)

    const progress = computeGoalProgress(
      {
        targetAmount: 12_000_000,
        currentAmount: 3_000_000,
        targetDate: new Date('2027-03-05T00:00:00.000Z'),
      },
      new Date('2026-12-05T00:00:00.000Z'),
    )
    expect(progress.percent).toBeCloseTo(25)
    expect(progress.remainingAmount).toBe(9_000_000)
    expect(progress.suggestedMonthlySaving).toBe(3_000_000)
  })

  it('auto-categorizes notes using custom rules first, then built-in Indonesian keywords', () => {
    const food = suggestCategoryForNote({
      note: 'GoFood Ayam Geprek',
      type: 'expense',
      categories: CATEGORIES,
    })
    expect(food?.id).toBe('c-food')

    const bill = suggestCategoryForNote({
      note: 'Token Listrik PLN',
      type: 'expense',
      categories: CATEGORIES,
    })
    expect(bill?.id).toBe('c-bill')

    const customOverride = suggestCategoryForNote({
      note: 'Starbucks meeting proyek',
      type: 'expense',
      categories: CATEGORIES,
      customRules: [
        {
          id: 'r1',
          userId: 'u1',
          keyword: 'meeting proyek',
          type: 'expense',
          categoryId: 'c-unbudgeted',
          priority: 100,
        },
      ],
    })
    expect(customOverride?.id).toBe('c-unbudgeted')
  })
})

describe('Phase 3 Local Offline Bank/QRIS Parser & Due Reminders', () => {
  it('parses BCA, GoPay QRIS, income credits, and transfers with admin fees completely offline', () => {
    const qris = parseBankNotificationText(
      'Pembayaran QRIS GoPay sebesar Rp 45.000 di Kopi Kenangan berhasil.',
    )
    expect(qris?.confidence).toBe('high')
    expect(qris?.sourceHint).toBe('GoPay')
    expect(qris?.draft.type).toBe('expense')
    expect(qris?.draft.amount).toBe(45_000)
    expect(qris?.draft.note).toContain('Kopi Kenangan')

    const bcaIncome = parseBankNotificationText(
      'm-BCA: Dana masuk sebesar IDR 2,500,000.00 dari PT Maju Jaya',
    )
    expect(bcaIncome?.draft.type).toBe('income')
    expect(bcaIncome?.draft.amount).toBe(2_500_000)
    expect(bcaIncome?.sourceHint).toBe('BCA')

    const transferWithFee = parseBankNotificationText(
      'Livin Mandiri: Transfer ke GoPay sebesar Rp 300.000 berhasil. Biaya admin Rp 2.500',
    )
    expect(transferWithFee?.draft.type).toBe('transfer')
    expect(transferWithFee?.draft.amount).toBe(300_000)
    expect(transferWithFee?.draft.feeAmount).toBe(2_500)
    expect(transferWithFee?.draft.note).toBe('Mandiri · GoPay')

    // Regression: word-boundary matching must not match 'di' inside 'Mandiri', and trailing '.' after ',00' must parse cleanly
    const mandiriQris = parseBankNotificationText(
      "Livin' by Mandiri: Pembayaran QRIS sebesar Rp 45.000,00. di Kopi Kenangan berhasil.",
    )
    expect(mandiriQris?.draft.type).toBe('expense')
    expect(mandiriQris?.draft.amount).toBe(45_000)
    expect(mandiriQris?.draft.note).toBe('Mandiri · Kopi Kenangan')

    expect(parseBankNotificationText('Halo apa kabar hari ini?')).toBeNull()
  })

  it('computes H-1 due debt and recurring rule reminders while ignoring settled or distant items', () => {
    const now = new Date('2026-12-05T10:00:00.000Z')
    const debts: DebtItem[] = [
      {
        id: 'd-soon',
        userId: 'u1',
        type: 'payable',
        counterparty: 'Budi',
        totalAmount: 500_000,
        paidAmount: 0,
        remainingAmount: 500_000,
        dueDate: new Date('2026-12-06T08:00:00.000Z'), // within 24h
        status: 'open',
        note: null,
        createdAt: null,
        updatedAt: null,
      },
      {
        id: 'd-far',
        userId: 'u1',
        type: 'payable',
        counterparty: 'Cici',
        totalAmount: 500_000,
        paidAmount: 0,
        remainingAmount: 500_000,
        dueDate: new Date('2026-12-20T08:00:00.000Z'),
        status: 'open',
        note: null,
        createdAt: null,
        updatedAt: null,
      },
    ]
    const recurring: RecurringRule[] = [
      {
        id: 'r1',
        userId: 'u1',
        title: 'IndiHome',
        type: 'expense',
        walletId: 'w1',
        destinationWalletId: null,
        categoryId: 'c-bill',
        amount: 350_000,
        note: null,
        frequency: 'monthly',
        interval: 1,
        nextRunDate: new Date('2026-12-05T18:00:00.000Z'),
        endDate: null,
        isActive: true,
        createdAt: null,
        updatedAt: null,
      },
    ]

    const alerts = computeUpcomingReminders({ debts, recurringRules: recurring, now })
    expect(alerts).toHaveLength(2)
    expect(alerts[0].id).toBe('rec_r1')
    expect(alerts[1].id).toBe('debt_d-soon')
  })
})
