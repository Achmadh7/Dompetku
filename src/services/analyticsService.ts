import { getDocs, query, Timestamp, where } from 'firebase/firestore'
import { getPeriodRange, getPreviousMonthPeriod } from '../lib/formatters'
import { formatPeriodKey, isDateInPeriod } from '../lib/timezone'
import type {
  Category,
  CategoryBreakdownItem,
  CategoryType,
  ExpenseCategoryComparison,
  ExpenseCategoryComparisonItem,
  MonthlyCashflowPoint,
  MonthlySummary,
  MonthPeriod,
  TransactionItem,
  TransactionType,
  Wallet,
} from '../types/dompetku'
import { fetchAllCategoriesRaw } from './categoryService'
import { mapFirebaseError, requireUserId, transactionsColRef, withTimeout } from './firestoreHelpers'
import {
  backfillMissingMonthlyAggregates,
  fetchMonthlyAggregatesForPeriods,
} from './monthlyAggregateService'
import { fetchMonthlyTransactions, mapTransactionDoc } from './transactionService'
import { fetchAllWalletsRaw } from './walletService'

export function computeMonthlySummary(params: {
  period: MonthPeriod
  wallets: Wallet[]
  transactions: TransactionItem[]
  timeZone?: string
}): MonthlySummary {
  const { period, wallets, transactions, timeZone } = params
  const prev = getPreviousMonthPeriod(period)

  const sumType = (target: MonthPeriod, type: TransactionType): number =>
    transactions.reduce((sum, tx) => {
      if (tx.type === type && isDateInPeriod(tx.transactionDate, target, timeZone)) {
        return sum + tx.amount
      }
      return sum
    }, 0)

  const totalIncome = sumType(period, 'income')
  const totalExpense = sumType(period, 'expense')
  const prevMonthIncome = sumType(prev, 'income')
  const prevMonthExpense = sumType(prev, 'expense')
  const totalWalletBalance = wallets
    .filter((w) => !w.isArchived)
    .reduce((sum, w) => sum + w.currentBalance, 0)

  return {
    year: period.year,
    month: period.month,
    totalIncome,
    totalExpense,
    netCashflow: totalIncome - totalExpense,
    prevMonthIncome,
    prevMonthExpense,
    totalWalletBalance,
    expenseChangePercent:
      prevMonthExpense > 0 ? ((totalExpense - prevMonthExpense) / prevMonthExpense) * 100 : null,
    incomeChangePercent:
      prevMonthIncome > 0 ? ((totalIncome - prevMonthIncome) / prevMonthIncome) * 100 : null,
  }
}

export function computeCashflowTrend(params: {
  endPeriod: MonthPeriod
  transactions: TransactionItem[]
  months?: number
  timeZone?: string
}): MonthlyCashflowPoint[] {
  const { endPeriod, transactions, months = 6, timeZone } = params
  const periods: MonthPeriod[] = []
  let cursor = endPeriod
  for (let i = 0; i < months; i++) {
    periods.unshift(cursor)
    cursor = getPreviousMonthPeriod(cursor)
  }

  return periods.map((p) => {
    let income = 0
    let expense = 0
    for (const tx of transactions) {
      if (isDateInPeriod(tx.transactionDate, p, timeZone)) {
        if (tx.type === 'income') income += tx.amount
        if (tx.type === 'expense') expense += tx.amount
      }
    }
    return {
      year: p.year,
      month: p.month,
      totalIncome: income,
      totalExpense: expense,
      netCashflow: income - expense,
    }
  })
}

export function computeCategoryBreakdown(params: {
  period: MonthPeriod
  type: CategoryType
  categories: Category[]
  transactions: TransactionItem[]
  timeZone?: string
}): CategoryBreakdownItem[] {
  const { period, type, categories, transactions, timeZone } = params
  const categoryById = new Map(categories.map((c) => [c.id, c]))
  const grouped = new Map<string, TransactionItem[]>()
  let grandTotal = 0

  for (const tx of transactions) {
    if (
      tx.type === type &&
      isDateInPeriod(tx.transactionDate, period, timeZone) &&
      tx.categoryId
    ) {
      const list = grouped.get(tx.categoryId) ?? []
      list.push(tx)
      grouped.set(tx.categoryId, list)
      grandTotal += tx.amount
    }
  }

  const result: CategoryBreakdownItem[] = []
  for (const [categoryId, items] of grouped.entries()) {
    const cat = categoryById.get(categoryId)
    const totalAmount = items.reduce((sum, tx) => sum + tx.amount, 0)
    const percentage = grandTotal > 0 ? (totalAmount / grandTotal) * 100 : 0
    result.push({
      categoryId,
      categoryName: cat?.name ?? items[0].categoryName ?? 'Lainnya',
      iconName: cat?.iconName ?? 'category',
      colorHex: cat?.colorHex ?? '#475569',
      totalAmount,
      transactionCount: items.length,
      percentage,
    })
  }

  result.sort((a, b) => b.totalAmount - a.totalAmount)
  return result
}

