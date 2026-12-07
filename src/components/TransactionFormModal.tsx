import { AlertTriangle, Trash2, X } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { useDialogFocusTrap } from '../hooks/useDialogFocusTrap'
import { useDompetku } from '../hooks/useDompetkuData'
import { useOnlineStatus } from '../hooks/useOnlineStatus'
import {
  formatCurrency,
  formatRupiahInput,
  getCurrentMonthPeriod,
  parseCurrencyInput,
  toDateTimeLocalValue,
} from '../lib/formatters'
import { getPeriodFromDate, parseDateTimeLocalInTimezone } from '../lib/timezone'
import { fetchBudgetOverview, getBudgetHealthStatus } from '../services/budgetService'
import { suggestCategoryForNote } from '../services/categoryRuleService'
import { fetchCategories } from '../services/categoryService'
import { showToast } from '../services/toastService'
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
  type MonthlyBudgetOverview,
  type TransactionItem,
  type Wallet,
} from '../types/dompetku'

const QUICK_AMOUNTS = [10_000, 25_000, 50_000, 100_000] as const
const DEFAULT_EXPENSE_NOTES = ['Makan', 'Kopi', 'Transport', 'Belanja'] as const
const DEFAULT_INCOME_NOTES = ['Gaji', 'Bonus', 'Freelance'] as const

