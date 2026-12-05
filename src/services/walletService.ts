import { doc, getDoc, getDocs, runTransaction, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore'
import { db } from '../lib/firebase'
import { DompetkuError, type Wallet, type WalletInput } from '../types/dompetku'
import {
  mapFirebaseError,
  mapWalletDoc,
  requireUserId,
  walletsColRef,
  withTimeout,
} from './firestoreHelpers'
import { ensureUserSeeded, markUserSeeded } from './seeder'

export async function fetchWallets(includeArchived = false): Promise<Wallet[]> {
  try {
    const userId = requireUserId()
    let snapshot = await withTimeout(getDocs(walletsColRef(userId)))
    if (snapshot.empty) {
      await ensureUserSeeded()
      snapshot = await withTimeout(getDocs(walletsColRef(userId)))
    } else {
      markUserSeeded(userId)
    }

    const items = snapshot.docs
      .map((snap) => mapWalletDoc(snap, userId))
      .filter((wallet) => includeArchived || !wallet.isArchived)

    items.sort((a, b) => {
      const archivedCmp = Number(a.isArchived) - Number(b.isArchived)
      if (archivedCmp !== 0) return archivedCmp
      const sortCmp = a.sortOrder - b.sortOrder
      if (sortCmp !== 0) return sortCmp
      return (a.createdAt?.getTime() ?? 0) - (b.createdAt?.getTime() ?? 0)
    })

    return items
  } catch (error) {
    throw mapFirebaseError(error)
  }
}

export async function createWallet(input: WalletInput): Promise<Wallet> {
  try {
    const userId = requireUserId()
    const name = input.name.trim()
    if (!name || name.length > 60) {
      throw new DompetkuError('Nama dompet harus diisi (1–60 karakter).')
    }

    const ref = doc(walletsColRef(userId))
    await setDoc(ref, {
      user_id: userId,
      name,
      type: input.type,
      initial_balance: input.initialBalance,
      current_balance: input.initialBalance,
      color_hex: input.colorHex,
      icon_name: input.iconName,
      sort_order: 0,
      is_archived: false,
      created_at: serverTimestamp(),
      updated_at: serverTimestamp(),
    })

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
      throw new DompetkuError('Nama dompet harus diisi (1–60 karakter).')
    }

    const ref = doc(walletsColRef(userId), id)
    return await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref)
      const data = snap.data()
      if (!snap.exists() || !data) {
        throw new DompetkuError('Dompet tidak ditemukan.')
      }

      const oldInitial = Number(data.initial_balance ?? 0)
      const oldCurrent = Number(data.current_balance ?? 0)
      const nextCurrent = oldCurrent + (input.initialBalance - oldInitial)

      tx.update(ref, {
        name,
        type: input.type,
        initial_balance: input.initialBalance,
        current_balance: nextCurrent,
        color_hex: input.colorHex,
        icon_name: input.iconName,
        updated_at: serverTimestamp(),
      })

      const mapped = mapWalletDoc(snap, userId)
      return {
        ...mapped,
        name,
        type: input.type,
        initialBalance: input.initialBalance,
        currentBalance: nextCurrent,
        colorHex: input.colorHex,
        iconName: input.iconName,
        updatedAt: new Date(),
      }
    })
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
  } catch (error) {
    throw mapFirebaseError(error)
  }
}
