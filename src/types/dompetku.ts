export type WalletType = 'cash' | 'bank' | 'ewallet' | 'savings' | 'other'
export type CategoryType = 'expense' | 'income'
export type TransactionType = 'expense' | 'income' | 'transfer'
export type RecurringFrequency = 'daily' | 'weekly' | 'monthly' | 'yearly'
export type DebtType = 'payable' | 'receivable'
export type DebtStatus = 'open' | 'partial' | 'settled'
export type GoalStatus = 'active' | 'completed' | 'archived'

export interface AppUserProfile {
  id: string
  email: string | null
  fullName: string | null
  avatarUrl: string | null
  displayName: string
  emailVerified?: boolean
  providerIds?: string[]
  timezone?: string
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
  feeAmount?: number | null
  linkedTransactionId?: string | null
  splitGroupId?: string | null
  dedupHash?: string | null
  clientRequestId?: string | null
  recurringRuleId?: string | null
  debtId?: string | null
  goalId?: string | null
  pendingSync?: boolean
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
  feeAmount?: number | null
  feeCategoryId?: string | null
  dedupHash?: string | null
  clientRequestId?: string | null
  recurringRuleId?: string | null
  debtId?: string | null
  goalId?: string | null
}

export interface SplitAllocationInput {
  categoryId: string
  amount: number
  note?: string | null
}

export interface SplitTransactionInput {
  walletId: string
  type: 'expense' | 'income'
  totalAmount: number
  transactionDate: Date
  note: string | null
  allocations: SplitAllocationInput[]
}

export interface TransactionDraft {
  type?: TransactionType
  amount?: number
  note?: string
  transactionDate?: Date
  walletHint?: string | null
  categoryId?: string | null
  walletId?: string | null
  destinationWalletId?: string | null
  feeAmount?: number | null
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

export interface MonthlyAggregateDoc {
  periodKey: string
  year: number
  month: number
  totalIncome: number
  totalExpense: number
  netCashflow: number
  txCount: number
  categoryExpenseTotals: Record<string, number>
  categoryIncomeTotals: Record<string, number>
  updatedAt: Date | null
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
  periodKey?: string | null
  monthlyLimit: number
  alertThresholdPct: number
  rolloverEnabled?: boolean
  createdAt: Date | null
  updatedAt: Date | null
}

export interface BudgetInput {
  categoryId: string
  monthlyLimit: number
  alertThresholdPct: number
  periodKey?: string | null
  rolloverEnabled?: boolean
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
  baseLimit?: number
  rolloverAmount?: number
  rolloverEnabled?: boolean
  isMonthOverride?: boolean
  dailySafeToSpend?: number
  projectedMonthEndSpend?: number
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
  unbudgetedSpent?: number
  unbudgetedCategoryCount?: number
  dailySafeToSpendTotal?: number
  projectedTotalMonthEndSpend?: number
}

export interface RecurringRule {
  id: string
  userId: string
  title: string
  type: TransactionType
  walletId: string
  destinationWalletId: string | null
  categoryId: string | null
  amount: number
  note: string | null
  frequency: RecurringFrequency
  interval: number
  nextRunDate: Date
  endDate: Date | null
  isActive: boolean
  createdAt: Date | null
  updatedAt: Date | null
}

export interface RecurringRuleInput {
  title: string
  type: TransactionType
  walletId: string
  destinationWalletId: string | null
  categoryId: string | null
  amount: number
  note: string | null
  frequency: RecurringFrequency
  interval: number
  nextRunDate: Date
  endDate?: Date | null
  isActive?: boolean
}

export interface TransactionTemplate {
  id: string
  userId: string
  name: string
  type: TransactionType
  walletId: string
  destinationWalletId: string | null
  categoryId: string | null
  amount: number
  note: string | null
  createdAt: Date | null
  updatedAt: Date | null
}

export interface TransactionTemplateInput {
  name: string
  type: TransactionType
  walletId: string
  destinationWalletId: string | null
  categoryId: string | null
  amount: number
  note: string | null
}

export interface DebtItem {
  id: string
  userId: string
  type: DebtType
  counterparty: string
  totalAmount: number
  paidAmount: number
  remainingAmount: number
  dueDate: Date | null
  status: DebtStatus
  note: string | null
  createdAt: Date | null
  updatedAt: Date | null
}

export interface DebtInput {
  type: DebtType
  counterparty: string
  totalAmount: number
  paidAmount?: number
  dueDate?: Date | null
  note?: string | null
}

export interface SavingsGoal {
  id: string
  userId: string
  walletId: string
  name: string
  targetAmount: number
  currentAmount: number
  targetDate: Date | null
  status: GoalStatus
  note: string | null
  createdAt: Date | null
  updatedAt: Date | null
}

export interface SavingsGoalInput {
  walletId: string
  name: string
  targetAmount: number
  currentAmount?: number
  targetDate?: Date | null
  note?: string | null
}

export interface CategoryKeywordRule {
  id: string
  userId: string
  keyword: string
  type: CategoryType
  categoryId: string
  priority: number
}

export interface NetWorthMetrics {
  totalAssets: number
  totalReceivables: number
  totalLiabilities: number
  netWorth: number
  savingsRatePct: number | null
}

export interface WalletReconciliationItem {
  walletId: string
  walletName: string
  initialBalance: number
  recordedBalance: number
  expectedBalance: number
  discrepancy: number
}

export interface OutboxTransactionEntry {
  clientRequestId: string
  userId: string
  input: Omit<TransactionInput, 'transactionDate'> & { transactionDateIso: string }
  createdAtIso: string
  attempts: number
  lastError: string | null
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
