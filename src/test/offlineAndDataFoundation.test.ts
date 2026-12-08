import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  clearStoreCache,
  getOrLoadCached,
  invalidateCachePrefix,
} from '../services/dataStore'
import {
  buildNextMonthlyAggregatePayload,
  computeAggregatesFromTransactions,
} from '../services/monthlyAggregateService'
import {
  clearOutboxForUser,
  enqueueOfflineTransaction,
  flushOutboxEntries,
  listOutboxEntries,
} from '../services/outboxService'
import { findPotentialDuplicateTransaction } from '../services/transactionService'
import type { TransactionItem } from '../types/dompetku'

describe('Unified Data Cache Store (Phase 2)', () => {
  beforeEach(() => {
    clearStoreCache()
  })

  it('deduplicates concurrent in-flight requests and caches subsequent reads', async () => {
    let calls = 0
    const loader = async () => {
      calls += 1
      await new Promise((r) => setTimeout(r, 10))
      return ['wallet-1']
    }

    const [a, b, c] = await Promise.all([
      getOrLoadCached('u1', 'wallets:all', loader),
      getOrLoadCached('u1', 'wallets:all', loader),
      getOrLoadCached('u1', 'wallets:all', loader),
    ])

    expect(calls).toBe(1)
    expect(a).toEqual(['wallet-1'])
    expect(b).toEqual(['wallet-1'])
    expect(c).toEqual(['wallet-1'])

    // Subsequent call within TTL hits cache
    await getOrLoadCached('u1', 'wallets:all', loader)
    expect(calls).toBe(1)

    // Invalidating prefix forces reload
    invalidateCachePrefix('u1', 'wallets')
    await getOrLoadCached('u1', 'wallets:all', loader)
    expect(calls).toBe(2)
  })

  it('does not repopulate cache when an in-flight loader resolves after invalidation', async () => {
    let resolveStale!: (v: string[]) => void
    const stalePromise = new Promise<string[]>((resolve) => {
      resolveStale = resolve
    })

    const inflight = getOrLoadCached('u1', 'wallets:all', () => stalePromise)
    invalidateCachePrefix('u1', 'wallets')
    resolveStale(['stale-wallet'])
    await inflight

    const fresh = await getOrLoadCached('u1', 'wallets:all', async () => ['fresh-wallet'])
    expect(fresh).toEqual(['fresh-wallet'])
  })
})

describe('Offline-First Idempotent Outbox Queue (Phase 2)', () => {
  beforeEach(async () => {
    await clearOutboxForUser()
  })

  it('enqueues offline transactions with deterministic clientRequestId and flushes cleanly', async () => {
    const e1 = await enqueueOfflineTransaction('u1', {
      walletId: 'w1',
      destinationWalletId: null,
      categoryId: 'c1',
      type: 'expense',
      amount: 35_000,
      transactionDate: new Date('2026-12-05T10:00:00.000Z'),
      note: 'Kopi offline',
      clientRequestId: 'req-001',
    })
    await enqueueOfflineTransaction('u1', {
      walletId: 'w1',
      destinationWalletId: null,
      categoryId: 'c1',
      type: 'expense',
      amount: 50_000,
      transactionDate: new Date('2026-12-05T11:00:00.000Z'),
      note: 'Makan offline',
      clientRequestId: 'req-002',
    })
    await enqueueOfflineTransaction('u2', {
      walletId: 'w9',
      destinationWalletId: null,
      categoryId: 'c9',
      type: 'income',
      amount: 100_000,
      transactionDate: new Date('2026-12-05T11:00:00.000Z'),
      note: 'User lain',
    })

    expect(e1.clientRequestId).toBe('req-001')
    expect(await listOutboxEntries('u1')).toHaveLength(2)

    const executor = vi.fn().mockImplementation(async (input) => {
      if (input.clientRequestId === 'req-002') {
        throw new Error('temporary network hiccup')
      }
    })

    const firstFlush = await flushOutboxEntries('u1', executor)
    expect(firstFlush).toEqual({ flushed: 1, failed: 1, remaining: 1 })

    const remaining = await listOutboxEntries('u1')
    expect(remaining[0].clientRequestId).toBe('req-002')
    expect(remaining[0].attempts).toBe(1)
    expect(remaining[0].lastError).toBe('temporary network hiccup')
    expect(await listOutboxEntries('u2')).toHaveLength(1)

    executor.mockResolvedValue(undefined)
    const secondFlush = await flushOutboxEntries('u1', executor)
    expect(secondFlush).toEqual({ flushed: 1, failed: 0, remaining: 0 })
  })

  it('deduplicates concurrent flushes per user and stops retrying permanent errors', async () => {
    await enqueueOfflineTransaction('u1', {
      walletId: 'w1',
      destinationWalletId: null,
      categoryId: 'c1',
      type: 'expense',
      amount: 20_000,
      transactionDate: new Date('2026-12-05T10:00:00.000Z'),
      note: 'Permanent fail',
      clientRequestId: 'req-perm',
    })

    let calls = 0
    const executor = vi.fn().mockImplementation(async () => {
      calls += 1
      await new Promise((r) => setTimeout(r, 15))
      throw new Error('Tidak dapat mencatat transaksi ke dompet yang sudah diarsipkan.')
    })

    const [r1, r2] = await Promise.all([
      flushOutboxEntries('u1', executor),
      flushOutboxEntries('u1', executor),
    ])

    expect(calls).toBe(1)
    expect(r1).toEqual(r2)
    expect(r1.failed).toBe(1)

    const entries = await listOutboxEntries('u1')
    expect(entries[0].attempts).toBeGreaterThanOrEqual(5)

    // Subsequent automatic flush skips permanently failed entry
    const r3 = await flushOutboxEntries('u1', executor)
    expect(calls).toBe(1)
    expect(r3).toEqual({ flushed: 0, failed: 0, remaining: 1 })
  })
})

