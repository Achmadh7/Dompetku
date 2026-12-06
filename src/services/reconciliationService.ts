import { doc, getDocs, serverTimestamp, writeBatch } from 'firebase/firestore'
import { db } from '../lib/firebase'
import {
  DompetkuError,
  type TransactionItem,
  type TransactionType,
  type Wallet,
  type WalletReconciliationItem,
} from '../types/dompetku'
import { ensureSystemCategory } from './categoryService'
import { invalidateCachePrefix } from './dataStore'
import {
  mapFirebaseError,
  parseFirestoreDate,
  requireUserId,
  transactionsColRef,
  walletsColRef,
  withTimeout,
} from './firestoreHelpers'
import { rebuildMonthlyAggregates } from './monthlyAggregateService'
import { createTransaction } from './transactionService'
import { fetchAllWalletsRaw } from './walletService'

export function computeExpectedWalletBalances(
  wallets: Wallet[],
  transactions: Pick<
    TransactionItem,
    'walletId' | 'destinationWalletId' | 'type' | 'amount'
  >[],
): WalletReconciliationItem[] {
  const expectedById = new Map<string, number>()
  for (const w of wallets) {
    expectedById.set(w.id, w.initialBalance)
  }

  for (const tx of transactions) {
    if (tx.type === 'income') {
      if (expectedById.has(tx.walletId)) {
        expectedById.set(tx.walletId, (expectedById.get(tx.walletId) ?? 0) + tx.amount)
      }
    } else if (tx.type === 'expense') {
      if (expectedById.has(tx.walletId)) {
        expectedById.set(tx.walletId, (expectedById.get(tx.walletId) ?? 0) - tx.amount)
      }
    } else if (tx.type === 'transfer') {
      if (expectedById.has(tx.walletId)) {
        expectedById.set(tx.walletId, (expectedById.get(tx.walletId) ?? 0) - tx.amount)
      }
      if (tx.destinationWalletId && expectedById.has(tx.destinationWalletId)) {
        expectedById.set(
          tx.destinationWalletId,
          (expectedById.get(tx.destinationWalletId) ?? 0) + tx.amount,
        )
      }
    }
  }

  return wallets.map((w) => {
    const expectedBalance = Math.round((expectedById.get(w.id) ?? w.initialBalance) * 100) / 100
    const recordedBalance = Math.round(w.currentBalance * 100) / 100
    const discrepancy = Math.round((recordedBalance - expectedBalance) * 100) / 100
    return {
      walletId: w.id,
      walletName: w.name,
      initialBalance: w.initialBalance,
      recordedBalance,
      expectedBalance,
      discrepancy,
    }
  })
}

export async function reconcileWalletBalances(options?: {
  applyRepair?: boolean
  rebuildAggregates?: boolean
}): Promise<WalletReconciliationItem[]> {
  try {
    const userId = requireUserId()
    const [wallets, txSnap] = await Promise.all([
      fetchAllWalletsRaw(userId),
      withTimeout(getDocs(transactionsColRef(userId))),
    ])

    const transactions = txSnap.docs.map((d) => {
      const data = d.data()
      const type: TransactionType =
        data.type === 'income' || data.type === 'transfer' ? data.type : 'expense'
      return {
        walletId: String(data.wallet_id ?? ''),
        destinationWalletId:
          typeof data.destination_wallet_id === 'string' ? data.destination_wallet_id : null,
        type,
        amount: Number(data.amount ?? 0),
        transactionDate: parseFirestoreDate(data.transaction_date) ?? new Date(),
      }
    })

    const report = computeExpectedWalletBalances(wallets, transactions)

    if (options?.applyRepair) {
      const mismatched = report.filter((item) => Math.abs(item.discrepancy) >= 0.01)
      if (mismatched.length > 0) {
        const batch = writeBatch(db)
        for (const item of mismatched) {
          batch.update(doc(walletsColRef(userId), item.walletId), {
            current_balance: item.expectedBalance,
            updated_at: serverTimestamp(),
          })
        }
        await withTimeout(batch.commit())
        invalidateCachePrefix(userId, 'wallets')
      }
    }

    if (options?.rebuildAggregates) {
      await rebuildMonthlyAggregates()
    }

    return report
  } catch (error) {
    throw mapFirebaseError(error)
  }
}

/**
 * Adjusts a wallet's balance to match real-world cash/bank balance by creating an
 * automatic system transaction under the category 'Penyesuaian Saldo'.
 */
export async function adjustWalletRealBalance(params: {
  walletId: string
  actualBalance: number
  note?: string
}): Promise<{ diff: number; transactionId: string | null }> {
  try {
    const userId = requireUserId()
    if (!Number.isFinite(params.actualBalance)) {
      throw new DompetkuError('Nominal saldo riil tidak valid.')
    }

    const wallets = await fetchAllWalletsRaw(userId)
    const wallet = wallets.find((w) => w.id === params.walletId)
    if (!wallet) {
      throw new DompetkuError('Dompet tidak ditemukan.')
    }
    if (wallet.isArchived) {
      throw new DompetkuError('Aktifkan dompet terlebih dahulu sebelum menyesuaikan saldo.')
    }

    const diff = Math.round((params.actualBalance - wallet.currentBalance) * 100) / 100
    if (Math.abs(diff) < 0.01) {
      return { diff: 0, transactionId: null }
    }

    const txType = diff > 0 ? 'income' : 'expense'
    const adjustmentCat = await ensureSystemCategory({
      name: 'Penyesuaian Saldo',
      type: txType,
      iconName: 'tune',
      colorHex: '#0F766E',
    })

    const tx = await createTransaction({
      walletId: wallet.id,
      destinationWalletId: null,
      categoryId: adjustmentCat.id,
      type: txType,
      amount: Math.abs(diff),
      transactionDate: new Date(),
      note: params.note?.trim() || `Penyesuaian saldo riil ${wallet.name}`,
    })

    return { diff, transactionId: tx.id }
  } catch (error) {
    throw mapFirebaseError(error)
  }
}
