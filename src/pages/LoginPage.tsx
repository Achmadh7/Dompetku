import { ArrowRight, Moon, Sun, Wallet } from 'lucide-react'
import { useState } from 'react'
import { IosInstallBanner } from '../components/IosInstallBanner'
import { OfflineBanner } from '../components/StateViews'
import { useAuth } from '../hooks/useAuth'
import { useOnlineStatus } from '../hooks/useOnlineStatus'
import { useTheme } from '../hooks/useTheme'

interface OnboardingSlide {
  title: string
  shortTitle: string
  subtitle: string
  shortDesc: string
}

const SLIDES: readonly OnboardingSlide[] = [
  {
    title: 'Catat Arus Kas Lebih Cepat',
    shortTitle: 'Catat Arus Kas Lebih Cepat',
    subtitle: 'Semua dompet Tunai, Bank, dan e-Wallet dalam satu tampilan ringkas.',
    shortDesc: 'Tunai, bank, dan e-wallet terangkum rapi',
  },
  {
    title: 'Transfer Tanpa Salah Hitung',
    shortTitle: 'Transfer Tanpa Salah Hitung',
    subtitle: 'Pindah saldo antar dompet tercatat rapi tanpa menggelembungkan pengeluaran.',
    shortDesc: 'Mutasi antar dompet tidak dianggap pengeluaran',
  },
  {
    title: 'Pantau Tren & Kategori Jelas',
    shortTitle: 'Pantau Tren & Kategori Jelas',
    subtitle: 'Lihat ke mana uang keluar tiap bulan lewat grafik tren dan persentase kategori.',
    shortDesc: 'Grafik arus kas 6 bulan & rincian kategori',
  },
]

