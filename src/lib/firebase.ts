import { Capacitor } from '@capacitor/core'
import { initializeApp, getApps, type FirebaseApp } from 'firebase/app'
import {
  CustomProvider,
  initializeAppCheck,
  ReCaptchaEnterpriseProvider,
  ReCaptchaV3Provider,
  type AppCheck,
} from 'firebase/app-check'
import { getAuth } from 'firebase/auth'
import {
  clearIndexedDbPersistence,
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  persistentSingleTabManager,
  terminate,
  type Firestore,
} from 'firebase/firestore'

const PROJECT_ID = 'dompetku-12ce8'
const DEFAULT_AUTH_DOMAIN = 'dompetku-12ce8.firebaseapp.com'
export const GOOGLE_WEB_CLIENT_ID =
  import.meta.env.VITE_GOOGLE_WEB_CLIENT_ID ??
  '559470633531-ugc727cnemk948ec2kesqlf9fj1b9570.apps.googleusercontent.com'
const SAME_ORIGIN_AUTH_HOSTS = new Set([
  'dompetkuu.web.app',
  'dompetkuu.firebaseapp.com',
  'dompetku-12ce8.web.app',
  'dompetku-12ce8.firebaseapp.com',
])

export function resolveWebAuthDomain(host: string): string {
  // Keep authDomain same-origin on Firebase Hosting so storage-partitioned browsers avoid missing initial state errors.
  if (SAME_ORIGIN_AUTH_HOSTS.has(host)) {
    return host
  }
  return DEFAULT_AUTH_DOMAIN
}

const currentHost = typeof window !== 'undefined' ? window.location.host : ''

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY ?? 'AIzaSyAo3LXvppG8J4yfm4FyGJed1giUwQIe2qI',
  appId: import.meta.env.VITE_FIREBASE_APP_ID ?? '1:559470633531:web:a6363e9aabdc03cb3a321e',
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID ?? '559470633531',
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID ?? PROJECT_ID,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN ?? resolveWebAuthDomain(currentHost),
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET ?? 'dompetku-12ce8.firebasestorage.app',
  measurementId: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID ?? 'G-G7XQ0BHDCV',
}

const app: FirebaseApp = getApps().length > 0 ? getApps()[0] : initializeApp(firebaseConfig)

function createFirestoreInstance(firebaseApp: FirebaseApp): Firestore {
  const canUseIndexedDb =
    typeof window !== 'undefined' &&
    typeof indexedDB !== 'undefined' &&
    import.meta.env.MODE !== 'test'

  if (canUseIndexedDb) {
    try {
      const tabManager = Capacitor.isNativePlatform()
        ? persistentSingleTabManager({ forceOwnership: true })
        : persistentMultipleTabManager()
      return initializeFirestore(firebaseApp, {
        localCache: persistentLocalCache({ tabManager }),
      })
    } catch {
      // Fallback if Firestore was already initialized or IndexedDB is restricted (e.g. private Safari)
      return getFirestore(firebaseApp)
    }
  }

  return getFirestore(firebaseApp)
}

export const auth = getAuth(app)
export let db: Firestore = createFirestoreInstance(app)

let appCheckInstance: AppCheck | null = null

interface NativePlayIntegrityWindow extends Window {
  DompetkuPlayIntegrity?: {
    getAppCheckToken: () => Promise<{ token: string; expireTimeMillis: number }>
  }
}

/**
 * Env-gated Firebase App Check initialization.
 * Isolated per platform (Web/PWA vs Native Android) so local dev / unsigned APK
 * without Firebase Console App Check keys does not break.
 */
export function initializeAppCheckIfConfigured(): AppCheck | null {
  if (appCheckInstance || typeof window === 'undefined' || import.meta.env.MODE === 'test') {
    return appCheckInstance
  }

  try {
    if (Capacitor.isNativePlatform()) {
      const androidEnabled = import.meta.env.VITE_FIREBASE_APPCHECK_ANDROID_ENABLED === 'true'
      const bridge = (window as NativePlayIntegrityWindow).DompetkuPlayIntegrity
      if (!androidEnabled || !bridge?.getAppCheckToken) {
        return null
      }
      appCheckInstance = initializeAppCheck(app, {
        provider: new CustomProvider({
          getToken: () => bridge.getAppCheckToken(),
        }),
        isTokenAutoRefreshEnabled: true,
      })
      return appCheckInstance
    }

    const siteKey = import.meta.env.VITE_FIREBASE_APPCHECK_RECAPTCHA_SITE_KEY
    if (!siteKey) {
      return null
    }

    const useEnterprise = import.meta.env.VITE_FIREBASE_APPCHECK_ENTERPRISE === 'true'
    const provider = useEnterprise
      ? new ReCaptchaEnterpriseProvider(siteKey)
      : new ReCaptchaV3Provider(siteKey)

    appCheckInstance = initializeAppCheck(app, {
      provider,
      isTokenAutoRefreshEnabled: true,
    })
    return appCheckInstance
  } catch {
    return null
  }
}

/**
 * Safe Firebase SDK v11 sequence to wipe local Firestore IndexedDB persistence on logout
 * and immediately re-bind a fresh Firestore instance for subsequent sign-ins.
 */
export async function wipeFirestoreLocalPersistence(): Promise<void> {
  if (import.meta.env.MODE === 'test') return
  try {
    const oldDb = db
    await terminate(oldDb)
    await clearIndexedDbPersistence(oldDb)
    db = createFirestoreInstance(app)
  } catch {
    // Re-bind safely if IndexedDB clear is unavailable in restricted browser mode
    try {
      db = getFirestore(app)
    } catch {
      // no-op
    }
  }
}

initializeAppCheckIfConfigured()
