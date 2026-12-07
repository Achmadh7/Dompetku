import {
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  writeBatch,
  type DocumentReference,
} from 'firebase/firestore'
import type { User } from 'firebase/auth'
import { auth, db } from '../lib/firebase'
import { DEFAULT_TIMEZONE, setActiveUserTimezone } from '../lib/timezone'
import { DompetkuError } from '../types/dompetku'
import { invalidateUserCache } from './dataStore'
import {
  billsColRef,
  budgetsColRef,
  categoriesColRef,
  categoryRulesColRef,
  debtsColRef,
  goalsColRef,
  installmentsColRef,
  mapFirebaseError,
  monthlyAggregatesColRef,
  recurringRulesColRef,
  requireUserId,
  transactionsColRef,
  txTemplatesColRef,
  userDocRef,
  walletsColRef,
  withTimeout,
} from './firestoreHelpers'
import { clearKnownAggregatePeriods } from './monthlyAggregateService'
import { clearOutboxForUser } from './outboxService'
import { cancelAllScheduledReminders } from './reminderService'

const STARTER_CATEGORIES: ReadonlyArray<
  readonly [
    name: string,
    type: 'expense' | 'income',
    iconName: string,
    colorHex: string,
    sortOrder: number,
  ]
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

const SEEDED_STORAGE_PREFIX = 'dompetku.seeded.'
const TZ_STORAGE_PREFIX = 'dompetku.tz.'
const seededUids = new Set<string>()
const inFlightSeeds = new Map<string, Promise<void>>()

function readPersistedTimezone(uid: string): string | null {
  try {
    return typeof sessionStorage !== 'undefined'
      ? sessionStorage.getItem(`${TZ_STORAGE_PREFIX}${uid}`)
      : null
  } catch {
    return null
  }
}

function writePersistedTimezone(uid: string, tz: string): void {
  try {
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.setItem(`${TZ_STORAGE_PREFIX}${uid}`, tz)
    }
  } catch {
    // Ignore storage restriction errors.
  }
}

function readPersistedSeedFlag(uid: string): boolean {
  try {
    return typeof sessionStorage !== 'undefined' &&
      sessionStorage.getItem(`${SEEDED_STORAGE_PREFIX}${uid}`) === '1'
  } catch {
    return false
  }
}

function writePersistedSeedFlag(uid: string): void {
  try {
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.setItem(`${SEEDED_STORAGE_PREFIX}${uid}`, '1')
    }
  } catch {
    // ignore restricted storage
  }
}

function clearPersistedSeedFlags(): void {
  try {
    if (typeof sessionStorage === 'undefined') return
    const toRemove: string[] = []
    for (let i = 0; i < sessionStorage.length; i++) {
      const k = sessionStorage.key(i)
      if (k && (k.startsWith(SEEDED_STORAGE_PREFIX) || k.startsWith(TZ_STORAGE_PREFIX))) {
        toRemove.push(k)
      }
    }
    for (const k of toRemove) {
      sessionStorage.removeItem(k)
    }
  } catch {
    // ignore restricted storage
  }
}

export function markUserSeeded(uid: string): void {
  seededUids.add(uid)
  writePersistedSeedFlag(uid)
}

export function clearSeedCache(): void {
  seededUids.clear()
  inFlightSeeds.clear()
  clearPersistedSeedFlags()
}

export async function ensureUserSeeded(displayNameOverride?: string): Promise<string> {
  const user = auth.currentUser
  if (!user) {
    throw new DompetkuError('Sesi login tidak ditemukan. Silakan masuk ulang.')
  }

  const hasOverride = Boolean(displayNameOverride?.trim())
  if (!hasOverride && (seededUids.has(user.uid) || readPersistedSeedFlag(user.uid))) {
    seededUids.add(user.uid)
    const cachedTz = readPersistedTimezone(user.uid)
    if (cachedTz) {
      setActiveUserTimezone(cachedTz)
    }
    return user.uid
  }

  let task = inFlightSeeds.get(user.uid)
  if (!task || hasOverride) {
    task = withTimeout(seedUser(user, displayNameOverride)).finally(() => {
      inFlightSeeds.delete(user.uid)
    })
    inFlightSeeds.set(user.uid, task)
  }
  await task

  return user.uid
}

