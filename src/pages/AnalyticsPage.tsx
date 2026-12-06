import { X } from 'lucide-react'
import { useMemo, useState } from 'react'
import { AnimatedNumber } from '../components/AnimatedNumber'
import { CashflowTrendChart, CategoryDonutChart } from '../components/Charts'
import { IconGlyph } from '../components/IconGlyph'
import {
  StateEmptyCard,
  StateErrorCard,
  StateLoadingCard,
} from '../components/StateViews'
import { useAsyncData } from '../hooks/useAsyncData'
import { useDompetku } from '../hooks/useDompetkuData'
import {
  formatCurrency,
  formatShortDate,
  formatShortPeriodLabel,
} from '../lib/formatters'
import { sanitizeHexColor } from '../lib/iconMap'
import {
  fetchCashflowTrend,
  fetchCategoryBreakdown,
  fetchMonthlySummary,
} from '../services/analyticsService'
import { fetchMonthlyTransactions } from '../services/transactionService'
import type { CategoryBreakdownItem, CategoryType } from '../types/dompetku'

function formatDeltaLabel(pct: number | null): string {
  if (pct === null) return 'Belum ada data pembanding bulan lalu'
  const rounded = Math.abs(pct).toFixed(1).replace('.', ',')
  if (pct > 0) return `Naik ${rounded}% dibanding bulan lalu`
  if (pct < 0) return `Turun ${rounded}% dibanding bulan lalu`
  return 'Sama persis dengan bulan lalu'
}

