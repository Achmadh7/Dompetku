import { X } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { useOnlineStatus } from '../hooks/useOnlineStatus'
import {
  formatCurrency,
  formatRupiahInput,
  parseCurrencyInput,
} from '../lib/formatters'
import { COLOR_HEX_PALETTE, WALLET_ICON_OPTIONS } from '../lib/iconMap'
import { createWallet, updateWallet } from '../services/walletService'
import {
  DompetkuError,
  WALLET_TYPE_LABELS,
  type Wallet,
  type WalletType,
} from '../types/dompetku'

interface WalletFormModalProps {
  open: boolean
  existing?: Wallet | null
  onClose: () => void
  onSaved: () => void
}

export function WalletFormModal({ open, existing, onClose, onSaved }: WalletFormModalProps) {
  const isOnline = useOnlineStatus()
  const isEditing = Boolean(existing)

  const [name, setName] = useState('')
  const [type, setType] = useState<WalletType>('bank')
  const [balanceText, setBalanceText] = useState('0')
  const [iconName, setIconName] = useState('account_balance')
  const [colorHex, setColorHex] = useState<string>(COLOR_HEX_PALETTE[0])
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    setName(existing?.name ?? '')
    setType(existing?.type ?? 'bank')
    setBalanceText(
      existing && existing.initialBalance !== 0
        ? formatCurrency(existing.initialBalance, { withPrefix: false })
        : '0',
    )
    setIconName(existing?.iconName ?? 'account_balance')
    setColorHex(existing?.colorHex ?? COLOR_HEX_PALETTE[0])
    setError(null)
  }, [open, existing])

  useEffect(() => {
    if (!open) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open, submitting, onClose])

  if (!open) return null

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (!isOnline) {
      setError('Sambungkan internet untuk menyimpan dompet.')
      return
    }

    const trimmedName = name.trim()
    if (!trimmedName) {
      setError('Nama dompet wajib diisi.')
      return
    }

    const initialBalance = parseCurrencyInput(balanceText) ?? 0

    setSubmitting(true)
    setError(null)

    try {
      const payload = {
        name: trimmedName,
        type,
        initialBalance,
        colorHex,
        iconName,
      }
      if (existing) {
        await updateWallet(existing.id, payload)
      } else {
        await createWallet(payload)
      }
      onSaved()
      onClose()
    } catch (err) {
      setError(
        err instanceof DompetkuError
          ? err.message
          : 'Gagal menyimpan dompet. Silakan coba lagi.',
      )
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="wallet-modal-title"
      onClick={() => {
        if (!submitting) onClose()
      }}
    >
      <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2 id="wallet-modal-title" className="modal-title">
            {isEditing ? 'Ubah Dompet' : 'Tambah Dompet'}
          </h2>
          <button
            type="button"
            className="icon-btn"
            aria-label="Tutup"
            disabled={submitting}
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="stack-col">
          <label className="field">
            <span className="field-label">Nama dompet</span>
            <input
              type="text"
              className="input"
              maxLength={60}
              placeholder="Contoh: BCA Utama, GoPay, Tunai"
              value={name}
              disabled={submitting}
              onChange={(e) => setName(e.target.value)}
              autoFocus
            />
          </label>

          <label className="field">
            <span className="field-label">Tipe sumber dana</span>
            <select
              className="select"
              value={type}
              disabled={submitting}
              onChange={(e) => setType(e.target.value as WalletType)}
            >
              {(Object.keys(WALLET_TYPE_LABELS) as WalletType[]).map((key) => (
                <option key={key} value={key}>
                  {WALLET_TYPE_LABELS[key]}
                </option>
              ))}
            </select>
          </label>

          <label className="field">
            <span className="field-label">Saldo awal (Rp)</span>
            <input
              type="text"
              inputMode="numeric"
              className="input mono"
              value={balanceText}
              disabled={submitting}
              onChange={(e) => setBalanceText(formatRupiahInput(e.target.value) || '0')}
            />
            {isEditing && (
              <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                Mengubah saldo awal akan menyesuaikan saldo saat ini secara proporsional.
              </span>
            )}
          </label>

          <div className="field">
            <span className="field-label">Ikon</span>
            <div className="chip-row">
              {WALLET_ICON_OPTIONS.map((opt) => {
                const Icon = opt.icon
                const active = iconName === opt.name
                return (
                  <button
                    key={opt.name}
                    type="button"
                    disabled={submitting}
                    className={`chip-btn ${active ? 'active' : ''}`}
                    onClick={() => setIconName(opt.name)}
                  >
                    <Icon size={15} aria-hidden="true" />
                    {opt.label}
                  </button>
                )
              })}
            </div>
          </div>

          <div className="field">
            <span className="field-label">Warna</span>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
              {COLOR_HEX_PALETTE.map((hex) => {
                const selected = colorHex.toUpperCase() === hex.toUpperCase()
                return (
                  <button
                    key={hex}
                    type="button"
                    disabled={submitting}
                    aria-label={`Pilih warna ${hex}`}
                    onClick={() => setColorHex(hex)}
                    style={{
                      width: 30,
                      height: 30,
                      borderRadius: '999px',
                      background: hex,
                      border: selected ? '3px solid var(--text-primary)' : '2px solid transparent',
                    }}
                  />
                )
              })}
            </div>
          </div>

          {error && (
            <div className="error-box" role="alert">
              {error}
            </div>
          )}

          <button type="submit" className="btn btn-primary" disabled={submitting}>
            {submitting
              ? 'Menyimpan...'
              : isEditing
                ? 'Simpan Perubahan'
                : 'Tambah Dompet'}
          </button>
        </form>
      </div>
    </div>
  )
}
