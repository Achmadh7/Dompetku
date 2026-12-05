import { ArrowLeftRight, BarChart3, Wallet } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { IosInstallBanner } from '../components/IosInstallBanner'
import { OfflineBanner } from '../components/StateViews'
import { useAuth } from '../hooks/useAuth'
import { useOnlineStatus } from '../hooks/useOnlineStatus'

interface OnboardingRow {
  title: string
  desc: string
  badge: string
  value: string
}

interface OnboardingState {
  label: string
  line1: string
  line2: string
  rows: readonly OnboardingRow[]
}

const STATES: readonly OnboardingState[] = [
  {
    label: 'Dompet',
    line1: 'Semua',
    line2: 'Dompet',
    rows: [
      { title: 'Dompet Tunai', desc: 'Bawaan akun baru', badge: 'TUNAI', value: 'Rp 1,45 jt' },
      { title: 'Rekening Bank', desc: 'BCA & tabungan utama', badge: 'BANK', value: 'Rp 11,2 jt' },
      { title: 'Dompet Digital', desc: 'GoPay & transaksi harian', badge: 'QRIS', value: 'Rp 1,67 jt' },
    ],
  },
  {
    label: 'Transfer',
    line1: 'Transfer',
    line2: 'Netral',
    rows: [
      { title: 'Dari Bank Utama', desc: 'Saldo berkurang otomatis', badge: 'KELUAR', value: 'Rp 500 rb' },
      { title: 'Masuk ke GoPay', desc: 'Saldo bertambah seketika', badge: 'MASUK', value: 'Rp 500 rb' },
      { title: 'Laporan Bulanan', desc: 'Tidak dihitung pengeluaran', badge: 'NETRAL', value: 'Beban Rp 0' },
    ],
  },
  {
    label: 'Analitik',
    line1: 'Analitik',
    line2: 'Cerdas',
    rows: [
      { title: 'Grafik Arus Kas', desc: 'Pantau 6 bulan terakhir', badge: 'TREN', value: 'Rp 3,85 jt' },
      { title: '13 Kategori Awal', desc: 'Makan, transport & gaji', badge: 'SIAP', value: 'Otomatis' },
      { title: 'Lintas Perangkat', desc: 'Web, PWA & Android', badge: 'SYNC', value: 'Aktif' },
    ],
  },
]

const TREND_BARS = [
  { h: '45%', accent: false },
  { h: '62%', accent: false },
  { h: '85%', accent: true },
  { h: '55%', accent: false },
  { h: '70%', accent: true },
] as const

