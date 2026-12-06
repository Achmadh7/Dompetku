import type { TransactionDraft, TransactionType } from '../types/dompetku'

export interface ParsedMutationResult {
  draft: TransactionDraft
  sourceHint: string | null
  confidence: 'high' | 'medium' | 'low'
  rawText: string
}

const SOURCE_PATTERNS: ReadonlyArray<{ label: string; regex: RegExp }> = [
  { label: 'BCA', regex: /\b(m-bca|mybca|bca|klikbca)\b/i },
  { label: 'Mandiri', regex: /\b(livin|mandiri)\b/i },
  { label: 'BRI', regex: /\b(brimo|bri)\b/i },
  { label: 'BNI', regex: /\b(wondr|bni)\b/i },
  { label: 'SeaBank', regex: /\bseabank\b/i },
  { label: 'Bank Jago', regex: /\bjago\b/i },
  { label: 'GoPay', regex: /\bgopay\b/i },
  { label: 'OVO', regex: /\bovo\b/i },
  { label: 'DANA', regex: /\bdana\b/i },
  { label: 'ShopeePay', regex: /\bshopeepay\b/i },
  { label: 'QRIS', regex: /\bqris\b/i },
]

const INCOME_KEYWORDS =
  /\b(uang masuk|dana masuk|kredit|credit|diterima|menerima|terima transfer|cashback|top\s*up masuk|gaji|refund|pengembalian)\b/i

const TRANSFER_KEYWORDS =
  /\b(transfer ke|kirim ke|pindah dana|top\s*up ke|ke rekening sendiri|antar rekening)\b/i

const EXPENSE_KEYWORDS =
  /\b(pembayaran|bayar|debit|debet|transaksi berhasil|berhasil dibayar|beli|belanja|qris|tarik tunai|keluar|potong)\b/i

function parseIndonesianAmountString(raw: string): number | null {
  const cleaned = raw.trim().replace(/\s+/g, '').replace(/[.,]+$/, '')
  if (!cleaned) return null

  // Handle formats like:
  // 1.250.000,00 | 1,250,000.00 | 150.000 | 150000 | 75,500
  let normalized = cleaned
  const hasDot = normalized.includes('.')
  const hasComma = normalized.includes(',')

  if (hasDot && hasComma) {
    if (normalized.lastIndexOf(',') > normalized.lastIndexOf('.')) {
      // Indonesian style: 1.250.000,50
      normalized = normalized.replace(/\./g, '').replace(',', '.')
    } else {
      // US/Bank style: 1,250,000.50
      normalized = normalized.replace(/,/g, '')
    }
  } else if (hasComma) {
    const afterComma = normalized.slice(normalized.lastIndexOf(',') + 1)
    if (afterComma.length <= 2) {
      normalized = normalized.replace(',', '.')
    } else {
      normalized = normalized.replace(/,/g, '')
    }
  } else if (hasDot) {
    const parts = normalized.split('.')
    const lastPart = parts[parts.length - 1]
    if (parts.length > 2 || lastPart.length === 3) {
      normalized = normalized.replace(/\./g, '')
    }
  }

  const num = Number(normalized)
  if (!Number.isFinite(num) || num <= 0) return null
  return Math.round(num * 100) / 100
}

function extractAmount(text: string): number | null {
  // Priority 1: Explicit currency prefix Rp / IDR
  const currencyRegex = /(?:Rp\.?|IDR)\s*([0-9][0-9.,]*)/gi
  let match: RegExpExecArray | null
  const candidates: number[] = []
  while ((match = currencyRegex.exec(text)) !== null) {
    const val = parseIndonesianAmountString(match[1])
    if (val !== null && val >= 100) {
      candidates.push(val)
    }
  }
  if (candidates.length > 0) {
    // Prefer the first explicit nominal (usually transaction amount before fee/balance)
    return candidates[0]
  }

  // Priority 2: "sebesar 150.000" or "nominal 50.000"
  const labelledRegex = /(?:sebesar|nominal|total|senilai)\s*:?\s*([0-9][0-9.,]*)/i
  const labelledMatch = labelledRegex.exec(text)
  if (labelledMatch) {
    const val = parseIndonesianAmountString(labelledMatch[1])
    if (val !== null && val >= 100) return val
  }

  return null
}

function extractFeeAmount(text: string): number | null {
  const feeRegex =
    /(?:biaya\s*(?:admin|transfer|layanan)|admin\s*fee)\s*:?\s*(?:Rp\.?|IDR)?\s*([0-9][0-9.,]*)/i
  const match = feeRegex.exec(text)
  if (!match) return null
  const val = parseIndonesianAmountString(match[1])
  return val !== null && val > 0 ? val : null
}

function extractMerchantOrNote(text: string, sourceHint: string | null): string {
  const merchantPatterns = [
    /\b(?:merchant|tujuan|penerima)\s*:?\s*([A-Za-z0-9][A-Za-z0-9 &.,/'-]{1,50})/i,
    /\b(?:di|ke|dari|pada)\s*:?\s*([A-Za-z0-9][A-Za-z0-9 &.,/'-]{1,50})/i,
  ]

  for (const regex of merchantPatterns) {
    const match = regex.exec(text)
    if (match?.[1]) {
      const cleaned = match[1]
        .replace(/\s*(?:sebesar|rp\.?|idr|pada|tgl|tanggal|berhasil|sukses|ref)\b.*$/i, '')
        .replace(/[.,;:\s]+$/, '')
        .trim()
      if (cleaned.length >= 2) {
        return sourceHint ? `${sourceHint} · ${cleaned}` : cleaned
      }
    }
  }

  const singleLine = text.replace(/\s+/g, ' ').trim()
  return singleLine.slice(0, 120)
}

function detectType(text: string): TransactionType {
  if (INCOME_KEYWORDS.test(text) && !EXPENSE_KEYWORDS.test(text)) {
    return 'income'
  }
  if (TRANSFER_KEYWORDS.test(text) && !/\bqris\b/i.test(text)) {
    return 'transfer'
  }
  if (INCOME_KEYWORDS.test(text) && /\b(?:masuk|diterima|kredit|credit)\b/i.test(text)) {
    return 'income'
  }
  return 'expense'
}

/**
 * 100% local offline regex parser for Indonesian m-Banking, e-Wallet, and QRIS notifications.
 * Zero network calls, zero third-party AI data sharing.
 */
export function parseBankNotificationText(rawText: string, now = new Date()): ParsedMutationResult | null {
  const text = rawText.trim()
  if (!text) return null

  const amount = extractAmount(text)
  const sourceMatch = SOURCE_PATTERNS.find((p) => p.regex.test(text))
  const sourceHint = sourceMatch?.label ?? null
  const type = detectType(text)
  const feeAmount = extractFeeAmount(text)
  const note = extractMerchantOrNote(text, sourceHint)

  let confidence: ParsedMutationResult['confidence'] = 'low'
  if (amount !== null && sourceHint !== null) {
    confidence = 'high'
  } else if (amount !== null) {
    confidence = 'medium'
  }

  if (amount === null && !sourceHint) {
    return null
  }

  return {
    draft: {
      type,
      amount: amount ?? undefined,
      note,
      transactionDate: now,
      walletHint: sourceHint,
      feeAmount: type === 'transfer' && feeAmount ? feeAmount : undefined,
    },
    sourceHint,
    confidence,
    rawText: text,
  }
}
