import { getDocs, orderBy, query, Timestamp, where } from 'firebase/firestore'
import {
  DompetkuError,
  type TransactionItem,
  type TransactionType,
} from '../types/dompetku'
import { fetchAllCategoriesRaw } from './categoryService'
import {
  budgetsColRef,
  categoryRulesColRef,
  debtsColRef,
  goalsColRef,
  mapBudgetDoc,
  mapCategoryRuleDoc,
  mapDebtDoc,
  mapFirebaseError,
  mapGoalDoc,
  mapRecurringRuleDoc,
  recurringRulesColRef,
  requireUserId,
  transactionsColRef,
  withTimeout,
} from './firestoreHelpers'
import { createTransaction, mapTransactionDoc } from './transactionService'
import { fetchAllWalletsRaw } from './walletService'

const UTF8_BOM = '\uFEFF'
const FORMULA_TRIGGER_REGEX = /^[=+\-@\t\r]/

/**
 * Prevents CSV / Excel formula injection (DDE / spreadsheet formula execution)
 * by prefixing cells beginning with =, +, -, @, tab, or CR with a single quote.
 */
export function escapeCsvCell(value: unknown): string {
  const raw = value === null || value === undefined ? '' : String(value)
  const neutralized = FORMULA_TRIGGER_REGEX.test(raw) ? `'${raw}` : raw
  if (/[",\r\n;]/.test(neutralized)) {
    return `"${neutralized.replace(/"/g, '""')}"`
  }
  return neutralized
}

export function serializeTransactionsToCsv(transactions: TransactionItem[]): string {
  const headers = [
    'Tanggal',
    'Jenis',
    'Nominal',
    'Dompet',
    'Dompet Tujuan',
    'Kategori',
    'Biaya Admin',
    'Catatan',
  ]

  const lines: string[] = [headers.map(escapeCsvCell).join(',')]

  for (const tx of transactions) {
    const row = [
      tx.transactionDate.toISOString(),
      tx.type,
      tx.amount,
      tx.walletName ?? tx.walletId,
      tx.destinationWalletName ?? '',
      tx.categoryName ?? '',
      tx.feeAmount ?? '',
      tx.note ?? '',
    ]
    lines.push(row.map(escapeCsvCell).join(','))
  }

  return `${UTF8_BOM}${lines.join('\r\n')}`
}

export async function exportTransactionsCsvRange(params: {
  startDate: Date
  endDate: Date
}): Promise<{ csv: string; count: number }> {
  try {
    const userId = requireUserId()
    const q = query(
      transactionsColRef(userId),
      where('transaction_date', '>=', Timestamp.fromDate(params.startDate)),
      where('transaction_date', '<=', Timestamp.fromDate(params.endDate)),
      orderBy('transaction_date', 'desc'),
    )

    const [txSnap, wallets, categories] = await Promise.all([
      withTimeout(getDocs(q)),
      fetchAllWalletsRaw(userId),
      fetchAllCategoriesRaw(userId),
    ])

    const walletById = new Map(wallets.map((w) => [w.id, w]))
    const categoryById = new Map(categories.map((c) => [c.id, c]))
    const items = txSnap.docs.map((d) => mapTransactionDoc(d, userId, walletById, categoryById))

    return {
      csv: serializeTransactionsToCsv(items),
      count: items.length,
    }
  } catch (error) {
    throw mapFirebaseError(error)
  }
}

export async function exportFullBackupJson(): Promise<string> {
  try {
    const userId = requireUserId()
    const [
      wallets,
      categories,
      txSnap,
      budgetSnap,
      recurringSnap,
      debtSnap,
      goalSnap,
      ruleSnap,
    ] = await Promise.all([
      fetchAllWalletsRaw(userId),
      fetchAllCategoriesRaw(userId),
      withTimeout(getDocs(query(transactionsColRef(userId), orderBy('transaction_date', 'desc')))),
      withTimeout(getDocs(budgetsColRef(userId))),
      withTimeout(getDocs(recurringRulesColRef(userId))),
      withTimeout(getDocs(debtsColRef(userId))),
      withTimeout(getDocs(goalsColRef(userId))),
      withTimeout(getDocs(categoryRulesColRef(userId))),
    ])

    const walletById = new Map(wallets.map((w) => [w.id, w]))
    const categoryById = new Map(categories.map((c) => [c.id, c]))

    const payload = {
      schemaVersion: 2,
      exportedAt: new Date().toISOString(),
      wallets,
      categories,
      transactions: txSnap.docs.map((d) => mapTransactionDoc(d, userId, walletById, categoryById)),
      budgets: budgetSnap.docs.map((d) => mapBudgetDoc(d, userId)),
      recurringRules: recurringSnap.docs.map((d) => mapRecurringRuleDoc(d, userId)),
      debts: debtSnap.docs.map((d) => mapDebtDoc(d, userId)),
      goals: goalSnap.docs.map((d) => mapGoalDoc(d, userId)),
      categoryRules: ruleSnap.docs.map((d) => mapCategoryRuleDoc(d, userId)),
    }

    return JSON.stringify(payload, null, 2)
  } catch (error) {
    throw mapFirebaseError(error)
  }
}

// Pure SHA-256 helper using Web Crypto API with deterministic fallback for restricted contexts.
export async function computeTransactionDedupHash(params: {
  dateIso: string
  type: TransactionType
  amount: number
  walletId: string
  note: string | null
}): Promise<string> {
  const canonical = [
    params.dateIso.slice(0, 16),
    params.type,
    Math.round(params.amount * 100),
    params.walletId,
    (params.note ?? '').trim().toLowerCase().replace(/\s+/g, ' '),
  ].join('|')

  if (typeof crypto !== 'undefined' && crypto.subtle && typeof TextEncoder !== 'undefined') {
    const encoded = new TextEncoder().encode(canonical)
    const digest = await crypto.subtle.digest('SHA-256', encoded)
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('')
  }

  // Deterministic 64-bit FNV-1a hex fallback when crypto.subtle is unavailable (e.g. non-HTTPS dev)
  let h1 = 0x811c9dc5
  let h2 = 0x811c9dc5
  for (let i = 0; i < canonical.length; i++) {
    const c = canonical.charCodeAt(i)
    h1 ^= c
    h1 = Math.imul(h1, 0x01000193)
    h2 ^= c + i
    h2 = Math.imul(h2, 0x01000193)
  }
  return `fnv_${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`
}

export interface ParsedCsvTransactionRow {
  date: Date
  type: 'income' | 'expense'
  amount: number
  note: string
  categoryHint: string | null
}

function splitCsvLine(line: string, delimiter: string): string[] {
  const out: string[] = []
  let current = ''
  let inQuotes = false

  for (let i = 0; i < line.length; i++) {
    const ch = line[i]
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"'
        i += 1
      } else {
        inQuotes = !inQuotes
      }
    } else if (ch === delimiter && !inQuotes) {
      out.push(current.trim())
      current = ''
    } else {
      current += ch
    }
  }
  out.push(current.trim())
  return out
}

