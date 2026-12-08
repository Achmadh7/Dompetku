import {
  Archive,
  ArchiveRestore,
  CalendarCheck,
  CreditCard,
  Pencil,
  Plus,
  Target,
  Wallet as WalletIcon,
} from 'lucide-react'
import { useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { AnimatedNumber } from '../components/AnimatedNumber'
import { IconGlyph } from '../components/IconGlyph'
import { BillsSection } from '../components/BillsSection'
import { GoalsSection } from '../components/GoalsSection'
import { InstallmentsSection } from '../components/InstallmentsSection'
import { LazyGlassLens } from '../components/liquid-glass/LazyLiquidGlass'
import {
  StateEmptyCard,
  StateErrorCard,
  StateLoadingCard,
} from '../components/StateViews'
import { WalletFormModal } from '../components/WalletFormModal'
import { useAsyncData } from '../hooks/useAsyncData'
import { useDialogFocusTrap } from '../hooks/useDialogFocusTrap'
import { useDompetku } from '../hooks/useDompetkuData'
import { useOnlineStatus } from '../hooks/useOnlineStatus'
import { useSwipeTabs } from '../hooks/useSwipeTabs'
import { formatCurrency } from '../lib/formatters'
import { sanitizeHexColor } from '../lib/iconMap'
import { fetchWallets, setWalletArchived } from '../services/walletService'
import { showToast } from '../services/toastService'
import { DompetkuError, WALLET_TYPE_LABELS, type Wallet } from '../types/dompetku'

type WalletsPageTab = 'wallets' | 'tagihan' | 'cicilan' | 'target'

const WALLET_TAB_ORDER: readonly WalletsPageTab[] = ['wallets', 'tagihan', 'cicilan', 'target']

const WALLET_TAB_CARDS = [
  { id: 'wallets', label: 'Dompet', description: 'Akun & saldo aktif', icon: WalletIcon },
  { id: 'tagihan', label: 'Tagihan', description: 'Rutin tiap bulan', icon: CalendarCheck },
  { id: 'cicilan', label: 'Cicilan', description: 'Tenor berjalan', icon: CreditCard },
  { id: 'target', label: 'Target', description: 'Tabungan impian', icon: Target },
] as const satisfies ReadonlyArray<{
  id: WalletsPageTab
  label: string
  description: string
  icon: typeof WalletIcon
}>

export function WalletsPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const rawTab = searchParams.get('tab')
  const activeTab: WalletsPageTab =
    rawTab === 'tagihan' || rawTab === 'cicilan' || rawTab === 'target' ? rawTab : 'wallets'

  const { refreshNonce, triggerRefresh } = useDompetku()
  const isOnline = useOnlineStatus()

  const [includeArchived, setIncludeArchived] = useState(false)
  const [modalOpen, setModalOpen] = useState(false)
  const [editingWallet, setEditingWallet] = useState<Wallet | null>(null)
  const [archiveTarget, setArchiveTarget] = useState<Wallet | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)
  const archivePanelRef = useRef<HTMLDivElement | null>(null)

  useDialogFocusTrap({
    open: Boolean(archiveTarget),
    containerRef: archivePanelRef,
    onClose: () => setArchiveTarget(null),
    disabled: Boolean(busyId),
  })

  const walletsState = useAsyncData(
    () => fetchWallets(includeArchived),
    [includeArchived, refreshNonce],
    includeArchived ? 'wallets:all' : 'wallets:active',
  )

  const wallets = walletsState.data ?? []
  const activeWallets = wallets.filter((w) => !w.isArchived)
  const totalBalance = activeWallets.reduce((sum, w) => sum + w.currentBalance, 0)

  const applyArchiveToggle = async (
    wallet: Wallet,
    targetArchived: boolean,
    isUndo = false,
  ) => {
    if (!isOnline) {
      const msg = 'Sambungkan internet untuk mengubah status dompet.'
      setActionError(msg)
      showToast({ tone: 'error', title: 'Gagal mengubah status dompet', description: msg })
      return
    }
    setBusyId(wallet.id)
    setActionError(null)
    try {
      await setWalletArchived(wallet.id, targetArchived)
      triggerRefresh()
      setArchiveTarget(null)
      if (isUndo) {
        showToast({
          tone: 'success',
          title: targetArchived
            ? `Dompet ${wallet.name} diarsipkan kembali`
            : `Dompet ${wallet.name} dipulihkan`,
          description: targetArchived ? undefined : 'Kembali tampil di daftar dompet aktif.',
        })
      } else {
        showToast({
          tone: 'info',
          title: targetArchived
            ? `Dompet ${wallet.name} diarsipkan`
            : `Dompet ${wallet.name} dipulihkan`,
          description: targetArchived
            ? 'Histori transaksi lama tetap aman tersimpan.'
            : 'Kembali tampil di daftar dompet aktif.',
          durationMs: 5500,
          action: {
            label: 'Urungkan',
            onClick: () => void applyArchiveToggle(wallet, !targetArchived, true),
          },
        })
      }
    } catch (err) {
      const msg = err instanceof DompetkuError ? err.message : 'Gagal mengubah status dompet.'
      setActionError(msg)
      showToast({ tone: 'error', title: 'Gagal mengubah status dompet', description: msg })
    } finally {
      setBusyId(null)
    }
  }

  const switchTab = (next: WalletsPageTab) => {
    if (next === 'wallets') {
      setSearchParams({}, { replace: true })
    } else {
      setSearchParams({ tab: next }, { replace: true })
    }
  }

  const { ref: tabSwipeRef, motionRef: tabMotionRef } = useSwipeTabs({
    items: WALLET_TAB_ORDER,
    activeItem: activeTab,
    onChange: switchTab,
    edgePassthrough: true,
  })

  return (
    <div ref={tabSwipeRef} className="stack-col">
      <div
        className="wallet-tab-grid auth-stagger-1"
        data-glass-host=""
        role="tablist"
        aria-label="Kategori pengelolaan dompet"
      >
        <LazyGlassLens value={activeTab} />
        {WALLET_TAB_CARDS.map((item) => {
          const Icon = item.icon
          const isActive = activeTab === item.id
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              aria-label={item.label}
              className={`wallet-tab-card${isActive ? ' active' : ''}`}
              onClick={() => switchTab(item.id)}
            >
              {isActive && (
                <span data-glass-highlight="" className="lg-lens-highlight" aria-hidden="true" />
              )}
              <span className="wallet-tab-icon" aria-hidden="true">
                <Icon size={18} />
              </span>
              <span className="wallet-tab-copy">
                <span className="wallet-tab-label">{item.label}</span>
                <span className="wallet-tab-sub">{item.description}</span>
              </span>
            </button>
          )
        })}
      </div>

      <div ref={tabMotionRef} className="stack-col">
        {activeTab === 'tagihan' ? (
          <BillsSection />
        ) : activeTab === 'cicilan' ? (
          <InstallmentsSection />
        ) : activeTab === 'target' ? (
          <GoalsSection />
        ) : (
          <>
          <section className="glass-card card-pad strip-bar auth-stagger-1" aria-label="Ringkasan dan kontrol dompet">
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <span style={{ fontSize: 12.5, color: 'var(--text-muted)', fontWeight: 500 }}>
              Total Saldo Dompet Aktif
            </span>
            <span className="pill-badge tabular">
              <AnimatedNumber value={activeWallets.length} format={(n) => `${n} dompet aktif`} />
            </span>
          </div>
          <div className="tabular" style={{ fontSize: 25, fontWeight: 700, marginTop: 4, letterSpacing: '-0.025em' }}>
            <AnimatedNumber value={totalBalance} />
          </div>
        </div>

        <div className="strip-actions">
          <button
            type="button"
            className={`chip-btn ${includeArchived ? 'active' : ''}`}
            onClick={() => setIncludeArchived((v) => !v)}
          >
            {includeArchived ? 'Menampilkan terarsip' : 'Tampilkan dompet terarsip'}
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              setEditingWallet(null)
              setModalOpen(true)
            }}
          >
            <Plus size={16} aria-hidden="true" />
            Tambah Dompet
          </button>
        </div>
      </section>

      {actionError && (
        <div className="error-box" role="alert">
          {actionError}
        </div>
      )}

      {walletsState.loading && !walletsState.data ? (
        <StateLoadingCard message="Memuat daftar dompet..." minHeight={180} />
      ) : walletsState.error ? (
        <StateErrorCard message={walletsState.error} onRetry={walletsState.reload} />
      ) : wallets.length === 0 ? (
        <StateEmptyCard
          title="Belum ada dompet"
          description="Tambahkan dompet pertamamu untuk mulai mencatat arus kas."
          action={
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => {
                setEditingWallet(null)
                setModalOpen(true)
              }}
            >
              <Plus size={15} aria-hidden="true" />
              Tambah Dompet
            </button>
          }
        />
      ) : (
        <div className="wallets-grid cascade-list">
          {wallets.map((wallet) => {
            const color = sanitizeHexColor(wallet.colorHex)
            return (
              <article
                key={wallet.id}
                className={`glass-card card-pad${wallet.isArchived ? ' is-archived' : ''}`}
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 14,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <div
                    className="tx-icon"
                    style={{
                      width: 44,
                      height: 44,
                      borderRadius: 13,
                      background: `${color}22`,
                      color,
                    }}
                  >
                    <IconGlyph name={wallet.iconName} size={20} />
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <strong
                        style={{
                          fontSize: 15,
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {wallet.name}
                      </strong>
                      {wallet.isArchived && <span className="pill-badge">Diarsipkan</span>}
                    </div>
                    <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
                      {WALLET_TYPE_LABELS[wallet.type]}
                    </div>
                  </div>
                </div>

                <div>
                  <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>Saldo saat ini</div>
                  <div className="tabular" style={{ fontSize: 21, fontWeight: 700, marginTop: 2 }}>
                    <AnimatedNumber value={wallet.currentBalance} />
                  </div>
                  <div className="tabular" style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 4 }}>
                    Saldo awal: {formatCurrency(wallet.initialBalance)}
                  </div>
                </div>

                <div style={{ display: 'flex', gap: 8, marginTop: 'auto' }}>
                  <button
                    type="button"
                    className="btn btn-sm"
                    style={{ flex: 1 }}
                    disabled={busyId === wallet.id}
                    onClick={() => {
                      setEditingWallet(wallet)
                      setModalOpen(true)
                    }}
                  >
                    <Pencil size={14} aria-hidden="true" />
                    Ubah
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={busyId === wallet.id}
                    onClick={() => {
                      if (wallet.isArchived) {
                        void applyArchiveToggle(wallet, false)
                      } else {
                        setArchiveTarget(wallet)
                      }
                    }}
                  >
                    {wallet.isArchived ? (
                      <>
                        <ArchiveRestore size={14} aria-hidden="true" />
                        Aktifkan
                      </>
                    ) : (
                      <>
                        <Archive size={14} aria-hidden="true" />
                        Arsipkan
                      </>
                    )}
                  </button>
                </div>
              </article>
            )
          })}
        </div>
      )}

      <WalletFormModal
        open={modalOpen}
        existing={editingWallet}
        onClose={() => {
          setModalOpen(false)
          setEditingWallet(null)
        }}
        onSaved={triggerRefresh}
      />

      {archiveTarget && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="archive-wallet-title"
          onClick={() => !busyId && setArchiveTarget(null)}
        >
          <div
            ref={archivePanelRef}
            tabIndex={-1}
            className="modal-panel"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 id="archive-wallet-title" className="modal-title">
              Arsipkan dompet?
            </h3>
            <p style={{ margin: 0, fontSize: 14, color: 'var(--text-muted)', lineHeight: 1.5 }}>
              Dompet &ldquo;{archiveTarget.name}&rdquo; akan disembunyikan dari pencatatan baru,
              namun riwayat transaksi lamanya tetap tersimpan.
            </p>
            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
              <button
                type="button"
                className="btn"
                onClick={() => setArchiveTarget(null)}
              >
                Batal
              </button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={busyId === archiveTarget.id}
                onClick={() => applyArchiveToggle(archiveTarget, true)}
              >
                {busyId === archiveTarget.id ? 'Mengarsipkan...' : 'Arsipkan'}
              </button>
            </div>
          </div>
        </div>
      )}
        </>
      )}
      </div>
    </div>
  )
}
