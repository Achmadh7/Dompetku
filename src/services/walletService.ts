import { doc, getDoc, getDocs, runTransaction, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore'
import { db } from '../lib/firebase'
import { sanitizeHexColor } from '../lib/iconMap'
import { DompetkuError, type Wallet, type WalletInput } from '../types/dompetku'
import { getOrLoadCached, invalidateCachePrefix } from './dataStore'
import {
  MAX_MONETARY_AMOUNT,
  mapFirebaseError,
  mapWalletDoc,
  requireUserId,
  walletsColRef,
  withTimeout,
} from './firestoreHelpers'
import { ensureUserSeeded, markUserSeeded } from './seeder'

function assertValidBalance(value: number): void {
  if (!Number.isFinite(value) || Math.abs(value) > MAX_MONETARY_AMOUNT) {
    throw new DompetkuError('Saldo dompet tidak valid atau melebihi batas maksimum.')
  }
}

export async function fetchAllWalletsRaw(userId: string): Promise<Wallet[]> {
  return getOrLoadCached(userId, 'wallets:all', async () => {
    let snapshot = await withTimeout(getDocs(walletsColRef(userId)))
    if (snapshot.empty) {
      await ensureUserSeeded()
      snapshot = await withTimeout(getDocs(walletsColRef(userId)))
    } else {
      markUserSeeded(userId)
    }

    const items = snapshot.docs.map((snap) => mapWalletDoc(snap, userId))
    items.sort((a, b) => {
      const archivedCmp = Number(a.isArchived) - Number(b.isArchived)
      if (archivedCmp !== 0) return archivedCmp
      const sortCmp = a.sortOrder - b.sortOrder
      if (sortCmp !== 0) return sortCmp
      return (a.createdAt?.getTime() ?? 0) - (b.createdAt?.getTime() ?? 0)
    })

    return items
  })
}

export async function fetchWallets(includeArchived = false): Promise<Wallet[]> {
  try {
    const userId = requireUserId()
    const all = await fetchAllWalletsRaw(userId)
    return includeArchived ? all : all.filter((wallet) => !wallet.isArchived)
  } catch (error) {
    throw mapFirebaseError(error)
  }
}

export async function createWallet(input: WalletInput): Promise<Wallet> {
  try {
    const userId = requireUserId()
    const name = input.name.trim()
    if (!name || name.length > 60) {
      throw new DompetkuError('Nama dompet harus diisi (1 sampai 60 karakter).')
    }
    assertValidBalance(input.initialBalance)
    const safeColor = sanitizeHexColor(input.colorHex, '#0F766E')

    const ref = doc(walletsColRef(userId))
    await setDoc(ref, {
      user_id: userId,
      name,
      type: input.type,
      initial_balance: input.initialBalance,
      current_balance: input.initialBalance,
      color_hex: safeColor,
      icon_name: input.iconName.slice(0, 40) || 'account_balance_wallet',
      sort_order: 0,
      is_archived: false,
      created_at: serverTimestamp(),
      updated_at: serverTimestamp(),
    })

    invalidateCachePrefix(userId, 'wallets')
    const created = await getDoc(ref)
    return mapWalletDoc(created, userId)
  } catch (error) {
    throw mapFirebaseError(error)
  }
}

export async function updateWallet(id: string, input: WalletInput): Promise<Wallet> {
  try {
    const userId = requireUserId()
    const name = input.name.trim()
    if (!name || name.length > 60) {
      throw new DompetkuError('Nama dompet harus diisi (1 sampai 60 karakter).')
    }
    assertValidBalance(input.initialBalance)
    const safeColor = sanitizeHexColor(input.colorHex, '#0F766E')
    const safeIcon = input.iconName.slice(0, 40) || 'account_balance_wallet'

    const ref = doc(walletsColRef(userId), id)
    const result = await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref)
      const data = snap.data()
      if (!snap.exists() || !data) {
        throw new DompetkuError('Dompet tidak ditemukan.')
      }

      const oldInitial = Number(data.initial_balance ?? 0)
      const oldCurrent = Number(data.current_balance ?? 0)
      const nextCurrent = oldCurrent + (input.initialBalance - oldInitial)
      assertValidBalance(nextCurrent)

      tx.update(ref, {
        name,
        type: input.type,
        initial_balance: input.initialBalance,
        current_balance: nextCurrent,
        color_hex: safeColor,
        icon_name: safeIcon,
        updated_at: serverTimestamp(),
      })

      const mapped = mapWalletDoc(snap, userId)
      return {
        ...mapped,
        name,
        type: input.type,
        initialBalance: input.initialBalance,
        currentBalance: nextCurrent,
        colorHex: safeColor,
        iconName: safeIcon,
        updatedAt: new Date(),
      }
    })

    invalidateCachePrefix(userId, 'wallets')
    return result
  } catch (error) {
    throw mapFirebaseError(error)
  }
}

export async function setWalletArchived(id: string, isArchived: boolean): Promise<void> {
  try {
    const userId = requireUserId()
    await updateDoc(doc(walletsColRef(userId), id), {
      is_archived: isArchived,
      updated_at: serverTimestamp(),
    })
    invalidateCachePrefix(userId, 'wallets')
  } catch (error) {
    throw mapFirebaseError(error)
  }
}
