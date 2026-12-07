import {
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  serverTimestamp,
  setDoc,
} from 'firebase/firestore'
import { getPreviousMonthPeriod } from '../lib/formatters'
import {
  formatPeriodKey,
  getCurrentMonthPeriodInTimezone,
  getDatePartsInTimezone,
  getDaysInMonth,
  isDateInPeriod,
} from '../lib/timezone'
import {
  DompetkuError,
  type BudgetHealthStatus,
  type BudgetInput,
  type BudgetRule,
  type BudgetStatusItem,
  type Category,
  type MonthlyBudgetOverview,
  type MonthPeriod,
  type TransactionItem,
} from '../types/dompetku'
import { fetchAllCategoriesRaw } from './categoryService'
import { getOrLoadCached, invalidateCachePrefix } from './dataStore'
import {
  MAX_MONETARY_AMOUNT,
  budgetsColRef,
  mapBudgetDoc,
  mapFirebaseError,
  requireUserId,
  withTimeout,
} from './firestoreHelpers'
import { fetchMonthlyTransactions } from './transactionService'
import { markUserSeeded } from './seeder'

export interface DailySpendSummary {
  hasBudget: boolean
  dailySafeToSpend: number
  dailyAverageSpent: number
  remainingBudget: number
  remainingDays: number
  elapsedDays: number
}

export function getPeriodDayMetrics(
  period: MonthPeriod,
  now = new Date(),
  timeZone?: string,
): { daysInMonth: number; elapsedDays: number; remainingDays: number; isPastMonth: boolean } {
  const daysInMonth = getDaysInMonth(period)
  const currentPeriod = getCurrentMonthPeriodInTimezone(now, timeZone)
  const nowParts = getDatePartsInTimezone(now, timeZone)
  const isCurrentMonth =
    period.year === currentPeriod.year && period.month === currentPeriod.month
  const isPastMonth =
    period.year < currentPeriod.year ||
    (period.year === currentPeriod.year && period.month < currentPeriod.month)

  const elapsedDays = isCurrentMonth
    ? Math.max(1, Math.min(daysInMonth, nowParts.day))
    : isPastMonth
      ? daysInMonth
      : 1
  const remainingDays = isCurrentMonth
    ? Math.max(1, daysInMonth - nowParts.day + 1)
    : isPastMonth
      ? 1
      : daysInMonth

  return { daysInMonth, elapsedDays, remainingDays, isPastMonth }
}

export function computeDailySpendSummary(params: {
  period: MonthPeriod
  totalExpense: number
  budgetOverview: Pick<MonthlyBudgetOverview, 'items' | 'totalRemaining' | 'dailySafeToSpendTotal'> | null
  now?: Date
  timeZone?: string
}): DailySpendSummary {
  const { elapsedDays, remainingDays } = getPeriodDayMetrics(
    params.period,
    params.now,
    params.timeZone,
  )
  const hasBudget = Boolean(params.budgetOverview && params.budgetOverview.items.length > 0)
  const dailyAverageSpent = params.totalExpense > 0 ? Math.round(params.totalExpense / elapsedDays) : 0
  return {
    hasBudget,
    dailySafeToSpend: hasBudget ? (params.budgetOverview?.dailySafeToSpendTotal ?? 0) : 0,
    dailyAverageSpent,
    remainingBudget: hasBudget ? (params.budgetOverview?.totalRemaining ?? 0) : 0,
    remainingDays,
    elapsedDays,
  }
}

export function getBudgetHealthStatus(
  spentAmount: number,
  monthlyLimit: number,
  alertThresholdPct = 80,
): BudgetHealthStatus {
  if (monthlyLimit <= 0) return 'safe'
  const pct = (spentAmount / monthlyLimit) * 100
  if (pct >= 100) return 'exceeded'
  if (pct >= alertThresholdPct) return 'warning'
  return 'safe'
}

export function buildBudgetDocId(categoryId: string, periodKey?: string | null): string {
  if (periodKey) {
    return `${periodKey}_${categoryId}`
  }
  return `default_${categoryId}`
}

/**
 * Resolves effective budget rules for a given month:
 * Priority per category:
 *  1) Month override `{YYYY-MM}_{categoryId}`
 *  2) Default rule `default_{categoryId}`
 *  3) Legacy global rule `{categoryId}`
 */
export function resolveEffectiveBudgetsForPeriod(
  budgets: BudgetRule[],
  period: MonthPeriod,
): Array<BudgetRule & { isMonthOverride: boolean }> {
  const periodKey = formatPeriodKey(period)
  const byCategory = new Map<string, { rule: BudgetRule; priority: number; isMonthOverride: boolean }>()

  for (const rule of budgets) {
    if (rule.monthlyLimit <= 0) continue

    let priority = 0
    let isMonthOverride = false
    if (rule.periodKey === periodKey || rule.id === `${periodKey}_${rule.categoryId}`) {
      priority = 3
      isMonthOverride = true
    } else if (!rule.periodKey && rule.id === `default_${rule.categoryId}`) {
      priority = 2
    } else if (!rule.periodKey && rule.id === rule.categoryId) {
      priority = 1
    } else {
      // Belongs to another specific month; ignore for this period
      continue
    }

    const current = byCategory.get(rule.categoryId)
    if (!current || priority > current.priority) {
      byCategory.set(rule.categoryId, { rule, priority, isMonthOverride })
    }
  }

  return Array.from(byCategory.values()).map((entry) => ({
    ...entry.rule,
    isMonthOverride: entry.isMonthOverride,
  }))
}

