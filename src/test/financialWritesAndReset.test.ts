import { FirebaseError } from 'firebase/app'
import { beforeEach, describe, expect, it, vi } from 'vitest'

type DocRecord = Record<string, unknown>

const mockState = vi.hoisted(() => ({
  uid: 'u-fin-1' as string | null,
  docs: new Map<string, DocRecord>(),
  cancelAllScheduledReminders: vi.fn().mockResolvedValue(undefined),
  clearOutboxForUser: vi.fn().mockResolvedValue(undefined),
  autoIdCounter: 0,
}))

function makeRef(path: string) {
  const parts = path.split('/').filter(Boolean)
  return {
    __type: 'docRef',
    path,
    id: parts[parts.length - 1] ?? '',
  }
}

function makeSnap(ref: { path: string; id: string }) {
  const data = mockState.docs.get(ref.path)
  return {
    id: ref.id,
    ref,
    exists: () => data !== undefined,
    data: () => (data ? { ...data } : undefined),
  }
}

vi.mock('../lib/firebase', () => ({
  auth: {
    get currentUser() {
      return mockState.uid ? { uid: mockState.uid, email: 'test@example.com', displayName: 'Tester', photoURL: null } : null
    },
  },
  db: { __mockDb: true },
}))

vi.mock('firebase/firestore', () => {
  class MockTimestamp {
    private readonly _date: Date
    constructor(date: Date) {
      this._date = date
    }
    toDate() {
      return new Date(this._date.getTime())
    }
    static fromDate(date: Date) {
      return new MockTimestamp(date)
    }
  }

  return {
    Timestamp: MockTimestamp,
    serverTimestamp: () => new MockTimestamp(new Date('2026-12-07T00:00:00.000Z')),
    collection: (_db: unknown, ...segments: string[]) => ({
      __type: 'colRef',
      path: segments.join('/'),
    }),
    doc: (parent: unknown, ...segments: string[]) => {
      if (
        parent &&
        typeof parent === 'object' &&
        '__type' in parent &&
        (parent as { __type: unknown }).__type === 'colRef' &&
        'path' in parent
      ) {
        const base = String((parent as { path: unknown }).path)
        const id = segments[0] ?? `auto_${++mockState.autoIdCounter}`
        return makeRef(`${base}/${id}`)
      }
      return makeRef(segments.join('/'))
    },
    query: (col: { path: string }) => col,
    where: () => ({}),
    orderBy: () => ({}),
    limit: () => ({}),
    getDoc: async (ref: { path: string; id: string }) => makeSnap(ref),
    getDocs: async (col: { path: string }) => {
      const prefix = `${col.path}/`
      const matched: ReturnType<typeof makeSnap>[] = []
      for (const key of mockState.docs.keys()) {
        if (!key.startsWith(prefix)) continue
        const rest = key.slice(prefix.length)
        if (rest.includes('/')) continue
        matched.push(makeSnap(makeRef(key)))
      }
      return {
        empty: matched.length === 0,
        docs: matched,
      }
    },
    setDoc: async (ref: { path: string }, data: DocRecord, opts?: { merge?: boolean }) => {
      if (opts?.merge && mockState.docs.has(ref.path)) {
        mockState.docs.set(ref.path, { ...mockState.docs.get(ref.path), ...data })
      } else {
        mockState.docs.set(ref.path, { ...data })
      }
    },
    updateDoc: async (ref: { path: string }, data: DocRecord) => {
      const prev = mockState.docs.get(ref.path) ?? {}
      mockState.docs.set(ref.path, { ...prev, ...data })
    },
    deleteDoc: async (ref: { path: string }) => {
      mockState.docs.delete(ref.path)
    },
    writeBatch: () => {
      const ops: Array<() => void> = []
      return {
        set: (ref: { path: string }, data: DocRecord, opts?: { merge?: boolean }) => {
          ops.push(() => {
            if (opts?.merge && mockState.docs.has(ref.path)) {
              mockState.docs.set(ref.path, { ...mockState.docs.get(ref.path), ...data })
            } else {
              mockState.docs.set(ref.path, { ...data })
            }
          })
        },
        delete: (ref: { path: string }) => {
          ops.push(() => mockState.docs.delete(ref.path))
        },
        commit: async () => {
          for (const fn of ops) fn()
        },
      }
    },
    runTransaction: async (
      _db: unknown,
      fn: (tx: {
        get: (ref: { path: string; id: string }) => Promise<ReturnType<typeof makeSnap>>
        set: (ref: { path: string }, data: DocRecord) => void
        update: (ref: { path: string }, data: DocRecord) => void
        delete: (ref: { path: string }) => void
      }) => Promise<unknown>,
    ) => {
      const stagedWrites: Array<() => void> = []
      const tx = {
        get: async (ref: { path: string; id: string }) => makeSnap(ref),
        set: (ref: { path: string }, data: DocRecord) => {
          stagedWrites.push(() => mockState.docs.set(ref.path, { ...data }))
        },
        update: (ref: { path: string }, data: DocRecord) => {
          stagedWrites.push(() => {
            const prev = mockState.docs.get(ref.path) ?? {}
            mockState.docs.set(ref.path, { ...prev, ...data })
          })
        },
        delete: (ref: { path: string }) => {
          stagedWrites.push(() => mockState.docs.delete(ref.path))
        },
      }
      const result = await fn(tx)
      for (const write of stagedWrites) write()
      return result
    },
  }
})

