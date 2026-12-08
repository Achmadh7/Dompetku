import { Capacitor } from '@capacitor/core'
import { LocalNotifications, type LocalNotificationSchema } from '@capacitor/local-notifications'
import type { BillItem, InstallmentItem } from '../types/dompetku'
import { fetchBills } from './billService'
import { fetchInstallments } from './installmentService'

const REMINDER_PREFS_KEY = 'dompetku.reminders.v1'
const NATIVE_IMMEDIATE_LOG_KEY = 'dompetku.native_immediate.v1'
const ANDROID_CHANNEL_ID = 'dompetku-reminders-v2'
const DAILY_CHECKIN_NOTIFICATION_ID = 100
const DUE_NOTIFICATION_ID_BASE = 1000
const MAX_SCHEDULED_DUE_NOTIFICATIONS = 25

const PWA_REMINDER_DB_NAME = 'dompetku-reminders-db'
const PWA_REMINDER_STORE = 'state'
const PWA_REMINDER_STATE_KEY = 'schedule'
const PWA_PERIODIC_SYNC_TAG = 'dompetku-reminder-check'
const PWA_PERIODIC_MIN_INTERVAL_MS = 60 * 60 * 1000
const MAX_PWA_TIMER_MS = 24 * 60 * 60 * 1000

let nativeChannelReady = false
let pwaWakeupTimer: number | null = null

export type ReminderPermissionStatus = 'granted' | 'denied' | 'prompt' | 'unsupported'
export type ExactAlarmStatus = 'granted' | 'denied' | 'unsupported'
export type PwaBackgroundSupport = 'native' | 'periodic-sync' | 'service-worker' | 'unsupported'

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

export interface PwaReminderTargetPayload {
  key: string
  title: string
  body: string
  dueAtMs: number
  url: string
}

export interface PwaReminderSchedulePayload {
  prefs: ReminderPreferences
  targets: PwaReminderTargetPayload[]
  updatedAtMs: number
}

interface PeriodicSyncManagerLike {
  register: (tag: string, options?: { minInterval?: number }) => Promise<void>
  unregister?: (tag: string) => Promise<void>
}

interface ExtendedServiceWorkerRegistration extends ServiceWorkerRegistration {
  periodicSync?: PeriodicSyncManagerLike
  sync?: { register: (tag: string) => Promise<void> }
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
    // Ignore storage quota or private-mode errors.
  }
}

interface ReminderSourceItem {
  key: string
  alertTitle: string
  nativeTitle: string
  nativeBody: string
  dueDate: Date
  amount: number
  url: string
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
      url: '/dompet?tab=tagihan',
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
      url: '/dompet?tab=cicilan',
    })
  }

  return targets.sort((a, b) => a.dueDate.getTime() - b.dueDate.getTime())
}

export function buildPwaReminderSchedule(params: {
  bills?: BillItem[]
  installments?: InstallmentItem[]
  prefs: ReminderPreferences
  now?: Date
}): PwaReminderSchedulePayload {
  const targets = params.prefs.dueDebtAlertEnabled
    ? collectActiveReminderTargets(params)
        .slice(0, MAX_SCHEDULED_DUE_NOTIFICATIONS)
        .map((item) => ({
          key: item.key,
          title: item.nativeTitle,
          body: item.nativeBody,
          dueAtMs: item.dueDate.getTime(),
          url: item.url,
        }))
    : []

  return {
    prefs: params.prefs,
    targets,
    updatedAtMs: (params.now ?? new Date()).getTime(),
  }
}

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

function getLocalDayKey(date: Date): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

function readNativeImmediateLog(todayKey: string): Record<string, string> {
  if (typeof localStorage === 'undefined') return {}
  try {
    const raw = localStorage.getItem(NATIVE_IMMEDIATE_LOG_KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw) as Record<string, string>
    const filtered: Record<string, string> = {}
    for (const [k, v] of Object.entries(parsed)) {
      if (v === todayKey) filtered[k] = v
    }
    return filtered
  } catch {
    return {}
  }
}