function parseCsvAmount(raw: string): { value: number; hasExplicitPlus: boolean } | null {
  const cleaned = raw
    .trim()
    .replace(/^'/, '')
    .replace(/Rp\.?|IDR/gi, '')
    .replace(/\s+/g, '')
  if (!cleaned || cleaned === '-' || cleaned === '+' || cleaned === ',') return null

  const hasExplicitPlus = cleaned.startsWith('+')
  const isNegative = cleaned.startsWith('-')
  let unsigned = isNegative || hasExplicitPlus ? cleaned.slice(1) : cleaned
  unsigned = unsigned.replace(/[.,]+$/, '')
  if (!unsigned || !/^[0-9.,]+$/.test(unsigned)) return null

  const hasDot = unsigned.includes('.')
  const hasComma = unsigned.includes(',')

  if (hasDot && hasComma) {
    if (unsigned.lastIndexOf(',') > unsigned.lastIndexOf('.')) {
      // Indonesian style: 1.250.000,50
      unsigned = unsigned.replace(/\./g, '').replace(',', '.')
    } else {
      // US/Bank style: 1,250,000.50
      unsigned = unsigned.replace(/,/g, '')
    }
  } else if (hasComma) {
    const parts = unsigned.split(',')
    const lastPart = parts[parts.length - 1]
    if (parts.length === 2 && lastPart.length <= 2) {
      unsigned = unsigned.replace(',', '.')
    } else {
      unsigned = unsigned.replace(/,/g, '')
    }
  } else if (hasDot) {
    const parts = unsigned.split('.')
    const lastPart = parts[parts.length - 1]
    // Treat dot as thousands separator when there are multiple dots (1.250.000)
    // OR exactly 3 fractional digits with non-zero leading group (75.000, 1.500).
    // Keep dot as decimal for raw float exports like 15000.5 or 50000.00.
    if (parts.length > 2 || (lastPart.length === 3 && parts[0].length <= 3)) {
      unsigned = unsigned.replace(/\./g, '')
    }
  }

  const parsed = Number(unsigned)
  if (!Number.isFinite(parsed) || parsed === 0) return null
  return {
    value: isNegative ? -parsed : parsed,
    hasExplicitPlus,
  }
}

function parseFlexibleDate(raw: string): Date | null {
  const cleaned = raw.trim().replace(/^'/, '')
  if (!cleaned) return null

  // 1. ISO 8601 (YYYY-MM-DD or YYYY-MM-DDTHH:mm:ss...)
  if (/^\d{4}-\d{2}-\d{2}/.test(cleaned)) {
    const iso = new Date(cleaned)
    if (!Number.isNaN(iso.getTime())) return iso
  }

  // 2. Indonesian / Bank CSV format: DD/MM/YYYY or DD-MM-YYYY (MUST precede new Date() which assumes MM/DD/YYYY!)
  const dmy = /^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/.exec(
    cleaned,
  )
  if (dmy) {
    const day = Number.parseInt(dmy[1], 10)
    const month = Number.parseInt(dmy[2], 10)
    let year = Number.parseInt(dmy[3], 10)
    if (year < 100) year += 2000
    if (month < 1 || month > 12 || day < 1 || day > 31) return null
    const hour = dmy[4] ? Number.parseInt(dmy[4], 10) : 12
    const minute = dmy[5] ? Number.parseInt(dmy[5], 10) : 0
    const second = dmy[6] ? Number.parseInt(dmy[6], 10) : 0
    const dt = new Date(year, month - 1, day, hour, minute, second, 0)
    if (
      !Number.isNaN(dt.getTime()) &&
      dt.getFullYear() === year &&
      dt.getMonth() === month - 1 &&
      dt.getDate() === day
    ) {
      return dt
    }
    return null
  }

  // 3. Other RFC / named-month strings containing a 4-digit year
  const direct = new Date(cleaned)
  if (!Number.isNaN(direct.getTime()) && /\d{4}/.test(cleaned)) {
    return direct
  }

  return null
}

export function parseCsvTransactions(csvText: string): ParsedCsvTransactionRow[] {
  const cleanText = csvText.replace(/^\uFEFF/, '').trim()
  if (!cleanText) return []

  const lines = cleanText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0)

  if (lines.length < 2) return []

  const headerLine = lines[0]
  const delimiter =
    (headerLine.match(/;/g)?.length ?? 0) > (headerLine.match(/,/g)?.length ?? 0) ? ';' : ','

  const headers = splitCsvLine(headerLine, delimiter).map((h) => h.toLowerCase())
  const findCol = (keywords: string[]) =>
    headers.findIndex((h) => keywords.some((kw) => h.includes(kw)))

  const dateIdx = findCol(['tanggal', 'date', 'tgl', 'waktu'])
  const typeIdx = findCol(['jenis', 'type', 'tipe', 'db/cr', 'mutasi'])
  const amountIdx = findCol(['nominal', 'amount', 'jumlah', 'nilai'])
  const noteIdx = findCol(['catatan', 'keterangan', 'note', 'deskripsi', 'description'])
  const catIdx = findCol(['kategori', 'category'])

  if (dateIdx < 0 || amountIdx < 0) {
    throw new DompetkuError(
      'Header CSV harus memiliki kolom Tanggal/Date dan Nominal/Amount.',
    )
  }

  const rows: ParsedCsvTransactionRow[] = []

  for (let i = 1; i < lines.length; i++) {
    const cols = splitCsvLine(lines[i], delimiter)
    const rawDate = cols[dateIdx] ?? ''
    const rawAmount = cols[amountIdx] ?? ''
    const rawType = typeIdx >= 0 ? (cols[typeIdx] ?? '').toLowerCase() : ''
    const rawNote = noteIdx >= 0 ? (cols[noteIdx] ?? '').replace(/^'/, '') : ''
    const rawCat = catIdx >= 0 ? (cols[catIdx] ?? '').replace(/^'/, '') : ''

    const date = parseFlexibleDate(rawDate)
    const parsedAmt = parseCsvAmount(rawAmount)
    if (!date || !parsedAmt || parsedAmt.value === 0) continue

    // Single-wallet CSV import cannot reconstruct inter-wallet transfers accurately; skip transfer rows
    if (rawType === 'transfer' || rawType.includes('pindah')) {
      continue
    }

    let type: 'income' | 'expense' = parsedAmt.value < 0 ? 'expense' : 'expense'
    if (
      rawType.includes('income') ||
      rawType.includes('masuk') ||
      /\b(cr|kredit|credit)\b/.test(rawType)
    ) {
      type = 'income'
    } else if (
      rawType.includes('expense') ||
      rawType.includes('keluar') ||
      /\b(db|debit|debet)\b/.test(rawType)
    ) {
      type = 'expense'
    } else if (rawType === '' && parsedAmt.hasExplicitPlus) {
      type = 'income'
    } else if (parsedAmt.value > 0 && rawType === '') {
      type = 'expense'
    }

    rows.push({
      date,
      type,
      amount: Math.round(Math.abs(parsedAmt.value) * 100) / 100,
      note: rawNote.slice(0, 280),
      categoryHint: rawCat || null,
    })
  }

  return rows
}

export async function importCsvTransactions(params: {
  csvText: string
  walletId: string
  defaultExpenseCategoryId: string
  defaultIncomeCategoryId: string
}): Promise<{ imported: number; skippedDuplicates: number }> {
  try {
    const userId = requireUserId()
    const rows = parseCsvTransactions(params.csvText)
    if (rows.length === 0) {
      return { imported: 0, skippedDuplicates: 0 }
    }

    const [categories, existingSnap] = await Promise.all([
      fetchAllCategoriesRaw(userId),
      withTimeout(getDocs(transactionsColRef(userId))),
    ])

    const existingHashes = new Set<string>()
    for (const d of existingSnap.docs) {
      const h = d.data()?.dedup_hash
      if (typeof h === 'string' && h) existingHashes.add(h)
    }

    let imported = 0
    let skippedDuplicates = 0

    for (const row of rows) {
      const dedupHash = await computeTransactionDedupHash({
        dateIso: row.date.toISOString(),
        type: row.type,
        amount: row.amount,
        walletId: params.walletId,
        note: row.note,
      })

      if (existingHashes.has(dedupHash)) {
        skippedDuplicates += 1
        continue
      }

      const matchedCat = row.categoryHint
        ? categories.find(
            (c) =>
              !c.isArchived &&
              c.type === row.type &&
              c.name.toLowerCase() === row.categoryHint!.toLowerCase(),
          )
        : undefined

      const categoryId =
        matchedCat?.id ??
        (row.type === 'income' ? params.defaultIncomeCategoryId : params.defaultExpenseCategoryId)

      await createTransaction({
        walletId: params.walletId,
        destinationWalletId: null,
        categoryId,
        type: row.type,
        amount: row.amount,
        transactionDate: row.date,
        note: row.note || 'Impor CSV',
        dedupHash,
        clientRequestId: `csv_${dedupHash.slice(0, 24)}`,
      })

      existingHashes.add(dedupHash)
      imported += 1
    }

    return { imported, skippedDuplicates }
  } catch (error) {
    throw mapFirebaseError(error)
  }
}

export function triggerBrowserDownload(filename: string, content: string, mimeType: string): void {
  if (typeof document === 'undefined' || typeof URL === 'undefined') return
  const blob = new Blob([content], { type: mimeType })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}
