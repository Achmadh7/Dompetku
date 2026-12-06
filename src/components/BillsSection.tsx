import { CalendarClock, CheckCircle2, Pencil, Plus, Trash2, Wallet as WalletIcon, X } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { AnimatedNumber } from './AnimatedNumber'
import { IconGlyph } from './IconGlyph'
import { StateEmptyCard, StateErrorCard, StateLoadingCard } from './StateViews'
import { useAsyncData } from '../hooks/useAsyncData'
import { useDompetku } from '../hooks/useDompetkuData'
import { useOnlineStatus } from '../hooks/useOnlineStatus'
import {
  formatCurrency,
  formatRupiahInput,
  formatShortDate,
  formatShortPeriodLabel,
  getCurrentMonthPeriod,
  parseCurrencyInput,
} from '../lib/formatters'
import { sanitizeHexColor } from '../lib/iconMap'
import { formatPeriodKey, getActiveUserTimezone, getDatePartsInTimezone } from '../lib/timezone'
import { createBill, deleteBill, fetchBills, payBill, updateBill } from '../services/billService'
import { fetchCategories } from '../services/categoryService'
import { fetchInstallments } from '../services/installmentService'
import { syncDeviceReminderNotifications } from '../services/reminderService'
import { showToast } from '../services/toastService'
import { fetchWallets } from '../services/walletService'
import { DompetkuError, type BillItem, type Category, type Wallet } from '../types/dompetku'

function toDateInputValue(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  const parts = getDatePartsInTimezone(date, getActiveUserTimezone())
  return `${parts.year}-${pad(parts.month)}-${pad(parts.day)}`
}

function parseDateInputMidday(raw: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) return null
  const parsed = new Date(`${raw}T12:00:00`)
  return Number.isNaN(parsed.getTime()) ? null : parsed
}

function getBillBadgeMeta(
  item: BillItem,
  currentPeriodKey: string,
  currentMonthShort: string,
): {
  label: string
  statusClass: 'safe' | 'warning' | 'exceeded'
} {
  if (!item.isActive) {
    return { label: 'Nonaktif', statusClass: 'warning' }
  }
  if (item.lastPaidPeriod === currentPeriodKey) {
    return { label: `Lunas ${currentMonthShort}`, statusClass: 'safe' }
  }
  const tz = getActiveUserTimezone()
  const dueParts = getDatePartsInTimezone(item.nextDueDate, tz)
  const todayParts = getDatePartsInTimezone(new Date(), tz)
  const dueUtc = Date.UTC(dueParts.year, dueParts.month - 1, dueParts.day)
  const todayUtc = Date.UTC(todayParts.year, todayParts.month - 1, todayParts.day)
  const diffDays = Math.round((dueUtc - todayUtc) / 86_400_000)

  if (diffDays < 0) {
    return { label: `Terlewat ${Math.abs(diffDays)} hr`, statusClass: 'exceeded' }
  }
  if (diffDays === 0) {
    return { label: 'Jatuh tempo hari ini', statusClass: 'warning' }
  }
  if (diffDays === 1) {
    return { label: 'Jatuh tempo besok', statusClass: 'warning' }
  }
  return { label: `Tgl ${item.dueDay}`, statusClass: 'safe' }
}

function pickDefaultCategory(categories: Category[]): string {
  const bill = categories.find((c) => /tagihan|listrik|air|internet|utilitas/i.test(c.name))
  return (bill ?? categories[0])?.id ?? ''
}

function refreshDeviceRemindersBestEffort(): void {
  void Promise.all([
    fetchBills().catch(() => []),
    fetchInstallments().catch(() => []),
  ])
    .then(([bills, installments]) => syncDeviceReminderNotifications({ bills, installments }))
    .catch(() => undefined)
}

