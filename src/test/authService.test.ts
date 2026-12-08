import { beforeEach, describe, expect, it, vi } from 'vitest'

const {
  mockIsNativePlatform,
  mockInitialize,
  mockSocialLogin,
  mockSocialLogout,
  mockSignInWithCredential,
  mockSignInWithEmailAndPassword,
  mockCreateUserWithEmailAndPassword,
  mockUpdateProfile,
  mockSignInWithPopup,
  mockGetRedirectResult,
  mockSignOut,
  mockGoogleCredential,
  mockClearSeedCache,
} = vi.hoisted(() => ({
  mockIsNativePlatform: vi.fn(),
  mockInitialize: vi.fn(),
  mockSocialLogin: vi.fn(),
  mockSocialLogout: vi.fn(),
  mockSignInWithCredential: vi.fn(),
  mockSignInWithEmailAndPassword: vi.fn(),
  mockCreateUserWithEmailAndPassword: vi.fn(),
  mockUpdateProfile: vi.fn(),
  mockSignInWithPopup: vi.fn(),
  mockGetRedirectResult: vi.fn(),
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
    createUserWithEmailAndPassword: mockCreateUserWithEmailAndPassword,
    getRedirectResult: mockGetRedirectResult,
    onAuthStateChanged: vi.fn(),
    signInWithCredential: mockSignInWithCredential,
    signInWithEmailAndPassword: mockSignInWithEmailAndPassword,
    signInWithPopup: mockSignInWithPopup,
    signInWithRedirect: vi.fn(),
    signOut: mockSignOut,
    updateProfile: mockUpdateProfile,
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

import {
  completeRedirectSignIn,
  mapFirebaseUser,
  normalizeEmail,
  registerWithEmailPassword,
  signInWithEmailPassword,
  signInWithGoogle,
  signOutUser,
} from '../services/authService'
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
      options: {
        style: 'standard',
        forcePrompt: true,
      },
    })
    expect(mockGoogleCredential).toHaveBeenCalledWith('google-id-token-123')
    expect(mockSignInWithCredential).toHaveBeenCalledTimes(1)
    expect(mockSignInWithPopup).not.toHaveBeenCalled()
  })

  it('skips getRedirectResult on native platform and on web when no redirect is pending', async () => {
    await expect(completeRedirectSignIn()).resolves.toBeUndefined()
    expect(mockGetRedirectResult).not.toHaveBeenCalled()

    mockIsNativePlatform.mockReturnValue(false)
    window.sessionStorage.clear()
    await expect(completeRedirectSignIn()).resolves.toBeUndefined()
    expect(mockGetRedirectResult).not.toHaveBeenCalled()

    window.sessionStorage.setItem('dompetku_auth_redirect_pending', '1')
    mockGetRedirectResult.mockResolvedValueOnce({ user: null })
    await expect(completeRedirectSignIn()).resolves.toBeUndefined()
    expect(mockGetRedirectResult).toHaveBeenCalledTimes(1)
    expect(window.sessionStorage.getItem('dompetku_auth_redirect_pending')).toBeNull()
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

  it('keeps local PIN lock intact if firebaseSignOut fails before clearing sensitive storage', async () => {
    window.localStorage.setItem('dompetku.appLock.v1', '{"enabled":true}')
    mockSignOut.mockRejectedValueOnce(new Error('network error'))

    await expect(signOutUser()).rejects.toThrow(DompetkuError)
    expect(window.localStorage.getItem('dompetku.appLock.v1')).toBe('{"enabled":true}')
  })
})

describe('authService email + password flow', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('normalizes valid email addresses and rejects invalid ones', () => {
    expect(normalizeEmail(' Budi@Example.COM ')).toBe('budi@example.com')
    expect(() => normalizeEmail('bukan-email')).toThrow(DompetkuError)

    const mapped = mapFirebaseUser({
      uid: 'u-email',
      email: 'budi@example.com',
      displayName: 'Budi Santoso',
      photoURL: null,
    } as never)

    expect(mapped).toEqual({
      id: 'u-email',
      email: 'budi@example.com',
      fullName: 'Budi Santoso',
      avatarUrl: null,
      displayName: 'Budi Santoso',
    })
  })

  it('signs in and registers with email + password via Firebase Auth', async () => {
    mockSignInWithEmailAndPassword.mockResolvedValueOnce({ user: { uid: 'u-email' } })
    await signInWithEmailPassword('budi@example.com', 'rahasia123')
    expect(mockSignInWithEmailAndPassword).toHaveBeenCalledWith(
      expect.anything(),
      'budi@example.com',
      'rahasia123',
    )

    mockCreateUserWithEmailAndPassword.mockResolvedValueOnce({
      user: { uid: 'u-new', email: 'budi@example.com', displayName: null, photoURL: null },
    })
    mockUpdateProfile.mockResolvedValueOnce(undefined)

    const profile = await registerWithEmailPassword('Budi Santoso', 'Budi@Example.com', 'rahasia123')
    expect(mockUpdateProfile).toHaveBeenCalledWith(expect.anything(), { displayName: 'Budi Santoso' })
    expect(profile?.displayName).toBe('Budi Santoso')
    expect(profile?.email).toBe('budi@example.com')
  })
})
