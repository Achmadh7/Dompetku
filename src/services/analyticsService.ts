import { getDocs, query, Timestamp, where } from 'firebase/firestore'
import { getPeriodRange, getPreviousMonthPeriod } from '../lib/formatters'
import { formatPeriodKey, isDateInPeriod } from '../lib/timezone'
import type {
  Category,
  CategoryBreakdownItem,
  CategoryType,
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
