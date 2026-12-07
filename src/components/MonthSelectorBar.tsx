import { Calendar, ChevronLeft, ChevronRight } from 'lucide-react'
import { useDompetku } from '../hooks/useDompetkuData'
import {
  formatPeriodLabel,
  formatShortPeriodLabel,
  getCurrentMonthPeriod,
  getNextMonthPeriod,
  getPreviousMonthPeriod,
  isSamePeriod,
} from '../lib/formatters'

export function MonthSelectorBar({ compact = false }: { compact?: boolean }) {
  const { period, setPeriod } = useDompetku()
  const current = getCurrentMonthPeriod()
  const isCurrent = isSamePeriod(period, current)
  const fullLabel = formatPeriodLabel(period)
  const shortLabel = `${formatShortPeriodLabel(period)} ${period.year}`

  if (compact) {
    return (
      <div className="month-bar-compact" role="group" aria-label="Pilih bulan">
        <button
          type="button"
          className="month-compact-btn"
          aria-label="Bulan sebelumnya"
          title="Bulan sebelumnya"
          onClick={() => setPeriod(getPreviousMonthPeriod(period))}
        >
          <ChevronLeft size={16} />
        </button>

        <div className="month-compact-label">
          <Calendar size={14} style={{ color: 'var(--transfer)', flexShrink: 0 }} aria-hidden="true" />
          <span className="month-label-full">{fullLabel}</span>
          <span className="month-label-short" aria-hidden="true">
            {shortLabel}
          </span>
          {!isCurrent && (
            <button
              type="button"
              className="chip-btn month-reset-chip"
              title="Kembali ke bulan ini"
              onClick={() => setPeriod(current)}
            >
              Bulan ini
            </button>
          )}
        </div>

        <button
          type="button"
          className="month-compact-btn"
          aria-label="Bulan berikutnya"
          title="Bulan berikutnya"
          onClick={() => setPeriod(getNextMonthPeriod(period))}
        >
          <ChevronRight size={16} />
        </button>
      </div>
    )
  }

  return (
    <div
      className="glass-card"
      style={{
        padding: '8px 12px',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 8,
      }}
    >
      <button
        type="button"
        className="icon-btn"
        aria-label="Bulan sebelumnya"
        title="Bulan sebelumnya"
        onClick={() => setPeriod(getPreviousMonthPeriod(period))}
      >
        <ChevronLeft size={18} />
      </button>

      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <Calendar size={15} style={{ color: 'var(--transfer)' }} aria-hidden="true" />
        <strong style={{ fontSize: 14.5 }}>{fullLabel}</strong>
        {!isCurrent && (
          <button
            type="button"
            className="chip-btn"
            style={{ minHeight: 26, padding: '0 9px', fontSize: 11.5 }}
            onClick={() => setPeriod(current)}
          >
            Bulan ini
          </button>
        )}
      </div>

      <button
        type="button"
        className="icon-btn"
        aria-label="Bulan berikutnya"
        title="Bulan berikutnya"
        onClick={() => setPeriod(getNextMonthPeriod(period))}
      >
        <ChevronRight size={18} />
      </button>
    </div>
  )
}
