import { useCallback, useEffect, useState } from 'react'
import { auth } from '../lib/firebase'
import { onStoreCacheClear } from '../services/dataStore'

export interface AsyncState<T> {
  data: T | null
  loading: boolean
  error: string | null
  reload: () => void
}

const MAX_VIEW_CACHE_ENTRIES = 60
const viewCache = new Map<string, unknown>()

onStoreCacheClear((userId) => {
  if (!userId) {
    viewCache.clear()
    return
  }
  const prefix = `${userId}::`
  for (const key of viewCache.keys()) {
    if (key.startsWith(prefix)) {
      viewCache.delete(key)
    }
  }
})

function buildScopedCacheKey(cacheKey?: string): string | null {
  if (!cacheKey) return null
  const uid = auth.currentUser?.uid ?? 'anon'
  return `${uid}::${cacheKey}`
}

function readCachedView<T>(scopedKey: string | null): { hit: boolean; value: T | null } {
  if (!scopedKey || !viewCache.has(scopedKey)) {
    return { hit: false, value: null }
  }
  return { hit: true, value: viewCache.get(scopedKey) as T }
}

function writeCachedView(scopedKey: string | null, value: unknown): void {
  if (!scopedKey) return
  if (viewCache.has(scopedKey)) {
    viewCache.delete(scopedKey)
  } else if (viewCache.size >= MAX_VIEW_CACHE_ENTRIES) {
    const oldestKey = viewCache.keys().next().value
    if (oldestKey !== undefined) {
      viewCache.delete(oldestKey)
    }
  }
  viewCache.set(scopedKey, value)
}

export function clearAsyncViewCache(): void {
  viewCache.clear()
}

export function useAsyncData<T>(
  fetcher: () => Promise<T>,
  deps: readonly unknown[],
  cacheKey?: string,
): AsyncState<T> {
  const scopedKey = buildScopedCacheKey(cacheKey)
  const initialCached = readCachedView<T>(scopedKey)

  const [data, setData] = useState<T | null>(() => initialCached.value)
  const [loading, setLoading] = useState<boolean>(() => !initialCached.hit)
  const [error, setError] = useState<string | null>(null)
  const [manualTick, setManualTick] = useState(0)

  const reload = useCallback(() => {
    setManualTick((t) => t + 1)
  }, [])

  useEffect(() => {
    let active = true
    const cached = readCachedView<T>(scopedKey)
    if (cached.hit) {
      setData(cached.value)
      setLoading(false)
    } else {
      setLoading(true)
    }
    setError(null)

    fetcher()
      .then((result) => {
        if (!active) return
        writeCachedView(scopedKey, result)
        setData(result)
      })
      .catch((err: unknown) => {
        if (active) {
          setError(err instanceof Error ? err.message : 'Gagal memuat data.')
        }
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => {
      active = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, scopedKey, manualTick])

  return { data, loading, error, reload }
}