function writeNativeImmediateLog(log: Record<string, string>): void {
  if (typeof localStorage === 'undefined') return
  try {
    localStorage.setItem(NATIVE_IMMEDIATE_LOG_KEY, JSON.stringify(log))
  } catch {
    // Ignore storage quota or private-mode errors.
  }
}

function clearNativeImmediateLog(): void {
  if (typeof localStorage === 'undefined') return
  try {
    localStorage.removeItem(NATIVE_IMMEDIATE_LOG_KEY)
  } catch {
    // Ignore cleanup errors.
  }
}

async function ensureNativeChannel(): Promise<void> {
  if (!Capacitor.isNativePlatform() || nativeChannelReady) return
  await LocalNotifications.createChannel({
    id: ANDROID_CHANNEL_ID,
    name: 'Pengingat Dompetku',
    description: 'Pengingat jatuh tempo tagihan, cicilan, dan catatan harian',
    importance: 4,
    visibility: 1,
    vibration: true,
  })
    .then(() => {
      nativeChannelReady = true
    })
    .catch(() => undefined)
}

function clearPwaWakeupTimer(): void {
  if (pwaWakeupTimer !== null && typeof window !== 'undefined') {
    window.clearTimeout(pwaWakeupTimer)
    pwaWakeupTimer = null
  }
}

function scheduleNextPwaWakeup(schedule: PwaReminderSchedulePayload): void {
  clearPwaWakeupTimer()
  if (typeof window === 'undefined') return

  const now = new Date()
  const nowMs = now.getTime()
  let nextTriggerMs = Number.POSITIVE_INFINITY

  if (schedule.prefs.dueDebtAlertEnabled) {
    for (const target of schedule.targets) {
      const h1Ms = target.dueAtMs - 24 * 60 * 60 * 1000
      if (h1Ms > nowMs && h1Ms < nextTriggerMs) nextTriggerMs = h1Ms
      if (target.dueAtMs > nowMs && target.dueAtMs < nextTriggerMs) nextTriggerMs = target.dueAtMs
    }
  }

  if (schedule.prefs.dailyCheckinEnabled) {
    const nextDaily = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate(),
      schedule.prefs.dailyHour,
      0,
      0,
      0,
    )
    if (nextDaily.getTime() <= nowMs) {
      nextDaily.setDate(nextDaily.getDate() + 1)
    }
    if (nextDaily.getTime() < nextTriggerMs) {
      nextTriggerMs = nextDaily.getTime()
    }
  }

  const delayMs = nextTriggerMs - nowMs
  if (!Number.isFinite(delayMs) || delayMs <= 0 || delayMs > MAX_PWA_TIMER_MS) return

  pwaWakeupTimer = window.setTimeout(() => {
    pwaWakeupTimer = null
    void triggerPwaBackgroundReminderCheck()
    scheduleNextPwaWakeup(schedule)
  }, delayMs + 250)
}

export async function getExactAlarmPermissionStatus(): Promise<ExactAlarmStatus> {
  if (!Capacitor.isNativePlatform()) return 'unsupported'
  try {
    const result = await LocalNotifications.checkExactNotificationSetting()
    return result.exact_alarm === 'granted' ? 'granted' : 'denied'
  } catch {
    return 'unsupported'
  }
}

export async function requestExactAlarmPermission(): Promise<ExactAlarmStatus> {
  if (!Capacitor.isNativePlatform()) return 'unsupported'
  try {
    const result = await LocalNotifications.changeExactNotificationSetting()
    return result.exact_alarm === 'granted' ? 'granted' : 'denied'
  } catch {
    return 'unsupported'
  }
}

