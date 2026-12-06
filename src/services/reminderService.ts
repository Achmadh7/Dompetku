import { Capacitor } from '@capacitor/core'
import { LocalNotifications, type LocalNotificationSchema } from '@capacitor/local-notifications'
import type { BillItem, InstallmentItem } from '../types/dompetku'

const REMINDER_PREFS_KEY = 'dompetku.reminders.v1'
const ANDROID_CHANNEL_ID = 'dompetku-reminders'
const DAILY_CHECKIN_NOTIFICATION_ID = 100
const DUE_NOTIFICATION_ID_BASE = 1000
const MAX_SCHEDULED_DUE_NOTIFICATIONS = 25

export type ReminderPermissionStatus = 'granted' | 'denied' | 'prompt' | 'unsupported'

export interface ReminderPreferences {
  dailyCheckinEnabled: boolean
  dailyHour: number
  dueDebtAlertEnabled: boolean
}

export interface DueReminderAlert {
  id: string
  title: string
  detail: string
  dueDate: Date
  amount: number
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

interface ReminderSourceItem {
  key: string
  alertTitle: string
  nativeTitle: string
  nativeBody: string
  dueDate: Date
  amount: number
}

function collectActiveReminderTargets(params: {
  bills?: BillItem[]
  installments?: InstallmentItem[]
}): ReminderSourceItem[] {
  const targets: ReminderSourceItem[] = []

  for (const item of params.bills ?? []) {
    if (!item.isActive) continue
    targets.push({
      key: `bill_${item.id}`,
      alertTitle: `Tagihan ${item.title} (tgl ${item.dueDay})`,
      nativeTitle: `Pengingat Tagihan: ${item.title} (tgl ${item.dueDay})`,
      nativeBody: `Jatuh tempo sebesar Rp ${item.amount.toLocaleString('id-ID')}.`,
      dueDate: item.nextDueDate,
      amount: item.amount,
    })
  }

  for (const item of params.installments ?? []) {
    if (item.status === 'completed' || item.remainingCount <= 0) continue
    const nextIndex = item.paidCount + 1
    targets.push({
      key: `inst_${item.id}`,
      alertTitle: `Cicilan ${item.title} (${nextIndex}/${item.totalTenor})`,
      nativeTitle: `Pengingat Cicilan: ${item.title} (${nextIndex}/${item.totalTenor})`,
      nativeBody: `Jatuh tempo sebesar Rp ${item.installmentAmount.toLocaleString('id-ID')}.`,
      dueDate: item.nextDueDate,
      amount: item.installmentAmount,
    })
  }

  return targets.sort((a, b) => a.dueDate.getTime() - b.dueDate.getTime())
}

/**
 * Computes upcoming H-1 / overdue reminders for active monthly bills and installments.
 */
export function computeUpcomingReminders(params: {
  bills?: BillItem[]
  installments?: InstallmentItem[]
  now?: Date
}): DueReminderAlert[] {
  const now = params.now ?? new Date()
  const horizonMs = now.getTime() + 24 * 60 * 60 * 1000
  const alerts: DueReminderAlert[] = []

  for (const target of collectActiveReminderTargets(params)) {
    if (target.dueDate.getTime() <= horizonMs) {
      const overdue = target.dueDate.getTime() < now.getTime()
      alerts.push({
        id: target.key,
        title: target.alertTitle,
        detail: overdue
          ? `Melewati jatuh tempo Rp ${target.amount.toLocaleString('id-ID')}`
          : `Jatuh tempo dalam 24 jam Rp ${target.amount.toLocaleString('id-ID')}`,
        dueDate: target.dueDate,
        amount: target.amount,
      })
    }
  }

  return alerts
}

function stableNotificationId(rawKey: string): number {
  let hash = 0
  for (let i = 0; i < rawKey.length; i += 1) {
    hash = (hash * 31 + rawKey.charCodeAt(i)) | 0
  }
  return DUE_NOTIFICATION_ID_BASE + (Math.abs(hash) % 1_000_000_000)
}

async function ensureNativeChannel(): Promise<void> {
  if (!Capacitor.isNativePlatform()) return
  await LocalNotifications.createChannel({
    id: ANDROID_CHANNEL_ID,
    name: 'Pengingat Dompetku',
    description: 'Pengingat jatuh tempo tagihan, cicilan, dan catatan harian',
    importance: 4,
    visibility: 0,
  }).catch(() => undefined)
}

export async function getReminderPermissionStatus(): Promise<ReminderPermissionStatus> {
  if (Capacitor.isNativePlatform()) {
    try {
      const status = await LocalNotifications.checkPermissions()
      if (status.display === 'granted') return 'granted'
      if (status.display === 'denied') return 'denied'
      return 'prompt'
    } catch {
      return 'unsupported'
    }
  }
  if (typeof window === 'undefined' || typeof Notification === 'undefined') {
    return 'unsupported'
  }
  if (Notification.permission === 'granted') return 'granted'
  if (Notification.permission === 'denied') return 'denied'
  return 'prompt'
}

export async function requestReminderPermission(): Promise<ReminderPermissionStatus> {
  if (Capacitor.isNativePlatform()) {
    try {
      await ensureNativeChannel()
      const status = await LocalNotifications.requestPermissions()
      if (status.display === 'granted') return 'granted'
      if (status.display === 'denied') return 'denied'
      return 'prompt'
    } catch {
      return 'unsupported'
    }
  }
  if (typeof window === 'undefined' || typeof Notification === 'undefined') {
    return 'unsupported'
  }
  try {
    const res = await Notification.requestPermission()
    if (res === 'granted') return 'granted'
    if (res === 'denied') return 'denied'
    return 'prompt'
  } catch {
    return 'unsupported'
  }
}

export async function dispatchLocalNotificationIfPermitted(
  title: string,
  body: string,
): Promise<boolean> {
  if (Capacitor.isNativePlatform()) {
    const perm = await getReminderPermissionStatus()
    if (perm !== 'granted') return false
    await ensureNativeChannel()
    await LocalNotifications.schedule({
      notifications: [
        {
          id: Math.floor(Date.now() % 1_000_000) + DUE_NOTIFICATION_ID_BASE,
          title,
          body,
          channelId: ANDROID_CHANNEL_ID,
          autoCancel: true,
          isExactNotification: false,
          schedule: { at: new Date(Date.now() + 1200), allowWhileIdle: true },
        },
      ],
    })
    return true
  }

  if (typeof window === 'undefined' || typeof Notification === 'undefined') return false
  if (Notification.permission !== 'granted') return false

  try {
    if ('serviceWorker' in navigator) {
      const reg = await Promise.race([
        navigator.serviceWorker.ready,
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 800)),
      ])
      if (reg && typeof reg.showNotification === 'function') {
        await reg.showNotification(title, {
          body,
          icon: '/icons/Icon-192.png',
          badge: '/icons/Icon-192.png',
        })
        return true
      }
    }
    new Notification(title, { body, icon: '/icons/Icon-192.png' })
    return true
  } catch {
    return false
  }
}

