import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Eye,
  EyeOff,
  Pencil,
  Search,
  Target,
  Wallet as WalletIcon,
  X,
} from 'lucide-react'
import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { AnimatedNumber, CurtainMask } from '../components/AnimatedNumber'
import { CompactCashflowBars } from '../components/Charts'
import { IconGlyph } from '../components/IconGlyph'
import {
  StateEmptyCard,
  StateErrorCard,
  StateLoadingCard,
} from '../components/StateViews'
import { WalletFormModal } from '../components/WalletFormModal'
import { useAsyncData } from '../hooks/useAsyncData'
import { useAuth } from '../hooks/useAuth'
import { useDebounce } from '../hooks/useDebounce'
import { useDompetku } from '../hooks/useDompetkuData'
import { useOnlineStatus } from '../hooks/useOnlineStatus'
import {
  formatCurrency,
  formatDateGroupHeader,
  formatPeriodLabel,
  formatRupiahInput,
  formatShortDate,
  formatShortPeriodLabel,
  formatTime,
  getCurrentMonthPeriod,
  parseCurrencyInput,
} from '../lib/formatters'
import {
  formatDateKeyInTimezone,
  formatPeriodKey,
  getActiveUserTimezone,
  getDatePartsInTimezone,
  parseDateInputMiddayInTimezone,
} from '../lib/timezone'
import { fetchCashflowTrend, fetchMonthlySummary } from '../services/analyticsService'
import { fetchBills, payBill } from '../services/billService'
import {
  computeDailySpendSummary,
  fetchBudgetOverview,
  getBudgetHealthStatus,
} from '../services/budgetService'
import { fetchCategories } from '../services/categoryService'
import { fetchInstallments, payInstallment } from '../services/installmentService'
import { syncRemindersFromServer } from '../services/reminderService'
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

function getTimeGreeting(timeZone = getActiveUserTimezone()): string {
  const hour = getDatePartsInTimezone(new Date(), timeZone).hour
  if (hour >= 4 && hour < 11) return 'Selamat pagi'
  if (hour >= 11 && hour < 15) return 'Selamat siang'
  if (hour >= 15 && hour < 19) return 'Selamat sore'
  return 'Selamat malam'
}

function formatDeltaBadge(pct: number | null | undefined, fallback: string): string {
  if (pct === null || pct === undefined || !Number.isFinite(pct)) return fallback
  const rounded = Math.abs(pct).toFixed(0)
  if (pct > 0) return `↑ ${rounded}%`
  if (pct < 0) return `↓ ${rounded}%`
  return '0%'
}

