import { Pencil, Plus, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { AnimatedNumber } from '../components/AnimatedNumber'
import { BudgetFormModal } from '../components/BudgetFormModal'
import { IconGlyph } from '../components/IconGlyph'
import {
  StateEmptyCard,
  StateErrorCard,
  StateLoadingCard,
} from '../components/StateViews'
import { useAsyncData } from '../hooks/useAsyncData'
import { useDompetku } from '../hooks/useDompetkuData'
import { useOnlineStatus } from '../hooks/useOnlineStatus'
import { formatCurrency, formatPeriodLabel } from '../lib/formatters'
import { sanitizeHexColor } from '../lib/iconMap'
import { formatPeriodKey, getActiveUserTimezone } from '../lib/timezone'
import {
  computeDailySpendSummary,
  deleteBudget,
  fetchBudgetOverview,
  getBudgetHealthStatus,
} from '../services/budgetService'
import { fetchCategories } from '../services/categoryService'
import { showToast } from '../services/toastService'
import {
  DompetkuError,
  type BudgetHealthStatus,
  type BudgetStatusItem,
} from '../types/dompetku'

const STATUS_LABELS: Record<BudgetHealthStatus, string> = {
  safe: 'Aman',
  warning: 'Mendekati Batas',
  exceeded: 'Melebihi Batas',
}

export function BudgetsPage() {
  const { period, refreshNonce, triggerRefresh } = useDompetku()
  const isOnline = useOnlineStatus()

  const [modalOpen, setModalOpen] = useState(false)
  const [editingBudget, setEditingBudget] = useState<BudgetStatusItem | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<BudgetStatusItem | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)

  const state = useAsyncData(
    async () => {
      const [overview, categories] = await Promise.all([
        fetchBudgetOverview(period),
        fetchCategories(false),
      ])
      return {
        overview,
        expenseCategories: categories.filter((c) => c.type === 'expense'),
      }
    },
    [period.year, period.month, refreshNonce],
    `budgetsPage:${period.year}-${period.month}`,
  )

  useEffect(() => {
    if (!deleteTarget) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !deleting) setDeleteTarget(null)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [deleteTarget, deleting])

  const overview = state.data?.overview
  const dailySummary = overview
    ? computeDailySpendSummary({
        period,
        totalExpense: overview.totalSpent,
        budgetOverview: overview,
        timeZone: getActiveUserTimezone(),
      })
    : null
  const expenseCategories = state.data?.expenseCategories ?? []
  const budgetedIds = new Set(overview?.items.map((item) => item.categoryId) ?? [])
  const availableCategories = expenseCategories.filter((cat) => !budgetedIds.has(cat.id))

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return
    if (!isOnline) {
      const msg = 'Sambungkan internet untuk menghapus anggaran.'
      setActionError(msg)
      showToast({ tone: 'error', title: 'Gagal menghapus anggaran', description: msg })
      return
    }
    const targetName = deleteTarget.categoryName
    setDeleting(true)
    setActionError(null)
    try {
      await deleteBudget(
        deleteTarget.categoryId,
        deleteTarget.isMonthOverride ? { docId: deleteTarget.id } : undefined,
      )
      setDeleteTarget(null)
      showToast({
        tone: 'info',
        title: `Anggaran ${targetName} dihapus`,
        description: 'Riwayat transaksi lama tetap tersimpan.',
      })
      triggerRefresh()
    } catch (err) {
      const msg = err instanceof DompetkuError ? err.message : 'Gagal menghapus anggaran.'
      setActionError(msg)
      showToast({ tone: 'error', title: 'Gagal menghapus anggaran', description: msg })
    } finally {
      setDeleting(false)
    }
  }

  if (state.loading && !state.data) {
    return <StateLoadingCard message="Memuat anggaran bulanan..." minHeight={220} />
  }

  if (state.error) {
    return <StateErrorCard message={state.error} onRetry={state.reload} />
  }

  if (!overview) return null

  const overallStatus = getBudgetHealthStatus(overview.totalSpent, overview.totalLimit, 80)

  return (
    <>
      <section
        className="glass-card card-pad auth-stagger-1"
        aria-label="Ringkasan total anggaran"
      >
        <div className="strip-bar">
          <div style={{ minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <span style={{ fontSize: 12.5, color: 'var(--text-muted)', fontWeight: 500 }}>
                Total Anggaran {formatPeriodLabel(period)}
              </span>
              {overview.exceededCount > 0 && (
                <span className="budget-status-pill exceeded">
                  {overview.exceededCount} melebihi batas
                </span>
              )}
              {overview.warningCount > 0 && (
                <span className="budget-status-pill warning">
                  {overview.warningCount} mendekati batas
                </span>
              )}
            </div>
            <div
              className="tabular"
              style={{ fontSize: 22, fontWeight: 700, marginTop: 4, letterSpacing: '-0.02em' }}
            >
              <AnimatedNumber value={overview.totalSpent} />{' '}
              <span style={{ fontSize: 14, fontWeight: 600, color: 'var(--text-muted)' }}>
                dari <AnimatedNumber value={overview.totalLimit} />
              </span>
            </div>
          </div>

          <button
            type="button"
            className="btn btn-primary"
            disabled={availableCategories.length === 0}
            title={
              availableCategories.length === 0
                ? 'Semua kategori pengeluaran sudah memiliki anggaran'
                : 'Atur batas anggaran kategori baru'
            }
            onClick={() => {
              setEditingBudget(null)
              setActionError(null)
              setModalOpen(true)
            }}
          >
            <Plus size={16} aria-hidden="true" />
            Atur Anggaran
          </button>
        </div>

        {overview.items.length > 0 && (
          <div style={{ marginTop: 12, display: 'flex', flexDirection: 'column', gap: 6 }}>
            <div className="budget-bar-track" aria-hidden="true">
              <div
                className={`budget-bar-fill ${overallStatus}`}
                style={{
                  transform: `scaleX(${Math.min(1, Math.max(0, overview.overallPercent / 100))})`,
                }}
              />
            </div>
            <div
              className="tabular"
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                fontSize: 12.5,
                color: 'var(--text-muted)',
              }}
            >
              <span>{Math.round(overview.overallPercent)}% terpakai</span>
              <span
                style={{
                  fontWeight: 600,
                  color: overview.totalRemaining < 0 ? 'var(--expense)' : 'var(--text-primary)',
                }}
              >
                {overview.totalRemaining < 0
                  ? `Lebih ${formatCurrency(Math.abs(overview.totalRemaining))}`
                  : `Sisa ${formatCurrency(overview.totalRemaining)}`}
              </span>
            </div>

            {dailySummary && (
              <div
                className="tabular"
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: 8,
                  fontSize: 12.5,
                  paddingTop: 6,
                  borderTop: '1px solid var(--border-subtle)',
                }}
              >
                <span style={{ color: 'var(--text-muted)' }}>
                  Batas aman harian ({dailySummary.remainingDays} hari tersisa)
                </span>
                <strong
                  style={{
                    color: overview.totalRemaining <= 0 ? 'var(--expense)' : 'var(--brand)',
                  }}
                >
                  {overview.totalRemaining <= 0
                    ? 'Anggaran terlampaui (Rp 0/hari)'
                    : `${formatCurrency(dailySummary.dailySafeToSpend)}/hari`}
                </strong>
              </div>
            )}
          </div>
        )}
      </section>

      {actionError && (
        <div className="error-box" role="alert">
          {actionError}
        </div>
      )}

      {overview.items.length === 0 ? (
        <div className="auth-stagger-2">
          <StateEmptyCard
            title="Belum ada anggaran bulanan"
            description="Tetapkan batas pengeluaran per kategori untuk memantau penggunaan dana setiap bulan secara otomatis."
            action={
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={availableCategories.length === 0}
                onClick={() => {
                  setEditingBudget(null)
                  setModalOpen(true)
                }}
              >
                <Plus size={15} aria-hidden="true" />
                Buat Anggaran Pertama
              </button>
            }
          />
        </div>
      ) : (
        <div key={`${period.year}-${period.month}`} className="budget-grid cascade-list">
          {overview.items.map((item) => {
            const color = sanitizeHexColor(item.colorHex)
            const barRatio = Math.min(1, Math.max(0, item.usagePercent / 100))
            return (
              <article
                key={item.categoryId}
                className="glass-card card-pad budget-card"
                style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <div
                    className="tx-icon"
                    style={{
                      width: 40,
                      height: 40,
                      borderRadius: 12,
                      background: `${color}22`,
                      color,
                      flexShrink: 0,
                    }}
                  >
                    <IconGlyph name={item.iconName} size={18} />
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <strong
                      style={{
                        fontSize: 14.5,
                        display: 'block',
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {item.categoryName}
                    </strong>
                    <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                      Peringatan di {item.alertThresholdPct}%
                    </div>
                  </div>
                  <span className={`budget-status-pill ${item.status}`}>
                    {STATUS_LABELS[item.status]}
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
                      fontSize: 13.5,
                      marginBottom: 6,
                    }}
                  >
                    <strong>
                      <AnimatedNumber value={item.spentAmount} />
                    </strong>
                    <span style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
                      batas <AnimatedNumber value={item.monthlyLimit} />
                    </span>
                  </div>

                  <div className="budget-bar-track" aria-hidden="true">
                    <div
                      className={`budget-bar-fill ${item.status}`}
                      style={{ transform: `scaleX(${barRatio})` }}
                    />
                  </div>

                  <div
                    className="tabular"
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      marginTop: 6,
                      fontSize: 12,
                      color: item.remainingAmount < 0 ? 'var(--expense)' : 'var(--text-muted)',
                      fontWeight: item.remainingAmount < 0 ? 600 : 500,
                    }}
                  >
                    <span>{Math.round(item.usagePercent)}% terpakai</span>
                    <span>
                      {item.remainingAmount < 0
                        ? `Lebih ${formatCurrency(Math.abs(item.remainingAmount))}`
                        : `Sisa ${formatCurrency(item.remainingAmount)}`}
                    </span>
                  </div>
                </div>

                <div style={{ display: 'flex', gap: 8, marginTop: 'auto' }}>
                  <button
                    type="button"
                    className="btn btn-sm"
                    style={{ flex: 1 }}
                    onClick={() => {
                      setEditingBudget(item)
                      setActionError(null)
                      setModalOpen(true)
                    }}
                  >
                    <Pencil size={14} aria-hidden="true" />
                    Ubah
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => {
                      setActionError(null)
                      setDeleteTarget(item)
                    }}
                    aria-label={`Hapus anggaran ${item.categoryName}`}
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

      <BudgetFormModal
        open={modalOpen}
        existing={editingBudget}
        periodKey={editingBudget?.isMonthOverride ? formatPeriodKey(period) : null}
        availableCategories={availableCategories}
        onClose={() => {
          setModalOpen(false)
          setEditingBudget(null)
        }}
        onSaved={triggerRefresh}
      />

      {deleteTarget && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="budget-delete-title"
          onClick={() => !deleting && setDeleteTarget(null)}
        >
          <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
            <h3 id="budget-delete-title" className="modal-title">
              Hapus Anggaran {deleteTarget.categoryName}?
            </h3>
            <p style={{ margin: 0, fontSize: 14, color: 'var(--text-muted)', lineHeight: 1.5 }}>
              Riwayat transaksi Anda tidak akan terhapus; hanya batas pengeluaran bulanan untuk
              kategori ini yang dihentikan.
            </p>
            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
              <button
                type="button"
                className="btn"
                disabled={deleting}
                onClick={() => setDeleteTarget(null)}
              >
                Batal
              </button>
              <button
                type="button"
                className="btn btn-danger"
                disabled={deleting}
                onClick={handleConfirmDelete}
              >
                {deleting ? 'Menghapus...' : 'Hapus Anggaran'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
