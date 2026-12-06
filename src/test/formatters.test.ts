import { describe, expect, it } from 'vitest'
import {
  formatCompactCurrency,
  formatCurrency,
  formatDateGroupHeader,
  formatPeriodLabel,
  formatRupiahInput,
  getNextMonthPeriod,
  getPreviousMonthPeriod,
  parseCurrencyInput,
} from '../lib/formatters'

describe('Currency & Input Formatters', () => {
  it('formats Rupiah amounts cleanly', () => {
    expect(formatCurrency(150000)).toBe('Rp 150.000')
    expect(formatCurrency(-25000)).toBe('-Rp 25.000')
    expect(formatCurrency(50000, { showPlusSign: true })).toBe('+Rp 50.000')
    expect(formatCurrency(0)).toBe('Rp 0')
  })

  it('formats compact Indonesian amounts', () => {
    expect(formatCompactCurrency(1_500_000)).toBe('Rp 1,5 jt')
    expect(formatCompactCurrency(250_000)).toBe('Rp 250 rb')
    expect(formatCompactCurrency(2_000_000_000)).toBe('Rp 2 M')
  })

  it('formats and parses live Rupiah input strings', () => {
    expect(formatRupiahInput('150000')).toBe('150.000')
    expect(formatRupiahInput('Rp 1.250.000')).toBe('1.250.000')
    expect(parseCurrencyInput('150.000')).toBe(150000)
    expect(parseCurrencyInput('Rp 1.250.000')).toBe(1250000)
    expect(parseCurrencyInput('')).toBeNull()
  })
})

describe('Date & Period Formatters', () => {
  it('navigates across year boundaries correctly', () => {
    expect(getPreviousMonthPeriod({ year: 2026, month: 1 })).toEqual({ year: 2025, month: 12 })
    expect(getNextMonthPeriod({ year: 2026, month: 12 })).toEqual({ year: 2027, month: 1 })
    expect(formatPeriodLabel({ year: 2026, month: 12 })).toBe('Desember 2026')
  })

  it('formats today and yesterday headers in Indonesian', () => {
    const ref = new Date('2026-12-05T14:00:00+07:00')
    expect(formatDateGroupHeader(new Date('2026-12-05T09:00:00+07:00'), ref, 'Asia/Jakarta')).toBe(
      'Hari ini',
    )
    expect(formatDateGroupHeader(new Date('2026-12-04T21:00:00+07:00'), ref, 'Asia/Jakarta')).toBe(
      'Kemarin',
    )
  })
})
