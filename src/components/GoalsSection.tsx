import { CheckCircle2, Plus, Target, Trash2 } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { AnimatedNumber } from './AnimatedNumber'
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
import { parseDateInputMiddayInTimezone } from '../lib/timezone'
import {
  allocateToGoal,
  computeGoalProgress,
  createGoal,
  deleteGoal,
  fetchGoals,
} from '../services/goalService'
import { showToast } from '../services/toastService'
import { fetchWallets } from '../services/walletService'
import { DompetkuError, type SavingsGoal, type Wallet } from '../types/dompetku'

const QUICK_ALLOCATE_AMOUNTS = [50_000, 100_000, 500_000] as const

export function GoalsSection() {
  const { refreshNonce, triggerRefresh } = useDompetku()
  const isOnline = useOnlineStatus()

  const [formOpen, setFormOpen] = useState(false)
  const [allocateTarget, setAllocateTarget] = useState<SavingsGoal | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<SavingsGoal | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [modalError, setModalError] = useState<string | null>(null)

  const [name, setName] = useState('')
  const [targetAmountText, setTargetAmountText] = useState('')
  const [initialAmountText, setInitialAmountText] = useState('')
  const [walletId, setWalletId] = useState('')
  const [targetDateText, setTargetDateText] = useState('')
  const [note, setNote] = useState('')

  const [deltaAmountText, setDeltaAmountText] = useState('')

  const state = useAsyncData(
    async () => {
      const [goals, wallets] = await Promise.all([fetchGoals(), fetchWallets(false)])
      return { goals, wallets }
    },
    [refreshNonce],
    'section:goals',
  )

  const goals = state.data?.goals ?? []
  const wallets = state.data?.wallets ?? []
  const walletById = new Map<string, Wallet>(wallets.map((w) => [w.id, w]))

  const totalSaved = goals.reduce((sum, g) => sum + g.currentAmount, 0)
  const completedCount = goals.filter((g) => g.status === 'completed').length

  useEffect(() => {
    if (!formOpen && !allocateTarget && !deleteTarget) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || submitting) return
      setFormOpen(false)
      setAllocateTarget(null)
      setDeleteTarget(null)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [formOpen, allocateTarget, deleteTarget, submitting])

  const openCreateModal = () => {
    setName('')
    setTargetAmountText('')
    setInitialAmountText('')
    setWalletId(wallets[0]?.id ?? '')
    setTargetDateText('')
    setNote('')
    setModalError(null)
    setFormOpen(true)
  }

  const openAllocateModal = (goal: SavingsGoal) => {
    setDeltaAmountText('')
    setModalError(null)
    setAllocateTarget(goal)
  }

  const handleCreateSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (!isOnline) {
      setModalError('Sambungkan internet untuk menambahkan target tabungan.')
      return
    }
    const targetAmount = parseCurrencyInput(targetAmountText)
    if (!targetAmount || targetAmount <= 0) {
      setModalError('Nominal target harus lebih besar dari Rp 0.')
      return
    }
    if (!walletId) {
      setModalError('Pilih dompet penampung terlebih dahulu.')
      return
    }
    const currentAmount = parseCurrencyInput(initialAmountText) ?? 0
    const parsedTargetDate = targetDateText ? parseDateInputMiddayInTimezone(targetDateText) : null
    if (targetDateText && !parsedTargetDate) {
      setModalError('Tanggal target tidak valid.')
      return
    }

    setSubmitting(true)
    setModalError(null)
    try {
      const created = await createGoal({
        walletId,
        name,
        targetAmount,
        currentAmount,
        targetDate: parsedTargetDate,
        note: note.trim() || null,
      })
      setFormOpen(false)
      triggerRefresh()
      showToast({
        tone: 'success',
        title: 'Target tabungan ditambahkan',
        description: `${created.name} (${formatCurrency(created.targetAmount)})`,
      })
    } catch (err) {
      setModalError(err instanceof DompetkuError ? err.message : 'Gagal menyimpan target tabungan.')
    } finally {
      setSubmitting(false)
    }
  }

  const handleAllocateSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (!allocateTarget) return
    if (!isOnline) {
      setModalError('Sambungkan internet untuk memperbarui saldo target.')
      return
    }
    const delta = parseCurrencyInput(deltaAmountText)
    if (!delta || delta <= 0) {
      setModalError('Nominal tambahan harus lebih besar dari Rp 0.')
      return
    }

    setSubmitting(true)
    setModalError(null)
    try {
      const updated = await allocateToGoal(allocateTarget.id, delta)
      setAllocateTarget(null)
      triggerRefresh()
      showToast({
        tone: 'success',
        title: updated.status === 'completed' ? 'Target tabungan tercapai' : 'Tabungan ditambahkan',
        description: `${updated.name}: ${formatCurrency(updated.currentAmount)} dari ${formatCurrency(updated.targetAmount)}`,
      })
    } catch (err) {
      setModalError(err instanceof DompetkuError ? err.message : 'Gagal menambah tabungan.')
    } finally {
      setSubmitting(false)
    }
  }

  const handleDeleteGoal = async () => {
    if (!deleteTarget) return
    setSubmitting(true)
    setModalError(null)
    try {
      await deleteGoal(deleteTarget.id)
      const deletedName = deleteTarget.name
      setDeleteTarget(null)
      triggerRefresh()
      showToast({ tone: 'info', title: 'Target dihapus', description: deletedName })
    } catch (err) {
      setModalError(err instanceof DompetkuError ? err.message : 'Gagal menghapus target.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <>
      <section className="glass-card card-pad strip-bar auth-stagger-1" aria-label="Ringkasan target tabungan">
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <span style={{ fontSize: 12.5, color: 'var(--text-muted)', fontWeight: 500 }}>
              Total Terkumpul di Target
            </span>
            <span className="pill-badge tabular">
              {goals.length} target ({completedCount} tercapai)
            </span>
          </div>
          <div className="tabular" style={{ fontSize: 24, fontWeight: 700, marginTop: 4 }}>
            <AnimatedNumber value={totalSaved} />
          </div>
        </div>

        <button
          type="button"
          className="btn btn-primary"
          disabled={!isOnline || wallets.length === 0}
          onClick={openCreateModal}
        >
          <Plus size={16} aria-hidden="true" />
          Tambah Target
        </button>
      </section>

      {state.loading && !state.data ? (
        <StateLoadingCard message="Memuat target tabungan..." minHeight={180} />
      ) : state.error ? (
        <StateErrorCard message={state.error} onRetry={state.reload} />
      ) : goals.length === 0 ? (
        <StateEmptyCard
          title="Belum ada target tabungan"
          description="Catat target seperti dana darurat, laptop, atau liburan agar progres tabungan mudah dipantau."
          action={
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={!isOnline || wallets.length === 0}
              onClick={openCreateModal}
            >
              <Plus size={15} aria-hidden="true" />
              Buat Target Pertama
            </button>
          }
        />
      ) : (
        <div className="wallets-grid cascade-list">
          {goals.map((goal) => {
            const progress = computeGoalProgress(goal)
            const walletName = walletById.get(goal.walletId)?.name ?? 'Dompet'
            const ratio = Math.min(1, Math.max(0, progress.percent / 100))
            const isCompleted = goal.status === 'completed'

            return (
              <article
                key={goal.id}
                className="glass-card card-pad"
                style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
                  <div style={{ minWidth: 0 }}>
                    <strong style={{ fontSize: 15, display: 'block', overflowWrap: 'anywhere' }}>
                      {goal.name}
                    </strong>
                    <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 2, overflowWrap: 'anywhere' }}>
                      {walletName}
                      {goal.targetDate ? ` · Target ${formatShortDate(goal.targetDate)}` : ''}
                    </div>
                  </div>
                  <span className={`budget-status-pill ${isCompleted ? 'safe' : ''}`} style={!isCompleted ? { background: 'var(--transfer-bg)', color: 'var(--transfer)', gap: 4 } : { gap: 4 }}>
                    {isCompleted ? (
                      <CheckCircle2 size={13} aria-hidden="true" />
                    ) : (
                      <Target size={13} aria-hidden="true" />
                    )}
                    {isCompleted ? 'Tercapai' : 'Aktif'}
                  </span>
                </div>

                <div>
                  <div
                    className="tabular"
                    style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8, fontSize: 13 }}
                  >
                    <strong>{formatCurrency(goal.currentAmount)}</strong>
                    <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                      dari {formatCurrency(goal.targetAmount)} ({Math.round(progress.percent)}%)
                    </span>
                  </div>
                  <div className="budget-bar-track" style={{ marginTop: 6 }} aria-hidden="true">
                    <div className="budget-bar-fill safe" style={{ transform: `scaleX(${ratio})` }} />
                  </div>
                </div>

                {progress.suggestedMonthlySaving !== null && (
                  <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                    Estimasi nabung: <strong className="tabular">{formatCurrency(progress.suggestedMonthlySaving)}/bulan</strong>
                  </div>
                )}

                {goal.note && (
                  <p style={{ margin: 0, fontSize: 12.5, color: 'var(--text-muted)', lineHeight: 1.45, overflowWrap: 'anywhere' }}>
                    {goal.note}
                  </p>
                )}

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, paddingTop: 4, borderTop: '1px solid var(--border-subtle)' }}>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={!isOnline}
                    onClick={() => openAllocateModal(goal)}
                  >
                    <Plus size={14} aria-hidden="true" />
                    Nabung
                  </button>
                  <button
                    type="button"
                    className="icon-btn danger"
                    aria-label={`Hapus target ${goal.name}`}
                    disabled={!isOnline}
                    onClick={() => {
                      setModalError(null)
                      setDeleteTarget(goal)
                    }}
                  >
                    <Trash2 size={15} aria-hidden="true" />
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
          aria-labelledby="goal-form-title"
          onClick={() => !submitting && setFormOpen(false)}
        >
          <form className="modal-panel stack-col" onClick={(e) => e.stopPropagation()} onSubmit={handleCreateSubmit}>
            <h3 id="goal-form-title" className="modal-title">
              Tambah Target Tabungan
            </h3>

            <label className="field">
              <span className="field-label">Nama target</span>
              <input
                type="text"
                className="input"
                maxLength={80}
                placeholder="Contoh: Dana Darurat"
                value={name}
                disabled={submitting}
                onChange={(e) => setName(e.target.value)}
                required
                autoFocus
              />
            </label>

            <label className="field">
              <span className="field-label">Nominal target (Rp)</span>
              <input
                type="text"
                inputMode="numeric"
                className="input mono"
                placeholder="Contoh: 10.000.000"
                value={targetAmountText}
                disabled={submitting}
                onChange={(e) => setTargetAmountText(formatRupiahInput(e.target.value))}
                required
              />
            </label>

            <label className="field">
              <span className="field-label">Saldo awal target (opsional)</span>
              <input
                type="text"
                inputMode="numeric"
                className="input mono"
                placeholder="0"
                value={initialAmountText}
                disabled={submitting}
                onChange={(e) => setInitialAmountText(formatRupiahInput(e.target.value))}
              />
            </label>

            <label className="field">
              <span className="field-label">Dompet penampung</span>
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
            </label>

            <label className="field">
              <span className="field-label">Target tercapai tanggal (opsional)</span>
              <input
                type="date"
                className="input"
                value={targetDateText}
                disabled={submitting}
                onChange={(e) => setTargetDateText(e.target.value)}
              />
            </label>

            <label className="field">
              <span className="field-label">Catatan (opsional)</span>
              <input
                type="text"
                className="input"
                maxLength={280}
                placeholder="Contoh: Sisihkan tiap gajian"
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

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
              <button type="button" className="btn" disabled={submitting} onClick={() => setFormOpen(false)}>
                Batal
              </button>
              <button type="submit" className="btn btn-primary" disabled={submitting}>
                {submitting ? 'Menyimpan...' : 'Simpan Target'}
              </button>
            </div>
          </form>
        </div>
      )}

      {allocateTarget && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="goal-allocate-title"
          onClick={() => !submitting && setAllocateTarget(null)}
        >
          <form className="modal-panel stack-col" onClick={(e) => e.stopPropagation()} onSubmit={handleAllocateSubmit}>
            <h3 id="goal-allocate-title" className="modal-title">
              Tambah Tabungan: {allocateTarget.name}
            </h3>

            <p style={{ margin: 0, fontSize: 13, color: 'var(--text-muted)' }}>
              Terkumpul saat ini <strong className="tabular">{formatCurrency(allocateTarget.currentAmount)}</strong> dari{' '}
              <strong className="tabular">{formatCurrency(allocateTarget.targetAmount)}</strong>.
            </p>

            <label className="field">
              <span className="field-label">Nominal tambahan (Rp)</span>
              <input
                type="text"
                inputMode="numeric"
                className="input mono"
                placeholder="Contoh: 250.000"
                value={deltaAmountText}
                disabled={submitting}
                onChange={(e) => setDeltaAmountText(formatRupiahInput(e.target.value))}
                autoFocus
              />
            </label>

            <div className="quick-chip-row" role="group" aria-label="Pilih cepat nominal tabungan">
              {QUICK_ALLOCATE_AMOUNTS.map((delta) => (
                <button
                  key={delta}
                  type="button"
                  className="chip-btn quick-chip"
                  disabled={submitting}
                  onClick={() => {
                    const current = parseCurrencyInput(deltaAmountText) ?? 0
                    setDeltaAmountText(formatRupiahInput(String(current + delta)))
                  }}
                >
                  +{delta / 1000}rb
                </button>
              ))}
            </div>

            {modalError && (
              <div className="error-box" role="alert">
                {modalError}
              </div>
            )}

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
              <button type="button" className="btn" disabled={submitting} onClick={() => setAllocateTarget(null)}>
                Batal
              </button>
              <button type="submit" className="btn btn-primary" disabled={submitting}>
                {submitting ? 'Menyimpan...' : 'Simpan Tabungan'}
              </button>
            </div>
          </form>
        </div>
      )}

      {deleteTarget && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="goal-delete-title"
          onClick={() => !submitting && setDeleteTarget(null)}
        >
          <div className="modal-panel stack-col" onClick={(e) => e.stopPropagation()}>
            <h3 id="goal-delete-title" className="modal-title">
              Hapus target tabungan?
            </h3>
            <p style={{ margin: 0, fontSize: 13.5, color: 'var(--text-muted)', lineHeight: 1.5 }}>
              Target <strong>{deleteTarget.name}</strong> akan dihapus. Saldo dompet asli Anda tetap aman dan tidak berubah.
            </p>
            {modalError && (
              <div className="error-box" role="alert">
                {modalError}
              </div>
            )}
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
              <button type="button" className="btn" disabled={submitting} onClick={() => setDeleteTarget(null)}>
                Batal
              </button>
              <button type="button" className="btn btn-danger" disabled={submitting} onClick={() => void handleDeleteGoal()}>
                {submitting ? 'Menghapus...' : 'Hapus Target'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
