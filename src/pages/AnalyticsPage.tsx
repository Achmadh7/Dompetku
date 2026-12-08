import { FileSpreadsheet, Inbox, X } from 'lucide-react'
import { useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { AnimatedNumber } from '../components/AnimatedNumber'
import {
  CategoryDonutChart,
  ExpenseCategoryComparisonChart,
} from '../components/Charts'
import { StateErrorCard, StateLoadingCard } from '../components/StateViews'
import { useAsyncData } from '../hooks/useAsyncData'
import { useDialogFocusTrap } from '../hooks/useDialogFocusTrap'
import { useDompetku } from '../hooks/useDompetkuData'
import {
  formatCurrency,
  formatPeriodLabel,
  formatShortDate,
  formatShortPeriodLabel,
  getPreviousMonthPeriod,
} from '../lib/formatters'
import { sanitizeHexColor } from '../lib/iconMap'
import {
  fetchCategoryBreakdown,
  fetchExpenseCategoryComparison,
  fetchMonthlySummary,
} from '../services/analyticsService'
import { fetchMonthlyTransactions } from '../services/transactionService'
import type { CategoryBreakdownItem, CategoryType } from '../types/dompetku'

function formatCompactDelta(pct: number | null, prevShort: string): string {
  if (pct === null || !Number.isFinite(pct)) return `Belum ada data ${prevShort}`
  const rounded = Math.abs(pct).toFixed(1).replace('.', ',')
  if (pct > 0) return `Naik ${rounded}% vs ${prevShort}`
  if (pct < 0) return `Turun ${rounded}% vs ${prevShort}`
  return `Sama vs ${prevShort}`
}

export function AnalyticsPage() {
  const { period, refreshNonce, openEditTransaction } = useDompetku()
  const [breakdownType, setBreakdownType] = useState<CategoryType>('expense')
  const [selectedCategory, setSelectedCategory] = useState<CategoryBreakdownItem | null>(null)
  const drillPanelRef = useRef<HTMLDivElement | null>(null)

  useDialogFocusTrap({
    open: Boolean(selectedCategory),
    containerRef: drillPanelRef,
    onClose: () => setSelectedCategory(null),
  })

  const periodCacheId = `${period.year}-${period.month}`
  const summaryState = useAsyncData(
    () => fetchMonthlySummary(period),
    [period.year, period.month, refreshNonce],
    `summary:${periodCacheId}`,
  )
  const breakdownState = useAsyncData(
    () => fetchCategoryBreakdown(period, breakdownType),
    [period.year, period.month, breakdownType, refreshNonce],
    `breakdown:${periodCacheId}:${breakdownType}`,
  )
  const monthlyTxState = useAsyncData(
    () => fetchMonthlyTransactions(period),
    [period.year, period.month, refreshNonce],
    `tx:${periodCacheId}`,
  )
  const comparisonState = useAsyncData(
    () => fetchExpenseCategoryComparison(period),
    [period.year, period.month, refreshNonce],
    `comparison:${periodCacheId}`,
  )

  const categoryTransactions = useMemo(() => {
    if (!selectedCategory || !monthlyTxState.data) return []
    return monthlyTxState.data.filter(
      (tx) => tx.type === breakdownType && tx.categoryId === selectedCategory.categoryId,
    )
  }, [selectedCategory, monthlyTxState.data, breakdownType])

  const prevPeriod = getPreviousMonthPeriod(period)
  const prevShort = formatShortPeriodLabel(prevPeriod)
  const summary = summaryState.data
  const netPositive = (summary?.netCashflow ?? 0) >= 0
  const hasIncome = (summary?.totalIncome ?? 0) > 0
  const savingsRate =
    summary && summary.totalIncome > 0
      ? (summary.netCashflow / summary.totalIncome) * 100
      : null

  return (
    <div className="stack-col">
      <div className="analytics-head-bar auth-stagger-1">
        <div>
          <h1 className="display-font dash-greeting-title">Analitik</h1>
          <p className="dash-greeting-sub">
            Perbandingan terhadap {formatPeriodLabel(prevPeriod)} dan proporsi kategori{' '}
            {formatPeriodLabel(period)}.
          </p>
        </div>
        <Link to="/laporan" className="btn btn-sm analytics-export-mint">
          <FileSpreadsheet size={15} aria-hidden="true" />
          Ekspor Excel (.xlsx)
        </Link>
      </div>

      {summaryState.loading && !summary ? (
        <StateLoadingCard message="Memuat ringkasan analitik..." minHeight={108} />
      ) : summaryState.error ? (
        <StateErrorCard message={summaryState.error} onRetry={summaryState.reload} />
      ) : summary ? (
        <section className="analytics-kpi-row auth-stagger-1" aria-label="Ringkasan analitik bulanan">
          <article className="glass-card kpi-solid-card is-hero">
            <div className="kpi-solid-label">Pemasukan</div>
            <div>
              <div className="display-font tabular kpi-solid-val">
                <AnimatedNumber value={summary.totalIncome} />
              </div>
              <div className="kpi-solid-foot">
                <span
                  className={`dash-delta-pill ${
                    summary.incomeChangePercent !== null && summary.incomeChangePercent < 0
                      ? 'tone-down'
                      : 'tone-up'
                  }`}
                >
                  {formatCompactDelta(summary.incomeChangePercent, prevShort)}
                </span>
              </div>
            </div>
          </article>

          <article className="glass-card kpi-solid-card">
            <div className="kpi-solid-label">Pengeluaran</div>
            <div>
              <div className="display-font tabular kpi-solid-val" style={{ color: 'var(--expense)' }}>
                <AnimatedNumber value={summary.totalExpense} />
              </div>
              <div className="kpi-solid-foot">
                <span
                  className={`dash-delta-pill ${
                    summary.expenseChangePercent !== null && summary.expenseChangePercent < 0
                      ? 'tone-up'
                      : 'tone-down'
                  }`}
                >
                  {formatCompactDelta(summary.expenseChangePercent, prevShort)}
                </span>
              </div>
            </div>
          </article>

          <article className="glass-card kpi-solid-card">
            <div className="kpi-solid-label">{netPositive ? 'Surplus Bersih' : 'Defisit'}</div>
            <div>
              <div
                className="display-font tabular kpi-solid-val"
                style={{ color: netPositive ? 'var(--income)' : 'var(--expense)' }}
              >
                <AnimatedNumber
                  value={summary.netCashflow}
                  format={(n) => formatCurrency(n, { showPlusSign: n > 0 })}
                />
              </div>
              <div className="kpi-solid-foot">
                <span className={`dash-delta-pill ${netPositive ? 'tone-up' : 'tone-down'}`}>
                  {summary.totalIncome === 0 && summary.totalExpense === 0
                    ? 'Belum ada mutasi'
                    : netPositive
                      ? 'Arus kas positif'
                      : 'Pengeluaran melebihi masuk'}
                </span>
              </div>
            </div>
          </article>

          <article className="glass-card kpi-solid-card">
            <div className="kpi-solid-label">Rasio Tabungan</div>
            <div>
              <div
                className="display-font tabular kpi-solid-val"
                style={{
                  color:
                    savingsRate === null
                      ? 'var(--text-primary)'
                      : savingsRate >= 0
                        ? 'var(--brand)'
                        : 'var(--expense)',
                }}
              >
                {savingsRate !== null ? `${savingsRate.toFixed(1).replace('.', ',')}%` : '0%'}
              </div>
              <div className="kpi-solid-foot">
                <span className={`dash-delta-pill ${hasIncome ? 'tone-up' : 'tone-warn'}`}>
                  {hasIncome ? 'Dari total pemasukan' : 'Belum ada pemasukan'}
                </span>
              </div>
            </div>
          </article>
        </section>
      ) : null}

      <div className="analytics-bento-main auth-stagger-2">
        <section
          className="glass-card card-pad analytics-panel"
          aria-label="Diagram perbandingan pengeluaran per kategori"
        >
          <div className="expense-cmp-head">
            <div>
              <h2 className="dash-section-h">Perbandingan Pengeluaran per Kategori</h2>
              <p className="expense-cmp-sub">
                {comparisonState.data
                  ? `${formatShortPeriodLabel(comparisonState.data.period)} ${comparisonState.data.period.year} dibanding ${formatShortPeriodLabel(comparisonState.data.previousPeriod)} ${comparisonState.data.previousPeriod.year}`
                  : 'Membandingkan pengeluaran bulan ini dengan bulan lalu'}
              </p>
            </div>
            {comparisonState.data && comparisonState.data.items.length > 0 && (
              <span
                className={`dash-delta-pill tabular ${
                  comparisonState.data.deltaAmount > 0 ? 'tone-down' : 'tone-up'
                }`}
              >
                {comparisonState.data.deltaAmount === 0
                  ? 'Sama dengan bulan lalu'
                  : `${comparisonState.data.deltaAmount > 0 ? '+' : ''}${formatCurrency(comparisonState.data.deltaAmount)}`}
              </span>
            )}
          </div>

          {comparisonState.loading && !comparisonState.data ? (
            <StateLoadingCard message="Memuat perbandingan pengeluaran..." minHeight={170} />
          ) : comparisonState.error ? (
            <StateErrorCard message={comparisonState.error} onRetry={comparisonState.reload} />
          ) : !comparisonState.data || comparisonState.data.items.length === 0 ? (
            <div className="analytics-empty-inline">
              <div className="analytics-empty-icon" aria-hidden="true">
                <Inbox size={18} />
              </div>
              <div className="analytics-empty-title">Belum ada data pembanding pengeluaran</div>
              <p className="analytics-empty-desc">
                Catat transaksi pengeluaran bulan ini atau bulan lalu untuk melihat perbandingan per
                kategori.
              </p>
            </div>
          ) : (
            <ExpenseCategoryComparisonChart
              comparison={comparisonState.data}
              onSelectCategory={(item) => {
                setBreakdownType('expense')
                setSelectedCategory({
                  categoryId: item.categoryId,
                  categoryName: item.categoryName,
                  iconName: item.iconName,
                  colorHex: item.colorHex,
                  totalAmount: item.currentAmount,
                  transactionCount: item.currentCount,
                  percentage: 0,
                })
              }}
            />
          )}
        </section>

        <section className="glass-card card-pad analytics-panel" aria-label="Proporsi kategori">
          <div className="analytics-prop-head">
            <div>
              <h2 className="dash-section-h">
                Proporsi {breakdownType === 'expense' ? 'Pengeluaran' : 'Pemasukan'}
              </h2>
              <p className="expense-cmp-sub">
                {formatPeriodLabel(period)} · klik kategori untuk rincian
              </p>
            </div>

            <div className="dash-mint-pills" role="group" aria-label="Filter tipe proporsi">
              <button
                type="button"
                className={`dash-mint-pill${breakdownType === 'expense' ? ' active' : ''}`}
                aria-pressed={breakdownType === 'expense'}
                onClick={() => {
                  setBreakdownType('expense')
                  setSelectedCategory(null)
                }}
              >
                Pengeluaran
              </button>
              <button
                type="button"
                className={`dash-mint-pill${breakdownType === 'income' ? ' active' : ''}`}
                aria-pressed={breakdownType === 'income'}
                onClick={() => {
                  setBreakdownType('income')
                  setSelectedCategory(null)
                }}
              >
                Pemasukan
              </button>
            </div>
          </div>

          {breakdownState.loading && !breakdownState.data ? (
            <StateLoadingCard message="Memuat proporsi kategori..." minHeight={200} />
          ) : breakdownState.error ? (
            <StateErrorCard message={breakdownState.error} onRetry={breakdownState.reload} />
          ) : !breakdownState.data || breakdownState.data.length === 0 ? (
            <div className="analytics-empty-inline">
              <div className="analytics-empty-icon" aria-hidden="true">
                <Inbox size={18} />
              </div>
              <div className="analytics-empty-title">Belum ada data kategori</div>
              <p className="analytics-empty-desc">
                Belum ada transaksi {breakdownType === 'expense' ? 'pengeluaran' : 'pemasukan'} pada
                periode ini.
              </p>
            </div>
          ) : (
            <div className="analytics-donut-layout">
              <CategoryDonutChart
                items={breakdownState.data}
                selectedCategoryId={selectedCategory?.categoryId}
                onSelectCategory={(item) => setSelectedCategory(item)}
              />

              <div key={breakdownType} className="analytics-cat-list">
                {breakdownState.data.map((item) => {
                  const color = sanitizeHexColor(item.colorHex)
                  const isSelected = selectedCategory?.categoryId === item.categoryId
                  return (
                    <button
                      key={item.categoryId}
                      type="button"
                      className={`analytics-cat-row${isSelected ? ' active' : ''}`}
                      onClick={() => setSelectedCategory(item)}
                    >
                      <div className="analytics-cat-left">
                        <span
                          className="analytics-cat-dot"
                          style={{ background: color }}
                          aria-hidden="true"
                        />
                        <div style={{ minWidth: 0 }}>
                          <div className="analytics-cat-name">{item.categoryName}</div>
                          <div className="analytics-cat-meta">
                            {item.transactionCount} transaksi ·{' '}
                            {item.percentage.toFixed(1).replace('.', ',')}%
                          </div>
                        </div>
                      </div>
                      <strong className="tabular analytics-cat-amt">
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

      {selectedCategory && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="cat-drill-title"
          onClick={() => setSelectedCategory(null)}
        >
          <div
            ref={drillPanelRef}
            tabIndex={-1}
            className="modal-panel"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-header">
              <div>
                <h3 id="cat-drill-title" className="modal-title">
                  {selectedCategory.categoryName}
                </h3>
                <div
                  className="tabular"
                  style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 2 }}
                >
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
              <div className="analytics-cat-list">
                {categoryTransactions.map((tx) => (
                  <button
                    key={tx.id}
                    type="button"
                    className="analytics-cat-row"
                    onClick={() => {
                      setSelectedCategory(null)
                      openEditTransaction(tx)
                    }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div className="analytics-cat-name">
                        {tx.note || tx.walletName || selectedCategory.categoryName}
                      </div>
                      <div className="analytics-cat-meta">
                        {tx.walletName ?? 'Dompet'} · {formatShortDate(tx.transactionDate)}
                      </div>
                    </div>
                    <strong className="tabular analytics-cat-amt">
                      {formatCurrency(tx.amount)}
                    </strong>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
