import {
  GoogleAuthProvider,
  getRedirectResult,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  signOut as firebaseSignOut,
  type User,
} from 'firebase/auth'
import { auth, resolveWebAuthDomain } from '../lib/firebase'
import { detectIosPwaStatus } from '../lib/iosPwa'
import type { AppUserProfile } from '../types/dompetku'
import { mapFirebaseError } from './firestoreHelpers'
import { clearSeedCache, ensureUserSeeded } from './seeder'

export function mapFirebaseUser(user: User | null): AppUserProfile | null {
  if (!user) return null
  const trimmed = user.displayName?.trim() ?? ''
  const mail = user.email?.trim() ?? ''
  const displayName = trimmed || (mail ? mail.split('@')[0] : '') || 'Pengguna Dompetku'

  return {
    id: user.uid,
    email: user.email,
    fullName: user.displayName,
    avatarUrl: user.photoURL,
    displayName,
  }
}

export function subscribeAuthState(callback: (user: AppUserProfile | null) => void): () => void {
  return onAuthStateChanged(auth, (user) => {
    if (user) {
      void ensureUserSeeded().catch(() => undefined)
    }
    callback(mapFirebaseUser(user))
  })
}

export async function completeRedirectSignIn(): Promise<void> {
  try {
    const result = await getRedirectResult(auth)
    if (result?.user) {
      void ensureUserSeeded().catch(() => undefined)
    }
  } catch (error) {
    throw mapFirebaseError(error)
  }
}

const REDIRECT_FALLBACK_CODES = new Set([
  'auth/popup-blocked',
  'auth/operation-not-supported-in-this-environment',
  'auth/web-storage-unsupported',
])

function buildGoogleProvider(): GoogleAuthProvider {
  const provider = new GoogleAuthProvider()
  provider.setCustomParameters({ prompt: 'select_account' })
  return provider
}

export async function signInWithGoogle(): Promise<void> {
  try {
    const provider = buildGoogleProvider()
    const pwa = detectIosPwaStatus()
    const currentHost = window.location.host
    const canUseSameOriginRedirect = resolveWebAuthDomain(currentHost) === currentHost

    if (pwa.isIosSafari && pwa.isStandalone && canUseSameOriginRedirect) {
      await signInWithRedirect(auth, provider)
      return
    }

    try {
      const credential = await signInWithPopup(auth, provider)
      if (credential.user) {
        void ensureUserSeeded().catch(() => undefined)
      }
    } catch (error) {
      const code =
        error instanceof Error && 'code' in error ? String((error as { code?: unknown }).code) : ''
      if (REDIRECT_FALLBACK_CODES.has(code) && canUseSameOriginRedirect) {
        await signInWithRedirect(auth, provider)
        return
      }
      throw mapFirebaseError(error)
    }
  } catch (error) {
    throw mapFirebaseError(error)
  }
}

export async function signOutUser(): Promise<void> {
  try {
    clearSeedCache()
    await firebaseSignOut(auth)
  } catch (error) {
    throw mapFirebaseError(error)
  }
}
