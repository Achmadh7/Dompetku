import { X } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useDialogFocusTrap } from '../hooks/useDialogFocusTrap'
import { useOnlineStatus } from '../hooks/useOnlineStatus'
import {
  formatCurrency,
  formatRupiahInput,
  parseCurrencyInput,
} from '../lib/formatters'
import { upsertBudget } from '../services/budgetService'
import { showToast } from '../services/toastService'
import {
  DompetkuError,
  type BudgetStatusItem,
  type Category,
} from '../types/dompetku'

interface BudgetFormModalProps {
  open: boolean
  existing?: BudgetStatusItem | null
  periodKey?: string | null
  availableCategories: Category[]
  onClose: () => void
  onSaved: () => void
}

const THRESHOLD_OPTIONS = [75, 80, 90] as const

export function BudgetFormModal({
  open,
  existing,
  periodKey,
  availableCategories,
  onClose,
  onSaved,
}: BudgetFormModalProps) {
  const isOnline = useOnlineStatus()
  const isEditing = Boolean(existing)

  const [categoryId, setCategoryId] = useState('')
  const [limitText, setLimitText] = useState('')
  const [alertThresholdPct, setAlertThresholdPct] = useState<number>(80)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const panelRef = useRef<HTMLDivElement | null>(null)

  useDialogFocusTrap({
    open,
    containerRef: panelRef,
    onClose,
    disabled: submitting,
  })

  useEffect(() => {
    if (!open) return
    setCategoryId(existing?.categoryId ?? availableCategories[0]?.id ?? '')
    const baseLimit = existing?.baseLimit ?? existing?.monthlyLimit ?? 0
    setLimitText(baseLimit > 0 ? formatCurrency(baseLimit, { withPrefix: false }) : '')
    setAlertThresholdPct(existing?.alertThresholdPct ?? 80)
    setError(null)
  }, [open, existing, availableCategories])

  if (!open) return null

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (!isOnline) {
      setError('Sambungkan internet untuk menyimpan anggaran.')
      return
    }

    if (!categoryId) {
      setError('Pilih kategori pengeluaran terlebih dahulu.')
      return
    }

    const monthlyLimit = parseCurrencyInput(limitText)
    if (!monthlyLimit || monthlyLimit <= 0) {
      setError('Batas anggaran harus lebih besar dari Rp 0.')
      return
    }

    setSubmitting(true)
    setError(null)
    try {
      await upsertBudget({
        categoryId,
        monthlyLimit,
        alertThresholdPct,
        periodKey: periodKey ?? null,
        rolloverEnabled: existing?.rolloverEnabled ?? false,
      })
      const categoryName =
        existing?.categoryName ??
        availableCategories.find((cat) => cat.id === categoryId)?.name
      showToast({
        tone: 'success',
        title: isEditing ? 'Anggaran diperbarui' : 'Anggaran bulanan disimpan',
        description: categoryName
          ? `${categoryName} · ${formatCurrency(monthlyLimit)}`
          : formatCurrency(monthlyLimit),
      })
      onSaved()
      onClose()
    } catch (err) {
      setError(
        err instanceof DompetkuError
          ? err.message
          : 'Gagal menyimpan anggaran. Silakan coba lagi.',
      )
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="budget-modal-title"
      onClick={() => {
        if (!submitting) onClose()
      }}
    >
      <div
        ref={panelRef}
        tabIndex={-1}
        className="modal-panel"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <h2 id="budget-modal-title" className="modal-title">
            {isEditing ? `Ubah Anggaran ${existing?.categoryName}` : 'Atur Anggaran Bulanan'}
          </h2>
          <button
            type="button"
            className="icon-btn"
            aria-label="Tutup"
            disabled={submitting}
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="stack-col">
          {!isEditing && (
            <label className="field">
              <span className="field-label">Kategori pengeluaran</span>
              <select
                className="select"
                value={categoryId}
                disabled={submitting || availableCategories.length === 0}
                onChange={(e) => setCategoryId(e.target.value)}
              >
                {availableCategories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.name}
                  </option>
                ))}
              </select>
            </label>
          )}

          <label className="field">
            <span className="field-label">Batas pengeluaran bulanan (Rp)</span>
            <input
              type="text"
              inputMode="numeric"
              className="input mono"
              placeholder="Contoh: 1.500.000"
              value={limitText}
              disabled={submitting}
              onChange={(e) => setLimitText(formatRupiahInput(e.target.value))}
              autoFocus
            />
          </label>

          <div className="field">
            <span className="field-label">Peringatkan mulai pemakaian</span>
            <div className="chip-row">
              {THRESHOLD_OPTIONS.map((pct) => (
                <button
                  key={pct}
                  type="button"
                  disabled={submitting}
                  className={`chip-btn ${alertThresholdPct === pct ? 'active' : ''}`}
                  onClick={() => setAlertThresholdPct(pct)}
                >
                  {pct}%
                </button>
              ))}
            </div>
          </div>

          {error && (
            <div className="error-box" role="alert">
              {error}
            </div>
          )}

          <button
            type="submit"
            className="btn btn-primary"
            disabled={submitting || (!isEditing && availableCategories.length === 0)}
          >
            {submitting
              ? 'Menyimpan...'
              : isEditing
                ? 'Simpan Perubahan'
                : 'Simpan Anggaran'}
          </button>
        </form>
      </div>
    </div>
  )
}
