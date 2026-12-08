import {
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
} from 'firebase/firestore'
import { db } from '../lib/firebase'
import { getNextMonthPeriod } from '../lib/formatters'
import {
  formatPeriodKey,
  getDaysInMonth,
  getPeriodFromDate,
  zonedMidnightToUtcDate,
} from '../lib/timezone'
import { DompetkuError, type BillInput, type BillItem } from '../types/dompetku'
import { getOrLoadCached, invalidateCachePrefix } from './dataStore'
import {
  MAX_MONETARY_AMOUNT,
  billsColRef,
  categoriesColRef,
  mapBillDoc,
  mapFirebaseError,
  monthlyAggregatesColRef,
  requireUserId,
  transactionsColRef,
  walletsColRef,
  withTimeout,
} from './firestoreHelpers'
import {
  buildNextMonthlyAggregatePayload,
  ensureMonthlyAggregateSeededForPeriod,
} from './monthlyAggregateService'
import { generateClientRequestId } from './outboxService'

export function buildMonthlyDueDate(
  year: number,
  month: number,
  dueDay: number,
  timeZone?: string,
): Date {
  const safeDay = Math.max(1, Math.min(31, Math.round(dueDay)))
  const lastDay = getDaysInMonth({ year, month })
  const midnight = zonedMidnightToUtcDate(year, month, Math.min(safeDay, lastDay), timeZone)
  return new Date(midnight.getTime() + 9 * 60 * 60 * 1000)
}

export function computeInitialBillDueDate(
  dueDay: number,
  paidThisMonth = false,
  now = new Date(),
): Date {
  const currentPeriod = getPeriodFromDate(now)
  const target = paidThisMonth ? getNextMonthPeriod(currentPeriod) : currentPeriod
  return buildMonthlyDueDate(target.year, target.month, dueDay)
}

/**
 * Advances to next month preserving original dueDay (e.g. 31st stays 31st in March after Feb 28).
 */
export function advanceBillDueDate(dueDate: Date, dueDay: number): Date {
  const currentPeriod = getPeriodFromDate(dueDate)
  const next = getNextMonthPeriod(currentPeriod)
  return buildMonthlyDueDate(next.year, next.month, dueDay)
}

function validateBillInput(input: BillInput): {
  title: string
  amount: number
  dueDay: number
  note: string | null
} {
  const title = input.title.trim()
  if (!title || title.length > 80) {
    throw new DompetkuError('Nama tagihan harus 1 sampai 80 karakter.')
  }
  if (
    !Number.isFinite(input.amount) ||
    input.amount <= 0 ||
    input.amount > MAX_MONETARY_AMOUNT
  ) {
    throw new DompetkuError('Nominal tagihan harus lebih dari Rp 0.')
  }
  const dueDay = Math.round(input.dueDay)
  if (!Number.isInteger(dueDay) || dueDay < 1 || dueDay > 31) {
    throw new DompetkuError('Tanggal jatuh tempo harus antara tanggal 1 sampai 31.')
  }
  return {
    title,
    amount: input.amount,
    dueDay,
    note: input.note?.trim().slice(0, 280) || null,
  }
}

export async function fetchBills(): Promise<BillItem[]> {
  try {
    const userId = requireUserId()
    return await getOrLoadCached(userId, 'bills:all', async () => {
      const snap = await withTimeout(getDocs(billsColRef(userId)))
      return snap.docs
        .map((d) => mapBillDoc(d, userId))
        .sort((a, b) => {
          if (a.isActive !== b.isActive) return a.isActive ? -1 : 1
          return a.dueDay - b.dueDay || a.title.localeCompare(b.title, 'id')
        })
    })
  } catch (error) {
    throw mapFirebaseError(error)
  }
}

export async function createBill(input: BillInput): Promise<BillItem> {
  try {
    const userId = requireUserId()
    const { title, amount, dueDay, note } = validateBillInput(input)
    const now = new Date()
    const paidThisMonth = Boolean(input.paidThisMonth)
    const nextDueDate = computeInitialBillDueDate(dueDay, paidThisMonth, now)
    const ref = doc(billsColRef(userId))

    await withTimeout(
      setDoc(ref, {
        user_id: userId,
        title,
        amount,
        due_day: dueDay,
        wallet_id: input.walletId,
        category_id: input.categoryId,
        next_due_date: Timestamp.fromDate(nextDueDate),
        last_paid_at: paidThisMonth ? Timestamp.fromDate(now) : null,
        last_paid_period: paidThisMonth ? formatPeriodKey(getPeriodFromDate(now)) : null,
        is_active: input.isActive ?? true,
        note,
        created_at: serverTimestamp(),
        updated_at: serverTimestamp(),
      }),
    )

    invalidateCachePrefix(userId, 'bills:')
    const saved = await withTimeout(getDoc(ref))
    return mapBillDoc(saved, userId)
  } catch (error) {
    throw mapFirebaseError(error)
  }
}

export async function updateBill(id: string, input: BillInput): Promise<BillItem> {
  try {
    const userId = requireUserId()
    const { title, amount, dueDay, note } = validateBillInput(input)
    const ref = doc(billsColRef(userId), id)
    const existingSnap = await withTimeout(getDoc(ref))
    if (!existingSnap.exists()) {
      throw new DompetkuError('Data tagihan tidak ditemukan.')
    }
    const existing = mapBillDoc(existingSnap, userId)
    const duePeriod = getPeriodFromDate(existing.nextDueDate)
    const nextDueDate =
      dueDay !== existing.dueDay
        ? buildMonthlyDueDate(duePeriod.year, duePeriod.month, dueDay)
        : existing.nextDueDate

    await withTimeout(
      updateDoc(ref, {
        title,
        amount,
        due_day: dueDay,
        wallet_id: input.walletId,
        category_id: input.categoryId,
        next_due_date: Timestamp.fromDate(nextDueDate),
        is_active: input.isActive ?? existing.isActive,
        note,
        updated_at: serverTimestamp(),
      }),
    )

    invalidateCachePrefix(userId, 'bills:')
    const updated = await withTimeout(getDoc(ref))
    return mapBillDoc(updated, userId)
  } catch (error) {
    throw mapFirebaseError(error)
  }
}

