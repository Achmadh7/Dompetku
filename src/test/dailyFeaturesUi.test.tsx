import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { DompetkuProvider } from '../hooks/useDompetkuData'
import { WalletsPage } from '../pages/WalletsPage'

const mockFetchGoals = vi.hoisted(() => vi.fn())
const mockCreateGoal = vi.hoisted(() => vi.fn())
const mockAllocateToGoal = vi.hoisted(() => vi.fn())
const mockDeleteGoal = vi.hoisted(() => vi.fn())

vi.mock('../hooks/useAuth', () => ({
  useAuth: () => ({
    user: {
      id: 'u1',
      email: 'user@example.com',
      fullName: 'Pengguna Uji',
      avatarUrl: null,
      displayName: 'Pengguna Uji',
    },
    initializing: false,
    authError: null,
    isSigningIn: false,
    isSigningOut: false,
    signIn: vi.fn(),
    signInWithGoogleToken: vi.fn(),
    signInWithEmail: vi.fn(),
    registerWithEmail: vi.fn(),
    signOut: vi.fn(),
    clearAuthError: vi.fn(),
  }),
}))

vi.mock('../services/walletService', () => ({
  fetchWallets: vi.fn().mockResolvedValue([
    {
      id: 'w1',
      userId: 'u1',
      name: 'BCA',
      type: 'bank',
      initialBalance: 0,
      currentBalance: 2_000_000,
      colorHex: '#0F766E',
      iconName: 'account_balance',
      sortOrder: 1,
      isArchived: false,
      createdAt: null,
      updatedAt: null,
    },
  ]),
  setWalletArchived: vi.fn(),
}))

vi.mock('../services/categoryService', () => ({
  fetchCategories: vi.fn().mockResolvedValue([
    {
      id: 'c1',
      userId: 'u1',
      name: 'Makan & Minum',
      type: 'expense',
      iconName: 'restaurant',
      colorHex: '#EA580C',
      sortOrder: 1,
      isDefault: true,
      isArchived: false,
    },
  ]),
  setCategoryArchived: vi.fn(),
}))

vi.mock('../services/goalService', async () => {
  const actual = await vi.importActual<typeof import('../services/goalService')>(
    '../services/goalService',
  )
  return {
    ...actual,
    fetchGoals: mockFetchGoals,
    createGoal: mockCreateGoal,
    allocateToGoal: mockAllocateToGoal,
    deleteGoal: mockDeleteGoal,
  }
})

describe('Daily Features UI (Goals)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockFetchGoals.mockResolvedValue([
      {
        id: 'g1',
        userId: 'u1',
        walletId: 'w1',
        name: 'Dana Darurat',
        targetAmount: 10_000_000,
        currentAmount: 2_500_000,
        targetDate: null,
        status: 'active',
        note: null,
        createdAt: null,
        updatedAt: null,
      },
    ])
    mockCreateGoal.mockResolvedValue({
      id: 'g2',
      userId: 'u1',
      walletId: 'w1',
      name: 'Laptop',
      targetAmount: 8_000_000,
      currentAmount: 0,
      targetDate: null,
      status: 'active',
      note: null,
      createdAt: null,
      updatedAt: null,
    })
    mockAllocateToGoal.mockResolvedValue({
      id: 'g1',
      userId: 'u1',
      walletId: 'w1',
      name: 'Dana Darurat',
      targetAmount: 10_000_000,
      currentAmount: 3_000_000,
      targetDate: null,
      status: 'active',
      note: null,
      createdAt: null,
      updatedAt: null,
    })
  })

  it('switches to Target tab inside WalletsPage and allocates savings to a goal', async () => {
    render(
      <DompetkuProvider>
        <MemoryRouter initialEntries={['/dompet']}>
          <WalletsPage />
        </MemoryRouter>
      </DompetkuProvider>,
    )

    fireEvent.click(screen.getByRole('tab', { name: 'Target' }))
    await waitFor(() => {
      expect(screen.getByText('Dana Darurat')).toBeInTheDocument()
    })

    fireEvent.click(screen.getByRole('button', { name: 'Nabung' }))
    await waitFor(() => {
      expect(screen.getByRole('dialog')).toBeInTheDocument()
    })
    fireEvent.click(screen.getByRole('button', { name: '+500rb' }))
    fireEvent.click(screen.getByRole('button', { name: 'Simpan Tabungan' }))

    await waitFor(() => {
      expect(mockAllocateToGoal).toHaveBeenCalledWith('g1', 500_000)
    })
  })
})