async function fetchTransactionsInRange(
  userId: string,
  startLocal: Date,
  endExclusiveLocal: Date,
): Promise<TransactionItem[]> {
  const q = query(
    transactionsColRef(userId),
    where('transaction_date', '>=', Timestamp.fromDate(startLocal)),
    where('transaction_date', '<', Timestamp.fromDate(endExclusiveLocal)),
  )
  const snapshot = await withTimeout(getDocs(q))
  const emptyWallets = new Map<string, Wallet>()
  const emptyCats = new Map<string, Category>()
  return snapshot.docs.map((docSnap) => mapTransactionDoc(docSnap, userId, emptyWallets, emptyCats))
}

export async function fetchMonthlySummary(period: MonthPeriod): Promise<MonthlySummary> {
  try {
    const userId = requireUserId()
    const prev = getPreviousMonthPeriod(period)

    // Reuse cached wallets & monthly transactions to eliminate redundant Firestore reads on Dashboard/Analytics.
    const [wallets, currentTx, aggMap] = await Promise.all([
      fetchAllWalletsRaw(userId),
      fetchMonthlyTransactions(period),
      fetchMonthlyAggregatesForPeriods(userId, [prev]),
    ])

    const prevKey = formatPeriodKey(prev)
    const prevAgg = aggMap.get(prevKey)

    if (prevAgg) {
      const currentSummary = computeMonthlySummary({ period, wallets, transactions: currentTx })
      const prevMonthIncome = prevAgg.totalIncome
      const prevMonthExpense = prevAgg.totalExpense
      return {
        ...currentSummary,
        prevMonthIncome,
        prevMonthExpense,
        expenseChangePercent:
          prevMonthExpense > 0
            ? ((currentSummary.totalExpense - prevMonthExpense) / prevMonthExpense) * 100
            : null,
        incomeChangePercent:
          prevMonthIncome > 0
            ? ((currentSummary.totalIncome - prevMonthIncome) / prevMonthIncome) * 100
            : null,
      }
    }

    const prevTx = await fetchMonthlyTransactions(prev)
    return computeMonthlySummary({
      period,
      wallets,
      transactions: [...currentTx, ...prevTx],
    })
  } catch (error) {
    throw mapFirebaseError(error)
  }
}

export async function fetchCashflowTrend(
  endPeriod: MonthPeriod,
  months = 6,
): Promise<MonthlyCashflowPoint[]> {
  try {
    const userId = requireUserId()
    const periods: MonthPeriod[] = []
    let cursor = endPeriod
    for (let i = 0; i < months; i++) {
      periods.unshift(cursor)
      cursor = getPreviousMonthPeriod(cursor)
    }

    // Fast path: read 6–12 monthly aggregate docs instead of scanning months of raw transactions!
    const aggMap = await fetchMonthlyAggregatesForPeriods(userId, periods)
    const allHaveAggregates = periods.every((p) => aggMap.has(formatPeriodKey(p)))

    if (allHaveAggregates) {
      return periods.map((p) => {
        const agg = aggMap.get(formatPeriodKey(p))!
        return {
          year: p.year,
          month: p.month,
          totalIncome: agg.totalIncome,
          totalExpense: agg.totalExpense,
          netCashflow: agg.netCashflow,
        }
      })
    }

    // Backwards-compatible fallback for historical months before aggregates existed
    const { start } = getPeriodRange(periods[0])
    const { endExclusive } = getPeriodRange(endPeriod)
    const transactions = await fetchTransactionsInRange(userId, start, endExclusive)

    // Lazily backfill missing aggregate docs in background so subsequent loads hit the fast path
    void backfillMissingMonthlyAggregates({
      userId,
      periods,
      existingKeys: new Set(aggMap.keys()),
      transactions,
    }).catch(() => undefined)

    return computeCashflowTrend({ endPeriod, transactions, months })
  } catch (error) {
    throw mapFirebaseError(error)
  }
}

export async function fetchCategoryBreakdown(
  period: MonthPeriod,
  type: CategoryType,
): Promise<CategoryBreakdownItem[]> {
  try {
    const userId = requireUserId()
    const [categories, transactions] = await Promise.all([
      fetchAllCategoriesRaw(userId),
      fetchMonthlyTransactions(period),
    ])

    return computeCategoryBreakdown({ period, type, categories, transactions })
  } catch (error) {
    throw mapFirebaseError(error)
  }
}

