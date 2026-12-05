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
import { ensureUserSeeded } from './seeder'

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

export async function signInWithGoogle(): Promise<void> {
  try {
    const provider = new GoogleAuthProvider()
    const pwa = detectIosPwaStatus()
    if (pwa.isIosSafari && pwa.isStandalone) {
      await signInWithRedirect(auth, provider)
      return
    }

    try {
      const credential = await signInWithPopup(auth, provider)
      if (credential.user) {
        void ensureUserSeeded().catch(() => undefined)
      }
    } catch (error) {
      const mapped = mapFirebaseError(error)
      const isPopupBlocked =
        error instanceof Error &&
        'code' in error &&
        (error as { code?: string }).code === 'auth/popup-blocked'
      const currentHost = window.location.host
      if (isPopupBlocked && resolveWebAuthDomain(currentHost) === currentHost) {
        await signInWithRedirect(auth, provider)
        return
      }
      throw mapped
    }
  } catch (error) {
    throw mapFirebaseError(error)
  }
}

export async function signOutUser(): Promise<void> {
  try {
    await firebaseSignOut(auth)
  } catch (error) {
    throw mapFirebaseError(error)
  }
}
