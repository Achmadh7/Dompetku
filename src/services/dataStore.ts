interface CacheEntry<T> {
  value: T
  updatedAt: number
}

const DEFAULT_TTL_MS = 30_000

const valueCache = new Map<string, CacheEntry<unknown>>()
const inFlightRequests = new Map<string, Promise<unknown>>()
const revalidationListeners = new Set<() => void>()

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

  const task = loader()
    .then((result) => {
      valueCache.set(fullKey, { value: result, updatedAt: Date.now() })
      return result
    })
    .finally(() => {
      inFlightRequests.delete(fullKey)
    })

  inFlightRequests.set(fullKey, task)
  return task
}

export function invalidateCachePrefix(userId: string, prefix: string): void {
  const fullPrefix = makeKey(userId, prefix)
  for (const key of valueCache.keys()) {
    if (key.startsWith(fullPrefix)) {
      valueCache.delete(key)
    }
  }
}

export function invalidateUserCache(userId: string): void {
  const prefix = `${userId}::`
  for (const key of valueCache.keys()) {
    if (key.startsWith(prefix)) {
      valueCache.delete(key)
    }
  }
}

export function clearStoreCache(): void {
  valueCache.clear()
  inFlightRequests.clear()
}

export function subscribeStoreRevalidation(listener: () => void): () => void {
  revalidationListeners.add(listener)
  return () => {
    revalidationListeners.delete(listener)
  }
}

export function notifyStoreRevalidation(): void {
  valueCache.clear()
  for (const listener of revalidationListeners) {
    try {
      listener()
    } catch {
      // Isolate listener failures
    }
  }
}
