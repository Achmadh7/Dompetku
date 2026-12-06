import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  CalendarClock,
  Eye,
  EyeOff,
  Pencil,
  Search,
  Wallet as WalletIcon,
  X,
} from 'lucide-react'
import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { AnimatedNumber, CurtainMask } from '../components/AnimatedNumber'
import { IconGlyph } from '../components/IconGlyph'
import { MonthSelectorBar } from '../components/MonthSelectorBar'
import {
  StateEmptyCard,
  StateErrorCard,
  StateLoadingCard,
} from '../components/StateViews'
import { WalletFormModal } from '../components/WalletFormModal'
import { useAsyncData } from '../hooks/useAsyncData'
import { useDebounce } from '../hooks/useDebounce'
import { useDompetku } from '../hooks/useDompetkuData'
import { useOnlineStatus } from '../hooks/useOnlineStatus'
import {
  formatCurrency,
  formatDateGroupHeader,
  formatRupiahInput,
  formatShortDate,
  formatShortPeriodLabel,
  formatTime,
  getCurrentMonthPeriod,
  parseCurrencyInput,
} from '../lib/formatters'
import { formatPeriodKey, getActiveUserTimezone, getDatePartsInTimezone } from '../lib/timezone'
import { fetchMonthlySummary } from '../services/analyticsService'
import { fetchBills, payBill } from '../services/billService'
import { fetchBudgetOverview, getBudgetHealthStatus } from '../services/budgetService'
import { fetchCategories } from '../services/categoryService'
import { fetchInstallments, payInstallment } from '../services/installmentService'
import { syncDeviceReminderNotifications } from '../services/reminderService'
import { showToast } from '../services/toastService'
import { fetchMonthlyTransactions } from '../services/transactionService'
import { fetchWallets } from '../services/walletService'
import {
  DompetkuError,
  getTransactionDisplayTitle,
  type BillItem,
  type Category,
  type InstallmentItem,
  type TransactionItem,
  type TransactionType,
  type Wallet,
} from '../types/dompetku'

interface QuickPayTarget {
  kind: 'bill' | 'installment'
  id: string
  title: string
  defaultAmount: number
  walletId: string
  categoryId: string
  defaultNote: string
}

interface DashboardObligationItem {
  key: string
  kind: 'bill' | 'installment'
  id: string
  title: string
  amount: number
  walletId: string
  categoryId: string
  nextDueDate: Date
  badgeLabel: string
  badgeTone: 'safe' | 'warning' | 'exceeded'
  isPaidCurrentMonth: boolean
  defaultNote: string
}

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

function getDueDayStatus(
  dueDate: Date,
  fallbackLabel: string,
): { label: string; tone: 'safe' | 'warning' | 'exceeded' } {
  const tz = getActiveUserTimezone()
  const dueParts = getDatePartsInTimezone(dueDate, tz)
  const todayParts = getDatePartsInTimezone(new Date(), tz)
  const diffDays = Math.round(
    (Date.UTC(dueParts.year, dueParts.month - 1, dueParts.day) -
      Date.UTC(todayParts.year, todayParts.month - 1, todayParts.day)) /
      86_400_000,
  )
  if (diffDays < 0) return { label: `Terlewat ${Math.abs(diffDays)} hr`, tone: 'exceeded' }
  if (diffDays === 0) return { label: 'Hari ini', tone: 'warning' }
  if (diffDays === 1) return { label: 'Besok', tone: 'warning' }
  return { label: fallbackLabel, tone: 'safe' }
}

