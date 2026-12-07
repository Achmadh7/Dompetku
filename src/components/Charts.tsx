import { useState } from 'react'
import {
  formatCompactCurrency,
  formatCurrency,
  formatShortPeriodLabel,
} from '../lib/formatters'
import { sanitizeHexColor } from '../lib/iconMap'
import type {
  CategoryBreakdownItem,
  ExpenseCategoryComparison,
  ExpenseCategoryComparisonItem,
  MonthlyCashflowPoint,
} from '../types/dompetku'
import { AnimatedNumber } from './AnimatedNumber'
import { IconGlyph } from './IconGlyph'

export function CompactCashflowBars({
  points,
  masked = false,
}: {
  points: MonthlyCashflowPoint[]
  masked?: boolean
}) {
  const [selectedIdx, setSelectedIdx] = useState<number>(() => Math.max(0, points.length - 1))
  const safeIdx = points.length > 0 ? Math.min(selectedIdx, points.length - 1) : -1
  const activePoint = safeIdx >= 0 ? points[safeIdx] : null

  const maxTotal = Math.max(
    1,
    ...points.map((p) => p.totalIncome + p.totalExpense),
  )

  return (
    <div className="seg-chart-shell">
      <div className="seg-bars-wrap" role="group" aria-label="Diagram arus kas 6 bulan">
        {points.map((pt, idx) => {
          const total = pt.totalIncome + pt.totalExpense
          const scaleRatio = total > 0 ? total / maxTotal : 0
          const incomeShare = total > 0 ? (pt.totalIncome / total) * scaleRatio * 100 : 0
          const expenseShare = total > 0 ? (pt.totalExpense / total) * scaleRatio * 100 : 0
          const label = formatShortPeriodLabel({ year: pt.year, month: pt.month })
          const isSelected = idx === safeIdx

          return (
            <button
              key={`${pt.year}-${pt.month}`}
              type="button"
              aria-pressed={isSelected}
              aria-label={`${label} ${pt.year}: Masuk ${formatCurrency(pt.totalIncome)}, Keluar ${formatCurrency(pt.totalExpense)}`}
              className={`seg-bar-col${isSelected ? ' is-selected' : ''}`}
              onClick={() => setSelectedIdx(idx)}
            >
              <div className="seg-bar-stack">
                {pt.totalIncome > 0 && (
                  <span
                    className="seg-cap-in"
                    style={{ height: `${Math.max(8, incomeShare)}%` }}
                  />
                )}
                {pt.totalExpense > 0 && (
                  <span
                    className="seg-base-out"
                    style={{ height: `${Math.max(8, expenseShare)}%` }}
                  />
                )}
                {pt.totalIncome === 0 && pt.totalExpense === 0 && (
                  <span className="seg-bar-empty" />
                )}
              </div>
              <span className="seg-bar-lbl">{label}</span>
            </button>
          )
        })}
      </div>

      {activePoint && (
        <div className="seg-chart-foot tabular">
          <span className="seg-foot-month">
            {formatShortPeriodLabel({ year: activePoint.year, month: activePoint.month })}{' '}
            {activePoint.year}
          </span>
          <span className="seg-foot-vals">
            <span style={{ color: 'var(--income)' }}>
              {masked ? '+Rp •••' : `+${formatCompactCurrency(activePoint.totalIncome)}`}
            </span>
            <span style={{ color: 'var(--expense)' }}>
              {masked ? '-Rp •••' : `-${formatCompactCurrency(activePoint.totalExpense)}`}
            </span>
          </span>
        </div>
      )}
    </div>
  )
}

export function CategoryDonutChart({
  items,
  selectedCategoryId,
  onSelectCategory,
}: {
  items: CategoryBreakdownItem[]
  selectedCategoryId?: string | null
  onSelectCategory?: (item: CategoryBreakdownItem) => void
}) {
  const total = items.reduce((sum, item) => sum + item.totalAmount, 0)
  const radius = 58
  const strokeWidth = 22
  const circumference = 2 * Math.PI * radius
  let cumulativePct = 0

  return (
    <div style={{ display: 'flex', justifyContent: 'center', padding: '6px 0' }}>
      <div style={{ position: 'relative', width: 164, height: 164 }}>
        <svg viewBox="0 0 164 164" width="164" height="164" aria-hidden="true">
          <circle
            cx="82"
            cy="82"
            r={radius}
            fill="none"
            stroke="var(--surface-tile)"
            strokeWidth={strokeWidth}
          />
          {items.map((item) => {
            const pct = total > 0 ? item.totalAmount / total : 0
            const dashLength = pct * circumference
            const dashOffset = -cumulativePct * circumference
            cumulativePct += pct
            const isSelected = selectedCategoryId === item.categoryId

            return (
              <circle
                key={item.categoryId}
                cx="82"
                cy="82"
                r={radius}
                fill="none"
                stroke={sanitizeHexColor(item.colorHex)}
                strokeWidth={isSelected ? strokeWidth + 4 : strokeWidth}
                strokeDasharray={`${dashLength} ${circumference}`}
                strokeDashoffset={dashOffset}
                transform="rotate(-90 82 82)"
                style={{ cursor: onSelectCategory ? 'pointer' : 'default', transition: 'stroke-width 150ms' }}
                onClick={() => onSelectCategory?.(item)}
              />
            )
          })}
        </svg>
        <div
          style={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            pointerEvents: 'none',
            textAlign: 'center',
            padding: 16,
          }}
        >
          <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>Total</span>
          <strong className="tabular" style={{ fontSize: 13.5, marginTop: 2 }}>
            <AnimatedNumber value={total} format={(n) => formatCompactCurrency(n)} />
          </strong>
        </div>
      </div>
    </div>
  )
}

