import type { OutboxTransactionEntry, TransactionInput } from '../types/dompetku'

const DB_NAME = 'dompetku_outbox_v1'
const STORE_NAME = 'pending_transactions'

const memoryOutbox = new Map<string, OutboxTransactionEntry>()
const outboxListeners = new Set<(entries: OutboxTransactionEntry[]) => void>()

function supportsIndexedDb(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof indexedDB !== 'undefined' &&
    import.meta.env.MODE !== 'test'
  )
}

function openOutboxDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1)
    request.onupgradeneeded = () => {
      const database = request.result
      if (!database.objectStoreNames.contains(STORE_NAME)) {
        database.createObjectStore(STORE_NAME, { keyPath: 'clientRequestId' })
      }
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

async function emitOutboxChange(userId: string): Promise<void> {
  const entries = await listOutboxEntries(userId)
  for (const listener of outboxListeners) {
    try {
      listener(entries)
    } catch {
      // ignore listener errors
    }
  }
}

export function generateClientRequestId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  const randomPart = Math.random().toString(36).slice(2, 12)
  return `tx_${Date.now()}_${randomPart}`
}

export async function enqueueOfflineTransaction(
  userId: string,
  input: TransactionInput,
): Promise<OutboxTransactionEntry> {
  const clientRequestId = input.clientRequestId?.trim() || generateClientRequestId()
  const { transactionDate, ...rest } = input
  const entry: OutboxTransactionEntry = {
    clientRequestId,
    userId,
    input: {
      ...rest,
      clientRequestId,
      transactionDateIso: transactionDate.toISOString(),
    },
    createdAtIso: new Date().toISOString(),
    attempts: 0,
    lastError: null,
  }

  if (supportsIndexedDb()) {
    try {
      const database = await openOutboxDb()
      await new Promise<void>((resolve, reject) => {
        const tx = database.transaction(STORE_NAME, 'readwrite')
        tx.objectStore(STORE_NAME).put(entry)
        tx.oncomplete = () => resolve()
        tx.onerror = () => reject(tx.error)
      })
      database.close()
    } catch {
      memoryOutbox.set(clientRequestId, entry)
    }
  } else {
    memoryOutbox.set(clientRequestId, entry)
  }

  await emitOutboxChange(userId)
  return entry
}

export async function listOutboxEntries(userId: string): Promise<OutboxTransactionEntry[]> {
  let all: OutboxTransactionEntry[] = []

  if (supportsIndexedDb()) {
    try {
      const database = await openOutboxDb()
      all = await new Promise<OutboxTransactionEntry[]>((resolve, reject) => {
        const tx = database.transaction(STORE_NAME, 'readonly')
        const req = tx.objectStore(STORE_NAME).getAll()
        req.onsuccess = () => resolve((req.result as OutboxTransactionEntry[]) ?? [])
        req.onerror = () => reject(req.error)
      })
      database.close()
    } catch {
      all = Array.from(memoryOutbox.values())
    }
  } else {
    all = Array.from(memoryOutbox.values())
  }

  return all
    .filter((entry) => entry.userId === userId)
    .sort((a, b) => a.createdAtIso.localeCompare(b.createdAtIso))
}

export async function removeOutboxEntry(userId: string, clientRequestId: string): Promise<void> {
  memoryOutbox.delete(clientRequestId)

  if (supportsIndexedDb()) {
    try {
      const database = await openOutboxDb()
      await new Promise<void>((resolve, reject) => {
        const tx = database.transaction(STORE_NAME, 'readwrite')
        tx.objectStore(STORE_NAME).delete(clientRequestId)
        tx.oncomplete = () => resolve()
        tx.onerror = () => reject(tx.error)
      })
      database.close()
    } catch {
      // ignore
    }
  }

  await emitOutboxChange(userId)
}