export function AnalyticsPage() {
  const { period, refreshNonce, openEditTransaction } = useDompetku()
  const [breakdownType, setBreakdownType] = useState<CategoryType>('expense')
  const [selectedCategory, setSelectedCategory] = useState<CategoryBreakdownItem | null>(null)

  const summaryState = useAsyncData(
    () => fetchMonthlySummary(period),
    [period.year, period.month, refreshNonce],
  )
  const trendState = useAsyncData(
    () => fetchCashflowTrend(period, 6),
    [period.year, period.month, refreshNonce],
  )
  const breakdownState = useAsyncData(
    () => fetchCategoryBreakdown(period, breakdownType),
    [period.year, period.month, breakdownType, refreshNonce],
  )
  const monthlyTxState = useAsyncData(
    () => fetchMonthlyTransactions(period),
    [period.year, period.month, refreshNonce],
  )

  const categoryTransactions = useMemo(() => {
    if (!selectedCategory || !monthlyTxState.data) return []
    return monthlyTxState.data.filter(
      (tx) => tx.type === breakdownType && tx.categoryId === selectedCategory.categoryId,
    )
  }, [selectedCategory, monthlyTxState.data, breakdownType])

  return (
    <>
      {/* MoM Comparison */}
      {summaryState.loading && !summaryState.data ? (
        <StateLoadingCard message="Memuat perbandingan bulan..." minHeight={110} />
      ) : summaryState.error ? (
        <StateErrorCard message={summaryState.error} onRetry={summaryState.reload} />
      ) : summaryState.data ? (
        <section className="glass-card card-pad auth-stagger-1" aria-label="Perbandingan bulan sebelumnya">
          <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-muted)', marginBottom: 10 }}>
            Perbandingan terhadap Bulan Sebelumnya
          </div>
          <div className="metric-grid" style={{ marginTop: 0 }}>
            <div className="metric-box">
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>Pengeluaran</div>
              <div
                className="tabular"
                style={{ fontSize: 17, fontWeight: 700, color: 'var(--expense)', marginTop: 4 }}
              >
                <AnimatedNumber value={summaryState.data.totalExpense} />
              </div>
              <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 4 }}>
                {formatDeltaLabel(summaryState.data.expenseChangePercent)}
              </div>
            </div>
            <div className="metric-box">
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>Pemasukan</div>
              <div
                className="tabular"
                style={{ fontSize: 17, fontWeight: 700, color: 'var(--income)', marginTop: 4 }}
              >
                <AnimatedNumber value={summaryState.data.totalIncome} />
              </div>
              <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 4 }}>
                {formatDeltaLabel(summaryState.data.incomeChangePercent)}
              </div>
            </div>
          </div>
        </section>
      ) : null}

      <div className="analytics-grid">
        {/* 6-Month Cashflow Trend */}
        <section className="glass-card card-pad analytics-card auth-stagger-2" aria-label="Grafik tren 6 bulan">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, marginBottom: 12 }}>
            <strong style={{ fontSize: 15.5 }}>Tren Arus Kas 6 Bulan</strong>
            <span className="pill-badge">
              {formatShortPeriodLabel(period)} {period.year}
            </span>
          </div>

          {trendState.loading && !trendState.data ? (
            <StateLoadingCard message="Memuat grafik tren 6 bulan..." minHeight={240} />
          ) : trendState.error ? (
            <StateErrorCard message={trendState.error} onRetry={trendState.reload} />
          ) : trendState.data ? (
            <CashflowTrendChart points={trendState.data} />
          ) : null}
        </section>

        {/* Category Breakdown */}
        <section className="glass-card card-pad analytics-card auth-stagger-3" aria-label="Proporsi kategori">
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginBottom: 12,
              gap: 10,
            }}
          >
            <strong style={{ fontSize: 15.5 }}>
              Proporsi {breakdownType === 'expense' ? 'Pengeluaran' : 'Pemasukan'} (
              {formatShortPeriodLabel(period)} {period.year})
            </strong>
          </div>

          <div className="segmented" style={{ marginBottom: 14 }}>
            <button
              type="button"
              className={`segmented-btn ${breakdownType === 'expense' ? 'active' : ''}`}
              onClick={() => {
                setBreakdownType('expense')
                setSelectedCategory(null)
              }}
            >
              Pengeluaran
            </button>
            <button
              type="button"
              className={`segmented-btn ${breakdownType === 'income' ? 'active' : ''}`}
              onClick={() => {
                setBreakdownType('income')
                setSelectedCategory(null)
              }}
            >
              Pemasukan
            </button>
          </div>

          {breakdownState.loading && !breakdownState.data ? (
            <StateLoadingCard message="Memuat proporsi kategori..." minHeight={220} />
          ) : breakdownState.error ? (
            <StateErrorCard message={breakdownState.error} onRetry={breakdownState.reload} />
          ) : !breakdownState.data || breakdownState.data.length === 0 ? (
            <StateEmptyCard
              title="Belum ada data kategori"
              description={`Belum ada transaksi ${breakdownType === 'expense' ? 'pengeluaran' : 'pemasukan'} pada periode ini.`}
            />
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <CategoryDonutChart
                items={breakdownState.data}
                selectedCategoryId={selectedCategory?.categoryId}
                onSelectCategory={(item) => setSelectedCategory(item)}
              />

              <div key={breakdownType} className="analytics-breakdown-list cascade-list">
                {breakdownState.data.map((item) => {
                  const color = sanitizeHexColor(item.colorHex)
                  return (
                    <button
                      key={item.categoryId}
                      type="button"
                      className="metric-box"
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 12,
                        textAlign: 'left',
                        cursor: 'pointer',
                      }}
                      onClick={() => setSelectedCategory(item)}
                    >
                      <div
                        className="tx-icon"
                        style={{
                          width: 36,
                          height: 36,
                          background: `${color}22`,
                          color,
                        }}
                      >
                        <IconGlyph name={item.iconName} size={16} />
                      </div>

                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: 13.5, fontWeight: 600 }}>{item.categoryName}</div>
                        <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                          {item.transactionCount} transaksi · {item.percentage.toFixed(1).replace('.', ',')}%
                        </div>
                      </div>

                      <strong className="tabular" style={{ fontSize: 13.5 }}>
                        {formatCurrency(item.totalAmount)}
                      </strong>
                    </button>
                  )
                })}
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Category Transactions Drill-down Modal */}
      {selectedCategory && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="cat-drill-title"
          onClick={() => setSelectedCategory(null)}
        >
          <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div>
                <h3 id="cat-drill-title" className="modal-title">
                  {selectedCategory.categoryName}
                </h3>
                <div className="tabular" style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 2 }}>
                  Total {formatCurrency(selectedCategory.totalAmount)} ·{' '}
                  {selectedCategory.transactionCount} transaksi
                </div>
              </div>
              <button
                type="button"
                className="icon-btn"
                aria-label="Tutup"
                onClick={() => setSelectedCategory(null)}
              >
                <X size={18} />
              </button>
            </div>

            {categoryTransactions.length === 0 ? (
              <div style={{ fontSize: 13.5, color: 'var(--text-muted)' }}>
                Tidak ada transaksi untuk kategori ini pada periode terpilih.
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {categoryTransactions.map((tx) => (
                  <button
                    key={tx.id}
                    type="button"
                    className="metric-box"
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 10,
                      textAlign: 'left',
                      cursor: 'pointer',
                    }}
                    onClick={() => {
                      setSelectedCategory(null)
                      openEditTransaction(tx)
                    }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: 13.5, fontWeight: 600 }}>
                        {tx.note || tx.walletName || selectedCategory.categoryName}
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                        {tx.walletName ?? 'Dompet'} · {formatShortDate(tx.transactionDate)}
                      </div>
                    </div>
                    <strong className="tabular" style={{ fontSize: 13.5 }}>
                      {formatCurrency(tx.amount)}
                    </strong>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </>
  )
}
