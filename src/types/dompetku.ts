export type WalletType = 'cash' | 'bank' | 'ewallet' | 'savings' | 'other'
export type CategoryType = 'expense' | 'income'
export type TransactionType = 'expense' | 'income' | 'transfer'

export interface AppUserProfile {
  id: string
  email: string | null
  fullName: string | null
  avatarUrl: string | null
  displayName: string
}

export interface Wallet {
  id: string
  userId: string
  name: string
  type: WalletType
  initialBalance: number
  currentBalance: number
  colorHex: string
  iconName: string
  sortOrder: number
  isArchived: boolean
  createdAt: Date | null
  updatedAt: Date | null
}

export interface Category {
  id: string
  userId: string
  name: string
  type: CategoryType
  iconName: string
  colorHex: string
  sortOrder: number
  isDefault: boolean
  isArchived: boolean
}

export interface TransactionItem {
  id: string
  userId: string
  walletId: string
  destinationWalletId: string | null
  categoryId: string | null
  type: TransactionType
  amount: number
  transactionDate: Date
  note: string | null
  walletName: string | null
  destinationWalletName: string | null
  categoryName: string | null
  categoryIconName: string | null
  categoryColorHex: string | null
}

export interface WalletInput {
  name: string
  type: WalletType
  initialBalance: number
  colorHex: string
  iconName: string
}

export interface CategoryInput {
  name: string
  type: CategoryType
  iconName: string
  colorHex: string
}

export interface TransactionInput {
  walletId: string
  destinationWalletId: string | null
  categoryId: string | null
  type: TransactionType
  amount: number
  transactionDate: Date
  note: string | null
}

export interface MonthlySummary {
  year: number
  month: number
  totalIncome: number
  totalExpense: number
  netCashflow: number
  prevMonthIncome: number
  prevMonthExpense: number
  totalWalletBalance: number
  expenseChangePercent: number | null
  incomeChangePercent: number | null
}

export interface MonthlyCashflowPoint {
  year: number
  month: number
  totalIncome: number
  totalExpense: number
  netCashflow: number
}

export interface CategoryBreakdownItem {
  categoryId: string
  categoryName: string
  iconName: string
  colorHex: string
  totalAmount: number
  transactionCount: number
  percentage: number
}

export interface MonthPeriod {
  year: number
  month: number
}

export type BudgetHealthStatus = 'safe' | 'warning' | 'exceeded'

export interface BudgetRule {
  id: string
  userId: string
  categoryId: string
  monthlyLimit: number
  alertThresholdPct: number
  createdAt: Date | null
  updatedAt: Date | null
}

export interface BudgetInput {
  categoryId: string
  monthlyLimit: number
  alertThresholdPct: number
}

export interface BudgetStatusItem {
  id: string
  categoryId: string
  categoryName: string
  iconName: string
  colorHex: string
  monthlyLimit: number
  alertThresholdPct: number
  spentAmount: number
  remainingAmount: number
  usagePercent: number
  status: BudgetHealthStatus
}

export interface MonthlyBudgetOverview {
  year: number
  month: number
  totalLimit: number
  totalSpent: number
  totalRemaining: number
  overallPercent: number
  warningCount: number
  exceededCount: number
  items: BudgetStatusItem[]
}

export class DompetkuError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'DompetkuError'
  }
}

export const WALLET_TYPE_LABELS: Record<WalletType, string> = {
  cash: 'Tunai',
  bank: 'Bank',
  ewallet: 'E-Wallet',
  savings: 'Tabungan',
  other: 'Lainnya',
}

export const TRANSACTION_TYPE_LABELS: Record<TransactionType, string> = {
  expense: 'Pengeluaran',
  income: 'Pemasukan',
  transfer: 'Transfer',
}

export function getTransactionDisplayTitle(item: TransactionItem): string {
  if (item.type === 'transfer') {
    const from = item.walletName ?? 'Dompet'
    const to = item.destinationWalletName ?? 'Tujuan'
    return `${from} ke ${to}`
  }
  return item.categoryName ?? TRANSACTION_TYPE_LABELS[item.type]
}
