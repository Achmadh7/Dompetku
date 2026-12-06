import { Capacitor } from '@capacitor/core'
import { Eye, EyeOff, Lock, Mail, User, Wallet, X } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { IosInstallBanner } from '../components/IosInstallBanner'
import { OfflineBanner } from '../components/StateViews'
import { useAuth } from '../hooks/useAuth'
import { useOnlineStatus } from '../hooks/useOnlineStatus'
import { GOOGLE_WEB_CLIENT_ID } from '../lib/firebase'
import { showToast } from '../services/toastService'

interface GoogleAccountsIdApi {
  initialize: (cfg: {
    client_id: string
    callback: (res: { credential?: string }) => void
    use_fedcm_for_prompt?: boolean
    use_fedcm_for_button?: boolean
    button_auto_select?: boolean
    itp_support?: boolean
  }) => void
  renderButton: (
    parent: HTMLElement,
    options: {
      theme?: string
      size?: string
      shape?: string
      width?: number
      text?: string
      locale?: string
    },
  ) => void
  prompt: (
    cb?: (notification: {
      isNotDisplayed?: () => boolean
      isSkippedMoment?: () => boolean
    }) => void,
  ) => void
  cancel?: () => void
}

declare global {
  interface Window {
    google?: {
      accounts?: {
        id?: GoogleAccountsIdApi
      }
    }
  }
}

let gsiScriptPromise: Promise<GoogleAccountsIdApi | null> | null = null

function loadGoogleGsiApi(): Promise<GoogleAccountsIdApi | null> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return Promise.resolve(null)
  }
  const existing = window.google?.accounts?.id
  if (existing) return Promise.resolve(existing)
  if (gsiScriptPromise) return gsiScriptPromise

  gsiScriptPromise = new Promise((resolve) => {
    let settled = false
    const finish = (api: GoogleAccountsIdApi | null) => {
      if (settled) return
      settled = true
      if (!api) gsiScriptPromise = null
      resolve(api)
    }

    const timeout = window.setTimeout(() => finish(null), 3500)
    const script = document.createElement('script')
    script.src = 'https://accounts.google.com/gsi/client'
    script.async = true
    script.defer = true
    script.onload = () => {
      window.clearTimeout(timeout)
      finish(window.google?.accounts?.id ?? null)
    }
    script.onerror = () => {
      window.clearTimeout(timeout)
      finish(null)
    }
    document.head.appendChild(script)
  })

  return gsiScriptPromise
}

function GoogleGlyph() {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27 3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10 5.35 0 9.25-3.67 9.25-9.09 0-1.15-.15-1.81-.15-1.81Z" />
    </svg>
  )
}