export function TransactionFormModal() {
  const { txModal, closeTransactionModal, triggerRefresh } = useDompetku()
  const isOnline = useOnlineStatus()
  const existing = txModal.existing
  const isEditing = Boolean(existing)
  const isLegacyTransfer = isEditing && existing?.type === 'transfer'

  const [type, setType] = useState<'expense' | 'income'>('expense')
  const [amountText, setAmountText] = useState('')
  const [walletId, setWalletId] = useState('')
  const [categoryId, setCategoryId] = useState('')
  const [dateValue, setDateValue] = useState(() => toDateTimeLocalValue(new Date()))
  const [note, setNote] = useState('')

  const [wallets, setWallets] = useState<Wallet[]>([])
  const [categories, setCategories] = useState<Category[]>([])
  const [monthlyTxHistory, setMonthlyTxHistory] = useState<TransactionItem[]>([])
  const [budgetOverview, setBudgetOverview] = useState<MonthlyBudgetOverview | null>(null)
  const [loadingOptions, setLoadingOptions] = useState(false)
  const [optionsLoaded, setOptionsLoaded] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [confirmingDelete, setConfirmingDelete] = useState(false)
  const [duplicateWarning, setDuplicateWarning] = useState<TransactionItem | null>(null)
  const [error, setError] = useState<string | null>(null)
  const manualCategoryPickedRef = useRef(false)
  const panelRef = useRef<HTMLDivElement | null>(null)

  useDialogFocusTrap({
    open: txModal.open,
    containerRef: panelRef,
    onClose: closeTransactionModal,
    disabled: submitting,
  })

  useEffect(() => {
    if (!txModal.open) return

    const candidateType = existing?.type ?? txModal.initialType
    const nextType: 'expense' | 'income' = candidateType === 'income' ? 'income' : 'expense'
    setType(nextType)
    setAmountText(
      existing ? formatCurrency(existing.amount, { withPrefix: false }) : '',
    )
    setWalletId(existing?.walletId ?? '')
    setCategoryId(existing?.categoryId ?? '')
    setDateValue(toDateTimeLocalValue(existing?.transactionDate ?? new Date()))
    setNote(existing?.note ?? '')
    setConfirmingDelete(false)
    setDuplicateWarning(null)
    setError(null)
    manualCategoryPickedRef.current = Boolean(existing)

    let loadMonthlyTx: Promise<TransactionItem[]> = Promise.resolve([])
    if (!existing) {
      try {
        const fn = (txService as Partial<typeof import('../services/transactionService')>)
          .fetchMonthlyTransactions
        if (typeof fn === 'function') {
          loadMonthlyTx = fn(getCurrentMonthPeriod()).catch(() => [])
        }
      } catch {
        loadMonthlyTx = Promise.resolve([])
      }
    }

    let active = true
    setLoadingOptions(true)
    setOptionsLoaded(false)
    Promise.all([
      fetchWallets(Boolean(existing)),
      fetchCategories(Boolean(existing)),
      loadMonthlyTx,
    ])
      .then(([loadedWallets, loadedCategories, loadedMonthlyTx]) => {
        if (!active) return
        const visibleWallets = existing
          ? loadedWallets.filter((w) => !w.isArchived || w.id === existing.walletId)
          : loadedWallets
        const visibleCategories = existing
          ? loadedCategories.filter((c) => !c.isArchived || c.id === existing.categoryId)
          : loadedCategories
        setWallets(visibleWallets)
        setCategories(visibleCategories)
        setMonthlyTxHistory(loadedMonthlyTx)

        if (!existing && visibleWallets.length > 0) {
          setWalletId(visibleWallets[0].id)
        }
      })
      .catch((err: unknown) => {
        if (active) {
          setError(err instanceof Error ? err.message : 'Gagal memuat dompet dan kategori.')
        }
      })
      .finally(() => {
        if (active) {
          setLoadingOptions(false)
          setOptionsLoaded(true)
        }
      })

    return () => {
      active = false
    }
  }, [txModal.open, txModal.initialType, existing])

  // Sync valid category whenever transaction type or options change
  useEffect(() => {
    if (isLegacyTransfer) return
    const matchingCats = categories.filter((c) => c.type === type)
    if (matchingCats.length > 0 && !matchingCats.some((c) => c.id === categoryId)) {
      setCategoryId(matchingCats[0].id)
    }
  }, [type, categories, categoryId, isLegacyTransfer])

  // Local keyword auto-categorization while typing a note on new transactions
  useEffect(() => {
    if (!txModal.open || isEditing || isLegacyTransfer || manualCategoryPickedRef.current) {
      return
    }
    if (!note.trim() || categories.length === 0) return

    const suggested = suggestCategoryForNote({
      note,
      type,
      categories,
      customRules: [],
    })
    if (suggested && suggested.id !== categoryId) {
      setCategoryId(suggested.id)
    }
  }, [note, type, categories, txModal.open, isEditing, categoryId])

  const parsedBudgetDate = parseDateTimeLocalInTimezone(dateValue)
  const budgetTargetPeriod = parsedBudgetDate
    ? getPeriodFromDate(parsedBudgetDate)
    : getCurrentMonthPeriod()
  const budgetTargetYear = budgetTargetPeriod.year
  const budgetTargetMonth = budgetTargetPeriod.month

  useEffect(() => {
    if (!txModal.open || type !== 'expense') {
      setBudgetOverview(null)
      return
    }

    let active = true
    fetchBudgetOverview({ year: budgetTargetYear, month: budgetTargetMonth })
      .then((overview) => {
        if (active) setBudgetOverview(overview)
      })
      .catch(() => {
        if (active) setBudgetOverview(null)
      })

    return () => {
      active = false
    }
  }, [txModal.open, type, budgetTargetYear, budgetTargetMonth])

  if (!txModal.open) return null

  const filteredCategories = categories.filter((c) => c.type === type)
  const matchedBudget =
    type === 'expense'
      ? budgetOverview?.items.find((b) => b.categoryId === categoryId)
      : undefined
  const parsedAmount = parseCurrencyInput(amountText) ?? 0
  const quickNotePresets = (() => {
    if (isEditing) return []
    const counts = new Map<string, number>()
    for (const item of monthlyTxHistory) {
      if (item.type !== type || !item.note) continue
      const trimmed = item.note.trim()
      if (trimmed.length < 2 || trimmed.length > 36) continue
      counts.set(trimmed, (counts.get(trimmed) ?? 0) + 1)
    }
    const topFromHistory = Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([label]) => label)
    if (topFromHistory.length > 0) return topFromHistory
    return type === 'expense' ? [...DEFAULT_EXPENSE_NOTES] : [...DEFAULT_INCOME_NOTES]
  })()
  const existingPeriod = existing ? getPeriodFromDate(existing.transactionDate) : null
  const sameExistingBudgetPeriod =
    Boolean(existing && parsedBudgetDate && existingPeriod) &&
    existing?.type === 'expense' &&
    existing?.categoryId === categoryId &&
    existingPeriod?.year === budgetTargetYear &&
    existingPeriod?.month === budgetTargetMonth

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
    if (isLegacyTransfer) return
    if (!isOnline && existing) {
      setError('Sambungkan internet untuk mengubah transaksi yang sudah tersimpan.')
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

    if (!categoryId) {
      setError('Pilih kategori transaksi.')
      return
    }

    const parsedDate = parseDateTimeLocalInTimezone(dateValue)
    if (!parsedDate) {
      setError('Tanggal transaksi tidak valid.')
      return
    }

    const payload = {
      walletId,
      destinationWalletId: null,
      categoryId,
      type,
      amount,
      transactionDate: parsedDate,
      note: note.trim() || null,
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
          const recent = await fetchMonthlyFn(getPeriodFromDate(parsedDate)).catch(() => [])
          const possibleDup = findDupFn(payload, recent)
          if (possibleDup) {
            setDuplicateWarning(possibleDup)
            setSubmitting(false)
            return
          }
        }
      }

      const saved = existing
        ? await updateTransaction(existing.id, payload)
        : await createTransaction(payload)

      const txLabel = TRANSACTION_TYPE_LABELS[type]
      const walletName = wallets.find((w) => w.id === walletId)?.name
      const catName = categories.find((c) => c.id === categoryId)?.name
      const detailText = [walletName, catName].filter(Boolean).join(' · ')

      if (saved?.pendingSync) {
        showToast({
          tone: 'warning',
          title: 'Disimpan ke antrean offline',
          description: `${txLabel} ${formatCurrency(parsedAmount)} menunggu koneksi internet.`,
        })
      } else {
        showToast({
          tone: 'success',
          title: existing
            ? `Transaksi ${formatCurrency(parsedAmount)} diperbarui`
            : `${txLabel} ${formatCurrency(parsedAmount)} dicatat`,
          description: detailText || undefined,
        })

        if (type === 'expense' && matchedBudget) {
          if (projectedStatus === 'exceeded') {
            showToast({
              id: `budget_${matchedBudget.categoryId}`,
              tone: 'error',
              title: `Anggaran ${matchedBudget.categoryName} terlampaui`,
              description: `Lebih ${formatCurrency(projectedSpent - matchedBudget.monthlyLimit)} dari batas bulanan.`,
              durationMs: 5200,
              action: { label: 'Anggaran', to: '/anggaran' },
            })
          } else if (projectedStatus === 'warning') {
            showToast({
              id: `budget_${matchedBudget.categoryId}`,
              tone: 'warning',
              title: `Anggaran ${matchedBudget.categoryName} mencapai ${projectedPct}%`,
              description: `Tersisa ${formatCurrency(Math.max(0, matchedBudget.monthlyLimit - projectedSpent))} bulan ini.`,
              durationMs: 5000,
              action: { label: 'Cek', to: '/anggaran' },
            })
          }
        }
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
    if (!isOnline && !existing.pendingSync) {
      setError('Sambungkan internet untuk menghapus transaksi.')
      return
    }

    setSubmitting(true)
    setError(null)
    try {
      await deleteTransaction(existing.id)
      showToast({
        tone: 'info',
        title: `Transaksi ${formatCurrency(existing.amount)} dihapus`,
        description: existing.pendingSync
          ? 'Antrean offline transaksi dibatalkan.'
          : 'Saldo dompet telah diperbarui.',
      })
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
      <div
        ref={panelRef}
        tabIndex={-1}
        className="modal-panel"
        onClick={(e) => e.stopPropagation()}
      >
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
          {isLegacyTransfer && existing ? (
            <div className="glass-card card-pad stack-col" style={{ gap: 10 }}>
              <div style={{ fontSize: 13.5, fontWeight: 600 }}>
                {getTransactionDisplayTitle(existing)} ({formatCurrency(existing.amount)})
              </div>
              <p style={{ margin: 0, fontSize: 13, color: 'var(--text-muted)', lineHeight: 1.5 }}>
                Riwayat transfer lama bersifat baca-saja. Anda tetap dapat menghapusnya agar saldo
                dompet disesuaikan ulang secara otomatis.
              </p>
            </div>
          ) : (
            <>
              <div className="segmented" role="group" aria-label="Jenis transaksi">
                {(['expense', 'income'] as const).map((itemType) => (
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

              {!isEditing && (
                <div className="quick-chip-row" role="group" aria-label="Pilih cepat nominal">
                  {QUICK_AMOUNTS.map((delta) => (
                    <button
                      key={delta}
                      type="button"
                      className="chip-btn quick-chip"
                      disabled={submitting}
                      onClick={() => {
                        const next = Math.min(1_000_000_000_000, parsedAmount + delta)
                        setAmountText(formatRupiahInput(String(next)))
                        setDuplicateWarning(null)
                      }}
                    >
                      +{delta / 1000}rb
                    </button>
                  ))}
                  {parsedAmount > 0 && (
                    <button
                      type="button"
                      className="chip-btn quick-chip"
                      disabled={submitting}
                      onClick={() => {
                        setAmountText('')
                        setDuplicateWarning(null)
                      }}
                    >
                      Reset
                    </button>
                  )}
                </div>
              )}

              <label className="field">
                <span className="field-label">Dompet</span>
                {optionsLoaded && !loadingOptions && wallets.length === 0 ? (
                  <div className="budget-warning-note warning" role="status">
                    <span>
                      Belum ada dompet aktif.{' '}
                      <Link
                        to="/dompet"
                        onClick={closeTransactionModal}
                        style={{ color: 'inherit', fontWeight: 700, textDecoration: 'underline' }}
                      >
                        Buat dompet dulu
                      </Link>
                    </span>
                  </div>
                ) : (
                  <select
                    className="select"
                    value={walletId}
                    disabled={submitting || loadingOptions}
                    onChange={(e) => setWalletId(e.target.value)}
                  >
                    {wallets.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name}
                        {w.isArchived ? ' (Diarsipkan)' : ''} ({formatCurrency(w.currentBalance)})
                      </option>
                    ))}
                  </select>
                )}
              </label>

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
                      {c.isArchived ? ' (Diarsipkan)' : ''}
                    </option>
                  ))}
                </select>
              </label>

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

              {quickNotePresets.length > 0 && (
                <div className="quick-chip-row" role="group" aria-label="Catatan cepat">
                  {quickNotePresets.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      className={`chip-btn quick-chip ${note.trim().toLowerCase() === preset.toLowerCase() ? 'active' : ''}`}
                      disabled={submitting}
                      onClick={() => {
                        setNote(preset)
                        setDuplicateWarning(null)
                      }}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
              )}
            </>
          )}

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
              {!isLegacyTransfer && (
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
              )}
            </div>
          )}
        </form>
      </div>
    </div>
  )
}
