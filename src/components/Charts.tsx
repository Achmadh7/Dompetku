import { useState } from 'react'
import {
  formatCompactCurrency,
  formatCurrency,
  formatShortPeriodLabel,
} from '../lib/formatters'
import { sanitizeHexColor } from '../lib/iconMap'
import type { CategoryBreakdownItem, MonthlyCashflowPoint } from '../types/dompetku'

export function CashflowTrendChart({ points }: { points: MonthlyCashflowPoint[] }) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null)

  const maxValue = Math.max(
    1,
    ...points.flatMap((p) => [p.totalIncome, p.totalExpense]),
  )

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div style={{ display: 'flex', gap: 16, fontSize: 12.5, color: 'var(--text-muted)' }}>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <span
            style={{
              width: 10,
              height: 10,
              borderRadius: 3,
              background: 'var(--income)',
            }}
          />
          Pemasukan
        </span>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <span
            style={{
              width: 10,
              height: 10,
              borderRadius: 3,
              background: 'var(--expense)',
            }}
          />
          Pengeluaran
        </span>
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: `repeat(${points.length}, minmax(0, 1fr))`,
          gap: 10,
          alignItems: 'end',
          height: 185,
          paddingTop: 18,
          borderBottom: '1px solid var(--border-subtle)',
        }}
      >
        {points.map((pt, idx) => {
          const incomePct = Math.max(pt.totalIncome > 0 ? 4 : 0, (pt.totalIncome / maxValue) * 100)
          const expensePct = Math.max(
            pt.totalExpense > 0 ? 4 : 0,
            (pt.totalExpense / maxValue) * 100,
          )
          const label = formatShortPeriodLabel({ year: pt.year, month: pt.month })

          return (
            <div
              key={`${pt.year}-${pt.month}`}
              onMouseEnter={() => setHoveredIdx(idx)}
              onMouseLeave={() => setHoveredIdx(null)}
              onFocus={() => setHoveredIdx(idx)}
              tabIndex={0}
              style={{
                height: '100%',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'flex-end',
                alignItems: 'center',
                gap: 6,
                position: 'relative',
                paddingBottom: 6,
              }}
            >
              <div
                style={{
                  flex: 1,
                  width: '100%',
                  display: 'flex',
                  alignItems: 'flex-end',
                  justifyContent: 'center',
                  gap: 5,
                }}
              >
                <div
                  title={`Pemasukan ${label}: ${formatCurrency(pt.totalIncome)}`}
                  style={{
                    width: 13,
                    height: `${incomePct}%`,
                    minHeight: pt.totalIncome > 0 ? 4 : 2,
                    borderRadius: '6px 6px 2px 2px',
                    background: 'var(--income)',
                    opacity: pt.totalIncome > 0 ? 0.92 : 0.2,
                    transition: 'height 220ms var(--ease-out)',
                  }}
                />
                <div
                  title={`Pengeluaran ${label}: ${formatCurrency(pt.totalExpense)}`}
                  style={{
                    width: 13,
                    height: `${expensePct}%`,
                    minHeight: pt.totalExpense > 0 ? 4 : 2,
                    borderRadius: '6px 6px 2px 2px',
                    background: 'var(--expense)',
                    opacity: pt.totalExpense > 0 ? 0.92 : 0.2,
                    transition: 'height 220ms var(--ease-out)',
                  }}
                />
              </div>
              <span style={{ fontSize: 11.5, color: 'var(--text-muted)', fontWeight: 600 }}>
                {label}
              </span>
            </div>
          )
        })}
      </div>

      {hoveredIdx !== null && points[hoveredIdx] && (
        <div
          className="metric-box"
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'space-between',
            gap: 10,
            fontSize: 12.5,
          }}
        >
          <strong>
            {formatShortPeriodLabel({
              year: points[hoveredIdx].year,
              month: points[hoveredIdx].month,
            })}{' '}
            {points[hoveredIdx].year}
          </strong>
          <span className="tabular" style={{ color: 'var(--income)' }}>
            +{formatCompactCurrency(points[hoveredIdx].totalIncome)}
          </span>
          <span className="tabular" style={{ color: 'var(--expense)' }}>
            -{formatCompactCurrency(points[hoveredIdx].totalExpense)}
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
        <svg viewBox="0 0 164 164" width="164" height="164" aria-label="Proporsi kategori">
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
            {formatCompactCurrency(total)}
          </strong>
        </div>
      </div>
    </div>
  )
}
