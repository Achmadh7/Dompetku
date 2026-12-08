import { Lock } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { useAuth } from '../hooks/useAuth'
import {
  getAppLockConfig,
  getPinLockoutRemainingMs,
  isAppLockEnabled,
  shouldForceSignOutForPinLockout,
  verifyAppPin,
} from '../services/appSecurityService'
import { DompetkuError } from '../types/dompetku'

export function AppLockGate({ children }: { children: ReactNode }) {
  const { signOut } = useAuth()
  const [locked, setLocked] = useState<boolean>(() => isAppLockEnabled())
  const [pin, setPin] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [verifying, setVerifying] = useState(false)
  const [signingOut, setSigningOut] = useState(false)
  const hiddenAtRef = useRef<number | null>(null)
  const idleTimerRef = useRef<number | null>(null)

  useEffect(() => {
    const triggerLock = () => {
      setPin('')
      setError(null)
      setLocked(true)
    }

    const resetIdleTimer = () => {
      if (idleTimerRef.current !== null) {
        window.clearTimeout(idleTimerRef.current)
        idleTimerRef.current = null
      }
      const cfg = getAppLockConfig()
      if (!cfg?.enabled || locked || cfg.lockAfterSeconds <= 0) return
      idleTimerRef.current = window.setTimeout(() => {
        if (getAppLockConfig()?.enabled) {
          triggerLock()
        }
      }, cfg.lockAfterSeconds * 1000)
    }

    const checkElapsedBackground = () => {
      const cfg = getAppLockConfig()
      if (!cfg?.enabled) {
        hiddenAtRef.current = null
        return
      }
      if (hiddenAtRef.current !== null) {
        const elapsedSec = (Date.now() - hiddenAtRef.current) / 1000
        hiddenAtRef.current = null
        if (elapsedSec >= cfg.lockAfterSeconds) {
          triggerLock()
          return
        }
      }
      resetIdleTimer()
    }

    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        hiddenAtRef.current = Date.now()
      } else if (document.visibilityState === 'visible') {
        checkElapsedBackground()
      }
    }

    const onBlur = () => {
      if (hiddenAtRef.current === null) {
        hiddenAtRef.current = Date.now()
      }
    }

    const activityEvents = ['pointerdown', 'keydown', 'touchstart', 'scroll'] as const
    for (const evt of activityEvents) {
      window.addEventListener(evt, resetIdleTimer, { passive: true })
    }
    document.addEventListener('visibilitychange', onVisibilityChange)
    window.addEventListener('blur', onBlur)
    window.addEventListener('focus', checkElapsedBackground)
    window.addEventListener('dompetku:pin-lock-changed', resetIdleTimer)
    resetIdleTimer()

    return () => {
      if (idleTimerRef.current !== null) {
        window.clearTimeout(idleTimerRef.current)
        idleTimerRef.current = null
      }
      for (const evt of activityEvents) {
        window.removeEventListener(evt, resetIdleTimer)
      }
      document.removeEventListener('visibilitychange', onVisibilityChange)
      window.removeEventListener('blur', onBlur)
      window.removeEventListener('focus', checkElapsedBackground)
      window.removeEventListener('dompetku:pin-lock-changed', resetIdleTimer)
    }
  }, [locked])

  if (!locked) {
    return <>{children}</>
  }

  const handleUnlock = async (e: FormEvent) => {
    e.preventDefault()
    if (!pin.trim()) {
      setError('Masukkan PIN aplikasi Anda.')
      return
    }
    const lockoutMs = getPinLockoutRemainingMs()
    if (lockoutMs > 0) {
      setError(`Terlalu banyak percobaan salah. Coba lagi dalam ${Math.ceil(lockoutMs / 1000)} detik.`)
      return
    }

    setVerifying(true)
    setError(null)
    try {
      const ok = await verifyAppPin(pin)
      if (ok) {
        setLocked(false)
        setPin('')
      } else if (shouldForceSignOutForPinLockout()) {
        setError('Terlalu banyak percobaan PIN salah. Mengeluarkan akun demi keamanan.')
        await signOut()
      } else {
        const nextLockoutMs = getPinLockoutRemainingMs()
        setError(
          nextLockoutMs > 0
            ? `Terlalu banyak percobaan salah. Coba lagi dalam ${Math.ceil(nextLockoutMs / 1000)} detik.`
            : 'PIN salah. Silakan coba lagi.',
        )
      }
    } catch (err) {
      setError(err instanceof DompetkuError ? err.message : 'Gagal memverifikasi PIN.')
    } finally {
      setVerifying(false)
    }
  }

  const handleSignOutReset = async () => {
    setSigningOut(true)
    setError(null)
    try {
      await signOut()
    } catch (err) {
      setError(err instanceof DompetkuError ? err.message : 'Gagal keluar dari akun. Coba lagi.')
    } finally {
      setSigningOut(false)
    }
  }

  return (
    <div
      style={{
        minHeight: '100svh',
        display: 'grid',
        placeItems: 'center',
        padding: 24,
        background: 'var(--bg-fallback)',
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="app-lock-title"
    >
      <form
        onSubmit={handleUnlock}
        className="glass-card card-pad stack-col"
        style={{ width: '100%', maxWidth: 340, textAlign: 'center' }}
      >
        <div
          className="tx-icon"
          style={{
            margin: '0 auto',
            width: 48,
            height: 48,
            background: 'var(--transfer-bg)',
            color: 'var(--brand)',
          }}
        >
          <Lock size={22} aria-hidden="true" />
        </div>
        <h2 id="app-lock-title" style={{ margin: 0, fontSize: 18 }}>
          Dompetku Terkunci
        </h2>
        <p style={{ margin: 0, fontSize: 13, color: 'var(--text-muted)' }}>
          Masukkan PIN lokal Anda untuk membuka catatan keuangan.
        </p>
        <label htmlFor="app-lock-pin-input" className="field-label" style={{ textAlign: 'left' }}>
          PIN Aplikasi
        </label>
        <input
          id="app-lock-pin-input"
          name="app-lock-pin"
          type="password"
          inputMode="numeric"
          autoComplete="off"
          maxLength={8}
          className="input mono"
          style={{ textAlign: 'center', letterSpacing: '0.25em' }}
          placeholder="••••"
          value={pin}
          disabled={verifying || signingOut}
          onChange={(e) => {
            setPin(e.target.value.replace(/[^0-9]/g, ''))
            if (error) setError(null)
          }}
          autoFocus
        />
        {error && (
          <div className="error-box" role="alert">
            {error}
          </div>
        )}
        <button type="submit" className="btn btn-primary" disabled={verifying || signingOut}>
          {verifying ? 'Memverifikasi...' : 'Buka Kunci'}
        </button>
        <button
          type="button"
          className="btn btn-sm"
          disabled={verifying || signingOut}
          onClick={() => void handleSignOutReset()}
        >
          {signingOut ? 'Keluar...' : 'Lupa PIN? Keluar Akun'}
        </button>
      </form>
    </div>
  )
}
