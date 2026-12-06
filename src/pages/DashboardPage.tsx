import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Eye,
  EyeOff,
  Pencil,
  Search,
  Wallet as WalletIcon,
  X,
} from 'lucide-react'
import { useMemo, useState } from 'react'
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
import {
  formatCurrency,
  formatDateGroupHeader,
  formatTime,
} from '../lib/formatters'
import { fetchMonthlySummary } from '../services/analyticsService'
import { fetchBudgetOverview, getBudgetHealthStatus } from '../services/budgetService'
import { fetchMonthlyTransactions } from '../services/transactionService'
import { fetchWallets } from '../services/walletService'
import {
  getTransactionDisplayTitle,
  type TransactionItem,
  type TransactionType,
  type Wallet,
} from '../types/dompetku'

export function DashboardPage() {
  const { period, refreshNonce, triggerRefresh, openCreateTransaction, openEditTransaction } =
    useDompetku()

  const [typeFilter, setTypeFilter] = useState<TransactionType | 'all'>('all')
  const [searchInput, setSearchInput] = useState('')
  const debouncedSearch = useDebounce(searchInput, 220)
  const [editingWallet, setEditingWallet] = useState<Wallet | null>(null)
  const [hideBalance, setHideBalance] = useState(false)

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
  const primaryWallet = activeWallets[0] ?? null
  const displayedWallets = activeWallets.slice(0, 2)
  const totalTxCount = txState.data?.length ?? 0
  const hasActiveFilters = typeFilter !== 'all' || searchInput.trim().length > 0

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

  return (
    <>
      <div className="dash-grid">
        {/* Left / Top Zone: Total Balance + Wallet Tiles + Compact 4 Quick Actions + Expense Overview */}
        <div className="stack-col auth-stagger-2">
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

            <button
              type="button"
              className="qa4-tile"
              onClick={() => openCreateTransaction('transfer')}
            >
              <span className="qa4-icon transfer" aria-hidden="true">
                <ArrowLeftRight size={16} />
              </span>
              <span className="qa4-label">Transfer</span>
            </button>

            <Link to="/dompet" className="qa4-tile">
              <span className="qa4-icon wallet" aria-hidden="true">
                <WalletIcon size={16} />
              </span>
              <span className="qa4-label">Dompet</span>
            </Link>
          </div>

          {renderExpenseOverview()}
          {renderBudgetOverview()}
        </div>

        {/* Right / Bottom Zone: Wide Activity History */}
        <div className="stack-col auth-stagger-3">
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
                    ['transfer', 'Transfer'],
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
                      : 'Pilih Masuk, Keluar, atau Transfer di atas untuk mencatat transaksi pertamamu.'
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
      </div>

      <WalletFormModal
        open={Boolean(editingWallet)}
        existing={editingWallet}
        onClose={() => setEditingWallet(null)}
        onSaved={triggerRefresh}
      />
    </>
  )
}
