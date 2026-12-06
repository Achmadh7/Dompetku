import {
  ChevronRight,
  LogOut,
  Smartphone,
  Tag,
  Trash2,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { IosInstallGuideModal } from '../components/IosInstallBanner'
import { useAuth } from '../hooks/useAuth'
import { useDompetku } from '../hooks/useDompetkuData'
import { resetAllUserData } from '../services/seeder'
import { DompetkuError } from '../types/dompetku'

export function SettingsPage() {
  const { user, signOut } = useAuth()
  const { triggerRefresh } = useDompetku()

  const [guideOpen, setGuideOpen] = useState(false)
  const [confirmSignOut, setConfirmSignOut] = useState(false)
  const [signingOut, setSigningOut] = useState(false)
  const [confirmReset, setConfirmReset] = useState(false)
  const [resetting, setResetting] = useState(false)
  const [resetDoneMessage, setResetDoneMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!confirmSignOut && !confirmReset) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      if (confirmSignOut && !signingOut) setConfirmSignOut(false)
      if (confirmReset && !resetting) setConfirmReset(false)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [confirmSignOut, signingOut, confirmReset, resetting])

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

  const handleResetAllData = async () => {
    setResetting(true)
    setError(null)
    setResetDoneMessage(null)
    try {
      await resetAllUserData()
      triggerRefresh()
      setConfirmReset(false)
      setResetDoneMessage('Seluruh data transaksi, dompet, dan kategori khusus telah dihapus.')
    } catch (err) {
      setError(
        err instanceof DompetkuError
          ? err.message
          : 'Gagal menghapus data. Silakan coba lagi.',
      )
    } finally {
      setResetting(false)
    }
  }

  return (
    <div className="stack-col">
      {/* Account Summary Strip */}
      <section className="glass-card card-pad strip-bar auth-stagger-1" aria-label="Profil akun">
        <div style={{ display: 'flex', alignItems: 'center', gap: 14, minWidth: 0 }}>
          <div className="avatar-dot" style={{ width: 48, height: 48, fontSize: 17 }}>
            {user?.avatarUrl ? (
              <img src={user.avatarUrl} alt={displayName} referrerPolicy="no-referrer" />
            ) : (
              initials
            )}
          </div>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 16, fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {displayName}
            </div>
            {user?.email && (
              <div style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 2, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {user.email}
              </div>
            )}
          </div>
        </div>

        <button
          type="button"
          className="btn btn-danger settings-signout-btn"
          onClick={() => setConfirmSignOut(true)}
        >
          <LogOut size={16} aria-hidden="true" />
          Keluar dari Akun
        </button>
      </section>

      {error && (
        <div className="error-box" role="alert">
          {error}
        </div>
      )}

      {resetDoneMessage && (
        <div
          className="glass-card card-pad"
          role="status"
          style={{
            borderColor: 'var(--border-brand)',
            background: 'var(--transfer-bg)',
            color: 'var(--transfer)',
            fontSize: 13.5,
            fontWeight: 600,
          }}
        >
          {resetDoneMessage}
        </div>
      )}

      {/* 2-Column Preference Cards */}
      <div className="settings-grid cascade-list">
        <Link
          to="/pengaturan/kategori"
          className="glass-card settings-card-link"
        >
          <div className="tx-icon" style={{ background: 'var(--transfer-bg)', color: 'var(--transfer)' }}>
            <Tag size={17} aria-hidden="true" />
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 14.5, fontWeight: 600 }}>Kelola kategori</div>
            <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 2 }}>
              Tambah, ubah, atau arsipkan kategori pemasukan dan pengeluaran
            </div>
          </div>
          <ChevronRight size={18} style={{ color: 'var(--text-muted)', flexShrink: 0 }} aria-hidden="true" />
        </Link>

        <button type="button" className="glass-card settings-card-link" onClick={() => setGuideOpen(true)}>
          <div className="tx-icon" style={{ background: 'var(--transfer-bg)', color: 'var(--transfer)' }}>
            <Smartphone size={17} aria-hidden="true" />
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 14.5, fontWeight: 600 }}>Cara pasang di Layar Utama iPhone</div>
            <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 2 }}>
              Panduan menggunakan Dompetku sebagai PWA di Safari iOS
            </div>
          </div>
          <ChevronRight size={18} style={{ color: 'var(--text-muted)', flexShrink: 0 }} aria-hidden="true" />
        </button>

        <button
          type="button"
          className="glass-card settings-card-link settings-card-danger"
          onClick={() => {
            setError(null)
            setConfirmReset(true)
          }}
        >
          <div className="tx-icon" style={{ background: 'var(--expense-bg)', color: 'var(--expense)' }}>
            <Trash2 size={17} aria-hidden="true" />
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 14.5, fontWeight: 600, color: 'var(--expense)' }}>
              Hapus semua data
            </div>
            <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 2 }}>
              Bersihkan semua transaksi, dompet, dan kategori khusus untuk memulai ulang
            </div>
          </div>
          <ChevronRight size={18} style={{ color: 'var(--text-muted)', flexShrink: 0 }} aria-hidden="true" />
        </button>
      </div>

      <IosInstallGuideModal open={guideOpen} onClose={() => setGuideOpen(false)} />

      {confirmReset && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="reset-data-title"
          onClick={() => !resetting && setConfirmReset(false)}
        >
          <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
            <h3 id="reset-data-title" className="modal-title">
              Hapus Semua Data?
            </h3>
            <p style={{ margin: 0, fontSize: 14, color: 'var(--text-muted)', lineHeight: 1.5 }}>
              Semua catatan transaksi, dompet tambahan, dan kategori khusus akan dihapus permanen
              dari akun ini, lalu akun dikembalikan ke setelan awal (dompet Tunai Rp 0).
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
                disabled={resetting}
                onClick={() => setConfirmReset(false)}
              >
                Batal
              </button>
              <button
                type="button"
                className="btn btn-danger"
                disabled={resetting}
                onClick={handleResetAllData}
              >
                {resetting ? 'Menghapus...' : 'Hapus Semua Data'}
              </button>
            </div>
          </div>
        </div>
      )}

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
