import { FirebaseError } from 'firebase/app'
import {
  collection,
  doc,
  Timestamp,
  type CollectionReference,
  type DocumentData,
  type DocumentSnapshot,
} from 'firebase/firestore'
import { auth, db } from '../lib/firebase'
import { sanitizeHexColor } from '../lib/iconMap'
import {
  DompetkuError,
  type BudgetRule,
  type Category,
  type CategoryKeywordRule,
  type CategoryType,
  type DebtItem,
  type DebtStatus,
  type DebtType,
  type GoalStatus,
  type MonthlyAggregateDoc,
  type RecurringFrequency,
  type RecurringRule,
  type SavingsGoal,
  type TransactionTemplate,
  type TransactionType,
  type Wallet,
  type WalletType,
} from '../types/dompetku'

export const REQUEST_TIMEOUT_MS = 12_000
export const MAX_MONETARY_AMOUNT = 1_000_000_000_000

export function requireUserId(): string {
  const uid = auth.currentUser?.uid
  if (!uid) {
    throw new DompetkuError('Sesi login tidak ditemukan. Silakan masuk ulang.')
  }
  return uid
}

export function userDocRef(userId: string) {
  return doc(db, 'users', userId)
}

export function walletsColRef(userId: string): CollectionReference<DocumentData> {
  return collection(db, 'users', userId, 'wallets')
}

export function categoriesColRef(userId: string): CollectionReference<DocumentData> {
  return collection(db, 'users', userId, 'categories')
}

export function transactionsColRef(userId: string): CollectionReference<DocumentData> {
  return collection(db, 'users', userId, 'transactions')
}

export function budgetsColRef(userId: string): CollectionReference<DocumentData> {
  return collection(db, 'users', userId, 'budgets')
}

export function monthlyAggregatesColRef(userId: string): CollectionReference<DocumentData> {
  return collection(db, 'users', userId, 'monthly_aggregates')
}

export function recurringRulesColRef(userId: string): CollectionReference<DocumentData> {
  return collection(db, 'users', userId, 'recurring_rules')
}

export function txTemplatesColRef(userId: string): CollectionReference<DocumentData> {
  return collection(db, 'users', userId, 'tx_templates')
}

export function debtsColRef(userId: string): CollectionReference<DocumentData> {
  return collection(db, 'users', userId, 'debts')
}

export function goalsColRef(userId: string): CollectionReference<DocumentData> {
  return collection(db, 'users', userId, 'goals')
}

export function categoryRulesColRef(userId: string): CollectionReference<DocumentData> {
  return collection(db, 'users', userId, 'category_rules')
}

export function parseFirestoreDate(raw: unknown): Date | null {
  if (raw instanceof Timestamp) return raw.toDate()
  if (raw instanceof Date) return raw
  if (typeof raw === 'string') {
    const parsed = new Date(raw)
    return Number.isNaN(parsed.getTime()) ? null : parsed
  }
  return null
}

const VALID_WALLET_TYPES = new Set<WalletType>(['cash', 'bank', 'ewallet', 'savings', 'other'])

export function mapWalletDoc(snap: DocumentSnapshot<DocumentData>, userId: string): Wallet {
  const data = snap.data() ?? {}
  const rawType = typeof data.type === 'string' ? (data.type as WalletType) : 'other'
  return {
    id: snap.id,
    userId: typeof data.user_id === 'string' ? data.user_id : userId,
    name: typeof data.name === 'string' ? data.name : 'Dompet',
    type: VALID_WALLET_TYPES.has(rawType) ? rawType : 'other',
    initialBalance: Number(data.initial_balance ?? 0),
    currentBalance: Number(data.current_balance ?? 0),
    colorHex: sanitizeHexColor(typeof data.color_hex === 'string' ? data.color_hex : null, '#0F766E'),
    iconName: typeof data.icon_name === 'string' ? data.icon_name : 'account_balance_wallet',
    sortOrder: Number(data.sort_order ?? 0),
    isArchived: Boolean(data.is_archived ?? false),
    createdAt: parseFirestoreDate(data.created_at),
    updatedAt: parseFirestoreDate(data.updated_at),
  }
}

export function mapCategoryDoc(snap: DocumentSnapshot<DocumentData>, userId: string): Category {
  const data = snap.data() ?? {}
  const rawType: CategoryType = data.type === 'income' ? 'income' : 'expense'
  return {
    id: snap.id,
    userId: typeof data.user_id === 'string' ? data.user_id : userId,
    name: typeof data.name === 'string' ? data.name : 'Kategori',
    type: rawType,
    iconName: typeof data.icon_name === 'string' ? data.icon_name : 'category',
    colorHex: sanitizeHexColor(typeof data.color_hex === 'string' ? data.color_hex : null, '#475569'),
    sortOrder: Number(data.sort_order ?? 0),
    isDefault: Boolean(data.is_default ?? false),
    isArchived: Boolean(data.is_archived ?? false),
  }
}