export function BillsSection() {
  const { refreshNonce, triggerRefresh } = useDompetku()
  const isOnline = useOnlineStatus()

  const [unpaidOnly, setUnpaidOnly] = useState(false)
  const [formOpen, setFormOpen] = useState(false)
  const [editingBill, setEditingBill] = useState<BillItem | null>(null)
  const [payTarget, setPayTarget] = useState<BillItem | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<BillItem | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [modalError, setModalError] = useState<string | null>(null)

  const [title, setTitle] = useState('')
  const [amountText, setAmountText] = useState('')
  const [dueDayText, setDueDayText] = useState('10')
  const [paidThisMonth, setPaidThisMonth] = useState(false)
  const [isActive, setIsActive] = useState(true)
  const [walletId, setWalletId] = useState('')
  const [categoryId, setCategoryId] = useState('')
  const [note, setNote] = useState('')

  const [payAmountText, setPayAmountText] = useState('')
  const [payWalletId, setPayWalletId] = useState('')
  const [payCategoryId, setPayCategoryId] = useState('')
  const [payDateText, setPayDateText] = useState(() => toDateInputValue(new Date()))
  const [payNote, setPayNote] = useState('')

  const state = useAsyncData(
    async () => {
      const [bills, wallets, categories] = await Promise.all([
        fetchBills(),
        fetchWallets(false),
        fetchCategories(false),
      ])
      return {
        bills,
        wallets,
        expenseCategories: categories.filter((c) => c.type === 'expense'),
      }
    },
    [refreshNonce],
  )

  const bills = state.data?.bills ?? []
  const wallets = state.data?.wallets ?? []
  const expenseCategories = state.data?.expenseCategories ?? []

  const walletById = new Map<string, Wallet>(wallets.map((w) => [w.id, w]))
  const categoryById = new Map<string, Category>(expenseCategories.map((c) => [c.id, c]))

  const currentPeriod = getCurrentMonthPeriod()
  const currentPeriodKey = formatPeriodKey(currentPeriod)
  const currentMonthShort = formatShortPeriodLabel(currentPeriod)

  const activeBills = bills.filter((item) => item.isActive)
  const paidThisMonthCount = activeBills.filter(
    (item) => item.lastPaidPeriod === currentPeriodKey,
  ).length
  const totalMonthlyEstimate = activeBills.reduce((sum, item) => sum + item.amount, 0)
  const visibleBills = unpaidOnly
    ? activeBills.filter((item) => item.lastPaidPeriod !== currentPeriodKey)
    : bills

  useEffect(() => {
    const anyModalOpen = formOpen || Boolean(payTarget) || Boolean(deleteTarget)
    if (!anyModalOpen) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || submitting) return
      setFormOpen(false)
      setPayTarget(null)
      setDeleteTarget(null)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [formOpen, payTarget, deleteTarget, submitting])

  const openCreateModal = () => {
    setEditingBill(null)
    setTitle('')
    setAmountText('')
    setDueDayText('10')
    setPaidThisMonth(false)
    setIsActive(true)
    setWalletId(wallets[0]?.id ?? '')
    setCategoryId(pickDefaultCategory(expenseCategories))
    setNote('')
    setModalError(null)
    setFormOpen(true)
  }

  const openEditModal = (item: BillItem) => {
    setEditingBill(item)
    setTitle(item.title)
    setAmountText(formatCurrency(item.amount, { withPrefix: false }))
    setDueDayText(String(item.dueDay))
    setPaidThisMonth(item.lastPaidPeriod === currentPeriodKey)
    setIsActive(item.isActive)
    setWalletId(walletById.has(item.walletId) ? item.walletId : (wallets[0]?.id ?? ''))
    setCategoryId(
      categoryById.has(item.categoryId) ? item.categoryId : pickDefaultCategory(expenseCategories),
    )
    setNote(item.note ?? '')
    setModalError(null)
    setFormOpen(true)
  }

  const openPayModal = (item: BillItem) => {
    setPayTarget(item)
    setPayAmountText(formatCurrency(item.amount, { withPrefix: false }))
    setPayWalletId(walletById.has(item.walletId) ? item.walletId : (wallets[0]?.id ?? ''))
    setPayCategoryId(
      categoryById.has(item.categoryId) ? item.categoryId : pickDefaultCategory(expenseCategories),
    )
    setPayDateText(toDateInputValue(new Date()))
    setPayNote(`Tagihan ${item.title}`.slice(0, 200))
    setModalError(null)
  }

  const handleSaveSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (!isOnline) {
      setModalError('Sambungkan internet untuk menyimpan tagihan.')
      return
    }

    const trimmedTitle = title.trim()
    const amount = parseCurrencyInput(amountText)
    const dueDay = Number.parseInt(dueDayText, 10)

    if (!trimmedTitle) {
      setModalError('Nama tagihan wajib diisi.')
      return
    }
    if (!amount || amount <= 0) {
      setModalError('Nominal tagihan harus lebih dari 0.')
      return
    }
    if (!Number.isInteger(dueDay) || dueDay < 1 || dueDay > 31) {
      setModalError('Tanggal jatuh tempo harus antara tanggal 1 sampai 31.')
      return
    }
    if (!walletId) {
      setModalError('Pilih dompet sumber pembayaran.')
      return
    }
    if (!categoryId) {
      setModalError('Pilih kategori pengeluaran.')
      return
    }

    setSubmitting(true)
    setModalError(null)
    try {
      if (editingBill) {
        await updateBill(editingBill.id, {
          title: trimmedTitle,
          amount,
          dueDay,
          walletId,
          categoryId,
          isActive,
          note: note.trim() || null,
        })
      } else {
        await createBill({
          title: trimmedTitle,
          amount,
          dueDay,
          walletId,
          categoryId,
          paidThisMonth,
          isActive: true,
          note: note.trim() || null,
        })
      }
      setFormOpen(false)
      triggerRefresh()
      refreshDeviceRemindersBestEffort()
      showToast({
        tone: 'success',
        title: editingBill ? 'Tagihan diperbarui' : 'Tagihan ditambahkan',
        description: `${trimmedTitle} (${formatCurrency(amount)} · tiap tgl ${dueDay})`,
      })
    } catch (err) {
      const msg = err instanceof DompetkuError ? err.message : 'Gagal menyimpan tagihan.'
      setModalError(msg)
      showToast({ tone: 'error', title: 'Gagal menyimpan tagihan', description: msg })
    } finally {
      setSubmitting(false)
    }
  }

  const handlePaySubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (!payTarget) return
    if (!isOnline) {
      setModalError('Sambungkan internet untuk mencatat pembayaran tagihan.')
      return
    }

    const amount = parseCurrencyInput(payAmountText)
    const payDate = parseDateInputMidday(payDateText)

    if (!amount || amount <= 0) {
      setModalError('Nominal pembayaran harus lebih dari 0.')
      return
    }
    if (!payWalletId) {
      setModalError('Pilih dompet pembayaran.')
      return
    }
    if (!payCategoryId) {
      setModalError('Pilih kategori pengeluaran.')
      return
    }
    if (!payDate) {
      setModalError('Tanggal pembayaran tidak valid.')
      return
    }

    setSubmitting(true)
    setModalError(null)
    try {
      const updated = await payBill({
        billId: payTarget.id,
        amount,
        walletId: payWalletId,
        categoryId: payCategoryId,
        date: payDate,
        note: payNote.trim() || undefined,
      })
      setPayTarget(null)
      triggerRefresh()
      refreshDeviceRemindersBestEffort()
      showToast({
        tone: 'success',
        title: `Tagihan ${updated.title} dibayar`,
        description: `Tercatat tgl ${formatShortDate(payDate)} · Jatuh tempo berikutnya ${formatShortDate(updated.nextDueDate)}.`,
      })
    } catch (err) {
      const msg = err instanceof DompetkuError ? err.message : 'Gagal mencatat pembayaran.'
      setModalError(msg)
      showToast({ tone: 'error', title: 'Gagal membayar tagihan', description: msg })
    } finally {
      setSubmitting(false)
    }
  }

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return
    if (!isOnline) {
      showToast({
        tone: 'error',
        title: 'Gagal menghapus tagihan',
        description: 'Sambungkan internet untuk menghapus tagihan.',
      })
      return
    }

    setSubmitting(true)
    try {
      await deleteBill(deleteTarget.id)
      const removedTitle = deleteTarget.title
      setDeleteTarget(null)
      triggerRefresh()
      refreshDeviceRemindersBestEffort()
      showToast({
        tone: 'info',
        title: `Tagihan ${removedTitle} dihapus`,
        description: 'Riwayat pembayaran yang sudah tercatat tetap aman di beranda.',
      })
    } catch (err) {
      const msg = err instanceof DompetkuError ? err.message : 'Gagal menghapus tagihan.'
      showToast({ tone: 'error', title: 'Gagal menghapus tagihan', description: msg })
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="stack-col">
      <section className="glass-card card-pad strip-bar auth-stagger-1" aria-label="Ringkasan tagihan bulanan">
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <span style={{ fontSize: 12.5, color: 'var(--text-muted)', fontWeight: 500 }}>
              Total Estimasi Tagihan / Bulan
            </span>
            <span className="pill-badge tabular">
              <AnimatedNumber value={activeBills.length} format={(n) => `${n} tagihan aktif`} />
            </span>
            {activeBills.length > 0 && (
              <span className="pill-badge tabular">
                {paidThisMonthCount}/{activeBills.length} lunas {currentMonthShort}
              </span>
            )}
          </div>
          <div className="tabular" style={{ fontSize: 25, fontWeight: 700, marginTop: 4, letterSpacing: '-0.025em' }}>
            <AnimatedNumber value={totalMonthlyEstimate} />
          </div>
        </div>

        <div className="strip-actions">
          <button
            type="button"
            className={`chip-btn ${unpaidOnly ? 'active' : ''}`}
            onClick={() => setUnpaidOnly((v) => !v)}
          >
            {unpaidOnly ? 'Menampilkan belum lunas' : 'Filter belum lunas'}
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={wallets.length === 0 || expenseCategories.length === 0}
            onClick={openCreateModal}
          >
            <Plus size={16} aria-hidden="true" />
            Tambah Tagihan
          </button>
        </div>
      </section>

      {state.loading && !state.data ? (
        <StateLoadingCard message="Memuat daftar tagihan bulanan..." minHeight={180} />
      ) : state.error ? (
        <StateErrorCard message={state.error} onRetry={state.reload} />
      ) : visibleBills.length === 0 ? (
        <StateEmptyCard
          title={
            bills.length === 0
              ? 'Belum ada tagihan bulanan tercatat'
              : 'Semua tagihan aktif bulan ini sudah lunas'
          }
          description={
            bills.length === 0
              ? 'Daftarkan tagihan bulanan seperti Listrik PLN, WiFi, Air PDAM, atau sewa agar tanggal bayarnya tercatat dan diingatkan H-1.'
              : 'Matikan filter di atas untuk melihat daftar semua tagihan bulanan Anda.'
          }
          action={
            bills.length === 0 ? (
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={wallets.length === 0 || expenseCategories.length === 0}
                onClick={openCreateModal}
              >
                <Plus size={15} aria-hidden="true" />
                Tambah Tagihan Pertama
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className="wallets-grid cascade-list">
          {visibleBills.map((item) => {
            const wallet = walletById.get(item.walletId)
            const category = categoryById.get(item.categoryId)
            const badge = getBillBadgeMeta(item, currentPeriodKey, currentMonthShort)
            const color = sanitizeHexColor(category?.colorHex)

            return (
              <article
                key={item.id}
                className="glass-card card-pad"
                style={{
                  opacity: item.isActive ? 1 : 0.68,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 14,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <div
                    className="tx-icon"
                    style={{
                      width: 42,
                      height: 42,
                      borderRadius: 12,
                      background: `${color}22`,
                      color,
                      flexShrink: 0,
                    }}
                  >
                    <IconGlyph name={category?.iconName ?? 'receipt_long'} size={18} />
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <strong
                      style={{
                        fontSize: 15,
                        display: 'block',
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {item.title}
                    </strong>
                    <div
                      style={{
                        fontSize: 12,
                        color: 'var(--text-muted)',
                        display: 'flex',
                        alignItems: 'center',
                        gap: 6,
                        flexWrap: 'wrap',
                      }}
                    >
                      <span>Setiap tgl {item.dueDay}</span>
                      <span>&bull;</span>
                      <span>{wallet?.name ?? 'Dompet'}</span>
                    </div>
                  </div>
                  <span className={`budget-status-pill ${badge.statusClass}`}>
                    {badge.label}
                  </span>
                </div>

                <div>
                  <div className="tabular" style={{ fontSize: 19, fontWeight: 700 }}>
                    {formatCurrency(item.amount)}
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 4 }}>
                    {item.lastPaidAt
                      ? `Terakhir dibayar tgl ${formatShortDate(item.lastPaidAt)}`
                      : 'Belum ada catatan pembayaran'}
                  </div>
                  {item.isActive && (
                    <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                      Jatuh tempo berikutnya: {formatShortDate(item.nextDueDate)}
                    </div>
                  )}
                  {item.note && (
                    <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 6 }}>
                      {item.note}
                    </div>
                  )}
                </div>

                <div style={{ display: 'flex', gap: 8, marginTop: 'auto', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    style={{ flex: 1 }}
                    onClick={() => openPayModal(item)}
                  >
                    <CheckCircle2 size={14} aria-hidden="true" />
                    Bayar
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    aria-label={`Ubah tagihan ${item.title}`}
                    onClick={() => openEditModal(item)}
                  >
                    <Pencil size={14} aria-hidden="true" />
                    Ubah
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    aria-label={`Hapus tagihan ${item.title}`}
                    onClick={() => setDeleteTarget(item)}
                  >
                    <Trash2 size={14} aria-hidden="true" />
                    Hapus
                  </button>
                </div>
              </article>
            )
          })}
        </div>
      )}

      {formOpen && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="bill-form-title"
          onClick={() => !submitting && setFormOpen(false)}
        >
          <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2 id="bill-form-title" className="modal-title">
                {editingBill ? 'Ubah Tagihan' : 'Tambah Tagihan'}
              </h2>
              <button
                type="button"
                className="icon-btn"
                aria-label="Tutup"
                disabled={submitting}
                onClick={() => setFormOpen(false)}
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSaveSubmit} className="stack-col">
              <label className="field">
                <span className="field-label">Nama tagihan</span>
                <input
                  type="text"
                  className="input"
                  maxLength={80}
                  placeholder="Contoh: Listrik PLN, WiFi IndiHome, PDAM"
                  value={title}
                  disabled={submitting}
                  onChange={(e) => setTitle(e.target.value)}
                  autoFocus
                />
              </label>

              <div className="form-grid-2">
                <label className="field">
                  <span className="field-label">Nominal tagihan (Rp)</span>
                  <input
                    type="text"
                    inputMode="numeric"
                    className="input tabular"
                    placeholder="Contoh: 350.000"
                    value={amountText}
                    disabled={submitting}
                    onChange={(e) => setAmountText(formatRupiahInput(e.target.value))}
                  />
                </label>

                <label className="field">
                  <span className="field-label">Dibayar setiap tanggal</span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <CalendarClock size={16} style={{ color: 'var(--text-muted)', flexShrink: 0 }} aria-hidden="true" />
                    <input
                      type="number"
                      min={1}
                      max={31}
                      className="input tabular"
                      value={dueDayText}
                      disabled={submitting}
                      onChange={(e) => setDueDayText(e.target.value)}
                    />
                  </div>
                </label>
              </div>

              <div className="form-grid-2">
                <label className="field">
                  <span className="field-label">Dompet sumber</span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <WalletIcon size={16} style={{ color: 'var(--text-muted)', flexShrink: 0 }} aria-hidden="true" />
                    <select
                      className="select"
                      value={walletId}
                      disabled={submitting}
                      onChange={(e) => setWalletId(e.target.value)}
                    >
                      {wallets.map((w) => (
                        <option key={w.id} value={w.id}>
                          {w.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </label>

                <label className="field">
                  <span className="field-label">Kategori pengeluaran</span>
                  <select
                    className="select"
                    value={categoryId}
                    disabled={submitting}
                    onChange={(e) => setCategoryId(e.target.value)}
                  >
                    {expenseCategories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              {!editingBill ? (
                <label style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer', fontSize: 13.5 }}>
                  <input
                    type="checkbox"
                    checked={paidThisMonth}
                    disabled={submitting}
                    onChange={(e) => setPaidThisMonth(e.target.checked)}
                  />
                  <span>Sudah dibayar bulan ini (mulai pengingat bulan depan)</span>
                </label>
              ) : (
                <label style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer', fontSize: 13.5 }}>
                  <input
                    type="checkbox"
                    checked={isActive}
                    disabled={submitting}
                    onChange={(e) => setIsActive(e.target.checked)}
                  />
                  <span>Tagihan aktif &amp; ikut pengingat H-1</span>
                </label>
              )}

              <label className="field">
                <span className="field-label">Catatan (opsional)</span>
                <input
                  type="text"
                  className="input"
                  maxLength={200}
                  placeholder="ID pelanggan atau catatan tambahan"
                  value={note}
                  disabled={submitting}
                  onChange={(e) => setNote(e.target.value)}
                />
              </label>

              {modalError && (
                <div className="error-box" role="alert">
                  {modalError}
                </div>
              )}

              <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
                <button
                  type="button"
                  className="btn"
                  disabled={submitting}
                  onClick={() => setFormOpen(false)}
                >
                  Batal
                </button>
                <button type="submit" className="btn btn-primary" disabled={submitting}>
                  {submitting ? 'Menyimpan...' : 'Simpan Tagihan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {payTarget && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pay-bill-title"
          onClick={() => !submitting && setPayTarget(null)}
        >
          <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2 id="pay-bill-title" className="modal-title">
                Catat Pembayaran Tagihan
              </h2>
              <button
                type="button"
                className="icon-btn"
                aria-label="Tutup"
                disabled={submitting}
                onClick={() => setPayTarget(null)}
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handlePaySubmit} className="stack-col">
              <p style={{ margin: 0, fontSize: 13.5, color: 'var(--text-muted)', lineHeight: 1.5 }}>
                Catat tanggal pembayaran untuk <strong>{payTarget.title}</strong> (rutin setiap
                tgl {payTarget.dueDay}). Transaksi pengeluaran otomatis masuk ke riwayat dan jadwal
                jatuh tempo dimajukan ke bulan berikutnya.
              </p>

              <div className="form-grid-2">
                <label className="field">
                  <span className="field-label">Nominal dibayar</span>
                  <input
                    type="text"
                    inputMode="numeric"
                    className="input tabular"
                    value={payAmountText}
                    disabled={submitting}
                    onChange={(e) => setPayAmountText(formatRupiahInput(e.target.value))}
                  />
                </label>

                <label className="field">
                  <span className="field-label">Dibayar pada tanggal</span>
                  <input
                    type="date"
                    className="input"
                    value={payDateText}
                    disabled={submitting}
                    onChange={(e) => setPayDateText(e.target.value)}
                  />
                </label>
              </div>

              <div className="form-grid-2">
                <label className="field">
                  <span className="field-label">Dompet</span>
                  <select
                    className="select"
                    value={payWalletId}
                    disabled={submitting}
                    onChange={(e) => setPayWalletId(e.target.value)}
                  >
                    {wallets.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="field">
                  <span className="field-label">Kategori</span>
                  <select
                    className="select"
                    value={payCategoryId}
                    disabled={submitting}
                    onChange={(e) => setPayCategoryId(e.target.value)}
                  >
                    {expenseCategories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <label className="field">
                <span className="field-label">Catatan transaksi</span>
                <input
                  type="text"
                  className="input"
                  maxLength={200}
                  value={payNote}
                  disabled={submitting}
                  onChange={(e) => setPayNote(e.target.value)}
                />
              </label>

              {modalError && (
                <div className="error-box" role="alert">
                  {modalError}
                </div>
              )}

              <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
                <button
                  type="button"
                  className="btn"
                  disabled={submitting}
                  onClick={() => setPayTarget(null)}
                >
                  Batal
                </button>
                <button type="submit" className="btn btn-primary" disabled={submitting}>
                  {submitting ? 'Memproses...' : 'Konfirmasi Bayar'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {deleteTarget && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-bill-title"
          onClick={() => !submitting && setDeleteTarget(null)}
        >
          <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
            <h3 id="delete-bill-title" className="modal-title">
              Hapus tagihan?
            </h3>
            <p style={{ margin: 0, fontSize: 14, color: 'var(--text-muted)', lineHeight: 1.5 }}>
              Daftar tagihan &ldquo;{deleteTarget.title}&rdquo; dan pengingat H-1 miliknya akan
              dihapus. Transaksi pembayaran yang sudah tercatat tetap aman di riwayat.
            </p>
            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
              <button
                type="button"
                className="btn"
                disabled={submitting}
                onClick={() => setDeleteTarget(null)}
              >
                Batal
              </button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={submitting}
                onClick={() => void handleConfirmDelete()}
              >
                {submitting ? 'Menghapus...' : 'Hapus'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
