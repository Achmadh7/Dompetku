import {
  doc,
  getDoc,
  getDocs,
  query,
  runTransaction,
  serverTimestamp,
  Timestamp,
  where,
  writeBatch,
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
  mapFirebaseError,
  mapMonthlyAggregateDoc,
  monthlyAggregatesColRef,
  parseFirestoreDate,
  requireUserId,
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
  const batch = writeBatch(db)
  for (const period of missing) {
    const periodKey = formatPeriodKey(period)
    const agg = buckets.get(periodKey)
    batch.set(doc(monthlyAggregatesColRef(params.userId), periodKey), {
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
  }
  await withTimeout(batch.commit())
  for (const period of missing) {
    knownAggregatePeriods.add(`${params.userId}::${formatPeriodKey(period)}`)
  }
  invalidateCachePrefix(params.userId, 'aggregates')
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
  const keys = periods.map(formatPeriodKey)
  const cacheKey = `aggregates:${keys.join(',')}`

  return getOrLoadCached(userId, cacheKey, async () => {
    const snaps = await withTimeout(
      Promise.all(periods.map((p) => getDoc(doc(monthlyAggregatesColRef(userId), formatPeriodKey(p))))),
    )

    const result = new Map<string, MonthlyAggregateDoc>()
    for (const snap of snaps) {
      if (snap.exists()) {
        const mapped = mapMonthlyAggregateDoc(snap)
        result.set(mapped.periodKey, mapped)
      }
    }
    return result
  })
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

export async function rebuildMonthlyAggregates(): Promise<number> {
  try {
    const userId = requireUserId()
    const [txSnap, existingAggSnap] = await Promise.all([
      withTimeout(getDocs(transactionsColRef(userId))),
      withTimeout(getDocs(monthlyAggregatesColRef(userId))),
    ])

    const transactions = txSnap.docs.map((d) => {
      const data = d.data()
      return {
        type: (data.type === 'income' || data.type === 'transfer'
          ? data.type
          : 'expense') as TransactionType,
        amount: Number(data.amount ?? 0),
        categoryId: typeof data.category_id === 'string' ? data.category_id : null,
        transactionDate: parseFirestoreDate(data.transaction_date) ?? new Date(),
      }
    })

    const computed = computeAggregatesFromTransactions(transactions)
    const allOps: Array<{ kind: 'delete' | 'set'; ref: ReturnType<typeof doc>; data?: Record<string, unknown> }> = []

    // Remove stale aggregate docs whose transactions were all deleted
    for (const oldDoc of existingAggSnap.docs) {
      if (!computed.has(oldDoc.id)) {
        allOps.push({ kind: 'delete', ref: oldDoc.ref })
      }
    }

    for (const [periodKey, agg] of computed.entries()) {
      allOps.push({
        kind: 'set',
        ref: doc(monthlyAggregatesColRef(userId), periodKey),
        data: {
          user_id: userId,
          period_key: periodKey,
          year: agg.year,
          month: agg.month,
          total_income: agg.totalIncome,
          total_expense: agg.totalExpense,
          net_cashflow: agg.netCashflow,
          tx_count: agg.txCount,
          category_expense_totals: agg.categoryExpenseTotals,
          category_income_totals: agg.categoryIncomeTotals,
          updated_at: serverTimestamp(),
        },
      })
    }

    for (let i = 0; i < allOps.length; i += 400) {
      const batch = writeBatch(db)
      for (const op of allOps.slice(i, i + 400)) {
        if (op.kind === 'delete') {
          batch.delete(op.ref)
        } else if (op.data) {
          batch.set(op.ref, op.data)
        }
      }
      await withTimeout(batch.commit())
    }

    clearKnownAggregatePeriods()
    for (const periodKey of computed.keys()) {
      knownAggregatePeriods.add(`${userId}::${periodKey}`)
    }
    invalidateCachePrefix(userId, 'aggregates')
    return computed.size
  } catch (error) {
    throw mapFirebaseError(error)
  }
}
