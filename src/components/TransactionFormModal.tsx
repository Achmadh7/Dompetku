import { AlertTriangle, Trash2, X } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent } from 'react'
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
import { fetchCategoryRules, suggestCategoryForNote } from '../services/categoryRuleService'
import { fetchCategories } from '../services/categoryService'
import * as txService from '../services/transactionService'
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
  type CategoryKeywordRule,
  type MonthlyBudgetOverview,
  type TransactionItem,
  type TransactionType,
  type Wallet,
} from '../types/dompetku'

export function TransactionFormModal() {
  const { txModal, closeTransactionModal, triggerRefresh } = useDompetku()
  const isOnline = useOnlineStatus()
  const existing = txModal.existing
  const initialDraft = txModal.initialDraft
  const isEditing = Boolean(existing)

  const [type, setType] = useState<TransactionType>('expense')
  const [amountText, setAmountText] = useState('')
  const [feeAmountText, setFeeAmountText] = useState('')
  const [walletId, setWalletId] = useState('')
  const [destinationWalletId, setDestinationWalletId] = useState('')
  const [categoryId, setCategoryId] = useState('')
  const [dateValue, setDateValue] = useState(() => toDateTimeLocalValue(new Date()))
  const [note, setNote] = useState('')

  const [wallets, setWallets] = useState<Wallet[]>([])
  const [categories, setCategories] = useState<Category[]>([])
  const [customRules, setCustomRules] = useState<CategoryKeywordRule[]>([])
  const [budgetOverview, setBudgetOverview] = useState<MonthlyBudgetOverview | null>(null)
  const [loadingOptions, setLoadingOptions] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [confirmingDelete, setConfirmingDelete] = useState(false)
  const [duplicateWarning, setDuplicateWarning] = useState<TransactionItem | null>(null)
  const [error, setError] = useState<string | null>(null)
  const manualCategoryPickedRef = useRef(false)

  useEffect(() => {
    if (!txModal.open) return

    const nextType = existing?.type ?? initialDraft?.type ?? txModal.initialType ?? 'expense'
    setType(nextType)
    setAmountText(
      existing
        ? formatCurrency(existing.amount, { withPrefix: false })
        : initialDraft?.amount
          ? formatCurrency(initialDraft.amount, { withPrefix: false })
          : '',
    )
    setFeeAmountText(
      existing?.feeAmount
        ? formatCurrency(existing.feeAmount, { withPrefix: false })
        : initialDraft?.feeAmount
          ? formatCurrency(initialDraft.feeAmount, { withPrefix: false })
          : '',
    )
    setWalletId(existing?.walletId ?? initialDraft?.walletId ?? '')
    setDestinationWalletId(existing?.destinationWalletId ?? initialDraft?.destinationWalletId ?? '')
    setCategoryId(existing?.categoryId ?? initialDraft?.categoryId ?? '')
    setDateValue(
      toDateTimeLocalValue(existing?.transactionDate ?? initialDraft?.transactionDate ?? new Date()),
    )
    setNote(existing?.note ?? initialDraft?.note ?? '')
    setConfirmingDelete(false)
    setDuplicateWarning(null)
    setError(null)
    manualCategoryPickedRef.current = Boolean(existing || initialDraft?.categoryId)

    let active = true
    setLoadingOptions(true)
    Promise.all([
      fetchWallets(false),
      fetchCategories(false),
      typeof fetchCategoryRules === 'function'
        ? fetchCategoryRules().catch(() => [])
        : Promise.resolve([]),
    ])
      .then(([loadedWallets, loadedCategories, loadedRules]) => {
        if (!active) return
        setWallets(loadedWallets)
        setCategories(loadedCategories)
        setCustomRules(loadedRules)

        if (!existing) {
          if (loadedWallets.length > 0) {
            const hintedWallet = initialDraft?.walletHint
              ? loadedWallets.find((w) =>
                  w.name.toLowerCase().includes(initialDraft.walletHint!.toLowerCase()),
                )
              : undefined
            const defaultSourceId = initialDraft?.walletId ?? hintedWallet?.id ?? loadedWallets[0].id
            setWalletId(defaultSourceId)
            if (loadedWallets.length > 1) {
              const alt = loadedWallets.find((w) => w.id !== defaultSourceId)
              if (alt) setDestinationWalletId(initialDraft?.destinationWalletId ?? alt.id)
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
  }, [txModal.open, txModal.initialType, existing, initialDraft])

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

  // Local keyword auto-categorization while typing a note on new transactions
  useEffect(() => {
    if (!txModal.open || isEditing || type === 'transfer' || manualCategoryPickedRef.current) {
      return
    }
    if (!note.trim() || categories.length === 0) return

    const suggested = suggestCategoryForNote({
      note,
      type,
      categories,
      customRules,
    })
    if (suggested && suggested.id !== categoryId) {
      setCategoryId(suggested.id)
    }
  }, [note, type, categories, customRules, txModal.open, isEditing, categoryId])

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

  const executeSave = async (bypassDuplicateCheck = false) => {
    if (!isOnline && existing) {
      setError('Sambungkan internet untuk mengubah transaksi yang sudah tersimpan.')
      return
    }

    const amount = parseCurrencyInput(amountText)
    if (!amount || amount <= 0) {
      setError('Nominal harus lebih besar dari Rp 0.')
      return
    }

    const parsedFee = type === 'transfer' ? (parseCurrencyInput(feeAmountText) ?? 0) : 0
    if (parsedFee < 0) {
      setError('Biaya admin tidak boleh negatif.')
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

    const payload = {
      walletId,
      destinationWalletId: type === 'transfer' ? destinationWalletId : null,
      categoryId: type === 'transfer' ? null : categoryId,
      type,
      amount,
      transactionDate: parsedDate,
      note: note.trim() || null,
      ...(type === 'transfer' && parsedFee > 0 ? { feeAmount: parsedFee } : {}),
    }

    setSubmitting(true)
    setError(null)

    try {
      // Anti-double-submit guard (±2 minutes window) for new transactions
      if (!existing && !bypassDuplicateCheck && isOnline) {
        let fetchMonthlyFn: typeof txService.fetchMonthlyTransactions | undefined
        let findDupFn: typeof txService.findPotentialDuplicateTransaction | undefined
        try {
          fetchMonthlyFn = txService.fetchMonthlyTransactions
          findDupFn = txService.findPotentialDuplicateTransaction
        } catch {
          fetchMonthlyFn = undefined
          findDupFn = undefined
        }
        if (typeof fetchMonthlyFn === 'function' && typeof findDupFn === 'function') {
          const recent = await fetchMonthlyFn({
            year: parsedDate.getFullYear(),
            month: parsedDate.getMonth() + 1,
          }).catch(() => [])
          const possibleDup = findDupFn(payload, recent)
          if (possibleDup) {
            setDuplicateWarning(possibleDup)
            setSubmitting(false)
            return
          }
        }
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

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    await executeSave(false)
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
                onClick={() => {
                  setType(itemType)
                  setDuplicateWarning(null)
                }}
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
              onChange={(e) => {
                setAmountText(formatRupiahInput(e.target.value))
                setDuplicateWarning(null)
              }}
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
            <>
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

              {!isEditing && (
                <label className="field">
                  <span className="field-label">Biaya admin transfer (opsional, Rp)</span>
                  <input
                    type="text"
                    inputMode="numeric"
                    className="input mono"
                    placeholder="Contoh: 2.500"
                    value={feeAmountText}
                    disabled={submitting}
                    onChange={(e) => setFeeAmountText(formatRupiahInput(e.target.value))}
                  />
                </label>
              )}
            </>
          ) : (
            <label className="field">
              <span className="field-label">Kategori</span>
              <select
                className="select"
                value={categoryId}
                disabled={submitting || loadingOptions}
                onChange={(e) => {
                  manualCategoryPickedRef.current = true
                  setCategoryId(e.target.value)
                }}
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
              maxLength={280}
              placeholder="Contoh: Makan siang kantor"
              value={note}
              disabled={submitting}
              onChange={(e) => {
                setNote(e.target.value)
                setDuplicateWarning(null)
              }}
            />
          </label>

          {!isOnline && !isEditing && (
            <div className="budget-warning-note warning" role="status">
              <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 1 }} aria-hidden="true" />
              <span>
                Mode offline: transaksi akan disimpan ke antrean lokal dan otomatis disinkronkan
                saat internet kembali terhubung.
              </span>
            </div>
          )}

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

          {duplicateWarning && (
            <div className="budget-warning-note warning" role="alert">
              <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 1 }} aria-hidden="true" />
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, flex: 1 }}>
                <span>
                  Terdeteksi transaksi serupa sebesar {formatCurrency(duplicateWarning.amount)} dalam
                  2 menit terakhir. Tetap simpan?
                </span>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={submitting}
                    onClick={() => setDuplicateWarning(null)}
                  >
                    Batal
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm btn-primary"
                    disabled={submitting}
                    onClick={() => void executeSave(true)}
                  >
                    Tetap Simpan
                  </button>
                </div>
              </div>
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
