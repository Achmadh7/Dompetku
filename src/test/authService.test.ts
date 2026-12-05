import { beforeEach, describe, expect, it, vi } from 'vitest'

const {
  mockIsNativePlatform,
  mockInitialize,
  mockSocialLogin,
  mockSocialLogout,
  mockSignInWithCredential,
  mockSignInWithPopup,
  mockSignOut,
  mockGoogleCredential,
  mockClearSeedCache,
} = vi.hoisted(() => ({
  mockIsNativePlatform: vi.fn(),
  mockInitialize: vi.fn(),
  mockSocialLogin: vi.fn(),
  mockSocialLogout: vi.fn(),
  mockSignInWithCredential: vi.fn(),
  mockSignInWithPopup: vi.fn(),
  mockSignOut: vi.fn(),
  mockGoogleCredential: vi.fn((token: string) => ({ idToken: token })),
  mockClearSeedCache: vi.fn(),
}))

vi.mock('@capacitor/core', () => ({
  Capacitor: {
    isNativePlatform: mockIsNativePlatform,
  },
}))

vi.mock('@capgo/capacitor-social-login', () => ({
  SocialLogin: {
    initialize: mockInitialize,
    login: mockSocialLogin,
    logout: mockSocialLogout,
  },
}))

vi.mock('firebase/auth', () => {
  class MockGoogleAuthProvider {
    static credential = mockGoogleCredential
    setCustomParameters = vi.fn()
  }
  return {
    GoogleAuthProvider: MockGoogleAuthProvider,
    getRedirectResult: vi.fn(),
    onAuthStateChanged: vi.fn(),
    signInWithCredential: mockSignInWithCredential,
    signInWithPopup: mockSignInWithPopup,
    signInWithRedirect: vi.fn(),
    signOut: mockSignOut,
  }
})

vi.mock('../lib/firebase', () => ({
  auth: { currentUser: null },
  GOOGLE_WEB_CLIENT_ID: 'test-web-client-id',
  resolveWebAuthDomain: vi.fn(() => 'dompetku-12ce8.firebaseapp.com'),
}))

vi.mock('../services/seeder', () => ({
  clearSeedCache: mockClearSeedCache,
  ensureUserSeeded: vi.fn(() => Promise.resolve('uid-1')),
}))

import { completeRedirectSignIn, signInWithGoogle, signOutUser } from '../services/authService'
import { DompetkuError } from '../types/dompetku'

describe('authService native Android flow', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockIsNativePlatform.mockReturnValue(true)
    mockInitialize.mockResolvedValue(undefined)
    mockSocialLogout.mockResolvedValue(undefined)
    mockSignOut.mockResolvedValue(undefined)
  })

  it('signs in natively via Credential Manager and bridges idToken into Firebase Auth', async () => {
    mockSocialLogin.mockResolvedValue({
      provider: 'google',
      result: {
        responseType: 'online',
        idToken: 'google-id-token-123',
        accessToken: null,
        profile: { email: 'user@example.com', familyName: null, givenName: null, id: '1', name: 'User', imageUrl: null },
      },
    })
    mockSignInWithCredential.mockResolvedValue({ user: { uid: 'uid-1' } })

    await signInWithGoogle()

    expect(mockInitialize).toHaveBeenCalledWith({
      google: {
        webClientId: 'test-web-client-id',
        mode: 'online',
        skipAuthOnlyAuthorizationAfterSignIn: true,
      },
    })
    expect(mockSocialLogin).toHaveBeenCalledWith({
      provider: 'google',
      options: { style: 'standard', scopes: ['email', 'profile'] },
    })
    expect(mockGoogleCredential).toHaveBeenCalledWith('google-id-token-123')
    expect(mockSignInWithCredential).toHaveBeenCalledTimes(1)
    expect(mockSignInWithPopup).not.toHaveBeenCalled()
  })

  it('skips getRedirectResult on native platform', async () => {
    await expect(completeRedirectSignIn()).resolves.toBeUndefined()
  })

  it('maps user cancellation and SHA-1 misconfiguration cleanly', async () => {
    mockSocialLogin.mockRejectedValueOnce(Object.assign(new Error('Google Sign-In cancelled by user'), { code: 'USER_CANCELLED' }))
    await expect(signInWithGoogle()).rejects.toThrow(new DompetkuError('Proses masuk dibatalkan.'))

    mockSocialLogin.mockRejectedValueOnce(new Error('Google Sign-In failed: Google Cloud OAuth is not configured for this installed build'))
    await expect(signInWithGoogle()).rejects.toThrow(/SHA-1/)
  })

  it('still completes Firebase signOut even if native SocialLogin.logout fails', async () => {
    mockSocialLogout.mockRejectedValueOnce(new Error('Failed to clear credential state'))

    await expect(signOutUser()).resolves.toBeUndefined()

    expect(mockClearSeedCache).toHaveBeenCalledTimes(1)
    expect(mockSocialLogout).toHaveBeenCalledWith({ provider: 'google' })
    expect(mockSignOut).toHaveBeenCalledTimes(1)
  })
})