export function computeExpenseCategoryComparison(params: {
  period: MonthPeriod
  categories: Category[]
  transactions: TransactionItem[]
  previousCategoryTotals?: Record<string, number>
  timeZone?: string
}): ExpenseCategoryComparison {
  const { period, categories, transactions, previousCategoryTotals, timeZone } = params
  const previousPeriod = getPreviousMonthPeriod(period)
  const categoryById = new Map(categories.map((c) => [c.id, c]))

  const currentMap = new Map<string, { amount: number; count: number; fallbackName: string | null }>()
  const prevMap = new Map<string, { amount: number; fallbackName: string | null }>()

  if (previousCategoryTotals) {
    for (const [categoryId, amount] of Object.entries(previousCategoryTotals)) {
      if (amount > 0) {
        prevMap.set(categoryId, { amount, fallbackName: null })
      }
    }
  }

  for (const tx of transactions) {
    if (tx.type !== 'expense' || !tx.categoryId) continue
    if (isDateInPeriod(tx.transactionDate, period, timeZone)) {
      const existing = currentMap.get(tx.categoryId)
      currentMap.set(tx.categoryId, {
        amount: (existing?.amount ?? 0) + tx.amount,
        count: (existing?.count ?? 0) + 1,
        fallbackName: existing?.fallbackName ?? tx.categoryName,
      })
    } else if (!previousCategoryTotals && isDateInPeriod(tx.transactionDate, previousPeriod, timeZone)) {
      const existing = prevMap.get(tx.categoryId)
      prevMap.set(tx.categoryId, {
        amount: (existing?.amount ?? 0) + tx.amount,
        fallbackName: existing?.fallbackName ?? tx.categoryName,
      })
    }
  }

  const allIds = new Set([...currentMap.keys(), ...prevMap.keys()])
  const items: ExpenseCategoryComparisonItem[] = []
  let currentTotal = 0
  let previousTotal = 0

  for (const categoryId of allIds) {
    const cur = currentMap.get(categoryId)
    const prev = prevMap.get(categoryId)
    const currentAmount = cur?.amount ?? 0
    const previousAmount = prev?.amount ?? 0
    if (currentAmount <= 0 && previousAmount <= 0) continue

    const cat = categoryById.get(categoryId)
    const deltaAmount = currentAmount - previousAmount
    const deltaPercent = previousAmount > 0 ? (deltaAmount / previousAmount) * 100 : null

    currentTotal += currentAmount
    previousTotal += previousAmount

    items.push({
      categoryId,
      categoryName: cat?.name ?? cur?.fallbackName ?? prev?.fallbackName ?? 'Lainnya',
      iconName: cat?.iconName ?? 'category',
      colorHex: cat?.colorHex ?? '#475569',
      currentAmount,
      previousAmount,
      deltaAmount,
      deltaPercent,
      currentCount: cur?.count ?? 0,
    })
  }

  items.sort((a, b) => {
    const peakCmp = Math.max(b.currentAmount, b.previousAmount) - Math.max(a.currentAmount, a.previousAmount)
    if (peakCmp !== 0) return peakCmp
    if (b.currentAmount !== a.currentAmount) return b.currentAmount - a.currentAmount
    return a.categoryName.localeCompare(b.categoryName, 'id-ID')
  })

  const deltaAmount = currentTotal - previousTotal
  return {
    period,
    previousPeriod,
    currentTotal,
    previousTotal,
    deltaAmount,
    deltaPercent: previousTotal > 0 ? (deltaAmount / previousTotal) * 100 : null,
    items,
  }
}

export async function fetchExpenseCategoryComparison(
  period: MonthPeriod,
): Promise<ExpenseCategoryComparison> {
  try {
    const userId = requireUserId()
    const prev = getPreviousMonthPeriod(period)
    const [categories, currentTx, aggMap] = await Promise.all([
      fetchAllCategoriesRaw(userId),
      fetchMonthlyTransactions(period),
      fetchMonthlyAggregatesForPeriods(userId, [prev]),
    ])

    const prevAgg = aggMap.get(formatPeriodKey(prev))
    if (prevAgg) {
      return computeExpenseCategoryComparison({
        period,
        categories,
        transactions: currentTx,
        previousCategoryTotals: prevAgg.categoryExpenseTotals,
      })
    }

    const prevTx = await fetchMonthlyTransactions(prev)
    return computeExpenseCategoryComparison({
      period,
      categories,
      transactions: [...currentTx, ...prevTx],
    })
  } catch (error) {
    throw mapFirebaseError(error)
  }
}
