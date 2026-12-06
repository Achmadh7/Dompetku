import {
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
} from 'firebase/firestore'
import { formatDateKeyInTimezone } from '../lib/timezone'
import {
  DompetkuError,
  type RecurringFrequency,
  type RecurringRule,
  type RecurringRuleInput,
  type TransactionTemplate,
  type TransactionTemplateInput,
} from '../types/dompetku'
import {
  MAX_MONETARY_AMOUNT,
  mapFirebaseError,
  mapRecurringRuleDoc,
  mapTxTemplateDoc,
  recurringRulesColRef,
  requireUserId,
  txTemplatesColRef,
  withTimeout,
} from './firestoreHelpers'
import { createTransaction } from './transactionService'

/**
 * Deterministic Firestore document ID for recurring transaction instances.
 * Prevents duplicate entries when Phone and Web sync simultaneously.
 */
export function buildRecurringTransactionId(
  ruleId: string,
  occurrenceDate: Date,
  timeZone?: string,
): string {
  const dateKey = formatDateKeyInTimezone(occurrenceDate, timeZone)
  return `rec_${ruleId}_${dateKey}`
}

export function advanceRecurringDate(
  date: Date,
  frequency: RecurringFrequency,
  interval = 1,
): Date {
  const step = Math.max(1, Math.round(interval))
  const next = new Date(date.getTime())

  switch (frequency) {
    case 'daily':
      next.setDate(next.getDate() + step)
      break
    case 'weekly':
      next.setDate(next.getDate() + step * 7)
      break
    case 'monthly': {
      const targetDay = next.getDate()
      next.setDate(1)
      next.setMonth(next.getMonth() + step)
      const lastDay = new Date(next.getFullYear(), next.getMonth() + 1, 0).getDate()
      next.setDate(Math.min(targetDay, lastDay))
      break
    }
    case 'yearly': {
      const targetDay = next.getDate()
      const targetMonth = next.getMonth()
      next.setDate(1)
      next.setFullYear(next.getFullYear() + step)
      next.setMonth(targetMonth)
      const lastDay = new Date(next.getFullYear(), targetMonth + 1, 0).getDate()
      next.setDate(Math.min(targetDay, lastDay))
      break
    }
  }

  return next
}

export function computeDueOccurrences(
  rule: Pick<RecurringRule, 'nextRunDate' | 'endDate' | 'frequency' | 'interval' | 'isActive'>,
  now = new Date(),
  maxCatchUp = 24,
): { dueDates: Date[]; nextRunDate: Date } {
  if (!rule.isActive) {
    return { dueDates: [], nextRunDate: rule.nextRunDate }
  }

  const dueDates: Date[] = []
  let cursor = new Date(rule.nextRunDate.getTime())

  while (cursor.getTime() <= now.getTime() && dueDates.length < maxCatchUp) {
    if (rule.endDate && cursor.getTime() > rule.endDate.getTime()) {
      break
    }
    dueDates.push(new Date(cursor.getTime()))
    cursor = advanceRecurringDate(cursor, rule.frequency, rule.interval)
  }

  return { dueDates, nextRunDate: cursor }
}

export async function fetchRecurringRules(): Promise<RecurringRule[]> {
  try {
    const userId = requireUserId()
    const snap = await withTimeout(getDocs(recurringRulesColRef(userId)))
    return snap.docs
      .map((d) => mapRecurringRuleDoc(d, userId))
      .sort((a, b) => a.nextRunDate.getTime() - b.nextRunDate.getTime())
  } catch (error) {
    throw mapFirebaseError(error)
  }
}

export async function createRecurringRule(input: RecurringRuleInput): Promise<RecurringRule> {
  try {
    const userId = requireUserId()
    const title = input.title.trim()
    if (!title || title.length > 80) {
      throw new DompetkuError('Judul transaksi berulang harus 1–80 karakter.')
    }
    if (!Number.isFinite(input.amount) || input.amount <= 0 || input.amount > MAX_MONETARY_AMOUNT) {
      throw new DompetkuError('Nominal transaksi berulang tidak valid.')
    }
    if (input.type === 'transfer') {
      if (!input.destinationWalletId || input.destinationWalletId === input.walletId) {
        throw new DompetkuError('Transfer berulang harus memilih dompet tujuan yang berbeda.')
      }
    } else if (!input.categoryId) {
      throw new DompetkuError('Transaksi berulang wajib memilih kategori.')
    }

    const ref = doc(recurringRulesColRef(userId))
    await withTimeout(
      setDoc(ref, {
        user_id: userId,
        title,
        type: input.type,
        wallet_id: input.walletId,
        destination_wallet_id: input.type === 'transfer' ? input.destinationWalletId : null,
        category_id: input.type === 'transfer' ? null : input.categoryId,
        amount: input.amount,
        note: input.note?.trim().slice(0, 280) || null,
        frequency: input.frequency,
        interval: Math.max(1, Math.min(365, Math.round(input.interval || 1))),
        next_run_date: Timestamp.fromDate(input.nextRunDate),
        end_date: input.endDate ? Timestamp.fromDate(input.endDate) : null,
        is_active: input.isActive ?? true,
        created_at: serverTimestamp(),
        updated_at: serverTimestamp(),
      }),
    )

    const saved = await withTimeout(getDoc(ref))
    return mapRecurringRuleDoc(saved, userId)
  } catch (error) {
    throw mapFirebaseError(error)
  }
}

