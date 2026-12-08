import { Capacitor } from '@capacitor/core'
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import { DompetkuError, type AppUserProfile } from '../types/dompetku'

let authServicePromise: Promise<typeof import('../services/authService')> | null = null

function loadAuthService(): Promise<typeof import('../services/authService')> {
  if (!authServicePromise) {
    authServicePromise = import('../services/authService')
  }
  return authServicePromise
}

interface AuthContextValue {
  user: AppUserProfile | null
  initializing: boolean
  hasSessionHint: boolean
  authError: string | null
  isSigningIn: boolean
  isSigningOut: boolean
  signIn: () => Promise<void>
  signInWithGoogleToken: (idToken: string) => Promise<void>
  signInWithEmail: (email: string, password: string) => Promise<void>
  registerWithEmail: (fullName: string, email: string, password: string) => Promise<void>
  sendResetPassword?: (email: string) => Promise<void>
  resendVerification?: () => Promise<void>
  deleteAccount?: (password?: string) => Promise<void>
  signOut: () => Promise<void>
  clearAuthError: () => void
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined)
const SESSION_HINT_KEY = 'dompetku_has_session'

function readSessionHint(): boolean {
  try {
    return typeof window !== 'undefined' && window.localStorage?.getItem(SESSION_HINT_KEY) === '1'
  } catch {
    return false
  }
}

function writeSessionHint(hasSession: boolean): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return
    if (hasSession) {
      window.localStorage.setItem(SESSION_HINT_KEY, '1')
    } else {
      window.localStorage.removeItem(SESSION_HINT_KEY)
    }
  } catch {
    // Ignore restricted storage contexts
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AppUserProfile | null>(null)
  const [initializing, setInitializing] = useState(true)
  const [hasSessionHint, setHasSessionHint] = useState<boolean>(readSessionHint)
  const [authError, setAuthError] = useState<string | null>(null)
  const [isSigningIn, setIsSigningIn] = useState(false)
  const [isSigningOut, setIsSigningOut] = useState(false)

  useEffect(() => {
    let cancelled = false
    let unsubscribe: (() => void) | undefined

    void loadAuthService().then((svc) => {
      if (cancelled) return

      void svc.completeRedirectSignIn().catch((err) => {
        if (!cancelled && err instanceof DompetkuError) {
          setAuthError(err.message)
        }
      })

      unsubscribe = svc.subscribeAuthState((profile) => {
        if (cancelled) return
        setUser(profile)
        setInitializing(false)
        const signedIn = Boolean(profile)
        setHasSessionHint(signedIn)
        writeSessionHint(signedIn)
        if (profile) {
          setIsSigningIn(false)
        }
      })
    })

    return () => {
      cancelled = true
      unsubscribe?.()
    }
  }, [])

  // Reset hung mobile popup state if the user switches back without finishing OAuth.
  useEffect(() => {
    if (!isSigningIn || Capacitor.isNativePlatform()) return
    let resetTimer: number | null = null

    const scheduleRecovery = () => {
      if (document.visibilityState === 'hidden') return
      if (resetTimer !== null) window.clearTimeout(resetTimer)
      resetTimer = window.setTimeout(() => {
        setIsSigningIn(false)
      }, 1800)
    }

    window.addEventListener('focus', scheduleRecovery)
    document.addEventListener('visibilitychange', scheduleRecovery)
    return () => {
      if (resetTimer !== null) window.clearTimeout(resetTimer)
      window.removeEventListener('focus', scheduleRecovery)
      document.removeEventListener('visibilitychange', scheduleRecovery)
    }
  }, [isSigningIn])

  const signIn = useCallback(async () => {
    setIsSigningIn(true)
    setAuthError(null)
    try {
      const svc = await loadAuthService()
      await svc.signInWithGoogle()
    } catch (err) {
      setAuthError(
        err instanceof DompetkuError
          ? err.message
          : 'Gagal masuk dengan Google. Silakan coba lagi.',
      )
    } finally {
      setIsSigningIn(false)
    }
  }, [])

  const signInWithGoogleToken = useCallback(async (idToken: string) => {
    setIsSigningIn(true)
    setAuthError(null)
    try {
      const svc = await loadAuthService()
      await svc.signInWithGoogleIdToken(idToken)
    } catch (err) {
      setAuthError(
        err instanceof DompetkuError
          ? err.message
          : 'Gagal masuk dengan Google. Silakan coba lagi.',
      )
    } finally {
      setIsSigningIn(false)
    }
  }, [])

  const signInWithEmail = useCallback(async (email: string, password: string) => {
    setIsSigningIn(true)
    setAuthError(null)
    try {
      const svc = await loadAuthService()
      await svc.signInWithEmailPassword(email, password)
    } catch (err) {
      setAuthError(
        err instanceof DompetkuError
          ? err.message
          : 'Gagal masuk dengan email. Silakan coba lagi.',
      )
    } finally {
      setIsSigningIn(false)
    }
  }, [])

  const registerWithEmail = useCallback(
    async (fullName: string, email: string, password: string) => {
      setIsSigningIn(true)
      setAuthError(null)
      try {
        const svc = await loadAuthService()
        const profile = await svc.registerWithEmailPassword(fullName, email, password)
        if (profile) {
          setUser(profile)
        }
      } catch (err) {
        setAuthError(
          err instanceof DompetkuError
            ? err.message
            : 'Gagal membuat akun. Silakan coba lagi.',
        )
      } finally {
        setIsSigningIn(false)
      }
    },
    [],
  )

  const sendResetPassword = useCallback(async (email: string) => {
    const svc = await loadAuthService()
    await svc.sendPasswordReset(email)
  }, [])

  const resendVerification = useCallback(async () => {
    const svc = await loadAuthService()
    await svc.resendVerificationEmail()
  }, [])

  const deleteAccount = useCallback(async (password?: string) => {
    const svc = await loadAuthService()
    await svc.deleteAccountPermanently(password)
  }, [])

  const signOut = useCallback(async () => {
    setIsSigningOut(true)
    setAuthError(null)
    try {
      const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
      if (!reduced) {
        await new Promise((resolve) => window.setTimeout(resolve, 180))
      }
      const svc = await loadAuthService()
      await svc.signOutUser()
    } finally {
      setIsSigningOut(false)
    }
  }, [])

  const clearAuthError = useCallback(() => setAuthError(null), [])

  const value = useMemo(
    () => ({
      user,
      initializing,
      hasSessionHint,
      authError,
      isSigningIn,
      isSigningOut,
      signIn,
      signInWithGoogleToken,
      signInWithEmail,
      registerWithEmail,
      sendResetPassword,
      resendVerification,
      deleteAccount,
      signOut,
      clearAuthError,
    }),
    [
      user,
      initializing,
      hasSessionHint,
      authError,
      isSigningIn,
      isSigningOut,
      signIn,
      signInWithGoogleToken,
      signInWithEmail,
      registerWithEmail,
      sendResetPassword,
      resendVerification,
      deleteAccount,
      signOut,
      clearAuthError,
    ],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within AuthProvider')
  return ctx
}
