import type { MonthPeriod } from '../types/dompetku'
import {
  getActiveUserTimezone,
  getCurrentMonthPeriodInTimezone,
  getDatePartsInTimezone,
  getPeriodRangeInTimezone,
} from './timezone'

const INT_FORMAT = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 0 })
const DEC_FORMAT = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 2 })

const FULL_MONTHS = [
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

const SHORT_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agt',
  'Sep',
  'Okt',
  'Nov',
  'Des',
] as const

export interface RupiahInputFormatOptions {
  allowNegative?: boolean
  allowDecimal?: boolean
}

export function formatCurrency(
  amount: number,
  options: { withPrefix?: boolean; showPlusSign?: boolean } = {},
): string {
  const safeAmount = Number.isFinite(amount) ? amount : 0
  const { withPrefix = true, showPlusSign = false } = options
  const isNegative = safeAmount < 0
  const absVal = Math.abs(safeAmount)
  const isWhole = Math.abs(absVal - Math.trunc(absVal)) < 0.005
  const formatted = isWhole ? INT_FORMAT.format(Math.round(absVal)) : DEC_FORMAT.format(absVal)
  const prefix = withPrefix ? 'Rp ' : ''

  if (isNegative) return `-${prefix}${formatted}`
  if (showPlusSign && absVal > 0) return `+${prefix}${formatted}`
  return `${prefix}${formatted}`
}

export function formatCompactCurrency(amount: number): string {
  const safeAmount = Number.isFinite(amount) ? amount : 0
  const absVal = Math.abs(safeAmount)
  const sign = safeAmount < 0 ? '-' : ''
  if (absVal >= 1_000_000_000_000) {
    return `${sign}Rp ${DEC_FORMAT.format(absVal / 1_000_000_000_000)} T`
  }
  if (absVal >= 1_000_000_000) {
    return `${sign}Rp ${DEC_FORMAT.format(absVal / 1_000_000_000)} M`
  }
  if (absVal >= 1_000_000) {
    return `${sign}Rp ${DEC_FORMAT.format(absVal / 1_000_000)} jt`
  }
  if (absVal >= 1_000) {
    return `${sign}Rp ${DEC_FORMAT.format(absVal / 1_000)} rb`
  }
  return `${sign}Rp ${Math.round(absVal)}`
}

export function formatRupiahInput(
  raw: string,
  options: RupiahInputFormatOptions = {},
): string {
  const { allowNegative = false, allowDecimal = false } = options
  const trimmed = raw.trim()
  if (!trimmed) return ''

  const hasLeadingMinus = allowNegative && trimmed.startsWith('-')

  if (allowDecimal) {
    const cleaned = trimmed.replace(/Rp/gi, '').replace(/\s+/g, '')
    const withoutSign = cleaned.startsWith('-') ? cleaned.slice(1) : cleaned
    const commaIdx = withoutSign.indexOf(',')
    const intRaw = commaIdx >= 0 ? withoutSign.slice(0, commaIdx) : withoutSign
    const fracRaw = commaIdx >= 0 ? withoutSign.slice(commaIdx + 1) : ''

    const intDigits = intRaw.replace(/[^0-9]/g, '').slice(0, 13)
    const fracDigits = fracRaw.replace(/[^0-9]/g, '').slice(0, 2)

    if (!intDigits && !fracDigits) {
      return hasLeadingMinus ? '-' : ''
    }

    const intVal = intDigits ? Math.min(1_000_000_000_000, Number.parseInt(intDigits, 10)) : 0
    if (!Number.isFinite(intVal)) return ''
    const formattedInt = formatCurrency(intVal, { withPrefix: false })
    const prefix = hasLeadingMinus ? '-' : ''

    if (commaIdx >= 0) {
      return `${prefix}${formattedInt},${fracDigits}`
    }
    return `${prefix}${formattedInt}`
  }

  const digits = trimmed.replace(/[^0-9]/g, '').slice(0, 13)
  if (!digits) return hasLeadingMinus ? '-' : ''
  const parsed = Math.min(1_000_000_000_000, Number.parseInt(digits, 10))
  if (!Number.isFinite(parsed)) return ''
  const formatted = formatCurrency(parsed, { withPrefix: false })
  return hasLeadingMinus && parsed > 0 ? `-${formatted}` : hasLeadingMinus ? '-' : formatted
}

export function parseCurrencyInput(raw: string): number | null {
  const cleaned = raw.replace(/Rp/gi, '').replace(/\s+/g, '').trim()
  if (!cleaned || cleaned === '-' || cleaned === ',') return null
  const normalized = cleaned.replace(/\./g, '').replace(',', '.')
  const parsed = Number(normalized)
  return Number.isFinite(parsed) ? parsed : null
}

export function getCurrentMonthPeriod(
  now = new Date(),
  timeZone?: string,
): MonthPeriod {
  if (timeZone) {
    return getCurrentMonthPeriodInTimezone(now, timeZone)
  }
  return getCurrentMonthPeriodInTimezone(now, getActiveUserTimezone())
}

export function getPreviousMonthPeriod(period: MonthPeriod): MonthPeriod {
  if (period.month === 1) {
    return { year: period.year - 1, month: 12 }
  }
  return { year: period.year, month: period.month - 1 }
}

export function getNextMonthPeriod(period: MonthPeriod): MonthPeriod {
  if (period.month === 12) {
    return { year: period.year + 1, month: 1 }
  }
  return { year: period.year, month: period.month + 1 }
}

export function isSamePeriod(a: MonthPeriod, b: MonthPeriod): boolean {
  return a.year === b.year && a.month === b.month
}

export function formatPeriodLabel(period: MonthPeriod): string {
  return `${FULL_MONTHS[period.month - 1]} ${period.year}`
}

export function formatShortPeriodLabel(period: MonthPeriod): string {
  return SHORT_MONTHS[period.month - 1]
}

export function getPeriodRange(
  period: MonthPeriod,
  timeZone = getActiveUserTimezone(),
): { start: Date; endExclusive: Date } {
  return getPeriodRangeInTimezone(period, timeZone)
}

export function formatDateGroupHeader(
  date: Date,
  relativeTo = new Date(),
  timeZone = getActiveUserTimezone(),
): string {
  const dParts = getDatePartsInTimezone(date, timeZone)
  const rParts = getDatePartsInTimezone(relativeTo, timeZone)
  const targetDay = Date.UTC(dParts.year, dParts.month - 1, dParts.day)
  const today = Date.UTC(rParts.year, rParts.month - 1, rParts.day)
  const yesterday = today - 24 * 60 * 60 * 1000

  if (targetDay === today) return 'Hari ini'
  if (targetDay === yesterday) return 'Kemarin'
  return new Intl.DateTimeFormat('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone,
  }).format(date)
}

export function formatShortDate(
  date: Date,
  timeZone = getActiveUserTimezone(),
): string {
  return new Intl.DateTimeFormat('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone,
  }).format(date)
}

export function formatTime(
  date: Date,
  timeZone = getActiveUserTimezone(),
): string {
  return new Intl.DateTimeFormat('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone,
  })
    .format(date)
    .replace('.', ':')
}

export function toDateTimeLocalValue(
  date: Date,
  timeZone = getActiveUserTimezone(),
): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  const p = getDatePartsInTimezone(date, timeZone)
  return `${p.year}-${pad(p.month)}-${pad(p.day)}T${pad(p.hour)}:${pad(p.minute)}`
}
