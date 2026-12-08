import fs from 'node:fs'
import path from 'node:path'
import { beforeEach, describe, expect, it } from 'vitest'
import { getSafeBoundaryErrorMessage } from '../components/ErrorBoundary'
import {
  disableAppPinLock,
  enableAppPinLock,
  getAppLockConfig,
  getPinLockoutRemainingMs,
  isAppLockEnabled,
  MAX_HARD_LOCKOUT_ATTEMPTS,
  shouldForceSignOutForPinLockout,
  verifyAppPin,
} from '../services/appSecurityService'
import { DompetkuError } from '../types/dompetku'

const ROOT = path.resolve(__dirname, '../..')

describe('Security Hardening Verification (Phase 1)', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it('sanitizes raw ErrorBoundary error messages in production mode', () => {
    const err = new Error('Firestore internal index mismatch at /users/secret-uid')
    expect(getSafeBoundaryErrorMessage(err, true)).toBe(
      'Terjadi kesalahan tak terduga. Silakan muat ulang aplikasi.',
    )
    expect(getSafeBoundaryErrorMessage(err, false)).toContain('secret-uid')
  })

  it('hashes PIN with random salt, never stores plaintext PIN, and verifies accurately', async () => {
    await expect(enableAppPinLock('12')).rejects.toThrow(DompetkuError)
    await expect(enableAppPinLock('abcd')).rejects.toThrow(DompetkuError)

    await enableAppPinLock('2580', 45)
    expect(isAppLockEnabled()).toBe(true)

    const storedRaw = localStorage.getItem('dompetku.appLock.v1') ?? ''
    expect(storedRaw).not.toContain('2580')
    expect(getAppLockConfig()?.lockAfterSeconds).toBe(45)

    await expect(verifyAppPin('2580')).resolves.toBe(true)
    await expect(verifyAppPin('0000')).resolves.toBe(false)

    // Brute-force lockout after 5 consecutive failures
    const t0 = 1_700_000_000_000
    for (let i = 0; i < 4; i++) {
      await expect(verifyAppPin('9999', t0)).resolves.toBe(false)
    }
    expect(getPinLockoutRemainingMs(t0)).toBeGreaterThanOrEqual(30_000)
    await expect(verifyAppPin('2580', t0 + 5_000)).rejects.toThrow(DompetkuError)
    // Unlocks again once cooldown expires
    await expect(verifyAppPin('2580', t0 + 31_000)).resolves.toBe(true)
    expect(getPinLockoutRemainingMs(t0 + 31_000)).toBe(0)

    disableAppPinLock()
    expect(isAppLockEnabled()).toBe(false)
  })

  it('enforces strict Firestore rules with hasOnly, finite range bounds, and referential checks', () => {
    const rules = fs.readFileSync(path.join(ROOT, 'firestore.rules'), 'utf8')
    expect(rules).toContain('keys().hasOnly(')
    expect(rules).toContain('isFiniteNumberInRange(')
    expect(rules).toContain('isValidHexColor(')
    expect(rules).toContain('isValidOptionalNote(')
    expect(rules).toContain('walletExists(')
    expect(rules).toContain('categoryMatchesType(')
    expect(rules).toContain('isUserResettingOrDeleting(')
    expect(rules).toContain('hasValidAuditTimestamps(')
    expect(rules).toContain('category_expense_totals is map')
    expect(rules).toContain('match /monthly_aggregates/{periodKey}')
    expect(rules).toContain('match /recurring_rules/{ruleId}')
    expect(rules).toContain('match /debts/{debtId}')
    const legacySection = rules.slice(
      rules.indexOf('match /recurring_rules/{ruleId}'),
      rules.indexOf('match /installments/{installmentId}'),
    )
    expect(legacySection).not.toContain('allow create, update')
    expect(rules).toContain('match /installments/{installmentId}')
    expect(rules).toContain('match /bills/{billId}')
    expect(rules).toContain('match /goals/{goalId}')
  })

  it('configures HTTP security headers in firebase.json and composite indexes in firestore.indexes.json', () => {
    const fb = JSON.parse(fs.readFileSync(path.join(ROOT, 'firebase.json'), 'utf8'))
    const wildcardHeaders = fb.hosting.headers.find((h: { source: string }) => h.source === '**')
    const headerKeys = wildcardHeaders.headers.map((h: { key: string }) => h.key)
    expect(headerKeys).toContain('Content-Security-Policy')
    expect(headerKeys).toContain('Cross-Origin-Opener-Policy')
    expect(headerKeys).toContain('X-Content-Type-Options')
    expect(headerKeys).toContain('X-Frame-Options')
    expect(headerKeys).toContain('Referrer-Policy')
    expect(headerKeys).toContain('Permissions-Policy')
    expect(headerKeys).toContain('Strict-Transport-Security')

    const cspHeader = wildcardHeaders.headers.find(
      (h: { key: string; value: string }) => h.key === 'Content-Security-Policy',
    )
    expect(cspHeader.value).not.toContain('*.firebaseio.com')
    expect(cspHeader.value).not.toContain('*.firebaseapp.com')
    expect(cspHeader.value).toContain('dompetku-12ce8.firebaseapp.com')

    const cacheHeader = wildcardHeaders.headers.find(
      (h: { key: string; value: string }) => h.key === 'Cache-Control',
    )
    expect(cacheHeader.value).not.toContain('no-store')
    expect(cacheHeader.value).toContain('no-cache')

    const robotsTxt = fs.readFileSync(path.join(ROOT, 'public/robots.txt'), 'utf8')
    expect(robotsTxt).toContain('User-agent: *')
    expect(robotsTxt).toContain('Allow: /')

    const indexes = JSON.parse(fs.readFileSync(path.join(ROOT, 'firestore.indexes.json'), 'utf8'))
    expect(Array.isArray(indexes.indexes)).toBe(true)
    expect(indexes.indexes).toHaveLength(0)
  })

  it('hardens Android APK manifest, MainActivity, Gradle release signing, and WebView configs', () => {
    const manifest = fs.readFileSync(
      path.join(ROOT, 'android/app/src/main/AndroidManifest.xml'),
      'utf8',
    )
    expect(manifest).toContain('android:allowBackup="false"')
    expect(manifest).toContain('android:fullBackupContent="@xml/backup_rules"')
    expect(manifest).toContain('android:dataExtractionRules="@xml/data_extraction_rules"')
    expect(manifest).toContain('android:networkSecurityConfig="@xml/network_security_config"')

    const mainActivity = fs.readFileSync(
      path.join(ROOT, 'android/app/src/main/java/id/dompetku/dompetku/MainActivity.java'),
      'utf8',
    )
    expect(mainActivity).toContain('FLAG_SECURE')
    expect(mainActivity).toContain('setFilterTouchesWhenObscured(true)')
    expect(mainActivity).toContain('setWebContentsDebuggingEnabled(BuildConfig.DEBUG)')
    expect(mainActivity).toContain('registerPlugin(FileExportPlugin.class)')

    const fileExportPlugin = fs.readFileSync(
      path.join(ROOT, 'android/app/src/main/java/id/dompetku/dompetku/FileExportPlugin.java'),
      'utf8',
    )
    expect(fileExportPlugin).toContain('MediaStore.Downloads.EXTERNAL_CONTENT_URI')
    expect(fileExportPlugin).toContain('sanitizeFileName(')
    expect(fileExportPlugin).toContain('allowedExportUris')
    expect(fileExportPlugin).toContain('Intent.createChooser')

    const buildGradle = fs.readFileSync(path.join(ROOT, 'android/app/build.gradle'), 'utf8')
    expect(buildGradle).not.toContain(': signingConfigs.debug')

    const capConfig = fs.readFileSync(path.join(ROOT, 'capacitor.config.ts'), 'utf8')
    expect(capConfig).toContain('allowNavigation')
    expect(capConfig).not.toContain('accounts.google.com')
    expect(capConfig).toContain('webContentsDebuggingEnabled: false')
    expect(capConfig).toContain('allowMixedContent: false')

    const filePaths = fs.readFileSync(
      path.join(ROOT, 'android/app/src/main/res/xml/file_paths.xml'),
      'utf8',
    )
    expect(filePaths).not.toContain('external-path')
    expect(filePaths).toContain('path="exports/"')
    expect(filePaths).not.toContain('path="."')

    const netSec = fs.readFileSync(
      path.join(ROOT, 'android/app/src/main/res/xml/network_security_config.xml'),
      'utf8',
    )
    expect(netSec).toContain('cleartextTrafficPermitted="false"')

    const sw = fs.readFileSync(path.join(ROOT, 'public/sw.js'), 'utf8')
    expect(sw).toContain('googleapis.com')
    expect(sw).toContain('firebaseio.com')
  })

  it('requires hard sign-out after reaching MAX_HARD_LOCKOUT_ATTEMPTS even if clock jumps ahead', async () => {
    await enableAppPinLock('2580', 30)
    let now = 1_700_000_000_000
    for (let i = 0; i < MAX_HARD_LOCKOUT_ATTEMPTS; i += 1) {
      await verifyAppPin('0000', now)
      now += 600_000
    }
    expect(shouldForceSignOutForPinLockout()).toBe(true)
  })
})
