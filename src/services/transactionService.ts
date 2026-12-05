import {
  doc,
  getDocs,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  Timestamp,
  where,
  type DocumentData,
  type DocumentSnapshot,
} from 'firebase/firestore'
import { db } from '../lib/firebase'
import { getPeriodRange } from '../lib/formatters'
import {
  DompetkuError,
  type Category,
  type MonthPeriod,
  type TransactionInput,
  type TransactionItem,
  type TransactionType,
  type Wallet,
} from '../types/dompetku'
import {
  categoriesColRef,
  mapCategoryDoc,
  mapFirebaseError,
  mapWalletDoc,
  parseFirestoreDate,
  requireUserId,
  transactionsColRef,
  walletsColRef,
  withTimeout,
} from './firestoreHelpers'
import { ensureUserSeeded, markUserSeeded } from './seeder'

function validateTransactionInput(input: TransactionInput): void {
  if (!Number.isFinite(input.amount) || input.amount <= 0) {
    throw new DompetkuError('Nominal transaksi harus lebih dari 0.')
  }
  if (input.type === 'transfer') {
    if (!input.destinationWalletId || input.destinationWalletId === input.walletId) {
      throw new DompetkuError('Transfer harus memilih dompet tujuan yang berbeda.')
    }
  } else if (!input.categoryId) {
    throw new DompetkuError('Transaksi pemasukan atau pengeluaran wajib memilih kategori.')
  }
}

function accumulateBalanceDelta(
  deltas: Map<string, number>,
  params: {
    walletId: string
    destinationWalletId: string | null
    type: TransactionType
    amount: number
    multiplier: 1 | -1
  },
): void {
  const signed = params.amount * params.multiplier
  switch (params.type) {
    case 'income':
      deltas.set(params.walletId, (deltas.get(params.walletId) ?? 0) + signed)
      break
    case 'expense':
      deltas.set(params.walletId, (deltas.get(params.walletId) ?? 0) - signed)
      break
    case 'transfer':
      deltas.set(params.walletId, (deltas.get(params.walletId) ?? 0) - signed)
      if (params.destinationWalletId) {
        deltas.set(
          params.destinationWalletId,
          (deltas.get(params.destinationWalletId) ?? 0) + signed,
        )
      }
      break
  }
}

export function mapTransactionDoc(
  snap: DocumentSnapshot<DocumentData>,
  userId: string,
  walletById: Map<string, Wallet>,
  categoryById: Map<string, Category>,
): TransactionItem {
  const data = snap.data() ?? {}
  const walletId = String(data.wallet_id ?? '')
  const destWalletId =
    typeof data.destination_wallet_id === 'string' ? data.destination_wallet_id : null
  const categoryId = typeof data.category_id === 'string' ? data.category_id : null
  const rawType = data.type
  const type: TransactionType =
    rawType === 'income' || rawType === 'transfer' ? rawType : 'expense'

  const wallet = walletById.get(walletId)
  const destWallet = destWalletId ? walletById.get(destWalletId) : undefined
  const category = categoryId ? categoryById.get(categoryId) : undefined

  return {
    id: snap.id,
    userId: typeof data.user_id === 'string' ? data.user_id : userId,
    walletId,
    destinationWalletId: destWalletId,
    categoryId,
    type,
    amount: Number(data.amount ?? 0),
    transactionDate: parseFirestoreDate(data.transaction_date) ?? new Date(),
    note: typeof data.note === 'string' ? data.note : null,
    walletName: wallet?.name ?? null,
    destinationWalletName: destWallet?.name ?? null,
    categoryName: category?.name ?? null,
    categoryIconName: category?.iconName ?? null,
    categoryColorHex: category?.colorHex ?? null,
  }
}

