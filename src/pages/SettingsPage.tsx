import { Capacitor } from '@capacitor/core'
import {
  Bell,
  CalendarClock,
  FileSpreadsheet,
  Lock,
  LogOut,
  ShieldAlert,
  Smartphone,
  Tag,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { BrandLogo } from '../components/BrandLogo'
import { IosInstallGuideModal } from '../components/IosInstallBanner'
import {
  LazyGlassLens,
  LazyGlassSlideToConfirm,
  LazyLiquidGlassSwitch,
} from '../components/liquid-glass/LazyLiquidGlass'
import { useAuth } from '../hooks/useAuth'
import { useDompetku } from '../hooks/useDompetkuData'
import { useSwipeTabs } from '../hooks/useSwipeTabs'
import {
  disableAppPinLock,
  enableAppPinLock,
  isAppLockEnabled,
  verifyAppPin,
} from '../services/appSecurityService'
import { getCurrentUserAuthProviders, reauthenticateCurrentUser } from '../services/authService'
import { fetchBills } from '../services/billService'
import { fetchInstallments } from '../services/installmentService'
import {
  dispatchLocalNotificationIfPermitted,
  getExactAlarmPermissionStatus,
  getPwaBackgroundSupport,
  getReminderPermissionStatus,
  getReminderPreferences,
  requestExactAlarmPermission,
  requestReminderPermission,
  saveReminderPreferences,
  syncDeviceReminderNotifications,
  type ExactAlarmStatus,
  type PwaBackgroundSupport,
  type ReminderPermissionStatus,
  type ReminderPreferences,
} from '../services/reminderService'
import { resetAllUserData } from '../services/seeder'
import { showToast } from '../services/toastService'
import { DompetkuError } from '../types/dompetku'

type SettingsTab = 'umum' | 'notifikasi' | 'keamanan' | 'perangkat'

const SETTINGS_TAB_ORDER: readonly SettingsTab[] = ['umum', 'notifikasi', 'keamanan', 'perangkat']

export function SettingsPage() {
  const { user, signOut, deleteAccount } = useAuth()
  const { triggerRefresh } = useDompetku()
  const isNativePlatform = Capacitor.isNativePlatform()

  const [activeTab, setActiveTab] = useState<SettingsTab>('umum')
  const { ref: settingsSwipeRef, motionRef: settingsMotionRef } = useSwipeTabs({
    items: SETTINGS_TAB_ORDER,
    activeItem: activeTab,
    onChange: setActiveTab,
    edgePassthrough: true,
  })
  const [guideOpen, setGuideOpen] = useState(false)
  const [confirmSignOut, setConfirmSignOut] = useState(false)
  const [signingOut, setSigningOut] = useState(false)
  const [confirmReset, setConfirmReset] = useState(false)
  const [resetPassword, setResetPassword] = useState('')
  const [resetting, setResetting] = useState(false)
  const [resetDoneMessage, setResetDoneMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const [pinEnabled, setPinEnabled] = useState(() => isAppLockEnabled())
  const [pinInput, setPinInput] = useState('')
  const [disablePinInput, setDisablePinInput] = useState('')
  const [deletePassword, setDeletePassword] = useState('')
  const [confirmDeleteAccount, setConfirmDeleteAccount] = useState(false)
  const [googleReauthVerified, setGoogleReauthVerified] = useState(false)
  const [verifyingGoogleReauth, setVerifyingGoogleReauth] = useState(false)
  const [securityBusy, setSecurityBusy] = useState(false)
  const [securityMsg, setSecurityMsg] = useState<string | null>(null)

  const [reminderPrefs, setReminderPrefs] = useState<ReminderPreferences>(() =>
    getReminderPreferences(),
  )
  const [notifPerm, setNotifPerm] = useState<ReminderPermissionStatus>('prompt')
  const [exactAlarmPerm, setExactAlarmPerm] = useState<ExactAlarmStatus>('unsupported')
  const [bgSupport, setBgSupport] = useState<PwaBackgroundSupport>('service-worker')
  const [reminderBusy, setReminderBusy] = useState(false)

  useEffect(() => {
    const refreshPermissionStates = () => {
      void getReminderPermissionStatus().then(setNotifPerm)
      void getExactAlarmPermissionStatus().then(setExactAlarmPerm)
      void getPwaBackgroundSupport().then(setBgSupport)
    }
    refreshPermissionStates()
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        refreshPermissionStates()
      }
    }
    document.addEventListener('visibilitychange', onVisibility)
    document.addEventListener('resume', refreshPermissionStates)
    return () => {
      document.removeEventListener('visibilitychange', onVisibility)
      document.removeEventListener('resume', refreshPermissionStates)
    }
  }, [])

  useEffect(() => {
    if (!confirmSignOut && !confirmReset && !confirmDeleteAccount) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      if (confirmSignOut && !signingOut) setConfirmSignOut(false)
      if (confirmReset && !resetting) setConfirmReset(false)
      if (confirmDeleteAccount && !securityBusy) setConfirmDeleteAccount(false)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [
    confirmSignOut,
    signingOut,
    confirmReset,
    resetting,
    confirmDeleteAccount,
    securityBusy,
  ])

  const displayName = user?.displayName ?? 'Pengguna Dompetku'
  const initials = displayName.slice(0, 1).toUpperCase()
  const authProviders = getCurrentUserAuthProviders()
  const isPasswordAccount = authProviders.includes('password')
  const needsWebGoogleReauth =
    !isPasswordAccount && authProviders.includes('google.com') && !Capacitor.isNativePlatform()
  const hasActiveReminder = reminderPrefs.dueDebtAlertEnabled || reminderPrefs.dailyCheckinEnabled

  useEffect(() => {
    if (!confirmReset && !confirmDeleteAccount) {
      setGoogleReauthVerified(false)
    }
  }, [confirmReset, confirmDeleteAccount])

  const handleVerifyGoogleReauth = async () => {
    setVerifyingGoogleReauth(true)
    setError(null)
    try {
      await reauthenticateCurrentUser()
      setGoogleReauthVerified(true)
    } catch (err) {
      setGoogleReauthVerified(false)
      setError(
        err instanceof DompetkuError
          ? err.message
          : 'Verifikasi ulang Google dibatalkan atau gagal. Silakan coba lagi.',
      )
    } finally {
      setVerifyingGoogleReauth(false)
    }
  }

  const persistAndSyncReminders = async (
    nextPrefs: ReminderPreferences,
    toastTitle?: string,
  ) => {
    setReminderPrefs(nextPrefs)
    saveReminderPreferences(nextPrefs)
    setReminderBusy(true)
    try {
      const [bills, installments] = await Promise.all([
        fetchBills().catch(() => []),
        fetchInstallments().catch(() => []),
      ])
      const scheduled = await syncDeviceReminderNotifications({
        bills,
        installments,
        prefs: nextPrefs,
      })
      if (toastTitle) {
        const desc =
          scheduled > 0
            ? Capacitor.isNativePlatform()
              ? `${scheduled} notifikasi sistem dijadwalkan di perangkat.`
              : `${scheduled} jadwal pengingat disinkronkan ke latar belakang PWA.`
            : undefined
        showToast({ tone: 'success', title: toastTitle, description: desc })
      }
    } catch {
      showToast({
        tone: 'error',
        title: 'Gagal menyinkronkan pengingat',
        description: 'Perubahan tersimpan lokal, namun penjadwalan perangkat gagal.',
      })
    } finally {
      setReminderBusy(false)
    }
  }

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
      throw err
    } finally {
      setResetting(false)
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

  const handleDisablePin = async () => {
    if (!disablePinInput.trim()) {
      setSecurityMsg('Masukkan PIN saat ini untuk menonaktifkan Kunci PIN.')
      return
    }
    setSecurityBusy(true)
    setSecurityMsg(null)
    try {
      const ok = await verifyAppPin(disablePinInput)
      if (!ok) {
        setSecurityMsg('PIN saat ini tidak cocok.')
        return
      }
      disableAppPinLock()
      setPinEnabled(false)
      setDisablePinInput('')
      setSecurityMsg('Kunci PIN lokal dinonaktifkan.')
      showToast({ tone: 'info', title: 'Kunci PIN lokal dinonaktifkan' })
    } catch (err) {
      setSecurityMsg(err instanceof DompetkuError ? err.message : 'Gagal memverifikasi PIN.')
    } finally {
      setSecurityBusy(false)
    }
  }

  const handleDeleteAccount = async () => {
    if (!deleteAccount) return
    setSecurityBusy(true)
    setError(null)
    try {
      await deleteAccount(isPasswordAccount ? deletePassword : undefined)
      setConfirmDeleteAccount(false)
      setDeletePassword('')
    } catch (err) {
      setError(
        err instanceof DompetkuError
          ? err.message
          : 'Gagal menghapus akun. Pastikan verifikasi ulang berhasil.',
      )
      throw err
    } finally {
      setSecurityBusy(false)
    }
  }

  const handleRequestNotifPermission = async () => {
    setReminderBusy(true)
    try {
      const nextPerm = await requestReminderPermission()
      setNotifPerm(nextPerm)
      const nextExact = await getExactAlarmPermissionStatus()
      setExactAlarmPerm(nextExact)
      const nextBg = await getPwaBackgroundSupport()
      setBgSupport(nextBg)
      if (nextPerm === 'granted') {
        const [bills, installments] = await Promise.all([
          fetchBills().catch(() => []),
          fetchInstallments().catch(() => []),
        ])
        await syncDeviceReminderNotifications({ bills, installments, prefs: reminderPrefs })
        showToast({
          tone: 'success',
          title: 'Izin notifikasi diaktifkan',
          description:
            nextBg === 'native' && nextExact === 'denied'
              ? 'Aktifkan juga Alarm Tepat Waktu agar notifikasi tidak tertunda saat aplikasi ditutup.'
              : nextBg === 'periodic-sync'
                ? 'Notifikasi latar belakang PWA telah dijadwalkan otomatis.'
                : undefined,
        })
      } else if (nextPerm === 'denied') {
        showToast({
          tone: 'warning',
          title: 'Izin notifikasi ditolak',
          description: 'Aktifkan izin notifikasi di setelan browser atau perangkat.',
        })
      }
    } catch {
      showToast({
        tone: 'error',
        title: 'Gagal meminta izin notifikasi',
        description: 'Silakan coba lagi dari pengaturan perangkat atau browser.',
      })
    } finally {
      setReminderBusy(false)
    }
  }

  const handleRequestExactAlarm = async () => {
    setReminderBusy(true)
    try {
      const nextExact = await requestExactAlarmPermission()
      setExactAlarmPerm(nextExact)
      if (nextExact === 'granted') {
        const [bills, installments] = await Promise.all([
          fetchBills().catch(() => []),
          fetchInstallments().catch(() => []),
        ])
        await syncDeviceReminderNotifications({ bills, installments, prefs: reminderPrefs })
        showToast({
          tone: 'success',
          title: 'Alarm tepat waktu aktif',
          description: 'Pengingat tagihan dan cicilan akan berbunyi meski aplikasi ditutup.',
        })
      }
    } finally {
      setReminderBusy(false)
    }
  }

  const handleTestReminderNotification = async () => {
    const sent = await dispatchLocalNotificationIfPermitted(
      'Pengingat Dompetku Aktif',
      'Notifikasi pengingat jatuh tempo tagihan & cicilan berjalan normal.',
      '/dompet?tab=tagihan',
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

  const permLabel =
    notifPerm === 'granted'
      ? 'Aktif'
      : notifPerm === 'denied'
        ? 'Diblokir'
        : notifPerm === 'unsupported'
          ? 'Tidak Didukung'
          : 'Belum Aktif'

  const bgSupportCopy =
    bgSupport === 'native'
      ? exactAlarmPerm === 'denied'
        ? 'Izin notifikasi aktif, tetapi Android 12+ dapat menunda pengingat sampai aplikasi dibuka jika izin Alarm & pengingat belum dinyalakan.'
        : 'Pengingat jatuh tempo H-1, hari-H, dan cek harian dijadwalkan dengan alarm sistem Android sehingga tetap masuk meski aplikasi ditutup.'
      : bgSupport === 'periodic-sync'
        ? 'Notifikasi latar belakang PWA aktif melalui Service Worker. Saat tab tertutup, waktu bangun latar belakang tetap mengikuti kebijakan hemat baterai browser.'
        : bgSupport === 'service-worker'
          ? 'Notifikasi PWA berjalan melalui Service Worker saat aplikasi dibuka atau aktif di latar belakang browser. Untuk pengecekan otomatis saat aplikasi ditutup penuh, pasang sebagai PWA di Chrome/Edge atau gunakan APK Android.'
          : 'Browser ini belum mendukung Notification API untuk pengingat perangkat.'

  return (
    <div ref={settingsSwipeRef} className="stack-col">
      {error && !confirmSignOut && !confirmReset && !confirmDeleteAccount && (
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

      <div className="settings-rail-layout">
        <aside className="settings-rail" aria-label="Menu pengaturan">
          <section className="glass-card settings-profile-card" aria-label="Profil akun">
            <div className="settings-profile-top">
              <div className="avatar-dot" style={{ width: 44, height: 44, fontSize: 16 }}>
                {user?.avatarUrl ? (
                  <img src={user.avatarUrl} alt={displayName} referrerPolicy="no-referrer" />
                ) : (
                  initials
                )}
              </div>
              <div style={{ minWidth: 0 }}>
                <div className="settings-profile-name">{displayName}</div>
                {user?.email && <div className="settings-profile-email">{user.email}</div>}
              </div>
            </div>

            <button
              type="button"
              className="btn btn-danger btn-sm settings-rail-signout"
              onClick={() => {
                setError(null)
                setConfirmSignOut(true)
              }}
            >
              <LogOut size={15} aria-hidden="true" />
              Keluar dari Akun
            </button>
          </section>

          <nav
            className="glass-card settings-rail-nav"
            data-glass-host=""
            role="tablist"
            aria-label="Kategori pengaturan"
          >
            <LazyGlassLens value={activeTab} />
            <button
              type="button"
              role="tab"
              aria-label="Keuangan & Data"
              aria-selected={activeTab === 'umum'}
              className={`settings-rail-tab${activeTab === 'umum' ? ' active' : ''}`}
              onClick={() => setActiveTab('umum')}
            >
              {activeTab === 'umum' && (
                <span data-glass-highlight="" className="lg-lens-highlight" aria-hidden="true" />
              )}
              <span className="settings-rail-tab-left">
                <span className="settings-rail-tab-icon" aria-hidden="true">
                  <FileSpreadsheet size={17} />
                </span>
                <span className="settings-rail-tab-label-full">Keuangan &amp; Data</span>
                <span className="settings-rail-tab-label-short" aria-hidden="true">
                  Keuangan
                </span>
              </span>
              <span className="settings-badge-muted">3</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-label="Pengingat & Notifikasi"
              aria-selected={activeTab === 'notifikasi'}
              className={`settings-rail-tab${activeTab === 'notifikasi' ? ' active' : ''}`}
              onClick={() => setActiveTab('notifikasi')}
            >
              {activeTab === 'notifikasi' && (
                <span data-glass-highlight="" className="lg-lens-highlight" aria-hidden="true" />
              )}
              <span className="settings-rail-tab-left">
                <span className="settings-rail-tab-icon" aria-hidden="true">
                  <Bell size={17} />
                  {hasActiveReminder && <span className="settings-rail-tab-dot" />}
                </span>
                <span className="settings-rail-tab-label-full">Pengingat &amp; Notifikasi</span>
                <span className="settings-rail-tab-label-short" aria-hidden="true">
                  Pengingat
                </span>
              </span>
              <span className={hasActiveReminder ? 'settings-badge-mint' : 'settings-badge-muted'}>
                {hasActiveReminder ? 'Aktif' : 'Off'}
              </span>
            </button>

            <button
              type="button"
              role="tab"
              aria-label="Keamanan & PIN"
              aria-selected={activeTab === 'keamanan'}
              className={`settings-rail-tab${activeTab === 'keamanan' ? ' active' : ''}`}
              onClick={() => setActiveTab('keamanan')}
            >
              {activeTab === 'keamanan' && (
                <span data-glass-highlight="" className="lg-lens-highlight" aria-hidden="true" />
              )}
              <span className="settings-rail-tab-left">
                <span className="settings-rail-tab-icon" aria-hidden="true">
                  <Lock size={17} />
                  {pinEnabled && <span className="settings-rail-tab-dot" />}
                </span>
                <span className="settings-rail-tab-label-full">Keamanan &amp; PIN</span>
                <span className="settings-rail-tab-label-short" aria-hidden="true">
                  Keamanan
                </span>
              </span>
              <span className={pinEnabled ? 'settings-badge-mint' : 'settings-badge-muted'}>
                {pinEnabled ? 'Aktif' : 'Off'}
              </span>
            </button>

            <button
              type="button"
              role="tab"
              aria-label="Perangkat & Bahaya"
              aria-selected={activeTab === 'perangkat'}
              className={`settings-rail-tab${activeTab === 'perangkat' ? ' active' : ''}`}
              onClick={() => setActiveTab('perangkat')}
            >
              {activeTab === 'perangkat' && (
                <span data-glass-highlight="" className="lg-lens-highlight" aria-hidden="true" />
              )}
              <span className="settings-rail-tab-left">
                <span className="settings-rail-tab-icon" aria-hidden="true">
                  <Smartphone size={17} />
                </span>
                <span className="settings-rail-tab-label-full">Perangkat &amp; Bahaya</span>
                <span className="settings-rail-tab-label-short" aria-hidden="true">
                  Perangkat
                </span>
              </span>
            </button>
          </nav>
        </aside>

        <div ref={settingsMotionRef} className="settings-main" role="tabpanel">
          {activeTab === 'umum' && (
            <>
              <section className="glass-card settings-panel">
                <div className="settings-panel-head">
                  <div>
                    <h2 className="settings-panel-title">Kelola Data &amp; Pintasan Keuangan</h2>
                    {isNativePlatform && (
                      <p className="settings-panel-sub">
                        Akses cepat laporan Excel, kategori transaksi, dan daftar tagihan rutin.
                      </p>
                    )}
                  </div>
                </div>

                <div className="settings-row-list">
                  <Link to="/laporan" className="settings-row is-interactive">
                    <div className="settings-row-left">
                      <div className="tx-icon" style={{ background: 'var(--transfer-bg)', color: 'var(--transfer)' }}>
                        <FileSpreadsheet size={17} aria-hidden="true" />
                      </div>
                      <div style={{ minWidth: 0 }}>
                        <div className="settings-row-title">Ekspor Laporan Excel (.xlsx)</div>
                        <div className="settings-row-desc">
                          Unduh ringkasan kas, transaksi, dompet, anggaran, dan tagihan dalam satu file Excel.
                        </div>
                      </div>
                    </div>
                    <span className="btn btn-sm">Buka</span>
                  </Link>

                  <Link to="/pengaturan/kategori" className="settings-row is-interactive">
                    <div className="settings-row-left">
                      <div className="tx-icon" style={{ background: 'var(--transfer-bg)', color: 'var(--transfer)' }}>
                        <Tag size={17} aria-hidden="true" />
                      </div>
                      <div style={{ minWidth: 0 }}>
                        <div className="settings-row-title">Kelola Kategori</div>
                        <div className="settings-row-desc">
                          Tambah, ubah, atau arsipkan kategori pemasukan dan pengeluaran.
                        </div>
                      </div>
                    </div>
                    <span className="btn btn-sm">Kelola</span>
                  </Link>

                  <Link to="/dompet?tab=tagihan" className="settings-row is-interactive">
                    <div className="settings-row-left">
                      <div className="tx-icon" style={{ background: 'var(--transfer-bg)', color: 'var(--transfer)' }}>
                        <CalendarClock size={17} aria-hidden="true" />
                      </div>
                      <div style={{ minWidth: 0 }}>
                        <div className="settings-row-title">Tagihan &amp; Cicilan</div>
                        <div className="settings-row-desc">
                          Kelola daftar tagihan bulanan, cicilan bertenor, dan jadwal jatuh tempo.
                        </div>
                      </div>
                    </div>
                    <span className="btn btn-sm">Kelola</span>
                  </Link>
                </div>
              </section>

              <section className="glass-card settings-panel">
                <div className="settings-panel-head">
                  <div>
                    <h2 className="settings-panel-title">Pengingat Cepat</h2>
                    {isNativePlatform && (
                      <p className="settings-panel-sub">
                        Ubah status pengingat langsung tanpa membuka jendela terpisah.
                      </p>
                    )}
                  </div>
                </div>

                <div className="settings-row-list">
                  <div className="settings-row">
                    <div className="settings-row-left">
                      <div className="tx-icon" style={{ background: 'var(--transfer-bg)', color: 'var(--transfer)' }}>
                        <Bell size={17} aria-hidden="true" />
                      </div>
                      <div style={{ minWidth: 0 }}>
                        <div className="settings-row-title">Pengingat jatuh tempo</div>
                        <div className="settings-row-desc">
                          Beri tahu sebelum tagihan bulanan atau cicilan jatuh tempo.
                        </div>
                      </div>
                    </div>
                    <LazyLiquidGlassSwitch
                      checked={reminderPrefs.dueDebtAlertEnabled}
                      ariaLabel="Pengingat jatuh tempo"
                      disabled={reminderBusy}
                      onChange={(next) =>
                        void persistAndSyncReminders(
                          {
                            ...reminderPrefs,
                            dueDebtAlertEnabled: next,
                          },
                          next
                            ? 'Pengingat jatuh tempo diaktifkan'
                            : 'Pengingat jatuh tempo dinonaktifkan',
                        )
                      }
                    />
                  </div>

                  <div className="settings-row">
                    <div className="settings-row-left">
                      <div className="tx-icon" style={{ background: 'var(--surface-tile)', color: 'var(--text-primary)', border: '1px solid var(--border-subtle)' }}>
                        <Lock size={17} aria-hidden="true" />
                      </div>
                      <div style={{ minWidth: 0 }}>
                        <div className="settings-row-title">Kunci PIN Lokal</div>
                        <div className="settings-row-desc">
                          {pinEnabled
                            ? 'Kunci PIN aktif. Aplikasi mengunci otomatis setelah 30 detik tidak aktif.'
                            : 'Kunci otomatis aplikasi di perangkat ini setelah 30 detik tidak aktif.'}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => setActiveTab('keamanan')}
                    >
                      {pinEnabled ? 'Kelola PIN' : 'Aktifkan PIN'}
                    </button>
                  </div>
                </div>
              </section>
            </>
          )}

          {activeTab === 'notifikasi' && (
            <section className="glass-card settings-panel">
              <div className="settings-panel-head">
                <div>
                  <h2 className="settings-panel-title">Pengingat Jatuh Tempo &amp; Notifikasi</h2>
                  {isNativePlatform && (
                    <p className="settings-panel-sub">
                      Atur izin notifikasi perangkat dan jadwal pengingat latar belakang.
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={reminderBusy || notifPerm !== 'granted'}
                  onClick={() => void handleTestReminderNotification()}
                >
                  Tes Notifikasi
                </button>
              </div>

              <div className="settings-panel-body">
                <div className="settings-inline-callout">
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <span style={{ fontSize: 13.5, fontWeight: 600 }}>
                        Izin Notifikasi Perangkat: {permLabel}
                      </span>
                      {notifPerm === 'granted' && (
                        <span className="settings-badge-mint">
                          {bgSupport === 'native'
                            ? exactAlarmPerm === 'granted'
                              ? 'Alarm Tepat Waktu Aktif'
                              : 'Latar Belakang Android'
                            : bgSupport === 'periodic-sync'
                              ? 'PWA Latar Belakang Aktif'
                              : 'Service Worker Aktif'}
                        </span>
                      )}
                    </div>
                    <p className="settings-row-desc" style={{ marginTop: 4 }}>
                      {bgSupportCopy}
                    </p>
                  </div>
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
                  {notifPerm === 'granted' && bgSupport === 'native' && exactAlarmPerm === 'denied' && (
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={reminderBusy}
                      onClick={() => void handleRequestExactAlarm()}
                    >
                      Aktifkan Alarm
                    </button>
                  )}
                </div>
              </div>

              <div className="settings-row-list settings-row-bordered-top">
                <div className="settings-row">
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div className="settings-row-title">Ingatkan jatuh tempo tagihan &amp; cicilan</div>
                    <div className="settings-row-desc">
                      Pengingat dikirim sebelum tanggal pembayaran tagihan dan cicilan aktif.
                    </div>
                  </div>
                  <LazyLiquidGlassSwitch
                    checked={reminderPrefs.dueDebtAlertEnabled}
                    ariaLabel="Ingatkan jatuh tempo tagihan dan cicilan"
                    disabled={reminderBusy}
                    onChange={(next) =>
                      void persistAndSyncReminders(
                        {
                          ...reminderPrefs,
                          dueDebtAlertEnabled: next,
                        },
                        'Pengingat jatuh tempo diperbarui',
                      )
                    }
                  />
                </div>

                <div className="settings-row">
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div className="settings-row-title">Pengingat catat transaksi harian</div>
                    <div className="settings-row-desc">
                      Jadwal pengingat rutin di PWA maupun Android saat izin notifikasi aktif.
                    </div>
                  </div>
                  <div className="settings-row-actions">
                    <select
                      id="settings-daily-hour"
                      name="settings-daily-hour"
                      className="input settings-hour-select"
                      aria-label="Jam pengingat harian"
                      value={reminderPrefs.dailyHour}
                      disabled={reminderBusy}
                      onChange={(e) => {
                        const nextHour = Number.parseInt(e.target.value, 10) || 20
                        void persistAndSyncReminders(
                          { ...reminderPrefs, dailyHour: nextHour },
                          'Jam pengingat harian diperbarui',
                        )
                      }}
                    >
                      {Array.from({ length: 17 }, (_, i) => i + 6).map((h) => (
                        <option key={h} value={h}>
                          Pukul {String(h).padStart(2, '0')}:00
                        </option>
                      ))}
                    </select>
                    <LazyLiquidGlassSwitch
                      checked={reminderPrefs.dailyCheckinEnabled}
                      ariaLabel="Pengingat catat transaksi harian"
                      disabled={reminderBusy}
                      onChange={(next) =>
                        void persistAndSyncReminders(
                          {
                            ...reminderPrefs,
                            dailyCheckinEnabled: next,
                          },
                          next
                            ? 'Pengingat harian diaktifkan'
                            : 'Pengingat harian dinonaktifkan',
                        )
                      }
                    />
                  </div>
                </div>
              </div>
            </section>
          )}

          {activeTab === 'keamanan' && (
            <section className="glass-card settings-panel">
              <div className="settings-panel-head">
                <div>
                  <h2 className="settings-panel-title">Keamanan PIN &amp; Privasi Akun</h2>
                  {isNativePlatform && (
                    <p className="settings-panel-sub">
                      Lindungi akses Dompetku di perangkat ini dengan PIN 4 sampai 8 digit.
                    </p>
                  )}
                </div>
                <span className={pinEnabled ? 'settings-badge-mint' : 'settings-badge-muted'}>
                  {pinEnabled ? 'PIN Aktif' : 'PIN Nonaktif'}
                </span>
              </div>

              <div className="settings-panel-body stack-col">
                {pinEnabled ? (
                  <div className="stack-col" style={{ gap: 10 }}>
                    <div className="settings-inline-callout">
                      <div>
                        <div style={{ fontSize: 13.5, fontWeight: 600 }}>Kunci PIN Lokal Aktif</div>
                        <p className="settings-row-desc" style={{ marginTop: 2 }}>
                          Aplikasi mengunci otomatis setelah 30 detik tidak aktif di perangkat ini.
                        </p>
                      </div>
                    </div>
                    <label htmlFor="settings-disable-pin-input" className="field-label">
                      Verifikasi PIN Saat Ini untuk Menonaktifkan
                    </label>
                    <div className="settings-pin-row">
                      <input
                        id="settings-disable-pin-input"
                        name="settings-disable-pin-input"
                        type="password"
                        inputMode="numeric"
                        maxLength={8}
                        className="input mono settings-pin-input"
                        placeholder="Masukkan PIN saat ini"
                        value={disablePinInput}
                        disabled={securityBusy}
                        onChange={(e) => setDisablePinInput(e.target.value.replace(/[^0-9]/g, ''))}
                      />
                      <button
                        type="button"
                        className="btn btn-sm"
                        disabled={securityBusy || disablePinInput.length < 4}
                        onClick={() => void handleDisablePin()}
                      >
                        Nonaktifkan Kunci PIN
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="stack-col" style={{ gap: 10 }}>
                    <label htmlFor="settings-pin-input" className="field-label">
                      Buat PIN Lokal (4-8 digit)
                    </label>
                    <div className="settings-pin-row">
                      <input
                        id="settings-pin-input"
                        name="settings-pin-input"
                        type="password"
                        inputMode="numeric"
                        maxLength={8}
                        className="input mono settings-pin-input"
                        placeholder="Masukkan PIN 4-8 digit"
                        value={pinInput}
                        disabled={securityBusy}
                        onChange={(e) => setPinInput(e.target.value.replace(/[^0-9]/g, ''))}
                      />
                      <button
                        type="button"
                        className="btn btn-primary"
                        disabled={securityBusy || pinInput.length < 4}
                        onClick={() => void handleSavePin()}
                      >
                        Aktifkan Kunci PIN
                      </button>
                    </div>
                    <div className="settings-row-desc">
                      PIN di-hash secara lokal dengan salt acak dan mengunci layar otomatis setelah 30 detik tidak aktif.
                    </div>
                  </div>
                )}

                {securityMsg && (
                  <div role="status" style={{ fontSize: 13, fontWeight: 600, color: 'var(--brand)' }}>
                    {securityMsg}
                  </div>
                )}
              </div>
            </section>
          )}

          {activeTab === 'perangkat' && (
            <>
              <section className="glass-card settings-panel" aria-label="Tentang Dompetku">
                <div className="settings-row-list">
                  <div className="settings-row">
                    <div className="settings-row-left">
                      <BrandLogo size={38} variant="badge" />
                      <div style={{ minWidth: 0 }}>
                        <div className="settings-row-title">Dompetku v1.0.0</div>
                        <div className="settings-row-desc">
                          Pencatat keuangan pribadi multi-dompet dengan sinkronisasi privat per akun di
                          Firebase, dukungan offline, dan ekspor Excel.
                        </div>
                      </div>
                    </div>
                    <span className="settings-badge-mint">
                      {Capacitor.isNativePlatform() ? 'Android' : 'Web / PWA'}
                    </span>
                  </div>

                  <div className="settings-row">
                    <div className="settings-row-left">
                      <div className="tx-icon" style={{ background: 'var(--transfer-bg)', color: 'var(--transfer)' }}>
                        <Smartphone size={17} aria-hidden="true" />
                      </div>
                      <div style={{ minWidth: 0 }}>
                        <div className="settings-row-title">Cara pasang di Layar Utama iPhone</div>
                        <div className="settings-row-desc">
                          Panduan menggunakan Dompetku sebagai aplikasi PWA layar penuh di Safari iOS.
                        </div>
                      </div>
                    </div>
                    <button type="button" className="btn btn-sm" onClick={() => setGuideOpen(true)}>
                      Lihat Panduan
                    </button>
                  </div>
                </div>
              </section>

              <section className="settings-danger-card" aria-label="Zona bahaya">
                <div className="settings-danger-head">
                  <ShieldAlert size={15} aria-hidden="true" />
                  Zona Bahaya
                </div>
                <div className="settings-row-list">
                  <div className="settings-row">
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div className="settings-row-title" style={{ color: 'var(--expense)' }}>
                        Hapus Semua Data
                      </div>
                      <div className="settings-row-desc">
                        Bersihkan semua transaksi, dompet tambahan, dan kategori khusus untuk memulai ulang.
                      </div>
                    </div>
                    <button
                      type="button"
                      className="btn btn-danger btn-sm"
                      onClick={() => {
                        setError(null)
                        setResetPassword('')
                        setConfirmReset(true)
                      }}
                    >
                      Hapus Data
                    </button>
                  </div>

                  <div className="settings-row">
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div className="settings-row-title" style={{ color: 'var(--expense)' }}>
                        Hapus Akun Permanen
                      </div>
                      <div className="settings-row-desc">
                        Menghapus seluruh data Firestore dan akun autentikasi secara permanen setelah verifikasi ulang.
                      </div>
                    </div>
                    <button
                      type="button"
                      className="btn btn-danger btn-sm"
                      onClick={() => {
                        setError(null)
                        setDeletePassword('')
                        setConfirmDeleteAccount(true)
                      }}
                    >
                      Hapus Akun
                    </button>
                  </div>
                </div>
              </section>
            </>
          )}
        </div>
      </div>

      <IosInstallGuideModal open={guideOpen} onClose={() => setGuideOpen(false)} />

      {confirmDeleteAccount && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-account-title"
          onClick={() => !securityBusy && setConfirmDeleteAccount(false)}
        >
          <div className="modal-panel stack-col" onClick={(e) => e.stopPropagation()}>
            <h3 id="delete-account-title" className="modal-title">
              Hapus Akun Permanen?
            </h3>
            <p style={{ margin: 0, fontSize: 14, color: 'var(--text-muted)', lineHeight: 1.5 }}>
              Seluruh data transaksi, dompet, anggaran, dan akun autentikasi Anda akan dihapus secara
              permanen setelah verifikasi ulang dan tidak dapat dikembalikan.
            </p>
            {isPasswordAccount && (
              <label className="field" htmlFor="delete-account-password">
                <span className="field-label">Kata sandi saat ini</span>
                <input
                  id="delete-account-password"
                  name="delete-account-password"
                  type="password"
                  className="input"
                  placeholder="Masukkan kata sandi saat ini"
                  value={deletePassword}
                  disabled={securityBusy}
                  onChange={(e) => setDeletePassword(e.target.value)}
                />
              </label>
            )}
            {needsWebGoogleReauth && (
              <div className="stack-col" style={{ gap: 8 }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={securityBusy || verifyingGoogleReauth || googleReauthVerified}
                  onClick={handleVerifyGoogleReauth}
                >
                  {googleReauthVerified
                    ? 'Akun Google terverifikasi'
                    : verifyingGoogleReauth
                      ? 'Memverifikasi Google...'
                      : '1. Verifikasi Akun Google'}
                </button>
              </div>
            )}
            {error && (
              <div className="error-box" role="alert">
                {error}
              </div>
            )}
            <div className="modal-danger-actions">
              <LazyGlassSlideToConfirm
                size="lg"
                className="lg-slide-danger"
                fillClassName="lg-slide-tone-danger"
                pendingLabel="Menghapus..."
                successLabel="Akun dihapus"
                errorLabel="Verifikasi gagal, geser ulang"
                disabled={
                  securityBusy ||
                  (isPasswordAccount && !deletePassword.trim()) ||
                  (needsWebGoogleReauth && !googleReauthVerified)
                }
                onConfirm={handleDeleteAccount}
              >
                Geser untuk hapus akun
              </LazyGlassSlideToConfirm>
              <button
                type="button"
                className="btn modal-danger-cancel"
                disabled={securityBusy}
                onClick={() => setConfirmDeleteAccount(false)}
              >
                Batal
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
          <div className="modal-panel stack-col" onClick={(e) => e.stopPropagation()}>
            <h3 id="reset-data-title" className="modal-title">
              Hapus Semua Data?
            </h3>
            <p style={{ margin: 0, fontSize: 14, color: 'var(--text-muted)', lineHeight: 1.5 }}>
              Semua catatan transaksi, dompet tambahan, dan kategori khusus akan dihapus permanen
              dari akun ini setelah verifikasi ulang, lalu akun dikembalikan ke setelan awal
              (dompet Tunai Rp 0).
            </p>
            {isPasswordAccount && (
              <label className="field" htmlFor="reset-data-password">
                <span className="field-label">Kata sandi saat ini</span>
                <input
                  id="reset-data-password"
                  name="reset-data-password"
                  type="password"
                  className="input"
                  placeholder="Masukkan kata sandi saat ini untuk verifikasi ulang"
                  value={resetPassword}
                  disabled={resetting}
                  onChange={(e) => setResetPassword(e.target.value)}
                />
              </label>
            )}
            {needsWebGoogleReauth && (
              <div className="stack-col" style={{ gap: 8 }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={resetting || verifyingGoogleReauth || googleReauthVerified}
                  onClick={handleVerifyGoogleReauth}
                >
                  {googleReauthVerified
                    ? 'Akun Google terverifikasi'
                    : verifyingGoogleReauth
                      ? 'Memverifikasi Google...'
                      : '1. Verifikasi Akun Google'}
                </button>
              </div>
            )}
            {error && (
              <div className="error-box" role="alert">
                {error}
              </div>
            )}
            <div className="modal-danger-actions">
              <LazyGlassSlideToConfirm
                size="lg"
                className="lg-slide-danger"
                fillClassName="lg-slide-tone-danger"
                pendingLabel="Menghapus..."
                successLabel="Data dibersihkan"
                errorLabel="Verifikasi gagal, geser ulang"
                disabled={
                  resetting ||
                  (isPasswordAccount && !resetPassword.trim()) ||
                  (needsWebGoogleReauth && !googleReauthVerified)
                }
                onConfirm={handleResetAllData}
              >
                Geser untuk hapus semua data
              </LazyGlassSlideToConfirm>
              <button
                type="button"
                className="btn modal-danger-cancel"
                disabled={resetting}
                onClick={() => setConfirmReset(false)}
              >
                Batal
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
          <div className="modal-panel stack-col" onClick={(e) => e.stopPropagation()}>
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
