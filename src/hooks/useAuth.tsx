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
import {
  completeRedirectSignIn,
  signInWithGoogle,
  signOutUser,
  subscribeAuthState,
} from '../services/authService'
import { DompetkuError, type AppUserProfile } from '../types/dompetku'

interface AuthContextValue {
  user: AppUserProfile | null
  initializing: boolean
  authError: string | null
  isSigningIn: boolean
  isSigningOut: boolean
  signIn: () => Promise<void>
  signOut: () => Promise<void>
  clearAuthError: () => void
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AppUserProfile | null>(null)
  const [initializing, setInitializing] = useState(true)
  const [authError, setAuthError] = useState<string | null>(null)
  const [isSigningIn, setIsSigningIn] = useState(false)
  const [isSigningOut, setIsSigningOut] = useState(false)

  useEffect(() => {
    void completeRedirectSignIn().catch((err) => {
      if (err instanceof DompetkuError) {
        setAuthError(err.message)
      }
    })

    const unsubscribe = subscribeAuthState((profile) => {
      setUser(profile)
      setInitializing(false)
      if (profile) {
        setIsSigningIn(false)
      }
    })

    return unsubscribe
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
      await signInWithGoogle()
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

  const signOut = useCallback(async () => {
    setIsSigningOut(true)
    setAuthError(null)
    try {
      const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
      if (!reduced) {
        await new Promise((resolve) => window.setTimeout(resolve, 180))
      }
      await signOutUser()
    } finally {
      setIsSigningOut(false)
    }
  }, [])

  const clearAuthError = useCallback(() => setAuthError(null), [])

  const value = useMemo(
    () => ({
      user,
      initializing,
      authError,
      isSigningIn,
      isSigningOut,
      signIn,
      signOut,
      clearAuthError,
    }),
    [user, initializing, authError, isSigningIn, isSigningOut, signIn, signOut, clearAuthError],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within AuthProvider')
  return ctx
}