export function LoginPage() {
  const {
    signIn,
    signInWithGoogleToken,
    signInWithEmail,
    registerWithEmail,
    sendResetPassword,
    isSigningIn,
    authError,
    clearAuthError,
  } = useAuth()
  const isOnline = useOnlineStatus()

  const [isRegister, setIsRegister] = useState(false)
  const [loginEmail, setLoginEmail] = useState('')
  const [loginPassword, setLoginPassword] = useState('')
  const [showLoginPassword, setShowLoginPassword] = useState(false)

  const [regName, setRegName] = useState('')
  const [regEmail, setRegEmail] = useState('')
  const [regPassword, setRegPassword] = useState('')
  const [showRegPassword, setShowRegPassword] = useState(false)

  const [localError, setLocalError] = useState<string | null>(null)
  const [resetNotice, setResetNotice] = useState<string | null>(null)
  const [sendingReset, setSendingReset] = useState(false)
  const [invalidField, setInvalidField] = useState<'name' | 'email' | 'password' | null>(null)
  const [shakeParity, setShakeParity] = useState(0)
  const [googleSheetOpen, setGoogleSheetOpen] = useState(false)
  const [gisStatus, setGisStatus] = useState<'loading' | 'ready' | 'fallback'>('loading')
  const gisSlotRef = useRef<HTMLDivElement | null>(null)
  const displayError = localError ?? authError

  useEffect(() => {
    document.documentElement.classList.add('login-screen-lock')
    document.body.classList.add('login-screen-lock')
    return () => {
      document.documentElement.classList.remove('login-screen-lock')
      document.body.classList.remove('login-screen-lock')
    }
  }, [])

  useEffect(() => {
    if (!googleSheetOpen) return
    let cancelled = false
    setGisStatus('loading')

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setGoogleSheetOpen(false)
    }
    window.addEventListener('keydown', onKeyDown)

    void loadGoogleGsiApi().then((gid) => {
      if (cancelled) return
      if (!gid) {
        setGisStatus('fallback')
        return
      }
      try {
        gid.initialize({
          client_id: GOOGLE_WEB_CLIENT_ID,
          use_fedcm_for_prompt: true,
          use_fedcm_for_button: true,
          button_auto_select: false,
          itp_support: true,
          callback: (res) => {
            if (res?.credential) {
              setGoogleSheetOpen(false)
              void signInWithGoogleToken(res.credential)
            }
          },
        })
        if (gisSlotRef.current) {
          gisSlotRef.current.innerHTML = ''
          gid.renderButton(gisSlotRef.current, {
            theme: 'outline',
            size: 'large',
            shape: 'pill',
            width: Math.min(340, Math.max(260, gisSlotRef.current.clientWidth || 300)),
            text: 'continue_with',
            locale: 'id',
          })
        }
        gid.prompt((moment) => {
          if (!cancelled && (moment?.isNotDisplayed?.() || moment?.isSkippedMoment?.())) {
            setGisStatus('ready')
          }
        })
        setGisStatus('ready')
      } catch {
        setGisStatus('fallback')
      }
    })

    return () => {
      cancelled = true
      window.removeEventListener('keydown', onKeyDown)
      window.google?.accounts?.id?.cancel?.()
    }
  }, [googleSheetOpen, signInWithGoogleToken])

  const flagInvalid = (field: 'name' | 'email' | 'password', message: string) => {
    setLocalError(message)
    setInvalidField(field)
    setShakeParity((prev) => (prev === 0 ? 1 : 0))
  }

  const invalidCls = (active: boolean) =>
    active ? ` is-invalid ${shakeParity === 0 ? 'shake-a' : 'shake-b'}` : ''

  const switchMode = (nextRegister: boolean) => {
    setIsRegister(nextRegister)
    setLocalError(null)
    setResetNotice(null)
    setInvalidField(null)
    clearAuthError()
  }

  const handleForgotPassword = async () => {
    if (!isOnline || isSigningIn || sendingReset || !sendResetPassword) return
    setLocalError(null)
    setResetNotice(null)
    clearAuthError()
    if (!loginEmail.trim()) {
      flagInvalid('email', 'Masukkan email Anda terlebih dahulu untuk reset kata sandi.')
      return
    }
    setSendingReset(true)
    try {
      await sendResetPassword(loginEmail)
      setResetNotice('Jika email terdaftar, tautan reset kata sandi telah dikirim.')
      showToast({
        tone: 'success',
        title: 'Tautan reset sandi dikirim',
        description: 'Jika email terdaftar, periksa kotak masuk atau folder spam Anda.',
      })
    } catch (err) {
      setLocalError(
        err instanceof Error ? err.message : 'Gagal mengirim email reset kata sandi.',
      )
    } finally {
      setSendingReset(false)
    }
  }

  const handleEmailSignIn = async (e: FormEvent) => {
    e.preventDefault()
    if (!isOnline || isSigningIn) return
    setLocalError(null)
    setInvalidField(null)
    clearAuthError()

    if (!loginEmail.trim()) {
      flagInvalid('email', 'Email wajib diisi.')
      return
    }
    if (!loginPassword) {
      flagInvalid('password', 'Kata sandi wajib diisi.')
      return
    }
    await signInWithEmail(loginEmail, loginPassword)
  }

  const handleEmailRegister = async (e: FormEvent) => {
    e.preventDefault()
    if (!isOnline || isSigningIn) return
    setLocalError(null)
    setInvalidField(null)
    clearAuthError()

    if (regName.trim().length < 2) {
      flagInvalid('name', 'Nama lengkap minimal 2 karakter.')
      return
    }
    if (!regEmail.trim()) {
      flagInvalid('email', 'Email wajib diisi.')
      return
    }
    if (regPassword.length < 8) {
      flagInvalid('password', 'Kata sandi minimal 8 karakter.')
      return
    }
    await registerWithEmail(regName, regEmail, regPassword)
  }

  const handleGoogleSignIn = () => {
    if (!isOnline || isSigningIn) return
    setLocalError(null)
    setInvalidField(null)
    clearAuthError()

    const isMobileWeb =
      !Capacitor.isNativePlatform() &&
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(max-width: 639px)').matches

    if (isMobileWeb) {
      setGoogleSheetOpen(true)
      return
    }
    void signIn()
  }

  return (
    <div className="liquid-page">
      <div className="liquid-bg" aria-hidden="true">
        <div className="liquid-blob liquid-blob-a" />
        <div className="liquid-blob liquid-blob-b" />
      </div>

      <div className="liquid-banners">
        {!isOnline && <OfflineBanner />}
        <IosInstallBanner />
      </div>

      <main
        className={`liquid-card auth-login-enter${isRegister ? ' is-flipped' : ''}${
          isSigningIn ? ' signing-in' : ''
        }`}
        aria-label="Autentikasi Dompetku"
      >
        <div className="liquid-top-rim" aria-hidden="true" />

        <div className="mob-dome-curtain" aria-hidden="true" />

        <div className="mob-t-panel mob-t-top" aria-hidden={isRegister}>
          <h2>Halo, Selamat Datang</h2>
          <p>Belum punya akun Dompetku?</p>
          <button
            type="button"
            className="mob-t-outline-btn"
            tabIndex={isRegister ? -1 : 0}
            onClick={() => switchMode(true)}
          >
            Daftar
          </button>
        </div>

        <div className="mob-t-panel mob-t-bottom" aria-hidden={!isRegister}>
          <h2>Selamat Datang Kembali!</h2>
          <p>Sudah punya akun Dompetku?</p>
          <button
            type="button"
            className="mob-t-outline-btn"
            tabIndex={isRegister ? 0 : -1}
            onClick={() => switchMode(false)}
          >
            Masuk
          </button>
        </div>

        <div className="liquid-sheet-wrap">
          {/* Sign In Panel */}
          <section
            className="liquid-panel sign-in"
            aria-label="Masuk"
            aria-hidden={isRegister}
          >
            <div className="liquid-brand-mini">
              <span className="liquid-brand-dot" aria-hidden="true">
                <Wallet size={14} />
              </span>
              <span>Dompetku</span>
            </div>

            <h1 className="liquid-title">Selamat Datang</h1>
            <p className="liquid-subtext">Masuk dengan email untuk melanjutkan</p>

            <form onSubmit={handleEmailSignIn} className="liquid-form" noValidate>
              <div className="liquid-field">
                <label htmlFor="login-email" className="field-label">
                  Email
                </label>
                <div
                  className={`liquid-inp-shell${invalidCls(!isRegister && invalidField === 'email')}`}
                >
                  <Mail size={16} className="liquid-inp-ico" aria-hidden="true" />
                  <input
                    id="login-email"
                    type="email"
                    inputMode="email"
                    autoComplete="email"
                    className="liquid-inp"
                    placeholder="Alamat email"
                    value={loginEmail}
                    disabled={isSigningIn}
                    tabIndex={isRegister ? -1 : 0}
                    onChange={(e) => {
                      setLoginEmail(e.target.value)
                      if (localError) setLocalError(null)
                      if (invalidField === 'email') setInvalidField(null)
                      if (authError) clearAuthError()
                    }}
                  />
                </div>
              </div>

              <div className="liquid-field">
                <label htmlFor="login-password" className="field-label">
                  Kata Sandi
                </label>
                <div
                  className={`liquid-inp-shell liquid-pw-wrap${invalidCls(
                    !isRegister && invalidField === 'password',
                  )}`}
                >
                  <Lock size={16} className="liquid-inp-ico" aria-hidden="true" />
                  <input
                    id="login-password"
                    type={showLoginPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    className="liquid-inp liquid-inp-pw"
                    placeholder="Kata sandi"
                    value={loginPassword}
                    disabled={isSigningIn}
                    tabIndex={isRegister ? -1 : 0}
                    onChange={(e) => {
                      setLoginPassword(e.target.value)
                      if (localError) setLocalError(null)
                      if (invalidField === 'password') setInvalidField(null)
                      if (authError) clearAuthError()
                    }}
                  />
                  <button
                    type="button"
                    className="liquid-pw-toggle"
                    aria-label={showLoginPassword ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'}
                    tabIndex={isRegister ? -1 : 0}
                    onClick={() => setShowLoginPassword((prev) => !prev)}
                  >
                    {showLoginPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </div>

              {!isRegister && displayError && (
                <div className="error-box" role="alert">
                  {displayError}
                </div>
              )}

              {!isRegister && resetNotice && (
                <div
                  role="status"
                  style={{
                    fontSize: 12.5,
                    color: 'var(--brand)',
                    background: 'var(--transfer-bg)',
                    padding: '8px 10px',
                    borderRadius: 10,
                    fontWeight: 500,
                  }}
                >
                  {resetNotice}
                </div>
              )}

              <button
                type="submit"
                className="liquid-btn-primary"
                disabled={isSigningIn || !isOnline}
                tabIndex={isRegister ? -1 : 0}
              >
                {isSigningIn ? 'Memproses...' : 'Masuk'}
              </button>

              <div style={{ textAlign: 'right', marginTop: -2 }}>
                <button
                  type="button"
                  className="liquid-foot-link"
                  style={{ fontSize: 12 }}
                  disabled={isSigningIn || sendingReset || !isOnline}
                  tabIndex={isRegister ? -1 : 0}
                  onClick={() => void handleForgotPassword()}
                >
                  {sendingReset ? 'Mengirim...' : 'Lupa kata sandi?'}
                </button>
              </div>
            </form>

            <div className="liquid-or">ATAU</div>

            <button
              type="button"
              className="liquid-btn-google"
              disabled={isSigningIn || !isOnline}
              tabIndex={isRegister ? -1 : 0}
              onClick={handleGoogleSignIn}
            >
              <GoogleGlyph />
              <span>Lanjutkan dengan Google</span>
            </button>

            <div className="liquid-foot">
              Belum punya akun?{' '}
              <button
                type="button"
                className="liquid-foot-link"
                tabIndex={isRegister ? -1 : 0}
                onClick={() => switchMode(true)}
              >
                Buat akun
              </button>
            </div>
          </section>

          {/* Sign Up Panel */}
          <section
            className="liquid-panel sign-up"
            aria-label="Buat Akun"
            aria-hidden={!isRegister}
          >
            <div className="liquid-brand-mini">
              <span className="liquid-brand-dot" aria-hidden="true">
                <Wallet size={14} />
              </span>
              <span>Dompetku</span>
            </div>

            <h1 className="liquid-title">Buat Akun</h1>
            <p className="liquid-subtext">Mulai atur dompet &amp; anggaran bulanan Anda</p>

            <form onSubmit={handleEmailRegister} className="liquid-form" noValidate>
              <div className="liquid-field">
                <label htmlFor="reg-name" className="field-label">
                  Nama Lengkap
                </label>
                <div
                  className={`liquid-inp-shell${invalidCls(isRegister && invalidField === 'name')}`}
                >
                  <User size={16} className="liquid-inp-ico" aria-hidden="true" />
                  <input
                    id="reg-name"
                    type="text"
                    autoComplete="name"
                    maxLength={60}
                    className="liquid-inp"
                    placeholder="Nama lengkap"
                    value={regName}
                    disabled={isSigningIn}
                    tabIndex={isRegister ? 0 : -1}
                    onChange={(e) => {
                      setRegName(e.target.value)
                      if (localError) setLocalError(null)
                      if (invalidField === 'name') setInvalidField(null)
                      if (authError) clearAuthError()
                    }}
                  />
                </div>
              </div>

              <div className="liquid-field">
                <label htmlFor="reg-email" className="field-label">
                  Email
                </label>
                <div
                  className={`liquid-inp-shell${invalidCls(isRegister && invalidField === 'email')}`}
                >
                  <Mail size={16} className="liquid-inp-ico" aria-hidden="true" />
                  <input
                    id="reg-email"
                    type="email"
                    inputMode="email"
                    autoComplete="email"
                    className="liquid-inp"
                    placeholder="Alamat email"
                    value={regEmail}
                    disabled={isSigningIn}
                    tabIndex={isRegister ? 0 : -1}
                    onChange={(e) => {
                      setRegEmail(e.target.value)
                      if (localError) setLocalError(null)
                      if (invalidField === 'email') setInvalidField(null)
                      if (authError) clearAuthError()
                    }}
                  />
                </div>
              </div>

              <div className="liquid-field">
                <label htmlFor="reg-password" className="field-label">
                  Kata Sandi
                </label>
                <div
                  className={`liquid-inp-shell liquid-pw-wrap${invalidCls(
                    isRegister && invalidField === 'password',
                  )}`}
                >
                  <Lock size={16} className="liquid-inp-ico" aria-hidden="true" />
                  <input
                    id="reg-password"
                    type={showRegPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    className="liquid-inp liquid-inp-pw"
                    placeholder="Minimal 8 karakter"
                    value={regPassword}
                    disabled={isSigningIn}
                    tabIndex={isRegister ? 0 : -1}
                    onChange={(e) => {
                      setRegPassword(e.target.value)
                      if (localError) setLocalError(null)
                      if (invalidField === 'password') setInvalidField(null)
                      if (authError) clearAuthError()
                    }}
                  />
                  <button
                    type="button"
                    className="liquid-pw-toggle"
                    aria-label={showRegPassword ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'}
                    tabIndex={isRegister ? 0 : -1}
                    onClick={() => setShowRegPassword((prev) => !prev)}
                  >
                    {showRegPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </div>

              {isRegister && displayError && (
                <div className="error-box" role="alert">
                  {displayError}
                </div>
              )}

              <button
                type="submit"
                className="liquid-btn-primary"
                disabled={isSigningIn || !isOnline}
                tabIndex={isRegister ? 0 : -1}
              >
                {isSigningIn ? 'Mendaftar...' : 'Buat Akun'}
              </button>
            </form>

            <div className="liquid-foot">
              Sudah punya akun?{' '}
              <button
                type="button"
                className="liquid-foot-link"
                tabIndex={isRegister ? 0 : -1}
                onClick={() => switchMode(false)}
              >
                Masuk
              </button>
            </div>
          </section>
        </div>

        {/* Sliding Liquid Curtain (Desktop/Tablet >=640px) */}
        <div className="liquid-curtain-shell">
          <div className="liquid-curtain">
            <div className="liquid-curtain-view view-left" aria-hidden={!isRegister}>
              <h2>Sudah Punya Akun?</h2>
              <p>Masuk kembali untuk memantau saldo dompet dan anggaran bulan ini.</p>
              <button
                type="button"
                className="liquid-btn-ghost"
                tabIndex={isRegister ? 0 : -1}
                onClick={() => switchMode(false)}
              >
                Masuk
              </button>
            </div>
            <div className="liquid-curtain-view view-right" aria-hidden={isRegister}>
              <h2>Baru di Sini?</h2>
              <p>Daftar sekarang dan kelola keuangan pribadi Anda dengan rapi.</p>
              <button
                type="button"
                className="liquid-btn-ghost"
                tabIndex={isRegister ? -1 : 0}
                onClick={() => switchMode(true)}
              >
                Daftar
              </button>
            </div>
          </div>
        </div>
      </main>

      {googleSheetOpen && (
        <div
          className="modal-backdrop google-sheet-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="google-sheet-title"
          onClick={() => setGoogleSheetOpen(false)}
        >
          <div
            className="modal-panel google-sheet-panel"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="google-sheet-handle" aria-hidden="true" />
            <div className="google-sheet-head">
              <div className="google-sheet-title-wrap">
                <span className="google-sheet-ico" aria-hidden="true">
                  <GoogleGlyph />
                </span>
                <div>
                  <h2 id="google-sheet-title" className="google-sheet-title">
                    Masuk dengan Google
                  </h2>
                  <p className="google-sheet-sub">
                    Pilih akun Google Anda langsung tanpa berpindah halaman.
                  </p>
                </div>
              </div>
              <button
                type="button"
                className="icon-btn google-sheet-close"
                aria-label="Tutup"
                onClick={() => setGoogleSheetOpen(false)}
              >
                <X size={18} />
              </button>
            </div>

            <div className="google-gis-wrap">
              <div ref={gisSlotRef} className="google-gis-slot" />
              {gisStatus === 'loading' && (
                <div className="google-gis-status">Menyiapkan pemilih akun Google...</div>
              )}
              {gisStatus === 'fallback' && (
                <div className="google-gis-status">
                  Pemilih akun cepat tidak tersedia di browser ini. Gunakan tombol di bawah untuk
                  melanjutkan masuk dengan Google.
                </div>
              )}
            </div>

            {gisStatus === 'fallback' ? (
              <button
                type="button"
                className="liquid-btn-google google-sheet-fallback-btn"
                disabled={isSigningIn || !isOnline}
                onClick={() => {
                  setGoogleSheetOpen(false)
                  void signIn()
                }}
              >
                <GoogleGlyph />
                <span>Lanjutkan lewat Akun Google</span>
              </button>
            ) : (
              <div className="google-sheet-alt-row">
                <span>Akun belum terdaftar di browser ini?</span>
                <button
                  type="button"
                  className="liquid-foot-link google-sheet-alt-btn"
                  disabled={isSigningIn || !isOnline}
                  onClick={() => {
                    setGoogleSheetOpen(false)
                    void signIn()
                  }}
                >
                  Masuk lewat Akun Google
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