export function DashboardPage() {
  const { period, refreshNonce, triggerRefresh, openCreateTransaction, openEditTransaction } =
    useDompetku()
  const isOnline = useOnlineStatus()

  const [typeFilter, setTypeFilter] = useState<TransactionType | 'all'>('all')
  const [searchInput, setSearchInput] = useState('')
  const debouncedSearch = useDebounce(searchInput, 220)
  const [editingWallet, setEditingWallet] = useState<Wallet | null>(null)
  const [hideBalance, setHideBalance] = useState(false)
  const [payingTarget, setPayingTarget] = useState<QuickPayTarget | null>(null)
  const [payAmountText, setPayAmountText] = useState('')
  const [payDateText, setPayDateText] = useState(() => toDateInputValue(new Date()))
  const [payWalletId, setPayWalletId] = useState('')
  const [payCategoryId, setPayCategoryId] = useState('')
  const [payNote, setPayNote] = useState('')
  const [paySubmitting, setPaySubmitting] = useState(false)
  const [payError, setPayError] = useState<string | null>(null)

  const summaryState = useAsyncData(
    () => fetchMonthlySummary(period),
    [period.year, period.month, refreshNonce],
  )
  const walletsState = useAsyncData(() => fetchWallets(false), [refreshNonce])
  const txState = useAsyncData(
    () => fetchMonthlyTransactions(period),
    [period.year, period.month, refreshNonce],
  )
  const budgetState = useAsyncData(
    () => fetchBudgetOverview(period),
    [period.year, period.month, refreshNonce],
  )
  const obligationsState = useAsyncData(async () => {
    const [bills, installments, categories] = await Promise.all([
      fetchBills().catch(() => [] as BillItem[]),
      fetchInstallments().catch(() => [] as InstallmentItem[]),
      fetchCategories(false).catch(() => [] as Category[]),
    ])
    return {
      bills,
      installments,
      expenseCategories: categories.filter((c) => c.type === 'expense'),
    }
  }, [refreshNonce])

  const filteredTransactions = useMemo(() => {
    const list = txState.data ?? []
    const q = debouncedSearch.trim().toLowerCase()

    return list.filter((item) => {
      if (typeFilter !== 'all' && item.type !== typeFilter) return false
      if (q) {
        const haystack = [
          getTransactionDisplayTitle(item),
          item.note ?? '',
          item.walletName ?? '',
          item.destinationWalletName ?? '',
        ]
          .join(' ')
          .toLowerCase()
        if (!haystack.includes(q)) return false
      }
      return true
    })
  }, [txState.data, typeFilter, debouncedSearch])

  const groupedTransactions = useMemo(() => {
    const groups: Array<{ header: string; items: TransactionItem[] }> = []
    for (const item of filteredTransactions) {
      const header = formatDateGroupHeader(item.transactionDate)
      const last = groups[groups.length - 1]
      if (last && last.header === header) {
        last.items.push(item)
      } else {
        groups.push({ header, items: [item] })
      }
    }
    return groups
  }, [filteredTransactions])

  const activeWallets = walletsState.data ?? []
  const walletById = useMemo(
    () => new Map(activeWallets.map((w) => [w.id, w])),
    [activeWallets],
  )
  const expenseCategories = obligationsState.data?.expenseCategories ?? []
  const primaryWallet = activeWallets[0] ?? null
  const displayedWallets = activeWallets.slice(0, 2)
  const totalTxCount = txState.data?.length ?? 0
  const hasActiveFilters = typeFilter !== 'all' || searchInput.trim().length > 0

  const currentPeriod = getCurrentMonthPeriod()
  const currentPeriodKey = formatPeriodKey(currentPeriod)
  const currentMonthShort = formatShortPeriodLabel(currentPeriod)

  const upcomingObligations = useMemo(() => {
    const bills = obligationsState.data?.bills ?? []
    const installments = obligationsState.data?.installments ?? []
    const items: DashboardObligationItem[] = []

    for (const bill of bills) {
      if (!bill.isActive) continue
      const paidNow = bill.lastPaidPeriod === currentPeriodKey
      const status = paidNow
        ? { label: `Lunas ${currentMonthShort}`, tone: 'safe' as const }
        : getDueDayStatus(bill.nextDueDate, `Tgl ${bill.dueDay}`)
      items.push({
        key: `bill_${bill.id}`,
        kind: 'bill',
        id: bill.id,
        title: bill.title,
        amount: bill.amount,
        walletId: bill.walletId,
        categoryId: bill.categoryId,
        nextDueDate: bill.nextDueDate,
        badgeLabel: status.label,
        badgeTone: status.tone,
        isPaidCurrentMonth: paidNow,
        defaultNote: `Tagihan ${bill.title}`,
      })
    }

    for (const inst of installments) {
      if (inst.status !== 'active') continue
      const status = getDueDayStatus(inst.nextDueDate, formatShortDate(inst.nextDueDate))
      items.push({
        key: `inst_${inst.id}`,
        kind: 'installment',
        id: inst.id,
        title: `${inst.title} (${inst.paidCount + 1}/${inst.totalTenor})`,
        amount: inst.installmentAmount,
        walletId: inst.walletId,
        categoryId: inst.categoryId,
        nextDueDate: inst.nextDueDate,
        badgeLabel: status.label,
        badgeTone: status.tone,
        isPaidCurrentMonth: false,
        defaultNote: `Cicilan ${inst.paidCount + 1}/${inst.totalTenor} - ${inst.title}`,
      })
    }

    return items.sort((a, b) => {
      if (a.isPaidCurrentMonth !== b.isPaidCurrentMonth) {
        return a.isPaidCurrentMonth ? 1 : -1
      }
      return a.nextDueDate.getTime() - b.nextDueDate.getTime()
    })
  }, [obligationsState.data, currentPeriodKey, currentMonthShort])

  useEffect(() => {
    if (!payingTarget) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !paySubmitting) setPayingTarget(null)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [payingTarget, paySubmitting])

  const openQuickPay = (item: DashboardObligationItem) => {
    setPayingTarget({
      kind: item.kind,
      id: item.id,
      title: item.title,
      defaultAmount: item.amount,
      walletId: item.walletId,
      categoryId: item.categoryId,
      defaultNote: item.defaultNote,
    })
    setPayAmountText(formatCurrency(item.amount, { withPrefix: false }))
    setPayDateText(toDateInputValue(new Date()))
    setPayWalletId(walletById.has(item.walletId) ? item.walletId : (activeWallets[0]?.id ?? ''))
    setPayCategoryId(
      expenseCategories.some((c) => c.id === item.categoryId)
        ? item.categoryId
        : (expenseCategories[0]?.id ?? ''),
    )
    setPayNote(item.defaultNote.slice(0, 200))
    setPayError(null)
  }

  const handleQuickPaySubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (!payingTarget) return
    if (!isOnline) {
      setPayError('Sambungkan internet untuk mencatat pembayaran.')
      return
    }
    const amount = parseCurrencyInput(payAmountText)
    const payDate = parseDateInputMidday(payDateText)
    if (!amount || amount <= 0) {
      setPayError('Nominal pembayaran harus lebih dari Rp 0.')
      return
    }
    if (!payWalletId) {
      setPayError('Pilih dompet pembayar.')
      return
    }
    if (!payCategoryId) {
      setPayError('Pilih kategori pengeluaran.')
      return
    }
    if (!payDate) {
      setPayError('Tanggal pembayaran tidak valid.')
      return
    }

    setPaySubmitting(true)
    setPayError(null)
    try {
      if (payingTarget.kind === 'bill') {
        await payBill({
          billId: payingTarget.id,
          amount,
          walletId: payWalletId,
          categoryId: payCategoryId,
          date: payDate,
          note: payNote.trim() || undefined,
        })
      } else {
        await payInstallment({
          installmentId: payingTarget.id,
          amount,
          walletId: payWalletId,
          categoryId: payCategoryId,
          date: payDate,
          note: payNote.trim() || undefined,
        })
      }
      const paidTitle = payingTarget.title
      setPayingTarget(null)
      triggerRefresh()
      void Promise.all([
        fetchBills().catch(() => []),
        fetchInstallments().catch(() => []),
      ])
        .then(([bills, installments]) => syncDeviceReminderNotifications({ bills, installments }))
        .catch(() => undefined)
      showToast({
        tone: 'success',
        title: `${paidTitle} dicatat lunas`,
        description: `Terbayar tgl ${formatShortDate(payDate)} sebesar ${formatCurrency(amount)}.`,
      })
    } catch (err) {
      const msg = err instanceof DompetkuError ? err.message : 'Gagal mencatat pembayaran.'
      setPayError(msg)
      showToast({ tone: 'error', title: 'Gagal membayar', description: msg })
    } finally {
      setPaySubmitting(false)
    }
  }

  const renderBalanceCard = () => {
    if (summaryState.loading && !summaryState.data) {
      return <StateLoadingCard message="Memuat saldo dompet..." minHeight={184} />
    }
    if (summaryState.error) {
      return <StateErrorCard message={summaryState.error} onRetry={summaryState.reload} />
    }
    const s = summaryState.data
    if (!s) return null

    return (
      <section className="glass-card card-pad" aria-label="Total saldo dompet">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <span style={{ fontSize: 12.5, color: 'var(--text-muted)', fontWeight: 500 }}>
            Total Saldo Semua Dompet
          </span>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            {primaryWallet && (
              <button
                type="button"
                className="icon-btn"
                title={`Ubah saldo awal ${primaryWallet.name}`}
                aria-label={`Ubah saldo awal ${primaryWallet.name}`}
                onClick={() => setEditingWallet(primaryWallet)}
              >
                <Pencil size={15} />
              </button>
            )}
            <button
              type="button"
              className={`icon-btn eye-toggle-btn${hideBalance ? ' is-masked' : ''}`}
              aria-pressed={hideBalance}
              title={hideBalance ? 'Tampilkan saldo' : 'Sembunyikan saldo'}
              aria-label={hideBalance ? 'Tampilkan saldo' : 'Sembunyikan saldo'}
              onClick={() => setHideBalance((prev) => !prev)}
            >
              {hideBalance ? <Eye size={16} /> : <EyeOff size={16} />}
            </button>
          </div>
        </div>

        <div
          className="tabular"
          style={{ fontSize: 25, fontWeight: 700, marginTop: 2, letterSpacing: '-0.025em' }}
        >
          <AnimatedNumber value={s.totalWalletBalance} masked={hideBalance} />
        </div>

        {displayedWallets.length > 0 && (
          <div
            className={`wallet-pair${displayedWallets.length === 1 ? ' single' : ''}`}
            role="group"
            aria-label="Ringkasan dompet utama"
          >
            {displayedWallets.map((wallet, idx) => (
              <button
                key={wallet.id}
                type="button"
                className={`w-tile ${idx === 0 ? 'teal' : 'slate'}`}
                onClick={() => setEditingWallet(wallet)}
                aria-label={`Dompet ${wallet.name}: ${formatCurrency(wallet.currentBalance)}`}
              >
                <div className="w-tile-head">
                  <span className="w-tile-name">{wallet.name.toUpperCase()}</span>
                  <span className="w-tile-tag">{idx === 0 ? 'Utama' : 'Aktif'}</span>
                </div>
                <div className="tabular w-tile-bal">
                  <AnimatedNumber value={wallet.currentBalance} masked={hideBalance} />
                </div>
              </button>
            ))}
          </div>
        )}
      </section>
    )
  }

  const renderExpenseOverview = () => {
    if (summaryState.loading && !summaryState.data) {
      return <StateLoadingCard message="Memuat ringkasan pengeluaran..." minHeight={164} />
    }
    if (summaryState.error) {
      return <StateErrorCard message={summaryState.error} onRetry={summaryState.reload} />
    }
    const s = summaryState.data
    if (!s) return null

    const netLabel =
      s.netCashflow > 0 ? 'Surplus' : s.netCashflow < 0 ? 'Defisit' : 'Seimbang'
    const netColor =
      s.netCashflow > 0 ? 'var(--brand)' : s.netCashflow < 0 ? 'var(--expense)' : 'var(--text-primary)'

    return (
      <section className="dark-overview" aria-label="Ringkasan pengeluaran">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <strong style={{ fontSize: 15 }}>Ringkasan Pengeluaran</strong>
          <span
            className="tabular"
            style={{ fontSize: 12, color: '#5EEAD4', fontWeight: 600 }}
          >
            <AnimatedNumber
              value={s.totalIncome}
              format={(n) => `Masuk ${formatCurrency(n)}`}
              masked={hideBalance}
              maskText="Masuk Rp ••••••"
              align="end"
            />
          </span>
        </div>

        <div
          className="tabular"
          style={{ fontSize: 25, fontWeight: 700, letterSpacing: '-0.02em' }}
        >
          <AnimatedNumber value={s.totalExpense} masked={hideBalance} />
        </div>

        <div className="kpi-1card">
          <div className="kpi-surplus-cell">
            <span style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--text-muted)' }}>
              {netLabel}
            </span>
            <span
              className="tabular"
              style={{ fontSize: 15.5, fontWeight: 700, color: netColor, whiteSpace: 'nowrap' }}
            >
              <AnimatedNumber
                value={s.netCashflow}
                format={(n) => formatCurrency(n, { showPlusSign: n > 0 })}
                masked={hideBalance}
              />
            </span>
          </div>
          <div className="kpi-sub-row">
            <div className="kpi-sub-item">
              <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>Transaksi</span>
              <strong className="tabular" style={{ fontSize: 12.5 }}>
                <AnimatedNumber value={totalTxCount} format={(n) => `${n} Kali`} />
              </strong>
            </div>
            <div className="kpi-sub-item">
              <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>Dompet</span>
              <strong className="tabular" style={{ fontSize: 12.5 }}>
                <AnimatedNumber value={activeWallets.length} format={(n) => `${n} Aktif`} />
              </strong>
            </div>
          </div>
        </div>
      </section>
    )
  }

  const renderBudgetOverview = () => {
    const b = budgetState.data
    if (!b || b.items.length === 0) return null

    const status = getBudgetHealthStatus(b.totalSpent, b.totalLimit, 80)
    const barRatio = Math.min(1, Math.max(0, b.overallPercent / 100))

    return (
      <section className="glass-card card-pad" aria-label="Ringkasan status anggaran">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <strong style={{ fontSize: 14.5 }}>Status Anggaran</strong>
          <Link
            to="/anggaran"
            style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--brand)', textDecoration: 'none' }}
          >
            Lihat semua
          </Link>
        </div>

        <div
          className="tabular"
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'baseline',
            gap: 8,
            marginTop: 8,
            fontSize: 13,
          }}
        >
          <strong>
            <AnimatedNumber value={b.totalSpent} masked={hideBalance} />
          </strong>
          <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
            dari <AnimatedNumber value={b.totalLimit} masked={hideBalance} />
          </span>
        </div>

        <div className="budget-bar-track" style={{ marginTop: 7 }} aria-hidden="true">
          <div
            className={`budget-bar-fill ${status}`}
            style={{ transform: `scaleX(${barRatio})` }}
          />
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 8, fontSize: 12 }}>
          {b.exceededCount > 0 && (
            <span className="budget-status-pill exceeded">{b.exceededCount} terlampaui</span>
          )}
          {b.warningCount > 0 && (
            <span className="budget-status-pill warning">{b.warningCount} mendekati batas</span>
          )}
          {b.exceededCount === 0 && b.warningCount === 0 && (
            <span className="budget-status-pill safe">{b.items.length} anggaran aman</span>
          )}
        </div>
      </section>
    )
  }

  const renderObligationsOverview = () => {
    const previewItems = upcomingObligations.slice(0, 4)
    const activeBillList = (obligationsState.data?.bills ?? []).filter((b) => b.isActive)
    const paidBillsCount = activeBillList.filter((b) => b.lastPaidPeriod === currentPeriodKey).length

    return (
      <section className="glass-card card-pad" aria-label="Tagihan dan jatuh tempo">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <div>
            <strong style={{ fontSize: 14.5 }}>Tagihan &amp; Jatuh Tempo</strong>
            {activeBillList.length > 0 && (
              <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 2 }}>
                {paidBillsCount}/{activeBillList.length} tagihan lunas {currentMonthShort}
              </div>
            )}
          </div>
          <Link
            to="/dompet?tab=tagihan"
            style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--brand)', textDecoration: 'none' }}
          >
            Kelola
          </Link>
        </div>

        {previewItems.length === 0 ? (
          <div style={{ padding: '14px 4px 4px', textAlign: 'center' }}>
            <div style={{ fontSize: 13, fontWeight: 600 }}>Belum ada tagihan terjadwal</div>
            <p style={{ margin: '4px 0 10px', fontSize: 12, color: 'var(--text-muted)', lineHeight: 1.45 }}>
              Catat daftar tagihan bulanan atau cicilan untuk pantau jatuh tempo H-1 di sini.
            </p>
            <Link to="/dompet?tab=tagihan" className="btn btn-sm">
              Atur Tagihan
            </Link>
          </div>
        ) : (
          <div className="dash-bill-list">
            {previewItems.map((item) => {
              const walletName = walletById.get(item.walletId)?.name ?? 'Dompet'
              const amountFormatted = formatCurrency(item.amount)
              return (
                <div
                  key={item.key}
                  className="dash-bill-row"
                  style={{ opacity: item.isPaidCurrentMonth ? 0.72 : 1 }}
                >
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      <strong
                        style={{
                          fontSize: 13,
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          maxWidth: '100%',
                        }}
                      >
                        {item.title}
                      </strong>
                      <span className={`budget-status-pill ${item.badgeTone}`}>
                        {item.badgeLabel}
                      </span>
                    </div>
                    <div className="tabular" style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                      <CurtainMask
                        masked={hideBalance}
                        maskText="Rp ••••••"
                        srText={amountFormatted}
                      >
                        {amountFormatted}
                      </CurtainMask>
                      <span> &middot; {walletName}</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    className="dash-bill-pay-btn"
                    onClick={() => openQuickPay(item)}
                  >
                    Bayar
                  </button>
                </div>
              )
            })}
            {upcomingObligations.length > 4 && (
              <Link
                to="/dompet?tab=tagihan"
                style={{
                  fontSize: 12,
                  fontWeight: 600,
                  color: 'var(--brand)',
                  textAlign: 'center',
                  textDecoration: 'none',
                  paddingTop: 2,
                }}
              >
                +{upcomingObligations.length - 4} jadwal lainnya
              </Link>
            )}
          </div>
        )}
      </section>
    )
  }

  return (
    <>
      <div className="dash-grid">
        {/* Column 1: Total Balance + Wallet Tiles + 4 Quick Actions + Expense Overview */}
        <div className="stack-col auth-stagger-2 dash-col-summary">
          {renderBalanceCard()}

          <div className="qa4-grid" role="group" aria-label="Aksi cepat pencatatan">
            <button
              type="button"
              className="qa4-tile"
              onClick={() => openCreateTransaction('income')}
            >
              <span className="qa4-icon income" aria-hidden="true">
                <ArrowDownLeft size={16} />
              </span>
              <span className="qa4-label">Masuk</span>
            </button>

            <button
              type="button"
              className="qa4-tile"
              onClick={() => openCreateTransaction('expense')}
            >
              <span className="qa4-icon expense" aria-hidden="true">
                <ArrowUpRight size={16} />
              </span>
              <span className="qa4-label">Keluar</span>
            </button>

            <Link to="/dompet?tab=tagihan" className="qa4-tile">
              <span className="qa4-icon transfer" aria-hidden="true">
                <CalendarClock size={16} />
              </span>
              <span className="qa4-label">Tagihan</span>
            </Link>

            <Link to="/dompet" className="qa4-tile">
              <span className="qa4-icon wallet" aria-hidden="true">
                <WalletIcon size={16} />
              </span>
              <span className="qa4-label">Dompet</span>
            </Link>
          </div>

          {renderExpenseOverview()}
        </div>

        {/* Column 2: Wide Activity History */}
        <div className="stack-col auth-stagger-3 dash-col-activity">
          <section className="glass-card" style={{ overflow: 'hidden' }} aria-label="Riwayat transaksi">
            <div className="tx-card-head">
              <div className="tx-card-title-row">
                <strong style={{ fontSize: 15 }}>Aktivitas Terkini</strong>
                <div className="tx-card-meta-group">
                  <MonthSelectorBar compact />
                  <span className="pill-badge tabular">
                    <AnimatedNumber
                      value={filteredTransactions.length}
                      format={(n) => `${n} transaksi`}
                    />
                  </span>
                </div>
              </div>

              <div className="tx-filter-top">
                <div style={{ position: 'relative', width: '100%' }}>
                  <Search
                    size={14}
                    aria-hidden="true"
                    style={{
                      position: 'absolute',
                      left: 11,
                      top: '50%',
                      transform: 'translateY(-50%)',
                      color: 'var(--text-muted)',
                    }}
                  />
                  <input
                    type="search"
                    className="input"
                    style={{ paddingLeft: 32, minHeight: 36 }}
                    placeholder="Cari catatan atau kategori..."
                    value={searchInput}
                    onChange={(e) => setSearchInput(e.target.value)}
                  />
                </div>
              </div>

              <div className="chip-row">
                {(
                  [
                    ['all', 'Semua'],
                    ['expense', 'Pengeluaran'],
                    ['income', 'Pemasukan'],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    className={`chip-btn ${typeFilter === key ? 'active' : ''}`}
                    onClick={() => setTypeFilter(key)}
                  >
                    {label}
                  </button>
                ))}

                {hasActiveFilters && (
                  <button
                    type="button"
                    className="chip-btn"
                    onClick={() => {
                      setTypeFilter('all')
                      setSearchInput('')
                    }}
                  >
                    <X size={13} aria-hidden="true" />
                    Reset
                  </button>
                )}
              </div>
            </div>

            {txState.loading && !txState.data ? (
              <div style={{ padding: 20 }}>
                <StateLoadingCard message="Memuat riwayat transaksi..." minHeight={160} />
              </div>
            ) : txState.error ? (
              <div style={{ padding: 20 }}>
                <StateErrorCard message={txState.error} onRetry={txState.reload} />
              </div>
            ) : groupedTransactions.length === 0 ? (
              <div style={{ padding: 20 }}>
                <StateEmptyCard
                  title={
                    hasActiveFilters ? 'Tidak ada transaksi yang cocok' : 'Belum ada transaksi bulan ini'
                  }
                  description={
                    hasActiveFilters
                      ? 'Ubah kata kunci pencarian atau reset filter untuk melihat semua transaksi.'
                      : 'Pilih Masuk atau Keluar di atas untuk mencatat transaksi pertamamu.'
                  }
                  action={
                    hasActiveFilters ? (
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => {
                          setTypeFilter('all')
                          setSearchInput('')
                        }}
                      >
                        Reset Filter
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={() => openCreateTransaction('expense')}
                      >
                        Catat Pengeluaran
                      </button>
                    )
                  }
                />
              </div>
            ) : (
              <div>
                {groupedTransactions.map((group) => (
                  <div key={group.header}>
                    <div className="tx-group-header">
                      <span>{group.header}</span>
                      <span className="tabular">{group.items.length}</span>
                    </div>

                    {group.items.map((item) => {
                      const isTransfer = item.type === 'transfer'
                      const isIncome = item.type === 'income'
                      const badgeStyle = isTransfer
                        ? { background: 'var(--transfer-bg)', color: 'var(--transfer)' }
                        : isIncome
                          ? { background: 'var(--income-bg)', color: 'var(--income)' }
                          : { background: 'var(--expense-bg)', color: 'var(--expense)' }

                      const amountColor = isTransfer
                        ? 'var(--transfer)'
                        : isIncome
                          ? 'var(--income)'
                          : 'var(--expense)'

                      const signedAmount = isTransfer
                        ? formatCurrency(item.amount)
                        : formatCurrency(isIncome ? item.amount : -item.amount, {
                            showPlusSign: isIncome,
                          })

                      const subtitle = isTransfer
                        ? `${item.note ? `${item.note} · ` : ''}${formatTime(item.transactionDate)}`
                        : `${item.walletName ?? 'Dompet'}${item.note ? ` · ${item.note}` : ''} · ${formatTime(item.transactionDate)}`

                      return (
                        <button
                          key={item.id}
                          type="button"
                          className="tx-row"
                          onClick={() => openEditTransaction(item)}
                        >
                          <div className="tx-icon" style={badgeStyle}>
                            {isTransfer ? (
                              <ArrowLeftRight size={17} aria-hidden="true" />
                            ) : item.categoryIconName ? (
                              <IconGlyph name={item.categoryIconName} size={17} />
                            ) : isIncome ? (
                              <ArrowDownLeft size={17} aria-hidden="true" />
                            ) : (
                              <ArrowUpRight size={17} aria-hidden="true" />
                            )}
                          </div>

                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div
                              style={{
                                fontWeight: 600,
                                fontSize: 14,
                                whiteSpace: 'nowrap',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                              }}
                            >
                              {getTransactionDisplayTitle(item)}
                            </div>
                            <div
                              style={{
                                fontSize: 12,
                                color: 'var(--text-muted)',
                                whiteSpace: 'nowrap',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                marginTop: 2,
                              }}
                            >
                              {subtitle}
                            </div>
                          </div>

                          <div
                            className="tabular"
                            style={{ fontWeight: 700, fontSize: 14, color: amountColor, flexShrink: 0 }}
                          >
                            <CurtainMask
                              masked={hideBalance}
                              maskText="Rp ••••••"
                              srText={signedAmount}
                              align="end"
                            >
                              {signedAmount}
                            </CurtainMask>
                          </div>
                        </button>
                      )
                    })}
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

        {/* Column 3: Bills / Installments & Budget Health */}
        <div className="stack-col auth-stagger-3 dash-col-obligations">
          {renderObligationsOverview()}
          {renderBudgetOverview()}
        </div>
      </div>

      {payingTarget && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="dash-pay-title"
          onClick={() => !paySubmitting && setPayingTarget(null)}
        >
          <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2 id="dash-pay-title" className="modal-title">
                Bayar {payingTarget.title}
              </h2>
              <button
                type="button"
                className="icon-btn"
                aria-label="Tutup"
                disabled={paySubmitting}
                onClick={() => setPayingTarget(null)}
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleQuickPaySubmit} className="stack-col">
              <div className="form-grid-2">
                <label className="field">
                  <span className="field-label">Nominal dibayar</span>
                  <input
                    type="text"
                    inputMode="numeric"
                    className="input tabular"
                    value={payAmountText}
                    disabled={paySubmitting}
                    onChange={(e) => setPayAmountText(formatRupiahInput(e.target.value))}
                  />
                </label>

                <label className="field">
                  <span className="field-label">Dibayar pada tanggal</span>
                  <input
                    type="date"
                    className="input"
                    value={payDateText}
                    disabled={paySubmitting}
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
                    disabled={paySubmitting}
                    onChange={(e) => setPayWalletId(e.target.value)}
                  >
                    {activeWallets.map((w) => (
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
                    disabled={paySubmitting}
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
                  disabled={paySubmitting}
                  onChange={(e) => setPayNote(e.target.value)}
                />
              </label>

              {payError && (
                <div className="error-box" role="alert">
                  {payError}
                </div>
              )}

              <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
                <button
                  type="button"
                  className="btn"
                  disabled={paySubmitting}
                  onClick={() => setPayingTarget(null)}
                >
                  Batal
                </button>
                <button type="submit" className="btn btn-primary" disabled={paySubmitting}>
                  {paySubmitting ? 'Memproses...' : 'Konfirmasi Bayar'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <WalletFormModal
        open={Boolean(editingWallet)}
        existing={editingWallet}
        onClose={() => setEditingWallet(null)}
        onSaved={triggerRefresh}
      />
    </>
  )
}
