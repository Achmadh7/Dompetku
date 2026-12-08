interface CacheEntry<T> {
  value: T
  updatedAt: number
}

const DEFAULT_TTL_MS = 5 * 60_000

const valueCache = new Map<string, CacheEntry<unknown>>()
const inFlightRequests = new Map<string, Promise<unknown>>()
const clearListeners = new Set<(userId?: string) => void>()
let cacheEpoch = 0

export function onStoreCacheClear(listener: (userId?: string) => void): () => void {
  clearListeners.add(listener)
  return () => {
    clearListeners.delete(listener)
  }
}

function makeKey(userId: string, key: string): string {
  return `${userId}::${key}`
}

export async function getOrLoadCached<T>(
  userId: string,
  key: string,
  loader: () => Promise<T>,
  ttlMs = DEFAULT_TTL_MS,
): Promise<T> {
  const fullKey = makeKey(userId, key)
  const cached = valueCache.get(fullKey)
  if (cached && Date.now() - cached.updatedAt < ttlMs) {
    return cached.value as T
  }

  const existingFlight = inFlightRequests.get(fullKey)
  if (existingFlight) {
    return existingFlight as Promise<T>
  }

  const startEpoch = cacheEpoch
  const task = loader()
    .then((result) => {
      if (cacheEpoch === startEpoch) {
        valueCache.set(fullKey, { value: result, updatedAt: Date.now() })
      }
      return result
    })
    .finally(() => {
      if (inFlightRequests.get(fullKey) === task) {
        inFlightRequests.delete(fullKey)
      }
    })

  inFlightRequests.set(fullKey, task)
  return task
}

export function invalidateCachePrefix(userId: string, prefix: string): void {
  cacheEpoch += 1
  const fullPrefix = makeKey(userId, prefix)
  for (const key of valueCache.keys()) {
    if (key.startsWith(fullPrefix)) {
      valueCache.delete(key)
    }
  }
  for (const key of inFlightRequests.keys()) {
    if (key.startsWith(fullPrefix)) {
      inFlightRequests.delete(key)
    }
  }
}

export function invalidateUserCache(userId: string): void {
  cacheEpoch += 1
  const prefix = `${userId}::`
  for (const key of valueCache.keys()) {
    if (key.startsWith(prefix)) {
      valueCache.delete(key)
    }
  }
  for (const key of inFlightRequests.keys()) {
    if (key.startsWith(prefix)) {
      inFlightRequests.delete(key)
    }
  }
  for (const listener of clearListeners) {
    listener(userId)
  }
}

export function clearStoreCache(): void {
  cacheEpoch += 1
  valueCache.clear()
  inFlightRequests.clear()
  for (const listener of clearListeners) {
    listener()
  }
}
