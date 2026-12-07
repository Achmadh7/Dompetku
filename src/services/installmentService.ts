import {
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
} from 'firebase/firestore'
import { db } from '../lib/firebase'
import { getNextMonthPeriod } from '../lib/formatters'
import {
  formatPeriodKey,
  getDatePartsInTimezone,
  getDaysInMonth,
  getPeriodFromDate,
  zonedMidnightToUtcDate,
} from '../lib/timezone'
import {
  DompetkuError,
  type InstallmentFrequency,
  type InstallmentInput,
  type InstallmentItem,
  type InstallmentStatus,
} from '../types/dompetku'
import { getOrLoadCached, invalidateCachePrefix } from './dataStore'
import {
  MAX_MONETARY_AMOUNT,
  categoriesColRef,
  installmentsColRef,
  mapFirebaseError,
  mapInstallmentDoc,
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

export function advanceInstallmentDate(
  date: Date,
  frequency: InstallmentFrequency,
  timeZone?: string,
): Date {
  if (frequency === 'weekly') {
    return new Date(date.getTime() + 7 * 24 * 60 * 60 * 1000)
  }
  const parts = getDatePartsInTimezone(date, timeZone)
  const nextPeriod = getNextMonthPeriod({ year: parts.year, month: parts.month })
  const lastDay = getDaysInMonth(nextPeriod)
  const midnight = zonedMidnightToUtcDate(
    nextPeriod.year,
    nextPeriod.month,
    Math.min(parts.day, lastDay),
    timeZone,
  )
  return new Date(
    midnight.getTime() + ((parts.hour * 60 + parts.minute) * 60 + parts.second) * 1000,
  )
}

export async function fetchInstallments(): Promise<InstallmentItem[]> {
  try {
    const userId = requireUserId()
    return await getOrLoadCached(userId, 'installments:all', async () => {
      const snap = await withTimeout(getDocs(installmentsColRef(userId)))
      return snap.docs
        .map((d) => mapInstallmentDoc(d, userId))
        .sort((a, b) => {
          if (a.status !== b.status) return a.status === 'active' ? -1 : 1
          return a.nextDueDate.getTime() - b.nextDueDate.getTime()
        })
    })
  } catch (error) {
    throw mapFirebaseError(error)
  }
}

export async function createInstallment(input: InstallmentInput): Promise<InstallmentItem> {
  try {
    const userId = requireUserId()
    const title = input.title.trim()
    if (!title || title.length > 80) {
      throw new DompetkuError('Nama cicilan harus 1 sampai 80 karakter.')
    }
    if (
      !Number.isFinite(input.installmentAmount) ||
      input.installmentAmount <= 0 ||
      input.installmentAmount > MAX_MONETARY_AMOUNT
    ) {
      throw new DompetkuError('Nominal cicilan harus lebih dari Rp 0.')
    }
    const totalTenor = Math.max(1, Math.min(360, Math.round(input.totalTenor)))
    const paidCount = Math.max(0, Math.min(totalTenor, Math.round(input.paidCount ?? 0)))
    const status: InstallmentStatus = paidCount >= totalTenor ? 'completed' : 'active'
    const ref = doc(installmentsColRef(userId))

    await withTimeout(
      setDoc(ref, {
        user_id: userId,
        title,
        installment_amount: input.installmentAmount,
        total_tenor: totalTenor,
        paid_count: paidCount,
        frequency: input.frequency,
        wallet_id: input.walletId,
        category_id: input.categoryId,
        next_due_date: Timestamp.fromDate(input.nextDueDate),
        status,
        note: input.note?.trim().slice(0, 280) || null,
        created_at: serverTimestamp(),
        updated_at: serverTimestamp(),
      }),
    )

    invalidateCachePrefix(userId, 'installments:')
    const saved = await withTimeout(getDoc(ref))
    return mapInstallmentDoc(saved, userId)
  } catch (error) {
    throw mapFirebaseError(error)
  }
}

export async function payInstallment(params: {
  installmentId: string
  amount: number
  walletId: string
  categoryId: string
  date?: Date
  note?: string
}): Promise<InstallmentItem> {
  try {
    const userId = requireUserId()
    if (!Number.isFinite(params.amount) || params.amount <= 0 || params.amount > MAX_MONETARY_AMOUNT) {
      throw new DompetkuError('Nominal cicilan harus lebih dari Rp 0.')
    }

    const payDate = params.date ?? new Date()
    const instRef = doc(installmentsColRef(userId), params.installmentId)
    const walletRef = doc(walletsColRef(userId), params.walletId)
    const catRef = doc(categoriesColRef(userId), params.categoryId)
    const txId = generateClientRequestId()
    const txRef = doc(transactionsColRef(userId), txId)
    const period = getPeriodFromDate(payDate)
    const aggRef = doc(monthlyAggregatesColRef(userId), formatPeriodKey(period))
    await ensureMonthlyAggregateSeededForPeriod(userId, period)

    const updated = await runTransaction(db, async (tx) => {
      const [instSnap, walletSnap, catSnap, aggSnap] = await Promise.all([
        tx.get(instRef),
        tx.get(walletRef),
        tx.get(catRef),
        tx.get(aggRef),
      ])

      const instData = instSnap.data()
      if (!instSnap.exists() || !instData) {
        throw new DompetkuError('Data cicilan tidak ditemukan.')
      }
      const walletData = walletSnap.data()
      if (!walletSnap.exists() || !walletData || walletData.is_archived) {
        throw new DompetkuError('Dompet pembayar tidak valid atau sudah diarsipkan.')
      }
      const catData = catSnap.data()
      if (!catSnap.exists() || !catData || catData.type !== 'expense') {
        throw new DompetkuError('Kategori cicilan harus berupa kategori pengeluaran.')
      }

      const totalTenor = Math.max(1, Math.round(Number(instData.total_tenor ?? 1)))
      const currentPaid = Math.max(0, Math.round(Number(instData.paid_count ?? 0)))
      if (currentPaid >= totalTenor || instData.status === 'completed') {
        throw new DompetkuError('Cicilan ini sudah lunas.')
      }

      const nextPaid = Math.min(totalTenor, currentPaid + 1)
      const nextStatus: InstallmentStatus = nextPaid >= totalTenor ? 'completed' : 'active'
      const freq: InstallmentFrequency = instData.frequency === 'weekly' ? 'weekly' : 'monthly'
      const mapped = mapInstallmentDoc(instSnap, userId)
      const nextDueDate =
        nextStatus === 'completed'
          ? mapped.nextDueDate
          : advanceInstallmentDate(mapped.nextDueDate, freq)

      const walletBalance = Number(walletData.current_balance ?? 0)
      const title = String(instData.title ?? 'Cicilan')
      const defaultNote = `Cicilan ke-${nextPaid}/${totalTenor}: ${title}`

      tx.update(instRef, {
        paid_count: nextPaid,
        status: nextStatus,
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
        installment_id: params.installmentId,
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
        paidCount: nextPaid,
        remainingCount: Math.max(0, totalTenor - nextPaid),
        remainingAmount: Math.max(0, totalTenor - nextPaid) * mapped.installmentAmount,
        nextDueDate,
        status: nextStatus,
        updatedAt: new Date(),
      }
    })

    invalidateCachePrefix(userId, 'installments:')
    invalidateCachePrefix(userId, 'wallets')
    invalidateCachePrefix(userId, 'tx:')
    invalidateCachePrefix(userId, 'aggregates:')
    invalidateCachePrefix(userId, 'budgets')
    return updated
  } catch (error) {
    throw mapFirebaseError(error)
  }
}

export async function deleteInstallment(id: string): Promise<void> {
  try {
    const userId = requireUserId()
    await withTimeout(deleteDoc(doc(installmentsColRef(userId), id)))
    invalidateCachePrefix(userId, 'installments:')
  } catch (error) {
    throw mapFirebaseError(error)
  }
}

