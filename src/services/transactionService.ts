import {
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  startAfter,
  Timestamp,
  where,
  type DocumentData,
  type DocumentSnapshot,
  type QueryConstraint,
} from 'firebase/firestore'
import { db } from '../lib/firebase'
import { getPeriodRange } from '../lib/formatters'
import { formatPeriodKey, getPeriodFromDate, isDateInPeriod } from '../lib/timezone'
import {
  DompetkuError,
  type Category,
  type MonthPeriod,
  type SplitTransactionInput,
  type TransactionInput,
  type TransactionItem,
  type TransactionType,
  type Wallet,
} from '../types/dompetku'
import { ensureSystemCategory, fetchAllCategoriesRaw } from './categoryService'
import { getOrLoadCached, invalidateCachePrefix } from './dataStore'
import {
  MAX_MONETARY_AMOUNT,
  categoriesColRef,
  mapFirebaseError,
  monthlyAggregatesColRef,
  parseFirestoreDate,
  requireUserId,
  transactionsColRef,
  walletsColRef,
  withTimeout,
} from './firestoreHelpers'
import {
  buildNextMonthlyAggregatePayload,
  ensureMonthlyAggregateSeededForPeriod,
  type AggregateDeltaItem,
} from './monthlyAggregateService'
import {
  enqueueOfflineTransaction,
  flushOutboxEntries,
  generateClientRequestId,
  listOutboxEntries,
  type OutboxFlushResult,
} from './outboxService'
import { fetchAllWalletsRaw } from './walletService'

function validateTransactionInput(input: TransactionInput): void {
  if (!Number.isFinite(input.amount) || input.amount <= 0 || input.amount > MAX_MONETARY_AMOUNT) {
    throw new DompetkuError('Nominal transaksi harus lebih dari 0 dan valid.')
  }
  if (input.note && input.note.trim().length > 280) {
    throw new DompetkuError('Catatan maksimal 280 karakter.')
  }
  if (input.feeAmount !== undefined && input.feeAmount !== null) {
    if (
      !Number.isFinite(input.feeAmount) ||
      input.feeAmount < 0 ||
      input.feeAmount > MAX_MONETARY_AMOUNT
    ) {
      throw new DompetkuError('Biaya admin tidak valid.')
    }
  }
  if (input.type === 'transfer') {
    if (!input.destinationWalletId || input.destinationWalletId === input.walletId) {
      throw new DompetkuError('Transfer harus memilih dompet tujuan yang berbeda.')
    }
  } else if (!input.categoryId) {
    throw new DompetkuError('Transaksi pemasukan atau pengeluaran wajib memilih kategori.')
  }
}

