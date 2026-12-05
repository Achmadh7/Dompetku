import type { MonthPeriod } from '../types/dompetku'

const INT_FORMAT = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 0 })
const DEC_FORMAT = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 2 })
const FULL_DATE_FORMAT = new Intl.DateTimeFormat('id-ID', {
  weekday: 'long',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
})
const SHORT_DATE_FORMAT = new Intl.DateTimeFormat('id-ID', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
})
const TIME_FORMAT = new Intl.DateTimeFormat('id-ID', {
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
})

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

export function formatCurrency(
  amount: number,
  options: { withPrefix?: boolean; showPlusSign?: boolean } = {},
): string {
  const { withPrefix = true, showPlusSign = false } = options
  const isNegative = amount < 0
  const absVal = Math.abs(amount)
  const isWhole = Math.abs(absVal - Math.trunc(absVal)) < 0.005
  const formatted = isWhole ? INT_FORMAT.format(Math.round(absVal)) : DEC_FORMAT.format(absVal)
  const prefix = withPrefix ? 'Rp ' : ''

  if (isNegative) return `-${prefix}${formatted}`
  if (showPlusSign && absVal > 0) return `+${prefix}${formatted}`
  return `${prefix}${formatted}`
}

export function formatCompactCurrency(amount: number): string {
  const absVal = Math.abs(amount)
  const sign = amount < 0 ? '-' : ''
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

export function formatRupiahInput(raw: string): string {
  const digits = raw.replace(/[^0-9]/g, '')
  if (!digits) return ''
  const parsed = Number.parseInt(digits, 10)
  if (!Number.isFinite(parsed)) return ''
  return formatCurrency(parsed, { withPrefix: false })
}

export function parseCurrencyInput(raw: string): number | null {
  const cleaned = raw.replace(/Rp/gi, '').replace(/\s+/g, '').trim()
  if (!cleaned) return null
  const normalized = cleaned.replace(/\./g, '').replace(',', '.')
  const parsed = Number(normalized)
  return Number.isFinite(parsed) ? parsed : null
}

export function getCurrentMonthPeriod(now = new Date()): MonthPeriod {
  return { year: now.getFullYear(), month: now.getMonth() + 1 }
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

export function getPeriodRange(period: MonthPeriod): { start: Date; endExclusive: Date } {
  const start = new Date(period.year, period.month - 1, 1, 0, 0, 0, 0)
  const endExclusive =
    period.month === 12
      ? new Date(period.year + 1, 0, 1, 0, 0, 0, 0)
      : new Date(period.year, period.month, 1, 0, 0, 0, 0)
  return { start, endExclusive }
}

export function formatDateGroupHeader(date: Date, relativeTo = new Date()): string {
  const targetDay = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime()
  const today = new Date(
    relativeTo.getFullYear(),
    relativeTo.getMonth(),
    relativeTo.getDate(),
  ).getTime()
  const yesterday = today - 24 * 60 * 60 * 1000

  if (targetDay === today) return 'Hari ini'
  if (targetDay === yesterday) return 'Kemarin'
  return FULL_DATE_FORMAT.format(date)
}

export function formatShortDate(date: Date): string {
  return SHORT_DATE_FORMAT.format(date)
}

export function formatTime(date: Date): string {
  return TIME_FORMAT.format(date).replace('.', ':')
}

export function toDateTimeLocalValue(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}