export function mapBudgetDoc(snap: DocumentSnapshot<DocumentData>, userId: string): BudgetRule {
  const data = snap.data() ?? {}
  return {
    id: snap.id,
    userId: typeof data.user_id === 'string' ? data.user_id : userId,
    categoryId: typeof data.category_id === 'string' ? data.category_id : snap.id,
    periodKey: typeof data.period_key === 'string' ? data.period_key : null,
    monthlyLimit: Number(data.monthly_limit ?? 0),
    alertThresholdPct: Number(data.alert_threshold_pct ?? 80),
    rolloverEnabled: Boolean(data.rollover_enabled ?? false),
    createdAt: parseFirestoreDate(data.created_at),
    updatedAt: parseFirestoreDate(data.updated_at),
  }
}

export function mapMonthlyAggregateDoc(
  snap: DocumentSnapshot<DocumentData>,
): MonthlyAggregateDoc {
  const data = snap.data() ?? {}
  const toNumberRecord = (raw: unknown): Record<string, number> => {
    if (!raw || typeof raw !== 'object') return {}
    const out: Record<string, number> = {}
    for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
      const n = Number(v)
      if (Number.isFinite(n) && n > 0) out[k] = n
    }
    return out
  }

  return {
    periodKey: typeof data.period_key === 'string' ? data.period_key : snap.id,
    year: Number(data.year ?? 0),
    month: Number(data.month ?? 0),
    totalIncome: Number(data.total_income ?? 0),
    totalExpense: Number(data.total_expense ?? 0),
    netCashflow: Number(data.net_cashflow ?? 0),
    txCount: Number(data.tx_count ?? 0),
    categoryExpenseTotals: toNumberRecord(data.category_expense_totals),
    categoryIncomeTotals: toNumberRecord(data.category_income_totals),
    updatedAt: parseFirestoreDate(data.updated_at),
  }
}

export function mapRecurringRuleDoc(
  snap: DocumentSnapshot<DocumentData>,
  userId: string,
): RecurringRule {
  const data = snap.data() ?? {}
  const rawType = data.type
  const type: TransactionType =
    rawType === 'income' || rawType === 'transfer' ? rawType : 'expense'
  const rawFreq = data.frequency
  const frequency: RecurringFrequency =
    rawFreq === 'daily' || rawFreq === 'weekly' || rawFreq === 'yearly' ? rawFreq : 'monthly'

  return {
    id: snap.id,
    userId: typeof data.user_id === 'string' ? data.user_id : userId,
    title: typeof data.title === 'string' ? data.title : 'Transaksi Berulang',
    type,
    walletId: String(data.wallet_id ?? ''),
    destinationWalletId:
      typeof data.destination_wallet_id === 'string' ? data.destination_wallet_id : null,
    categoryId: typeof data.category_id === 'string' ? data.category_id : null,
    amount: Number(data.amount ?? 0),
    note: typeof data.note === 'string' ? data.note : null,
    frequency,
    interval: Math.max(1, Number(data.interval ?? 1)),
    nextRunDate: parseFirestoreDate(data.next_run_date) ?? new Date(),
    endDate: parseFirestoreDate(data.end_date),
    isActive: Boolean(data.is_active ?? true),
    createdAt: parseFirestoreDate(data.created_at),
    updatedAt: parseFirestoreDate(data.updated_at),
  }
}

export function mapTxTemplateDoc(
  snap: DocumentSnapshot<DocumentData>,
  userId: string,
): TransactionTemplate {
  const data = snap.data() ?? {}
  const rawType = data.type
  const type: TransactionType =
    rawType === 'income' || rawType === 'transfer' ? rawType : 'expense'
  return {
    id: snap.id,
    userId: typeof data.user_id === 'string' ? data.user_id : userId,
    name: typeof data.name === 'string' ? data.name : 'Template',
    type,
    walletId: String(data.wallet_id ?? ''),
    destinationWalletId:
      typeof data.destination_wallet_id === 'string' ? data.destination_wallet_id : null,
    categoryId: typeof data.category_id === 'string' ? data.category_id : null,
    amount: Number(data.amount ?? 0),
    note: typeof data.note === 'string' ? data.note : null,
    createdAt: parseFirestoreDate(data.created_at),
    updatedAt: parseFirestoreDate(data.updated_at),
  }
}

export function mapDebtDoc(snap: DocumentSnapshot<DocumentData>, userId: string): DebtItem {
  const data = snap.data() ?? {}
  const type: DebtType = data.type === 'receivable' ? 'receivable' : 'payable'
  const totalAmount = Number(data.total_amount ?? 0)
  const paidAmount = Math.min(totalAmount, Math.max(0, Number(data.paid_amount ?? 0)))
  const rawStatus = data.status
  const status: DebtStatus =
    rawStatus === 'settled' || rawStatus === 'partial' ? rawStatus : 'open'
  return {
    id: snap.id,
    userId: typeof data.user_id === 'string' ? data.user_id : userId,
    type,
    counterparty: typeof data.counterparty === 'string' ? data.counterparty : 'Kontak',
    totalAmount,
    paidAmount,
    remainingAmount: Math.max(0, totalAmount - paidAmount),
    dueDate: parseFirestoreDate(data.due_date),
    status,
    note: typeof data.note === 'string' ? data.note : null,
    createdAt: parseFirestoreDate(data.created_at),
    updatedAt: parseFirestoreDate(data.updated_at),
  }
}

