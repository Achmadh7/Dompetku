import { Capacitor } from '@capacitor/core'
import * as firebaseAuth from 'firebase/auth'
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
import { deleteDoc } from 'firebase/firestore'
import * as firebaseLib from '../lib/firebase'
import { auth, GOOGLE_WEB_CLIENT_ID, resolveWebAuthDomain } from '../lib/firebase'
import { detectIosPwaStatus } from '../lib/iosPwa'
import { clearDynamicCachesOnLogout } from '../lib/pwaSw'
import { resetActiveUserTimezone } from '../lib/timezone'
import { DompetkuError, type AppUserProfile } from '../types/dompetku'
import { clearStoreCache } from './dataStore'
import { mapFirebaseError, userDocRef, withTimeout } from './firestoreHelpers'
import { clearKnownAggregatePeriods } from './monthlyAggregateService'
import { clearOutboxForUser } from './outboxService'
import { cancelAllScheduledReminders } from './reminderService'
import { clearSeedCache, ensureUserSeeded, purgeAllUserSubcollections } from './seeder'
import { clearToasts } from './toastService'

function getOptionalExport<T>(mod: object, key: string): T | undefined {
  try {
    return (mod as Record<string, unknown>)[key] as T | undefined
  } catch {
    return undefined
  }
}

// Prevents race condition where onAuthStateChanged triggers ensureUserSeeded()
// before registerWithEmailPassword finishes updateProfile({ displayName }).
let registrationInProgress = false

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

export function getCurrentUserAuthProviders(): string[] {
  const user = auth.currentUser
  if (!user || !Array.isArray(user.providerData)) return []
  return user.providerData
    .map((p) => p?.providerId)
    .filter((id): id is string => typeof id === 'string')
}

export function isCurrentUserEmailVerified(): boolean {
  return Boolean(auth.currentUser?.emailVerified)
}

export function subscribeAuthState(callback: (user: AppUserProfile | null) => void): () => void {
  return onAuthStateChanged(auth, (user) => {
    if (user && !registrationInProgress) {
      void ensureUserSeeded().catch(() => undefined)
    }
    callback(mapFirebaseUser(user))
  })
}

type SocialLoginPlugin = (typeof import('@capgo/capacitor-social-login'))['SocialLogin']

let nativeInitPromise: Promise<SocialLoginPlugin> | null = null

