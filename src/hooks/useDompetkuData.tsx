import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import { auth } from '../lib/firebase'
import { getCurrentMonthPeriod } from '../lib/formatters'
import { parseBankNotificationText } from '../lib/mutationParser'
import { clearStoreCache } from '../services/dataStore'
import { listOutboxEntries, subscribeOutbox } from '../services/outboxService'
import { materializeDueRecurringTransactions } from '../services/recurringService'
import { syncPendingOutboxTransactions } from '../services/transactionService'
import type {
  MonthPeriod,
  TransactionDraft,
  TransactionItem,
  TransactionType,
} from '../types/dompetku'

interface TransactionModalState {
  open: boolean
  existing?: TransactionItem
  initialType?: TransactionType
  initialDraft?: TransactionDraft
}

interface DompetkuContextValue {
  period: MonthPeriod
  setPeriod: (period: MonthPeriod) => void
  refreshNonce: number
  triggerRefresh: () => void
  pendingOutboxCount: number
  txModal: TransactionModalState
  openCreateTransaction: (initialType?: TransactionType, initialDraft?: TransactionDraft) => void
  openEditTransaction: (item: TransactionItem) => void
  closeTransactionModal: () => void
}

interface SharedTextWindow extends Window {
  __DOMPETKU_PENDING_SHARED_TEXT__?: string | null
}

const DompetkuContext = createContext<DompetkuContextValue | undefined>(undefined)

export function DompetkuProvider({ children }: { children: ReactNode }) {
  const [period, setPeriod] = useState<MonthPeriod>(() => getCurrentMonthPeriod())
  const [refreshNonce, setRefreshNonce] = useState(0)
  const [pendingOutboxCount, setPendingOutboxCount] = useState(0)
  const [txModal, setTxModal] = useState<TransactionModalState>({ open: false })

  const triggerRefresh = useCallback(() => {
    clearStoreCache()
    setRefreshNonce((n) => n + 1)
  }, [])

  const openCreateTransaction = useCallback(
    (initialType?: TransactionType, initialDraft?: TransactionDraft) => {
      setTxModal({
        open: true,
        initialType: initialDraft?.type ?? initialType,
        initialDraft,
      })
    },
    [],
  )

  const openEditTransaction = useCallback((item: TransactionItem) => {
    setTxModal({ open: true, existing: item })
  }, [])

  const closeTransactionModal = useCallback(() => {
    setTxModal({ open: false })
  }, [])

  // Track offline outbox queue and auto-flush whenever connection returns or app becomes visible.
  useEffect(() => {
    const uid = auth.currentUser?.uid
    if (!uid) return

    let active = true
    void listOutboxEntries(uid)
      .then((entries) => {
        if (active) setPendingOutboxCount(entries.length)
      })
      .catch(() => undefined)

    const unsubOutbox = subscribeOutbox((entries) => {
      if (active) setPendingOutboxCount(entries.length)
    })

    let lastHiddenAt: number | null = null
    const REVALIDATE_AFTER_MS = 30_000

    const flushAndRevalidate = (forceRevalidate = false) => {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return
      void syncPendingOutboxTransactions()
        .then((res) => {
          if (active && (res.flushed > 0 || forceRevalidate)) {
            triggerRefresh()
          }
        })
        .catch(() => {
          if (active && forceRevalidate) {
            triggerRefresh()
          }
        })
    }

    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') {
        lastHiddenAt = Date.now()
        return
      }
      if (document.visibilityState === 'visible') {
        const shouldRevalidate =
          lastHiddenAt !== null && Date.now() - lastHiddenAt >= REVALIDATE_AFTER_MS
        lastHiddenAt = null
        flushAndRevalidate(shouldRevalidate)
      }
    }

    const handleNativeResume = () => {
      flushAndRevalidate(true)
    }

    window.addEventListener('online', handleNativeResume)
    document.addEventListener('visibilitychange', handleVisibility)
    document.addEventListener('resume', handleNativeResume)
    flushAndRevalidate(false)

    // Materialize any due recurring rules idempotently in background
    if (typeof navigator === 'undefined' || navigator.onLine !== false) {
      void materializeDueRecurringTransactions()
        .then((res) => {
          if (active && res.createdCount > 0) {
            triggerRefresh()
          }
        })
        .catch(() => undefined)
    }

    return () => {
      active = false
      unsubOutbox()
      window.removeEventListener('online', handleNativeResume)
      document.removeEventListener('visibilitychange', handleVisibility)
      document.removeEventListener('resume', handleNativeResume)
    }
  }, [triggerRefresh])

  // Receive shared bank/e-wallet notification text from Android ACTION_SEND intent.
  // Only consume once authenticated so guest /login mount does not swallow & discard pending shared text.
  useEffect(() => {
    if (!auth.currentUser) return

    const handleSharedText = (rawText: string) => {
      const parsed = parseBankNotificationText(rawText)
      if (!parsed) return
      openCreateTransaction(parsed.draft.type, parsed.draft)
    }

    const win = window as SharedTextWindow
    if (win.__DOMPETKU_PENDING_SHARED_TEXT__) {
      const pending = win.__DOMPETKU_PENDING_SHARED_TEXT__
      win.__DOMPETKU_PENDING_SHARED_TEXT__ = null
      handleSharedText(pending)
    }

    const onSharedEvent = (e: Event) => {
      const detail = (e as CustomEvent<{ text?: string }>).detail
      if (detail?.text) {
        win.__DOMPETKU_PENDING_SHARED_TEXT__ = null
        handleSharedText(detail.text)
      }
    }

    window.addEventListener('dompetku:shared-text', onSharedEvent)
    return () => window.removeEventListener('dompetku:shared-text', onSharedEvent)
  }, [openCreateTransaction])

  const value = useMemo(
    () => ({
      period,
      setPeriod,
      refreshNonce,
      triggerRefresh,
      pendingOutboxCount,
      txModal,
      openCreateTransaction,
      openEditTransaction,
      closeTransactionModal,
    }),
    [
      period,
      refreshNonce,
      triggerRefresh,
      pendingOutboxCount,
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