export async function updateOutboxEntryError(
  userId: string,
  clientRequestId: string,
  errorMessage: string,
  attemptsOverride?: number,
): Promise<void> {
  const entries = await listOutboxEntries(userId)
  const target = entries.find((e) => e.clientRequestId === clientRequestId)
  if (!target) return

  const updated: OutboxTransactionEntry = {
    ...target,
    attempts: attemptsOverride ?? target.attempts + 1,
    lastError: errorMessage,
  }

  if (supportsIndexedDb()) {
    try {
      const database = await openOutboxDb()
      await new Promise<void>((resolve, reject) => {
        const tx = database.transaction(STORE_NAME, 'readwrite')
        tx.objectStore(STORE_NAME).put(updated)
        tx.oncomplete = () => resolve()
        tx.onerror = () => reject(tx.error)
      })
      database.close()
    } catch {
      memoryOutbox.set(clientRequestId, updated)
    }
  } else {
    memoryOutbox.set(clientRequestId, updated)
  }

  await emitOutboxChange(userId)
}

export async function clearOutboxForUser(userId?: string): Promise<void> {
  if (!userId) {
    memoryOutbox.clear()
  } else {
    for (const [key, entry] of memoryOutbox.entries()) {
      if (entry.userId === userId) {
        memoryOutbox.delete(key)
      }
    }
  }

  if (supportsIndexedDb()) {
    try {
      const database = await openOutboxDb()
      if (!userId) {
        await new Promise<void>((resolve, reject) => {
          const tx = database.transaction(STORE_NAME, 'readwrite')
          tx.objectStore(STORE_NAME).clear()
          tx.oncomplete = () => resolve()
          tx.onerror = () => reject(tx.error)
        })
      } else {
        const entries = await listOutboxEntries(userId)
        await new Promise<void>((resolve, reject) => {
          const tx = database.transaction(STORE_NAME, 'readwrite')
          const store = tx.objectStore(STORE_NAME)
          for (const e of entries) {
            store.delete(e.clientRequestId)
          }
          tx.oncomplete = () => resolve()
          tx.onerror = () => reject(tx.error)
        })
      }
      database.close()
    } catch {
      // ignore
    }
  }

  if (userId) {
    await emitOutboxChange(userId)
  }
}

export function subscribeOutbox(listener: (entries: OutboxTransactionEntry[]) => void): () => void {
  outboxListeners.add(listener)
  return () => {
    outboxListeners.delete(listener)
  }
}

export interface OutboxFlushResult {
  flushed: number
  failed: number
  remaining: number
}

const MAX_AUTO_RETRY_ATTEMPTS = 5
const inFlightFlushes = new Map<string, Promise<OutboxFlushResult>>()

function isTransientSyncError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return true
  const msg = err instanceof Error ? err.message.toLowerCase() : ''
  return (
    msg.includes('jaringan') ||
    msg.includes('offline') ||
    msg.includes('timeout') ||
    msg.includes('waktu habis') ||
    msg.includes('batas waktu') ||
    msg.includes('koneksi') ||
    msg.includes('terhubung') ||
    msg.includes('deadline-exceeded') ||
    msg.includes('failed to fetch') ||
    msg.includes('unavailable') ||
    msg.includes('network')
  )
}

export async function flushOutboxEntries(
  userId: string,
  executor: (input: TransactionInput) => Promise<unknown>,
): Promise<OutboxFlushResult> {
  const existing = inFlightFlushes.get(userId)
  if (existing) return existing

  const task = (async (): Promise<OutboxFlushResult> => {
    const entries = await listOutboxEntries(userId)
    let flushed = 0
    let failed = 0

    for (const entry of entries) {
      if (entry.attempts >= MAX_AUTO_RETRY_ATTEMPTS) {
        continue
      }
      try {
        const { transactionDateIso, ...rest } = entry.input
        await executor({
          ...rest,
          clientRequestId: entry.clientRequestId,
          transactionDate: new Date(transactionDateIso),
        })
        await removeOutboxEntry(userId, entry.clientRequestId)
        flushed += 1
      } catch (err) {
        failed += 1
        const msg = err instanceof Error ? err.message : 'Gagal sinkronisasi transaksi.'
        const attemptsOverride = isTransientSyncError(err) ? undefined : MAX_AUTO_RETRY_ATTEMPTS
        await updateOutboxEntryError(userId, entry.clientRequestId, msg, attemptsOverride)
      }
    }

    const remaining = (await listOutboxEntries(userId)).length
    return { flushed, failed, remaining }
  })().finally(() => {
    inFlightFlushes.delete(userId)
  })

  inFlightFlushes.set(userId, task)
  return task
}
