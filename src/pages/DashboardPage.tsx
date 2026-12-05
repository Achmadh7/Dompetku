import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Pencil,
  Plus,
  Search,
  X,
} from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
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
  formatCompactCurrency,
  formatCurrency,
  formatDateGroupHeader,
  formatTime,
} from '../lib/formatters'
import { fetchMonthlySummary } from '../services/analyticsService'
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
  const [walletFilter, setWalletFilter] = useState<string>('all')
  const [searchInput, setSearchInput] = useState('')
  const debouncedSearch = useDebounce(searchInput, 220)
  const [editingWallet, setEditingWallet] = useState<Wallet | null>(null)

  const summaryState = useAsyncData(
    () => fetchMonthlySummary(period),
    [period.year, period.month, refreshNonce],
  )
  const walletsState = useAsyncData(() => fetchWallets(false), [refreshNonce])
  const txState = useAsyncData(
    () => fetchMonthlyTransactions(period),
    [period.year, period.month, refreshNonce],
  )

  const filteredTransactions = useMemo(() => {
    const list = txState.data ?? []
    const q = debouncedSearch.trim().toLowerCase()

    return list.filter((item) => {
      if (typeFilter !== 'all' && item.type !== typeFilter) return false
      if (
        walletFilter !== 'all' &&
        item.walletId !== walletFilter &&
        item.destinationWalletId !== walletFilter
      ) {
        return false
      }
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
  }, [txState.data, typeFilter, walletFilter, debouncedSearch])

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
  const hasActiveFilters =
    typeFilter !== 'all' || walletFilter !== 'all' || searchInput.trim().length > 0

  const renderSummaryCard = () => {
    if (summaryState.loading && !summaryState.data) {
      return <StateLoadingCard message="Memuat ringkasan arus kas bulan ini..." minHeight={184} />
    }
    if (summaryState.error) {
      return <StateErrorCard message={summaryState.error} onRetry={summaryState.reload} />
    }
    const s = summaryState.data
    if (!s) return null

    const statusBadge =
      s.netCashflow > 0
        ? { label: 'Surplus', cls: 'income' }
        : s.netCashflow < 0
          ? { label: 'Defisit', cls: 'expense' }
          : { label: 'Seimbang', cls: 'transfer' }

    return (
      <section className="glass-card card-pad" aria-label="Ringkasan arus kas">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <span style={{ fontSize: 13, color: 'var(--text-muted)', fontWeight: 500 }}>
            Arus Kas Bersih
          </span>
          <span className={`pill-badge ${statusBadge.cls}`}>{statusBadge.label}</span>
        </div>

        <div
          className="tabular"
          style={{ fontSize: 28, fontWeight: 700, marginTop: 6, letterSpacing: '-0.02em' }}
        >
          {formatCurrency(s.netCashflow, { showPlusSign: s.netCashflow > 0 })}
        </div>

        <div className="metric-grid">
          <div className="metric-box">
            <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>Pemasukan</div>
            <div
              className="tabular"
              style={{ fontSize: 15, fontWeight: 700, color: 'var(--income)', marginTop: 4 }}
            >
              {formatCurrency(s.totalIncome)}
            </div>
          </div>
          <div className="metric-box">
            <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>Pengeluaran</div>
            <div
              className="tabular"
              style={{ fontSize: 15, fontWeight: 700, color: 'var(--expense)', marginTop: 4 }}
            >
              {formatCurrency(s.totalExpense)}
            </div>
          </div>
        </div>

        <div
          className="metric-box"
          style={{
            marginTop: 10,
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 10,
          }}
        >
          <div>
            <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>Total Saldo Semua Dompet</div>
            <div className="tabular" style={{ fontSize: 15, fontWeight: 700, marginTop: 2 }}>
              {formatCurrency(s.totalWalletBalance)}
            </div>
          </div>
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
        </div>
      </section>
    )
  }

  return (
    <>
      <div className="dash-grid">
        <div className="stack-col">
          <MonthSelectorBar />
          {renderSummaryCard()}

          <section className="glass-card card-pad" aria-label="Dompet aktif">
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: 12,
              }}
            >
              <strong style={{ fontSize: 14 }}>Dompet Aktif</strong>
              <Link
                to="/dompet"
                style={{
                  fontSize: 12.5,
                  color: 'var(--transfer)',
                  fontWeight: 600,
                  textDecoration: 'none',
                }}
              >
                Kelola ({activeWallets.length}) ›
              </Link>
            </div>

            {walletsState.loading && activeWallets.length === 0 ? (
              <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>Memuat dompet...</div>
            ) : activeWallets.length === 0 ? (
              <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>Belum ada dompet aktif.</div>
            ) : (
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fill, minmax(104px, 1fr))',
                  gap: 8,
                }}
              >
                {activeWallets.map((w) => (
                  <button
                    key={w.id}
                    type="button"
                    className="metric-box"
                    style={{ textAlign: 'left', cursor: 'pointer' }}
                    onClick={() =>
                      setWalletFilter((prev) => (prev === w.id ? 'all' : w.id))
                    }
                    title={`Filter transaksi ${w.name}`}
                  >
                    <div
                      style={{
                        fontSize: 11.5,
                        color: walletFilter === w.id ? 'var(--transfer)' : 'var(--text-muted)',
                        fontWeight: walletFilter === w.id ? 700 : 500,
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {w.name}
                    </div>
                    <div className="tabular" style={{ fontSize: 13.5, fontWeight: 700, marginTop: 4 }}>
                      {formatCompactCurrency(w.currentBalance)}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </section>
        </div>

        {/* Right Column: Transactions */}
        <section className="glass-card" style={{ overflow: 'hidden' }} aria-label="Riwayat transaksi">
          <div
            style={{
              padding: '16px 16px 12px',
              borderBottom: '1px solid var(--border-subtle)',
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
              <strong style={{ fontSize: 15.5 }}>Riwayat Transaksi</strong>
              <span className="pill-badge tabular">{filteredTransactions.length} transaksi</span>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              <div style={{ position: 'relative', flex: '1 1 200px' }}>
                <Search
                  size={15}
                  aria-hidden="true"
                  style={{
                    position: 'absolute',
                    left: 12,
                    top: '50%',
                    transform: 'translateY(-50%)',
                    color: 'var(--text-muted)',
                  }}
                />
                <input
                  type="search"
                  className="input"
                  style={{ paddingLeft: 36, minHeight: 38 }}
                  placeholder="Cari catatan atau kategori..."
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                />
              </div>

              {activeWallets.length > 0 && (
                <select
                  className="select"
                  aria-label="Filter dompet"
                  style={{ width: 'auto', minWidth: 140, minHeight: 38 }}
                  value={walletFilter}
                  onChange={(e) => setWalletFilter(e.target.value)}
                >
                  <option value="all">Semua dompet</option>
                  {activeWallets.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name}
                    </option>
                  ))}
                </select>
              )}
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
                    setWalletFilter('all')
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
                    : 'Catat pemasukan, pengeluaran, atau transfer antar dompet pertamamu.'
                }
                action={
                  hasActiveFilters ? (
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => {
                        setTypeFilter('all')
                        setWalletFilter('all')
                        setSearchInput('')
                      }}
                    >
                      Reset Filter
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() => openCreateTransaction()}
                    >
                      <Plus size={15} aria-hidden="true" />
                      Catat Transaksi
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
                          {signedAmount}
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

      <WalletFormModal
        open={Boolean(editingWallet)}
        existing={editingWallet}
        onClose={() => setEditingWallet(null)}
        onSaved={triggerRefresh}
      />
    </>
  )
}
