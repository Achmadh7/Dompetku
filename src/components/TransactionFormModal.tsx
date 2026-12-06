import { AlertTriangle, Trash2, X } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { useDompetku } from '../hooks/useDompetkuData'
import { useOnlineStatus } from '../hooks/useOnlineStatus'
import {
  formatCurrency,
  formatRupiahInput,
  getCurrentMonthPeriod,
  parseCurrencyInput,
  toDateTimeLocalValue,
} from '../lib/formatters'
import { fetchBudgetOverview, getBudgetHealthStatus } from '../services/budgetService'
import { fetchCategories } from '../services/categoryService'
import {
  createTransaction,
  deleteTransaction,
  updateTransaction,
} from '../services/transactionService'
import { fetchWallets } from '../services/walletService'
import {
  DompetkuError,
  TRANSACTION_TYPE_LABELS,
  getTransactionDisplayTitle,
  type Category,
  type MonthlyBudgetOverview,
  type TransactionType,
  type Wallet,
} from '../types/dompetku'

export function TransactionFormModal() {
  const { txModal, closeTransactionModal, triggerRefresh } = useDompetku()
  const isOnline = useOnlineStatus()
  const existing = txModal.existing
  const isEditing = Boolean(existing)

  const [type, setType] = useState<TransactionType>('expense')
  const [amountText, setAmountText] = useState('')
  const [walletId, setWalletId] = useState('')
  const [destinationWalletId, setDestinationWalletId] = useState('')
  const [categoryId, setCategoryId] = useState('')
  const [dateValue, setDateValue] = useState(() => toDateTimeLocalValue(new Date()))
  const [note, setNote] = useState('')

  const [wallets, setWallets] = useState<Wallet[]>([])
  const [categories, setCategories] = useState<Category[]>([])
  const [budgetOverview, setBudgetOverview] = useState<MonthlyBudgetOverview | null>(null)
  const [loadingOptions, setLoadingOptions] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [confirmingDelete, setConfirmingDelete] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!txModal.open) return

    const nextType = existing?.type ?? txModal.initialType ?? 'expense'
    setType(nextType)
    setAmountText(
      existing ? formatCurrency(existing.amount, { withPrefix: false }) : '',
    )
    setWalletId(existing?.walletId ?? '')
    setDestinationWalletId(existing?.destinationWalletId ?? '')
    setCategoryId(existing?.categoryId ?? '')
    setDateValue(toDateTimeLocalValue(existing?.transactionDate ?? new Date()))
    setNote(existing?.note ?? '')
    setConfirmingDelete(false)
    setError(null)

    let active = true
    setLoadingOptions(true)
    Promise.all([fetchWallets(false), fetchCategories(false)])
      .then(([loadedWallets, loadedCategories]) => {
        if (!active) return
        setWallets(loadedWallets)
        setCategories(loadedCategories)

        if (!existing) {
          if (loadedWallets.length > 0) {
            setWalletId(loadedWallets[0].id)
            if (loadedWallets.length > 1) {
              setDestinationWalletId(loadedWallets[1].id)
            }
          }
        }
      })
      .catch((err: unknown) => {
        if (active) {
          setError(err instanceof Error ? err.message : 'Gagal memuat dompet dan kategori.')
        }
      })
      .finally(() => {
        if (active) setLoadingOptions(false)
      })

    return () => {
      active = false
    }
  }, [txModal.open, txModal.initialType, existing])

  useEffect(() => {
    if (!txModal.open) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) closeTransactionModal()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [txModal.open, submitting, closeTransactionModal])

  // Sync valid category & destination wallet whenever type or options change
  useEffect(() => {
    if (type === 'transfer') {
      if (wallets.length > 1 && (!destinationWalletId || destinationWalletId === walletId)) {
        const alt = wallets.find((w) => w.id !== walletId)
        if (alt) setDestinationWalletId(alt.id)
      }
      return
    }

    const matchingCats = categories.filter((c) => c.type === type)
    if (matchingCats.length > 0 && !matchingCats.some((c) => c.id === categoryId)) {
      setCategoryId(matchingCats[0].id)
    }
  }, [type, categories, wallets, walletId, destinationWalletId, categoryId])

  useEffect(() => {
    if (!txModal.open || type !== 'expense') {
      setBudgetOverview(null)
      return
    }
    const parsed = new Date(dateValue)
    const targetPeriod = Number.isNaN(parsed.getTime())
      ? getCurrentMonthPeriod()
      : { year: parsed.getFullYear(), month: parsed.getMonth() + 1 }

    let active = true
    fetchBudgetOverview(targetPeriod)
      .then((overview) => {
        if (active) setBudgetOverview(overview)
      })
      .catch(() => {
        if (active) setBudgetOverview(null)
      })

    return () => {
      active = false
    }
  }, [txModal.open, type, dateValue])

  if (!txModal.open) return null

  const filteredCategories = categories.filter((c) => c.type === type)
  const matchedBudget =
    type === 'expense'
      ? budgetOverview?.items.find((b) => b.categoryId === categoryId)
      : undefined
  const parsedAmount = parseCurrencyInput(amountText) ?? 0
  const parsedDateObj = new Date(dateValue)
  const sameExistingBudgetPeriod =
    Boolean(existing) &&
    existing?.type === 'expense' &&
    existing?.categoryId === categoryId &&
    !Number.isNaN(parsedDateObj.getTime()) &&
    existing.transactionDate.getFullYear() === parsedDateObj.getFullYear() &&
    existing.transactionDate.getMonth() === parsedDateObj.getMonth()

  const projectedSpent = matchedBudget
    ? Math.max(0, matchedBudget.spentAmount - (sameExistingBudgetPeriod && existing ? existing.amount : 0)) +
      parsedAmount
    : 0
  const projectedStatus = matchedBudget
    ? getBudgetHealthStatus(
        projectedSpent,
        matchedBudget.monthlyLimit,
        matchedBudget.alertThresholdPct,
      )
    : 'safe'
  const projectedPct = matchedBudget
    ? Math.round((projectedSpent / matchedBudget.monthlyLimit) * 100)
    : 0

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (!isOnline) {
      setError('Tidak dapat menyimpan saat koneksi internet terputus.')
      return
    }

    const amount = parseCurrencyInput(amountText)
    if (!amount || amount <= 0) {
      setError('Nominal harus lebih besar dari Rp 0.')
      return
    }

    if (!walletId) {
      setError('Pilih dompet sumber terlebih dahulu.')
      return
    }

    if (type === 'transfer') {
      if (wallets.length < 2) {
        setError('Buat minimal 2 dompet aktif untuk melakukan transfer.')
        return
      }
      if (!destinationWalletId || destinationWalletId === walletId) {
        setError('Dompet tujuan harus berbeda dari dompet sumber.')
        return
      }
    } else if (!categoryId) {
      setError('Pilih kategori transaksi.')
      return
    }

    const parsedDate = new Date(dateValue)
    if (Number.isNaN(parsedDate.getTime())) {
      setError('Tanggal transaksi tidak valid.')
      return
    }

    setSubmitting(true)
    setError(null)

    try {
      const payload = {
        walletId,
        destinationWalletId: type === 'transfer' ? destinationWalletId : null,
        categoryId: type === 'transfer' ? null : categoryId,
        type,
        amount,
        transactionDate: parsedDate,
        note: note.trim() || null,
      }

      if (existing) {
        await updateTransaction(existing.id, payload)
      } else {
        await createTransaction(payload)
      }

      triggerRefresh()
      closeTransactionModal()
    } catch (err) {
      setError(
        err instanceof DompetkuError
          ? err.message
          : 'Gagal menyimpan transaksi. Silakan coba lagi.',
      )
    } finally {
      setSubmitting(false)
    }
  }

  const handleDelete = async () => {
    if (!existing) return
    if (!isOnline) {
      setError('Sambungkan internet untuk menghapus transaksi.')
      return
    }

    setSubmitting(true)
    setError(null)
    try {
      await deleteTransaction(existing.id)
      triggerRefresh()
      closeTransactionModal()
    } catch (err) {
      setError(err instanceof DompetkuError ? err.message : 'Gagal menghapus transaksi.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="tx-modal-title"
      onClick={() => {
        if (!submitting) closeTransactionModal()
      }}
    >
      <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2 id="tx-modal-title" className="modal-title">
            {isEditing ? 'Ubah Transaksi' : 'Catat Transaksi'}
          </h2>
          <button
            type="button"
            className="icon-btn"
            aria-label="Tutup"
            disabled={submitting}
            onClick={closeTransactionModal}
          >
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="stack-col">
          <div className="segmented" role="group" aria-label="Jenis transaksi">
            {(['expense', 'income', 'transfer'] as const).map((itemType) => (
              <button
                key={itemType}
                type="button"
                disabled={submitting}
                className={`segmented-btn ${type === itemType ? 'active' : ''}`}
                onClick={() => setType(itemType)}
              >
                {TRANSACTION_TYPE_LABELS[itemType]}
              </button>
            ))}
          </div>

          <label className="field">
            <span className="field-label">Nominal (Rp)</span>
            <input
              type="text"
              inputMode="numeric"
              className="input mono"
              placeholder="Contoh: 150.000"
              value={amountText}
              disabled={submitting}
              onChange={(e) => setAmountText(formatRupiahInput(e.target.value))}
              autoFocus
            />
          </label>

          <label className="field">
            <span className="field-label">
              {type === 'transfer' ? 'Dari dompet' : 'Dompet'}
            </span>
            <select
              className="select"
              value={walletId}
              disabled={submitting || loadingOptions}
              onChange={(e) => setWalletId(e.target.value)}
            >
              {wallets.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name} ({formatCurrency(w.currentBalance)})
                </option>
              ))}
            </select>
          </label>

          {type === 'transfer' ? (
            <label className="field">
              <span className="field-label">Ke dompet</span>
              <select
                className="select"
                value={destinationWalletId}
                disabled={submitting || loadingOptions || wallets.length < 2}
                onChange={(e) => setDestinationWalletId(e.target.value)}
              >
                {wallets
                  .filter((w) => w.id !== walletId)
                  .map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name} ({formatCurrency(w.currentBalance)})
                    </option>
                  ))}
              </select>
            </label>
          ) : (
            <label className="field">
              <span className="field-label">Kategori</span>
              <select
                className="select"
                value={categoryId}
                disabled={submitting || loadingOptions}
                onChange={(e) => setCategoryId(e.target.value)}
              >
                {filteredCategories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
          )}

          <label className="field">
            <span className="field-label">Tanggal &amp; waktu</span>
            <input
              type="datetime-local"
              className="input"
              value={dateValue}
              disabled={submitting}
              onChange={(e) => setDateValue(e.target.value)}
            />
          </label>

          <label className="field">
            <span className="field-label">Catatan (opsional)</span>
            <input
              type="text"
              className="input"
              maxLength={140}
              placeholder="Contoh: Makan siang kantor"
              value={note}
              disabled={submitting}
              onChange={(e) => setNote(e.target.value)}
            />
          </label>

          {matchedBudget && (projectedStatus === 'warning' || projectedStatus === 'exceeded') && (
            <div className={`budget-warning-note ${projectedStatus}`} role="status">
              <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 1 }} aria-hidden="true" />
              <span className="tabular">
                {projectedStatus === 'exceeded'
                  ? `Pengeluaran ${matchedBudget.categoryName} akan mencapai ${projectedPct}% (${formatCurrency(projectedSpent)} dari batas ${formatCurrency(matchedBudget.monthlyLimit)}).`
                  : `Mendekati batas anggaran ${matchedBudget.categoryName} (${projectedPct}% dari ${formatCurrency(matchedBudget.monthlyLimit)}).`}
              </span>
            </div>
          )}

          {error && (
            <div className="error-box" role="alert">
              {error}
            </div>
          )}

          {confirmingDelete && existing ? (
            <div
              className="glass-card card-pad"
              style={{
                background: 'var(--expense-bg)',
                borderColor: 'var(--expense)',
                display: 'flex',
                flexDirection: 'column',
                gap: 10,
              }}
            >
              <div style={{ fontSize: 13.5, fontWeight: 600 }}>
                Hapus transaksi {getTransactionDisplayTitle(existing)} sebesar{' '}
                {formatCurrency(existing.amount)}? Saldo dompet akan dikembalikan otomatis.
              </div>
              <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={submitting}
                  onClick={() => setConfirmingDelete(false)}
                >
                  Batal
                </button>
                <button
                  type="button"
                  className="btn btn-sm btn-danger"
                  disabled={submitting}
                  onClick={handleDelete}
                >
                  {submitting ? 'Menghapus...' : 'Ya, Hapus'}
                </button>
              </div>
            </div>
          ) : (
            <div style={{ display: 'flex', gap: 10, marginTop: 4 }}>
              {isEditing && (
                <button
                  type="button"
                  className="btn btn-danger"
                  disabled={submitting}
                  onClick={() => setConfirmingDelete(true)}
                  aria-label="Hapus transaksi"
                >
                  <Trash2 size={16} aria-hidden="true" />
                  Hapus
                </button>
              )}
              <button
                type="submit"
                className="btn btn-primary"
                style={{ flex: 1 }}
                disabled={submitting || loadingOptions}
              >
                {submitting
                  ? 'Menyimpan...'
                  : isEditing
                    ? 'Simpan Perubahan'
                    : 'Simpan Transaksi'}
              </button>
            </div>
          )}
        </form>
      </div>
    </div>
  )
}