export function mapGoalDoc(snap: DocumentSnapshot<DocumentData>, userId: string): SavingsGoal {
  const data = snap.data() ?? {}
  const rawStatus = data.status
  const status: GoalStatus =
    rawStatus === 'completed' || rawStatus === 'archived' ? rawStatus : 'active'
  return {
    id: snap.id,
    userId: typeof data.user_id === 'string' ? data.user_id : userId,
    walletId: String(data.wallet_id ?? ''),
    name: typeof data.name === 'string' ? data.name : 'Target Tabungan',
    targetAmount: Number(data.target_amount ?? 0),
    currentAmount: Number(data.current_amount ?? 0),
    targetDate: parseFirestoreDate(data.target_date),
    status,
    note: typeof data.note === 'string' ? data.note : null,
    createdAt: parseFirestoreDate(data.created_at),
    updatedAt: parseFirestoreDate(data.updated_at),
  }
}

export function mapCategoryRuleDoc(
  snap: DocumentSnapshot<DocumentData>,
  userId: string,
): CategoryKeywordRule {
  const data = snap.data() ?? {}
  const type: CategoryType = data.type === 'income' ? 'income' : 'expense'
  return {
    id: snap.id,
    userId: typeof data.user_id === 'string' ? data.user_id : userId,
    keyword: typeof data.keyword === 'string' ? data.keyword : '',
    type,
    categoryId: String(data.category_id ?? ''),
    priority: Number(data.priority ?? 0),
  }
}

export function withTimeout<T>(promise: Promise<T>, ms = REQUEST_TIMEOUT_MS): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = globalThis.setTimeout(() => {
      reject(new DompetkuError('Koneksi ke server melebihi batas waktu. Coba lagi.'))
    }, ms)

    promise.then(
      (value) => {
        globalThis.clearTimeout(timer)
        resolve(value)
      },
      (err) => {
        globalThis.clearTimeout(timer)
        reject(err)
      },
    )
  })
}

export function mapFirebaseError(error: unknown): DompetkuError {
  if (error instanceof DompetkuError) return error

  if (error instanceof FirebaseError) {
    switch (error.code) {
      case 'auth/popup-blocked':
        return new DompetkuError(
          'Popup login Google diblokir browser. Izinkan popup lalu coba lagi.',
        )
      case 'auth/popup-closed-by-user':
      case 'auth/cancelled-popup-request':
        return new DompetkuError('Login Google dibatalkan.')
      case 'auth/operation-not-supported-in-this-environment':
      case 'auth/web-storage-unsupported':
        return new DompetkuError(
          'Browser memblokir penyimpanan sesi login. Buka langsung lewat dompetkuu.web.app di Chrome atau Safari.',
        )
      case 'auth/unauthorized-domain':
        return new DompetkuError('Domain ini belum diizinkan untuk login Google Firebase.')
      case 'auth/network-request-failed':
        return new DompetkuError('Koneksi internet bermasalah saat menghubungi Firebase.')
      case 'auth/user-disabled':
        return new DompetkuError('Akun ini sedang dinonaktifkan.')
      case 'auth/account-exists-with-different-credential':
        return new DompetkuError('Akun ini sudah terdaftar dengan metode masuk lain.')
      case 'auth/email-already-in-use':
        return new DompetkuError('Email ini sudah terdaftar. Silakan masuk.')
      case 'auth/invalid-credential':
      case 'auth/wrong-password':
      case 'auth/user-not-found':
      case 'auth/invalid-email':
        return new DompetkuError('Email atau kata sandi salah.')
      case 'auth/weak-password':
        return new DompetkuError('Kata sandi terlalu lemah (minimal 8 karakter).')
      case 'auth/requires-recent-login':
        return new DompetkuError(
          'Tindakan sensitif memerlukan verifikasi ulang login. Silakan autentikasi ulang.',
        )
      case 'auth/too-many-requests':
        return new DompetkuError('Terlalu banyak percobaan. Tunggu sebentar lalu coba lagi.')
      case 'auth/operation-not-allowed':
        return new DompetkuError(
          'Metode login Email/Password belum diaktifkan di Firebase Console.',
        )
      case 'unavailable':
      case 'deadline-exceeded':
        return new DompetkuError(
          'Tidak dapat terhubung ke Firebase. Periksa koneksi internet Anda.',
        )
      case 'permission-denied':
        return new DompetkuError('Akses ditolak oleh aturan keamanan Firestore.')
      case 'not-found':
        return new DompetkuError('Data tidak ditemukan di Firestore.')
      default:
        return new DompetkuError(error.message || 'Terjadi kesalahan pada Firebase.')
    }
  }

  if (error instanceof Error && error.message) {
    return new DompetkuError(error.message)
  }

  return new DompetkuError('Tidak dapat terhubung ke Firebase. Periksa koneksi internet Anda.')
}
