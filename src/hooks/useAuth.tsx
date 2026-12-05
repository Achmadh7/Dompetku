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

  useEffect(() => {
    void completeRedirectSignIn().catch((err) => {
      if (err instanceof DompetkuError) {
        setAuthError(err.message)
      }
    })

    const unsubscribe = subscribeAuthState((profile) => {
      setUser(profile)
      setInitializing(false)
    })

    return unsubscribe
  }, [])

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
    await signOutUser()
  }, [])

  const clearAuthError = useCallback(() => setAuthError(null), [])

  const value = useMemo(
    () => ({
      user,
      initializing,
      authError,
      isSigningIn,
      signIn,
      signOut,
      clearAuthError,
    }),
    [user, initializing, authError, isSigningIn, signIn, signOut, clearAuthError],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within AuthProvider')
  return ctx
}