export function buildNativeReminderNotifications(params: {
  bills?: BillItem[]
  installments?: InstallmentItem[]
  prefs: ReminderPreferences
  now?: Date
}): LocalNotificationSchema[] {
  const now = params.now ?? new Date()
  const notifications: LocalNotificationSchema[] = []

  if (params.prefs.dailyCheckinEnabled) {
    notifications.push({
      id: DAILY_CHECKIN_NOTIFICATION_ID,
      title: 'Waktunya cek catatan Dompetku',
      body: 'Catat pemasukan dan pengeluaran hari ini agar saldo tetap akurat.',
      channelId: ANDROID_CHANNEL_ID,
      autoCancel: true,
      isExactNotification: false,
      schedule: {
        on: { hour: params.prefs.dailyHour, minute: 0 },
        repeats: true,
        allowWhileIdle: true,
      },
    })
  }

  if (params.prefs.dueDebtAlertEnabled) {
    const upcoming = collectActiveReminderTargets(params)

    for (const item of upcoming.slice(0, MAX_SCHEDULED_DUE_NOTIFICATIONS)) {
      const hMinus1Ms = item.dueDate.getTime() - 24 * 60 * 60 * 1000
      let fireAtMs: number
      if (hMinus1Ms > now.getTime() + 60_000) {
        fireAtMs = hMinus1Ms
      } else if (item.dueDate.getTime() > now.getTime() + 60_000) {
        fireAtMs = Math.min(item.dueDate.getTime(), now.getTime() + 5 * 60_000)
      } else {
        continue
      }

      notifications.push({
        id: stableNotificationId(item.key),
        title: item.nativeTitle,
        body: item.nativeBody,
        channelId: ANDROID_CHANNEL_ID,
        autoCancel: true,
        isExactNotification: false,
        schedule: {
          at: new Date(fireAtMs),
          allowWhileIdle: true,
        },
      })
    }
  }

  return notifications
}

export async function syncDeviceReminderNotifications(params: {
  bills?: BillItem[]
  installments?: InstallmentItem[]
  prefs?: ReminderPreferences
}): Promise<number> {
  if (!Capacitor.isNativePlatform()) return 0

  const perm = await getReminderPermissionStatus()
  if (perm !== 'granted') return 0

  await ensureNativeChannel()
  const pending = await LocalNotifications.getPending().catch(() => ({ notifications: [] }))
  if (pending.notifications.length > 0) {
    await LocalNotifications.cancel({
      notifications: pending.notifications.map((n) => ({ id: n.id })),
    }).catch(() => undefined)
  }

  const prefs = params.prefs ?? getReminderPreferences()
  const items = buildNativeReminderNotifications({
    bills: params.bills,
    installments: params.installments,
    prefs,
  })
  if (items.length === 0) return 0

  await LocalNotifications.schedule({ notifications: items })
  return items.length
}

export async function cancelAllScheduledReminders(): Promise<void> {
  if (!Capacitor.isNativePlatform()) return
  try {
    await LocalNotifications.cancelAll()
  } catch {
    // ignore cleanup failures on unsupported platforms
  }
}
