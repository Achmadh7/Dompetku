import { DompetkuError } from '../types/dompetku'

const PIN_CONFIG_STORAGE_KEY = 'dompetku.appLock.v1'
const PIN_ATTEMPT_STORAGE_KEY = 'dompetku.appLock.attempts.v1'
const MAX_FAILED_ATTEMPTS = 5
const BASE_LOCKOUT_MS = 30_000
const MAX_LOCKOUT_MS = 300_000

export interface PinLockoutState {
  failedAttempts: number
  lockedUntilMs: number
}

function readLockoutState(): PinLockoutState {
  if (typeof localStorage === 'undefined') return { failedAttempts: 0, lockedUntilMs: 0 }
  try {
    const raw = localStorage.getItem(PIN_ATTEMPT_STORAGE_KEY)
    if (!raw) return { failedAttempts: 0, lockedUntilMs: 0 }
    const parsed = JSON.parse(raw) as Partial<PinLockoutState>
    return {
      failedAttempts: typeof parsed.failedAttempts === 'number' ? parsed.failedAttempts : 0,
      lockedUntilMs: typeof parsed.lockedUntilMs === 'number' ? parsed.lockedUntilMs : 0,
    }
  } catch {
    return { failedAttempts: 0, lockedUntilMs: 0 }
  }
}

function writeLockoutState(state: PinLockoutState): void {
  if (typeof localStorage === 'undefined') return
  try {
    localStorage.setItem(PIN_ATTEMPT_STORAGE_KEY, JSON.stringify(state))
  } catch {
    // ignore
  }
}

export function getPinLockoutRemainingMs(now = Date.now()): number {
  const { lockedUntilMs } = readLockoutState()
  return Math.max(0, lockedUntilMs - now)
}

export interface StoredPinConfig {
  enabled: boolean
  saltHex: string
  hashHex: string
  lockAfterSeconds: number
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
}

function generateSaltHex(): string {
  if (typeof crypto === 'undefined' || !crypto.getRandomValues) {
    throw new DompetkuError('Perangkat ini tidak mendukung generator acak aman untuk Kunci PIN.')
  }
  const bytes = new Uint8Array(16)
  crypto.getRandomValues(bytes)
  return bytesToHex(bytes)
}

export async function hashPinWithSalt(pin: string, saltHex: string): Promise<string> {
  if (typeof crypto === 'undefined' || !crypto.subtle || typeof TextEncoder === 'undefined') {
    throw new DompetkuError(
      'Kunci PIN memerlukan koneksi aman (HTTPS) dengan dukungan WebCrypto.',
    )
  }
  const encoder = new TextEncoder()
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    encoder.encode(pin),
    { name: 'PBKDF2' },
    false,
    ['deriveBits'],
  )
  const bits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: encoder.encode(saltHex),
      iterations: 100_000,
      hash: 'SHA-256',
    },
    keyMaterial,
    256,
  )
  return bytesToHex(new Uint8Array(bits))
}

export function getAppLockConfig(): StoredPinConfig | null {
  if (typeof localStorage === 'undefined') return null
  try {
    const raw = localStorage.getItem(PIN_CONFIG_STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<StoredPinConfig>
    if (
      typeof parsed.enabled === 'boolean' &&
      typeof parsed.saltHex === 'string' &&
      typeof parsed.hashHex === 'string'
    ) {
      return {
        enabled: parsed.enabled,
        saltHex: parsed.saltHex,
        hashHex: parsed.hashHex,
        lockAfterSeconds:
          typeof parsed.lockAfterSeconds === 'number' ? parsed.lockAfterSeconds : 30,
      }
    }
    return null
  } catch {
    return null
  }
}

export function isAppLockEnabled(): boolean {
  return Boolean(getAppLockConfig()?.enabled)
}

export async function enableAppPinLock(pin: string, lockAfterSeconds = 30): Promise<void> {
  const normalized = pin.trim()
  if (!/^\d{4,8}$/.test(normalized)) {
    throw new DompetkuError('PIN aplikasi harus berupa 4 sampai 8 digit angka.')
  }
  const saltHex = generateSaltHex()
  const hashHex = await hashPinWithSalt(normalized, saltHex)
  const cfg: StoredPinConfig = {
    enabled: true,
    saltHex,
    hashHex,
    lockAfterSeconds: Math.max(0, Math.min(3600, Math.round(lockAfterSeconds))),
  }
  if (typeof localStorage !== 'undefined') {
    localStorage.setItem(PIN_CONFIG_STORAGE_KEY, JSON.stringify(cfg))
    localStorage.removeItem(PIN_ATTEMPT_STORAGE_KEY)
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event('dompetku:pin-lock-changed'))
  }
}

export const MAX_HARD_LOCKOUT_ATTEMPTS = 10

export function shouldForceSignOutForPinLockout(): boolean {
  return readLockoutState().failedAttempts >= MAX_HARD_LOCKOUT_ATTEMPTS
}

export async function verifyAppPin(pin: string, now = Date.now()): Promise<boolean> {
  const cfg = getAppLockConfig()
  if (!cfg || !cfg.enabled) return true

  const remainingMs = getPinLockoutRemainingMs(now)
  if (remainingMs > 0) {
    throw new DompetkuError(
      `Terlalu banyak percobaan PIN salah. Coba lagi dalam ${Math.ceil(remainingMs / 1000)} detik.`,
    )
  }

  const candidateHash = await hashPinWithSalt(pin.trim(), cfg.saltHex)
  // Constant-time string comparison
  let diff = candidateHash.length ^ cfg.hashHex.length
  const len = Math.min(candidateHash.length, cfg.hashHex.length)
  for (let i = 0; i < len; i++) {
    diff |= candidateHash.charCodeAt(i) ^ cfg.hashHex.charCodeAt(i)
  }

  if (diff === 0) {
    writeLockoutState({ failedAttempts: 0, lockedUntilMs: 0 })
    return true
  }

  const state = readLockoutState()
  const nextFailed = state.failedAttempts + 1
  let lockedUntilMs = 0
  if (nextFailed >= MAX_FAILED_ATTEMPTS) {
    const exponent = Math.min(4, nextFailed - MAX_FAILED_ATTEMPTS)
    const duration = Math.min(MAX_LOCKOUT_MS, BASE_LOCKOUT_MS * 2 ** exponent)
    lockedUntilMs = now + duration
  }
  writeLockoutState({ failedAttempts: nextFailed, lockedUntilMs })
  return false
}

export function disableAppPinLock(): void {
  if (typeof localStorage !== 'undefined') {
    localStorage.removeItem(PIN_CONFIG_STORAGE_KEY)
    localStorage.removeItem(PIN_ATTEMPT_STORAGE_KEY)
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event('dompetku:pin-lock-changed'))
  }
}
