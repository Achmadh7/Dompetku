import { doc, getDoc, getDocs, limit, query, serverTimestamp, writeBatch } from 'firebase/firestore'
import type { User } from 'firebase/auth'
import { auth, db } from '../lib/firebase'
import { DompetkuError } from '../types/dompetku'
import {
  budgetsColRef,
  categoriesColRef,
  mapFirebaseError,
  requireUserId,
  transactionsColRef,
  userDocRef,
  walletsColRef,
  withTimeout,
} from './firestoreHelpers'

const STARTER_CATEGORIES: ReadonlyArray<
  readonly [name: string, type: 'expense' | 'income', iconName: string, colorHex: string, sortOrder: number]
> = [
  ['Makan & Minum', 'expense', 'restaurant', '#EA580C', 1],
  ['Transportasi', 'expense', 'directions_car', '#0284C7', 2],
  ['Belanja', 'expense', 'shopping_bag', '#DB2777', 3],
  ['Tagihan & Utilitas', 'expense', 'receipt_long', '#7C3AED', 4],
  ['Kesehatan', 'expense', 'medical_services', '#DC2626', 5],
  ['Hiburan', 'expense', 'movie', '#D97706', 6],
  ['Lainnya', 'expense', 'more_horiz', '#475569', 7],
  ['Gaji', 'income', 'work', '#059669', 1],
  ['Bonus & THR', 'income', 'card_giftcard', '#10B981', 2],
  ['Bisnis & Sampingan', 'income', 'storefront', '#0D9488', 3],
  ['Investasi', 'income', 'trending_up', '#2563EB', 4],
  ['Hadiah', 'income', 'redeem', '#EC4899', 5],
  ['Lainnya', 'income', 'more_horiz', '#475569', 6],
]

const seededUids = new Set<string>()
const inFlightSeeds = new Map<string, Promise<void>>()

export function markUserSeeded(uid: string): void {
  seededUids.add(uid)
}

export function clearSeedCache(): void {
  seededUids.clear()
  inFlightSeeds.clear()
}

export async function ensureUserSeeded(): Promise<string> {
  const user = auth.currentUser
  if (!user) {
    throw new DompetkuError('Sesi login tidak ditemukan. Silakan masuk ulang.')
  }

  if (!seededUids.has(user.uid)) {
    let task = inFlightSeeds.get(user.uid)
    if (!task) {
      task = withTimeout(seedUser(user)).finally(() => {
        inFlightSeeds.delete(user.uid)
      })
      inFlightSeeds.set(user.uid, task)
    }
    await task
  }

  return user.uid
}

async function seedUser(user: User): Promise<void> {
  const userRef = userDocRef(user.uid)
  const profileSnap = await withTimeout(getDoc(userRef))
  const alreadySeeded = profileSnap.exists() && Boolean(profileSnap.data()?.seeded)
  if (alreadySeeded) {
    seededUids.add(user.uid)
    return
  }

  const [existingWallets, existingCategories] = await Promise.all([
    getDocs(query(walletsColRef(user.uid), limit(1))),
    getDocs(query(categoriesColRef(user.uid), limit(1))),
  ])

  const batch = writeBatch(db)
  const trimmedName = user.displayName?.trim() ?? ''
  const fallbackName = (user.email ?? '').split('@')[0] || 'Pengguna Dompetku'

  batch.set(
    userRef,
    {
      email: user.email ?? null,
      full_name: trimmedName || fallbackName,
      avatar_url: user.photoURL ?? null,
      currency: 'IDR',
      timezone: 'Asia/Jakarta',
      seeded: true,
      created_at: profileSnap.exists()
        ? (profileSnap.data()?.created_at ?? serverTimestamp())
        : serverTimestamp(),
      updated_at: serverTimestamp(),
    },
    { merge: true },
  )

  if (existingWallets.empty) {
    const walletDoc = doc(walletsColRef(user.uid))
    batch.set(walletDoc, {
      user_id: user.uid,
      name: 'Tunai',
      type: 'cash',
      initial_balance: 0,
      current_balance: 0,
      color_hex: '#0F766E',
      icon_name: 'payments',
      sort_order: 1,
      is_archived: false,
      created_at: serverTimestamp(),
      updated_at: serverTimestamp(),
    })
  }

  if (existingCategories.empty) {
    for (const [name, type, iconName, colorHex, sortOrder] of STARTER_CATEGORIES) {
      const catDoc = doc(categoriesColRef(user.uid))
      batch.set(catDoc, {
        user_id: user.uid,
        name,
        type,
        icon_name: iconName,
        color_hex: colorHex,
        sort_order: sortOrder,
        is_default: true,
        is_archived: false,
        created_at: serverTimestamp(),
        updated_at: serverTimestamp(),
      })
    }
  }

  await batch.commit()
  seededUids.add(user.uid)
}

export async function resetAllUserData(): Promise<void> {
  try {
    const uid = requireUserId()
    const [txSnap, walletSnap, catSnap, budgetSnap] = await Promise.all([
      withTimeout(getDocs(transactionsColRef(uid))),
      withTimeout(getDocs(walletsColRef(uid))),
      withTimeout(getDocs(categoriesColRef(uid))),
      withTimeout(getDocs(budgetsColRef(uid))),
    ])

    const allRefs = [
      ...txSnap.docs.map((d) => d.ref),
      ...walletSnap.docs.map((d) => d.ref),
      ...catSnap.docs.map((d) => d.ref),
      ...budgetSnap.docs.map((d) => d.ref),
    ]

    const CHUNK_SIZE = 400
    for (let i = 0; i < allRefs.length; i += CHUNK_SIZE) {
      const batch = writeBatch(db)
      for (const ref of allRefs.slice(i, i + CHUNK_SIZE)) {
        batch.delete(ref)
      }
      await withTimeout(batch.commit())
    }

    const resetBatch = writeBatch(db)
    resetBatch.set(
      userDocRef(uid),
      { seeded: false, updated_at: serverTimestamp() },
      { merge: true },
    )
    await withTimeout(resetBatch.commit())

    clearSeedCache()
    await ensureUserSeeded()
  } catch (err) {
    throw mapFirebaseError(err)
  }
}
