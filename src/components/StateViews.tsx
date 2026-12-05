import { AlertCircle, Inbox, Loader2, RefreshCw, WifiOff } from 'lucide-react'
import type { ReactNode } from 'react'

export function OfflineBanner() {
  return (
    <div className="offline-banner" role="status" aria-live="polite">
      <WifiOff size={16} aria-hidden="true" />
      <span>Anda sedang offline. Perubahan baru memerlukan koneksi internet.</span>
    </div>
  )
}

export function StateLoadingCard({
  message = 'Memuat data...',
  minHeight = 140,
}: {
  message?: string
  minHeight?: number
}) {
  return (
    <div
      className="glass-card card-pad"
      style={{
        minHeight,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 10,
        color: 'var(--text-muted)',
        textAlign: 'center',
      }}
      role="status"
      aria-live="polite"
    >
      <Loader2 size={24} className="spin" aria-hidden="true" />
      <span style={{ fontSize: 13.5 }}>{message}</span>
    </div>
  )
}

export function StateErrorCard({
  message,
  onRetry,
}: {
  message: string
  onRetry?: () => void
}) {
  return (
    <div
      className="glass-card card-pad"
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 12,
        textAlign: 'center',
        padding: 28,
      }}
      role="alert"
    >
      <div
        style={{
          width: 44,
          height: 44,
          borderRadius: 12,
          background: 'var(--expense-bg)',
          color: 'var(--expense)',
          display: 'grid',
          placeItems: 'center',
        }}
      >
        <AlertCircle size={22} aria-hidden="true" />
      </div>
      <div style={{ fontSize: 14, color: 'var(--text-primary)', fontWeight: 500 }}>{message}</div>
      {onRetry && (
        <button type="button" className="btn btn-sm" onClick={onRetry}>
          <RefreshCw size={15} aria-hidden="true" />
          Coba lagi
        </button>
      )}
    </div>
  )
}

export function StateEmptyCard({
  title,
  description,
  action,
}: {
  title: string
  description: string
  action?: ReactNode
}) {
  return (
    <div
      className="glass-card card-pad"
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 10,
        textAlign: 'center',
        padding: 30,
      }}
    >
      <div
        style={{
          width: 46,
          height: 46,
          borderRadius: 14,
          background: 'var(--transfer-bg)',
          color: 'var(--transfer)',
          display: 'grid',
          placeItems: 'center',
        }}
      >
        <Inbox size={22} aria-hidden="true" />
      </div>
      <div style={{ fontSize: 15, fontWeight: 700 }}>{title}</div>
      <div style={{ fontSize: 13, color: 'var(--text-muted)', maxWidth: 340 }}>{description}</div>
      {action && <div style={{ marginTop: 6 }}>{action}</div>}
    </div>
  )
}