export async function payBill(params: {
  billId: string
  amount: number
  walletId: string
  categoryId: string
  date?: Date
  note?: string
}): Promise<BillItem> {
  try {
    const userId = requireUserId()
    if (!Number.isFinite(params.amount) || params.amount <= 0 || params.amount > MAX_MONETARY_AMOUNT) {
      throw new DompetkuError('Nominal pembayaran harus lebih dari Rp 0.')
    }

    const payDate = params.date ?? new Date()
    const billRef = doc(billsColRef(userId), params.billId)
    const walletRef = doc(walletsColRef(userId), params.walletId)
    const catRef = doc(categoriesColRef(userId), params.categoryId)
    const txId = generateClientRequestId()
    const txRef = doc(transactionsColRef(userId), txId)
    const period = getPeriodFromDate(payDate)
    const paidPeriod = formatPeriodKey(period)
    const aggRef = doc(monthlyAggregatesColRef(userId), paidPeriod)
    await ensureMonthlyAggregateSeededForPeriod(userId, period)

    const updated = await runTransaction(db, async (tx) => {
      const [billSnap, walletSnap, catSnap, aggSnap] = await Promise.all([
        tx.get(billRef),
        tx.get(walletRef),
        tx.get(catRef),
        tx.get(aggRef),
      ])

      const billData = billSnap.data()
      if (!billSnap.exists() || !billData) {
        throw new DompetkuError('Data tagihan tidak ditemukan.')
      }
      const walletData = walletSnap.data()
      if (!walletSnap.exists() || !walletData || walletData.is_archived) {
        throw new DompetkuError('Dompet pembayar tidak valid atau sudah diarsipkan.')
      }
      const catData = catSnap.data()
      if (!catSnap.exists() || !catData || catData.type !== 'expense') {
        throw new DompetkuError('Kategori tagihan harus berupa kategori pengeluaran.')
      }

      const mapped = mapBillDoc(billSnap, userId)
      const currentDuePeriod = getPeriodFromDate(mapped.nextDueDate)
      const currentDueKey = formatPeriodKey(currentDuePeriod)
      const isOlderThanLastPaid = Boolean(mapped.lastPaidPeriod && paidPeriod < mapped.lastPaidPeriod)
      let nextDueDate = mapped.nextDueDate
      if (!isOlderThanLastPaid && mapped.lastPaidPeriod !== paidPeriod && paidPeriod >= currentDueKey) {
        const nextPeriod = getNextMonthPeriod(period)
        nextDueDate = buildMonthlyDueDate(nextPeriod.year, nextPeriod.month, mapped.dueDay)
      }
      const nextLastPaidAt = isOlderThanLastPaid ? mapped.lastPaidAt : payDate
      const nextLastPaidPeriod = isOlderThanLastPaid ? mapped.lastPaidPeriod : paidPeriod
      const walletBalance = Number(walletData.current_balance ?? 0)
      const defaultNote = `Tagihan ${mapped.title} (${paidPeriod})`

      tx.update(billRef, {
        last_paid_at: nextLastPaidAt ? Timestamp.fromDate(nextLastPaidAt) : null,
        last_paid_period: nextLastPaidPeriod,
        next_due_date: Timestamp.fromDate(nextDueDate),
        updated_at: serverTimestamp(),
      })

      tx.update(walletRef, {
        current_balance: walletBalance - params.amount,
        updated_at: serverTimestamp(),
      })

      tx.set(txRef, {
        user_id: userId,
        wallet_id: params.walletId,
        destination_wallet_id: null,
        category_id: params.categoryId,
        type: 'expense',
        amount: params.amount,
        transaction_date: Timestamp.fromDate(payDate),
        note: (params.note?.trim() || defaultNote).slice(0, 280),
        bill_id: params.billId,
        client_request_id: txId,
        created_at: serverTimestamp(),
        updated_at: serverTimestamp(),
      })

      tx.set(
        aggRef,
        buildNextMonthlyAggregatePayload({
          userId,
          period,
          existingData: aggSnap.exists() ? aggSnap.data() : undefined,
          deltas: [
            {
              period,
              type: 'expense',
              amount: params.amount,
              categoryId: params.categoryId,
              multiplier: 1,
            },
          ],
        }),
      )

      return {
        ...mapped,
        lastPaidAt: nextLastPaidAt,
        lastPaidPeriod: nextLastPaidPeriod,
        nextDueDate,
        updatedAt: new Date(),
      }
    })

    invalidateCachePrefix(userId, 'bills:')
    invalidateCachePrefix(userId, 'wallets')
    invalidateCachePrefix(userId, 'tx:')
    invalidateCachePrefix(userId, 'aggregates:')
    invalidateCachePrefix(userId, 'budgets')
    return updated
  } catch (error) {
    throw mapFirebaseError(error)
  }
}

export async function deleteBill(id: string): Promise<void> {
  try {
    const userId = requireUserId()
    await withTimeout(deleteDoc(doc(billsColRef(userId), id)))
    invalidateCachePrefix(userId, 'bills:')
  } catch (error) {
    throw mapFirebaseError(error)
  }
}
