import { describe, expect, it, vi } from 'vitest'
import { computeBudgetOverview } from '../services/budgetService'
import { suggestCategoryForNote } from '../services/categoryRuleService'
import { computeGoalProgress } from '../services/goalService'
import {
  buildNativeReminderNotifications,
  buildPwaReminderSchedule,
  cancelAllScheduledReminders,
  computeUpcomingReminders,
  syncDeviceReminderNotifications,
} from '../services/reminderService'
import type { BillItem, BudgetRule, Category, InstallmentItem } from '../types/dompetku'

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

describe('Phase 3 Goals & Auto-Categorization', () => {
  it('computes savings goal progress and suggested monthly saving', () => {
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

describe('Phase 3 Due Reminders', () => {
  it('computes H-1 active bill and installment reminders while ignoring inactive, completed, or distant items', () => {
    const now = new Date('2026-12-05T10:00:00.000Z')
    const bills: BillItem[] = [
      {
        id: 'b-soon',
        userId: 'u1',
        title: 'Listrik PLN',
        amount: 350_000,
        dueDay: 6,
        walletId: 'w1',
        categoryId: 'c-bill',
        nextDueDate: new Date('2026-12-06T08:00:00.000Z'),
        lastPaidAt: null,
        lastPaidPeriod: null,
        isActive: true,
        note: null,
        createdAt: null,
        updatedAt: null,
      },
      {
        id: 'b-inactive',
        userId: 'u1',
        title: 'Gym',
        amount: 250_000,
        dueDay: 6,
        walletId: 'w1',
        categoryId: 'c-bill',
        nextDueDate: new Date('2026-12-06T08:00:00.000Z'),
        lastPaidAt: null,
        lastPaidPeriod: null,
        isActive: false,
        note: null,
        createdAt: null,
        updatedAt: null,
      },
    ]
    const installments: InstallmentItem[] = [
      {
        id: 'i-soon',
        userId: 'u1',
        title: 'Motor',
        installmentAmount: 1_200_000,
        totalTenor: 12,
        paidCount: 3,
        remainingCount: 9,
        remainingAmount: 10_800_000,
        frequency: 'monthly',
        walletId: 'w1',
        categoryId: 'c-bill',
        nextDueDate: new Date('2026-12-05T20:00:00.000Z'),
        status: 'active',
        note: null,
        createdAt: null,
        updatedAt: null,
      },
      {
        id: 'i-done',
        userId: 'u1',
        title: 'Laptop',
        installmentAmount: 900_000,
        totalTenor: 6,
        paidCount: 6,
        remainingCount: 0,
        remainingAmount: 0,
        frequency: 'monthly',
        walletId: 'w1',
        categoryId: 'c-bill',
        nextDueDate: new Date('2026-12-06T08:00:00.000Z'),
        status: 'completed',
        note: null,
        createdAt: null,
        updatedAt: null,
      },
    ]

    const alerts = computeUpcomingReminders({ bills, installments, now })
    expect(alerts).toHaveLength(2)
    expect(alerts[0].id).toBe('inst_i-soon')
    expect(alerts[0].title).toContain('Cicilan Motor (4/12)')
    expect(alerts[1].id).toBe('bill_b-soon')
    expect(alerts[1].title).toContain('Tagihan Listrik PLN (tgl 6)')

    const nativeSchedules = buildNativeReminderNotifications({
      bills,
      installments,
      prefs: {
        dailyCheckinEnabled: true,
        dailyHour: 20,
        dueDebtAlertEnabled: true,
      },
      now,
    })
    expect(nativeSchedules.length).toBeGreaterThanOrEqual(3)
    expect(nativeSchedules[0].id).toBe(100)
    expect(nativeSchedules[0].schedule?.on).toEqual({ hour: 20, minute: 0 })
    expect(nativeSchedules.every((item) => item.isExactNotification === true)).toBe(true)
    expect(nativeSchedules.every((item) => item.foreground === true)).toBe(true)
    expect(nativeSchedules.every((item) => item.channelId === 'dompetku-reminders-v2')).toBe(true)

    // Same-day bill past 09:00 fires immediately without AlarmManager delay, once per day.
    const afternoonNow = new Date('2026-12-10T15:30:00')
    const sameDayBill: BillItem = {
      ...bills[0],
      id: 'b-today',
      nextDueDate: new Date('2026-12-10T09:00:00'),
    }
    const firedKeys: string[] = []
    const sameDaySchedules = buildNativeReminderNotifications({
      bills: [sameDayBill],
      installments: [],
      prefs: {
        dailyCheckinEnabled: false,
        dailyHour: 20,
        dueDebtAlertEnabled: true,
      },
      now: afternoonNow,
      onImmediateScheduled: (k) => firedKeys.push(k),
    })
    expect(sameDaySchedules).toHaveLength(1)
    expect(sameDaySchedules[0].schedule).toBeUndefined()
    expect(sameDaySchedules[0].foreground).toBe(true)
    expect(firedKeys).toEqual(['bill_b-today:due'])

    const overdueBill: BillItem = {
      ...bills[0],
      id: 'b-overdue-past',
      nextDueDate: new Date('2026-12-08T09:00:00'),
    }
    const overdueSchedules = buildNativeReminderNotifications({
      bills: [overdueBill],
      installments: [],
      prefs: {
        dailyCheckinEnabled: false,
        dailyHour: 20,
        dueDebtAlertEnabled: true,
      },
      now: afternoonNow,
    })
    expect(overdueSchedules).toHaveLength(1)
    expect(overdueSchedules[0].schedule).toBeUndefined()
    expect(overdueSchedules[0].body).toContain('Melewati jatuh tempo')

    const dedupedSchedules = buildNativeReminderNotifications({
      bills: [sameDayBill],
      installments: [],
      prefs: {
        dailyCheckinEnabled: false,
        dailyHour: 20,
        dueDebtAlertEnabled: true,
      },
      now: afternoonNow,
      alreadyNotifiedKeys: { 'bill_b-today:due': '2026-12-10' },
    })
    expect(dedupedSchedules).toHaveLength(0)

    const pwaPayload = buildPwaReminderSchedule({
      bills,
      installments,
      prefs: {
        dailyCheckinEnabled: true,
        dailyHour: 20,
        dueDebtAlertEnabled: true,
      },
      now,
    })
    expect(pwaPayload.targets).toHaveLength(2)
    expect(pwaPayload.targets[0].url).toBe('/dompet?tab=cicilan')
    expect(pwaPayload.targets[1].url).toBe('/dompet?tab=tagihan')
  })

  it('syncs and clears PWA background reminders via Service Worker and Periodic Background Sync', async () => {
    const postMessage = vi.fn()
    const periodicRegister = vi.fn().mockResolvedValue(undefined)
    const periodicUnregister = vi.fn().mockResolvedValue(undefined)
    const bgSyncRegister = vi.fn().mockResolvedValue(undefined)

    const origNotification = globalThis.Notification
    const origSw = Object.getOwnPropertyDescriptor(navigator, 'serviceWorker')
    try {
      Object.defineProperty(globalThis, 'Notification', {
        value: { permission: 'granted' },
        configurable: true,
      })
      Object.defineProperty(navigator, 'serviceWorker', {
        value: {
          ready: Promise.resolve({
            active: { postMessage },
            periodicSync: { register: periodicRegister, unregister: periodicUnregister },
            sync: { register: bgSyncRegister },
          }),
        },
        configurable: true,
      })

      const count = await syncDeviceReminderNotifications({
        bills: [
          {
            id: 'b-pwa',
            userId: 'u1',
            title: 'WiFi',
            amount: 255_000,
            dueDay: 15,
            walletId: 'w1',
            categoryId: 'c1',
            nextDueDate: new Date('2026-12-15T08:00:00.000Z'),
            lastPaidAt: null,
            lastPaidPeriod: null,
            isActive: true,
            note: null,
            createdAt: null,
            updatedAt: null,
          },
        ],
        installments: [],
        prefs: {
          dailyCheckinEnabled: true,
          dailyHour: 20,
          dueDebtAlertEnabled: true,
        },
      })

      expect(count).toBe(2)
      expect(postMessage).toHaveBeenCalledWith(
        expect.objectContaining({ type: 'SYNC_REMINDER_STATE' }),
      )
      expect(periodicRegister).toHaveBeenCalledWith(
        'dompetku-reminder-check',
        expect.objectContaining({ minInterval: 3_600_000 }),
      )
      expect(bgSyncRegister).toHaveBeenCalledWith('dompetku-reminder-check')

      await cancelAllScheduledReminders()
      expect(postMessage).toHaveBeenCalledWith({ type: 'CLEAR_REMINDER_STATE' })
      expect(periodicUnregister).toHaveBeenCalledWith('dompetku-reminder-check')
    } finally {
      Object.defineProperty(globalThis, 'Notification', {
        value: origNotification,
        configurable: true,
      })
      if (origSw) {
        Object.defineProperty(navigator, 'serviceWorker', origSw)
      }
    }
  })
})