export function DashboardPage() {
  const { user } = useAuth()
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
  const [payDateText, setPayDateText] = useState(() => formatDateKeyInTimezone(new Date()))
  const [payWalletId, setPayWalletId] = useState('')
  const [payCategoryId, setPayCategoryId] = useState('')
  const [payNote, setPayNote] = useState('')
  const [paySubmitting, setPaySubmitting] = useState(false)
  const [payError, setPayError] = useState<string | null>(null)

  const periodCacheId = `${period.year}-${period.month}`
  const summaryState = useAsyncData(
    () => fetchMonthlySummary(period),
    [period.year, period.month, refreshNonce],
    `summary:${periodCacheId}`,
  )
  const trendState = useAsyncData(
    () =>
      typeof fetchCashflowTrend === 'function' ? fetchCashflowTrend(period, 6) : Promise.resolve([]),
    [period.year, period.month, refreshNonce],
    `trend6:${periodCacheId}`,
  )
  const walletsState = useAsyncData(
    () => fetchWallets(false),
    [refreshNonce],
    'wallets:active',
  )
  const txState = useAsyncData(
    () => fetchMonthlyTransactions(period),
    [period.year, period.month, refreshNonce],
    `tx:${periodCacheId}`,
  )
  const budgetState = useAsyncData(
    () => fetchBudgetOverview(period),
    [period.year, period.month, refreshNonce],
    `budget:${periodCacheId}`,
  )
  const obligationsState = useAsyncData(
    async () => {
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
    },
    [refreshNonce],
    'dashboard:obligations',
  )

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
  const hasActiveFilters = typeFilter !== 'all' || searchInput.trim().length > 0

  const txCounts = useMemo(() => {
    const list = txState.data ?? []
    let income = 0
    let expense = 0
    for (const tx of list) {
      if (tx.type === 'income') income += 1
      else if (tx.type === 'expense') expense += 1
    }
    return { total: list.length, income, expense }
  }, [txState.data])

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
    setPayDateText(formatDateKeyInTimezone(new Date()))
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
    const payDate = parseDateInputMiddayInTimezone(payDateText)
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
      void syncRemindersFromServer().catch(() => undefined)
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

  const firstName = (user?.displayName ?? 'Pengguna').trim().split(/\s+/)[0]
  const summary = summaryState.data
  const dailySpend = useMemo(
    () =>
      computeDailySpendSummary({
        period,
        totalExpense: summary?.totalExpense ?? 0,
        budgetOverview: budgetState.data ?? null,
      }),
    [period, summary?.totalExpense, budgetState.data],
  )

  const savingsRatioPct =
    summary && summary.totalIncome > 0
      ? Math.round((summary.netCashflow / summary.totalIncome) * 100)
      : null

  const renderBalanceColumn = () => {
    if (summaryState.loading && !summary) {
      return <StateLoadingCard message="Memuat saldo dompet..." minHeight={230} />
    }
    if (summaryState.error) {
      return <StateErrorCard message={summaryState.error} onRetry={summaryState.reload} />
    }
    if (!summary) return null

    const netIsPositive = summary.netCashflow >= 0
    return (
      <section className="glass-card card-pad dash-balance-card" aria-label="Total saldo dompet">
        <div>
          <div className="dash-card-top-row">
            <span className="dash-muted-label">Total Saldo Semua Dompet</span>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              {primaryWallet && (
                <button
                  type="button"
                  className="icon-btn"
                  title={`Ubah saldo awal ${primaryWallet.name}`}
                  aria-label={`Ubah saldo awal ${primaryWallet.name}`}
                  onClick={() => setEditingWallet(primaryWallet)}
                >
                  <Pencil size={14} />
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
                {hideBalance ? <Eye size={15} /> : <EyeOff size={15} />}
              </button>
            </div>
          </div>

          <div className="display-font tabular dash-balance-hero">
            <AnimatedNumber value={summary.totalWalletBalance} masked={hideBalance} />
          </div>

          <div className="dash-surplus-line">
            <span className={`dash-delta-pill ${netIsPositive ? 'tone-up' : 'tone-down'}`}>
              {hideBalance ? (
                'Rp ••••••'
              ) : (
                <AnimatedNumber
                  value={summary.netCashflow}
                  format={(n) => formatCurrency(n, { showPlusSign: n > 0 })}
                />
              )}
            </span>
            <span className="dash-sub-hint">
              {netIsPositive ? 'surplus bulan ini' : 'defisit bulan ini'}
            </span>
          </div>
        </div>

        <div className="dash-cta-pair" role="group" aria-label="Aksi cepat pencatatan">
          <button
            type="button"
            className="dash-pill-btn btn-mint-in"
            onClick={() => openCreateTransaction('income')}
          >
            + Pemasukan
          </button>
          <button
            type="button"
            className="dash-pill-btn btn-red-out"
            onClick={() => openCreateTransaction('expense')}
          >
            - Pengeluaran
          </button>
        </div>

        {displayedWallets.length > 0 && (
          <div>
            <div className="dash-wallet-head">
              <span className="dash-muted-label">
                Dompet · {activeWallets.length} aktif
              </span>
              <Link to="/dompet" className="dash-inline-link">
                Kelola dompet
              </Link>
            </div>
            <div
              className={`dash-wallet-strip${displayedWallets.length === 1 ? ' single' : ''}`}
              role="group"
              aria-label="Ringkasan dompet utama"
            >
              {displayedWallets.map((wallet, idx) => (
                <button
                  key={wallet.id}
                  type="button"
                  className="dash-wallet-mini"
                  onClick={() => setEditingWallet(wallet)}
                >
                  <div className="dash-wallet-mini-top">
                    <span className="dash-wallet-mini-name">{wallet.name}</span>
                    <span className={`dash-wallet-mini-tag${idx === 0 ? ' is-main' : ''}`}>
                      {idx === 0 ? 'Utama' : 'Aktif'}
                    </span>
                  </div>
                  <div className="tabular dash-wallet-mini-bal">
                    <AnimatedNumber value={wallet.currentBalance} masked={hideBalance} />
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}
      </section>
    )
  }

  const renderKpiQuad = () => {
    if (summaryState.loading && !summary) {
      return <StateLoadingCard message="Memuat ringkasan..." minHeight={230} />
    }
    if (!summary) return null

    const netPositive = summary.netCashflow >= 0
    return (
      <div className="dash-kpi-quad" aria-label="Ringkasan metrik bulanan">
        <section className="glass-card kpi-solid-card is-hero">
          <div className="kpi-solid-head">
            <span className="kpi-solid-label">Pemasukan</span>
            <span className="kpi-solid-icon" aria-hidden="true">
              <ArrowDownLeft size={14} />
            </span>
          </div>
          <div>
            <div className="display-font tabular kpi-solid-val">
              <AnimatedNumber value={summary.totalIncome} masked={hideBalance} />
            </div>
            <div className="kpi-solid-foot">
              <span
                className={`dash-delta-pill ${
                  summary.incomeChangePercent !== null && summary.incomeChangePercent < 0
                    ? 'tone-down'
                    : 'tone-up'
                }`}
              >
                {formatDeltaBadge(summary.incomeChangePercent, `${txCounts.income} transaksi`)}
              </span>
            </div>
          </div>
        </section>

        <section className="glass-card kpi-solid-card">
          <div className="kpi-solid-head">
            <span className="kpi-solid-label">Pengeluaran</span>
            <span className="kpi-solid-icon" aria-hidden="true">
              <ArrowUpRight size={14} />
            </span>
          </div>
          <div>
            <div className="display-font tabular kpi-solid-val">
              <AnimatedNumber value={summary.totalExpense} masked={hideBalance} />
            </div>
            <div className="kpi-solid-foot">
              <span
                className={`dash-delta-pill ${
                  summary.expenseChangePercent !== null && summary.expenseChangePercent < 0
                    ? 'tone-up'
                    : 'tone-down'
                }`}
              >
                {formatDeltaBadge(summary.expenseChangePercent, `${txCounts.expense} transaksi`)}
              </span>
            </div>
          </div>
        </section>

        <section className="glass-card kpi-solid-card">
          <div className="kpi-solid-head">
            <span className="kpi-solid-label">{netPositive ? 'Surplus Bersih' : 'Defisit'}</span>
            <span className="kpi-solid-icon" aria-hidden="true">
              <WalletIcon size={14} />
            </span>
          </div>
          <div>
            <div
              className="display-font tabular kpi-solid-val"
              style={{ color: netPositive ? 'var(--income)' : 'var(--expense)' }}
            >
              <AnimatedNumber value={summary.netCashflow} masked={hideBalance} />
            </div>
            <div className="kpi-solid-foot">
              <span className={`dash-delta-pill ${netPositive ? 'tone-up' : 'tone-down'}`}>
                {savingsRatioPct !== null ? `${savingsRatioPct}% rasio` : `${txCounts.total} transaksi`}
              </span>
            </div>
          </div>
        </section>

        <section className="glass-card kpi-solid-card">
          <div className="kpi-solid-head">
            <span className="kpi-solid-label">
              {dailySpend.hasBudget ? 'Aman / Hari' : 'Rata-rata / Hari'}
            </span>
            <span className="kpi-solid-icon" aria-hidden="true">
              <Target size={14} />
            </span>
          </div>
          <div>
            <div
              className="display-font tabular kpi-solid-val"
              style={{
                color:
                  dailySpend.hasBudget && dailySpend.remainingBudget <= 0
                    ? 'var(--expense)'
                    : 'var(--brand)',
              }}
            >
              <AnimatedNumber
                value={dailySpend.hasBudget ? dailySpend.dailySafeToSpend : dailySpend.dailyAverageSpent}
                masked={hideBalance}
              />
            </div>
            <div className="kpi-solid-foot">
              {dailySpend.hasBudget ? (
                <span
                  className={`dash-delta-pill ${dailySpend.remainingBudget <= 0 ? 'tone-down' : 'tone-warn'}`}
                >
                  {dailySpend.remainingDays} hr tersisa
                </span>
              ) : (
                <Link to="/anggaran" className="dash-inline-link" style={{ fontSize: 11.5 }}>
                  Atur anggaran
                </Link>
              )}
            </div>
          </div>
        </section>
      </div>
    )
  }

  const renderTrendColumn = () => (
    <section className="glass-card card-pad dash-trend-card" aria-label="Arus kas 6 bulan">
      <div className="dash-trend-head">
        <div>
          <h2 className="dash-section-h">Arus Kas 6 Bulan</h2>
          <div className="dash-sub-hint">Pemasukan vs Pengeluaran</div>
        </div>
        <div className="seg-legend" aria-hidden="true">
          <span className="seg-legend-item">
            <span className="seg-dot is-in" />
            Masuk
          </span>
          <span className="seg-legend-item">
            <span className="seg-dot is-out" />
            Keluar
          </span>
        </div>
      </div>

      {trendState.loading && !trendState.data ? (
        <StateLoadingCard message="Memuat grafik..." minHeight={160} />
      ) : trendState.error ? (
        <StateErrorCard message={trendState.error} onRetry={trendState.reload} />
      ) : trendState.data && trendState.data.length > 0 ? (
        <CompactCashflowBars points={trendState.data} masked={hideBalance} />
      ) : (
        <div className="dash-sub-hint" style={{ padding: '24px 0', textAlign: 'center' }}>
          Belum ada data tren 6 bulan.
        </div>
      )}
    </section>
  )

  const renderBudgetOverview = () => {
    const b = budgetState.data
    if (!b || b.items.length === 0) return null

    const status = getBudgetHealthStatus(b.totalSpent, b.totalLimit, 80)
    const barRatio = Math.min(1, Math.max(0, b.overallPercent / 100))

    return (
      <section className="glass-card card-pad" aria-label="Ringkasan status anggaran">
        <div className="dash-card-top-row" style={{ marginBottom: 10 }}>
          <h2 className="dash-section-h">Status Anggaran</h2>
          <Link to="/anggaran" className="dash-inline-link">
            Lihat semua
          </Link>
        </div>

        <div className="budget-bar-track" aria-hidden="true">
          <div
            className={`budget-bar-fill ${status}`}
            style={{ transform: `scaleX(${barRatio})` }}
          />
        </div>

        <div className="dash-budget-nums tabular">
          <span>
            <strong>
              <AnimatedNumber value={b.totalSpent} masked={hideBalance} />
            </strong>{' '}
            <span className="dash-sub-hint">terpakai</span>
          </span>
          <span className="dash-sub-hint">
            <AnimatedNumber value={b.totalLimit} masked={hideBalance} />
          </span>
        </div>

        <div className="dash-budget-foot">
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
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
          {dailySpend.hasBudget && (
            <span className="tabular dash-safe-inline">
              Aman {hideBalance ? 'Rp •••' : `${formatCurrency(dailySpend.dailySafeToSpend)}/hr`}
            </span>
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
        <div className="dash-card-top-row">
          <div>
            <h2 className="dash-section-h">Tagihan &amp; Jatuh Tempo</h2>
            {activeBillList.length > 0 && (
              <div className="dash-sub-hint" style={{ marginTop: 2 }}>
                {paidBillsCount}/{activeBillList.length} tagihan lunas {currentMonthShort}
              </div>
            )}
          </div>
          <Link to="/dompet?tab=tagihan" className="dash-inline-link">
            Kelola tagihan
          </Link>
        </div>

        {obligationsState.loading && !obligationsState.data ? (
          <div style={{ padding: '16px 4px', textAlign: 'center', fontSize: 12.5, color: 'var(--text-muted)' }}>
            Memuat tagihan &amp; cicilan...
          </div>
        ) : previewItems.length === 0 ? (
          <div style={{ padding: '14px 4px 4px', textAlign: 'center' }}>
            <div style={{ fontSize: 13, fontWeight: 600 }}>Belum ada tagihan terjadwal</div>
            <p style={{ margin: '4px 0 10px', fontSize: 12, color: 'var(--text-muted)', lineHeight: 1.45 }}>
              Catat daftar tagihan bulanan atau cicilan untuk pantau jatuh tempo di sini.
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
                <div key={item.key} className="dash-bill-row">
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
                    className={`dash-bill-pay-btn${item.isPaidCurrentMonth ? ' is-paid' : ''}`}
                    onClick={() => openQuickPay(item)}
                  >
                    {item.isPaidCurrentMonth ? 'Catat lagi' : 'Bayar'}
                  </button>
                </div>
              )
            })}
            {upcomingObligations.length > 4 && (
              <Link
                to="/dompet?tab=tagihan"
                className="dash-inline-link"
                style={{ textAlign: 'center', paddingTop: 2 }}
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
    <div className="stack-col">
      <div className="dash-greeting auth-stagger-1">
        <h1 className="display-font dash-greeting-title">
          {getTimeGreeting()}, {firstName}
        </h1>
        <p className="dash-greeting-sub">
          Pantau saldo, batas anggaran harian, dan mutasi {formatPeriodLabel(period)} dalam satu pandangan.
        </p>
      </div>

      <div className="dash-bento-top auth-stagger-2">
        {renderBalanceColumn()}
        {renderKpiQuad()}
        {renderTrendColumn()}
      </div>

      <div className="dash-bento-bottom auth-stagger-3">
        <div className="stack-col">
          {renderBudgetOverview()}
          {renderObligationsOverview()}
        </div>

        <section className="glass-card card-pad dash-activity-card" aria-label="Riwayat transaksi">
          <div className="dash-activity-head">
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <h2 className="dash-section-h">Aktivitas Terkini</h2>
              <span className="pill-badge tabular">
                <AnimatedNumber
                  value={filteredTransactions.length}
                  format={(n) => `${n} transaksi`}
                />
              </span>
            </div>

            <div className="dash-activity-controls">
              <div className="dash-pill-search">
                <Search size={14} aria-hidden="true" className="dash-search-icon" />
                <input
                  id="dash-tx-search"
                  name="dash-tx-search"
                  type="search"
                  aria-label="Cari catatan, kategori, atau dompet transaksi"
                  className="input dash-search-input"
                  placeholder="Cari catatan atau kategori..."
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                />
              </div>

              <div className="dash-mint-pills" role="group" aria-label="Filter jenis transaksi">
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
                    className={`dash-mint-pill${typeFilter === key ? ' active' : ''}`}
                    aria-pressed={typeFilter === key}
                    onClick={() => setTypeFilter(key)}
                  >
                    {label}
                  </button>
                ))}

                {hasActiveFilters && (
                  <button
                    type="button"
                    className="dash-mint-pill"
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
          </div>

          {txState.loading && !txState.data ? (
            <StateLoadingCard message="Memuat riwayat transaksi..." minHeight={160} />
          ) : txState.error ? (
            <StateErrorCard message={txState.error} onRetry={txState.reload} />
          ) : groupedTransactions.length === 0 ? (
            <StateEmptyCard
              title={
                hasActiveFilters ? 'Tidak ada transaksi yang cocok' : 'Belum ada transaksi bulan ini'
              }
              description={
                hasActiveFilters
                  ? 'Ubah kata kunci pencarian atau reset filter untuk melihat semua transaksi.'
                  : 'Pilih Pemasukan atau Pengeluaran di atas untuk mencatat transaksi pertamamu.'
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
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, justifyContent: 'center' }}>
                    <button
                      type="button"
                      className="btn btn-sm btn-mint-in"
                      onClick={() => openCreateTransaction('income')}
                    >
                      Catat Pemasukan
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm btn-red-out"
                      onClick={() => openCreateTransaction('expense')}
                    >
                      Catat Pengeluaran
                    </button>
                  </div>
                )
              }
            />
          ) : (
            <div className="dash-ledger">
              <div className="dash-ledger-head" aria-hidden="true">
                <span>Kategori &amp; Catatan</span>
                <span>Dompet</span>
                <span>Waktu</span>
                <span style={{ textAlign: 'right' }}>Nominal</span>
              </div>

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

                    const timeStr = formatTime(item.transactionDate)
                    const walletLabel = isTransfer
                      ? `${item.walletName ?? 'Dompet'} → ${item.destinationWalletName ?? 'Tujuan'}`
                      : (item.walletName ?? 'Dompet')
                    const noteLine = item.note?.trim() || walletLabel

                    return (
                      <button
                        key={item.id}
                        type="button"
                        className="dash-ledger-row"
                        onClick={() => openEditTransaction(item)}
                      >
                        <div className="dash-ledger-cat">
                          <div className="tx-icon" style={badgeStyle}>
                            {isTransfer ? (
                              <ArrowLeftRight size={16} aria-hidden="true" />
                            ) : item.categoryIconName ? (
                              <IconGlyph name={item.categoryIconName} size={16} />
                            ) : isIncome ? (
                              <ArrowDownLeft size={16} aria-hidden="true" />
                            ) : (
                              <ArrowUpRight size={16} aria-hidden="true" />
                            )}
                          </div>

                          <div style={{ minWidth: 0 }}>
                            <div className="dash-ledger-title">
                              {getTransactionDisplayTitle(item)}
                            </div>
                            <div className="dash-ledger-sub">
                              <span className="dash-mobile-meta">{walletLabel} · </span>
                              {noteLine}
                              <span className="dash-mobile-meta"> · {timeStr}</span>
                            </div>
                          </div>
                        </div>

                        <span className="dash-ledger-col-hide">{walletLabel}</span>
                        <span className="dash-ledger-col-hide tabular">{timeStr}</span>

                        <div
                          className="tabular dash-ledger-amt"
                          style={{ color: amountColor }}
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
    </div>
  )
}
