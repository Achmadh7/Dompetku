import { afterEach, describe, expect, it, vi } from 'vitest'
import { resolveWebAuthDomain } from '../lib/firebase'
import { getIconComponent, sanitizeHexColor } from '../lib/iconMap'
import { detectIosPwaStatus } from '../lib/iosPwa'
import { getTransactionDisplayTitle, type TransactionItem } from '../types/dompetku'

describe('Firebase Auth Domain & Domain Helpers', () => {
  it('preserves same-origin authDomain for Firebase Hosting and default domains', () => {
    expect(resolveWebAuthDomain('dompetkuu.web.app')).toBe('dompetkuu.web.app')
    expect(resolveWebAuthDomain('dompetkuu.firebaseapp.com')).toBe('dompetkuu.firebaseapp.com')
    expect(resolveWebAuthDomain('dompetku-12ce8.web.app')).toBe('dompetku-12ce8.web.app')
    expect(resolveWebAuthDomain('dompetku-12ce8.firebaseapp.com')).toBe(
      'dompetku-12ce8.firebaseapp.com',
    )
    expect(resolveWebAuthDomain('localhost:8080')).toBe('dompetku-12ce8.firebaseapp.com')
  })

  it('builds readable transaction display titles', () => {
    const base: TransactionItem = {
      id: 't1',
      userId: 'u1',
      walletId: 'w1',
      destinationWalletId: 'w2',
      categoryId: null,
      type: 'transfer',
      amount: 200_000,
      transactionDate: new Date(2026, 11, 5),
      note: null,
      walletName: 'BCA',
      destinationWalletName: 'GoPay',
      categoryName: null,
      categoryIconName: null,
      categoryColorHex: null,
    }

    expect(getTransactionDisplayTitle(base)).toBe('BCA ke GoPay')
    expect(
      getTransactionDisplayTitle({
        ...base,
        type: 'expense',
        categoryName: 'Makan & Minum',
      }),
    ).toBe('Makan & Minum')
    expect(
      getTransactionDisplayTitle({
        ...base,
        type: 'income',
        categoryName: null,
      }),
    ).toBe('Pemasukan')
  })

  it('sanitizes hex colors and maps known icon names with fallbacks', () => {
    expect(sanitizeHexColor('#0F766E')).toBe('#0F766E')
    expect(sanitizeHexColor('invalid')).toBe('#0F766E')
    expect(sanitizeHexColor(null, '#DC2626')).toBe('#DC2626')
    expect(getIconComponent('payments')).toBeDefined()
    expect(getIconComponent('unknown_icon')).toBe(getIconComponent('category'))
  })
})

describe('iOS PWA Detection', () => {
  const originalUa = navigator.userAgent
  const originalMatchMedia = window.matchMedia

  afterEach(() => {
    Object.defineProperty(navigator, 'userAgent', {
      value: originalUa,
      configurable: true,
    })
    window.matchMedia = originalMatchMedia
    vi.restoreAllMocks()
  })

  it('detects iOS Safari browser vs standalone mode', () => {
    Object.defineProperty(navigator, 'userAgent', {
      value:
        'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
      configurable: true,
    })
    window.matchMedia = vi.fn().mockReturnValue({ matches: false }) as typeof window.matchMedia
    expect(detectIosPwaStatus()).toEqual({ isIosSafari: true, isStandalone: false })

    window.matchMedia = vi.fn().mockReturnValue({ matches: true }) as typeof window.matchMedia
    expect(detectIosPwaStatus()).toEqual({ isIosSafari: true, isStandalone: true })
  })

  it('returns false for Chrome on Android', () => {
    Object.defineProperty(navigator, 'userAgent', {
      value:
        'Mozilla/5.0 (Linux; Android 15; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
      configurable: true,
    })
    window.matchMedia = vi.fn().mockReturnValue({ matches: false }) as typeof window.matchMedia
    expect(detectIosPwaStatus()).toEqual({ isIosSafari: false, isStandalone: false })
  })
})