async function writePwaReminderScheduleToIdb(payload: PwaReminderSchedulePayload): Promise<void> {
  if (typeof indexedDB === 'undefined') return
  try {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open(PWA_REMINDER_DB_NAME, 1)
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains(PWA_REMINDER_STORE)) {
          req.result.createObjectStore(PWA_REMINDER_STORE)
        }
      }
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => reject(req.error)
    })
    await new Promise<void>((resolve) => {
      const tx = db.transaction(PWA_REMINDER_STORE, 'readwrite')
      tx.objectStore(PWA_REMINDER_STORE).put(payload, PWA_REMINDER_STATE_KEY)
      tx.oncomplete = () => resolve()
      tx.onerror = () => resolve()
    })
    db.close()
  } catch {
    // Ignore IndexedDB errors in restricted environments.
  }
}

async function clearPwaReminderScheduleFromIdb(): Promise<void> {
  if (typeof indexedDB === 'undefined') return
  try {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open(PWA_REMINDER_DB_NAME, 1)
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains(PWA_REMINDER_STORE)) {
          req.result.createObjectStore(PWA_REMINDER_STORE)
        }
      }
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => reject(req.error)
    })
    await new Promise<void>((resolve) => {
      const tx = db.transaction(PWA_REMINDER_STORE, 'readwrite')
      tx.objectStore(PWA_REMINDER_STORE).clear()
      tx.oncomplete = () => resolve()
      tx.onerror = () => resolve()
    })
    db.close()
  } catch {
    // Ignore cleanup errors.
  }
}

async function getReadyServiceWorkerRegistration(): Promise<ExtendedServiceWorkerRegistration | null> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return null
  try {
    const reg = await Promise.race([
      navigator.serviceWorker.ready,
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 900)),
    ])
    return (reg as ExtendedServiceWorkerRegistration | null) ?? null
  } catch {
    return null
  }
}

export async function getPwaBackgroundSupport(): Promise<PwaBackgroundSupport> {
  if (Capacitor.isNativePlatform()) return 'native'
  if (typeof window === 'undefined' || typeof Notification === 'undefined') return 'unsupported'
  if (!('serviceWorker' in navigator)) return 'unsupported'
  const reg = await getReadyServiceWorkerRegistration()
  if (reg?.periodicSync && typeof reg.periodicSync.register === 'function') {
    return 'periodic-sync'
  }
  return 'service-worker'
}

