import { describe, expect, it } from 'vitest'
import { formatRupiahInput, parseCurrencyInput } from '../lib/formatters'
import {
  formatDateKeyInTimezone,
  formatPeriodKey,
  getCurrentMonthPeriodInTimezone,
  getPeriodRangeInTimezone,
  isDateInPeriod,
  parseDateInputMiddayInTimezone,
  parseDateTimeLocalInTimezone,
  setActiveUserTimezone,
  zonedMidnightToUtcDate,
} from '../lib/timezone'

describe('Timezone Helpers (users/{uid}.timezone)', () => {
  it('computes accurate UTC instant boundaries for Asia/Jakarta (+07:00) vs UTC', () => {
    const decStartJakarta = zonedMidnightToUtcDate(2026, 12, 1, 'Asia/Jakarta')
    expect(decStartJakarta.toISOString()).toBe('2026-11-30T17:00:00.000Z')

    const range = getPeriodRangeInTimezone({ year: 2026, month: 12 }, 'Asia/Jakarta')
    expect(range.start.toISOString()).toBe('2026-11-30T17:00:00.000Z')
    expect(range.endExclusive.toISOString()).toBe('2026-12-31T17:00:00.000Z')
  })

  it('classifies midnight boundary timestamps into the correct month per timezone', () => {
    // 2026-11-30 18:00 UTC is 2026-12-01 01:00 in Asia/Jakarta (+07:00)
    const boundaryUtc = new Date('2026-11-30T18:00:00.000Z')

    expect(isDateInPeriod(boundaryUtc, { year: 2026, month: 12 }, 'Asia/Jakarta')).toBe(true)
    expect(isDateInPeriod(boundaryUtc, { year: 2026, month: 11 }, 'Asia/Jakarta')).toBe(false)
    expect(isDateInPeriod(boundaryUtc, { year: 2026, month: 11 }, 'UTC')).toBe(true)

    expect(getCurrentMonthPeriodInTimezone(boundaryUtc, 'Asia/Jakarta')).toEqual({
      year: 2026,
      month: 12,
    })
    expect(formatDateKeyInTimezone(boundaryUtc, 'Asia/Jakarta')).toBe('2026-12-01')
    expect(formatPeriodKey({ year: 2026, month: 4 })).toBe('2026-04')
  })

  it('falls back safely to Asia/Jakarta when given an invalid timezone', () => {
    expect(setActiveUserTimezone('Invalid/Zone')).toBe('Asia/Jakarta')
    expect(setActiveUserTimezone('Asia/Makassar')).toBe('Asia/Makassar')
    setActiveUserTimezone('Asia/Jakarta')
  })

  it('rejects non-existent calendar dates while allowing valid leap days', () => {
    expect(parseDateInputMiddayInTimezone('2026-02-31', 'Asia/Jakarta')).toBeNull()
    expect(parseDateInputMiddayInTimezone('2026-02-29', 'Asia/Jakarta')).toBeNull()
    expect(parseDateTimeLocalInTimezone('2026-04-31T10:30', 'Asia/Jakarta')).toBeNull()
    expect(parseDateInputMiddayInTimezone('2024-02-29', 'Asia/Jakarta')).not.toBeNull()
  })
})

describe('formatRupiahInput negative and decimal support', () => {
  it('preserves negative signs and decimals when enabled while keeping default positive behavior', () => {
    // Default positive integer behavior unchanged
    expect(formatRupiahInput('-150000')).toBe('150.000')
    expect(formatRupiahInput('150000')).toBe('150.000')

    // Negative & decimal enabled (used by WalletFormModal)
    expect(formatRupiahInput('-150000', { allowNegative: true, allowDecimal: true })).toBe(
      '-150.000',
    )
    expect(formatRupiahInput('-', { allowNegative: true, allowDecimal: true })).toBe('-')
    expect(formatRupiahInput('1250000,50', { allowNegative: true, allowDecimal: true })).toBe(
      '1.250.000,50',
    )
    expect(formatRupiahInput('-1250,5', { allowNegative: true, allowDecimal: true })).toBe(
      '-1.250,5',
    )
    expect(formatRupiahInput('1000,1234', { allowDecimal: true })).toBe('1.000,12')

    expect(parseCurrencyInput('-150.000')).toBe(-150000)
    expect(parseCurrencyInput('-1.250,50')).toBe(-1250.5)
    expect(parseCurrencyInput('-')).toBeNull()
  })
})
