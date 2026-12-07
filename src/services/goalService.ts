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
import {
  DompetkuError,
  type GoalStatus,
  type SavingsGoal,
  type SavingsGoalInput,
} from '../types/dompetku'
import { getOrLoadCached, invalidateCachePrefix } from './dataStore'
import {
  MAX_MONETARY_AMOUNT,
  goalsColRef,
  mapFirebaseError,
  mapGoalDoc,
  requireUserId,
  withTimeout,
} from './firestoreHelpers'

export interface GoalProgressSummary {
  percent: number
  remainingAmount: number
  suggestedMonthlySaving: number | null
}

export function computeGoalProgress(
  goal: Pick<SavingsGoal, 'targetAmount' | 'currentAmount' | 'targetDate'>,
  now = new Date(),
): GoalProgressSummary {
  const remainingAmount = Math.max(0, goal.targetAmount - goal.currentAmount)
  const percent =
    goal.targetAmount > 0 ? Math.min(100, (goal.currentAmount / goal.targetAmount) * 100) : 0

  let suggestedMonthlySaving: number | null = null
  if (goal.targetDate && remainingAmount > 0) {
    const msDiff = goal.targetDate.getTime() - now.getTime()
    const monthsLeft = Math.max(1, Math.ceil(msDiff / (30.4375 * 24 * 60 * 60 * 1000)))
    suggestedMonthlySaving = Math.ceil(remainingAmount / monthsLeft)
  }

  return { percent, remainingAmount, suggestedMonthlySaving }
}

export async function fetchGoals(): Promise<SavingsGoal[]> {
  try {
    const userId = requireUserId()
    return await getOrLoadCached(userId, 'goals:all', async () => {
      const snap = await withTimeout(getDocs(goalsColRef(userId)))
      return snap.docs
        .map((d) => mapGoalDoc(d, userId))
        .sort((a, b) => a.name.localeCompare(b.name, 'id-ID'))
    })
  } catch (error) {
    throw mapFirebaseError(error)
  }
}

export async function createGoal(input: SavingsGoalInput): Promise<SavingsGoal> {
  try {
    const userId = requireUserId()
    const name = input.name.trim()
    if (!name || name.length > 80) {
      throw new DompetkuError('Nama target tabungan harus 1 sampai 80 karakter.')
    }
    if (
      !Number.isFinite(input.targetAmount) ||
      input.targetAmount <= 0 ||
      input.targetAmount > MAX_MONETARY_AMOUNT
    ) {
      throw new DompetkuError('Nominal target tabungan harus lebih dari Rp 0.')
    }

    const currentAmount = Math.max(0, input.currentAmount ?? 0)
    const status: GoalStatus = currentAmount >= input.targetAmount ? 'completed' : 'active'
    const ref = doc(goalsColRef(userId))

    await withTimeout(
      setDoc(ref, {
        user_id: userId,
        wallet_id: input.walletId,
        name,
        target_amount: input.targetAmount,
        current_amount: currentAmount,
        target_date: input.targetDate ? Timestamp.fromDate(input.targetDate) : null,
        status,
        note: input.note?.trim().slice(0, 280) || null,
        created_at: serverTimestamp(),
        updated_at: serverTimestamp(),
      }),
    )

    const saved = await withTimeout(getDoc(ref))
    invalidateCachePrefix(userId, 'goals:')
    return mapGoalDoc(saved, userId)
  } catch (error) {
    throw mapFirebaseError(error)
  }
}

export async function allocateToGoal(goalId: string, deltaAmount: number): Promise<SavingsGoal> {
  try {
    const userId = requireUserId()
    if (!Number.isFinite(deltaAmount) || deltaAmount === 0) {
      throw new DompetkuError('Nominal alokasi tidak valid.')
    }

    const ref = doc(goalsColRef(userId), goalId)
    const updated = await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref)
      const data = snap.data()
      if (!snap.exists() || !data) {
        throw new DompetkuError('Target tabungan tidak ditemukan.')
      }

      const targetAmount = Number(data.target_amount ?? 0)
      const currentAmount = Number(data.current_amount ?? 0)
      const nextAmount = Math.min(MAX_MONETARY_AMOUNT, Math.max(0, currentAmount + deltaAmount))
      const nextStatus: GoalStatus = nextAmount >= targetAmount ? 'completed' : 'active'

      tx.update(ref, {
        current_amount: nextAmount,
        status: nextStatus,
        updated_at: serverTimestamp(),
      })

      const mapped = mapGoalDoc(snap, userId)
      return {
        ...mapped,
        currentAmount: nextAmount,
        status: nextStatus,
        updatedAt: new Date(),
      }
    })
    invalidateCachePrefix(userId, 'goals:')
    return updated
  } catch (error) {
    throw mapFirebaseError(error)
  }
}

export async function deleteGoal(goalId: string): Promise<void> {
  try {
    const userId = requireUserId()
    await withTimeout(deleteDoc(doc(goalsColRef(userId), goalId)))
    invalidateCachePrefix(userId, 'goals:')
  } catch (error) {
    throw mapFirebaseError(error)
  }
}
