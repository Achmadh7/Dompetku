export type ToastTone = 'success' | 'warning' | 'error' | 'info'

export interface ToastAction {
  label: string
  to?: string
  onClick?: () => void
}

export interface ToastInput {
  id?: string
  tone?: ToastTone
  title: string
  description?: string
  durationMs?: number
  action?: ToastAction
}

export interface ToastItem {
  id: string
  tone: ToastTone
  title: string
  description?: string
  durationMs: number
  action?: ToastAction
  exiting: boolean
}

type ToastListener = (items: ToastItem[]) => void

interface InternalToast {
  item: ToastItem
  remainingMs: number
  startedAt: number | null
  timer: ReturnType<typeof setTimeout> | null
}

const MAX_VISIBLE_TOASTS = 3
const DEFAULT_DURATION_MS = 4200
const EXIT_ANIMATION_MS = 190

const entries = new Map<string, InternalToast>()
const listeners = new Set<ToastListener>()
let sequence = 0
let paused = false

function snapshot(): ToastItem[] {
  return Array.from(entries.values(), (entry) => entry.item)
}

function notify() {
  const current = snapshot()
  for (const listener of listeners) {
    listener(current)
  }
}

function clearEntryTimer(entry: InternalToast) {
  if (entry.timer !== null) {
    clearTimeout(entry.timer)
    entry.timer = null
  }
}

function scheduleEntryTimer(id: string, entry: InternalToast) {
  clearEntryTimer(entry)
  if (paused || entry.item.exiting || entry.remainingMs <= 0) {
    return
  }
  entry.startedAt = Date.now()
  entry.timer = setTimeout(() => {
    dismissToast(id)
  }, entry.remainingMs)
}

export function showToast(input: ToastInput): string {
  const id = input.id?.trim() || `toast_${++sequence}`
  const durationMs =
    typeof input.durationMs === 'number' && input.durationMs > 0
      ? input.durationMs
      : DEFAULT_DURATION_MS

  const existing = entries.get(id)
  if (existing) {
    clearEntryTimer(existing)
    entries.delete(id)
  }

  const item: ToastItem = {
    id,
    tone: input.tone ?? 'info',
    title: input.title,
    description: input.description,
    durationMs,
    action: input.action,
    exiting: false,
  }

  // Insert newest first while preserving active stack ordering
  const previous = Array.from(entries.entries())
  entries.clear()
  const entry: InternalToast = {
    item,
    remainingMs: durationMs,
    startedAt: null,
    timer: null,
  }
  entries.set(id, entry)
  for (const [prevId, prevEntry] of previous) {
    entries.set(prevId, prevEntry)
  }

  // Trim oldest visible toasts beyond cap
  const activeIds = Array.from(entries.values())
    .filter((e) => !e.item.exiting)
    .map((e) => e.item.id)
  for (let i = MAX_VISIBLE_TOASTS; i < activeIds.length; i += 1) {
    dismissToast(activeIds[i])
  }

  scheduleEntryTimer(id, entry)
  notify()
  return id
}

export function dismissToast(id: string): void {
  const entry = entries.get(id)
  if (!entry || entry.item.exiting) return

  clearEntryTimer(entry)
  entry.startedAt = null
  entry.item = { ...entry.item, exiting: true }
  notify()

  setTimeout(() => {
    const latest = entries.get(id)
    if (!latest?.item.exiting) return
    entries.delete(id)
    notify()
  }, EXIT_ANIMATION_MS)
}

export function pauseToasts(): void {
  if (paused) return
  paused = true
  const now = Date.now()
  for (const entry of entries.values()) {
    clearEntryTimer(entry)
    if (entry.startedAt !== null) {
      entry.remainingMs = Math.max(700, entry.remainingMs - (now - entry.startedAt))
      entry.startedAt = null
    }
  }
}

export function resumeToasts(): void {
  if (!paused) return
  paused = false
  for (const [id, entry] of entries.entries()) {
    scheduleEntryTimer(id, entry)
  }
}

export function clearToasts(): void {
  for (const entry of entries.values()) {
    clearEntryTimer(entry)
  }
  entries.clear()
  paused = false
  notify()
}

export function subscribeToasts(listener: ToastListener): () => void {
  listeners.add(listener)
  listener(snapshot())
  return () => {
    listeners.delete(listener)
  }
}
