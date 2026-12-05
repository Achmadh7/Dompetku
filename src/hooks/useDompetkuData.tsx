import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import { getCurrentMonthPeriod } from '../lib/formatters'
import type { MonthPeriod, TransactionItem, TransactionType } from '../types/dompetku'

interface TransactionModalState {
  open: boolean
  existing?: TransactionItem
  initialType?: TransactionType
}

interface DompetkuContextValue {
  period: MonthPeriod
  setPeriod: (period: MonthPeriod) => void
  refreshNonce: number
  triggerRefresh: () => void
  txModal: TransactionModalState
  openCreateTransaction: (initialType?: TransactionType) => void
  openEditTransaction: (item: TransactionItem) => void
  closeTransactionModal: () => void
}

const DompetkuContext = createContext<DompetkuContextValue | undefined>(undefined)

export function DompetkuProvider({ children }: { children: ReactNode }) {
  const [period, setPeriod] = useState<MonthPeriod>(() => getCurrentMonthPeriod())
  const [refreshNonce, setRefreshNonce] = useState(0)
  const [txModal, setTxModal] = useState<TransactionModalState>({ open: false })

  const triggerRefresh = useCallback(() => {
    setRefreshNonce((n) => n + 1)
  }, [])

  const openCreateTransaction = useCallback((initialType?: TransactionType) => {
    setTxModal({ open: true, initialType })
  }, [])

  const openEditTransaction = useCallback((item: TransactionItem) => {
    setTxModal({ open: true, existing: item })
  }, [])

  const closeTransactionModal = useCallback(() => {
    setTxModal({ open: false })
  }, [])

  const value = useMemo(
    () => ({
      period,
      setPeriod,
      refreshNonce,
      triggerRefresh,
      txModal,
      openCreateTransaction,
      openEditTransaction,
      closeTransactionModal,
    }),
    [
      period,
      refreshNonce,
      triggerRefresh,
      txModal,
      openCreateTransaction,
      openEditTransaction,
      closeTransactionModal,
    ],
  )

  return <DompetkuContext.Provider value={value}>{children}</DompetkuContext.Provider>
}

export function useDompetku(): DompetkuContextValue {
  const ctx = useContext(DompetkuContext)
  if (!ctx) throw new Error('useDompetku must be used within DompetkuProvider')
  return ctx
}
