import { describe, expect, it } from 'vitest'
import {
  computeTransactionDedupHash,
  escapeCsvCell,
  parseCsvTransactions,
  serializeTransactionsToCsv,
} from '../services/exportImportService'
import { advanceBillDueDate, buildMonthlyDueDate } from '../services/billService'
import { advanceInstallmentDate } from '../services/installmentService'
import type { TransactionItem } from '../types/dompetku'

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

describe('Safe CSV Export & Dedup Import (Phase 2)', () => {
  it('escapes Excel formula injection payloads (=, +, -, @, tab, CR) and adds UTF-8 BOM', () => {
    expect(escapeCsvCell('=HYPERLINK("http://evil","Click")')).toBe(
      `"'=HYPERLINK(""http://evil"",""Click"")"`,
    )
    expect(escapeCsvCell('+SUM(A1:A5)')).toBe("'+SUM(A1:A5)")
    expect(escapeCsvCell('-2+3')).toBe("'-2+3")
    expect(escapeCsvCell('@cmd')).toBe("'@cmd")
    expect(escapeCsvCell('Makan siang')).toBe('Makan siang')

    const tx: TransactionItem = {
      id: 't1',
      userId: 'u1',
      walletId: 'w1',
      destinationWalletId: null,
      categoryId: 'c1',
      type: 'expense',
      amount: 50_000,
      transactionDate: new Date('2026-12-05T10:00:00.000Z'),
      note: '=cmd|calc',
      walletName: 'BCA',
      destinationWalletName: null,
      categoryName: 'Makan & Minum',
      categoryIconName: 'restaurant',
      categoryColorHex: '#EA580C',
    }
    const csv = serializeTransactionsToCsv([tx])
    expect(csv.startsWith('\uFEFF')).toBe(true)
    expect(csv).toContain("'=cmd|calc")
  })

  it('parses Indonesian semicolon/comma bank CSVs accurately (DD/MM/YYYY, decimals, transfer skip) and generates stable dedup hashes', async () => {
    const csv = [
      'Tanggal;Jenis;Nominal;Kategori;Catatan',
      '05/12/2026;Debit;Rp 75.000;Makan & Minum;Kopi Kenangan',
      '06/12/2026;Kredit;Rp 5.000.000;Gaji;Gaji Desember',
      '07/12/2026;Debit;15000.50;Belanja;Decimal float export',
      '08/12/2026;Kredit;1,250,000.50;Bonus;US bank format',
      '09/12/2026;transfer;500000;;Pindah dompet',
    ].join('\n')

    const rows = parseCsvTransactions(csv)
    expect(rows).toHaveLength(4)
    expect(rows[0]).toMatchObject({
      type: 'expense',
      amount: 75_000,
      note: 'Kopi Kenangan',
      categoryHint: 'Makan & Minum',
    })
    // DD/MM/YYYY must parse 05/12/2026 as 5 December 2026, never May 12
    expect(rows[0].date.getFullYear()).toBe(2026)
    expect(rows[0].date.getMonth()).toBe(11)
    expect(rows[0].date.getDate()).toBe(5)

    expect(rows[1]).toMatchObject({
      type: 'income',
      amount: 5_000_000,
      note: 'Gaji Desember',
    })
    // Raw float export and US-formatted decimal must preserve exact decimal value
    expect(rows[2].amount).toBe(15_000.5)
    expect(rows[3].amount).toBe(1_250_000.5)

    const h1 = await computeTransactionDedupHash({
      dateIso: rows[0].date.toISOString(),
      type: rows[0].type,
      amount: rows[0].amount,
      walletId: 'w1',
      note: '  Kopi   Kenangan ',
    })
    const h2 = await computeTransactionDedupHash({
      dateIso: rows[0].date.toISOString(),
      type: rows[0].type,
      amount: rows[0].amount,
      walletId: 'w1',
      note: 'kopi kenangan',
    })
    expect(h1).toBe(h2)
    expect(h1.length).toBeGreaterThanOrEqual(16)
  })
})