vi.mock('../services/reminderService', () => ({
  cancelAllScheduledReminders: mockState.cancelAllScheduledReminders,
}))

vi.mock('../services/authService', () => ({
  reauthenticateCurrentUser: vi.fn().mockResolvedValue(undefined),
}))

vi.mock('../services/outboxService', async () => {
  const actual = await vi.importActual<typeof import('../services/outboxService')>(
    '../services/outboxService',
  )
  return {
    ...actual,
    clearOutboxForUser: mockState.clearOutboxForUser,
  }
})

import { Timestamp } from 'firebase/firestore'
import { payBill } from '../services/billService'
import { clearStoreCache } from '../services/dataStore'
import { mapFirebaseError } from '../services/firestoreHelpers'
import { payInstallment } from '../services/installmentService'
import {
  backfillMissingMonthlyAggregates,
  clearKnownAggregatePeriods,
} from '../services/monthlyAggregateService'
import { enqueueOfflineTransaction, listOutboxEntries } from '../services/outboxService'
import { clearSeedCache, resetAllUserData } from '../services/seeder'
import {
  createTransaction,
  deleteTransaction,
  updateTransaction,
} from '../services/transactionService'

const UID = 'u-fin-1'

function seedBasicWalletAndCategories() {
  mockState.docs.set(`users/${UID}`, { seeded: true, timezone: 'Asia/Jakarta' })
  mockState.docs.set(`users/${UID}/wallets/w1`, {
    user_id: UID,
    name: 'Tunai',
    type: 'cash',
    initial_balance: 1_000_000,
    current_balance: 1_000_000,
    color_hex: '#0F766E',
    icon_name: 'payments',
    sort_order: 0,
    is_archived: false,
  })
  mockState.docs.set(`users/${UID}/wallets/w2`, {
    user_id: UID,
    name: 'BCA',
    type: 'bank',
    initial_balance: 2_000_000,
    current_balance: 2_000_000,
    color_hex: '#0D9488',
    icon_name: 'account_balance',
    sort_order: 1,
    is_archived: false,
  })
  mockState.docs.set(`users/${UID}/categories/c_exp`, {
    user_id: UID,
    name: 'Makan & Minum',
    type: 'expense',
    icon_name: 'restaurant',
    color_hex: '#EA580C',
    sort_order: 1,
    is_default: true,
    is_archived: false,
  })
  mockState.docs.set(`users/${UID}/categories/c_inc`, {
    user_id: UID,
    name: 'Gaji',
    type: 'income',
    icon_name: 'payments',
    color_hex: '#047857',
    sort_order: 1,
    is_default: true,
    is_archived: false,
  })
}

