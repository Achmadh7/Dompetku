import { Share, Smartphone, X } from 'lucide-react'
import { useRef, useState } from 'react'
import { useDialogFocusTrap } from '../hooks/useDialogFocusTrap'
import { detectIosPwaStatus } from '../lib/iosPwa'

const DISMISS_KEY = 'dompetku.iosBannerDismissed'

export function IosInstallBanner() {
  const status = detectIosPwaStatus()
  const [dismissed, setDismissed] = useState(
    () => localStorage.getItem(DISMISS_KEY) === 'true',
  )

  if (!status.isIosSafari || status.isStandalone || dismissed) {
    return null
  }

  return (
    <div
      className="glass-card card-pad"
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 12,
        borderColor: 'var(--border-brand)',
      }}
    >
      <div
        style={{
          width: 38,
          height: 38,
          borderRadius: 11,
          background: 'var(--transfer-bg)',
          color: 'var(--transfer)',
          display: 'grid',
          placeItems: 'center',
          flexShrink: 0,
        }}
      >
        <Smartphone size={18} aria-hidden="true" />
      </div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 13.5, fontWeight: 700 }}>Pasang Dompetku di iPhone</div>
        <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 2 }}>
          Ketuk ikon Bagikan (<Share size={12} style={{ verticalAlign: 'middle' }} />) lalu pilih{' '}
          <strong>Tambahkan ke Layar Utama</strong>.
        </div>
      </div>
      <button
        type="button"
        className="icon-btn"
        aria-label="Tutup panduan pasang"
        onClick={() => {
          localStorage.setItem(DISMISS_KEY, 'true')
          setDismissed(true)
        }}
      >
        <X size={17} />
      </button>
    </div>
  )
}

export function IosInstallGuideModal({
  open,
  onClose,
}: {
  open: boolean
  onClose: () => void
}) {
  const panelRef = useRef<HTMLDivElement | null>(null)
  useDialogFocusTrap({ open, containerRef: panelRef, onClose })

  if (!open) return null

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="ios-guide-title"
      onClick={onClose}
    >
      <div
        ref={panelRef}
        tabIndex={-1}
        className="modal-panel"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <h3 id="ios-guide-title" className="modal-title">
            Pasang Dompetku di iPhone
          </h3>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Tutup">
            <X size={18} />
          </button>
        </div>

        <ol
          style={{
            margin: 0,
            paddingLeft: 20,
            display: 'flex',
            flexDirection: 'column',
            gap: 10,
            fontSize: 14,
            lineHeight: 1.5,
          }}
        >
          <li>Buka Dompetku melalui browser <strong>Safari</strong> di iPhone atau iPad.</li>
          <li>Ketuk tombol <strong>Bagikan (Share)</strong> pada bilah navigasi Safari.</li>
          <li>Gulir ke bawah lalu pilih <strong>Tambahkan ke Layar Utama (Add to Home Screen)</strong>.</li>
          <li>Ketuk <strong>Tambah</strong>, lalu buka Dompetku langsung dari layar utama seperti aplikasi native.</li>
        </ol>

        <button type="button" className="btn btn-primary" onClick={onClose}>
          Mengerti
        </button>
      </div>
    </div>
  )
}