export function validateSplitTransactionInput(input: SplitTransactionInput): void {
  if (!Number.isFinite(input.totalAmount) || input.totalAmount <= 0 || input.totalAmount > MAX_MONETARY_AMOUNT) {
    throw new DompetkuError('Total nominal split harus lebih dari Rp 0.')
  }
  if (!input.walletId) {
    throw new DompetkuError('Dompet sumber wajib dipilih.')
  }
  if (!Array.isArray(input.allocations) || input.allocations.length < 2) {
    throw new DompetkuError('Split transaksi memerlukan minimal 2 kategori alokasi.')
  }
  if (input.allocations.length > 15) {
    throw new DompetkuError('Split transaksi maksimal 15 baris alokasi dalam satu transaksi.')
  }
  let sum = 0
  for (const alloc of input.allocations) {
    if (!alloc.categoryId) {
      throw new DompetkuError('Setiap baris split harus memiliki kategori.')
    }
    if (!Number.isFinite(alloc.amount) || alloc.amount <= 0) {
      throw new DompetkuError('Nominal setiap baris split harus lebih dari Rp 0.')
    }
    sum += alloc.amount
  }
  if (Math.abs(sum - input.totalAmount) > 0.01) {
    throw new DompetkuError('Jumlah total alokasi split harus sama persis dengan total nominal.')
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

export function findPotentialDuplicateTransaction(
  candidate: Pick<
    TransactionInput,
    'walletId' | 'destinationWalletId' | 'categoryId' | 'type' | 'amount' | 'transactionDate' | 'note'
  >,
  existingTransactions: TransactionItem[],
  windowMs = 120_000,
): TransactionItem | null {
  const candidateTime = candidate.transactionDate.getTime()
  const candidateNote = (candidate.note ?? '').trim().toLowerCase()

  for (const existing of existingTransactions) {
    if (existing.type !== candidate.type) continue
    if (existing.walletId !== candidate.walletId) continue
    if (Math.abs(existing.amount - candidate.amount) > 0.009) continue
    if (candidate.type === 'transfer') {
      if (existing.destinationWalletId !== candidate.destinationWalletId) continue
    } else if (existing.categoryId !== candidate.categoryId) {
      continue
    }
    const existingNote = (existing.note ?? '').trim().toLowerCase()
    if (existingNote !== candidateNote) continue

    const diff = Math.abs(existing.transactionDate.getTime() - candidateTime)
    if (diff <= windowMs) {
      return existing
    }
  }

  return null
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
    feeAmount: typeof data.fee_amount === 'number' ? data.fee_amount : null,
    linkedTransactionId:
      typeof data.linked_transaction_id === 'string' ? data.linked_transaction_id : null,
    splitGroupId: typeof data.split_group_id === 'string' ? data.split_group_id : null,
    dedupHash: typeof data.dedup_hash === 'string' ? data.dedup_hash : null,
    clientRequestId: typeof data.client_request_id === 'string' ? data.client_request_id : null,
    recurringRuleId: typeof data.recurring_rule_id === 'string' ? data.recurring_rule_id : null,
    debtId: typeof data.debt_id === 'string' ? data.debt_id : null,
    goalId: typeof data.goal_id === 'string' ? data.goal_id : null,
  }
}

function invalidateTransactionCaches(userId: string): void {
  invalidateCachePrefix(userId, 'tx:')
  invalidateCachePrefix(userId, 'wallets')
  invalidateCachePrefix(userId, 'aggregates:')
  invalidateCachePrefix(userId, 'budgets')
}

export async function fetchMonthlyTransactions(period: MonthPeriod): Promise<TransactionItem[]> {
  try {
    const userId = requireUserId()
    const periodKey = formatPeriodKey(period)

    const items = await getOrLoadCached(userId, `tx:${periodKey}`, async () => {
      const { start, endExclusive } = getPeriodRange(period)
      const startTs = Timestamp.fromDate(start)
      const endTs = Timestamp.fromDate(endExclusive)

      const txQuery = query(
        transactionsColRef(userId),
        where('transaction_date', '>=', startTs),
        where('transaction_date', '<', endTs),
        orderBy('transaction_date', 'desc'),
      )

      const [txSnap, wallets, categories] = await Promise.all([
        withTimeout(getDocs(txQuery)),
        fetchAllWalletsRaw(userId),
        fetchAllCategoriesRaw(userId),
      ])

      const walletById = new Map(wallets.map((w) => [w.id, w]))
      const categoryById = new Map(categories.map((c) => [c.id, c]))

      const rows = txSnap.docs.map((docSnap) => ({
        item: mapTransactionDoc(docSnap, userId, walletById, categoryById),
        createdAt: parseFirestoreDate(docSnap.data().created_at)?.getTime() ?? 0,
      }))

      // Merge any pending offline outbox items for this period
      const outboxEntries = await listOutboxEntries(userId)
      const existingIds = new Set(rows.map((r) => r.item.id))
      for (const entry of outboxEntries) {
        if (existingIds.has(entry.clientRequestId)) continue
        const txDate = new Date(entry.input.transactionDateIso)
        if (!isDateInPeriod(txDate, period)) continue
        const w = walletById.get(entry.input.walletId)
        const dw = entry.input.destinationWalletId
          ? walletById.get(entry.input.destinationWalletId)
          : undefined
        const cat = entry.input.categoryId ? categoryById.get(entry.input.categoryId) : undefined
        rows.push({
          item: {
            id: entry.clientRequestId,
            userId,
            walletId: entry.input.walletId,
            destinationWalletId: entry.input.destinationWalletId,
            categoryId: entry.input.categoryId,
            type: entry.input.type,
            amount: entry.input.amount,
            transactionDate: txDate,
            note: entry.input.note,
            walletName: w?.name ?? null,
            destinationWalletName: dw?.name ?? null,
            categoryName: cat?.name ?? null,
            categoryIconName: cat?.iconName ?? null,
            categoryColorHex: cat?.colorHex ?? null,
            feeAmount: entry.input.feeAmount ?? null,
            clientRequestId: entry.clientRequestId,
            pendingSync: true,
          },
          createdAt: new Date(entry.createdAtIso).getTime(),
        })
      }

      rows.sort((a, b) => {
        const dateCmp = b.item.transactionDate.getTime() - a.item.transactionDate.getTime()
        if (dateCmp !== 0) return dateCmp
        return b.createdAt - a.createdAt
      })

      return rows.map((entry) => entry.item)
    })

    return items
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
    const feeAmount =
      input.type === 'transfer' && input.feeAmount && input.feeAmount > 0
        ? input.feeAmount
        : 0
    const clientRequestId = input.clientRequestId?.trim() || generateClientRequestId()

    // Offline-first: Firestore Web SDK rejects runTransaction while offline.
    // Persist idempotent entry in Outbox Queue using deterministic clientRequestId.
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      const queued = await enqueueOfflineTransaction(userId, {
        ...input,
        note: noteValue,
        destinationWalletId: destWalletId,
        categoryId,
        feeAmount: feeAmount > 0 ? feeAmount : null,
        clientRequestId,
      })
      invalidateTransactionCaches(userId)
      return {
        id: queued.clientRequestId,
        userId,
        walletId: input.walletId,
        destinationWalletId: destWalletId,
        categoryId,
        type: input.type,
        amount: input.amount,
        transactionDate: input.transactionDate,
        note: noteValue,
        walletName: null,
        destinationWalletName: null,
        categoryName: null,
        categoryIconName: null,
        categoryColorHex: null,
        feeAmount: feeAmount > 0 ? feeAmount : null,
        clientRequestId: queued.clientRequestId,
        pendingSync: true,
      }
    }

    let resolvedFeeCategoryId: string | null = null
    if (feeAmount > 0) {
      if (input.feeCategoryId) {
        resolvedFeeCategoryId = input.feeCategoryId
      } else {
        const feeCategory = await ensureSystemCategory({
          name: 'Biaya Admin',
          type: 'expense',
          iconName: 'receipt_long',
          colorHex: '#64748B',
        })
        resolvedFeeCategoryId = feeCategory.id
      }
    }

    const txRef = doc(transactionsColRef(userId), clientRequestId)
    const feeTxRef = feeAmount > 0 ? doc(transactionsColRef(userId), `${clientRequestId}_fee`) : null
    const period = getPeriodFromDate(input.transactionDate)
    const aggRef = doc(monthlyAggregatesColRef(userId), formatPeriodKey(period))
    await ensureMonthlyAggregateSeededForPeriod(userId, period)

    const created = await runTransaction(db, async (tx) => {
      // Idempotency guard: if this clientRequestId was already committed, return it without re-applying deltas!
      const existingTxSnap = await tx.get(txRef)
      if (existingTxSnap.exists()) {
        const existingData = existingTxSnap.data()
        return {
          id: existingTxSnap.id,
          userId,
          walletId: String(existingData.wallet_id ?? input.walletId),
          destinationWalletId:
            typeof existingData.destination_wallet_id === 'string'
              ? existingData.destination_wallet_id
              : null,
          categoryId:
            typeof existingData.category_id === 'string' ? existingData.category_id : null,
          type: (existingData.type ?? input.type) as TransactionType,
          amount: Number(existingData.amount ?? input.amount),
          transactionDate:
            parseFirestoreDate(existingData.transaction_date) ?? input.transactionDate,
          note: typeof existingData.note === 'string' ? existingData.note : null,
          walletName: null,
          destinationWalletName: null,
          categoryName: null,
          categoryIconName: null,
          categoryColorHex: null,
          feeAmount: typeof existingData.fee_amount === 'number' ? existingData.fee_amount : null,
          linkedTransactionId:
            typeof existingData.linked_transaction_id === 'string'
              ? existingData.linked_transaction_id
              : null,
          clientRequestId,
        }
      }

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
      const feeCatSnap = resolvedFeeCategoryId
        ? await tx.get(doc(categoriesColRef(userId), resolvedFeeCategoryId))
        : null
      const aggSnap = await tx.get(aggRef)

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

      if (feeAmount > 0 && (!feeCatSnap?.exists() || feeCatSnap.data()?.type !== 'expense')) {
        throw new DompetkuError('Kategori biaya admin tidak valid.')
      }

      const deltas = new Map<string, number>()
      accumulateBalanceDelta(deltas, {
        walletId: input.walletId,
        destinationWalletId: destWalletId,
        type: input.type,
        amount: input.amount,
        multiplier: 1,
      })
      if (feeAmount > 0) {
        accumulateBalanceDelta(deltas, {
          walletId: input.walletId,
          destinationWalletId: null,
          type: 'expense',
          amount: feeAmount,
          multiplier: 1,
        })
      }

      for (const [wId, delta] of deltas.entries()) {
        if (delta === 0) continue
        const currentBalance = Number(walletSnaps.get(wId)?.data()?.current_balance ?? 0)
        tx.update(doc(walletsColRef(userId), wId), {
          current_balance: currentBalance + delta,
          updated_at: serverTimestamp(),
        })
      }

      const mainPayload: Record<string, unknown> = {
        user_id: userId,
        wallet_id: input.walletId,
        destination_wallet_id: destWalletId,
        category_id: categoryId,
        type: input.type,
        amount: input.amount,
        transaction_date: Timestamp.fromDate(input.transactionDate),
        note: noteValue,
        client_request_id: clientRequestId,
        created_at: serverTimestamp(),
        updated_at: serverTimestamp(),
      }
      if (feeAmount > 0 && feeTxRef) {
        mainPayload.fee_amount = feeAmount
        mainPayload.linked_transaction_id = feeTxRef.id
      }
      if (input.dedupHash) mainPayload.dedup_hash = input.dedupHash
      if (input.recurringRuleId) mainPayload.recurring_rule_id = input.recurringRuleId
      if (input.debtId) mainPayload.debt_id = input.debtId
      if (input.goalId) mainPayload.goal_id = input.goalId

      tx.set(txRef, mainPayload)

      const aggDeltas: AggregateDeltaItem[] = [
        {
          period,
          type: input.type,
          amount: input.amount,
          categoryId,
          multiplier: 1,
        },
      ]

      if (feeAmount > 0 && feeTxRef && resolvedFeeCategoryId) {
        const feeNote = noteValue
          ? `Biaya admin: ${noteValue}`.slice(0, 280)
          : `Biaya admin transfer ke ${String(destData?.name ?? 'dompet tujuan')}`
        tx.set(feeTxRef, {
          user_id: userId,
          wallet_id: input.walletId,
          destination_wallet_id: null,
          category_id: resolvedFeeCategoryId,
          type: 'expense',
          amount: feeAmount,
          transaction_date: Timestamp.fromDate(input.transactionDate),
          note: feeNote,
          linked_transaction_id: txRef.id,
          client_request_id: feeTxRef.id,
          created_at: serverTimestamp(),
          updated_at: serverTimestamp(),
        })
        aggDeltas.push({
          period,
          type: 'expense',
          amount: feeAmount,
          categoryId: resolvedFeeCategoryId,
          multiplier: 1,
        })
      }

      tx.set(
        aggRef,
        buildNextMonthlyAggregatePayload({
          userId,
          period,
          existingData: aggSnap.exists() ? aggSnap.data() : undefined,
          deltas: aggDeltas,
        }),
      )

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
        feeAmount: feeAmount > 0 ? feeAmount : null,
        linkedTransactionId: feeTxRef?.id ?? null,
        clientRequestId,
      }
    })

    invalidateTransactionCaches(userId)
    return created
  } catch (error) {
    throw mapFirebaseError(error)
  }
}

