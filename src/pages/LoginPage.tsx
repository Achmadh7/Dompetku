import { Capacitor } from '@capacitor/core'
import { ChevronLeft, Eye, EyeOff, Lock, Mail, User, Wallet, X } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { IosInstallBanner } from '../components/IosInstallBanner'
import { OfflineBanner } from '../components/StateViews'
import { useAuth } from '../hooks/useAuth'
import { useOnlineStatus } from '../hooks/useOnlineStatus'
import { GOOGLE_WEB_CLIENT_ID } from '../lib/googleClientId'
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

function GoogleColorGlyph() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.745 12.27c0-.79-.07-1.54-.19-2.27h-11.3v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
      />
      <path
        fill="#34A853"
        d="M12.255 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96h-3.98v3.09C3.515 21.3 7.615 24 12.255 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.525 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62h-3.98a11.86 11.86 0 0 0 0 10.76l3.98-3.09z"
      />
      <path
        fill="#EA4335"
        d="M12.255 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C18.205 1.19 15.495 0 12.255 0c-4.64 0-8.74 2.7-10.71 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
      />
    </svg>
  )
}

function getIsMobileAppViewport(): boolean {
  if (Capacitor.isNativePlatform()) return true
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false
  return window.matchMedia('(max-width: 639px)').matches
}

