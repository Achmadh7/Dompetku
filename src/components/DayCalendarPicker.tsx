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

interface ParsedDueDate {
  day: number
  period?: { year: number; month: number }
}

export function formatShortDueDate(
  day: number,
  period: { year: number; month: number },
): string {
  const dd = String(day).padStart(2, '0')
  const mm = String(period.month).padStart(2, '0')
  const yy = String(Math.abs(period.year) % 100).padStart(2, '0')
  return `${dd}/${mm}/${yy}`
}

export function parseDueDateInput(raw: string): ParsedDueDate | null {
  const trimmed = raw.trim()
  if (!trimmed) return null

  const fullMatch = /^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/.exec(trimmed)
  if (fullMatch) {
    const day = Number.parseInt(fullMatch[1], 10)
    const month = Number.parseInt(fullMatch[2], 10)
    const rawYear = Number.parseInt(fullMatch[3], 10)
    const year = fullMatch[3].length === 2 ? 2000 + rawYear : rawYear
    if (month < 1 || month > 12) return null
    const maxDay = getDaysInMonth({ year, month })
    if (day < 1 || day > maxDay) return null
    return { day, period: { year, month } }
  }

  if (/^\d{1,2}$/.test(trimmed)) {
    const day = Number.parseInt(trimmed, 10)
    if (day >= 1 && day <= 31) return { day }
  }

  return null
}

function getInitialViewPeriod(parsed: ParsedDueDate | null): { year: number; month: number } {
  if (parsed?.period) {
    return parsed.period
  }
  const now = getCurrentMonthPeriod()
  if (parsed && parsed.day > getDaysInMonth(now)) {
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
  const parsedDate = parseDueDateInput(value)
  const selectedDay = parsedDate?.day ?? null
  const [open, setOpen] = useState(false)
  const [viewPeriod, setViewPeriod] = useState(() => getInitialViewPeriod(parsedDate))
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
    setViewPeriod(getInitialViewPeriod(parseDueDateInput(value)))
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
    onChange(formatShortDueDate(day, viewPeriod))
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
          maxLength={8}
          autoComplete="off"
          placeholder="dd/mm/yy"
          className="day-picker-input tabular"
          value={value}
          disabled={disabled}
          onClick={openCalendar}
          onChange={(e) => {
            const sanitized = e.target.value.replace(/[^\d/]/g, '').slice(0, 8)
            onChange(sanitized)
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
              const isSelected =
                selectedDay === day &&
                (!parsedDate?.period ||
                  (parsedDate.period.year === viewPeriod.year &&
                    parsedDate.period.month === viewPeriod.month))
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
                ? `Setiap tgl ${selectedDay} (${formatShortDueDate(selectedDay, viewPeriod)}) · bulan pendek ikut akhir bulan`
                : `Setiap tgl ${selectedDay} (${formatShortDueDate(selectedDay, viewPeriod)}) per bulan`
              : 'Pilih tanggal atau ketik format dd/mm/yy'}
          </p>
        </div>
      )}
    </div>
  )
}
