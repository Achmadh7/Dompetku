import { render, screen, fireEvent } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { MonthSelectorBar } from '../components/MonthSelectorBar'
import { DompetkuProvider } from '../hooks/useDompetkuData'
import { formatPeriodLabel, getCurrentMonthPeriod, getPreviousMonthPeriod } from '../lib/formatters'

describe('MonthSelectorBar', () => {
  it('displays current month and navigates to previous month on click', () => {
    const current = getCurrentMonthPeriod()
    const prev = getPreviousMonthPeriod(current)

    render(
      <DompetkuProvider>
        <MonthSelectorBar />
      </DompetkuProvider>,
    )

    expect(screen.getByText(formatPeriodLabel(current))).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Bulan sebelumnya' }))
    expect(screen.getByText(formatPeriodLabel(prev))).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Bulan ini' })).toBeInTheDocument()
  })
})