export async function createSplitTransaction(
  input: SplitTransactionInput,
): Promise<TransactionItem[]> {
  try {
    validateSplitTransactionInput(input)
    const userId = requireUserId()
    const splitGroupId = generateClientRequestId()
    const baseNote = input.note?.trim() ?? ''
    const period = getPeriodFromDate(input.transactionDate)
    const aggRef = doc(monthlyAggregatesColRef(userId), formatPeriodKey(period))
    await ensureMonthlyAggregateSeededForPeriod(userId, period)

    const items = await runTransaction(db, async (tx) => {
      const walletRef = doc(walletsColRef(userId), input.walletId)
      const walletSnap = await tx.get(walletRef)
      const walletData = walletSnap.data()
      if (!walletSnap.exists() || !walletData) {
        throw new DompetkuError('Dompet sumber tidak ditemukan.')
      }
      if (walletData.is_archived) {
        throw new DompetkuError('Tidak dapat mencatat transaksi ke dompet yang sudah diarsipkan.')
      }

      const uniqueCatIds = Array.from(new Set(input.allocations.map((a) => a.categoryId)))
      const catSnaps = new Map<string, DocumentSnapshot<DocumentData>>()
      for (const cId of uniqueCatIds) {
        catSnaps.set(cId, await tx.get(doc(categoriesColRef(userId), cId)))
      }
      const aggSnap = await tx.get(aggRef)

      for (const cId of uniqueCatIds) {
        const snap = catSnaps.get(cId)
        const data = snap?.data()
        if (!snap?.exists() || !data) {
          throw new DompetkuError('Salah satu kategori split tidak ditemukan.')
        }
        if (data.is_archived) {
          throw new DompetkuError('Tidak dapat menggunakan kategori yang sudah diarsipkan.')
        }
        if (data.type !== input.type) {
          throw new DompetkuError('Tipe kategori split tidak cocok dengan tipe transaksi.')
        }
      }

      const deltas = new Map<string, number>()
      accumulateBalanceDelta(deltas, {
        walletId: input.walletId,
        destinationWalletId: null,
        type: input.type,
        amount: input.totalAmount,
        multiplier: 1,
      })

      const walletDelta = deltas.get(input.walletId) ?? 0
      const currentBalance = Number(walletData.current_balance ?? 0)
      tx.update(walletRef, {
        current_balance: currentBalance + walletDelta,
        updated_at: serverTimestamp(),
      })

      const createdItems: TransactionItem[] = []
      const aggDeltas: AggregateDeltaItem[] = []

      input.allocations.forEach((alloc, idx) => {
        const legId = `${splitGroupId}_${idx + 1}`
        const legRef = doc(transactionsColRef(userId), legId)
        const allocNote = alloc.note?.trim() || baseNote || null
        const catData = catSnaps.get(alloc.categoryId)?.data()

        tx.set(legRef, {
          user_id: userId,
          wallet_id: input.walletId,
          destination_wallet_id: null,
          category_id: alloc.categoryId,
          type: input.type,
          amount: alloc.amount,
          transaction_date: Timestamp.fromDate(input.transactionDate),
          note: allocNote ? allocNote.slice(0, 280) : null,
          split_group_id: splitGroupId,
          client_request_id: legId,
          created_at: serverTimestamp(),
          updated_at: serverTimestamp(),
        })

        aggDeltas.push({
          period,
          type: input.type,
          amount: alloc.amount,
          categoryId: alloc.categoryId,
          multiplier: 1,
        })

        createdItems.push({
          id: legId,
          userId,
          walletId: input.walletId,
          destinationWalletId: null,
          categoryId: alloc.categoryId,
          type: input.type,
          amount: alloc.amount,
          transactionDate: input.transactionDate,
          note: allocNote,
          walletName: (walletData.name as string) ?? null,
          destinationWalletName: null,
          categoryName: (catData?.name as string) ?? null,
          categoryIconName: (catData?.icon_name as string) ?? null,
          categoryColorHex: (catData?.color_hex as string) ?? null,
          splitGroupId,
          clientRequestId: legId,
        })
      })

      tx.set(
        aggRef,
        buildNextMonthlyAggregatePayload({
          userId,
          period,
          existingData: aggSnap.exists() ? aggSnap.data() : undefined,
          deltas: aggDeltas,
        }),
      )

      return createdItems
    })

    invalidateTransactionCaches(userId)
    return items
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
    const targetPeriod = getPeriodFromDate(input.transactionDate)
    await ensureMonthlyAggregateSeededForPeriod(userId, targetPeriod)

    const updated = await runTransaction(db, async (tx) => {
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
      const oldDate = parseFirestoreDate(existingData.transaction_date) ?? new Date()
      const linkedTxId =
        oldType === 'transfer' && typeof existingData.linked_transaction_id === 'string'
          ? existingData.linked_transaction_id
          : null

      const linkedRef = linkedTxId ? doc(transactionsColRef(userId), linkedTxId) : null
      const linkedSnap = linkedRef ? await tx.get(linkedRef) : null
      const linkedData = linkedSnap?.exists() ? linkedSnap.data() : undefined

      const walletIds = Array.from(
        new Set([
          oldWalletId,
          ...(oldDestWalletId ? [oldDestWalletId] : []),
          ...(linkedData?.wallet_id ? [String(linkedData.wallet_id)] : []),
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

      const oldPeriod = getPeriodFromDate(oldDate)
      const newPeriod = getPeriodFromDate(input.transactionDate)
      const oldPeriodKey = formatPeriodKey(oldPeriod)
      const newPeriodKey = formatPeriodKey(newPeriod)

      const oldAggRef = doc(monthlyAggregatesColRef(userId), oldPeriodKey)
      const newAggRef = doc(monthlyAggregatesColRef(userId), newPeriodKey)
      const oldAggSnap = await tx.get(oldAggRef)
      const newAggSnap = oldPeriodKey === newPeriodKey ? oldAggSnap : await tx.get(newAggRef)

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

      const oldPeriodAggDeltas: AggregateDeltaItem[] = [
        {
          period: oldPeriod,
          type: oldType,
          amount: oldAmount,
          categoryId: oldCategoryId,
          multiplier: -1,
        },
      ]
      const newPeriodAggDeltas: AggregateDeltaItem[] = [
        {
          period: newPeriod,
          type: input.type,
          amount: input.amount,
          categoryId,
          multiplier: 1,
        },
      ]

      const shouldRemoveLinkedFee =
        Boolean(linkedData && linkedRef) && (input.type !== 'transfer' || input.feeAmount === 0)
      const shouldSyncLinkedFee =
        Boolean(linkedData && linkedRef) && !shouldRemoveLinkedFee

      if (linkedData && linkedRef) {
        const linkedWalletId = String(linkedData.wallet_id)
        const linkedAmount = Number(linkedData.amount ?? 0)
        const linkedCatId =
          typeof linkedData.category_id === 'string' ? linkedData.category_id : null

        if (shouldRemoveLinkedFee) {
          accumulateBalanceDelta(deltas, {
            walletId: linkedWalletId,
            destinationWalletId: null,
            type: 'expense',
            amount: linkedAmount,
            multiplier: -1,
          })
          oldPeriodAggDeltas.push({
            period: oldPeriod,
            type: 'expense',
            amount: linkedAmount,
            categoryId: linkedCatId,
            multiplier: -1,
          })
        } else if (shouldSyncLinkedFee) {
          if (linkedWalletId !== input.walletId) {
            accumulateBalanceDelta(deltas, {
              walletId: linkedWalletId,
              destinationWalletId: null,
              type: 'expense',
              amount: linkedAmount,
              multiplier: -1,
            })
            accumulateBalanceDelta(deltas, {
              walletId: input.walletId,
              destinationWalletId: null,
              type: 'expense',
              amount: linkedAmount,
              multiplier: 1,
            })
          }
          if (oldPeriodKey !== newPeriodKey) {
            oldPeriodAggDeltas.push({
              period: oldPeriod,
              type: 'expense',
              amount: linkedAmount,
              categoryId: linkedCatId,
              multiplier: -1,
            })
            newPeriodAggDeltas.push({
              period: newPeriod,
              type: 'expense',
              amount: linkedAmount,
              categoryId: linkedCatId,
              multiplier: 1,
            })
          }
        }
      }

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

      const mainUpdate: Record<string, unknown> = {
        wallet_id: input.walletId,
        destination_wallet_id: destWalletId,
        category_id: categoryId,
        type: input.type,
        amount: input.amount,
        transaction_date: Timestamp.fromDate(input.transactionDate),
        note: noteValue,
        updated_at: serverTimestamp(),
      }
      if (shouldRemoveLinkedFee || input.type !== 'transfer') {
        mainUpdate.fee_amount = null
        mainUpdate.linked_transaction_id = null
      }
      tx.update(txRef, mainUpdate)

      if (linkedData && linkedRef) {
        if (shouldRemoveLinkedFee) {
          tx.delete(linkedRef)
        } else if (shouldSyncLinkedFee) {
          tx.update(linkedRef, {
            wallet_id: input.walletId,
            transaction_date: Timestamp.fromDate(input.transactionDate),
            updated_at: serverTimestamp(),
          })
        }
      }

      if (oldPeriodKey === newPeriodKey) {
        tx.set(
          newAggRef,
          buildNextMonthlyAggregatePayload({
            userId,
            period: newPeriod,
            existingData: newAggSnap.exists() ? newAggSnap.data() : undefined,
            deltas: [...oldPeriodAggDeltas, ...newPeriodAggDeltas],
          }),
        )
      } else {
        if (oldAggSnap.exists()) {
          tx.set(
            oldAggRef,
            buildNextMonthlyAggregatePayload({
              userId,
              period: oldPeriod,
              existingData: oldAggSnap.data(),
              deltas: oldPeriodAggDeltas,
            }),
          )
        }
        tx.set(
          newAggRef,
          buildNextMonthlyAggregatePayload({
            userId,
            period: newPeriod,
            existingData: newAggSnap.exists() ? newAggSnap.data() : undefined,
            deltas: newPeriodAggDeltas,
          }),
        )
      }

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

    invalidateTransactionCaches(userId)
    return updated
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
      const categoryId = typeof data.category_id === 'string' ? data.category_id : null
      const type: TransactionType =
        data.type === 'income' || data.type === 'transfer' ? data.type : 'expense'
      const amount = Number(data.amount ?? 0)
      const txDate = parseFirestoreDate(data.transaction_date) ?? new Date()
      const linkedTxId =
        type === 'transfer' && typeof data.linked_transaction_id === 'string'
          ? data.linked_transaction_id
          : null

      const linkedRef = linkedTxId ? doc(transactionsColRef(userId), linkedTxId) : null
      const linkedSnap = linkedRef ? await tx.get(linkedRef) : null
      const linkedData = linkedSnap?.exists() ? linkedSnap.data() : undefined

      const walletIds = Array.from(
        new Set([
          walletId,
          ...(destWalletId ? [destWalletId] : []),
          ...(linkedData?.wallet_id ? [String(linkedData.wallet_id)] : []),
        ]),
      )
      const walletSnaps = new Map<string, DocumentSnapshot<DocumentData>>()
      for (const wId of walletIds) {
        walletSnaps.set(wId, await tx.get(doc(walletsColRef(userId), wId)))
      }

      const period = getPeriodFromDate(txDate)
      const aggRef = doc(monthlyAggregatesColRef(userId), formatPeriodKey(period))
      const aggSnap = await tx.get(aggRef)

      const deltas = new Map<string, number>()
      accumulateBalanceDelta(deltas, {
        walletId,
        destinationWalletId: destWalletId,
        type,
        amount,
        multiplier: -1,
      })

      const aggDeltas: AggregateDeltaItem[] = [
        {
          period,
          type,
          amount,
          categoryId,
          multiplier: -1,
        },
      ]

      if (linkedData && linkedRef) {
        const linkedWalletId = String(linkedData.wallet_id)
        const linkedAmount = Number(linkedData.amount ?? 0)
        const linkedType: TransactionType =
          linkedData.type === 'income' || linkedData.type === 'transfer'
            ? linkedData.type
            : 'expense'
        const linkedCatId =
          typeof linkedData.category_id === 'string' ? linkedData.category_id : null

        accumulateBalanceDelta(deltas, {
          walletId: linkedWalletId,
          destinationWalletId: null,
          type: linkedType,
          amount: linkedAmount,
          multiplier: -1,
        })
        aggDeltas.push({
          period,
          type: linkedType,
          amount: linkedAmount,
          categoryId: linkedCatId,
          multiplier: -1,
        })
      }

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

      if (aggSnap.exists()) {
        tx.set(
          aggRef,
          buildNextMonthlyAggregatePayload({
            userId,
            period,
            existingData: aggSnap.data(),
            deltas: aggDeltas,
          }),
        )
      }

      tx.delete(txRef)
      if (linkedData && linkedRef) {
        tx.delete(linkedRef)
      }
    })

    invalidateTransactionCaches(userId)
  } catch (error) {
    throw mapFirebaseError(error)
  }
}

export interface TransactionSearchOptions {
  startDate?: Date
  endDate?: Date
  type?: TransactionType | 'all'
  walletId?: string
  categoryId?: string
  keyword?: string
  pageSize?: number
  cursor?: DocumentSnapshot<DocumentData> | null
}

export interface PaginatedTransactionsResult {
  items: TransactionItem[]
  nextCursor: DocumentSnapshot<DocumentData> | null
  hasMore: boolean
}

export async function searchTransactionsPaginated(
  options: TransactionSearchOptions = {},
): Promise<PaginatedTransactionsResult> {
  try {
    const userId = requireUserId()
    const pageSize = Math.min(100, Math.max(1, options.pageSize ?? 30))

    const constraints: QueryConstraint[] = []
    if (options.type && options.type !== 'all') {
      constraints.push(where('type', '==', options.type))
    } else if (options.walletId) {
      constraints.push(where('wallet_id', '==', options.walletId))
    } else if (options.categoryId) {
      constraints.push(where('category_id', '==', options.categoryId))
    }

    if (options.startDate) {
      constraints.push(where('transaction_date', '>=', Timestamp.fromDate(options.startDate)))
    }
    if (options.endDate) {
      constraints.push(where('transaction_date', '<=', Timestamp.fromDate(options.endDate)))
    }

    constraints.push(orderBy('transaction_date', 'desc'))
    if (options.cursor) {
      constraints.push(startAfter(options.cursor))
    }
    constraints.push(limit(pageSize + 1))

    const q = query(transactionsColRef(userId), ...constraints)
    const [snap, wallets, categories] = await Promise.all([
      withTimeout(getDocs(q)),
      fetchAllWalletsRaw(userId),
      fetchAllCategoriesRaw(userId),
    ])

    const walletById = new Map(wallets.map((w) => [w.id, w]))
    const categoryById = new Map(categories.map((c) => [c.id, c]))

    const hasMore = snap.docs.length > pageSize
    const pageDocs = hasMore ? snap.docs.slice(0, pageSize) : snap.docs
    const nextCursor = hasMore ? pageDocs[pageDocs.length - 1] ?? null : null

    const kw = (options.keyword ?? '').trim().toLowerCase()
    const items = pageDocs
      .map((d) => mapTransactionDoc(d, userId, walletById, categoryById))
      .filter((tx) => {
        if (options.walletId && tx.walletId !== options.walletId && tx.destinationWalletId !== options.walletId) {
          return false
        }
        if (options.categoryId && tx.categoryId !== options.categoryId) {
          return false
        }
        if (kw) {
          const haystack = [
            tx.note ?? '',
            tx.categoryName ?? '',
            tx.walletName ?? '',
            tx.destinationWalletName ?? '',
          ]
            .join(' ')
            .toLowerCase()
          if (!haystack.includes(kw)) return false
        }
        return true
      })

    return { items, nextCursor, hasMore }
  } catch (error) {
    throw mapFirebaseError(error)
  }
}

export async function syncPendingOutboxTransactions(): Promise<OutboxFlushResult> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return { flushed: 0, failed: 0, remaining: 0 }
  }
  const userId = requireUserId()
  const result = await flushOutboxEntries(userId, (txInput) => createTransaction(txInput))
  if (result.flushed > 0) {
    invalidateTransactionCaches(userId)
  }
  return result
}