export async function fetchMonthlyTransactions(period: MonthPeriod): Promise<TransactionItem[]> {
  try {
    const userId = requireUserId()
    const { start, endExclusive } = getPeriodRange(period)
    const startTs = Timestamp.fromDate(start)
    const endTs = Timestamp.fromDate(endExclusive)

    const txQuery = query(
      transactionsColRef(userId),
      where('transaction_date', '>=', startTs),
      where('transaction_date', '<', endTs),
      orderBy('transaction_date', 'desc'),
    )

    const [txSnap, initialWalletSnap, initialCategorySnap] = await withTimeout(
      Promise.all([
        getDocs(txQuery),
        getDocs(walletsColRef(userId)),
        getDocs(categoriesColRef(userId)),
      ]),
    )

    let walletDocs = initialWalletSnap.docs
    let categoryDocs = initialCategorySnap.docs
    if (walletDocs.length === 0 || categoryDocs.length === 0) {
      await ensureUserSeeded()
      const [refetchedWallets, refetchedCategories] = await withTimeout(
        Promise.all([
          walletDocs.length === 0 ? getDocs(walletsColRef(userId)) : Promise.resolve(initialWalletSnap),
          categoryDocs.length === 0
            ? getDocs(categoriesColRef(userId))
            : Promise.resolve(initialCategorySnap),
        ]),
      )
      walletDocs = refetchedWallets.docs
      categoryDocs = refetchedCategories.docs
    } else {
      markUserSeeded(userId)
    }

    const walletById = new Map<string, Wallet>()
    for (const docSnap of walletDocs) {
      walletById.set(docSnap.id, mapWalletDoc(docSnap, userId))
    }

    const categoryById = new Map<string, Category>()
    for (const docSnap of categoryDocs) {
      categoryById.set(docSnap.id, mapCategoryDoc(docSnap, userId))
    }

    const rows = txSnap.docs.map((docSnap) => ({
      item: mapTransactionDoc(docSnap, userId, walletById, categoryById),
      createdAt: parseFirestoreDate(docSnap.data().created_at)?.getTime() ?? 0,
    }))

    rows.sort((a, b) => {
      const dateCmp = b.item.transactionDate.getTime() - a.item.transactionDate.getTime()
      if (dateCmp !== 0) return dateCmp
      return b.createdAt - a.createdAt
    })

    return rows.map((entry) => entry.item)
  } catch (error) {
    throw mapFirebaseError(error)
  }
}

export async function createTransaction(input: TransactionInput): Promise<TransactionItem> {
  try {
    validateTransactionInput(input)
    const userId = requireUserId()
    const trimmedNote = input.note?.trim() ?? ''
    const noteValue = trimmedNote.length > 0 ? trimmedNote : null
    const destWalletId = input.type === 'transfer' ? input.destinationWalletId : null
    const categoryId = input.type === 'transfer' ? null : input.categoryId

    const txRef = doc(transactionsColRef(userId))
    return await runTransaction(db, async (tx) => {
      const walletIds = Array.from(
        new Set([input.walletId, ...(destWalletId ? [destWalletId] : [])]),
      )
      const walletSnaps = new Map<string, DocumentSnapshot<DocumentData>>()
      for (const wId of walletIds) {
        walletSnaps.set(wId, await tx.get(doc(walletsColRef(userId), wId)))
      }

      const catSnap = categoryId
        ? await tx.get(doc(categoriesColRef(userId), categoryId))
        : null

      const sourceSnap = walletSnaps.get(input.walletId)
      const sourceData = sourceSnap?.data()
      if (!sourceSnap?.exists() || !sourceData) {
        throw new DompetkuError('Dompet sumber tidak ditemukan.')
      }
      if (sourceData.is_archived) {
        throw new DompetkuError(
          'Tidak dapat mencatat transaksi ke dompet yang sudah diarsipkan.',
        )
      }

      let destData: DocumentData | undefined
      if (destWalletId) {
        const destSnap = walletSnaps.get(destWalletId)
        destData = destSnap?.data()
        if (!destSnap?.exists() || !destData) {
          throw new DompetkuError('Dompet tujuan tidak ditemukan.')
        }
        if (destData.is_archived) {
          throw new DompetkuError(
            'Tidak dapat mentransfer ke dompet yang sudah diarsipkan.',
          )
        }
      }

      let catData: DocumentData | undefined
      if (catSnap) {
        catData = catSnap.data()
        if (!catSnap.exists() || !catData) {
          throw new DompetkuError('Kategori tidak ditemukan.')
        }
        if (catData.is_archived) {
          throw new DompetkuError(
            'Tidak dapat menggunakan kategori yang sudah diarsipkan.',
          )
        }
        if (catData.type !== input.type) {
          throw new DompetkuError('Tipe kategori tidak cocok dengan tipe transaksi.')
        }
      }

      const deltas = new Map<string, number>()
      accumulateBalanceDelta(deltas, {
        walletId: input.walletId,
        destinationWalletId: destWalletId,
        type: input.type,
        amount: input.amount,
        multiplier: 1,
      })

      for (const [wId, delta] of deltas.entries()) {
        if (delta === 0) continue
        const currentBalance = Number(walletSnaps.get(wId)?.data()?.current_balance ?? 0)
        tx.update(doc(walletsColRef(userId), wId), {
          current_balance: currentBalance + delta,
          updated_at: serverTimestamp(),
        })
      }

      tx.set(txRef, {
        user_id: userId,
        wallet_id: input.walletId,
        destination_wallet_id: destWalletId,
        category_id: categoryId,
        type: input.type,
        amount: input.amount,
        transaction_date: Timestamp.fromDate(input.transactionDate),
        note: noteValue,
        created_at: serverTimestamp(),
        updated_at: serverTimestamp(),
      })

      return {
        id: txRef.id,
        userId,
        walletId: input.walletId,
        destinationWalletId: destWalletId,
        categoryId,
        type: input.type,
        amount: input.amount,
        transactionDate: input.transactionDate,
        note: noteValue,
        walletName: (sourceData.name as string) ?? null,
        destinationWalletName: (destData?.name as string) ?? null,
        categoryName: (catData?.name as string) ?? null,
        categoryIconName: (catData?.icon_name as string) ?? null,
        categoryColorHex: (catData?.color_hex as string) ?? null,
      }
    })
  } catch (error) {
    throw mapFirebaseError(error)
  }
}