describe('Financial Transactions, Bills, Installments & Reset (Batch 6)', () => {
  beforeEach(() => {
    mockState.uid = UID
    mockState.docs.clear()
    mockState.autoIdCounter = 0
    mockState.cancelAllScheduledReminders.mockClear()
    mockState.clearOutboxForUser.mockClear()
    clearStoreCache()
    clearKnownAggregatePeriods()
    clearSeedCache()
    seedBasicWalletAndCategories()
    Object.defineProperty(navigator, 'onLine', { value: true, configurable: true })
  })

  it('creates, updates, and deletes transactions atomically with idempotency guard', async () => {
    const txDate = new Date('2026-12-05T05:00:00.000Z')
    const created = await createTransaction({
      walletId: 'w1',
      destinationWalletId: null,
      categoryId: 'c_exp',
      type: 'expense',
      amount: 150_000,
      transactionDate: txDate,
      note: 'Makan siang',
      clientRequestId: 'req-tx-1',
    })

    expect(created.id).toBe('req-tx-1')
    expect(mockState.docs.get(`users/${UID}/wallets/w1`)?.current_balance).toBe(850_000)
    expect(mockState.docs.get(`users/${UID}/monthly_aggregates/2026-12`)?.total_expense).toBe(150_000)

    // Replay with the same clientRequestId must be idempotent (no second debit)
    await createTransaction({
      walletId: 'w1',
      destinationWalletId: null,
      categoryId: 'c_exp',
      type: 'expense',
      amount: 150_000,
      transactionDate: txDate,
      note: 'Makan siang',
      clientRequestId: 'req-tx-1',
    })
    expect(mockState.docs.get(`users/${UID}/wallets/w1`)?.current_balance).toBe(850_000)

    // Update transaction to move from w1 to w2 and change amount to 200k
    await updateTransaction('req-tx-1', {
      walletId: 'w2',
      destinationWalletId: null,
      categoryId: 'c_exp',
      type: 'expense',
      amount: 200_000,
      transactionDate: txDate,
      note: 'Makan malam',
    })
    expect(mockState.docs.get(`users/${UID}/wallets/w1`)?.current_balance).toBe(1_000_000)
    expect(mockState.docs.get(`users/${UID}/wallets/w2`)?.current_balance).toBe(1_800_000)
    expect(mockState.docs.get(`users/${UID}/monthly_aggregates/2026-12`)?.total_expense).toBe(200_000)

    // Delete reverses w2 balance and aggregate back to zero
    await deleteTransaction('req-tx-1')
    expect(mockState.docs.get(`users/${UID}/wallets/w2`)?.current_balance).toBe(2_000_000)
    expect(mockState.docs.get(`users/${UID}/monthly_aggregates/2026-12`)?.total_expense).toBe(0)
    expect(mockState.docs.has(`users/${UID}/transactions/req-tx-1`)).toBe(false)
  })

  it('removes pending offline outbox entry when deleting a pendingSync transaction while offline', async () => {
    await enqueueOfflineTransaction(UID, {
      walletId: 'w1',
      destinationWalletId: null,
      categoryId: 'c_exp',
      type: 'expense',
      amount: 40_000,
      transactionDate: new Date('2026-12-06T06:00:00.000Z'),
      note: 'Offline kopi',
      clientRequestId: 'req-offline-del',
    })
    expect((await listOutboxEntries(UID)).some((e) => e.clientRequestId === 'req-offline-del')).toBe(true)

    Object.defineProperty(navigator, 'onLine', { value: false, configurable: true })
    await deleteTransaction('req-offline-del')
    expect((await listOutboxEntries(UID)).some((e) => e.clientRequestId === 'req-offline-del')).toBe(false)
  })

  it('advances bill next_due_date correctly without skipping months on re-record and catching up overdue bills', async () => {
    mockState.docs.set(`users/${UID}/bills/bill_overdue`, {
      user_id: UID,
      title: 'Listrik',
      amount: 300_000,
      due_day: 10,
      wallet_id: 'w1',
      category_id: 'c_exp',
      next_due_date: Timestamp.fromDate(new Date('2026-10-10T02:00:00.000Z')),
      last_paid_at: null,
      last_paid_period: null,
      is_active: true,
      note: null,
    })

    const paid1 = await payBill({
      billId: 'bill_overdue',
      amount: 300_000,
      walletId: 'w1',
      categoryId: 'c_exp',
      date: new Date('2026-12-05T05:00:00.000Z'),
    })
    expect(paid1.lastPaidPeriod).toBe('2026-12')
    expect(paid1.nextDueDate.getUTCFullYear()).toBe(2027)
    expect(paid1.nextDueDate.getUTCMonth()).toBe(0) // January
    expect(mockState.docs.get(`users/${UID}/wallets/w1`)?.current_balance).toBe(700_000)

    const paid2 = await payBill({
      billId: 'bill_overdue',
      amount: 300_000,
      walletId: 'w1',
      categoryId: 'c_exp',
      date: new Date('2026-12-08T05:00:00.000Z'),
    })
    expect(paid2.nextDueDate.getUTCFullYear()).toBe(2027)
    expect(paid2.nextDueDate.getUTCMonth()).toBe(0) // Still January

    const paidBackdated = await payBill({
      billId: 'bill_overdue',
      amount: 300_000,
      walletId: 'w1',
      categoryId: 'c_exp',
      date: new Date('2026-11-05T05:00:00.000Z'),
    })
    expect(paidBackdated.lastPaidPeriod).toBe('2026-12')
    expect(paidBackdated.nextDueDate.getUTCFullYear()).toBe(2027)
    expect(paidBackdated.nextDueDate.getUTCMonth()).toBe(0)
  })

  it('increments installment paid_count and marks completed on final tenor', async () => {
    mockState.docs.set(`users/${UID}/installments/inst_1`, {
      user_id: UID,
      title: 'Laptop',
      installment_amount: 500_000,
      total_tenor: 2,
      paid_count: 1,
      frequency: 'monthly',
      wallet_id: 'w2',
      category_id: 'c_exp',
      next_due_date: Timestamp.fromDate(new Date('2026-12-15T02:00:00.000Z')),
      status: 'active',
      note: null,
    })

    const paid = await payInstallment({
      installmentId: 'inst_1',
      amount: 500_000,
      walletId: 'w2',
      categoryId: 'c_exp',
      date: new Date('2026-12-15T05:00:00.000Z'),
    })
    expect(paid.paidCount).toBe(2)
    expect(paid.remainingCount).toBe(0)
    expect(paid.status).toBe('completed')
    expect(mockState.docs.get(`users/${UID}/wallets/w2`)?.current_balance).toBe(1_500_000)
  })

  it('does not overwrite an existing monthly_aggregate during backfill', async () => {
    mockState.docs.set(`users/${UID}/monthly_aggregates/2026-12`, {
      user_id: UID,
      period_key: '2026-12',
      year: 2026,
      month: 12,
      total_income: 9_999_999,
      total_expense: 111_111,
      net_cashflow: 9_888_888,
      tx_count: 1,
      category_expense_totals: { c_exp: 111_111 },
      category_income_totals: { c_inc: 9_999_999 },
    })

    await backfillMissingMonthlyAggregates({
      userId: UID,
      periods: [{ year: 2026, month: 12 }],
      existingKeys: new Set<string>(),
      transactions: [],
    })
    expect(mockState.docs.get(`users/${UID}/monthly_aggregates/2026-12`)?.total_income).toBe(9_999_999)
  })

  it('clears scheduled reminders and outbox during resetAllUserData and re-seeds defaults', async () => {
    mockState.docs.set(`users/${UID}/bills/b1`, { user_id: UID, title: 'Internet' })
    await resetAllUserData()
    expect(mockState.cancelAllScheduledReminders).toHaveBeenCalledTimes(1)
    expect(mockState.clearOutboxForUser).toHaveBeenCalledWith(UID)
    expect(mockState.docs.has(`users/${UID}/bills/b1`)).toBe(false)
    expect(mockState.docs.get(`users/${UID}`)?.seeded).toBe(true)
  })

  it('redacts unmapped raw Firebase and JS errors in production mode', () => {
    const fbErr = new FirebaseError('firestore/internal-detail', 'sensitive /users/uid/path error')
    expect(mapFirebaseError(fbErr, true).message).not.toContain('sensitive')
    expect(mapFirebaseError(fbErr, false).message).toContain('sensitive')

    const generic = new Error('raw internal stack detail')
    expect(mapFirebaseError(generic, true).message).not.toContain('raw internal')
    expect(mapFirebaseError(generic, false).message).toContain('raw internal')
  })
})