export async function toggleRecurringRuleActive(id: string, isActive: boolean): Promise<void> {
  try {
    const userId = requireUserId()
    await withTimeout(
      updateDoc(doc(recurringRulesColRef(userId), id), {
        is_active: isActive,
        updated_at: serverTimestamp(),
      }),
    )
  } catch (error) {
    throw mapFirebaseError(error)
  }
}

export async function deleteRecurringRule(id: string): Promise<void> {
  try {
    const userId = requireUserId()
    await withTimeout(deleteDoc(doc(recurringRulesColRef(userId), id)))
  } catch (error) {
    throw mapFirebaseError(error)
  }
}

export async function materializeDueRecurringTransactions(
  now = new Date(),
): Promise<{ createdCount: number; processedRules: number }> {
  try {
    const userId = requireUserId()
    const rules = await fetchRecurringRules()
    let createdCount = 0
    let processedRules = 0

    for (const rule of rules) {
      const { dueDates, nextRunDate } = computeDueOccurrences(rule, now)
      if (dueDates.length === 0) continue

      for (const occDate of dueDates) {
        const deterministicId = buildRecurringTransactionId(rule.id, occDate)
        await createTransaction({
          walletId: rule.walletId,
          destinationWalletId: rule.destinationWalletId,
          categoryId: rule.categoryId,
          type: rule.type,
          amount: rule.amount,
          transactionDate: occDate,
          note: rule.note ?? rule.title,
          clientRequestId: deterministicId,
          recurringRuleId: rule.id,
        })
        createdCount += 1
      }

      const stillActive = !rule.endDate || nextRunDate.getTime() <= rule.endDate.getTime()
      await withTimeout(
        updateDoc(doc(recurringRulesColRef(userId), rule.id), {
          next_run_date: Timestamp.fromDate(nextRunDate),
          is_active: stillActive,
          updated_at: serverTimestamp(),
        }),
      )
      processedRules += 1
    }

    return { createdCount, processedRules }
  } catch (error) {
    throw mapFirebaseError(error)
  }
}

// --- Quick Transaction Templates ---

export async function fetchTxTemplates(): Promise<TransactionTemplate[]> {
  try {
    const userId = requireUserId()
    const snap = await withTimeout(getDocs(txTemplatesColRef(userId)))
    return snap.docs
      .map((d) => mapTxTemplateDoc(d, userId))
      .sort((a, b) => a.name.localeCompare(b.name, 'id-ID'))
  } catch (error) {
    throw mapFirebaseError(error)
  }
}

export async function createTxTemplate(
  input: TransactionTemplateInput,
): Promise<TransactionTemplate> {
  try {
    const userId = requireUserId()
    const name = input.name.trim()
    if (!name || name.length > 60) {
      throw new DompetkuError('Nama template harus 1–60 karakter.')
    }
    if (!Number.isFinite(input.amount) || input.amount <= 0 || input.amount > MAX_MONETARY_AMOUNT) {
      throw new DompetkuError('Nominal template tidak valid.')
    }
    if (input.type === 'transfer') {
      if (!input.destinationWalletId || input.destinationWalletId === input.walletId) {
        throw new DompetkuError('Template transfer harus memilih dompet tujuan yang berbeda.')
      }
    } else if (!input.categoryId) {
      throw new DompetkuError('Template transaksi wajib memilih kategori.')
    }

    const ref = doc(txTemplatesColRef(userId))
    await withTimeout(
      setDoc(ref, {
        user_id: userId,
        name,
        type: input.type,
        wallet_id: input.walletId,
        destination_wallet_id: input.type === 'transfer' ? input.destinationWalletId : null,
        category_id: input.type === 'transfer' ? null : input.categoryId,
        amount: input.amount,
        note: input.note?.trim().slice(0, 280) || null,
        created_at: serverTimestamp(),
        updated_at: serverTimestamp(),
      }),
    )

    const saved = await withTimeout(getDoc(ref))
    return mapTxTemplateDoc(saved, userId)
  } catch (error) {
    throw mapFirebaseError(error)
  }
}

export async function deleteTxTemplate(id: string): Promise<void> {
  try {
    const userId = requireUserId()
    await withTimeout(deleteDoc(doc(txTemplatesColRef(userId), id)))
  } catch (error) {
    throw mapFirebaseError(error)
  }
}