export async function updateTransaction(
  id: string,
  input: TransactionInput,
): Promise<TransactionItem> {
  try {
    validateTransactionInput(input)
    const userId = requireUserId()
    const trimmedNote = input.note?.trim() ?? ''
    const noteValue = trimmedNote.length > 0 ? trimmedNote : null
    const destWalletId = input.type === 'transfer' ? input.destinationWalletId : null
    const categoryId = input.type === 'transfer' ? null : input.categoryId

    const txRef = doc(transactionsColRef(userId), id)
    return await runTransaction(db, async (tx) => {
      const existingSnap = await tx.get(txRef)
      const existingData = existingSnap.data()
      if (!existingSnap.exists() || !existingData) {
        throw new DompetkuError('Transaksi tidak ditemukan.')
      }

      const oldWalletId = String(existingData.wallet_id)
      const oldDestWalletId =
        typeof existingData.destination_wallet_id === 'string'
          ? existingData.destination_wallet_id
          : null
      const oldCategoryId =
        typeof existingData.category_id === 'string' ? existingData.category_id : null
      const oldType: TransactionType =
        existingData.type === 'income' || existingData.type === 'transfer'
          ? existingData.type
          : 'expense'
      const oldAmount = Number(existingData.amount ?? 0)

      const walletIds = Array.from(
        new Set([
          oldWalletId,
          ...(oldDestWalletId ? [oldDestWalletId] : []),
          input.walletId,
          ...(destWalletId ? [destWalletId] : []),
        ]),
      )

      const walletSnaps = new Map<string, DocumentSnapshot<DocumentData>>()
      for (const wId of walletIds) {
        walletSnaps.set(wId, await tx.get(doc(walletsColRef(userId), wId)))
      }

      const catSnap = categoryId
        ? await tx.get(doc(categoriesColRef(userId), categoryId))
        : null

      const sourceSnap = walletSnaps.get(input.walletId)
      const sourceData = sourceSnap?.data()
      if (!sourceSnap?.exists() || !sourceData) {
        throw new DompetkuError('Dompet sumber tidak ditemukan.')
      }
      if (sourceData.is_archived && input.walletId !== oldWalletId) {
        throw new DompetkuError(
          'Tidak dapat memindahkan transaksi ke dompet yang sudah diarsipkan.',
        )
      }

      let destData: DocumentData | undefined
      if (destWalletId) {
        const destSnap = walletSnaps.get(destWalletId)
        destData = destSnap?.data()
        if (!destSnap?.exists() || !destData) {
          throw new DompetkuError('Dompet tujuan tidak ditemukan.')
        }
        if (destData.is_archived && destWalletId !== oldDestWalletId) {
          throw new DompetkuError(
            'Tidak dapat mentransfer ke dompet yang sudah diarsipkan.',
          )
        }
      }

      let catData: DocumentData | undefined
      if (catSnap) {
        catData = catSnap.data()
        if (!catSnap.exists() || !catData) {
          throw new DompetkuError('Kategori tidak ditemukan.')
        }
        if (catData.is_archived && categoryId !== oldCategoryId) {
          throw new DompetkuError(
            'Tidak dapat menggunakan kategori yang sudah diarsipkan.',
          )
        }
        if (catData.type !== input.type) {
          throw new DompetkuError('Tipe kategori tidak cocok dengan tipe transaksi.')
        }
      }

      const deltas = new Map<string, number>()
      accumulateBalanceDelta(deltas, {
        walletId: oldWalletId,
        destinationWalletId: oldDestWalletId,
        type: oldType,
        amount: oldAmount,
        multiplier: -1,
      })
      accumulateBalanceDelta(deltas, {
        walletId: input.walletId,
        destinationWalletId: destWalletId,
        type: input.type,
        amount: input.amount,
        multiplier: 1,
      })

      for (const [wId, delta] of deltas.entries()) {
        if (delta === 0) continue
        const walletData = walletSnaps.get(wId)?.data()
        if (!walletData) continue
        const currentBalance = Number(walletData.current_balance ?? 0)
        tx.update(doc(walletsColRef(userId), wId), {
          current_balance: currentBalance + delta,
          updated_at: serverTimestamp(),
        })
      }

      tx.update(txRef, {
        wallet_id: input.walletId,
        destination_wallet_id: destWalletId,
        category_id: categoryId,
        type: input.type,
        amount: input.amount,
        transaction_date: Timestamp.fromDate(input.transactionDate),
        note: noteValue,
        updated_at: serverTimestamp(),
      })

      return {
        id,
        userId,
        walletId: input.walletId,
        destinationWalletId: destWalletId,
        categoryId,
        type: input.type,
        amount: input.amount,
        transactionDate: input.transactionDate,
        note: noteValue,
        walletName: (sourceData.name as string) ?? null,
        destinationWalletName: (destData?.name as string) ?? null,
        categoryName: (catData?.name as string) ?? null,
        categoryIconName: (catData?.icon_name as string) ?? null,
        categoryColorHex: (catData?.color_hex as string) ?? null,
      }
    })
  } catch (error) {
    throw mapFirebaseError(error)
  }
}

