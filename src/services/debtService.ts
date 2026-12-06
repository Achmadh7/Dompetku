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
import { formatPeriodKey, getPeriodFromDate } from '../lib/timezone'
import {
  DompetkuError,
  type DebtInput,
  type DebtItem,
  type DebtStatus,
  type NetWorthMetrics,
  type Wallet,
} from '../types/dompetku'
import { invalidateCachePrefix } from './dataStore'
import {
  MAX_MONETARY_AMOUNT,
  categoriesColRef,
  debtsColRef,
  mapDebtDoc,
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

export function deriveDebtStatus(totalAmount: number, paidAmount: number): DebtStatus {
  if (paidAmount >= totalAmount - 0.009) return 'settled'
  if (paidAmount > 0) return 'partial'
  return 'open'
}

export function computeNetWorthMetrics(params: {
  wallets: Wallet[]
  debts: DebtItem[]
  monthlyIncome: number
  monthlyExpense: number
}): NetWorthMetrics {
  const totalAssets = params.wallets
    .filter((w) => !w.isArchived)
    .reduce((sum, w) => sum + w.currentBalance, 0)

  let totalReceivables = 0
  let totalLiabilities = 0
  for (const debt of params.debts) {
    if (debt.status === 'settled' || debt.remainingAmount <= 0) continue
    if (debt.type === 'receivable') {
      totalReceivables += debt.remainingAmount
    } else {
      totalLiabilities += debt.remainingAmount
    }
  }

  const netWorth = totalAssets + totalReceivables - totalLiabilities
  const savingsRatePct =
    params.monthlyIncome > 0
      ? ((params.monthlyIncome - params.monthlyExpense) / params.monthlyIncome) * 100
      : null

  return {
    totalAssets,
    totalReceivables,
    totalLiabilities,
    netWorth,
    savingsRatePct,
  }
}

export async function fetchDebts(): Promise<DebtItem[]> {
  try {
    const userId = requireUserId()
    const snap = await withTimeout(getDocs(debtsColRef(userId)))
    return snap.docs
      .map((d) => mapDebtDoc(d, userId))
      .sort((a, b) => {
        if (a.status === 'settled' && b.status !== 'settled') return 1
        if (a.status !== 'settled' && b.status === 'settled') return -1
        const dueA = a.dueDate?.getTime() ?? Number.MAX_SAFE_INTEGER
        const dueB = b.dueDate?.getTime() ?? Number.MAX_SAFE_INTEGER
        return dueA - dueB
      })
  } catch (error) {
    throw mapFirebaseError(error)
  }
}

export async function createDebt(input: DebtInput): Promise<DebtItem> {
  try {
    const userId = requireUserId()
    const counterparty = input.counterparty.trim()
    if (!counterparty || counterparty.length > 80) {
      throw new DompetkuError('Nama pihak utang/piutang harus 1–80 karakter.')
    }
    if (
      !Number.isFinite(input.totalAmount) ||
      input.totalAmount <= 0 ||
      input.totalAmount > MAX_MONETARY_AMOUNT
    ) {
      throw new DompetkuError('Nominal utang/piutang harus lebih dari Rp 0.')
    }

    const paidAmount = Math.min(input.totalAmount, Math.max(0, input.paidAmount ?? 0))
    const status = deriveDebtStatus(input.totalAmount, paidAmount)
    const ref = doc(debtsColRef(userId))

    await withTimeout(
      setDoc(ref, {
        user_id: userId,
        type: input.type,
        counterparty,
        total_amount: input.totalAmount,
        paid_amount: paidAmount,
        due_date: input.dueDate ? Timestamp.fromDate(input.dueDate) : null,
        status,
        note: input.note?.trim().slice(0, 280) || null,
        created_at: serverTimestamp(),
        updated_at: serverTimestamp(),
      }),
    )

    const saved = await withTimeout(getDoc(ref))
    return mapDebtDoc(saved, userId)
  } catch (error) {
    throw mapFirebaseError(error)
  }
}

export async function recordDebtPayment(params: {
  debtId: string
  amount: number
  walletId: string
  categoryId: string
  date?: Date
  note?: string
}): Promise<DebtItem> {
  try {
    const userId = requireUserId()
    if (!Number.isFinite(params.amount) || params.amount <= 0 || params.amount > MAX_MONETARY_AMOUNT) {
      throw new DompetkuError('Nominal pembayaran harus lebih dari Rp 0.')
    }

    const payDate = params.date ?? new Date()
    const debtRef = doc(debtsColRef(userId), params.debtId)
    const walletRef = doc(walletsColRef(userId), params.walletId)
    const catRef = doc(categoriesColRef(userId), params.categoryId)
    const txId = generateClientRequestId()
    const txRef = doc(transactionsColRef(userId), txId)
    const period = getPeriodFromDate(payDate)
    const aggRef = doc(monthlyAggregatesColRef(userId), formatPeriodKey(period))
    await ensureMonthlyAggregateSeededForPeriod(userId, period)

    const updated = await runTransaction(db, async (tx) => {
      const [debtSnap, walletSnap, catSnap, aggSnap] = await Promise.all([
        tx.get(debtRef),
        tx.get(walletRef),
        tx.get(catRef),
        tx.get(aggRef),
      ])

      const debtData = debtSnap.data()
      if (!debtSnap.exists() || !debtData) {
        throw new DompetkuError('Data utang/piutang tidak ditemukan.')
      }
      const walletData = walletSnap.data()
      if (!walletSnap.exists() || !walletData || walletData.is_archived) {
        throw new DompetkuError('Dompet pembayaran tidak valid atau sudah diarsipkan.')
      }
      const catData = catSnap.data()
      const debtType = debtData.type === 'receivable' ? 'receivable' : 'payable'
      const txType: 'income' | 'expense' = debtType === 'receivable' ? 'income' : 'expense'
      if (!catSnap.exists() || !catData || catData.type !== txType) {
        throw new DompetkuError('Kategori pembayaran tidak sesuai jenis utang/piutang.')
      }

      const totalAmount = Number(debtData.total_amount ?? 0)
      const currentPaid = Number(debtData.paid_amount ?? 0)
      const remaining = Math.max(0, totalAmount - currentPaid)
      if (remaining <= 0) {
        throw new DompetkuError('Catatan utang/piutang ini sudah lunas.')
      }
      if (params.amount > remaining + 0.009) {
        throw new DompetkuError('Nominal pembayaran melebihi sisa utang/piutang.')
      }

      const nextPaid = Math.min(totalAmount, currentPaid + params.amount)
      const nextStatus = deriveDebtStatus(totalAmount, nextPaid)

      const walletBalance = Number(walletData.current_balance ?? 0)
      const balanceDelta = txType === 'income' ? params.amount : -params.amount
      const counterparty = String(debtData.counterparty ?? '')
      const defaultNote =
        debtType === 'receivable'
          ? `Pembayaran piutang dari ${counterparty}`
          : `Pembayaran utang ke ${counterparty}`

      tx.update(debtRef, {
        paid_amount: nextPaid,
        status: nextStatus,
        updated_at: serverTimestamp(),
      })

      tx.update(walletRef, {
        current_balance: walletBalance + balanceDelta,
        updated_at: serverTimestamp(),
      })

      tx.set(txRef, {
        user_id: userId,
        wallet_id: params.walletId,
        destination_wallet_id: null,
        category_id: params.categoryId,
        type: txType,
        amount: params.amount,
        transaction_date: Timestamp.fromDate(payDate),
        note: (params.note?.trim() || defaultNote).slice(0, 280),
        debt_id: params.debtId,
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
              type: txType,
              amount: params.amount,
              categoryId: params.categoryId,
              multiplier: 1,
            },
          ],
        }),
      )

      const mapped = mapDebtDoc(debtSnap, userId)
      return {
        ...mapped,
        paidAmount: nextPaid,
        remainingAmount: Math.max(0, totalAmount - nextPaid),
        status: nextStatus,
        updatedAt: new Date(),
      }
    })

    invalidateCachePrefix(userId, 'wallets')
    invalidateCachePrefix(userId, 'tx:')
    invalidateCachePrefix(userId, 'aggregates:')
    invalidateCachePrefix(userId, 'budgets')
    return updated
  } catch (error) {
    throw mapFirebaseError(error)
  }
}

export async function deleteDebt(id: string): Promise<void> {
  try {
    const userId = requireUserId()
    await withTimeout(deleteDoc(doc(debtsColRef(userId), id)))
  } catch (error) {
    throw mapFirebaseError(error)
  }
}
