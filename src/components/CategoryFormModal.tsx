import { X } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useDialogFocusTrap } from '../hooks/useDialogFocusTrap'
import { useOnlineStatus } from '../hooks/useOnlineStatus'
import { CATEGORY_ICON_OPTIONS, COLOR_HEX_PALETTE, sanitizeHexColor } from '../lib/iconMap'
import { createCategory, updateCategory } from '../services/categoryService'
import { showToast } from '../services/toastService'
import { DompetkuError, type Category, type CategoryType } from '../types/dompetku'

interface CategoryFormModalProps {
  open: boolean
  existing?: Category | null
  initialType: CategoryType
  onClose: () => void
  onSaved: () => void
}

export function CategoryFormModal({
  open,
  existing,
  initialType,
  onClose,
  onSaved,
}: CategoryFormModalProps) {
  const isOnline = useOnlineStatus()
  const isEditing = Boolean(existing)

  const [name, setName] = useState('')
  const [type, setType] = useState<CategoryType>(initialType)
  const [iconName, setIconName] = useState('category')
  const [colorHex, setColorHex] = useState<string>(COLOR_HEX_PALETTE[0])
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const panelRef = useRef<HTMLDivElement | null>(null)

  useDialogFocusTrap({
    open,
    containerRef: panelRef,
    onClose,
    disabled: submitting,
  })

  useEffect(() => {
    if (!open) return
    setName(existing?.name ?? '')
    setType(existing?.type ?? initialType)
    setIconName(existing?.iconName ?? 'category')
    setColorHex(sanitizeHexColor(existing?.colorHex, COLOR_HEX_PALETTE[0]))
    setError(null)
  }, [open, existing, initialType])

  if (!open) return null

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (!isOnline) {
      setError('Sambungkan internet untuk menyimpan kategori.')
      return
    }

    const trimmedName = name.trim()
    if (!trimmedName) {
      setError('Nama kategori wajib diisi.')
      return
    }

    setSubmitting(true)
    setError(null)

    try {
      const payload = {
        name: trimmedName,
        type,
        iconName,
        colorHex: sanitizeHexColor(colorHex, COLOR_HEX_PALETTE[0]),
      }
      if (existing) {
        await updateCategory(existing.id, payload)
      } else {
        await createCategory(payload)
      }
      showToast({
        tone: 'success',
        title: existing ? `Kategori ${trimmedName} diperbarui` : `Kategori ${trimmedName} ditambahkan`,
      })
      onSaved()
      onClose()
    } catch (err) {
      setError(
        err instanceof DompetkuError
          ? err.message
          : 'Gagal menyimpan kategori. Silakan coba lagi.',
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
      aria-labelledby="category-modal-title"
      onClick={() => {
        if (!submitting) onClose()
      }}
    >
      <div
        ref={panelRef}
        tabIndex={-1}
        className="modal-panel"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <h2 id="category-modal-title" className="modal-title">
            {isEditing ? 'Ubah Kategori' : 'Tambah Kategori'}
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
          <div className="segmented" role="group" aria-label="Tipe kategori">
            <button
              type="button"
              disabled={submitting || isEditing}
              aria-pressed={type === 'expense'}
              className={`segmented-btn ${type === 'expense' ? 'active' : ''}`}
              onClick={() => setType('expense')}
            >
              Pengeluaran
            </button>
            <button
              type="button"
              disabled={submitting || isEditing}
              aria-pressed={type === 'income'}
              className={`segmented-btn ${type === 'income' ? 'active' : ''}`}
              onClick={() => setType('income')}
            >
              Pemasukan
            </button>
          </div>

          <label className="field">
            <span className="field-label">Nama kategori</span>
            <input
              type="text"
              className="input"
              maxLength={50}
              placeholder="Contoh: Kopi, Freelance, Olahraga"
              value={name}
              disabled={submitting}
              onChange={(e) => setName(e.target.value)}
              autoFocus
            />
          </label>

          <div className="field">
            <span className="field-label">Ikon</span>
            <div className="chip-row" style={{ maxHeight: 150, overflowY: 'auto' }}>
              {CATEGORY_ICON_OPTIONS.map((opt) => {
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
                    <Icon size={14} aria-hidden="true" />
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
                : 'Tambah Kategori'}
          </button>
        </form>
      </div>
    </div>
  )
}
