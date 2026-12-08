import { Calendar, ChevronLeft, ChevronRight } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { getCurrentMonthPeriod } from '../lib/formatters'
import { getDaysInMonth } from '../lib/timezone'

const MONTH_NAMES_ID = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
] as const

const WEEKDAY_LABELS_ID = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'] as const

interface DayCalendarPickerProps {
  id: string
  value: string
  disabled?: boolean
  onChange: (nextDayText: string) => void
}

function parseValidDay(raw: string): number | null {
  const n = Number.parseInt(raw, 10)
  if (!Number.isInteger(n) || n < 1 || n > 31) return null
  return n
}

function getInitialViewPeriod(selectedDay: number | null): { year: number; month: number } {
  const now = getCurrentMonthPeriod()
  if (selectedDay && selectedDay > getDaysInMonth(now)) {
    const nextMonth = now.month === 12 ? 1 : now.month + 1
    const nextYear = now.month === 12 ? now.year + 1 : now.year
    return { year: nextYear, month: nextMonth }
  }
  return now
}

export function DayCalendarPicker({
  id,
  value,
  disabled = false,
  onChange,
}: DayCalendarPickerProps) {
  const selectedDay = parseValidDay(value)
  const [open, setOpen] = useState(false)
  const [viewPeriod, setViewPeriod] = useState(() => getInitialViewPeriod(selectedDay))
  const containerRef = useRef<HTMLDivElement | null>(null)
  const triggerRef = useRef<HTMLButtonElement | null>(null)

  const today = new Date()
  const todayYear = today.getFullYear()
  const todayMonth = today.getMonth() + 1
  const todayDay = today.getDate()

  const daysInViewMonth = getDaysInMonth(viewPeriod)
  const firstWeekday = new Date(viewPeriod.year, viewPeriod.month - 1, 1).getDay()
  const monthLabel = `${MONTH_NAMES_ID[viewPeriod.month - 1]} ${viewPeriod.year}`

  const openCalendar = () => {
    if (disabled) return
    setViewPeriod(getInitialViewPeriod(parseValidDay(value)))
    setOpen(true)
  }

  const toggleCalendar = () => {
    if (disabled) return
    if (open) {
      setOpen(false)
    } else {
      openCalendar()
    }
  }

  const shiftMonth = (delta: -1 | 1) => {
    setViewPeriod((prev) => {
      const m = prev.month + delta
      if (m < 1) return { year: prev.year - 1, month: 12 }
      if (m > 12) return { year: prev.year + 1, month: 1 }
      return { year: prev.year, month: m }
    })
  }

  const selectDay = (day: number) => {
    onChange(String(day))
    setOpen(false)
    triggerRef.current?.focus()
  }

  useEffect(() => {
    if (!open) return

    const onPointerDown = (e: PointerEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false)
      }
    }

    // Capture phase ensures Escape closes the calendar popover without closing the parent modal.
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.preventDefault()
      e.stopImmediatePropagation()
      setOpen(false)
      triggerRef.current?.focus()
    }

    document.addEventListener('pointerdown', onPointerDown)
    window.addEventListener('keydown', onKeyDown, true)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      window.removeEventListener('keydown', onKeyDown, true)
    }
  }, [open])

  return (
    <div className="day-picker" ref={containerRef}>
      <div className={`day-picker-control${open ? ' is-open' : ''}${disabled ? ' is-disabled' : ''}`}>
        <input
          id={id}
          type="text"
          inputMode="numeric"
          maxLength={2}
          autoComplete="off"
          placeholder="1 - 31"
          className="day-picker-input tabular"
          value={value}
          disabled={disabled}
          onClick={openCalendar}
          onChange={(e) => {
            const digitsOnly = e.target.value.replace(/\D/g, '').slice(0, 2)
            onChange(digitsOnly)
          }}
        />
        <button
          ref={triggerRef}
          type="button"
          className="day-picker-trigger"
          aria-label="Buka kalender tanggal"
          aria-expanded={open}
          aria-haspopup="dialog"
          disabled={disabled}
          onClick={toggleCalendar}
        >
          <Calendar size={16} aria-hidden="true" />
        </button>
      </div>

      {open && (
        <div
          className="day-picker-popover"
          role="dialog"
          aria-label="Pilih tanggal tagihan bulanan"
        >
          <div className="day-picker-header">
            <button
              type="button"
              className="day-picker-nav"
              aria-label="Bulan sebelumnya"
              onClick={() => shiftMonth(-1)}
            >
              <ChevronLeft size={16} aria-hidden="true" />
            </button>
            <span className="day-picker-month">{monthLabel}</span>
            <button
              type="button"
              className="day-picker-nav"
              aria-label="Bulan berikutnya"
              onClick={() => shiftMonth(1)}
            >
              <ChevronRight size={16} aria-hidden="true" />
            </button>
          </div>

          <div className="day-picker-weekdays" aria-hidden="true">
            {WEEKDAY_LABELS_ID.map((label) => (
              <span key={label} className="day-picker-weekday">
                {label}
              </span>
            ))}
          </div>

          <div className="day-picker-grid">
            {Array.from({ length: firstWeekday }, (_, idx) => (
              <span key={`empty-${idx}`} className="day-picker-spacer" aria-hidden="true" />
            ))}
            {Array.from({ length: daysInViewMonth }, (_, idx) => {
              const day = idx + 1
              const isSelected = selectedDay === day
              const isToday =
                viewPeriod.year === todayYear &&
                viewPeriod.month === todayMonth &&
                day === todayDay
              return (
                <button
                  key={day}
                  type="button"
                  className={`day-picker-cell tabular${isSelected ? ' is-selected' : ''}${isToday ? ' is-today' : ''}`}
                  aria-label={`Tanggal ${day} ${monthLabel}`}
                  aria-pressed={isSelected}
                  aria-current={isToday ? 'date' : undefined}
                  onClick={() => selectDay(day)}
                >
                  {day}
                </button>
              )
            })}
          </div>

          <p className="day-picker-hint">
            {selectedDay
              ? selectedDay >= 29
                ? `Setiap tgl ${selectedDay} · bulan pendek ikut akhir bulan`
                : `Setiap tanggal ${selectedDay} per bulan`
              : 'Pilih tanggal 1 sampai 31 setiap bulan'}
          </p>
        </div>
      )}
    </div>
  )
}