describe('Monthly Aggregates & Duplicate Guards (Phase 2)', () => {
  it('updates monthly aggregate payloads atomically and computes buckets accurately', () => {
    const payload = buildNextMonthlyAggregatePayload({
      userId: 'u1',
      period: { year: 2026, month: 12 },
      existingData: {
        total_income: 5_000_000,
        total_expense: 200_000,
        tx_count: 2,
        category_expense_totals: { c1: 200_000 },
        category_income_totals: { c_inc: 5_000_000 },
      },
      deltas: [
        {
          period: { year: 2026, month: 12 },
          type: 'expense',
          amount: 150_000,
          categoryId: 'c1',
          multiplier: 1,
        },
        {
          period: { year: 2026, month: 12 },
          type: 'transfer',
          amount: 1_000_000,
          categoryId: null,
          multiplier: 1,
        },
      ],
    })

    expect(payload.total_income).toBe(5_000_000)
    expect(payload.total_expense).toBe(350_000)
    expect(payload.net_cashflow).toBe(4_650_000)
    expect(payload.tx_count).toBe(4)
    expect((payload.category_expense_totals as Record<string, number>).c1).toBe(350_000)

    const buckets = computeAggregatesFromTransactions(
      [
        {
          type: 'income',
          amount: 3_000_000,
          categoryId: 'gaji',
          transactionDate: new Date('2026-11-30T18:00:00.000Z'), // Dec 1 in Asia/Jakarta
        },
      ],
      'Asia/Jakarta',
    )
    expect(buckets.get('2026-12')?.totalIncome).toBe(3_000_000)
  })

  it('detects duplicate transactions within ±2 minutes', () => {
    const baseDate = new Date('2026-12-05T12:00:00.000Z')
    const existing: TransactionItem[] = [
      {
        id: 'tx1',
        userId: 'u1',
        walletId: 'w1',
        destinationWalletId: null,
        categoryId: 'c1',
        type: 'expense',
        amount: 45_000,
        transactionDate: baseDate,
        note: 'Makan siang',
        walletName: 'Tunai',
        destinationWalletName: null,
        categoryName: 'Makan',
        categoryIconName: null,
        categoryColorHex: null,
      },
    ]

    expect(
      findPotentialDuplicateTransaction(
        {
          walletId: 'w1',
          destinationWalletId: null,
          categoryId: 'c1',
          type: 'expense',
          amount: 45_000,
          transactionDate: new Date(baseDate.getTime() + 90_000),
          note: '  makan siang ',
        },
        existing,
      ),
    ).not.toBeNull()

    expect(
      findPotentialDuplicateTransaction(
        {
          walletId: 'w1',
          destinationWalletId: null,
          categoryId: 'c1',
          type: 'expense',
          amount: 45_000,
          transactionDate: new Date(baseDate.getTime() + 180_000), // 3 min later
          note: 'Makan siang',
        },
        existing,
      ),
    ).toBeNull()
  })

  it('keeps outbox entries retryable on Indonesian mapFirebaseError timeout and connection messages', async () => {
    await clearOutboxForUser('u-transient')
    await enqueueOfflineTransaction('u-transient', {
      walletId: 'w1',
      destinationWalletId: null,
      categoryId: 'c1',
      type: 'expense',
      amount: 25_000,
      transactionDate: new Date('2026-12-06T05:00:00.000Z'),
      note: 'Kopi sore',
      clientRequestId: 'req-timeout-id',
    })

    const executor = vi
      .fn()
      .mockRejectedValueOnce(new Error('Permintaan melebihi batas waktu. Periksa koneksi internet Anda.'))
      .mockResolvedValueOnce(undefined)

    const first = await flushOutboxEntries('u-transient', executor)
    expect(first).toEqual({ flushed: 0, failed: 1, remaining: 1 })
    const queued = await listOutboxEntries('u-transient')
    expect(queued[0].attempts).toBe(1)

    const second = await flushOutboxEntries('u-transient', executor)
    expect(second).toEqual({ flushed: 1, failed: 0, remaining: 0 })
  })
})