function SlidePreview({ step }: { step: number }) {
  if (step === 0) {
    return (
      <div
        style={{
          background: 'var(--stage-1)',
          borderRadius: 18,
          padding: '18px 14px 0',
          minHeight: 280,
          display: 'flex',
          alignItems: 'flex-end',
          justifyContent: 'center',
          overflow: 'hidden',
          border: '1px solid var(--inner-border)',
        }}
      >
        <div
          style={{
            width: 244,
            background: 'var(--inner-card)',
            borderRadius: '20px 20px 0 0',
            border: '1px solid var(--inner-border)',
            boxShadow: '0 16px 32px rgba(15, 23, 42, 0.16)',
            transform: 'rotate(-3deg) translateY(6px)',
            overflow: 'hidden',
          }}
        >
          <div
            style={{
              background: 'linear-gradient(140deg, #0F766E 0%, #115E59 100%)',
              color: '#FFFFFF',
              padding: '12px 14px',
            }}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                fontSize: 10,
                fontWeight: 600,
                opacity: 0.9,
                marginBottom: 10,
              }}
            >
              <span>Dompetku</span>
              <span>Des 2026</span>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              <div
                style={{
                  background: 'rgba(255,255,255,0.14)',
                  borderRadius: 10,
                  padding: '8px 9px',
                }}
              >
                <div style={{ fontSize: 9, opacity: 0.85 }}>Arus Kas Bersih</div>
                <div className="tabular" style={{ fontSize: 12.5, fontWeight: 700, marginTop: 2 }}>
                  Rp 2,65 jt
                </div>
              </div>
              <div
                style={{
                  background: 'rgba(255,255,255,0.14)',
                  borderRadius: 10,
                  padding: '8px 9px',
                }}
              >
                <div style={{ fontSize: 9, opacity: 0.85 }}>Dompet Aktif</div>
                <div className="tabular" style={{ fontSize: 12.5, fontWeight: 700, marginTop: 2 }}>
                  03
                </div>
              </div>
            </div>
          </div>
          <div style={{ padding: '12px 10px 20px', display: 'grid', gridTemplateColumns: '1.2fr 0.8fr', gap: 8 }}>
            <div
              style={{
                borderRadius: 12,
                padding: '11px 10px',
                color: '#FFFFFF',
                background: 'linear-gradient(135deg, #1E293B 0%, #0F172A 100%)',
              }}
            >
              <div style={{ fontSize: 8.5, opacity: 0.72 }}>BCA UTAMA</div>
              <div className="tabular" style={{ fontSize: 12, fontWeight: 700, marginTop: 4 }}>
                Rp 11,2 jt
              </div>
            </div>
            <div
              style={{
                borderRadius: 12,
                padding: '11px 10px',
                background: 'var(--stage-1)',
                border: '1px solid var(--inner-border)',
              }}
            >
              <div style={{ fontSize: 8.5, color: 'var(--text-muted)' }}>GOPAY</div>
              <div className="tabular" style={{ fontSize: 11.5, fontWeight: 700, marginTop: 4 }}>
                Rp 1,67 jt
              </div>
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
          background: 'var(--stage-2)',
          borderRadius: 18,
          padding: 20,
          minHeight: 280,
          display: 'grid',
          placeItems: 'center',
          border: '1px solid var(--inner-border)',
        }}
      >
        <div
          style={{
            width: 228,
            background: 'var(--inner-card)',
            borderRadius: 18,
            overflow: 'hidden',
            border: '1px solid var(--inner-border)',
            boxShadow: '0 16px 32px rgba(15, 23, 42, 0.14)',
            transform: 'rotate(-2.5deg)',
          }}
        >
          <div
            style={{
              background: 'linear-gradient(135deg, #10B981 0%, #0F766E 100%)',
              color: '#FFFFFF',
              textAlign: 'center',
              padding: '12px',
            }}
          >
            <div style={{ fontSize: 14, fontWeight: 700 }}>Transfer Dompet</div>
            <div style={{ fontSize: 10.5, opacity: 0.9 }}>BCA Utama ke GoPay</div>
          </div>
          <div style={{ padding: '10px 13px 12px', display: 'flex', flexDirection: 'column', gap: 7, fontSize: 11 }}>
            {[
              ['Jenis transaksi', 'Transfer internal'],
              ['Dari dompet', 'BCA Utama'],
              ['Ke dompet', 'GoPay'],
              ['Nominal', 'Rp 500.000'],
              ['Beban bulanan', 'Rp 0 (Netral)'],
            ].map(([k, v], idx) => (
              <div
                key={k}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  paddingBottom: idx < 4 ? 5 : 0,
                  borderBottom: idx < 4 ? '1px solid var(--row-divider)' : 'none',
                }}
              >
                <span style={{ color: 'var(--text-muted)' }}>{k}</span>
                <strong className="tabular" style={idx === 4 ? { color: 'var(--transfer)' } : undefined}>
                  {v}
                </strong>
              </div>
            ))}
          </div>
        </div>
      </div>
    )
  }

  return (
    <div
      style={{
        background: 'var(--stage-3)',
        borderRadius: 18,
        padding: 16,
        minHeight: 280,
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'center',
        gap: 10,
        border: '1px solid var(--inner-border)',
      }}
    >
      <div
        style={{
          background: 'var(--inner-card)',
          border: '1px solid var(--inner-border)',
          borderRadius: 14,
          padding: '12px 14px',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
        }}
      >
        <div>
          <div style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>Pengeluaran Bulan Ini</div>
          <div className="tabular" style={{ fontSize: 15.5, fontWeight: 700, marginTop: 2 }}>
            Rp 3.850.000
          </div>
          <div style={{ fontSize: 10.5, color: 'var(--income)', fontWeight: 600, marginTop: 2 }}>
            -8% vs bulan lalu
          </div>
        </div>
        <svg width="72" height="28" viewBox="0 0 72 28" fill="none" aria-hidden="true">
          <path
            d="M2 22 L15 16 L27 19 L40 10 L54 14 L70 5"
            stroke="#0F766E"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </div>

      <div
        style={{
          background: 'var(--inner-card)',
          border: '1px solid var(--inner-border)',
          borderRadius: 14,
          padding: '12px 14px',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
          <div>
            <div style={{ fontSize: 10, color: 'var(--text-muted)' }}>Jul–Des · 6 Bulan</div>
            <div className="tabular" style={{ fontSize: 14, fontWeight: 700, marginTop: 2 }}>
              Rp 21,4 jt
            </div>
          </div>
          <span style={{ fontSize: 10.5, fontWeight: 600, color: 'var(--transfer)' }}>Tren Stabil</span>
        </div>
        <div
          style={{
            display: 'flex',
            alignItems: 'flex-end',
            justifyContent: 'space-between',
            gap: 8,
            height: 68,
            marginTop: 10,
          }}
        >
          {[
            { label: 'Agu', h: 28, accent: false },
            { label: 'Sep', h: 22, accent: false },
            { label: 'Okt', h: 48, accent: true },
            { label: 'Nov', h: 32, accent: false },
            { label: 'Des', h: 40, accent: true },
          ].map((bar) => (
            <div
              key={bar.label}
              style={{
                flex: 1,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 4,
              }}
            >
              <div
                style={{
                  width: 12,
                  height: bar.h,
                  borderRadius: '5px 5px 2px 2px',
                  background: bar.accent ? 'var(--bar-accent)' : 'var(--bar-fill)',
                }}
              />
              <span style={{ fontSize: 9.5, color: 'var(--text-muted)' }}>{bar.label}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

function GoogleGlyph() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27 3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10 5.35 0 9.25-3.67 9.25-9.09 0-1.15-.15-1.81-.15-1.81Z" />
    </svg>
  )
}

export function LoginPage() {
  const { signIn, isSigningIn, authError } = useAuth()
  const { resolvedTheme, setPreference } = useTheme()
  const isOnline = useOnlineStatus()
  const [step, setStep] = useState(0)

  const handleGoogleSignIn = () => {
    if (!isOnline || isSigningIn) return
    void signIn()
  }

  return (
    <div
      style={{
        minHeight: '100dvh',
        background: 'var(--stage-canvas)',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '20px 16px',
        gap: 14,
      }}
    >
      <div style={{ width: '100%', maxWidth: 960, display: 'flex', flexDirection: 'column', gap: 12 }}>
        {!isOnline && <OfflineBanner />}
        <IosInstallBanner />
      </div>

      {/* Desktop Adaptive Split Card & Mobile Interactive Onboarding */}
      <div
        style={{
          width: '100%',
          maxWidth: 960,
          background: 'var(--phone-bg)',
          borderRadius: 28,
          border: '1px solid var(--phone-border)',
          boxShadow: 'var(--phone-shadow)',
          overflow: 'hidden',
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(310px, 1fr))',
        }}
      >
        {/* Left: Interactive Visual Preview */}
        <div
          style={{
            padding: '26px 24px',
            borderRight: '1px solid var(--inner-border)',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            gap: 18,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <div className="brand-mark">
                <Wallet size={19} aria-hidden="true" />
              </div>
              <strong style={{ fontSize: 18, letterSpacing: '-0.02em' }}>Dompetku</strong>
            </div>

            <button
              type="button"
              className="icon-btn"
              title="Ubah tema"
              aria-label="Ubah tema"
              onClick={() => setPreference(resolvedTheme === 'dark' ? 'light' : 'dark')}
            >
              {resolvedTheme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
            </button>
          </div>

          <SlidePreview step={step} />

          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
            <div style={{ display: 'flex', gap: 6 }}>
              {SLIDES.map((s, idx) => (
                <button
                  key={s.title}
                  type="button"
                  aria-label={`Lihat langkah ${idx + 1}`}
                  onClick={() => setStep(idx)}
                  style={{
                    border: 0,
                    padding: 0,
                    height: 5,
                    width: step === idx ? 26 : 14,
                    borderRadius: 999,
                    background: step === idx ? 'var(--brand)' : 'var(--pill-inactive)',
                    transition: 'width 180ms var(--ease-out), background 180ms var(--ease-out)',
                  }}
                />
              ))}
            </div>
            <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              Akun baru otomatis mendapat dompet Tunai
            </span>
          </div>
        </div>

        {/* Right: Feature Steps & Sign-In CTA */}
        <div
          style={{
            padding: '30px 28px',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'center',
            gap: 18,
          }}
        >
          <div>
            <h1
              className="display-font"
              style={{ margin: '0 0 8px', fontSize: 25, fontWeight: 700, letterSpacing: '-0.03em' }}
            >
              Selamat Datang di Dompetku
            </h1>
            <p style={{ margin: 0, fontSize: 14, lineHeight: 1.55, color: 'var(--text-muted)' }}>
              Kelola pemasukan, pengeluaran, dan transfer antar dompet secara online dengan
              ringkasan arus kas yang selalu jelas.
            </p>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {SLIDES.map((slide, idx) => {
              const active = step === idx
              return (
                <button
                  key={slide.title}
                  type="button"
                  onClick={() => setStep(idx)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 12,
                    padding: '11px 13px',
                    borderRadius: 14,
                    border: `1px solid ${active ? 'var(--brand)' : 'var(--inner-border)'}`,
                    background: 'var(--inner-card)',
                    textAlign: 'left',
                    boxShadow: active ? '0 8px 18px rgba(15, 118, 110, 0.12)' : 'none',
                    transition: 'border-color 150ms var(--ease-out)',
                  }}
                >
                  <span
                    style={{
                      width: 28,
                      height: 28,
                      borderRadius: 9,
                      background: active ? 'var(--brand)' : 'var(--brand-soft)',
                      color: active ? '#FFFFFF' : 'var(--transfer)',
                      display: 'grid',
                      placeItems: 'center',
                      fontWeight: 700,
                      fontSize: 12,
                      flexShrink: 0,
                    }}
                  >
                    {idx + 1}
                  </span>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 13.5, fontWeight: 600 }}>{slide.shortTitle}</div>
                    <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{slide.shortDesc}</div>
                  </div>
                </button>
              )
            })}
          </div>

          {authError && (
            <div className="error-box" role="alert">
              {authError}
            </div>
          )}

          <div style={{ display: 'flex', gap: 10 }}>
            {step < SLIDES.length - 1 && (
              <button
                type="button"
                className="btn"
                onClick={() => setStep((s) => Math.min(s + 1, SLIDES.length - 1))}
              >
                Lanjut
                <ArrowRight size={15} aria-hidden="true" />
              </button>
            )}
            <button
              type="button"
              className="cta-btn"
              style={{ flex: 1, minHeight: 48 }}
              disabled={isSigningIn || !isOnline}
              onClick={handleGoogleSignIn}
            >
              <GoogleGlyph />
              <span>{isSigningIn ? 'Menghubungkan...' : 'Masuk dengan Google'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
