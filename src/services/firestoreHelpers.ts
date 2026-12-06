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
import {
  DompetkuError,
  type BudgetRule,
  type Category,
  type CategoryType,
  type Wallet,
  type WalletType,
} from '../types/dompetku'

export const REQUEST_TIMEOUT_MS = 12_000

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
    colorHex: typeof data.color_hex === 'string' ? data.color_hex : '#0F766E',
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
    colorHex: typeof data.color_hex === 'string' ? data.color_hex : '#475569',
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
    monthlyLimit: Number(data.monthly_limit ?? 0),
    alertThresholdPct: Number(data.alert_threshold_pct ?? 80),
    createdAt: parseFirestoreDate(data.created_at),
    updatedAt: parseFirestoreDate(data.updated_at),
  }
}

export function withTimeout<T>(promise: Promise<T>, ms = REQUEST_TIMEOUT_MS): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = window.setTimeout(() => {
      reject(new DompetkuError('Koneksi ke server melebihi batas waktu. Coba lagi.'))
    }, ms)

    promise.then(
      (value) => {
        window.clearTimeout(timer)
        resolve(value)
      },
      (err) => {
        window.clearTimeout(timer)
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
        return new DompetkuError('Kata sandi terlalu lemah (minimal 6 karakter).')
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