export function computeBudgetOverview(params: {
  period: MonthPeriod
  budgets: BudgetRule[]
  categories: Category[]
  transactions: Pick<TransactionItem, 'type' | 'amount' | 'categoryId' | 'transactionDate'>[]
  previousPeriodTransactions?: Pick<TransactionItem, 'type' | 'amount' | 'categoryId' | 'transactionDate'>[]
  now?: Date
  timeZone?: string
}): MonthlyBudgetOverview {
  const {
    period,
    budgets,
    categories,
    transactions,
    previousPeriodTransactions = [],
    now = new Date(),
    timeZone,
  } = params

  const expenseCategories = new Map(
    categories
      .filter((cat) => cat.type === 'expense' && !cat.isArchived)
      .map((cat) => [cat.id, cat]),
  )

  const spentByCategory = new Map<string, number>()
  for (const tx of transactions) {
    if (tx.type !== 'expense' || !tx.categoryId) continue
    if (!isDateInPeriod(tx.transactionDate, period, timeZone)) continue
    spentByCategory.set(tx.categoryId, (spentByCategory.get(tx.categoryId) ?? 0) + tx.amount)
  }

  const prevPeriod = getPreviousMonthPeriod(period)
  const prevSpentByCategory = new Map<string, number>()
  let hasPrevPeriodActivity = false
  for (const tx of previousPeriodTransactions) {
    if (!isDateInPeriod(tx.transactionDate, prevPeriod, timeZone)) continue
    hasPrevPeriodActivity = true
    if (tx.type !== 'expense' || !tx.categoryId) continue
    prevSpentByCategory.set(tx.categoryId, (prevSpentByCategory.get(tx.categoryId) ?? 0) + tx.amount)
  }

  const prevResolved = new Map(
    resolveEffectiveBudgetsForPeriod(budgets, prevPeriod).map((b) => [b.categoryId, b]),
  )

  const effectiveBudgets = resolveEffectiveBudgetsForPeriod(budgets, period)
  const budgetedCategoryIds = new Set<string>()

  const { daysInMonth, elapsedDays, remainingDays, isPastMonth } = getPeriodDayMetrics(
    period,
    now,
    timeZone,
  )

  const items: BudgetStatusItem[] = []
  let totalLimit = 0
  let totalSpent = 0
  let warningCount = 0
  let exceededCount = 0
  let projectedTotalMonthEndSpend = 0

  for (const budget of effectiveBudgets) {
    const category = expenseCategories.get(budget.categoryId)
    if (!category) continue
    budgetedCategoryIds.add(budget.categoryId)

    let rolloverAmount = 0
    if (budget.rolloverEnabled && hasPrevPeriodActivity) {
      const prevRule = prevResolved.get(budget.categoryId)
      if (prevRule && prevRule.monthlyLimit > 0) {
        const prevSpent = prevSpentByCategory.get(budget.categoryId) ?? 0
        rolloverAmount = Math.max(0, prevRule.monthlyLimit - prevSpent)
      }
    }

    const baseLimit = budget.monthlyLimit
    const effectiveLimit = baseLimit + rolloverAmount
    const spentAmount = spentByCategory.get(budget.categoryId) ?? 0
    const remainingAmount = effectiveLimit - spentAmount
    const usagePercent = effectiveLimit > 0 ? (spentAmount / effectiveLimit) * 100 : 0
    const status = getBudgetHealthStatus(spentAmount, effectiveLimit, budget.alertThresholdPct)

    const dailySafeToSpend = remainingAmount > 0 ? Math.floor(remainingAmount / remainingDays) : 0
    const projectedMonthEndSpend = isPastMonth
      ? spentAmount
      : Math.round((spentAmount / elapsedDays) * daysInMonth)

    if (status === 'warning') warningCount += 1
    if (status === 'exceeded') exceededCount += 1

    totalLimit += effectiveLimit
    totalSpent += spentAmount
    projectedTotalMonthEndSpend += projectedMonthEndSpend

    items.push({
      id: budget.id,
      categoryId: budget.categoryId,
      categoryName: category.name,
      iconName: category.iconName,
      colorHex: category.colorHex,
      monthlyLimit: effectiveLimit,
      alertThresholdPct: budget.alertThresholdPct,
      spentAmount,
      remainingAmount,
      usagePercent,
      status,
      baseLimit,
      rolloverAmount,
      rolloverEnabled: Boolean(budget.rolloverEnabled),
      isMonthOverride: budget.isMonthOverride,
      dailySafeToSpend,
      projectedMonthEndSpend,
    })
  }

  let unbudgetedSpent = 0
  let unbudgetedCategoryCount = 0
  for (const [catId, amount] of spentByCategory.entries()) {
    if (!budgetedCategoryIds.has(catId) && amount > 0) {
      unbudgetedSpent += amount
      unbudgetedCategoryCount += 1
    }
  }

  items.sort((a, b) => {
    const pctDiff = b.usagePercent - a.usagePercent
    if (Math.abs(pctDiff) > 0.01) return pctDiff
    return a.categoryName.localeCompare(b.categoryName, 'id-ID')
  })

  const totalRemaining = totalLimit - totalSpent
  const dailySafeToSpendTotal =
    totalRemaining > 0 ? Math.floor(totalRemaining / remainingDays) : 0

  return {
    year: period.year,
    month: period.month,
    totalLimit,
    totalSpent,
    totalRemaining,
    overallPercent: totalLimit > 0 ? (totalSpent / totalLimit) * 100 : 0,
    warningCount,
    exceededCount,
    items,
    unbudgetedSpent,
    unbudgetedCategoryCount,
    dailySafeToSpendTotal,
    projectedTotalMonthEndSpend,
  }
}

