import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { auth } from '../lib/firebase'
import { getCurrentMonthPeriod } from '../lib/formatters'
import { clearStoreCache } from '../services/dataStore'
import { fetchBills } from '../services/billService'
import { fetchInstallments } from '../services/installmentService'
import { listOutboxEntries, subscribeOutbox } from '../services/outboxService'
import {
  computeUpcomingReminders,
  getReminderPreferences,
  syncDeviceReminderNotifications,
  triggerPwaBackgroundReminderCheck,
} from '../services/reminderService'
import { showToast } from '../services/toastService'
import { syncPendingOutboxTransactions } from '../services/transactionService'
import type {
  MonthPeriod,
  TransactionItem,
  TransactionType,
} from '../types/dompetku'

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
  pendingOutboxCount: number
  txModal: TransactionModalState
  openCreateTransaction: (initialType?: TransactionType) => void
  openEditTransaction: (item: TransactionItem) => void
  closeTransactionModal: () => void
}

const DompetkuContext = createContext<DompetkuContextValue | undefined>(undefined)

export function DompetkuProvider({ children }: { children: ReactNode }) {
  const [period, setPeriod] = useState<MonthPeriod>(() => getCurrentMonthPeriod())
  const [refreshNonce, setRefreshNonce] = useState(0)
  const [pendingOutboxCount, setPendingOutboxCount] = useState(0)
  const [txModal, setTxModal] = useState<TransactionModalState>({ open: false })
  const checkedRemindersRef = useRef(false)

  const triggerRefresh = useCallback(() => {
    setRefreshNonce((n) => n + 1)
  }, [])

  const openCreateTransaction = useCallback((initialType?: TransactionType) => {
    setTxModal({
      open: true,
      initialType,
    })
  }, [])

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
          if (!active) return
          if (res.flushed > 0) {
            showToast({
              id: 'outbox-sync',
              tone: 'success',
              title: `${res.flushed} transaksi offline tersinkron`,
              description: 'Antrean lokal berhasil dikirim ke akun Anda.',
              action: { label: 'Lihat', to: '/beranda' },
            })
          }
          if (res.flushed > 0 || forceRevalidate) {
            if (forceRevalidate) {
              clearStoreCache()
            }
            triggerRefresh()
          }
        })
        .catch(() => {
          if (active && forceRevalidate) {
            clearStoreCache()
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
        void triggerPwaBackgroundReminderCheck()
      }
    }

    const handleNativeResume = () => {
      flushAndRevalidate(true)
    }

    window.addEventListener('online', handleNativeResume)
    document.addEventListener('visibilitychange', handleVisibility)
    document.addEventListener('resume', handleNativeResume)
    flushAndRevalidate(false)

    // Sync bill & installment reminders to native or PWA Service Worker background check
    if (typeof navigator === 'undefined' || navigator.onLine !== false) {
      const prefs = getReminderPreferences()
      if (!checkedRemindersRef.current && (prefs.dueDebtAlertEnabled || prefs.dailyCheckinEnabled)) {
        checkedRemindersRef.current = true
        void Promise.all([
          fetchBills().catch(() => []),
          fetchInstallments().catch(() => []),
        ])
          .then(([bills, installments]) => {
            if (!active) return
            void syncDeviceReminderNotifications({ bills, installments, prefs })
            if (!prefs.dueDebtAlertEnabled) return
            const alerts = computeUpcomingReminders({ bills, installments })
            if (alerts.length === 0) return
            const first = alerts[0]
            const isBillAlert = first.id.startsWith('bill_')
            showToast({
              id: 'due-reminder-alert',
              tone: 'warning',
              title: first.title,
              description:
                alerts.length > 1
                  ? `${first.detail} (+${alerts.length - 1} lainnya)`
                  : first.detail,
              durationMs: 6000,
              action: {
                label: isBillAlert ? 'Tagihan' : 'Cicilan',
                to: isBillAlert ? '/dompet?tab=tagihan' : '/dompet?tab=cicilan',
              },
            })
          })
          .catch(() => undefined)
      }
    }

    const pwaReminderTimer = window.setInterval(() => {
      void triggerPwaBackgroundReminderCheck()
    }, 15 * 60 * 1000)

    return () => {
      active = false
      window.clearInterval(pwaReminderTimer)
      unsubOutbox()
      window.removeEventListener('online', handleNativeResume)
      document.removeEventListener('visibilitychange', handleVisibility)
      document.removeEventListener('resume', handleNativeResume)
    }
  }, [triggerRefresh, openCreateTransaction])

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
