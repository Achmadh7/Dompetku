import { Capacitor, registerPlugin } from '@capacitor/core'
import writeXlsxFile, { type Row, type Sheet, type SheetOptions } from 'write-excel-file/universal-single-thread'
import {
  formatCurrency,
  formatPeriodLabel,
  formatShortDate,
  formatTime,
  getPreviousMonthPeriod,
} from '../lib/formatters'
import { detectIosPwaStatus } from '../lib/iosPwa'

type ReportSheet = Sheet<ArrayBuffer | Blob>
type SheetColumns = NonNullable<SheetOptions<ArrayBuffer | Blob>['columns']>
import {
  formatDateKeyInTimezone,
  formatPeriodKey,
  getActiveUserTimezone,
  getDatePartsInTimezone,
  getDaysInMonth,
  getPeriodRangeInTimezone,
  zonedMidnightToUtcDate,
} from '../lib/timezone'
import {
  DompetkuError,
  TRANSACTION_TYPE_LABELS,
  WALLET_TYPE_LABELS,
  type BillItem,
  type InstallmentItem,
  type MonthPeriod,
  type MonthlyBudgetOverview,
  type SavingsGoal,
  type TransactionItem,
  type TransactionType,
  type Wallet,
} from '../types/dompetku'

interface FileExportPluginApi {
  saveBase64File(options: {
    fileName: string
    mimeType: string
    base64Data: string
  }): Promise<{ uri: string; fileName: string; savedPath: string }>
  openOrShareFile(options: {
    uri: string
    mimeType: string
    title?: string
  }): Promise<void>
}

const FileExport = registerPlugin<FileExportPluginApi>('FileExport')
export const XLSX_MIME_TYPE =
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
const OBJECT_URL_REVOKE_DELAY_MS = 60_000

export type ReportPreset = 'this_month' | 'last_month' | 'last_3_months' | 'this_year' | 'custom'
export type ReportTxTypeFilter = 'all' | TransactionType

export interface ResolvedReportRange {
  startDate: Date
  endDateExclusive: Date
  startDateKey: string
  endDateKey: string
  label: string
  effectiveDays: number
}

export interface ExcelReportInput {
  periodLabel: string
  startDateKey: string
  endDateKey: string
  effectiveDays: number
  timeZone: string
  walletFilterLabel: string
  walletId: string
  typeFilter: ReportTxTypeFilter
  transactions: TransactionItem[]
  wallets: Wallet[]
  goals?: SavingsGoal[]
  budgetOverview?: MonthlyBudgetOverview | null
  bills?: BillItem[]
  installments?: InstallmentItem[]
  includeWalletsAndGoals: boolean
  includeBudgetsAndBills: boolean
  generatedAt?: Date
}

export interface ReportSummaryStats {
  totalIncome: number
  totalExpense: number
  totalTransfer: number
  netCashflow: number
  activeWalletBalance: number
  dailyAverageExpense: number
  transactionCount: number
  topExpenseCategories: Array<{
    categoryName: string
    count: number
    total: number
  }>
}

const FORMULA_INJECTION_RE = /^[=+\-@\t\r]/
const FORMULA_TRIMMED_RE = /^[=+\-@]/
const DATE_KEY_RE = /^(\d{4})-(\d{2})-(\d{2})$/
const HEADER_FILL = '#1E293B'
const HEADER_TEXT = '#FFFFFF'
const SECTION_FILL = '#EFF6FF'
const SECTION_TEXT = '#1D4ED8'
const TOTAL_FILL = '#F1F5F9'
const CURRENCY_FMT = '#,##0'
const PERCENT_FMT = '0.0%'

// Neutralize spreadsheet formula triggers on user-entered text cells.
export function sanitizeExcelText(raw: string | null | undefined): string {
  if (!raw) return ''
  if (FORMULA_INJECTION_RE.test(raw) || FORMULA_TRIMMED_RE.test(raw.trimStart())) {
    return `'${raw}`
  }
  return raw
}

function pad2(value: number): string {
  return String(value).padStart(2, '0')
}