export async function fetchAllBudgetRulesRaw(userId: string): Promise<BudgetRule[]> {
  return getOrLoadCached(userId, 'budgets:rules', async () => {
    const budgetSnap = await withTimeout(getDocs(budgetsColRef(userId)))
    if (!budgetSnap.empty) {
      markUserSeeded(userId)
    }
    return budgetSnap.docs.map((d) => mapBudgetDoc(d, userId))
  })
}

export async function fetchBudgetOverview(period: MonthPeriod): Promise<MonthlyBudgetOverview> {
  try {
    const userId = requireUserId()
    const [budgets, categories, transactions] = await Promise.all([
      fetchAllBudgetRulesRaw(userId),
      fetchAllCategoriesRaw(userId),
      fetchMonthlyTransactions(period),
    ])

    const needsRollover = budgets.some((b) => b.rolloverEnabled)
    const previousPeriodTransactions = needsRollover
      ? await fetchMonthlyTransactions(getPreviousMonthPeriod(period))
      : []

    return computeBudgetOverview({
      period,
      budgets,
      categories,
      transactions,
      previousPeriodTransactions,
    })
  } catch (error) {
    throw mapFirebaseError(error)
  }
}

export async function upsertBudget(input: BudgetInput): Promise<BudgetRule> {
  try {
    const userId = requireUserId()
    const categoryId = input.categoryId.trim()
    if (!categoryId) {
      throw new DompetkuError('Pilih kategori pengeluaran terlebih dahulu.')
    }
    if (
      !Number.isFinite(input.monthlyLimit) ||
      input.monthlyLimit <= 0 ||
      input.monthlyLimit > MAX_MONETARY_AMOUNT
    ) {
      throw new DompetkuError('Batas anggaran harus lebih besar dari Rp 0.')
    }

    const alertThresholdPct = Math.min(100, Math.max(50, Math.round(input.alertThresholdPct)))
    const periodKey = input.periodKey?.trim() || null
    if (periodKey && !/^\d{4}-(0[1-9]|1[0-2])$/.test(periodKey)) {
      throw new DompetkuError('Format periode anggaran harus YYYY-MM yang valid.')
    }
    const docId = periodKey ? buildBudgetDocId(categoryId, periodKey) : buildBudgetDocId(categoryId)
    const ref = doc(budgetsColRef(userId), docId)
    const existing = await withTimeout(getDoc(ref))

    const payload: Record<string, unknown> = {
      user_id: userId,
      category_id: categoryId,
      monthly_limit: Math.round(input.monthlyLimit),
      alert_threshold_pct: alertThresholdPct,
      rollover_enabled: Boolean(input.rolloverEnabled ?? false),
      created_at: existing.exists()
        ? (existing.data()?.created_at ?? serverTimestamp())
        : serverTimestamp(),
      updated_at: serverTimestamp(),
    }
    if (periodKey) {
      payload.period_key = periodKey
    }

    await withTimeout(setDoc(ref, payload, { merge: true }))
    invalidateCachePrefix(userId, 'budgets')

    const saved = await withTimeout(getDoc(ref))
    return mapBudgetDoc(saved, userId)
  } catch (error) {
    throw mapFirebaseError(error)
  }
}

export async function deleteBudget(
  categoryId: string,
  options?: { periodKey?: string | null; docId?: string },
): Promise<void> {
  try {
    const userId = requireUserId()
    if (options?.docId) {
      await withTimeout(deleteDoc(doc(budgetsColRef(userId), options.docId)))
    } else if (options?.periodKey) {
      await withTimeout(
        deleteDoc(doc(budgetsColRef(userId), buildBudgetDocId(categoryId, options.periodKey))),
      )
    } else {
      // Remove both default_ and legacy doc IDs cleanly
      await Promise.all([
        withTimeout(deleteDoc(doc(budgetsColRef(userId), categoryId))).catch(() => undefined),
        withTimeout(deleteDoc(doc(budgetsColRef(userId), buildBudgetDocId(categoryId)))).catch(
          () => undefined,
        ),
      ])
    }
    invalidateCachePrefix(userId, 'budgets')
  } catch (error) {
    throw mapFirebaseError(error)
  }
}
