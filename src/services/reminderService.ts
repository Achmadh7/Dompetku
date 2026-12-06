import type { DebtItem, RecurringRule } from '../types/dompetku'

const REMINDER_PREFS_KEY = 'dompetku.reminders.v1'

export interface ReminderPreferences {
  dailyCheckinEnabled: boolean
  dailyHour: number
  dueDebtAlertEnabled: boolean
}

export interface DueReminderAlert {
  id: string
  kind: 'debt_due' | 'recurring_due'
  title: string
  detail: string
  dueDate: Date
}

export function getReminderPreferences(): ReminderPreferences {
  const defaults: ReminderPreferences = {
    dailyCheckinEnabled: false,
    dailyHour: 20,
    dueDebtAlertEnabled: true,
  }
  if (typeof localStorage === 'undefined') return defaults
  try {
    const raw = localStorage.getItem(REMINDER_PREFS_KEY)
    if (!raw) return defaults
    const parsed = JSON.parse(raw) as Partial<ReminderPreferences>
    return {
      dailyCheckinEnabled: Boolean(parsed.dailyCheckinEnabled ?? defaults.dailyCheckinEnabled),
      dailyHour:
        typeof parsed.dailyHour === 'number'
          ? Math.min(23, Math.max(0, Math.round(parsed.dailyHour)))
          : defaults.dailyHour,
      dueDebtAlertEnabled: Boolean(parsed.dueDebtAlertEnabled ?? defaults.dueDebtAlertEnabled),
    }
  } catch {
    return defaults
  }
}

export function saveReminderPreferences(prefs: ReminderPreferences): void {
  if (typeof localStorage === 'undefined') return
  try {
    localStorage.setItem(REMINDER_PREFS_KEY, JSON.stringify(prefs))
  } catch {
    // ignore storage errors
  }
}

/**
 * Computes upcoming H-1 / overdue reminders for debts and active recurring rules.
 */
export function computeUpcomingReminders(params: {
  debts: DebtItem[]
  recurringRules: RecurringRule[]
  now?: Date
}): DueReminderAlert[] {
  const now = params.now ?? new Date()
  const horizonMs = now.getTime() + 24 * 60 * 60 * 1000 // H-1 (next 24 hours)
  const alerts: DueReminderAlert[] = []

  for (const debt of params.debts) {
    if (debt.status === 'settled' || !debt.dueDate) continue
    if (debt.dueDate.getTime() <= horizonMs) {
      const overdue = debt.dueDate.getTime() < now.getTime()
      const label = debt.type === 'receivable' ? 'Piutang' : 'Utang'
      alerts.push({
        id: `debt_${debt.id}`,
        kind: 'debt_due',
        title: `${label} ${debt.counterparty}`,
        detail: overdue
          ? `Sudah melewati jatuh tempo (sisa Rp ${debt.remainingAmount.toLocaleString('id-ID')})`
          : `Jatuh tempo dalam 24 jam (sisa Rp ${debt.remainingAmount.toLocaleString('id-ID')})`,
        dueDate: debt.dueDate,
      })
    }
  }

  for (const rule of params.recurringRules) {
    if (!rule.isActive) continue
    if (rule.nextRunDate.getTime() <= horizonMs) {
      alerts.push({
        id: `rec_${rule.id}`,
        kind: 'recurring_due',
        title: rule.title,
        detail: `Transaksi berulang jatuh tempo Rp ${rule.amount.toLocaleString('id-ID')}`,
        dueDate: rule.nextRunDate,
      })
    }
  }

  return alerts.sort((a, b) => a.dueDate.getTime() - b.dueDate.getTime())
}

export async function dispatchLocalNotificationIfPermitted(
  title: string,
  body: string,
): Promise<boolean> {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') return false
  if (Notification.permission === 'granted') {
    new Notification(title, { body, icon: '/icons/Icon-192.png' })
    return true
  }
  return false
}