function HeroProp({ step }: { step: number }) {
  if (step === 0) {
    return (
      <div style={{ position: 'relative', width: 224, height: 140 }}>
        <div
          style={{
            position: 'absolute',
            inset: '0 12px 18px 0',
            borderRadius: 18,
            background: '#1B1D21',
            transform: 'rotate(-7deg) translateY(6px)',
            padding: 14,
            color: '#FFFFFF',
            border: '1px solid rgba(255, 255, 255, 0.18)',
          }}
        >
          <div style={{ fontSize: 10, opacity: 0.72 }}>TUNAI + DIGITAL</div>
          <div className="mono" style={{ fontSize: 13, fontWeight: 600, marginTop: 4 }}>
            Rp 3.120.000
          </div>
        </div>
        <div
          style={{
            position: 'absolute',
            inset: '22px 0 0 18px',
            borderRadius: 18,
            background: '#FFFFFF',
            color: '#1B1D21',
            padding: 16,
            boxShadow: '0 18px 34px rgba(0, 0, 0, 0.22)',
            transform: 'rotate(3deg)',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
          }}
        >
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              fontSize: 10,
              color: '#6B7280',
              fontWeight: 600,
            }}
          >
            <span>[Contoh Data]</span>
            <span>3 AKTIF</span>
          </div>
          <div>
            <div style={{ fontSize: 11, color: '#4B5563' }}>Total Saldo Bersih</div>
            <div className="mono" style={{ fontSize: 20, fontWeight: 700, marginTop: 2 }}>
              Rp 14.320.000
            </div>
          </div>
        </div>
      </div>
    )
  }

  if (step === 1) {
    return (
      <div
        style={{
          width: 236,
          background: '#FFFFFF',
          color: '#1B1D21',
          borderRadius: 20,
          padding: 18,
          boxShadow: '0 20px 36px rgba(0, 0, 0, 0.18)',
          transform: 'rotate(-2deg)',
          display: 'flex',
          flexDirection: 'column',
          gap: 12,
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span style={{ fontSize: 11, fontWeight: 700, color: '#D97706' }}>MUTASI ATOMIK</span>
          <span style={{ fontSize: 10, color: '#6B7280' }}>[Contoh Data]</span>
        </div>
        <div className="mono" style={{ fontSize: 16, fontWeight: 700 }}>
          BCA Utama → GoPay
        </div>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            paddingTop: 8,
            borderTop: '1px solid #E5E7EB',
            fontSize: 12,
          }}
        >
          <span style={{ color: '#4B5563' }}>Beban Bulanan</span>
          <strong className="mono" style={{ color: '#0F766E' }}>
            Rp 0 (Netral)
          </strong>
        </div>
      </div>
    )
  }

  return (
    <div
      style={{
        width: 228,
        background: '#1B1D21',
        color: '#FFFFFF',
        borderRadius: 20,
        padding: 18,
        boxShadow: '0 20px 36px rgba(0, 0, 0, 0.22)',
        transform: 'rotate(2deg)',
        display: 'flex',
        flexDirection: 'column',
        gap: 12,
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10, color: '#9CA3AF' }}>
        <span>TREN 6 BULAN</span>
        <span>[Contoh Data]</span>
      </div>
      <div className="mono" style={{ fontSize: 17, fontWeight: 700, color: '#5EEAD4' }}>
        Turun 8% dari bln lalu
      </div>
      <div style={{ display: 'flex', alignItems: 'flex-end', gap: 8, height: 44 }}>
        {TREND_BARS.map((bar, idx) => (
          <div
            key={idx}
            style={{
              flex: 1,
              height: bar.h,
              background: bar.accent ? '#2DD4BF' : '#374151',
              borderRadius: 4,
            }}
          />
        ))}
      </div>
    </div>
  )
}

function GoogleGlyph() {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27 3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10 5.35 0 9.25-3.67 9.25-9.09 0-1.15-.15-1.81-.15-1.81Z" />
    </svg>
  )
}

const STEP_ICONS = [Wallet, ArrowLeftRight, BarChart3] as const

