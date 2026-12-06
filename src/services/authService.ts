import { Capacitor } from '@capacitor/core'
import { SocialLogin } from '@capgo/capacitor-social-login'
import {
  GoogleAuthProvider,
  createUserWithEmailAndPassword,
  getRedirectResult,
  onAuthStateChanged,
  signInWithCredential,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  signOut as firebaseSignOut,
  updateProfile,
  type User,
} from 'firebase/auth'
import { auth, GOOGLE_WEB_CLIENT_ID, resolveWebAuthDomain } from '../lib/firebase'
import { detectIosPwaStatus } from '../lib/iosPwa'
import { DompetkuError, type AppUserProfile } from '../types/dompetku'
import { mapFirebaseError } from './firestoreHelpers'
import { clearSeedCache, ensureUserSeeded } from './seeder'

export function normalizeEmail(raw: string): string {
  const email = raw.trim().toLowerCase()
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new DompetkuError('Masukkan alamat email yang valid.')
  }
  return email
}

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

let nativeInitPromise: Promise<void> | null = null

function ensureNativeSocialLogin(): Promise<void> {
  if (!nativeInitPromise) {
    nativeInitPromise = SocialLogin.initialize({
      google: {
        webClientId: GOOGLE_WEB_CLIENT_ID,
        mode: 'online',
        // Avoids stock BridgeActivity hang on AuthorizationClient.authorize(); Firebase only needs idToken.
        skipAuthOnlyAuthorizationAfterSignIn: true,
      },
    }).catch((error: unknown) => {
      nativeInitPromise = null
      throw error
    })
  }
  return nativeInitPromise
}

function mapNativeSignInError(error: unknown): DompetkuError {
  if (error instanceof DompetkuError) return error

  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code)
      : ''
  const message =
    error instanceof Error
      ? error.message
      : typeof error === 'object' && error !== null && 'message' in error
        ? String((error as { message?: unknown }).message)
        : ''

  if (code === 'USER_CANCELLED' || /cancelled by user|canceled/i.test(message)) {
    return new DompetkuError('Proses masuk dibatalkan.')
  }
  if (
    /Google Cloud OAuth is not configured|DEVELOPER_ERROR|Developer console|28404|28444|10:|reauth failed/i.test(
      message,
    )
  ) {
    return new DompetkuError(
      'Konfigurasi Google Sign-In APK (SHA-1) belum cocok dengan Firebase project ini.',
    )
  }
  if (/No credential|No credentials available/i.test(message)) {
    return new DompetkuError('Tidak ada akun Google yang tersedia di perangkat ini.')
  }
  return mapFirebaseError(error)
}

async function finishGoogleIdTokenSignIn(idToken: string): Promise<void> {
  const credential = await signInWithCredential(auth, GoogleAuthProvider.credential(idToken))
  if (credential.user) {
    void ensureUserSeeded().catch(() => undefined)
  }
}

async function signInWithNativeGoogle(): Promise<void> {
  await ensureNativeSocialLogin()
  const { result } = await SocialLogin.login({
    provider: 'google',
    options: {
      style: 'bottom',
      filterByAuthorizedAccounts: false,
      autoSelectEnabled: false,
    },
  })

  if (result.responseType !== 'online' || !result.idToken) {
    throw new DompetkuError('Token autentikasi Google tidak diterima dari perangkat.')
  }

  await finishGoogleIdTokenSignIn(result.idToken)
}

export async function signInWithGoogleIdToken(idToken: string): Promise<void> {
  try {
    await finishGoogleIdTokenSignIn(idToken)
  } catch (error) {
    throw mapFirebaseError(error)
  }
}

export async function completeRedirectSignIn(): Promise<void> {
  if (Capacitor.isNativePlatform()) return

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
  if (Capacitor.isNativePlatform()) {
    try {
      await signInWithNativeGoogle()
      return
    } catch (error) {
      throw mapNativeSignInError(error)
    }
  }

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

export async function signInWithEmailPassword(rawEmail: string, password: string): Promise<void> {
  try {
    const email = normalizeEmail(rawEmail)
    if (!password) {
      throw new DompetkuError('Kata sandi wajib diisi.')
    }
    const credential = await signInWithEmailAndPassword(auth, email, password)
    if (credential.user) {
      void ensureUserSeeded().catch(() => undefined)
    }
  } catch (error) {
    throw mapFirebaseError(error)
  }
}

export async function registerWithEmailPassword(
  fullName: string,
  rawEmail: string,
  password: string,
): Promise<AppUserProfile | null> {
  try {
    const trimmedName = fullName.trim()
    if (trimmedName.length < 2) {
      throw new DompetkuError('Nama lengkap minimal 2 karakter.')
    }
    const email = normalizeEmail(rawEmail)
    if (password.length < 8) {
      throw new DompetkuError('Kata sandi minimal 8 karakter.')
    }

    const credential = await createUserWithEmailAndPassword(auth, email, password)
    await updateProfile(credential.user, { displayName: trimmedName })
    void ensureUserSeeded().catch(() => undefined)
    return mapFirebaseUser({ ...credential.user, displayName: trimmedName } as User)
  } catch (error) {
    throw mapFirebaseError(error)
  }
}

export async function signOutUser(): Promise<void> {
  try {
    clearSeedCache()
    if (Capacitor.isNativePlatform()) {
      await ensureNativeSocialLogin()
        .then(() => SocialLogin.logout({ provider: 'google' }))
        .catch(() => undefined)
    }
    await firebaseSignOut(auth)
  } catch (error) {
    throw mapFirebaseError(error)
  }
}
