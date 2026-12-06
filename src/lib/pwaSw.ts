import { Capacitor } from '@capacitor/core'

export function registerPwaServiceWorker(): void {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return
  if (Capacitor.isNativePlatform()) return
  if (!import.meta.env.PROD) return

  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => undefined)
  })
}

export async function clearDynamicCachesOnLogout(): Promise<void> {
  if (typeof window === 'undefined' || !('caches' in window)) return
  try {
    const keys = await window.caches.keys()
    await Promise.all(
      keys
        .filter((key) => !key.startsWith('dompetku-shell-'))
        .map((key) => window.caches.delete(key)),
    )
  } catch {
    // Ignore Cache Storage errors in restricted contexts
  }
}