function ensureNativeSocialLogin(): Promise<SocialLoginPlugin> {
  if (!nativeInitPromise) {
    nativeInitPromise = import('@capgo/capacitor-social-login')
      .then(async ({ SocialLogin }) => {
        await SocialLogin.initialize({
          google: {
            webClientId: GOOGLE_WEB_CLIENT_ID,
            mode: 'online',
            // Avoids stock BridgeActivity hang on AuthorizationClient.authorize(); Firebase only needs idToken.
            skipAuthOnlyAuthorizationAfterSignIn: true,
          },
        })
        return SocialLogin
      })
      .catch((error: unknown) => {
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

const NATIVE_GOOGLE_LOGIN_OPTIONS = {
  // Standard flow uses GetSignInWithGoogleOption so Android always shows all signed-in device accounts.
  style: 'standard' as const,
  forcePrompt: true,
}

async function signInWithNativeGoogle(): Promise<void> {
  const SocialLogin = await ensureNativeSocialLogin()
  const { result } = await SocialLogin.login({
    provider: 'google',
    options: NATIVE_GOOGLE_LOGIN_OPTIONS,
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

const AUTH_REDIRECT_PENDING_KEY = 'dompetku_auth_redirect_pending'

function markRedirectPending(): void {
  try {
    window.sessionStorage?.setItem(AUTH_REDIRECT_PENDING_KEY, '1')
  } catch {
    // Ignore storage restriction errors in private contexts
  }
}

function consumeRedirectPending(): boolean {
  try {
    const pending = window.sessionStorage?.getItem(AUTH_REDIRECT_PENDING_KEY) === '1'
    if (pending) {
      window.sessionStorage.removeItem(AUTH_REDIRECT_PENDING_KEY)
    }
    return pending
  } catch {
    return false
  }
}

export async function completeRedirectSignIn(): Promise<void> {
  if (Capacitor.isNativePlatform()) return
  if (!consumeRedirectPending()) return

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
      markRedirectPending()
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
        markRedirectPending()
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
  registrationInProgress = true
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
    await ensureUserSeeded(trimmedName).catch(() => undefined)

    const sendVerification = getOptionalExport<typeof firebaseAuth.sendEmailVerification>(
      firebaseAuth,
      'sendEmailVerification',
    )
    if (typeof sendVerification === 'function') {
      void sendVerification(credential.user).catch(() => undefined)
    }

    return mapFirebaseUser({ ...credential.user, displayName: trimmedName } as User)
  } catch (error) {
    throw mapFirebaseError(error)
  } finally {
    registrationInProgress = false
  }
}

export async function sendPasswordReset(rawEmail: string): Promise<void> {
  try {
    const email = normalizeEmail(rawEmail)
    const sendReset = getOptionalExport<typeof firebaseAuth.sendPasswordResetEmail>(
      firebaseAuth,
      'sendPasswordResetEmail',
    )
    if (typeof sendReset === 'function') {
      await sendReset(auth, email)
    }
  } catch (error) {
    throw mapFirebaseError(error)
  }
}

export async function resendVerificationEmail(): Promise<void> {
  try {
    const user = auth.currentUser
    if (!user) {
      throw new DompetkuError('Sesi login tidak ditemukan. Silakan masuk ulang.')
    }
    if (user.emailVerified) return
    const sendVerification = getOptionalExport<typeof firebaseAuth.sendEmailVerification>(
      firebaseAuth,
      'sendEmailVerification',
    )
    if (typeof sendVerification === 'function') {
      await sendVerification(user)
    }
  } catch (error) {
    throw mapFirebaseError(error)
  }
}

export async function reauthenticateCurrentUser(password?: string): Promise<void> {
  try {
    const user = auth.currentUser
    if (!user) {
      throw new DompetkuError('Sesi login tidak ditemukan. Silakan masuk ulang.')
    }

    const providers = getCurrentUserAuthProviders()
    const hasPasswordProvider = providers.includes('password')

    if (hasPasswordProvider) {
      if (!password) {
        throw new DompetkuError('Masukkan kata sandi Anda saat ini untuk verifikasi ulang.')
      }
      if (!user.email) {
        throw new DompetkuError('Email akun tidak ditemukan.')
      }
      const cred = firebaseAuth.EmailAuthProvider.credential(user.email, password)
      await firebaseAuth.reauthenticateWithCredential(user, cred)
      return
    }

    if (Capacitor.isNativePlatform()) {
      const SocialLogin = await ensureNativeSocialLogin()
      const { result } = await SocialLogin.login({
        provider: 'google',
        options: NATIVE_GOOGLE_LOGIN_OPTIONS,
      })
      if (result.responseType !== 'online' || !result.idToken) {
        throw new DompetkuError('Token verifikasi ulang Google tidak diterima.')
      }
      await firebaseAuth.reauthenticateWithCredential(
        user,
        GoogleAuthProvider.credential(result.idToken),
      )
      return
    }

    await firebaseAuth.reauthenticateWithPopup(user, buildGoogleProvider())
  } catch (error) {
    throw mapFirebaseError(error)
  }
}

function clearSensitiveLocalStorage(userId?: string): void {
  if (typeof localStorage !== 'undefined') {
    try {
      const preserved = new Set(['dompetku.sidebarCollapsed'])
      const toRemove: string[] = []
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i)
        if (k && k.startsWith('dompetku.') && !preserved.has(k)) {
          toRemove.push(k)
        }
      }
      for (const k of toRemove) {
        localStorage.removeItem(k)
      }
    } catch {
      // ignore restricted storage
    }
  }
  if (userId && typeof sessionStorage !== 'undefined') {
    try {
      sessionStorage.removeItem(`dompetku.tz.${userId}`)
    } catch {
      // ignore restricted storage
    }
  }
}

export async function signOutUser(): Promise<void> {
  try {
    const currentUid = auth.currentUser?.uid
    clearSeedCache()
    clearStoreCache()
    clearKnownAggregatePeriods()
    resetActiveUserTimezone()
    clearToasts()
    clearSensitiveLocalStorage(currentUid)
    await clearOutboxForUser(currentUid).catch(() => undefined)
    await cancelAllScheduledReminders().catch(() => undefined)

    if (Capacitor.isNativePlatform()) {
      await ensureNativeSocialLogin()
        .then((SocialLogin) => SocialLogin.logout({ provider: 'google' }))
        .catch(() => undefined)
    }

    await firebaseSignOut(auth)

    const wipePersistence = getOptionalExport<typeof firebaseLib.wipeFirestoreLocalPersistence>(
      firebaseLib,
      'wipeFirestoreLocalPersistence',
    )
    if (typeof wipePersistence === 'function') {
      await wipePersistence()
    }
    await clearDynamicCachesOnLogout()
  } catch (error) {
    throw mapFirebaseError(error)
  }
}

export async function deleteAccountPermanently(password?: string): Promise<void> {
  try {
    const user = auth.currentUser
    if (!user) {
      throw new DompetkuError('Sesi login tidak ditemukan. Silakan masuk ulang.')
    }

    await reauthenticateCurrentUser(password)
    await purgeAllUserSubcollections(user.uid)
    await withTimeout(deleteDoc(userDocRef(user.uid)))

    clearSeedCache()
    clearStoreCache()
    clearKnownAggregatePeriods()
    resetActiveUserTimezone()
    clearToasts()
    clearSensitiveLocalStorage(user.uid)
    await clearOutboxForUser(user.uid).catch(() => undefined)
    await cancelAllScheduledReminders().catch(() => undefined)

    if (Capacitor.isNativePlatform()) {
      await ensureNativeSocialLogin()
        .then((SocialLogin) => SocialLogin.logout({ provider: 'google' }))
        .catch(() => undefined)
    }

    await firebaseAuth.deleteUser(user)

    const wipePersistence = getOptionalExport<typeof firebaseLib.wipeFirestoreLocalPersistence>(
      firebaseLib,
      'wipeFirestoreLocalPersistence',
    )
    if (typeof wipePersistence === 'function') {
      await wipePersistence()
    }
    await clearDynamicCachesOnLogout()
  } catch (error) {
    throw mapFirebaseError(error)
  }
}