export async function deleteTransaction(id: string): Promise<void> {
  try {
    const userId = requireUserId()
    const txRef = doc(transactionsColRef(userId), id)

    await runTransaction(db, async (tx) => {
      const snap = await tx.get(txRef)
      const data = snap.data()
      if (!snap.exists() || !data) return

      const walletId = String(data.wallet_id)
      const destWalletId =
        typeof data.destination_wallet_id === 'string' ? data.destination_wallet_id : null
      const type: TransactionType =
        data.type === 'income' || data.type === 'transfer' ? data.type : 'expense'
      const amount = Number(data.amount ?? 0)

      const walletIds = Array.from(
        new Set([walletId, ...(destWalletId ? [destWalletId] : [])]),
      )
      const walletSnaps = new Map<string, DocumentSnapshot<DocumentData>>()
      for (const wId of walletIds) {
        walletSnaps.set(wId, await tx.get(doc(walletsColRef(userId), wId)))
      }

      const deltas = new Map<string, number>()
      accumulateBalanceDelta(deltas, {
        walletId,
        destinationWalletId: destWalletId,
        type,
        amount,
        multiplier: -1,
      })

      for (const [wId, delta] of deltas.entries()) {
        if (delta === 0) continue
        const walletSnap = walletSnaps.get(wId)
        const walletData = walletSnap?.data()
        if (!walletSnap?.exists() || !walletData) continue
        const currentBalance = Number(walletData.current_balance ?? 0)
        tx.update(doc(walletsColRef(userId), wId), {
          current_balance: currentBalance + delta,
          updated_at: serverTimestamp(),
        })
      }

      tx.delete(txRef)
    })
  } catch (error) {
    throw mapFirebaseError(error)
  }
}
