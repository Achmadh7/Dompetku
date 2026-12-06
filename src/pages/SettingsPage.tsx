import {
  ChevronRight,
  Download,
  Lock,
  LogOut,
  ShieldAlert,
  Smartphone,
  Sparkles,
  Tag,
  Trash2,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { IosInstallGuideModal } from '../components/IosInstallBanner'
import { useAuth } from '../hooks/useAuth'
import { useDompetku } from '../hooks/useDompetkuData'
import { parseBankNotificationText } from '../lib/mutationParser'
import {
  disableAppPinLock,
  enableAppPinLock,
  isAppLockEnabled,
} from '../services/appSecurityService'
import { getCurrentUserAuthProviders } from '../services/authService'
import { fetchCategories } from '../services/categoryService'
import {
  exportFullBackupJson,
  exportTransactionsCsvRange,
  importCsvTransactions,
  triggerBrowserDownload,
} from '../services/exportImportService'
import { reconcileWalletBalances } from '../services/reconciliationService'
import { resetAllUserData } from '../services/seeder'
import { fetchWallets } from '../services/walletService'
import { DompetkuError } from '../types/dompetku'

export function SettingsPage() {
  const { user, signOut, deleteAccount } = useAuth()
  const { triggerRefresh, openCreateTransaction } = useDompetku()

  const [guideOpen, setGuideOpen] = useState(false)
  const [confirmSignOut, setConfirmSignOut] = useState(false)
  const [signingOut, setSigningOut] = useState(false)
  const [confirmReset, setConfirmReset] = useState(false)
  const [resetPassword, setResetPassword] = useState('')
  const [resetting, setResetting] = useState(false)
  const [resetDoneMessage, setResetDoneMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  // Data Export / Import / Reconciliation modal
  const [dataModalOpen, setDataModalOpen] = useState(false)
  const [dataBusy, setDataBusy] = useState(false)
  const [dataStatus, setDataStatus] = useState<string | null>(null)
  const [exportStart, setExportStart] = useState(() => {
    const d = new Date()
    d.setDate(1)
    return d.toISOString().slice(0, 10)
  })
  const [exportEnd, setExportEnd] = useState(() => new Date().toISOString().slice(0, 10))

  // Security (PIN Lock + Delete Account) modal
  const [securityModalOpen, setSecurityModalOpen] = useState(false)
  const [pinEnabled, setPinEnabled] = useState(() => isAppLockEnabled())
  const [pinInput, setPinInput] = useState('')
  const [deletePassword, setDeletePassword] = useState('')
  const [confirmDeleteAccount, setConfirmDeleteAccount] = useState(false)
  const [securityBusy, setSecurityBusy] = useState(false)
  const [securityMsg, setSecurityMsg] = useState<string | null>(null)

  // Quick-Capture Local Offline Mutation Parser modal
  const [parserModalOpen, setParserModalOpen] = useState(false)
  const [rawMutationText, setRawMutationText] = useState('')
  const [parserError, setParserError] = useState<string | null>(null)

  useEffect(() => {
    if (
      !confirmSignOut &&
      !confirmReset &&
      !dataModalOpen &&
      !securityModalOpen &&
      !parserModalOpen
    ) {
      return
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      if (confirmSignOut && !signingOut) setConfirmSignOut(false)
      if (confirmReset && !resetting) setConfirmReset(false)
      if (dataModalOpen && !dataBusy) setDataModalOpen(false)
      if (securityModalOpen && !securityBusy) setSecurityModalOpen(false)
      if (parserModalOpen) setParserModalOpen(false)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [
    confirmSignOut,
    signingOut,
    confirmReset,
    resetting,
    dataModalOpen,
    dataBusy,
    securityModalOpen,
    securityBusy,
    parserModalOpen,
  ])

  const displayName = user?.displayName ?? 'Pengguna Dompetku'
  const initials = displayName.slice(0, 1).toUpperCase()
  const isPasswordAccount = getCurrentUserAuthProviders().includes('password')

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
      await resetAllUserData(isPasswordAccount ? resetPassword : undefined)
      triggerRefresh()
      setConfirmReset(false)
      setResetPassword('')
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

  const handleExportCsv = async () => {
    setDataBusy(true)
    setDataStatus(null)
    try {
      const startDate = new Date(`${exportStart}T00:00:00`)
      const endDate = new Date(`${exportEnd}T23:59:59`)
      const { csv, count } = await exportTransactionsCsvRange({ startDate, endDate })
      triggerBrowserDownload(`dompetku-${exportStart}_sd_${exportEnd}.csv`, csv, 'text/csv;charset=utf-8')
      setDataStatus(`Berhasil mengekspor ${count} transaksi ke CSV aman.`)
    } catch (err) {
      setDataStatus(err instanceof Error ? err.message : 'Gagal mengekspor CSV.')
    } finally {
      setDataBusy(false)
    }
  }

  const handleExportJson = async () => {
    setDataBusy(true)
    setDataStatus(null)
    try {
      const json = await exportFullBackupJson()
      triggerBrowserDownload(
        `dompetku-backup-${new Date().toISOString().slice(0, 10)}.json`,
        json,
        'application/json',
      )
      setDataStatus('Backup lengkap JSON berhasil diunduh.')
    } catch (err) {
      setDataStatus(err instanceof Error ? err.message : 'Gagal membuat backup JSON.')
    } finally {
      setDataBusy(false)
    }
  }

  const handleImportCsvFile = async (file: File | null) => {
    if (!file) return
    setDataBusy(true)
    setDataStatus(null)
    try {
      const csvText = await file.text()
      const [wallets, categories] = await Promise.all([fetchWallets(false), fetchCategories(false)])
      const defaultWallet = wallets[0]
      const defaultExp = categories.find((c) => c.type === 'expense')
      const defaultInc = categories.find((c) => c.type === 'income')
      if (!defaultWallet || !defaultExp || !defaultInc) {
        throw new DompetkuError('Pastikan minimal 1 dompet dan kategori aktif tersedia.')
      }
      const res = await importCsvTransactions({
        csvText,
        walletId: defaultWallet.id,
        defaultExpenseCategoryId: defaultExp.id,
        defaultIncomeCategoryId: defaultInc.id,
      })
      triggerRefresh()
      setDataStatus(
        `Impor selesai: ${res.imported} transaksi ditambahkan, ${res.skippedDuplicates} duplikat dilewati.`,
      )
    } catch (err) {
      setDataStatus(err instanceof Error ? err.message : 'Gagal mengimpor file CSV.')
    } finally {
      setDataBusy(false)
    }
  }

  const handleReconcileBalances = async () => {
    setDataBusy(true)
    setDataStatus(null)
    try {
      const report = await reconcileWalletBalances({ applyRepair: true, rebuildAggregates: true })
      const fixedCount = report.filter((r) => Math.abs(r.discrepancy) >= 0.01).length
      triggerRefresh()
      setDataStatus(
        fixedCount > 0
          ? `Rekonsiliasi selesai: ${fixedCount} dompet disinkronkan ulang dan ringkasan bulanan diperbarui.`
          : 'Semua saldo dompet sudah sesuai dengan histori transaksi.',
      )
    } catch (err) {
      setDataStatus(err instanceof Error ? err.message : 'Gagal melakukan rekonsiliasi saldo.')
    } finally {
      setDataBusy(false)
    }
  }

  const handleSavePin = async () => {
    setSecurityBusy(true)
    setSecurityMsg(null)
    try {
      await enableAppPinLock(pinInput, 30)
      setPinEnabled(true)
      setPinInput('')
      setSecurityMsg('Kunci PIN lokal berhasil diaktifkan.')
    } catch (err) {
      setSecurityMsg(err instanceof Error ? err.message : 'Gagal mengaktifkan PIN.')
    } finally {
      setSecurityBusy(false)
    }
  }

  const handleDisablePin = () => {
    disableAppPinLock()
    setPinEnabled(false)
    setSecurityMsg('Kunci PIN lokal dinonaktifkan.')
  }

  const handleDeleteAccount = async () => {
    if (!deleteAccount) return
    setSecurityBusy(true)
    setSecurityMsg(null)
    try {
      await deleteAccount(isPasswordAccount ? deletePassword : undefined)
      setSecurityModalOpen(false)
    } catch (err) {
      setSecurityMsg(
        err instanceof DompetkuError
          ? err.message
          : 'Gagal menghapus akun. Pastikan verifikasi ulang berhasil.',
      )
    } finally {
      setSecurityBusy(false)
    }
  }

  const handleParseMutation = () => {
    setParserError(null)
    const parsed = parseBankNotificationText(rawMutationText)
    if (!parsed) {
      setParserError('Teks tidak dikenali sebagai notifikasi nominal transaksi.')
      return
    }
    setParserModalOpen(false)
    setRawMutationText('')
    openCreateTransaction(parsed.draft.type, parsed.draft)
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

        <button
          type="button"
          className="glass-card settings-card-link"
          onClick={() => {
            setDataStatus(null)
            setDataModalOpen(true)
          }}
        >
          <div className="tx-icon" style={{ background: 'var(--transfer-bg)', color: 'var(--transfer)' }}>
            <Download size={17} aria-hidden="true" />
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 14.5, fontWeight: 600 }}>Ekspor, Impor &amp; Rekonsiliasi</div>
            <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 2 }}>
              Ekspor CSV/JSON aman, impor mutasi anti-duplikat, dan hitung ulang saldo
            </div>
          </div>
          <ChevronRight size={18} style={{ color: 'var(--text-muted)', flexShrink: 0 }} aria-hidden="true" />
        </button>

        <button
          type="button"
          className="glass-card settings-card-link"
          onClick={() => {
            setParserError(null)
            setParserModalOpen(true)
          }}
        >
          <div className="tx-icon" style={{ background: 'var(--transfer-bg)', color: 'var(--transfer)' }}>
            <Sparkles size={17} aria-hidden="true" />
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 14.5, fontWeight: 600 }}>Catat Cepat dari Teks Mutasi</div>
            <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 2 }}>
              Tempel notifikasi m-Banking/e-Wallet/QRIS (diproses 100% lokal di perangkat)
            </div>
          </div>
          <ChevronRight size={18} style={{ color: 'var(--text-muted)', flexShrink: 0 }} aria-hidden="true" />
        </button>

        <button
          type="button"
          className="glass-card settings-card-link"
          onClick={() => {
            setSecurityMsg(null)
            setConfirmDeleteAccount(false)
            setSecurityModalOpen(true)
          }}
        >
          <div className="tx-icon" style={{ background: 'var(--transfer-bg)', color: 'var(--transfer)' }}>
            <Lock size={17} aria-hidden="true" />
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 14.5, fontWeight: 600 }}>Keamanan PIN &amp; Privasi Akun</div>
            <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 2 }}>
              Kunci PIN lokal aplikasi dan hapus akun permanen dengan verifikasi ulang
            </div>
          </div>
          <ChevronRight size={18} style={{ color: 'var(--text-muted)', flexShrink: 0 }} aria-hidden="true" />
        </button>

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
            setResetPassword('')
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

      {/* Data Export / Import / Reconciliation Modal */}
      {dataModalOpen && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="data-tools-title"
          onClick={() => !dataBusy && setDataModalOpen(false)}
        >
          <div className="modal-panel stack-col" onClick={(e) => e.stopPropagation()}>
            <h3 id="data-tools-title" className="modal-title">
              Ekspor, Impor &amp; Rekonsiliasi
            </h3>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              <label className="field">
                <span className="field-label">Dari tanggal</span>
                <input
                  type="date"
                  className="input"
                  value={exportStart}
                  disabled={dataBusy}
                  onChange={(e) => setExportStart(e.target.value)}
                />
              </label>
              <label className="field">
                <span className="field-label">Sampai tanggal</span>
                <input
                  type="date"
                  className="input"
                  value={exportEnd}
                  disabled={dataBusy}
                  onChange={(e) => setExportEnd(e.target.value)}
                />
              </label>
            </div>

            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={dataBusy}
                onClick={() => void handleExportCsv()}
              >
                Ekspor CSV
              </button>
              <button
                type="button"
                className="btn btn-sm"
                disabled={dataBusy}
                onClick={() => void handleExportJson()}
              >
                Backup JSON Penuh
              </button>
              <button
                type="button"
                className="btn btn-sm"
                disabled={dataBusy}
                onClick={() => void handleReconcileBalances()}
              >
                Rekonsiliasi Saldo
              </button>
            </div>

            <label className="field">
              <span className="field-label">Impor Mutasi CSV (otomatis cegah duplikat)</span>
              <input
                type="file"
                accept=".csv,text/csv"
                className="input"
                disabled={dataBusy}
                onChange={(e) => void handleImportCsvFile(e.target.files?.[0] ?? null)}
              />
            </label>

            {dataStatus && (
              <div style={{ fontSize: 13, color: 'var(--brand)', fontWeight: 500 }}>{dataStatus}</div>
            )}

            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button
                type="button"
                className="btn"
                disabled={dataBusy}
                onClick={() => setDataModalOpen(false)}
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Offline Bank/QRIS Mutation Parser Modal */}
      {parserModalOpen && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="parser-modal-title"
          onClick={() => setParserModalOpen(false)}
        >
          <div className="modal-panel stack-col" onClick={(e) => e.stopPropagation()}>
            <h3 id="parser-modal-title" className="modal-title">
              Catat Cepat dari Teks Mutasi
            </h3>
            <p style={{ margin: 0, fontSize: 13, color: 'var(--text-muted)' }}>
              Tempel teks notifikasi m-Banking, e-Wallet, atau QRIS. Semua teks diproses 100% di
              perangkat tanpa dikirim ke server pihak ketiga.
            </p>
            <textarea
              className="input"
              rows={4}
              placeholder="Contoh: Pembayaran QRIS GoPay sebesar Rp 45.000 di Kopi Kenangan berhasil"
              value={rawMutationText}
              onChange={(e) => setRawMutationText(e.target.value)}
            />
            {parserError && (
              <div className="error-box" role="alert">
                {parserError}
              </div>
            )}
            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
              <button type="button" className="btn" onClick={() => setParserModalOpen(false)}>
                Batal
              </button>
              <button type="button" className="btn btn-primary" onClick={handleParseMutation}>
                Isi Draft Transaksi
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Security & Permanent Account Deletion Modal */}
      {securityModalOpen && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="security-modal-title"
          onClick={() => !securityBusy && setSecurityModalOpen(false)}
        >
          <div className="modal-panel stack-col" onClick={(e) => e.stopPropagation()}>
            <h3 id="security-modal-title" className="modal-title">
              Keamanan PIN &amp; Privasi Akun
            </h3>

            <div className="field">
              <span className="field-label">
                Kunci PIN Lokal ({pinEnabled ? 'Aktif' : 'Nonaktif'})
              </span>
              {pinEnabled ? (
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={securityBusy}
                  onClick={handleDisablePin}
                >
                  Nonaktifkan Kunci PIN
                </button>
              ) : (
                <div style={{ display: 'flex', gap: 8 }}>
                  <input
                    type="password"
                    inputMode="numeric"
                    maxLength={8}
                    className="input mono"
                    placeholder="PIN 4–8 digit"
                    value={pinInput}
                    disabled={securityBusy}
                    onChange={(e) => setPinInput(e.target.value.replace(/[^0-9]/g, ''))}
                  />
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={securityBusy || pinInput.length < 4}
                    onClick={() => void handleSavePin()}
                  >
                    Aktifkan
                  </button>
                </div>
              )}
            </div>

            <div
              className="glass-card card-pad stack-col"
              style={{ borderColor: 'var(--expense)', background: 'var(--expense-bg)' }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 600, color: 'var(--expense)', fontSize: 13.5 }}>
                <ShieldAlert size={16} aria-hidden="true" />
                Hapus Akun Permanen
              </div>
              <p style={{ margin: 0, fontSize: 12.5, color: 'var(--text-muted)' }}>
                Menghapus seluruh data Firestore dan akun autentikasi secara permanen setelah
                verifikasi ulang.
              </p>

              {!confirmDeleteAccount ? (
                <button
                  type="button"
                  className="btn btn-danger btn-sm"
                  disabled={securityBusy}
                  onClick={() => setConfirmDeleteAccount(true)}
                >
                  Lanjut Hapus Akun Permanen
                </button>
              ) : (
                <div className="stack-col">
                  {isPasswordAccount && (
                    <input
                      type="password"
                      className="input"
                      placeholder="Masukkan kata sandi saat ini"
                      value={deletePassword}
                      disabled={securityBusy}
                      onChange={(e) => setDeletePassword(e.target.value)}
                    />
                  )}
                  <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                    <button
                      type="button"
                      className="btn btn-sm"
                      disabled={securityBusy}
                      onClick={() => setConfirmDeleteAccount(false)}
                    >
                      Batal
                    </button>
                    <button
                      type="button"
                      className="btn btn-danger btn-sm"
                      disabled={securityBusy}
                      onClick={() => void handleDeleteAccount()}
                    >
                      {securityBusy ? 'Menghapus...' : 'Konfirmasi Hapus Akun'}
                    </button>
                  </div>
                </div>
              )}
            </div>

            {securityMsg && (
              <div style={{ fontSize: 13, fontWeight: 500, color: 'var(--text-primary)' }}>
                {securityMsg}
              </div>
            )}

            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button
                type="button"
                className="btn"
                disabled={securityBusy}
                onClick={() => setSecurityModalOpen(false)}
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}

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
              dari akun ini setelah verifikasi ulang, lalu akun dikembalikan ke setelan awal
              (dompet Tunai Rp 0).
            </p>
            {isPasswordAccount && (
              <input
                type="password"
                className="input"
                placeholder="Masukkan kata sandi saat ini untuk verifikasi ulang"
                value={resetPassword}
                disabled={resetting}
                onChange={(e) => setResetPassword(e.target.value)}
              />
            )}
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
              Anda perlu masuk kembali untuk mengakses catatan keuangan Anda. Cache lokal pada
              perangkat ini akan dibersihkan secara otomatis.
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