async function seedUser(user: User, displayNameOverride?: string): Promise<void> {
  const userRef = userDocRef(user.uid)
  const profileSnap = await withTimeout(getDoc(userRef))
  const profileData = profileSnap.data()

  const resolvedTz =
    typeof profileData?.timezone === 'string'
      ? setActiveUserTimezone(profileData.timezone)
      : setActiveUserTimezone(DEFAULT_TIMEZONE)
  writePersistedTimezone(user.uid, resolvedTz)

  const alreadySeeded = profileSnap.exists() && Boolean(profileData?.seeded)
  if (alreadySeeded) {
    const desiredName = displayNameOverride?.trim()
    if (desiredName && profileData?.full_name !== desiredName) {
      await withTimeout(
        setDoc(
          userRef,
          { full_name: desiredName, updated_at: serverTimestamp() },
          { merge: true },
        ),
      )
    }
    markUserSeeded(user.uid)
    return
  }

  const [existingWallets, existingCategories] = await Promise.all([
    getDocs(query(walletsColRef(user.uid), limit(1))),
    getDocs(query(categoriesColRef(user.uid), limit(1))),
  ])

  const batch = writeBatch(db)
  const trimmedName = (displayNameOverride ?? user.displayName ?? '').trim()
  const fallbackName = (user.email ?? '').split('@')[0] || 'Pengguna Dompetku'

  batch.set(
    userRef,
    {
      email: user.email ?? null,
      full_name: trimmedName || fallbackName,
      avatar_url: user.photoURL ?? null,
      currency: 'IDR',
      timezone:
        typeof profileData?.timezone === 'string' && profileData.timezone.trim()
          ? profileData.timezone.trim()
          : DEFAULT_TIMEZONE,
      seeded: true,
      created_at: profileSnap.exists()
        ? (profileData?.created_at ?? serverTimestamp())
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
  markUserSeeded(user.uid)
}

async function deleteRefsInResilientChunks(
  refs: DocumentReference[],
  chunkSize = 200,
): Promise<void> {
  for (let i = 0; i < refs.length; i += chunkSize) {
    const slice = refs.slice(i, i + chunkSize)
    let attempt = 0
    while (true) {
      try {
        const batch = writeBatch(db)
        for (const ref of slice) {
          batch.delete(ref)
        }
        await withTimeout(batch.commit(), 20_000)
        break
      } catch (err) {
        attempt += 1
        if (attempt >= 3) {
          throw err
        }
        await new Promise((resolve) => globalThis.setTimeout(resolve, 400 * attempt))
      }
    }
  }
}

/**
 * Deletes every document across all user subcollections in safe dependency order.
 * First sets users/{uid}.seeded = false so Firestore rules authorize controlled deletion
 * of wallets and categories while still blocking accidental single-doc deletion during normal use.
 */
export async function purgeAllUserSubcollections(uid: string): Promise<void> {
  await withTimeout(
    setDoc(
      userDocRef(uid),
      { seeded: false, updated_at: serverTimestamp() },
      { merge: true },
    ),
  )

  const [
    txSnap,
    budgetSnap,
    aggSnap,
    billSnap,
    installmentSnap,
    recurringSnap,
    templateSnap,
    debtSnap,
    goalSnap,
    ruleSnap,
    walletSnap,
    catSnap,
  ] = await Promise.all([
    withTimeout(getDocs(transactionsColRef(uid))),
    withTimeout(getDocs(budgetsColRef(uid))),
    withTimeout(getDocs(monthlyAggregatesColRef(uid))),
    withTimeout(getDocs(billsColRef(uid))),
    withTimeout(getDocs(installmentsColRef(uid))),
    withTimeout(getDocs(recurringRulesColRef(uid))),
    withTimeout(getDocs(txTemplatesColRef(uid))),
    withTimeout(getDocs(debtsColRef(uid))),
    withTimeout(getDocs(goalsColRef(uid))),
    withTimeout(getDocs(categoryRulesColRef(uid))),
    withTimeout(getDocs(walletsColRef(uid))),
    withTimeout(getDocs(categoriesColRef(uid))),
  ])

  // Delete dependent records before wallets & categories
  const orderedRefs: DocumentReference[] = [
    ...txSnap.docs.map((d) => d.ref),
    ...budgetSnap.docs.map((d) => d.ref),
    ...aggSnap.docs.map((d) => d.ref),
    ...billSnap.docs.map((d) => d.ref),
    ...installmentSnap.docs.map((d) => d.ref),
    ...recurringSnap.docs.map((d) => d.ref),
    ...templateSnap.docs.map((d) => d.ref),
    ...debtSnap.docs.map((d) => d.ref),
    ...goalSnap.docs.map((d) => d.ref),
    ...ruleSnap.docs.map((d) => d.ref),
    ...walletSnap.docs.map((d) => d.ref),
    ...catSnap.docs.map((d) => d.ref),
  ]

  await deleteRefsInResilientChunks(orderedRefs)
  await clearOutboxForUser(uid)
  await cancelAllScheduledReminders().catch(() => undefined)
  clearKnownAggregatePeriods()
  invalidateUserCache(uid)
}

export async function resetAllUserData(password?: string): Promise<void> {
  try {
    const uid = requireUserId()
    const { reauthenticateCurrentUser } = await import('./authService')
    await reauthenticateCurrentUser(password)
    await purgeAllUserSubcollections(uid)
    clearSeedCache()
    await ensureUserSeeded()
    invalidateUserCache(uid)
  } catch (err) {
    throw mapFirebaseError(err)
  }
}
