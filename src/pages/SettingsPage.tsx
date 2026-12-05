import {
  ChevronRight,
  LogOut,
  Smartphone,
  Tag,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { IosInstallGuideModal } from '../components/IosInstallBanner'
import { useAuth } from '../hooks/useAuth'

export function SettingsPage() {
  const { user, signOut } = useAuth()

  const [guideOpen, setGuideOpen] = useState(false)
  const [confirmSignOut, setConfirmSignOut] = useState(false)
  const [signingOut, setSigningOut] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!confirmSignOut) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !signingOut) {
        setConfirmSignOut(false)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [confirmSignOut, signingOut])

  const displayName = user?.displayName ?? 'Pengguna Dompetku'
  const initials = displayName.slice(0, 1).toUpperCase()

  const handleSignOut = async () => {
    setSigningOut(true)
    setError(null)
    try {
      await signOut()
      setConfirmSignOut(false)
    } catch {
      setError('Gagal keluar dari akun. Silakan coba lagi.')
    } finally {
      setSigningOut(false)
    }
  }

  return (
    <div className="content-container narrow">
      {/* Profile Card */}
      <section className="glass-card card-pad" style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
        <div className="avatar-dot" style={{ width: 52, height: 52, fontSize: 18 }}>
          {user?.avatarUrl ? (
            <img src={user.avatarUrl} alt={displayName} referrerPolicy="no-referrer" />
          ) : (
            initials
          )}
        </div>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: 16.5, fontWeight: 700 }}>{displayName}</div>
          {user?.email && (
            <div style={{ fontSize: 13.5, color: 'var(--text-muted)', marginTop: 2 }}>
              {user.email}
            </div>
          )}
        </div>
      </section>

      {/* Links */}
      <section className="glass-card" style={{ overflow: 'hidden' }}>
        <Link
          to="/pengaturan/kategori"
          className="tx-row"
          style={{ textDecoration: 'none', color: 'inherit' }}
        >
          <div className="tx-icon" style={{ background: 'var(--transfer-bg)', color: 'var(--transfer)' }}>
            <Tag size={17} aria-hidden="true" />
          </div>
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: 14, fontWeight: 600 }}>Kelola kategori</div>
            <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
              Tambah, ubah, atau arsipkan kategori pemasukan dan pengeluaran
            </div>
          </div>
          <ChevronRight size={18} style={{ color: 'var(--text-muted)' }} aria-hidden="true" />
        </Link>

        <button type="button" className="tx-row" onClick={() => setGuideOpen(true)}>
          <div className="tx-icon" style={{ background: 'var(--transfer-bg)', color: 'var(--transfer)' }}>
            <Smartphone size={17} aria-hidden="true" />
          </div>
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: 14, fontWeight: 600 }}>Cara pasang di Layar Utama iPhone</div>
            <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
              Panduan menggunakan Dompetku sebagai PWA di Safari iOS
            </div>
          </div>
          <ChevronRight size={18} style={{ color: 'var(--text-muted)' }} aria-hidden="true" />
        </button>
      </section>

      {error && (
        <div className="error-box" role="alert">
          {error}
        </div>
      )}

      <button
        type="button"
        className="btn btn-danger"
        style={{ width: '100%' }}
        onClick={() => setConfirmSignOut(true)}
      >
        <LogOut size={16} aria-hidden="true" />
        Keluar dari Akun
      </button>

      <IosInstallGuideModal open={guideOpen} onClose={() => setGuideOpen(false)} />

      {confirmSignOut && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="signout-title"
          onClick={() => !signingOut && setConfirmSignOut(false)}
        >
          <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
            <h3 id="signout-title" className="modal-title">
              Keluar dari Dompetku?
            </h3>
            <p style={{ margin: 0, fontSize: 14, color: 'var(--text-muted)', lineHeight: 1.5 }}>
              Anda perlu masuk kembali dengan Google untuk mengakses catatan keuangan Anda.
            </p>
            {error && (
              <div className="error-box" role="alert">
                {error}
              </div>
            )}
            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
              <button
                type="button"
                className="btn"
                disabled={signingOut}
                onClick={() => setConfirmSignOut(false)}
              >
                Batal
              </button>
              <button
                type="button"
                className="btn btn-danger"
                disabled={signingOut}
                onClick={handleSignOut}
              >
                {signingOut ? 'Keluar...' : 'Keluar'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
