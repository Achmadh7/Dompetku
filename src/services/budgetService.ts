import {
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  where,
} from 'firebase/firestore'
import { getPeriodRange } from '../lib/formatters'
import {
  DompetkuError,
  type BudgetHealthStatus,
  type BudgetInput,
  type BudgetRule,
  type BudgetStatusItem,
  type Category,
  type MonthlyBudgetOverview,
  type MonthPeriod,
  type TransactionItem,
} from '../types/dompetku'
import {
  budgetsColRef,
  categoriesColRef,
  mapBudgetDoc,
  mapCategoryDoc,
  mapFirebaseError,
  parseFirestoreDate,
  requireUserId,
  transactionsColRef,
  withTimeout,
} from './firestoreHelpers'
import { ensureUserSeeded } from './seeder'

export function getBudgetHealthStatus(
  spentAmount: number,
  monthlyLimit: number,
  alertThresholdPct = 80,
): BudgetHealthStatus {
  if (monthlyLimit <= 0) return 'safe'
  const pct = (spentAmount / monthlyLimit) * 100
  if (pct >= 100) return 'exceeded'
  if (pct >= alertThresholdPct) return 'warning'
  return 'safe'
}

export function computeBudgetOverview(params: {
  period: MonthPeriod
  budgets: BudgetRule[]
  categories: Category[]
  transactions: Pick<TransactionItem, 'type' | 'amount' | 'categoryId' | 'transactionDate'>[]
}): MonthlyBudgetOverview {
  const { period, budgets, categories, transactions } = params

  const expenseCategories = new Map(
    categories
      .filter((cat) => cat.type === 'expense' && !cat.isArchived)
      .map((cat) => [cat.id, cat]),
  )

  const spentByCategory = new Map<string, number>()
  for (const tx of transactions) {
    if (tx.type !== 'expense' || !tx.categoryId) continue
    const dt = tx.transactionDate
    if (dt.getFullYear() !== period.year || dt.getMonth() + 1 !== period.month) continue
    spentByCategory.set(tx.categoryId, (spentByCategory.get(tx.categoryId) ?? 0) + tx.amount)
  }

  const items: BudgetStatusItem[] = []
  let totalLimit = 0
  let totalSpent = 0
  let warningCount = 0
  let exceededCount = 0

  for (const budget of budgets) {
    if (budget.monthlyLimit <= 0) continue
    const category = expenseCategories.get(budget.categoryId)
    if (!category) continue

    const spentAmount = spentByCategory.get(budget.categoryId) ?? 0
    const remainingAmount = budget.monthlyLimit - spentAmount
    const usagePercent = (spentAmount / budget.monthlyLimit) * 100
    const status = getBudgetHealthStatus(spentAmount, budget.monthlyLimit, budget.alertThresholdPct)

    if (status === 'warning') warningCount += 1
    if (status === 'exceeded') exceededCount += 1

    totalLimit += budget.monthlyLimit
    totalSpent += spentAmount

    items.push({
      id: budget.id,
      categoryId: budget.categoryId,
      categoryName: category.name,
      iconName: category.iconName,
      colorHex: category.colorHex,
      monthlyLimit: budget.monthlyLimit,
      alertThresholdPct: budget.alertThresholdPct,
      spentAmount,
      remainingAmount,
      usagePercent,
      status,
    })
  }

  items.sort((a, b) => {
    const pctDiff = b.usagePercent - a.usagePercent
    if (Math.abs(pctDiff) > 0.01) return pctDiff
    return a.categoryName.localeCompare(b.categoryName, 'id-ID')
  })

  return {
    year: period.year,
    month: period.month,
    totalLimit,
    totalSpent,
    totalRemaining: totalLimit - totalSpent,
    overallPercent: totalLimit > 0 ? (totalSpent / totalLimit) * 100 : 0,
    warningCount,
    exceededCount,
    items,
  }
}

export async function fetchBudgetOverview(period: MonthPeriod): Promise<MonthlyBudgetOverview> {
  try {
    const userId = requireUserId()
    const range = getPeriodRange(period)
    const txQuery = query(
      transactionsColRef(userId),
      where('transaction_date', '>=', Timestamp.fromDate(range.start)),
      where('transaction_date', '<', Timestamp.fromDate(range.endExclusive)),
    )

    const [budgetSnap, initialCatSnap, txSnap] = await withTimeout(
      Promise.all([
        getDocs(budgetsColRef(userId)),
        getDocs(categoriesColRef(userId)),
        getDocs(txQuery),
      ]),
    )

    let catSnap = initialCatSnap
    if (catSnap.empty) {
      await ensureUserSeeded()
      catSnap = await withTimeout(getDocs(categoriesColRef(userId)))
    }

    const budgets = budgetSnap.docs.map((d) => mapBudgetDoc(d, userId))
    const categories = catSnap.docs.map((d) => mapCategoryDoc(d, userId))
    const transactions = txSnap.docs.map((d) => {
      const data = d.data()
      return {
        type: (data.type ?? 'expense') as TransactionItem['type'],
        amount: Number(data.amount ?? 0),
        categoryId: typeof data.category_id === 'string' ? data.category_id : null,
        transactionDate: parseFirestoreDate(data.transaction_date) ?? range.start,
      }
    })

    return computeBudgetOverview({ period, budgets, categories, transactions })
  } catch (error) {
    throw mapFirebaseError(error)
  }
}

export async function upsertBudget(input: BudgetInput): Promise<BudgetRule> {
  try {
    const userId = requireUserId()
    const categoryId = input.categoryId.trim()
    if (!categoryId) {
      throw new DompetkuError('Pilih kategori pengeluaran terlebih dahulu.')
    }
    if (!Number.isFinite(input.monthlyLimit) || input.monthlyLimit <= 0) {
      throw new DompetkuError('Batas anggaran harus lebih besar dari Rp 0.')
    }

    const alertThresholdPct = Math.min(100, Math.max(50, Math.round(input.alertThresholdPct)))
    const ref = doc(budgetsColRef(userId), categoryId)
    const existing = await withTimeout(getDoc(ref))

    await withTimeout(
      setDoc(
        ref,
        {
          user_id: userId,
          category_id: categoryId,
          monthly_limit: Math.round(input.monthlyLimit),
          alert_threshold_pct: alertThresholdPct,
          created_at: existing.exists()
            ? (existing.data()?.created_at ?? serverTimestamp())
            : serverTimestamp(),
          updated_at: serverTimestamp(),
        },
        { merge: true },
      ),
    )

    const saved = await withTimeout(getDoc(ref))
    return mapBudgetDoc(saved, userId)
  } catch (error) {
    throw mapFirebaseError(error)
  }
}

export async function deleteBudget(categoryId: string): Promise<void> {
  try {
    const userId = requireUserId()
    await withTimeout(deleteDoc(doc(budgetsColRef(userId), categoryId)))
  } catch (error) {
    throw mapFirebaseError(error)
  }
}
