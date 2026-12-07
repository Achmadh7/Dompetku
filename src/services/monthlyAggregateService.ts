import {
  doc,
  getDoc,
  getDocs,
  query,
  runTransaction,
  serverTimestamp,
  Timestamp,
  where,
  type DocumentData,
} from 'firebase/firestore'
import { db } from '../lib/firebase'
import { getPeriodRange } from '../lib/formatters'
import { formatPeriodKey, getPeriodFromDate } from '../lib/timezone'
import type {
  MonthlyAggregateDoc,
  MonthPeriod,
  TransactionItem,
  TransactionType,
} from '../types/dompetku'
import { getOrLoadCached, invalidateCachePrefix } from './dataStore'
import {
  mapMonthlyAggregateDoc,
  monthlyAggregatesColRef,
  parseFirestoreDate,
  transactionsColRef,
  withTimeout,
} from './firestoreHelpers'

export interface AggregateDeltaItem {
  period: MonthPeriod
  type: TransactionType
  amount: number
  categoryId: string | null
  multiplier: 1 | -1
}

const knownAggregatePeriods = new Set<string>()
const inFlightAggregateSeeds = new Map<string, Promise<void>>()

export function clearKnownAggregatePeriods(): void {
  knownAggregatePeriods.clear()
  inFlightAggregateSeeds.clear()
}

/**
 * Ensures `monthly_aggregates/{YYYY-MM}` exists with a complete historical baseline
 * before incremental transaction deltas are applied.
 * Prevents legacy users (who had transactions before aggregates existed) from getting
 * partial/undercounted monthly summaries when adding or editing a single transaction.
 */
export async function ensureMonthlyAggregateSeededForPeriod(
  userId: string,
  period: MonthPeriod,
): Promise<void> {
  const periodKey = formatPeriodKey(period)
  const cacheId = `${userId}::${periodKey}`
  if (knownAggregatePeriods.has(cacheId)) return

  const existingTask = inFlightAggregateSeeds.get(cacheId)
  if (existingTask) {
    await existingTask
    return
  }

  const task = (async () => {
    const aggRef = doc(monthlyAggregatesColRef(userId), periodKey)
    const aggSnap = await withTimeout(getDoc(aggRef))
    if (aggSnap.exists()) {
      knownAggregatePeriods.add(cacheId)
      return
    }

    const { start, endExclusive } = getPeriodRange(period)
    const txSnap = await withTimeout(
      getDocs(
        query(
          transactionsColRef(userId),
          where('transaction_date', '>=', Timestamp.fromDate(start)),
          where('transaction_date', '<', Timestamp.fromDate(endExclusive)),
        ),
      ),
    )

    const txs = txSnap.docs.map((d) => {
      const data = d.data()
      return {
        type: (data.type === 'income' || data.type === 'transfer'
          ? data.type
          : 'expense') as TransactionType,
        amount: Number(data.amount ?? 0),
        categoryId: typeof data.category_id === 'string' ? data.category_id : null,
        transactionDate: parseFirestoreDate(data.transaction_date) ?? start,
      }
    })

    const computed = computeAggregatesFromTransactions(txs).get(periodKey)

    await runTransaction(db, async (tx) => {
      const freshSnap = await tx.get(aggRef)
      if (freshSnap.exists()) return

      tx.set(aggRef, {
        user_id: userId,
        period_key: periodKey,
        year: period.year,
        month: period.month,
        total_income: computed?.totalIncome ?? 0,
        total_expense: computed?.totalExpense ?? 0,
        net_cashflow: computed?.netCashflow ?? 0,
        tx_count: computed?.txCount ?? 0,
        category_expense_totals: computed?.categoryExpenseTotals ?? {},
        category_income_totals: computed?.categoryIncomeTotals ?? {},
        updated_at: serverTimestamp(),
      })
    })

    knownAggregatePeriods.add(cacheId)
  })().finally(() => {
    inFlightAggregateSeeds.delete(cacheId)
  })

  inFlightAggregateSeeds.set(cacheId, task)
  await task
}

export async function backfillMissingMonthlyAggregates(params: {
  userId: string
  periods: MonthPeriod[]
  existingKeys: Set<string>
  transactions: Pick<TransactionItem, 'type' | 'amount' | 'categoryId' | 'transactionDate'>[]
}): Promise<void> {
  const missing = params.periods.filter((p) => !params.existingKeys.has(formatPeriodKey(p)))
  if (missing.length === 0) return

  const buckets = computeAggregatesFromTransactions(params.transactions)
  await Promise.all(
    missing.map(async (period) => {
      const periodKey = formatPeriodKey(period)
      const aggRef = doc(monthlyAggregatesColRef(params.userId), periodKey)
      const agg = buckets.get(periodKey)
      await withTimeout(
        runTransaction(db, async (tx) => {
          const freshSnap = await tx.get(aggRef)
          if (freshSnap.exists()) return
          tx.set(aggRef, {
            user_id: params.userId,
            period_key: periodKey,
            year: period.year,
            month: period.month,
            total_income: agg?.totalIncome ?? 0,
            total_expense: agg?.totalExpense ?? 0,
            net_cashflow: agg?.netCashflow ?? 0,
            tx_count: agg?.txCount ?? 0,
            category_expense_totals: agg?.categoryExpenseTotals ?? {},
            category_income_totals: agg?.categoryIncomeTotals ?? {},
            updated_at: serverTimestamp(),
          })
        }),
      )
      knownAggregatePeriods.add(`${params.userId}::${periodKey}`)
    }),
  )
  invalidateCachePrefix(params.userId, 'aggregates:')
}

