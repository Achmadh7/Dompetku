import { CalendarClock, CheckCircle2, Plus, Trash2, Wallet as WalletIcon, X } from 'lucide-react'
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
  parseCurrencyInput,
} from '../lib/formatters'
import { sanitizeHexColor } from '../lib/iconMap'
import { getActiveUserTimezone, getDatePartsInTimezone } from '../lib/timezone'
import { fetchBills } from '../services/billService'
import { fetchCategories } from '../services/categoryService'
import {
  createInstallment,
  deleteInstallment,
  fetchInstallments,
  payInstallment,
} from '../services/installmentService'
import { syncDeviceReminderNotifications } from '../services/reminderService'
import { showToast } from '../services/toastService'
import { fetchWallets } from '../services/walletService'
import {
  DompetkuError,
  type Category,
  type InstallmentFrequency,
  type InstallmentItem,
  type Wallet,
} from '../types/dompetku'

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

function getDueBadgeMeta(item: InstallmentItem): {
  label: string
  statusClass: 'safe' | 'warning' | 'exceeded'
} {
  if (item.status === 'completed') {
    return { label: 'Lunas', statusClass: 'safe' }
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
  return { label: `Jatuh tempo ${formatShortDate(item.nextDueDate)}`, statusClass: 'safe' }
}

function pickDefaultCategory(categories: Category[]): string {
  const match = categories.find((c) => /cicilan|kredit|tagihan|utilitas/i.test(c.name))
  return (match ?? categories[0])?.id ?? ''
}

function refreshDeviceRemindersBestEffort(): void {
  void Promise.all([
    fetchBills().catch(() => []),
    fetchInstallments().catch(() => []),
  ])
    .then(([bills, installments]) => syncDeviceReminderNotifications({ bills, installments }))
    .catch(() => undefined)
}

export function InstallmentsSection() {
  const { refreshNonce, triggerRefresh } = useDompetku()
  const isOnline = useOnlineStatus()

  const [showCompleted, setShowCompleted] = useState(false)
  const [createOpen, setCreateOpen] = useState(false)
  const [payTarget, setPayTarget] = useState<InstallmentItem | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<InstallmentItem | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [modalError, setModalError] = useState<string | null>(null)

  const [title, setTitle] = useState('')
  const [amountText, setAmountText] = useState('')
  const [totalTenorText, setTotalTenorText] = useState('12')
  const [paidCountText, setPaidCountText] = useState('0')
  const [frequency, setFrequency] = useState<InstallmentFrequency>('monthly')
  const [nextDueDateText, setNextDueDateText] = useState(() => toDateInputValue(new Date()))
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
      const [installments, wallets, categories] = await Promise.all([
        fetchInstallments(),
        fetchWallets(false),
        fetchCategories(false),
      ])
      return {
        installments,
        wallets,
        expenseCategories: categories.filter((c) => c.type === 'expense'),
      }
    },
    [refreshNonce],
  )

  const installments = state.data?.installments ?? []
  const wallets = state.data?.wallets ?? []
  const expenseCategories = state.data?.expenseCategories ?? []

  const walletById = new Map<string, Wallet>(wallets.map((w) => [w.id, w]))
  const categoryById = new Map<string, Category>(expenseCategories.map((c) => [c.id, c]))

  const activeItems = installments.filter((item) => item.status === 'active')
  const visibleItems = showCompleted ? installments : activeItems
  const totalRemaining = activeItems.reduce((sum, item) => sum + item.remainingAmount, 0)

  useEffect(() => {
    const anyModalOpen = createOpen || Boolean(payTarget) || Boolean(deleteTarget)
    if (!anyModalOpen) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || submitting) return
      setCreateOpen(false)
      setPayTarget(null)
      setDeleteTarget(null)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [createOpen, payTarget, deleteTarget, submitting])

  const openCreateModal = () => {
    setTitle('')
    setAmountText('')
    setTotalTenorText('12')
    setPaidCountText('0')
    setFrequency('monthly')
    setNextDueDateText(toDateInputValue(new Date()))
    setWalletId(wallets[0]?.id ?? '')
    setCategoryId(pickDefaultCategory(expenseCategories))
    setNote('')
    setModalError(null)
    setCreateOpen(true)
  }

  const openPayModal = (item: InstallmentItem) => {
    setPayTarget(item)
    setPayAmountText(formatCurrency(item.installmentAmount, { withPrefix: false }))
    setPayWalletId(walletById.has(item.walletId) ? item.walletId : (wallets[0]?.id ?? ''))
    setPayCategoryId(
      categoryById.has(item.categoryId)
        ? item.categoryId
        : pickDefaultCategory(expenseCategories),
    )
    setPayDateText(toDateInputValue(new Date()))
    setPayNote(`Cicilan ${item.paidCount + 1}/${item.totalTenor} - ${item.title}`.slice(0, 200))
    setModalError(null)
  }

  const handleCreateSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (!isOnline) {
      setModalError('Sambungkan internet untuk menambahkan cicilan.')
      return
    }

    const trimmedTitle = title.trim()
    const amount = parseCurrencyInput(amountText)
    const totalTenor = Number.parseInt(totalTenorText, 10)
    const paidCount = Number.parseInt(paidCountText || '0', 10)
    const nextDueDate = parseDateInputMidday(nextDueDateText)

    if (!trimmedTitle) {
      setModalError('Nama cicilan wajib diisi.')
      return
    }
    if (!amount || amount <= 0) {
      setModalError('Nominal per cicilan harus lebih dari 0.')
      return
    }
    if (!Number.isInteger(totalTenor) || totalTenor < 1) {
      setModalError('Total tenor minimal 1 kali.')
      return
    }
    if (!Number.isInteger(paidCount) || paidCount < 0 || paidCount >= totalTenor) {
      setModalError('Cicilan terbayar harus antara 0 dan kurang dari total tenor.')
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
    if (!nextDueDate) {
      setModalError('Tanggal jatuh tempo tidak valid.')
      return
    }

    setSubmitting(true)
    setModalError(null)
    try {
      await createInstallment({
        title: trimmedTitle,
        installmentAmount: amount,
        totalTenor,
        paidCount,
        frequency,
        walletId,
        categoryId,
        nextDueDate,
        note: note.trim() || null,
      })
      setCreateOpen(false)
      triggerRefresh()
      refreshDeviceRemindersBestEffort()
      showToast({
        tone: 'success',
        title: 'Cicilan ditambahkan',
        description: `${trimmedTitle} (${formatCurrency(amount)} / ${frequency === 'weekly' ? 'minggu' : 'bulan'})`,
      })
    } catch (err) {
      const msg = err instanceof DompetkuError ? err.message : 'Gagal menyimpan cicilan.'
      setModalError(msg)
      showToast({ tone: 'error', title: 'Gagal menyimpan cicilan', description: msg })
    } finally {
      setSubmitting(false)
    }
  }

  const handlePaySubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (!payTarget) return
    if (!isOnline) {
      setModalError('Sambungkan internet untuk mencatat pembayaran cicilan.')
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
      const updated = await payInstallment({
        installmentId: payTarget.id,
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
        title: updated.status === 'completed' ? 'Cicilan lunas!' : 'Pembayaran cicilan tercatat',
        description:
          updated.status === 'completed'
            ? `${updated.title} selesai (${updated.totalTenor}/${updated.totalTenor}).`
            : `${updated.title} (${updated.paidCount}/${updated.totalTenor}), sisa ${updated.remainingCount}x lagi.`,
      })
    } catch (err) {
      const msg = err instanceof DompetkuError ? err.message : 'Gagal mencatat pembayaran.'
      setModalError(msg)
      showToast({ tone: 'error', title: 'Gagal membayar cicilan', description: msg })
    } finally {
      setSubmitting(false)
    }
  }

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return
    if (!isOnline) {
      showToast({
        tone: 'error',
        title: 'Gagal menghapus cicilan',
        description: 'Sambungkan internet untuk menghapus cicilan.',
      })
      return
    }

    setSubmitting(true)
    try {
      await deleteInstallment(deleteTarget.id)
      const removedTitle = deleteTarget.title
      setDeleteTarget(null)
      triggerRefresh()
      refreshDeviceRemindersBestEffort()
      showToast({
        tone: 'info',
        title: `Cicilan ${removedTitle} dihapus`,
        description: 'Transaksi cicilan yang sudah terbayar tetap tersimpan di riwayat.',
      })
    } catch (err) {
      const msg = err instanceof DompetkuError ? err.message : 'Gagal menghapus cicilan.'
      showToast({ tone: 'error', title: 'Gagal menghapus cicilan', description: msg })
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="stack-col">
      <section className="glass-card card-pad strip-bar auth-stagger-1" aria-label="Ringkasan cicilan">
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <span style={{ fontSize: 12.5, color: 'var(--text-muted)', fontWeight: 500 }}>
              Total Sisa Kewajiban Cicilan
            </span>
            <span className="pill-badge tabular">
              <AnimatedNumber value={activeItems.length} format={(n) => `${n} cicilan aktif`} />
            </span>
          </div>
          <div className="tabular" style={{ fontSize: 25, fontWeight: 700, marginTop: 4, letterSpacing: '-0.025em' }}>
            <AnimatedNumber value={totalRemaining} />
          </div>
        </div>

        <div className="strip-actions">
          <button
            type="button"
            className={`chip-btn ${showCompleted ? 'active' : ''}`}
            onClick={() => setShowCompleted((v) => !v)}
          >
            {showCompleted ? 'Menampilkan yang lunas' : 'Tampilkan yang lunas'}
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={wallets.length === 0 || expenseCategories.length === 0}
            onClick={openCreateModal}
          >
            <Plus size={16} aria-hidden="true" />
            Tambah Cicilan
          </button>
        </div>
      </section>

      {state.loading && !state.data ? (
        <StateLoadingCard message="Memuat daftar cicilan..." minHeight={180} />
      ) : state.error ? (
        <StateErrorCard message={state.error} onRetry={state.reload} />
      ) : visibleItems.length === 0 ? (
        <StateEmptyCard
          title={
            installments.length === 0
              ? 'Belum ada cicilan tercatat'
              : 'Semua cicilan sudah lunas'
          }
          description={
            installments.length === 0
              ? 'Catat cicilan motor, KPR, gadget, atau angsuran bertenor agar sisa tenor terpantau dan diingatkan H-1.'
              : 'Aktifkan filter di atas jika ingin melihat riwayat cicilan yang sudah lunas.'
          }
          action={
            installments.length === 0 ? (
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={wallets.length === 0 || expenseCategories.length === 0}
                onClick={openCreateModal}
              >
                <Plus size={15} aria-hidden="true" />
                Tambah Cicilan Pertama
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className="wallets-grid cascade-list">
          {visibleItems.map((item) => {
            const wallet = walletById.get(item.walletId)
            const category = categoryById.get(item.categoryId)
            const dueMeta = getDueBadgeMeta(item)
            const progressRatio = Math.min(
              1,
              Math.max(0, item.paidCount / Math.max(1, item.totalTenor)),
            )
            const color = sanitizeHexColor(category?.colorHex)

            return (
              <article
                key={item.id}
                className="glass-card card-pad"
                style={{
                  opacity: item.status === 'completed' ? 0.72 : 1,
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
                    <IconGlyph name={category?.iconName ?? 'credit-card'} size={18} />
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
                    <div style={{ fontSize: 12, color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      <span>{item.frequency === 'weekly' ? 'Mingguan' : 'Bulanan'}</span>
                      <span>&bull;</span>
                      <span>{wallet?.name ?? 'Dompet'}</span>
                    </div>
                  </div>
                  <span className={`budget-status-pill ${dueMeta.statusClass}`}>
                    {dueMeta.label}
                  </span>
                </div>

                <div>
                  <div
                    className="tabular"
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'baseline',
                      gap: 8,
                      marginBottom: 6,
                    }}
                  >
                    <strong style={{ fontSize: 18 }}>
                      {formatCurrency(item.installmentAmount)}
                    </strong>
                    <span style={{ fontSize: 12.5, color: 'var(--text-muted)', fontWeight: 600 }}>
                      {item.paidCount}/{item.totalTenor} lunas
                    </span>
                  </div>

                  <div className="budget-bar-track" aria-hidden="true">
                    <div
                      className="budget-bar-fill safe"
                      style={{ transform: `scaleX(${progressRatio})` }}
                    />
                  </div>

                  <div
                    className="tabular"
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      marginTop: 6,
                      fontSize: 12,
                      color: 'var(--text-muted)',
                    }}
                  >
                    <span>
                      {item.remainingCount > 0
                        ? `Sisa ${item.remainingCount}x (${formatCurrency(item.remainingAmount)})`
                        : 'Seluruh tenor selesai'}
                    </span>
                    {category && <span>{category.name}</span>}
                  </div>
                  {item.note && (
                    <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 6 }}>
                      {item.note}
                    </div>
                  )}
                </div>

                <div style={{ display: 'flex', gap: 8, marginTop: 'auto' }}>
                  {item.status === 'active' && (
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      style={{ flex: 1 }}
                      onClick={() => openPayModal(item)}
                    >
                      <CheckCircle2 size={14} aria-hidden="true" />
                      Bayar Cicilan
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn btn-sm"
                    aria-label={`Hapus cicilan ${item.title}`}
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

      {createOpen && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="create-installment-title"
          onClick={() => !submitting && setCreateOpen(false)}
        >
          <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2 id="create-installment-title" className="modal-title">
                Tambah Cicilan
              </h2>
              <button
                type="button"
                className="icon-btn"
                aria-label="Tutup"
                disabled={submitting}
                onClick={() => setCreateOpen(false)}
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleCreateSubmit} className="stack-col">
              <label className="field">
                <span className="field-label">Nama cicilan</span>
                <input
                  type="text"
                  className="input"
                  maxLength={80}
                  placeholder="Contoh: Cicilan Motor, KPR, PayLater"
                  value={title}
                  disabled={submitting}
                  onChange={(e) => setTitle(e.target.value)}
                  autoFocus
                />
              </label>

              <div className="form-grid-2">
                <label className="field">
                  <span className="field-label">Nominal per cicilan</span>
                  <input
                    type="text"
                    inputMode="numeric"
                    className="input tabular"
                    placeholder="Contoh: 1.250.000"
                    value={amountText}
                    disabled={submitting}
                    onChange={(e) => setAmountText(formatRupiahInput(e.target.value))}
                  />
                </label>

                <label className="field">
                  <span className="field-label">Frekuensi</span>
                  <select
                    className="select"
                    value={frequency}
                    disabled={submitting}
                    onChange={(e) => setFrequency(e.target.value as InstallmentFrequency)}
                  >
                    <option value="monthly">Bulanan</option>
                    <option value="weekly">Mingguan</option>
                  </select>
                </label>
              </div>

              <div className="form-grid-2">
                <label className="field">
                  <span className="field-label">Total tenor (kali)</span>
                  <input
                    type="number"
                    min={1}
                    max={360}
                    className="input tabular"
                    value={totalTenorText}
                    disabled={submitting}
                    onChange={(e) => setTotalTenorText(e.target.value)}
                  />
                </label>

                <label className="field">
                  <span className="field-label">Sudah terbayar sebelumnya</span>
                  <input
                    type="number"
                    min={0}
                    max={359}
                    className="input tabular"
                    value={paidCountText}
                    disabled={submitting}
                    onChange={(e) => setPaidCountText(e.target.value)}
                  />
                </label>
              </div>

              <div className="form-grid-2">
                <label className="field">
                  <span className="field-label">Jatuh tempo berikutnya</span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <CalendarClock size={16} style={{ color: 'var(--text-muted)', flexShrink: 0 }} aria-hidden="true" />
                    <input
                      type="date"
                      className="input"
                      value={nextDueDateText}
                      disabled={submitting}
                      onChange={(e) => setNextDueDateText(e.target.value)}
                    />
                  </div>
                </label>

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
              </div>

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

              <label className="field">
                <span className="field-label">Catatan (opsional)</span>
                <input
                  type="text"
                  className="input"
                  maxLength={200}
                  placeholder="Nomor kontrak, autodebit, atau catatan tambahan"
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
                  onClick={() => setCreateOpen(false)}
                >
                  Batal
                </button>
                <button type="submit" className="btn btn-primary" disabled={submitting}>
                  {submitting ? 'Menyimpan...' : 'Simpan Cicilan'}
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
          aria-labelledby="pay-installment-title"
          onClick={() => !submitting && setPayTarget(null)}
        >
          <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2 id="pay-installment-title" className="modal-title">
                Bayar Cicilan {payTarget.paidCount + 1}/{payTarget.totalTenor}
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
                Pembayaran untuk <strong>{payTarget.title}</strong> akan langsung tercatat sebagai
                transaksi pengeluaran dan memperbarui progres tenor.
              </p>

              <div className="form-grid-2">
                <label className="field">
                  <span className="field-label">Nominal bayar</span>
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
                  <span className="field-label">Tanggal bayar</span>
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
          aria-labelledby="delete-installment-title"
          onClick={() => !submitting && setDeleteTarget(null)}
        >
          <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
            <h3 id="delete-installment-title" className="modal-title">
              Hapus cicilan?
            </h3>
            <p style={{ margin: 0, fontSize: 14, color: 'var(--text-muted)', lineHeight: 1.5 }}>
              Jadwal cicilan &ldquo;{deleteTarget.title}&rdquo; dan pengingat jatuh temponya akan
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