function formatComparisonBadge(item: ExpenseCategoryComparisonItem): {
  label: string
  tone: 'up' | 'down' | 'new' | 'flat'
} {
  if (item.previousAmount === 0 && item.currentAmount > 0) {
    return { label: 'Baru', tone: 'new' }
  }
  if (item.deltaAmount === 0) {
    return { label: 'Sama', tone: 'flat' }
  }
  const pct =
    item.deltaPercent !== null ? `${Math.abs(item.deltaPercent).toFixed(0)}%` : ''
  if (item.deltaAmount > 0) {
    return { label: `+${pct}`, tone: 'up' }
  }
  return { label: `-${pct}`, tone: 'down' }
}

export function ExpenseCategoryComparisonChart({
  comparison,
  onSelectCategory,
}: {
  comparison: ExpenseCategoryComparison
  onSelectCategory?: (item: ExpenseCategoryComparisonItem) => void
}) {
  const curLabel = `${formatShortPeriodLabel(comparison.period)} ${comparison.period.year}`
  const prevLabel = `${formatShortPeriodLabel(comparison.previousPeriod)} ${comparison.previousPeriod.year}`
  const curShort = formatShortPeriodLabel(comparison.period)
  const prevShort = formatShortPeriodLabel(comparison.previousPeriod)

  const maxAmount = Math.max(
    1,
    ...comparison.items.flatMap((i) => [i.currentAmount, i.previousAmount]),
  )

  return (
    <div className="expense-cmp-wrap">
      <div className="expense-cmp-legend" aria-label="Legenda perbandingan bulan">
        <span className="expense-cmp-legend-item">
          <span className="expense-cmp-swatch is-current" aria-hidden="true" />
          {curLabel}
        </span>
        <span className="expense-cmp-legend-item">
          <span className="expense-cmp-swatch is-prev" aria-hidden="true" />
          {prevLabel}
        </span>
      </div>

      <div className="expense-cmp-list">
        {comparison.items.map((item) => {
          const curPct = item.currentAmount > 0 ? Math.max(3, (item.currentAmount / maxAmount) * 100) : 0
          const prevPct = item.previousAmount > 0 ? Math.max(3, (item.previousAmount / maxAmount) * 100) : 0
          const badge = formatComparisonBadge(item)
          const color = sanitizeHexColor(item.colorHex)
          const clickable = Boolean(onSelectCategory && item.currentCount > 0)

          return (
            <button
              key={item.categoryId}
              type="button"
              className={`expense-cmp-row${clickable ? ' is-clickable' : ''}`}
              disabled={!clickable}
              aria-label={`${item.categoryName}: ${curLabel} ${formatCurrency(item.currentAmount)}, ${prevLabel} ${formatCurrency(item.previousAmount)}`}
              onClick={() => clickable && onSelectCategory?.(item)}
            >
              <div className="expense-cmp-row-head">
                <div className="expense-cmp-cat">
                  <span
                    className="expense-cmp-icon"
                    style={{ background: `${color}20`, color }}
                    aria-hidden="true"
                  >
                    <IconGlyph name={item.iconName} size={15} />
                  </span>
                  <span className="expense-cmp-name">{item.categoryName}</span>
                </div>

                <span className={`expense-cmp-badge tone-${badge.tone}`}>{badge.label}</span>
              </div>

              <div className="expense-cmp-bars">
                <div className="expense-cmp-bar-line">
                  <span className="expense-cmp-bar-month">{curShort}</span>
                  <div className="expense-cmp-track">
                    <div
                      className="expense-cmp-fill is-current"
                      style={{ transform: `scaleX(${curPct / 100})` }}
                    />
                  </div>
                  <span className="expense-cmp-val tabular">{formatCurrency(item.currentAmount)}</span>
                </div>

                <div className="expense-cmp-bar-line">
                  <span className="expense-cmp-bar-month">{prevShort}</span>
                  <div className="expense-cmp-track">
                    <div
                      className="expense-cmp-fill is-prev"
                      style={{ transform: `scaleX(${prevPct / 100})` }}
                    />
                  </div>
                  <span className="expense-cmp-val is-muted tabular">
                    {formatCurrency(item.previousAmount)}
                  </span>
                </div>
              </div>
            </button>
          )
        })}
      </div>
    </div>
  )
}
