import { Calendar, Check, ChevronDown } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useDompetku } from '../hooks/useDompetkuData'
import {
  formatPeriodLabel,
  formatShortPeriodLabel,
  getCurrentMonthPeriod,
  getNextMonthPeriod,
  getPreviousMonthPeriod,
  isSamePeriod,
} from '../lib/formatters'
import type { MonthPeriod } from '../types/dompetku'

function buildPeriodOptions(current: MonthPeriod, active: MonthPeriod): MonthPeriod[] {
  const periods: MonthPeriod[] = []
  let cursor = getNextMonthPeriod(getNextMonthPeriod(current))
  for (let i = 0; i < 15; i++) {
    periods.push(cursor)
    cursor = getPreviousMonthPeriod(cursor)
  }

  if (!periods.some((item) => isSamePeriod(item, active))) {
    periods.push(active)
    periods.sort((a, b) => (b.year !== a.year ? b.year - a.year : b.month - a.month))
  }
  return periods
}

export function MonthSelectorBar({ compact = false }: { compact?: boolean }) {
  const { period, setPeriod } = useDompetku()
  const [open, setOpen] = useState(false)
  const containerRef = useRef<HTMLDivElement | null>(null)
  const triggerRef = useRef<HTMLButtonElement | null>(null)

  const current = getCurrentMonthPeriod()
  const fullLabel = formatPeriodLabel(period)
  const shortLabel = `${formatShortPeriodLabel(period)} ${period.year}`
  const options = buildPeriodOptions(current, period)

  useEffect(() => {
    if (!open) return

    const onPointerDown = (e: PointerEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false)
      }
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false)
        triggerRef.current?.focus()
      }
    }

    window.addEventListener('pointerdown', onPointerDown)
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('pointerdown', onPointerDown)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  const handleSelect = (next: MonthPeriod) => {
    setPeriod(next)
    setOpen(false)
    triggerRef.current?.focus()
  }

  return (
    <div ref={containerRef} className={`month-dropdown-anchor${compact ? ' is-compact' : ''}`}>
      <button
        ref={triggerRef}
        type="button"
        className={`month-dropdown-trigger${open ? ' is-open' : ''}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`Pilih bulan: ${fullLabel}`}
        onClick={() => setOpen((prev) => !prev)}
      >
        <Calendar size={14} style={{ color: 'var(--transfer)', flexShrink: 0 }} aria-hidden="true" />
        <span className="month-label-full">{fullLabel}</span>
        <span className="month-label-short" aria-hidden="true">
          {shortLabel}
        </span>
        <ChevronDown
          size={14}
          className="month-dropdown-chevron"
          style={{ flexShrink: 0 }}
          aria-hidden="true"
        />
      </button>

      {open && (
        <div
          className="month-dropdown-menu"
          role="listbox"
          aria-label="Daftar periode bulan"
        >
          {options.map((opt) => {
            const isSelected = isSamePeriod(opt, period)
            const isCurrentMonth = isSamePeriod(opt, current)
            const label = formatPeriodLabel(opt)
            return (
              <button
                key={`${opt.year}-${opt.month}`}
                type="button"
                role="option"
                aria-selected={isSelected}
                className={`month-dropdown-option${isSelected ? ' is-selected' : ''}`}
                onClick={() => handleSelect(opt)}
              >
                <span className="month-dropdown-option-text">
                  <span>{label}</span>
                  {isCurrentMonth && <span className="month-dropdown-current-pill">Bulan ini</span>}
                </span>
                {isSelected && <Check size={14} aria-hidden="true" />}
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}
