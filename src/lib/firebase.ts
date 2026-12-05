import { initializeApp, getApps } from 'firebase/app'
import { getAuth } from 'firebase/auth'
import { getFirestore } from 'firebase/firestore'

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

const app = getApps().length > 0 ? getApps()[0] : initializeApp(firebaseConfig)

export const auth = getAuth(app)
export const db = getFirestore(app)
