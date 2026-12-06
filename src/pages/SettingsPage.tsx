import { Capacitor } from '@capacitor/core'
import {
  Bell,
  CalendarClock,
  ChevronRight,
  Download,
  Lock,
  LogOut,
  ShieldAlert,
  Smartphone,
  Tag,
  Trash2,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { IosInstallGuideModal } from '../components/IosInstallBanner'
import { useAuth } from '../hooks/useAuth'
import { useDompetku } from '../hooks/useDompetkuData'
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
import { fetchBills } from '../services/billService'
import { fetchInstallments } from '../services/installmentService'
import { reconcileWalletBalances } from '../services/reconciliationService'
import {
  dispatchLocalNotificationIfPermitted,
  getReminderPermissionStatus,
  getReminderPreferences,
  requestReminderPermission,
  saveReminderPreferences,
  syncDeviceReminderNotifications,
  type ReminderPermissionStatus,
  type ReminderPreferences,
} from '../services/reminderService'
import { resetAllUserData } from '../services/seeder'
import { showToast } from '../services/toastService'
import { fetchWallets } from '../services/walletService'
import { DompetkuError } from '../types/dompetku'

export function SettingsPage() {
  const { user, signOut, deleteAccount } = useAuth()
  const { triggerRefresh } = useDompetku()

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

  // Reminder & Notification modal
  const [reminderModalOpen, setReminderModalOpen] = useState(false)
  const [reminderPrefs, setReminderPrefs] = useState<ReminderPreferences>(() =>
    getReminderPreferences(),
  )
  const [notifPerm, setNotifPerm] = useState<ReminderPermissionStatus>('prompt')
  const [reminderBusy, setReminderBusy] = useState(false)

  useEffect(() => {
    void getReminderPermissionStatus().then(setNotifPerm)
  }, [reminderModalOpen])

  useEffect(() => {
    if (
      !confirmSignOut &&
      !confirmReset &&
      !dataModalOpen &&
      !securityModalOpen &&
      !reminderModalOpen
    ) {
      return
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      if (confirmSignOut && !signingOut) setConfirmSignOut(false)
      if (confirmReset && !resetting) setConfirmReset(false)
      if (dataModalOpen && !dataBusy) setDataModalOpen(false)
      if (securityModalOpen && !securityBusy) setSecurityModalOpen(false)
      if (reminderModalOpen && !reminderBusy) setReminderModalOpen(false)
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
    reminderModalOpen,
    reminderBusy,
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
      const doneMsg = 'Seluruh data transaksi, dompet, dan kategori khusus telah dihapus.'
      setResetDoneMessage(doneMsg)
      showToast({ tone: 'info', title: 'Data akun direset', description: doneMsg })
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
      const msg = `Berhasil mengekspor ${count} transaksi ke CSV aman.`
      setDataStatus(msg)
      showToast({ tone: 'success', title: `Ekspor CSV selesai (${count} transaksi)` })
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
      const msg = 'Backup lengkap JSON berhasil diunduh.'
      setDataStatus(msg)
      showToast({ tone: 'success', title: 'Backup JSON berhasil diunduh' })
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
      const msg = `Impor selesai: ${res.imported} transaksi ditambahkan, ${res.skippedDuplicates} duplikat dilewati.`
      setDataStatus(msg)
      showToast({
        tone: 'success',
        title: `Impor CSV selesai (${res.imported} transaksi)`,
        description:
          res.skippedDuplicates > 0 ? `${res.skippedDuplicates} entri duplikat dilewati.` : undefined,
      })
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
      const msg =
        fixedCount > 0
          ? `Rekonsiliasi selesai: ${fixedCount} dompet disinkronkan ulang dan ringkasan bulanan diperbarui.`
          : 'Semua saldo dompet sudah sesuai dengan histori transaksi.'
      setDataStatus(msg)
      showToast({
        tone: 'success',
        title: fixedCount > 0 ? `${fixedCount} dompet direkonsiliasi` : 'Saldo dompet sudah sesuai',
        description: fixedCount > 0 ? 'Ringkasan bulanan telah disinkronkan ulang.' : undefined,
      })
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
      showToast({
        tone: 'success',
        title: 'Kunci PIN lokal diaktifkan',
        description: 'Aplikasi mengunci otomatis setelah 30 detik tidak aktif.',
      })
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
    showToast({ tone: 'info', title: 'Kunci PIN lokal dinonaktifkan' })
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

  const handleRequestNotifPermission = async () => {
    setReminderBusy(true)
    try {
      const nextPerm = await requestReminderPermission()
      setNotifPerm(nextPerm)
      if (nextPerm === 'granted') {
        const [bills, installments] = await Promise.all([
          fetchBills().catch(() => []),
          fetchInstallments().catch(() => []),
        ])
        await syncDeviceReminderNotifications({ bills, installments, prefs: reminderPrefs })
        showToast({ tone: 'success', title: 'Izin notifikasi diaktifkan' })
      } else if (nextPerm === 'denied') {
        showToast({
          tone: 'warning',
          title: 'Izin notifikasi ditolak',
          description: 'Aktifkan izin notifikasi di setelan browser atau perangkat.',
        })
      }
    } finally {
      setReminderBusy(false)
    }
  }

  const handleSaveReminderSettings = async () => {
    setReminderBusy(true)
    try {
      saveReminderPreferences(reminderPrefs)
      const [bills, installments] = await Promise.all([
        fetchBills().catch(() => []),
        fetchInstallments().catch(() => []),
      ])
      const scheduled = await syncDeviceReminderNotifications({
        bills,
        installments,
        prefs: reminderPrefs,
      })
      setReminderModalOpen(false)
      showToast({
        tone: 'success',
        title: 'Pengingat jatuh tempo diperbarui',
        description:
          Capacitor.isNativePlatform() && scheduled > 0
            ? `${scheduled} notifikasi sistem dijadwalkan di perangkat.`
            : undefined,
      })
    } finally {
      setReminderBusy(false)
    }
  }

  const handleTestReminderNotification = async () => {
    const sent = await dispatchLocalNotificationIfPermitted(
      'Pengingat Dompetku Aktif',
      'Notifikasi pengingat jatuh tempo tagihan & cicilan berjalan normal.',
    )
    if (sent) {
      showToast({ tone: 'success', title: 'Notifikasi uji dikirim ke perangkat' })
    } else {
      showToast({
        tone: 'warning',
        title: 'Izin notifikasi belum aktif',
        description: 'Klik Aktifkan Izin terlebih dahulu.',
      })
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
          onClick={() => setReminderModalOpen(true)}
        >
          <div className="tx-icon" style={{ background: 'var(--transfer-bg)', color: 'var(--transfer)' }}>
            <Bell size={17} aria-hidden="true" />
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 14.5, fontWeight: 600 }}>Pengingat Jatuh Tempo &amp; Notifikasi</div>
            <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 2 }}>
              {reminderPrefs.dueDebtAlertEnabled ? 'Pengingat H-1 aktif' : 'Pengingat H-1 nonaktif'}
              {reminderPrefs.dailyCheckinEnabled ? ` · Harian ${String(reminderPrefs.dailyHour).padStart(2, '0')}:00` : ''}
            </div>
          </div>
          <ChevronRight size={18} style={{ color: 'var(--text-muted)', flexShrink: 0 }} aria-hidden="true" />
        </button>

        <Link
          to="/dompet?tab=tagihan"
          className="glass-card settings-card-link"
        >
          <div className="tx-icon" style={{ background: 'var(--transfer-bg)', color: 'var(--transfer)' }}>
            <CalendarClock size={17} aria-hidden="true" />
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 14.5, fontWeight: 600 }}>Tagihan &amp; Cicilan</div>
            <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 2 }}>
              Kelola daftar tagihan bulanan, cicilan bertenor, dan pengingat H-1
            </div>
          </div>
          <ChevronRight size={18} style={{ color: 'var(--text-muted)', flexShrink: 0 }} aria-hidden="true" />
        </Link>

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

      {/* Reminder & Notification Settings Modal */}
      {reminderModalOpen && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="reminder-modal-title"
          onClick={() => !reminderBusy && setReminderModalOpen(false)}
        >
          <div className="modal-panel stack-col" onClick={(e) => e.stopPropagation()}>
            <h3 id="reminder-modal-title" className="modal-title">
              Pengingat Jatuh Tempo &amp; Notifikasi
            </h3>

            <div
              className="glass-card card-pad"
              style={{ display: 'flex', flexDirection: 'column', gap: 10, background: 'var(--surface-tile)' }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <span style={{ fontSize: 13.5, fontWeight: 600 }}>
                  Izin Notifikasi Perangkat:{' '}
                  {notifPerm === 'granted'
                    ? 'Aktif'
                    : notifPerm === 'denied'
                      ? 'Diblokir'
                      : notifPerm === 'unsupported'
                        ? 'Tidak Didukung'
                        : 'Belum Aktif'}
                </span>
                {notifPerm !== 'granted' && notifPerm !== 'unsupported' && (
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={reminderBusy}
                    onClick={() => void handleRequestNotifPermission()}
                  >
                    Aktifkan Izin
                  </button>
                )}
              </div>
              <p style={{ margin: 0, fontSize: 12, color: 'var(--text-muted)', lineHeight: 1.45 }}>
                {Capacitor.isNativePlatform()
                  ? 'Pada aplikasi Android, pengingat H-1 dan cek harian dijadwalkan lokal dan tetap masuk meski aplikasi ditutup.'
                  : 'Pada web/PWA, pengingat muncul saat aplikasi dibuka. Untuk pengingat sistem saat aplikasi tertutup penuh, gunakan aplikasi APK Android.'}
              </p>
            </div>

            <label style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer', fontSize: 14 }}>
              <input
                type="checkbox"
                checked={reminderPrefs.dueDebtAlertEnabled}
                onChange={(e) =>
                  setReminderPrefs((prev) => ({ ...prev, dueDebtAlertEnabled: e.target.checked }))
                }
              />
              <span>Ingatkan jatuh tempo tagihan &amp; cicilan H-1</span>
            </label>

            <div className="stack-col" style={{ gap: 8 }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer', fontSize: 14 }}>
                <input
                  type="checkbox"
                  checked={reminderPrefs.dailyCheckinEnabled}
                  onChange={(e) =>
                    setReminderPrefs((prev) => ({ ...prev, dailyCheckinEnabled: e.target.checked }))
                  }
                />
                <span>Pengingat catat transaksi harian (khusus Android / izin aktif)</span>
              </label>

              {reminderPrefs.dailyCheckinEnabled && (
                <label className="field">
                  <span className="field-label">Jam pengingat harian</span>
                  <select
                    className="input"
                    value={reminderPrefs.dailyHour}
                    onChange={(e) =>
                      setReminderPrefs((prev) => ({
                        ...prev,
                        dailyHour: Number.parseInt(e.target.value, 10) || 20,
                      }))
                    }
                  >
                    {Array.from({ length: 17 }, (_, i) => i + 6).map((h) => (
                      <option key={h} value={h}>
                        Pukul {String(h).padStart(2, '0')}:00
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>

            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'space-between' }}>
              <button
                type="button"
                className="btn btn-sm"
                disabled={reminderBusy || notifPerm !== 'granted'}
                onClick={() => void handleTestReminderNotification()}
              >
                Tes Notifikasi
              </button>

              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  type="button"
                  className="btn"
                  disabled={reminderBusy}
                  onClick={() => setReminderModalOpen(false)}
                >
                  Batal
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={reminderBusy}
                  onClick={() => void handleSaveReminderSettings()}
                >
                  {reminderBusy ? 'Menyimpan...' : 'Simpan & Terapkan'}
                </button>
              </div>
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
