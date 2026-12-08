import type { MonthPeriod } from '../types/dompetku'

export const DEFAULT_TIMEZONE = 'Asia/Jakarta'

let activeUserTimezone = DEFAULT_TIMEZONE

export function isValidTimezone(tz: string): boolean {
  if (!tz || tz.length > 64) return false
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz }).format(new Date())
    return true
  } catch {
    return false
  }
}

export function getActiveUserTimezone(): string {
  return activeUserTimezone
}

export function setActiveUserTimezone(tz: string | null | undefined): string {
  if (tz && isValidTimezone(tz)) {
    activeUserTimezone = tz
  } else {
    activeUserTimezone = DEFAULT_TIMEZONE
  }
  return activeUserTimezone
}

export function resetActiveUserTimezone(): void {
  activeUserTimezone = DEFAULT_TIMEZONE
}

export interface ZonedDateParts {
  year: number
  month: number
  day: number
  hour: number
  minute: number
  second: number
}

const partsFormatterCache = new Map<string, Intl.DateTimeFormat>()

function getPartsFormatter(timeZone: string): Intl.DateTimeFormat {
  let fmt = partsFormatterCache.get(timeZone)
  if (!fmt) {
    fmt = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    })
    partsFormatterCache.set(timeZone, fmt)
  }
  return fmt
}

export function getDatePartsInTimezone(
  date: Date,
  timeZone = getActiveUserTimezone(),
): ZonedDateParts {
  const safeTz = isValidTimezone(timeZone) ? timeZone : DEFAULT_TIMEZONE
  const parts = getPartsFormatter(safeTz).formatToParts(date)
  const get = (type: Intl.DateTimeFormatPartTypes) => {
    const raw = parts.find((p) => p.type === type)?.value ?? '0'
    return Number.parseInt(raw, 10)
  }

  const rawHour = get('hour')
  return {
    year: get('year'),
    month: get('month'),
    day: get('day'),
    hour: rawHour === 24 ? 0 : rawHour,
    minute: get('minute'),
    second: get('second'),
  }
}

/**
 * Returns the UTC timestamp (ms) corresponding to local wall-clock YYYY-MM-DD 00:00:00.000
 * in the target IANA timezone. Handles DST and non-integer offsets accurately.
 */
export function zonedMidnightToUtcDate(
  year: number,
  month: number,
  day: number,
  timeZone = getActiveUserTimezone(),
): Date {
  const safeTz = isValidTimezone(timeZone) ? timeZone : DEFAULT_TIMEZONE
  const targetUtcGuess = Date.UTC(year, month - 1, day, 0, 0, 0, 0)

  // Two-pass offset refinement handles DST transitions accurately.
  let candidate = targetUtcGuess
  for (let i = 0; i < 2; i++) {
    const zoned = getDatePartsInTimezone(new Date(candidate), safeTz)
    const zonedAsUtc = Date.UTC(
      zoned.year,
      zoned.month - 1,
      zoned.day,
      zoned.hour,
      zoned.minute,
      zoned.second,
      0,
    )
    const diffMs = zonedAsUtc - targetUtcGuess
    candidate -= diffMs
  }

  return new Date(candidate)
}

export function getCurrentMonthPeriodInTimezone(
  now = new Date(),
  timeZone = getActiveUserTimezone(),
): MonthPeriod {
  const parts = getDatePartsInTimezone(now, timeZone)
  return { year: parts.year, month: parts.month }
}

export function getPeriodRangeInTimezone(
  period: MonthPeriod,
  timeZone = getActiveUserTimezone(),
): { start: Date; endExclusive: Date } {
  const start = zonedMidnightToUtcDate(period.year, period.month, 1, timeZone)
  const nextYear = period.month === 12 ? period.year + 1 : period.year
  const nextMonth = period.month === 12 ? 1 : period.month + 1
  const endExclusive = zonedMidnightToUtcDate(nextYear, nextMonth, 1, timeZone)
  return { start, endExclusive }
}

export function isDateInPeriod(
  date: Date,
  period: MonthPeriod,
  timeZone = getActiveUserTimezone(),
): boolean {
  const parts = getDatePartsInTimezone(date, timeZone)
  return parts.year === period.year && parts.month === period.month
}

export function formatPeriodKey(period: MonthPeriod): string {
  return `${String(period.year).padStart(4, '0')}-${String(period.month).padStart(2, '0')}`
}

export function getPeriodFromDate(
  date: Date,
  timeZone = getActiveUserTimezone(),
): MonthPeriod {
  const parts = getDatePartsInTimezone(date, timeZone)
  return { year: parts.year, month: parts.month }
}

export function formatDateKeyInTimezone(
  date: Date,
  timeZone = getActiveUserTimezone(),
): string {
  const parts = getDatePartsInTimezone(date, timeZone)
  return `${String(parts.year).padStart(4, '0')}-${String(parts.month).padStart(2, '0')}-${String(parts.day).padStart(2, '0')}`
}

export function getDaysInMonth(period: MonthPeriod): number {
  return new Date(Date.UTC(period.year, period.month, 0)).getUTCDate()
}

export function getDaysUntilDateInTimezone(
  targetDate: Date,
  now = new Date(),
  timeZone = getActiveUserTimezone(),
): number {
  const targetParts = getDatePartsInTimezone(targetDate, timeZone)
  const todayParts = getDatePartsInTimezone(now, timeZone)
  const targetUtc = Date.UTC(targetParts.year, targetParts.month - 1, targetParts.day)
  const todayUtc = Date.UTC(todayParts.year, todayParts.month - 1, todayParts.day)
  return Math.round((targetUtc - todayUtc) / 86_400_000)
}

export function parseDateTimeLocalInTimezone(
  raw: string,
  timeZone = getActiveUserTimezone(),
): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(raw.trim())
  if (!m) return null
  const year = Number(m[1])
  const month = Number(m[2])
  const day = Number(m[3])
  const hour = Number(m[4])
  const minute = Number(m[5])
  const second = m[6] ? Number(m[6]) : 0
  if (
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > getDaysInMonth({ year, month }) ||
    hour > 23 ||
    minute > 59 ||
    second > 59
  ) {
    return null
  }
  const midnight = zonedMidnightToUtcDate(year, month, day, timeZone)
  return new Date(midnight.getTime() + ((hour * 60 + minute) * 60 + second) * 1000)
}

export function parseDateInputMiddayInTimezone(
  raw: string,
  timeZone = getActiveUserTimezone(),
): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw.trim())
  if (!m) return null
  const year = Number(m[1])
  const month = Number(m[2])
  const day = Number(m[3])
  if (month < 1 || month > 12 || day < 1 || day > getDaysInMonth({ year, month })) return null
  const midnight = zonedMidnightToUtcDate(year, month, day, timeZone)
  return new Date(midnight.getTime() + 12 * 60 * 60 * 1000)
}
