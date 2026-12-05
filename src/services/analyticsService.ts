import { getDocs, query, Timestamp, where } from 'firebase/firestore'
import { getPeriodRange, getPreviousMonthPeriod } from '../lib/formatters'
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
import {
  categoriesColRef,
  mapCategoryDoc,
  mapFirebaseError,
  mapWalletDoc,
  requireUserId,
  transactionsColRef,
  walletsColRef,
  withTimeout,
} from './firestoreHelpers'
import { ensureUserSeeded, markUserSeeded } from './seeder'
import { mapTransactionDoc } from './transactionService'

export function computeMonthlySummary(params: {
  period: MonthPeriod
  wallets: Wallet[]
  transactions: TransactionItem[]
}): MonthlySummary {
  const { period, wallets, transactions } = params
  const prev = getPreviousMonthPeriod(period)

  const sumType = (target: MonthPeriod, type: TransactionType): number =>
    transactions.reduce((sum, tx) => {
      const dt = tx.transactionDate
      if (
        tx.type === type &&
        dt.getFullYear() === target.year &&
        dt.getMonth() + 1 === target.month
      ) {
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
}): MonthlyCashflowPoint[] {
  const { endPeriod, transactions, months = 6 } = params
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
      const dt = tx.transactionDate
      if (dt.getFullYear() === p.year && dt.getMonth() + 1 === p.month) {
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
}): CategoryBreakdownItem[] {
  const { period, type, categories, transactions } = params
  const categoryById = new Map(categories.map((c) => [c.id, c]))
  const grouped = new Map<string, TransactionItem[]>()
  let grandTotal = 0

  for (const tx of transactions) {
    const dt = tx.transactionDate
    if (
      tx.type === type &&
      dt.getFullYear() === period.year &&
      dt.getMonth() + 1 === period.month &&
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
    const prevRange = getPeriodRange(getPreviousMonthPeriod(period))
    const currentRange = getPeriodRange(period)

    const [initialWalletSnap, transactions] = await withTimeout(
      Promise.all([
        getDocs(walletsColRef(userId)),
        fetchTransactionsInRange(userId, prevRange.start, currentRange.endExclusive),
      ]),
    )

    let walletSnap = initialWalletSnap
    if (walletSnap.empty) {
      await ensureUserSeeded()
      walletSnap = await withTimeout(getDocs(walletsColRef(userId)))
    } else {
      markUserSeeded(userId)
    }

    const wallets = walletSnap.docs.map((docSnap) => mapWalletDoc(docSnap, userId))
    return computeMonthlySummary({ period, wallets, transactions })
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
    let oldestPeriod = endPeriod
    for (let i = 1; i < months; i++) {
      oldestPeriod = getPreviousMonthPeriod(oldestPeriod)
    }

    const { start } = getPeriodRange(oldestPeriod)
    const { endExclusive } = getPeriodRange(endPeriod)
    const transactions = await fetchTransactionsInRange(userId, start, endExclusive)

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
    const { start, endExclusive } = getPeriodRange(period)

    const [initialCategorySnap, transactions] = await withTimeout(
      Promise.all([
        getDocs(categoriesColRef(userId)),
        fetchTransactionsInRange(userId, start, endExclusive),
      ]),
    )

    let categorySnap = initialCategorySnap
    if (categorySnap.empty) {
      await ensureUserSeeded()
      categorySnap = await withTimeout(getDocs(categoriesColRef(userId)))
    }

    const categories = categorySnap.docs.map((docSnap) => mapCategoryDoc(docSnap, userId))
    return computeCategoryBreakdown({ period, type, categories, transactions })
  } catch (error) {
    throw mapFirebaseError(error)
  }
}
