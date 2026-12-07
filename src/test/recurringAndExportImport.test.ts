import { describe, expect, it } from 'vitest'
import { advanceBillDueDate, buildMonthlyDueDate } from '../services/billService'
import { advanceInstallmentDate } from '../services/installmentService'

describe('Monthly Bill & Installment Schedule Engine (Phase 2)', () => {
  it('clamps short months on dueDay 31 and restores day 31 in following 31-day months', () => {
    const jan31 = buildMonthlyDueDate(2026, 1, 31)
    expect(jan31.getDate()).toBe(31)

    const febClamped = advanceBillDueDate(jan31, 31)
    expect(febClamped.getFullYear()).toBe(2026)
    expect(febClamped.getMonth()).toBe(1)
    expect(febClamped.getDate()).toBe(28)

    const marRestored = advanceBillDueDate(febClamped, 31)
    expect(marRestored.getFullYear()).toBe(2026)
    expect(marRestored.getMonth()).toBe(2)
    expect(marRestored.getDate()).toBe(31)
  })

  it('advances weekly and monthly installment schedules cleanly', () => {
    const jan31 = new Date(2026, 0, 31, 9, 0, 0)
    const febNext = advanceInstallmentDate(jan31, 'monthly')
    expect(febNext.getMonth()).toBe(1)
    expect(febNext.getDate()).toBe(28)

    const weekNext = advanceInstallmentDate(new Date(2026, 10, 1, 9, 0, 0), 'weekly')
    expect(weekNext.getMonth()).toBe(10)
    expect(weekNext.getDate()).toBe(8)
  })
})