function toDateKey(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, '0')}-${pad2(month)}-${pad2(day)}`
}

function parseDateKey(key: string): { year: number; month: number; day: number } | null {
  const match = DATE_KEY_RE.exec(key.trim())
  if (!match) return null
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  if (month < 1 || month > 12 || day < 1 || day > getDaysInMonth({ year, month })) {
    return null
  }
  return { year, month, day }
}

function addDaysUtcKey(dateKey: string, offsetDays: number): { year: number; month: number; day: number } {
  const parsed = parseDateKey(dateKey)
  if (!parsed) throw new Error(`Tanggal tidak valid: ${dateKey}`)
  const shifted = new Date(Date.UTC(parsed.year, parsed.month - 1, parsed.day + offsetDays))
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
    day: shifted.getUTCDate(),
  }
}

function diffDaysInclusive(startKey: string, endKey: string): number {
  const start = parseDateKey(startKey)
  const end = parseDateKey(endKey)
  if (!start || !end) return 1
  const startMs = Date.UTC(start.year, start.month - 1, start.day)
  const endMs = Date.UTC(end.year, end.month - 1, end.day)
  return Math.max(1, Math.round((endMs - startMs) / 86_400_000) + 1)
}

export function formatExcelDate(date: Date, timeZone = getActiveUserTimezone()): string {
  const parts = getDatePartsInTimezone(date, timeZone)
  return `${pad2(parts.day)}/${pad2(parts.month)}/${parts.year}`
}

export function resolveReportRange(
  preset: ReportPreset,
  customStartKey: string,
  customEndKey: string,
  now = new Date(),
  timeZone = getActiveUserTimezone(),
): ResolvedReportRange {
  const today = getDatePartsInTimezone(now, timeZone)
  const currentPeriod: MonthPeriod = { year: today.year, month: today.month }
  const todayKey = toDateKey(today.year, today.month, today.day)

  let startDateKey: string
  let endDateKey: string
  let label: string
  let startDate: Date
  let endDateExclusive: Date

  if (preset === 'this_month') {
    const range = getPeriodRangeInTimezone(currentPeriod, timeZone)
    startDate = range.start
    endDateExclusive = range.endExclusive
    startDateKey = toDateKey(currentPeriod.year, currentPeriod.month, 1)
    endDateKey = toDateKey(
      currentPeriod.year,
      currentPeriod.month,
      getDaysInMonth(currentPeriod),
    )
    label = `Bulan Ini (${formatPeriodLabel(currentPeriod)})`
  } else if (preset === 'last_month') {
    const prev = getPreviousMonthPeriod(currentPeriod)
    const range = getPeriodRangeInTimezone(prev, timeZone)
    startDate = range.start
    endDateExclusive = range.endExclusive
    startDateKey = toDateKey(prev.year, prev.month, 1)
    endDateKey = toDateKey(prev.year, prev.month, getDaysInMonth(prev))
    label = `Bulan Lalu (${formatPeriodLabel(prev)})`
  } else if (preset === 'last_3_months') {
    const startPeriod = getPreviousMonthPeriod(getPreviousMonthPeriod(currentPeriod))
    startDate = getPeriodRangeInTimezone(startPeriod, timeZone).start
    endDateExclusive = getPeriodRangeInTimezone(currentPeriod, timeZone).endExclusive
    startDateKey = toDateKey(startPeriod.year, startPeriod.month, 1)
    endDateKey = toDateKey(
      currentPeriod.year,
      currentPeriod.month,
      getDaysInMonth(currentPeriod),
    )
    label = `3 Bulan (${formatPeriodLabel(startPeriod)} - ${formatPeriodLabel(currentPeriod)})`
  } else if (preset === 'this_year') {
    startDate = zonedMidnightToUtcDate(today.year, 1, 1, timeZone)
    endDateExclusive = zonedMidnightToUtcDate(today.year + 1, 1, 1, timeZone)
    startDateKey = toDateKey(today.year, 1, 1)
    endDateKey = toDateKey(today.year, 12, 31)
    label = `Tahun ${today.year}`
  } else {
    const startParsed = parseDateKey(customStartKey)
    const endParsed = parseDateKey(customEndKey)
    if (!startParsed || !endParsed) {
      throw new Error('Format tanggal kustom tidak valid.')
    }
    if (customStartKey > customEndKey) {
      throw new Error('Tanggal mulai tidak boleh melebihi tanggal akhir.')
    }
    const nextAfterEnd = addDaysUtcKey(customEndKey, 1)
    startDate = zonedMidnightToUtcDate(
      startParsed.year,
      startParsed.month,
      startParsed.day,
      timeZone,
    )
    endDateExclusive = zonedMidnightToUtcDate(
      nextAfterEnd.year,
      nextAfterEnd.month,
      nextAfterEnd.day,
      timeZone,
    )
    startDateKey = customStartKey
    endDateKey = customEndKey
    label = `${formatExcelDate(startDate, timeZone)} - ${formatShortDate(
      new Date(endDateExclusive.getTime() - 1000),
      timeZone,
    )}`
  }

  const effectiveEndKey = startDateKey <= todayKey && endDateKey > todayKey ? todayKey : endDateKey
  return {
    startDate,
    endDateExclusive,
    startDateKey,
    endDateKey,
    label,
    effectiveDays: diffDaysInclusive(startDateKey, effectiveEndKey),
  }
}

export function filterReportTransactions(
  transactions: TransactionItem[],
  walletId: string,
  typeFilter: ReportTxTypeFilter,
): TransactionItem[] {
  return transactions.filter((tx) => {
    if (walletId !== 'all') {
      const touchesWallet = tx.walletId === walletId || tx.destinationWalletId === walletId
      if (!touchesWallet) return false
    }
    if (typeFilter !== 'all' && tx.type !== typeFilter) {
      return false
    }
    return true
  })
}

export function computeReportStats(
  transactions: TransactionItem[],
  wallets: Wallet[],
  walletId: string,
  effectiveDays: number,
): ReportSummaryStats {
  let totalIncome = 0
  let totalExpense = 0
  let totalTransfer = 0
  const categoryMap = new Map<string, { count: number; total: number }>()

  for (const tx of transactions) {
    if (tx.type === 'income') {
      totalIncome += tx.amount
    } else if (tx.type === 'expense') {
      totalExpense += tx.amount
      const name = tx.categoryName ?? 'Lainnya'
      const prev = categoryMap.get(name) ?? { count: 0, total: 0 }
      categoryMap.set(name, { count: prev.count + 1, total: prev.total + tx.amount })
    } else {
      totalTransfer += tx.amount
    }
  }

  const targetWallets =
    walletId === 'all'
      ? wallets.filter((w) => !w.isArchived)
      : wallets.filter((w) => w.id === walletId)
  const activeWalletBalance = targetWallets.reduce((sum, w) => sum + w.currentBalance, 0)

  const topExpenseCategories = [...categoryMap.entries()]
    .map(([categoryName, entry]) => ({ categoryName, count: entry.count, total: entry.total }))
    .sort((a, b) => b.total - a.total)

  return {
    totalIncome,
    totalExpense,
    totalTransfer,
    netCashflow: totalIncome - totalExpense,
    activeWalletBalance,
    dailyAverageExpense: Math.round(totalExpense / Math.max(1, effectiveDays)),
    transactionCount: transactions.length,
    topExpenseCategories,
  }
}

function headerCell(label: string, align: 'left' | 'right' = 'left') {
  return {
    value: label,
    type: String,
    fontWeight: 'bold' as const,
    color: HEADER_TEXT,
    backgroundColor: HEADER_FILL,
    align,
  }
}

function sectionBanner(label: string) {
  return {
    value: label,
    type: String,
    fontWeight: 'bold' as const,
    color: SECTION_TEXT,
    backgroundColor: SECTION_FILL,
  }
}

function txCategoryLabel(tx: TransactionItem): string {
  if (tx.type === 'transfer') return 'Transfer Antar Dompet'
  return sanitizeExcelText(tx.categoryName ?? 'Tanpa Kategori')
}

function txWalletLabel(tx: TransactionItem): string {
  const source = tx.walletName ?? 'Dompet'
  if (tx.type === 'transfer') {
    const target = tx.destinationWalletName ?? 'Tujuan'
    return sanitizeExcelText(`${source} -> ${target}`)
  }
  return sanitizeExcelText(source)
}

function txNoteLabel(tx: TransactionItem): string {
  const base = tx.note?.trim() ?? ''
  if (tx.type === 'transfer' && tx.feeAmount && tx.feeAmount > 0) {
    const feeText = `Biaya admin ${formatCurrency(tx.feeAmount)}`
    return sanitizeExcelText(base ? `${base} (${feeText})` : feeText)
  }
  return sanitizeExcelText(base)
}

function buildTransactionsSheet(
  transactions: TransactionItem[],
  timeZone: string,
): { sheet: ReportSheet; rowCount: number } {
  const rows: Row[] = [
    [
      headerCell('No', 'right'),
      headerCell('Tanggal'),
      headerCell('Waktu'),
      headerCell('Jenis'),
      headerCell('Kategori'),
      headerCell('Dompet'),
      headerCell('Nominal', 'right'),
      headerCell('Catatan'),
    ],
  ]

  transactions.forEach((tx, index) => {
    rows.push([
      { value: index + 1, type: Number, format: CURRENCY_FMT },
      { value: formatExcelDate(tx.transactionDate, timeZone), type: String },
      { value: formatTime(tx.transactionDate, timeZone), type: String },
      { value: TRANSACTION_TYPE_LABELS[tx.type], type: String },
      { value: txCategoryLabel(tx), type: String },
      { value: txWalletLabel(tx), type: String },
      { value: tx.amount, type: Number, format: CURRENCY_FMT },
      { value: txNoteLabel(tx), type: String },
    ])
  })

  if (transactions.length > 0) {
    const lastDataRow = transactions.length + 1
    rows.push([
      { value: '', type: String, backgroundColor: TOTAL_FILL },
      { value: 'Total Nominal (Semua Jenis)', type: String, fontWeight: 'bold', backgroundColor: TOTAL_FILL },
      { value: '', type: String, backgroundColor: TOTAL_FILL },
      { value: '', type: String, backgroundColor: TOTAL_FILL },
      { value: '', type: String, backgroundColor: TOTAL_FILL },
      { value: '', type: String, backgroundColor: TOTAL_FILL },
      {
        value: `=SUM(G2:G${lastDataRow})`,
        type: 'Formula',
        format: CURRENCY_FMT,
        fontWeight: 'bold',
        backgroundColor: TOTAL_FILL,
      },
      { value: `${transactions.length} transaksi`, type: String, backgroundColor: TOTAL_FILL },
    ])
  } else {
    rows.push([
      { value: '', type: String },
      { value: 'Belum ada transaksi pada filter ini', type: String },
    ])
  }

  const columns: SheetColumns = [
    { width: 6 },
    { width: 14 },
    { width: 10 },
    { width: 15 },
    { width: 22 },
    { width: 26 },
    { width: 18 },
    { width: 38 },
  ]

  return {
    sheet: {
      sheet: 'Transaksi',
      data: rows,
      columns,
      stickyRowsCount: 1,
    },
    rowCount: transactions.length,
  }
}

function buildSummarySheet(
  input: ExcelReportInput,
  stats: ReportSummaryStats,
  txCount: number,
  generatedAt: Date,
): ReportSheet {
  const txLastRow = txCount + 1
  const hasTx = txCount > 0

  const rows: Row[] = [
    [sectionBanner('Laporan Keuangan Dompetku'), sectionBanner(''), sectionBanner(''), sectionBanner('')],
    [
      { value: 'Periode Laporan', type: String, fontWeight: 'bold' },
      { value: sanitizeExcelText(input.periodLabel), type: String },
    ],
    [
      { value: 'Rentang Tanggal', type: String, fontWeight: 'bold' },
      { value: `${input.startDateKey} s.d. ${input.endDateKey}`, type: String },
    ],
    [
      { value: 'Filter Dompet', type: String, fontWeight: 'bold' },
      { value: sanitizeExcelText(input.walletFilterLabel), type: String },
    ],
    [
      { value: 'Filter Jenis', type: String, fontWeight: 'bold' },
      {
        value:
          input.typeFilter === 'all' ? 'Semua Jenis' : TRANSACTION_TYPE_LABELS[input.typeFilter],
        type: String,
      },
    ],
    [
      { value: 'Zona Waktu & Diekspor', type: String, fontWeight: 'bold' },
      {
        value: `${input.timeZone} · ${formatExcelDate(generatedAt, input.timeZone)} ${formatTime(generatedAt, input.timeZone)}`,
        type: String,
      },
    ],
    [],
    [headerCell('Ringkasan Kas'), headerCell('Nilai (Rp)', 'right'), headerCell('Keterangan')],
    [
      { value: 'Total Pemasukan', type: String, fontWeight: 'bold' },
      hasTx
        ? {
            value: `=SUMIF(Transaksi!D2:D${txLastRow},"Pemasukan",Transaksi!G2:G${txLastRow})`,
            type: 'Formula',
            format: CURRENCY_FMT,
          }
        : { value: 0, type: Number, format: CURRENCY_FMT },
      { value: 'Dari sheet Transaksi', type: String },
    ],
    [
      { value: 'Total Pengeluaran', type: String, fontWeight: 'bold' },
      hasTx
        ? {
            value: `=SUMIF(Transaksi!D2:D${txLastRow},"Pengeluaran",Transaksi!G2:G${txLastRow})`,
            type: 'Formula',
            format: CURRENCY_FMT,
          }
        : { value: 0, type: Number, format: CURRENCY_FMT },
      { value: 'Dari sheet Transaksi', type: String },
    ],
    [
      { value: 'Selisih Bersih (Net)', type: String, fontWeight: 'bold', backgroundColor: TOTAL_FILL },
      {
        value: '=B9-B10',
        type: 'Formula',
        format: CURRENCY_FMT,
        fontWeight: 'bold',
        backgroundColor: TOTAL_FILL,
      },
      { value: 'Pemasukan dikurangi Pengeluaran', type: String, backgroundColor: TOTAL_FILL },
    ],
    [
      { value: 'Total Transfer', type: String },
      hasTx
        ? {
            value: `=SUMIF(Transaksi!D2:D${txLastRow},"Transfer",Transaksi!G2:G${txLastRow})`,
            type: 'Formula',
            format: CURRENCY_FMT,
          }
        : { value: 0, type: Number, format: CURRENCY_FMT },
      { value: 'Mutasi antar dompet', type: String },
    ],
    [
      { value: 'Saldo Dompet Aktif', type: String, fontWeight: 'bold' },
      { value: stats.activeWalletBalance, type: Number, format: CURRENCY_FMT },
      { value: sanitizeExcelText(input.walletFilterLabel), type: String },
    ],
    [
      { value: 'Rata-rata Pengeluaran / Hari', type: String },
      {
        value: `=ROUND(B10/${Math.max(1, input.effectiveDays)},0)`,
        type: 'Formula',
        format: CURRENCY_FMT,
      },
      { value: `${Math.max(1, input.effectiveDays)} hari efektif`, type: String },
    ],
    [],
    [
      headerCell('Pengeluaran per Kategori'),
      headerCell('Transaksi', 'right'),
      headerCell('Total (Rp)', 'right'),
      headerCell('Porsi', 'right'),
    ],
  ]

  if (stats.topExpenseCategories.length === 0) {
    rows.push([{ value: 'Belum ada transaksi pengeluaran pada periode ini', type: String }])
  } else {
    stats.topExpenseCategories.forEach((cat, idx) => {
      const sheetRowNumber = 17 + idx
      rows.push([
        { value: sanitizeExcelText(cat.categoryName), type: String },
        { value: cat.count, type: Number, format: CURRENCY_FMT },
        { value: cat.total, type: Number, format: CURRENCY_FMT },
        stats.totalExpense > 0
          ? { value: `=C${sheetRowNumber}/$B$10`, type: 'Formula', format: PERCENT_FMT }
          : { value: 0, type: Number, format: PERCENT_FMT },
      ])
    })
  }

  return {
    sheet: 'Ringkasan',
    data: rows,
    columns: [{ width: 32 }, { width: 20 }, { width: 30 }, { width: 14 }],
  }
}

function buildWalletsAndGoalsSheet(
  wallets: Wallet[],
  goals: SavingsGoal[],
  timeZone: string,
): ReportSheet {
  const orderedWallets = [...wallets].sort((a, b) => Number(a.isArchived) - Number(b.isArchived))
  const activeWalletCount = orderedWallets.filter((w) => !w.isArchived).length

  const rows: Row[] = [
    [
      headerCell('Nama Dompet'),
      headerCell('Jenis'),
      headerCell('Saldo Saat Ini (Rp)', 'right'),
      headerCell('Status'),
    ],
  ]

  if (orderedWallets.length === 0) {
    rows.push([{ value: 'Belum ada data dompet', type: String }])
  } else {
    for (const wallet of orderedWallets) {
      rows.push([
        { value: sanitizeExcelText(wallet.name), type: String },
        { value: WALLET_TYPE_LABELS[wallet.type], type: String },
        { value: wallet.currentBalance, type: Number, format: CURRENCY_FMT },
        { value: wallet.isArchived ? 'Diarsipkan' : 'Aktif', type: String },
      ])
    }

    const totalRangeEnd = orderedWallets.length + 1
    rows.push([
      { value: 'Total Saldo Semua Dompet', type: String, fontWeight: 'bold', backgroundColor: TOTAL_FILL },
      { value: `${activeWalletCount} aktif`, type: String, backgroundColor: TOTAL_FILL },
      {
        value: `=SUM(C2:C${totalRangeEnd})`,
        type: 'Formula',
        format: CURRENCY_FMT,
        fontWeight: 'bold',
        backgroundColor: TOTAL_FILL,
      },
      { value: '', type: String, backgroundColor: TOTAL_FILL },
    ])
  }

  rows.push([])
  rows.push([sectionBanner('Target Tabungan'), sectionBanner(''), sectionBanner(''), sectionBanner(''), sectionBanner(''), sectionBanner('')])
  rows.push([
    headerCell('Nama Target'),
    headerCell('Terkumpul (Rp)', 'right'),
    headerCell('Target (Rp)', 'right'),
    headerCell('Progres', 'right'),
    headerCell('Status'),
    headerCell('Tenggat'),
  ])

  if (goals.length === 0) {
    rows.push([{ value: 'Belum ada target tabungan', type: String }])
  } else {
    const startRow = rows.length + 1
    goals.forEach((goal, idx) => {
      const r = startRow + idx
      rows.push([
        { value: sanitizeExcelText(goal.name), type: String },
        { value: goal.currentAmount, type: Number, format: CURRENCY_FMT },
        { value: goal.targetAmount, type: Number, format: CURRENCY_FMT },
        goal.targetAmount > 0
          ? { value: `=B${r}/C${r}`, type: 'Formula', format: PERCENT_FMT }
          : { value: 0, type: Number, format: PERCENT_FMT },
        { value: goal.status === 'completed' ? 'Tercapai' : 'Berjalan', type: String },
        { value: goal.targetDate ? formatExcelDate(goal.targetDate, timeZone) : '-', type: String },
      ])
    })
  }

  return {
    sheet: 'Dompet & Target',
    data: rows,
    columns: [
      { width: 26 },
      { width: 18 },
      { width: 20 },
      { width: 14 },
      { width: 14 },
      { width: 16 },
    ],
  }
}

function buildBudgetsAndBillsSheet(
  budgetOverview: MonthlyBudgetOverview | null | undefined,
  bills: BillItem[],
  installments: InstallmentItem[],
  wallets: Wallet[],
  timeZone: string,
): ReportSheet {
  const walletNames = new Map(wallets.map((w) => [w.id, w.name]))
  const todayParts = getDatePartsInTimezone(new Date(), timeZone)
  const currentPeriodKey = formatPeriodKey({
    year: todayParts.year,
    month: todayParts.month,
  })

  const rows: Row[] = [
    [
      sectionBanner(
        budgetOverview
          ? `Anggaran Bulan ${formatPeriodLabel({ year: budgetOverview.year, month: budgetOverview.month })}`
          : 'Anggaran Bulanan',
      ),
      sectionBanner(''),
      sectionBanner(''),
      sectionBanner(''),
      sectionBanner(''),
      sectionBanner(''),
    ],
    [
      headerCell('Kategori'),
      headerCell('Batas Bulanan (Rp)', 'right'),
      headerCell('Terpakai (Rp)', 'right'),
      headerCell('Sisa (Rp)', 'right'),
      headerCell('Pemakaian', 'right'),
      headerCell('Status'),
    ],
  ]

  const budgetItems = budgetOverview?.items ?? []
  if (budgetItems.length === 0) {
    rows.push([{ value: 'Belum ada anggaran kategori bulan ini', type: String }])
  } else {
    const startRow = rows.length + 1
    budgetItems.forEach((item, idx) => {
      const r = startRow + idx
      rows.push([
        { value: sanitizeExcelText(item.categoryName), type: String },
        { value: item.monthlyLimit, type: Number, format: CURRENCY_FMT },
        { value: item.spentAmount, type: Number, format: CURRENCY_FMT },
        { value: `=B${r}-C${r}`, type: 'Formula', format: CURRENCY_FMT },
        item.monthlyLimit > 0
          ? { value: `=C${r}/B${r}`, type: 'Formula', format: PERCENT_FMT }
          : { value: 0, type: Number, format: PERCENT_FMT },
        {
          value:
            item.status === 'exceeded'
              ? 'Melebihi'
              : item.status === 'warning'
                ? 'Mendekati'
                : 'Aman',
          type: String,
        },
      ])
    })
    const endRow = startRow + budgetItems.length - 1
    rows.push([
      { value: 'Total Anggaran', type: String, fontWeight: 'bold', backgroundColor: TOTAL_FILL },
      {
        value: `=SUM(B${startRow}:B${endRow})`,
        type: 'Formula',
        format: CURRENCY_FMT,
        fontWeight: 'bold',
        backgroundColor: TOTAL_FILL,
      },
      {
        value: `=SUM(C${startRow}:C${endRow})`,
        type: 'Formula',
        format: CURRENCY_FMT,
        fontWeight: 'bold',
        backgroundColor: TOTAL_FILL,
      },
      {
        value: `=SUM(D${startRow}:D${endRow})`,
        type: 'Formula',
        format: CURRENCY_FMT,
        fontWeight: 'bold',
        backgroundColor: TOTAL_FILL,
      },
      { value: '', type: String, backgroundColor: TOTAL_FILL },
      { value: '', type: String, backgroundColor: TOTAL_FILL },
    ])
  }

  rows.push([])
  rows.push([sectionBanner('Tagihan Rutin'), sectionBanner(''), sectionBanner(''), sectionBanner(''), sectionBanner('')])
  rows.push([
    headerCell('Nama Tagihan'),
    headerCell('Nominal (Rp)', 'right'),
    headerCell('Jatuh Tempo'),
    headerCell('Dompet'),
    headerCell('Status Bulan Ini'),
  ])

  if (bills.length === 0) {
    rows.push([{ value: 'Belum ada tagihan rutin', type: String }])
  } else {
    for (const bill of bills) {
      const paidThisMonth = bill.lastPaidPeriod === currentPeriodKey
      const statusLabel = !bill.isActive ? 'Nonaktif' : paidThisMonth ? 'Lunas Bulan Ini' : 'Belum Bayar'
      rows.push([
        { value: sanitizeExcelText(bill.title), type: String },
        { value: bill.amount, type: Number, format: CURRENCY_FMT },
        { value: `Tgl ${bill.dueDay} (${formatExcelDate(bill.nextDueDate, timeZone)})`, type: String },
        { value: sanitizeExcelText(walletNames.get(bill.walletId) ?? 'Dompet'), type: String },
        { value: statusLabel, type: String },
      ])
    }
  }

  rows.push([])
  rows.push([sectionBanner('Cicilan'), sectionBanner(''), sectionBanner(''), sectionBanner(''), sectionBanner(''), sectionBanner('')])
  rows.push([
    headerCell('Nama Cicilan'),
    headerCell('Nominal / Periode (Rp)', 'right'),
    headerCell('Sisa Nominal (Rp)', 'right'),
    headerCell('Terbayar'),
    headerCell('Frekuensi'),
    headerCell('Status'),
  ])

  if (installments.length === 0) {
    rows.push([{ value: 'Belum ada catatan cicilan', type: String }])
  } else {
    for (const inst of installments) {
      rows.push([
        { value: sanitizeExcelText(inst.title), type: String },
        { value: inst.installmentAmount, type: Number, format: CURRENCY_FMT },
        { value: inst.remainingAmount, type: Number, format: CURRENCY_FMT },
        { value: `${inst.paidCount}/${inst.totalTenor}x`, type: String },
        { value: inst.frequency === 'weekly' ? 'Mingguan' : 'Bulanan', type: String },
        { value: inst.status === 'completed' ? 'Lunas' : `Aktif (${formatExcelDate(inst.nextDueDate, timeZone)})`, type: String },
      ])
    }
  }

  return {
    sheet: 'Anggaran & Kewajiban',
    data: rows,
    columns: [
      { width: 26 },
      { width: 20 },
      { width: 20 },
      { width: 18 },
      { width: 16 },
      { width: 18 },
    ],
  }
}

export function buildExcelReportSheets(input: ExcelReportInput): {
  sheets: ReportSheet[]
  stats: ReportSummaryStats
} {
  const filtered = filterReportTransactions(input.transactions, input.walletId, input.typeFilter)
  const stats = computeReportStats(filtered, input.wallets, input.walletId, input.effectiveDays)
  const generatedAt = input.generatedAt ?? new Date()

  const txSheet = buildTransactionsSheet(filtered, input.timeZone)
  const summarySheet = buildSummarySheet(input, stats, txSheet.rowCount, generatedAt)

  const sheets: ReportSheet[] = [summarySheet, txSheet.sheet]
  if (input.includeWalletsAndGoals) {
    sheets.push(buildWalletsAndGoalsSheet(input.wallets, input.goals ?? [], input.timeZone))
  }
  if (input.includeBudgetsAndBills) {
    sheets.push(
      buildBudgetsAndBillsSheet(
        input.budgetOverview,
        input.bills ?? [],
        input.installments ?? [],
        input.wallets,
        input.timeZone,
      ),
    )
  }

  return { sheets, stats }
}

export function buildExcelFileName(startDateKey: string, endDateKey: string): string {
  return `Dompetku_Laporan_${startDateKey}_${endDateKey}.xlsx`
}

export async function generateExcelReportBlob(input: ExcelReportInput): Promise<{
  blob: Blob
  fileName: string
  stats: ReportSummaryStats
}> {
  const { sheets, stats } = buildExcelReportSheets(input)
  const rawBlob = await writeXlsxFile(sheets, {
    fontFamily: 'Calibri',
    fontSize: 11,
  }).toBlob()
  const blob =
    rawBlob.type === XLSX_MIME_TYPE
      ? rawBlob
      : new Blob([rawBlob], { type: XLSX_MIME_TYPE })
  return {
    blob,
    fileName: buildExcelFileName(input.startDateKey, input.endDateKey),
    stats,
  }
}

async function blobToBase64(blob: Blob): Promise<string> {
  const buffer = await blob.arrayBuffer()
  const bytes = new Uint8Array(buffer)
  const chunkSize = 0x8000
  let binary = ''
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize)
    binary += String.fromCharCode(...chunk)
  }
  return btoa(binary)
}

export async function openExportedExcelFile(
  contentUri: string,
  title = 'Laporan Keuangan Dompetku',
): Promise<void> {
  if (!Capacitor.isNativePlatform() || !contentUri) return
  await FileExport.openOrShareFile({
    uri: contentUri,
    mimeType: XLSX_MIME_TYPE,
    title,
  })
}

export async function saveExcelReport(input: ExcelReportInput): Promise<{
  fileName: string
  stats: ReportSummaryStats
  method: 'native' | 'share' | 'download'
  savedPath?: string
  contentUri?: string
}> {
  const { blob, fileName, stats } = await generateExcelReportBlob(input)

  if (Capacitor.isNativePlatform()) {
    try {
      const base64Data = await blobToBase64(blob)
      const saved = await FileExport.saveBase64File({
        fileName,
        mimeType: XLSX_MIME_TYPE,
        base64Data,
      })
      return {
        fileName: saved.fileName || fileName,
        stats,
        method: 'native',
        savedPath: saved.savedPath,
        contentUri: saved.uri,
      }
    } catch (nativeErr) {
      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        const file = new File([blob], fileName, { type: XLSX_MIME_TYPE })
        const canShareFiles =
          typeof navigator.canShare === 'function' ? navigator.canShare({ files: [file] }) : false
        if (canShareFiles) {
          await navigator.share({
            files: [file],
            title: 'Laporan Keuangan Dompetku',
          })
          return { fileName, stats, method: 'share' }
        }
      }
      throw new DompetkuError(
        nativeErr instanceof Error && nativeErr.message
          ? `Gagal menyimpan berkas Excel ke penyimpanan HP: ${nativeErr.message}`
          : 'Gagal menyimpan berkas Excel ke penyimpanan HP.',
      )
    }
  }

  // iOS Safari / standalone PWA does not reliably save blob <a download> to Files.
  const iosStatus = detectIosPwaStatus()
  if (
    iosStatus.isIosSafari &&
    typeof navigator !== 'undefined' &&
    typeof navigator.share === 'function'
  ) {
    const file = new File([blob], fileName, { type: XLSX_MIME_TYPE })
    const canShareFiles =
      typeof navigator.canShare === 'function' ? navigator.canShare({ files: [file] }) : false
    if (canShareFiles) {
      await navigator.share({
        files: [file],
        title: 'Laporan Keuangan Dompetku',
      })
      return { fileName, stats, method: 'share' }
    }
  }

  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = fileName
  anchor.rel = 'noopener'
  anchor.style.display = 'none'
  document.body.appendChild(anchor)
  anchor.click()
  document.body.removeChild(anchor)
  window.setTimeout(() => URL.revokeObjectURL(url), OBJECT_URL_REVOKE_DELAY_MS)

  return { fileName, stats, method: 'download' }
}

export function getDefaultCustomRangeKeys(
  now = new Date(),
  timeZone = getActiveUserTimezone(),
): { startKey: string; endKey: string } {
  const today = getDatePartsInTimezone(now, timeZone)
  return {
    startKey: toDateKey(today.year, today.month, 1),
    endKey: formatDateKeyInTimezone(now, timeZone),
  }
}