export function LoginPage() {
  const { signIn, isSigningIn, authError } = useAuth()
  const isOnline = useOnlineStatus()
  const [step, setStep] = useState(0)
  const [exiting, setExiting] = useState(false)
  const [autoCycle, setAutoCycle] = useState(true)
  const swapTimerRef = useRef<number | null>(null)

  const transitionTo = (nextStep: number) => {
    if (nextStep === step) return
    if (swapTimerRef.current) window.clearTimeout(swapTimerRef.current)

    const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    if (reducedMotion) {
      setStep(nextStep)
      return
    }

    setExiting(true)
    swapTimerRef.current = window.setTimeout(() => {
      setStep(nextStep)
      setExiting(false)
    }, 180)
  }

  useEffect(() => {
    if (!autoCycle) return
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return

    const id = window.setInterval(() => {
      transitionTo((step + 1) % STATES.length)
    }, 4200)

    return () => window.clearInterval(id)
  }, [autoCycle, step])

  useEffect(() => {
    return () => {
      if (swapTimerRef.current) window.clearTimeout(swapTimerRef.current)
    }
  }, [])

  const handleSelectStep = (idx: number) => {
    setAutoCycle(false)
    transitionTo(idx)
  }

  const handleGoogleSignIn = () => {
    if (!isOnline || isSigningIn) return
    void signIn()
  }

  const active = STATES[step]

  return (
    <div className="onboarding-page">
      <div className="onboarding-banners">
        {!isOnline && <OfflineBanner />}
        <IosInstallBanner />
      </div>

      <section
        className={`onboarding-window auth-login-enter${isSigningIn ? ' signing-in' : ''}`}
        aria-label="Selamat datang di Dompetku"
      >
        <div className="onboarding-grid">
          <div className="onboarding-blob" data-step={step}>
            <div className="onboarding-blob-shape" aria-hidden="true" />
            <div className="onboarding-orb-a" aria-hidden="true" />
            <div className="onboarding-orb-b" aria-hidden="true" />

            <div>
              <div
                style={{
                  position: 'relative',
                  zIndex: 2,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 8,
                  fontSize: 14,
                  fontWeight: 600,
                }}
              >
                <span
                  style={{
                    width: 24,
                    height: 24,
                    borderRadius: 7,
                    background: 'rgba(255, 255, 255, 0.22)',
                    display: 'grid',
                    placeItems: 'center',
                  }}
                  aria-hidden="true"
                >
                  <Wallet size={14} />
                </span>
                <span>Dompetku</span>
              </div>

              <div className="onboarding-title-mask">
                <h1 className={`onboarding-hero-title display-font${exiting ? ' exiting' : ''}`}>
                  {active.line1}
                  <br />
                  {active.line2}
                </h1>
              </div>
            </div>

            <div className={`onboarding-prop-stage${exiting ? ' exiting' : ''}`}>
              <HeroProp step={step} />
            </div>
          </div>

          <div className="onboarding-right">
            <div>
              <h2
                className="display-font"
                style={{
                  margin: 0,
                  fontSize: 30,
                  lineHeight: '34px',
                  letterSpacing: '-0.025em',
                  fontWeight: 600,
                }}
              >
                Ringkasan
                <br />
                Dompetku
              </h2>

              <div style={{ marginTop: 20 }}>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    padding: '0 4px 8px',
                    fontSize: 11,
                    fontWeight: 600,
                    letterSpacing: '0.06em',
                    color: 'var(--text-muted)',
                    borderBottom: '1px solid var(--row-divider)',
                  }}
                >
                  <span>FITUR UTAMA</span>
                  <span>CONTOH DATA</span>
                </div>

                <div className={`onboarding-rows${exiting ? ' exiting' : ''}`}>
                  {active.rows.map((row) => (
                    <div key={row.title} className="onboarding-row">
                      <div>
                        <div style={{ fontSize: 15, fontWeight: 600 }}>{row.title}</div>
                        <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>{row.desc}</div>
                      </div>
                      <div className="onboarding-row-badge mono">{row.badge}</div>
                      <div className="mono" style={{ fontSize: 12.5, fontWeight: 600, textAlign: 'right', minWidth: 74 }}>
                        {row.value}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {authError && (
                <div className="error-box" role="alert">
                  {authError}
                </div>
              )}
              <div style={{ fontSize: 12, lineHeight: '18px', color: 'var(--text-muted)' }}>
                Gratis dipakai. Akun baru otomatis mendapat dompet Tunai dan 13 kategori awal, sinkron di Web,
                PWA iPhone, dan Android.
              </div>
            </div>
          </div>
        </div>

        <div className="onboarding-footer">
          <div className="onboarding-stepper" role="tablist" aria-label="Tahap onboarding">
            <div className="onboarding-stepper-line" aria-hidden="true" />
            {STATES.map((s, idx) => {
              const Icon = STEP_ICONS[idx]
              return (
                <button
                  key={s.label}
                  type="button"
                  role="tab"
                  aria-selected={step === idx}
                  aria-label={`Lihat langkah ${idx + 1}: ${s.label}`}
                  className={`onboarding-step-btn${step === idx ? ' active' : ''}`}
                  onClick={() => handleSelectStep(idx)}
                >
                  <Icon size={14} aria-hidden="true" />
                </button>
              )
            })}
          </div>

          <button
            type="button"
            className="onboarding-cta"
            disabled={isSigningIn || !isOnline}
            onClick={handleGoogleSignIn}
          >
            <GoogleGlyph />
            <span>{isSigningIn ? 'Menghubungkan...' : 'Masuk dengan Google'}</span>
            {!isSigningIn && <span aria-hidden="true">→</span>}
          </button>
        </div>
      </section>
    </div>
  )
}