type MobileAuthView = 'welcome' | 'login' | 'register'
type IntroPhase = 'blank' | 'logo' | 'wordmark' | 'glide' | 'ready'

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

  const [isMobileApp, setIsMobileApp] = useState<boolean>(getIsMobileAppViewport)
  const [mobileView, setMobileView] = useState<MobileAuthView>('welcome')
  const [introPhase, setIntroPhase] = useState<IntroPhase>('wordmark')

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
    if (Capacitor.isNativePlatform()) {
      setIsMobileApp(true)
      return
    }
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return
    const mq = window.matchMedia('(max-width: 639px)')
    const onChange = () => setIsMobileApp(mq.matches)
    onChange()
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', onChange)
      return () => mq.removeEventListener('change', onChange)
    }
    mq.addListener(onChange)
    return () => mq.removeListener(onChange)
  }, [])

  useEffect(() => {
    if (!isMobileApp) return
    const prefersReduced =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches

    if (prefersReduced) {
      setIntroPhase('ready')
      return
    }

    setIntroPhase('wordmark')
    const t1 = window.setTimeout(() => setIntroPhase('glide'), 220)
    const t2 = window.setTimeout(() => setIntroPhase('ready'), 420)

    return () => {
      window.clearTimeout(t1)
      window.clearTimeout(t2)
    }
  }, [isMobileApp])

  useEffect(() => {
    if (!isMobileApp || mobileView === 'welcome' || googleSheetOpen) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMobileView('welcome')
        setLocalError(null)
        setResetNotice(null)
        setInvalidField(null)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [isMobileApp, mobileView, googleSheetOpen])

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

  const openMobileView = (nextView: MobileAuthView) => {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur()
    }
    setMobileView(nextView)
    if (nextView === 'login') setIsRegister(false)
    if (nextView === 'register') setIsRegister(true)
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

  const googleSheetModal = googleSheetOpen ? (
    <div
      className="modal-backdrop google-sheet-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="google-sheet-title"
      onClick={() => setGoogleSheetOpen(false)}
    >
      <div className="modal-panel google-sheet-panel" onClick={(e) => e.stopPropagation()}>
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
  ) : null

  if (isMobileApp) {
    const isFormOpen = mobileView !== 'welcome'
    const showingRegister = isRegister

    return (
      <div
        className={`k4-page${isSigningIn ? ' is-signing-in' : ''}`}
        data-phase={introPhase}
        data-view={mobileView}
      >
        <div className="k4-banners">
          {!isOnline && <OfflineBanner />}
          <IosInstallBanner />
        </div>

        <main className="k4-stage" aria-label="Autentikasi Dompetku">
          {/* 4A: Welcome Mint Calm */}
          <section
            className="k4-welcome-view"
            aria-label="Selamat Datang"
            aria-hidden={isFormOpen}
            inert={isFormOpen}
          >
            <div className="k4-hero-art" aria-hidden="true">
              <svg
                className="k4-hero-svg"
                viewBox="0 0 340 310"
                preserveAspectRatio="xMidYMax meet"
              >
                <path
                  d="M74 294 L74 146 A96 96 0 0 1 266 146 L266 294 Z"
                  fill="#FFFFFF"
                  opacity="0.68"
                />
                <path
                  d="M170 254 L170 112"
                  stroke="var(--brand)"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                />
                <path
                  d="M170 218 C196 210 218 192 226 168 C198 172 178 188 170 218 Z"
                  fill="var(--brand-light)"
                />
                <path
                  d="M170 186 C146 178 130 160 126 138 C150 142 164 158 170 186 Z"
                  fill="var(--brand-bright)"
                />
                <path
                  d="M170 156 C192 146 206 126 212 104 C188 110 174 128 170 156 Z"
                  fill="var(--brand)"
                />
                <circle
                  cx="118"
                  cy="208"
                  r="15.5"
                  fill="#FFFFFF"
                  stroke="var(--brand-light)"
                  strokeWidth="1.6"
                />
                <text
                  x="118"
                  y="212.5"
                  textAnchor="middle"
                  fill="var(--brand)"
                  fontSize="11.5"
                  fontWeight="800"
                  fontFamily="'Plus Jakarta Sans', sans-serif"
                >
                  Rp
                </text>
              </svg>
              <div className="k4-hero-fade" />
            </div>

            <div className="k4-welcome-body">
              {/* Shared Brand Lockup: Splash Center -> Glides to Welcome Position */}
              <div className="k4-brand-lockup">
                <div className="k4-brand-badge" aria-hidden="true">
                  <svg
                    width="28"
                    height="28"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="var(--brand-light)"
                    strokeWidth="2.1"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1" />
                    <path d="M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4" />
                  </svg>
                </div>
                <h1 className="k4-wordmark">
                  <strong>Dompet</strong>
                  <span>ku</span>
                </h1>
              </div>

              <div className="k4-trust-pill k4-stagger k4-stagger-1">
                <Lock size={13} aria-hidden="true" />
                <span>Data pribadi aman &amp; terenkripsi</span>
              </div>

              <div className="k4-welcome-actions">
                <button
                  type="button"
                  className="k4-cta k4-cta-primary k4-stagger k4-stagger-2"
                  tabIndex={isFormOpen ? -1 : 0}
                  onClick={() => openMobileView('login')}
                >
                  Masuk
                </button>
                <button
                  type="button"
                  className="k4-cta k4-cta-mint k4-stagger k4-stagger-3"
                  tabIndex={isFormOpen ? -1 : 0}
                  onClick={() => openMobileView('register')}
                >
                  Daftar Akun Baru
                </button>
              </div>
            </div>
          </section>

          {/* 4B: Form Masuk / Daftar Mint Calm */}
          <section
            className="k4-form-view"
            aria-label={showingRegister ? 'Buat Akun' : 'Masuk'}
            aria-hidden={!isFormOpen}
            inert={!isFormOpen}
          >
            <div className="k4-form-inner">
              <div className="k4-top-row">
                <button
                  type="button"
                  className="k4-back-btn"
                  aria-label="Kembali"
                  tabIndex={isFormOpen ? 0 : -1}
                  onClick={() => openMobileView('welcome')}
                >
                  <ChevronLeft size={20} aria-hidden="true" />
                </button>
              </div>

              {!showingRegister ? (
                <>
                  <h2 className="k4-form-heading">
                    Masuk dengan tenang,
                    <br />
                    saldo selalu terjaga.
                  </h2>

                  <form onSubmit={handleEmailSignIn} className="k4-form" noValidate>
                    <div>
                      <label htmlFor="k4-login-email" className="sr-only">
                        Email
                      </label>
                      <div
                        className={`k4-inp-shell${invalidCls(
                          !showingRegister && invalidField === 'email',
                        )}`}
                      >
                        <input
                          id="k4-login-email"
                          name="email"
                          type="email"
                          inputMode="email"
                          autoComplete="email"
                          className="k4-inp"
                          placeholder="Email Anda"
                          value={loginEmail}
                          disabled={isSigningIn}
                          tabIndex={isFormOpen ? 0 : -1}
                          onChange={(e) => {
                            setLoginEmail(e.target.value)
                            if (localError) setLocalError(null)
                            if (invalidField === 'email') setInvalidField(null)
                            if (authError) clearAuthError()
                          }}
                        />
                      </div>
                    </div>

                    <div>
                      <label htmlFor="k4-login-password" className="sr-only">
                        Kata Sandi
                      </label>
                      <div
                        className={`k4-inp-shell${invalidCls(
                          !showingRegister && invalidField === 'password',
                        )}`}
                      >
                        <input
                          id="k4-login-password"
                          name="password"
                          type={showLoginPassword ? 'text' : 'password'}
                          autoComplete="current-password"
                          className="k4-inp"
                          placeholder="Kata sandi"
                          value={loginPassword}
                          disabled={isSigningIn}
                          tabIndex={isFormOpen ? 0 : -1}
                          onChange={(e) => {
                            setLoginPassword(e.target.value)
                            if (localError) setLocalError(null)
                            if (invalidField === 'password') setInvalidField(null)
                            if (authError) clearAuthError()
                          }}
                        />
                        <button
                          type="button"
                          className="k4-pw-toggle"
                          aria-label={
                            showLoginPassword ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'
                          }
                          tabIndex={isFormOpen ? 0 : -1}
                          onClick={() => setShowLoginPassword((prev) => !prev)}
                        >
                          {showLoginPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                        </button>
                      </div>
                    </div>

                    <div className="k4-forgot-row">
                      <button
                        type="button"
                        className="k4-forgot-btn"
                        disabled={isSigningIn || sendingReset || !isOnline}
                        tabIndex={isFormOpen ? 0 : -1}
                        onClick={() => void handleForgotPassword()}
                      >
                        {sendingReset ? 'Mengirim...' : 'Lupa Kata Sandi?'}
                      </button>
                    </div>

                    {displayError && (
                      <div className="error-box" role="alert">
                        {displayError}
                      </div>
                    )}

                    {resetNotice && (
                      <div className="k4-notice-box" role="status">
                        {resetNotice}
                      </div>
                    )}

                    <button
                      type="submit"
                      className="k4-cta k4-cta-primary"
                      disabled={isSigningIn || !isOnline}
                      tabIndex={isFormOpen ? 0 : -1}
                    >
                      {isSigningIn ? 'Memproses...' : 'Masuk'}
                    </button>
                  </form>

                  <div className="k4-divider">Atau masuk dengan</div>

                  <button
                    type="button"
                    className="k4-google-btn"
                    disabled={isSigningIn || !isOnline}
                    tabIndex={isFormOpen ? 0 : -1}
                    onClick={handleGoogleSignIn}
                  >
                    <GoogleColorGlyph />
                    <span>Lanjutkan dengan Google</span>
                  </button>

                  <div className="k4-bottom-switch">
                    Belum punya akun?{' '}
                    <button
                      type="button"
                      className="k4-switch-link"
                      tabIndex={isFormOpen ? 0 : -1}
                      onClick={() => openMobileView('register')}
                    >
                      Daftar Sekarang
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <h2 className="k4-form-heading">
                    Mulai catatan rapi,
                    <br />
                    tanpa ribet.
                  </h2>

                  <form onSubmit={handleEmailRegister} className="k4-form" noValidate>
                    <div>
                      <label htmlFor="k4-reg-name" className="sr-only">
                        Nama Lengkap
                      </label>
                      <div
                        className={`k4-inp-shell${invalidCls(
                          showingRegister && invalidField === 'name',
                        )}`}
                      >
                        <input
                          id="k4-reg-name"
                          name="name"
                          type="text"
                          autoComplete="name"
                          maxLength={60}
                          className="k4-inp"
                          placeholder="Nama lengkap"
                          value={regName}
                          disabled={isSigningIn}
                          tabIndex={isFormOpen ? 0 : -1}
                          onChange={(e) => {
                            setRegName(e.target.value)
                            if (localError) setLocalError(null)
                            if (invalidField === 'name') setInvalidField(null)
                            if (authError) clearAuthError()
                          }}
                        />
                      </div>
                    </div>

                    <div>
                      <label htmlFor="k4-reg-email" className="sr-only">
                        Email
                      </label>
                      <div
                        className={`k4-inp-shell${invalidCls(
                          showingRegister && invalidField === 'email',
                        )}`}
                      >
                        <input
                          id="k4-reg-email"
                          name="email"
                          type="email"
                          inputMode="email"
                          autoComplete="email"
                          className="k4-inp"
                          placeholder="Email Anda"
                          value={regEmail}
                          disabled={isSigningIn}
                          tabIndex={isFormOpen ? 0 : -1}
                          onChange={(e) => {
                            setRegEmail(e.target.value)
                            if (localError) setLocalError(null)
                            if (invalidField === 'email') setInvalidField(null)
                            if (authError) clearAuthError()
                          }}
                        />
                      </div>
                    </div>

                    <div>
                      <label htmlFor="k4-reg-password" className="sr-only">
                        Kata Sandi
                      </label>
                      <div
                        className={`k4-inp-shell${invalidCls(
                          showingRegister && invalidField === 'password',
                        )}`}
                      >
                        <input
                          id="k4-reg-password"
                          name="password"
                          type={showRegPassword ? 'text' : 'password'}
                          autoComplete="new-password"
                          className="k4-inp"
                          placeholder="Kata sandi (min. 8 karakter)"
                          value={regPassword}
                          disabled={isSigningIn}
                          tabIndex={isFormOpen ? 0 : -1}
                          onChange={(e) => {
                            setRegPassword(e.target.value)
                            if (localError) setLocalError(null)
                            if (invalidField === 'password') setInvalidField(null)
                            if (authError) clearAuthError()
                          }}
                        />
                        <button
                          type="button"
                          className="k4-pw-toggle"
                          aria-label={
                            showRegPassword ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'
                          }
                          tabIndex={isFormOpen ? 0 : -1}
                          onClick={() => setShowRegPassword((prev) => !prev)}
                        >
                          {showRegPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                        </button>
                      </div>
                    </div>

                    {displayError && (
                      <div className="error-box" role="alert">
                        {displayError}
                      </div>
                    )}

                    <button
                      type="submit"
                      className="k4-cta k4-cta-primary"
                      disabled={isSigningIn || !isOnline}
                      tabIndex={isFormOpen ? 0 : -1}
                    >
                      {isSigningIn ? 'Mendaftar...' : 'Daftar Akun Baru'}
                    </button>
                  </form>

                  <div className="k4-divider">Atau daftar dengan</div>

                  <button
                    type="button"
                    className="k4-google-btn"
                    disabled={isSigningIn || !isOnline}
                    tabIndex={isFormOpen ? 0 : -1}
                    onClick={handleGoogleSignIn}
                  >
                    <GoogleColorGlyph />
                    <span>Daftar dengan Google</span>
                  </button>

                  <div className="k4-bottom-switch">
                    Sudah punya akun?{' '}
                    <button
                      type="button"
                      className="k4-switch-link"
                      tabIndex={isFormOpen ? 0 : -1}
                      onClick={() => openMobileView('login')}
                    >
                      Masuk Sekarang
                    </button>
                  </div>
                </>
              )}
            </div>
          </section>
        </main>

        {googleSheetModal}
      </div>
    )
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

      {googleSheetModal}
    </div>
  )
}