export function buildNextMonthlyAggregatePayload(params: {
  userId: string
  period: MonthPeriod
  existingData: DocumentData | undefined
  deltas: AggregateDeltaItem[]
}): Record<string, unknown> {
  const { userId, period, existingData, deltas } = params
  const periodKey = formatPeriodKey(period)

  let totalIncome = Number(existingData?.total_income ?? 0)
  let totalExpense = Number(existingData?.total_expense ?? 0)
  let txCount = Number(existingData?.tx_count ?? 0)

  const expenseCats: Record<string, number> = {
    ...((existingData?.category_expense_totals as Record<string, number> | undefined) ?? {}),
  }
  const incomeCats: Record<string, number> = {
    ...((existingData?.category_income_totals as Record<string, number> | undefined) ?? {}),
  }

  for (const delta of deltas) {
    txCount += delta.multiplier
    const signed = delta.amount * delta.multiplier

    if (delta.type === 'income') {
      totalIncome += signed
      if (delta.categoryId) {
        const nextVal = Math.max(0, Number(incomeCats[delta.categoryId] ?? 0) + signed)
        if (nextVal > 0) {
          incomeCats[delta.categoryId] = nextVal
        } else {
          delete incomeCats[delta.categoryId]
        }
      }
    } else if (delta.type === 'expense') {
      totalExpense += signed
      if (delta.categoryId) {
        const nextVal = Math.max(0, Number(expenseCats[delta.categoryId] ?? 0) + signed)
        if (nextVal > 0) {
          expenseCats[delta.categoryId] = nextVal
        } else {
          delete expenseCats[delta.categoryId]
        }
      }
    }
  }

  const safeIncome = Math.max(0, totalIncome)
  const safeExpense = Math.max(0, totalExpense)

  return {
    user_id: userId,
    period_key: periodKey,
    year: period.year,
    month: period.month,
    total_income: safeIncome,
    total_expense: safeExpense,
    net_cashflow: safeIncome - safeExpense,
    tx_count: Math.max(0, txCount),
    category_expense_totals: expenseCats,
    category_income_totals: incomeCats,
    updated_at: serverTimestamp(),
  }
}

export async function fetchMonthlyAggregatesForPeriods(
  userId: string,
  periods: MonthPeriod[],
): Promise<Map<string, MonthlyAggregateDoc>> {
  const uniquePeriods = new Map<string, MonthPeriod>()
  for (const p of periods) {
    uniquePeriods.set(formatPeriodKey(p), p)
  }

  const loaded = await Promise.all(
    Array.from(uniquePeriods.entries()).map(async ([periodKey]) => {
      const docItem = await getOrLoadCached<MonthlyAggregateDoc | null>(
        userId,
        `aggregates:${periodKey}`,
        async () => {
          const snap = await withTimeout(getDoc(doc(monthlyAggregatesColRef(userId), periodKey)))
          return snap.exists() ? mapMonthlyAggregateDoc(snap) : null
        },
      )
      return [periodKey, docItem] as const
    }),
  )

  const result = new Map<string, MonthlyAggregateDoc>()
  for (const [periodKey, item] of loaded) {
    if (item) result.set(periodKey, item)
  }
  return result
}

export function computeAggregatesFromTransactions(
  transactions: Pick<TransactionItem, 'type' | 'amount' | 'categoryId' | 'transactionDate'>[],
  timeZone?: string,
): Map<string, Omit<MonthlyAggregateDoc, 'updatedAt'>> {
  const buckets = new Map<string, Omit<MonthlyAggregateDoc, 'updatedAt'>>()

  for (const tx of transactions) {
    const period = getPeriodFromDate(tx.transactionDate, timeZone)
    const periodKey = formatPeriodKey(period)
    let agg = buckets.get(periodKey)
    if (!agg) {
      agg = {
        periodKey,
        year: period.year,
        month: period.month,
        totalIncome: 0,
        totalExpense: 0,
        netCashflow: 0,
        txCount: 0,
        categoryExpenseTotals: {},
        categoryIncomeTotals: {},
      }
      buckets.set(periodKey, agg)
    }

    agg.txCount += 1
    if (tx.type === 'income') {
      agg.totalIncome += tx.amount
      if (tx.categoryId) {
        agg.categoryIncomeTotals[tx.categoryId] =
          (agg.categoryIncomeTotals[tx.categoryId] ?? 0) + tx.amount
      }
    } else if (tx.type === 'expense') {
      agg.totalExpense += tx.amount
      if (tx.categoryId) {
        agg.categoryExpenseTotals[tx.categoryId] =
          (agg.categoryExpenseTotals[tx.categoryId] ?? 0) + tx.amount
      }
    }
    agg.netCashflow = agg.totalIncome - agg.totalExpense
  }

  return buckets
}