export async function triggerPwaBackgroundReminderCheck(): Promise<void> {
  if (Capacitor.isNativePlatform()) return
  const reg = await getReadyServiceWorkerRegistration()
  const worker = reg?.active ?? navigator.serviceWorker?.controller ?? null
  worker?.postMessage({ type: 'CHECK_REMINDERS_NOW' })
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
  url = '/beranda',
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
          foreground: true,
          isExactNotification: true,
        },
      ],
    })
    return true
  }

  if (typeof window === 'undefined' || typeof Notification === 'undefined') return false
  if (Notification.permission !== 'granted') return false

  try {
    const reg = await getReadyServiceWorkerRegistration()
    if (reg && typeof reg.showNotification === 'function') {
      await reg.showNotification(title, {
        body,
        icon: '/icons/Icon-192.png',
        badge: '/icons/Icon-192.png',
        data: { url },
      })
      return true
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
  alreadyNotifiedKeys?: Record<string, string>
  onImmediateScheduled?: (key: string) => void
}): LocalNotificationSchema[] {
  const now = params.now ?? new Date()
  const nowMs = now.getTime()
  const todayKey = getLocalDayKey(now)
  const notified = params.alreadyNotifiedKeys ?? {}
  const notifications: LocalNotificationSchema[] = []

  if (params.prefs.dailyCheckinEnabled) {
    notifications.push({
      id: DAILY_CHECKIN_NOTIFICATION_ID,
      title: 'Waktunya cek catatan Dompetku',
      body: 'Catat pemasukan dan pengeluaran hari ini agar saldo tetap akurat.',
      channelId: ANDROID_CHANNEL_ID,
      autoCancel: true,
      foreground: true,
      isExactNotification: true,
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
      const dueMs = item.dueDate.getTime()
      const oneDayBeforeMs = dueMs - 24 * 60 * 60 * 1000
      const dueDayKey = getLocalDayKey(item.dueDate)
      const h1Key = `${item.key}:h1`
      const dueKey = `${item.key}:due`

      if (oneDayBeforeMs > nowMs + 5_000) {
        notifications.push({
          id: stableNotificationId(h1Key),
          title: item.nativeTitle,
          body: `Jatuh tempo besok sebesar Rp ${item.amount.toLocaleString('id-ID')}.`,
          channelId: ANDROID_CHANNEL_ID,
          autoCancel: true,
          foreground: true,
          isExactNotification: true,
          schedule: {
            at: new Date(oneDayBeforeMs),
            allowWhileIdle: true,
          },
        })
      } else if (dueMs > nowMs + 5_000 && notified[h1Key] !== todayKey) {
        notifications.push({
          id: stableNotificationId(h1Key),
          title: item.nativeTitle,
          body: `Segera jatuh tempo sebesar Rp ${item.amount.toLocaleString('id-ID')}.`,
          channelId: ANDROID_CHANNEL_ID,
          autoCancel: true,
          foreground: true,
          isExactNotification: true,
        })
        params.onImmediateScheduled?.(h1Key)
      }

      if (dueMs > nowMs + 5_000) {
        notifications.push({
          id: stableNotificationId(dueKey),
          title: item.nativeTitle,
          body: `Jatuh tempo hari ini sebesar Rp ${item.amount.toLocaleString('id-ID')}.`,
          channelId: ANDROID_CHANNEL_ID,
          autoCancel: true,
          foreground: true,
          isExactNotification: true,
          schedule: {
            at: new Date(dueMs),
            allowWhileIdle: true,
          },
        })
      } else if (dueMs <= nowMs + 5_000 && notified[dueKey] !== todayKey) {
        const dueLabel =
          dueDayKey === todayKey ? 'Jatuh tempo hari ini' : 'Melewati jatuh tempo'
        notifications.push({
          id: stableNotificationId(dueKey),
          title: item.nativeTitle,
          body: `${dueLabel} sebesar Rp ${item.amount.toLocaleString('id-ID')}.`,
          channelId: ANDROID_CHANNEL_ID,
          autoCancel: true,
          foreground: true,
          isExactNotification: true,
        })
        params.onImmediateScheduled?.(dueKey)
      }
    }
  }

  return notifications
}

export async function syncDeviceReminderNotifications(params: {
  bills?: BillItem[]
  installments?: InstallmentItem[]
  prefs?: ReminderPreferences
}): Promise<number> {
  const prefs = params.prefs ?? getReminderPreferences()
  const perm = await getReminderPermissionStatus()

  if (!Capacitor.isNativePlatform()) {
    const schedule = buildPwaReminderSchedule({
      bills: params.bills,
      installments: params.installments,
      prefs,
    })

    const reg = await getReadyServiceWorkerRegistration()
    const worker = reg?.active ?? (typeof navigator !== 'undefined' ? navigator.serviceWorker?.controller : null)
    const hasAnyEnabled = prefs.dueDebtAlertEnabled || prefs.dailyCheckinEnabled

    if (worker) {
      worker.postMessage({ type: 'SYNC_REMINDER_STATE', payload: schedule })
    } else {
      await writePwaReminderScheduleToIdb(schedule)
    }

    if (perm === 'granted' && hasAnyEnabled) {
      scheduleNextPwaWakeup(schedule)
    } else {
      clearPwaWakeupTimer()
    }

    if (reg && perm === 'granted' && hasAnyEnabled) {
      if (reg.periodicSync && typeof reg.periodicSync.register === 'function') {
        await reg.periodicSync
          .register(PWA_PERIODIC_SYNC_TAG, { minInterval: PWA_PERIODIC_MIN_INTERVAL_MS })
          .catch(() => undefined)
      }
      if (reg.sync && typeof reg.sync.register === 'function') {
        await reg.sync.register(PWA_PERIODIC_SYNC_TAG).catch(() => undefined)
      }
    } else if (reg?.periodicSync?.unregister && (!hasAnyEnabled || perm !== 'granted')) {
      await reg.periodicSync.unregister(PWA_PERIODIC_SYNC_TAG).catch(() => undefined)
    }

    if (perm !== 'granted' || !hasAnyEnabled) return 0
    return schedule.targets.length + (prefs.dailyCheckinEnabled ? 1 : 0)
  }

  if (perm !== 'granted') return 0

  await ensureNativeChannel()

  const now = new Date()
  const todayKey = getLocalDayKey(now)
  const immediateLog = readNativeImmediateLog(todayKey)
  let logDirty = false

  const items = buildNativeReminderNotifications({
    bills: params.bills,
    installments: params.installments,
    prefs,
    now,
    alreadyNotifiedKeys: immediateLog,
    onImmediateScheduled: (key) => {
      immediateLog[key] = todayKey
      logDirty = true
    },
  })

  const immediateItems = items.filter((item) => !item.schedule)
  const scheduledItems = items.filter((item) => Boolean(item.schedule))

  if (immediateItems.length > 0) {
    await LocalNotifications.schedule({ notifications: immediateItems })
    if (logDirty) {
      writeNativeImmediateLog(immediateLog)
    }
  }

  const pending = await LocalNotifications.getPending().catch(() => ({ notifications: [] }))
  if (pending.notifications.length > 0) {
    await LocalNotifications.cancel({
      notifications: pending.notifications.map((n) => ({ id: n.id })),
    }).catch(() => undefined)
  }

  if (scheduledItems.length > 0) {
    await LocalNotifications.schedule({ notifications: scheduledItems })
  }

  return items.length
}

export async function cancelAllScheduledReminders(): Promise<void> {
  clearNativeImmediateLog()
  clearPwaWakeupTimer()
  if (!Capacitor.isNativePlatform()) {
    await clearPwaReminderScheduleFromIdb()
    const reg = await getReadyServiceWorkerRegistration()
    const worker = reg?.active ?? (typeof navigator !== 'undefined' ? navigator.serviceWorker?.controller : null)
    worker?.postMessage({ type: 'CLEAR_REMINDER_STATE' })
    if (reg?.periodicSync?.unregister) {
      await reg.periodicSync.unregister(PWA_PERIODIC_SYNC_TAG).catch(() => undefined)
    }
    return
  }
  try {
    await LocalNotifications.cancelAll()
  } catch {
    // Ignore cleanup failures on unsupported platforms.
  }
}

export async function syncRemindersFromServer(
  options?:
    | ReminderPreferences
    | {
        bills?: BillItem[]
        installments?: InstallmentItem[]
        prefs?: ReminderPreferences
      },
): Promise<number> {
  const isPrefsArg = Boolean(options && 'dueDebtAlertEnabled' in options)
  const prefs = isPrefsArg
    ? (options as ReminderPreferences)
    : (options as { prefs?: ReminderPreferences } | undefined)?.prefs
  const providedBills = isPrefsArg
    ? undefined
    : (options as { bills?: BillItem[] } | undefined)?.bills
  const providedInstallments = isPrefsArg
    ? undefined
    : (options as { installments?: InstallmentItem[] } | undefined)?.installments

  const [bills, installments] = await Promise.all([
    providedBills ? Promise.resolve(providedBills) : fetchBills().catch(() => []),
    providedInstallments
      ? Promise.resolve(providedInstallments)
      : fetchInstallments().catch(() => []),
  ])
  return syncDeviceReminderNotifications({ bills, installments, prefs })
}
