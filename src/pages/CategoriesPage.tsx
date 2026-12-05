import { Archive, ArchiveRestore, ArrowLeft, Pencil, Plus } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { CategoryFormModal } from '../components/CategoryFormModal'
import { IconGlyph } from '../components/IconGlyph'
import {
  StateEmptyCard,
  StateErrorCard,
  StateLoadingCard,
} from '../components/StateViews'
import { useAsyncData } from '../hooks/useAsyncData'
import { useDompetku } from '../hooks/useDompetkuData'
import { useOnlineStatus } from '../hooks/useOnlineStatus'
import { sanitizeHexColor } from '../lib/iconMap'
import { fetchCategories, setCategoryArchived } from '../services/categoryService'
import { DompetkuError, type Category, type CategoryType } from '../types/dompetku'

export function CategoriesPage() {
  const { refreshNonce, triggerRefresh } = useDompetku()
  const isOnline = useOnlineStatus()

  const [activeType, setActiveType] = useState<CategoryType>('expense')
  const [includeArchived, setIncludeArchived] = useState(false)
  const [modalOpen, setModalOpen] = useState(false)
  const [editingCategory, setEditingCategory] = useState<Category | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)

  const categoriesState = useAsyncData(
    () => fetchCategories(includeArchived),
    [includeArchived, refreshNonce],
  )

  const filteredCategories = (categoriesState.data ?? []).filter(
    (c) => c.type === activeType,
  )

  const handleToggleArchive = async (cat: Category) => {
    if (!isOnline) {
      setActionError('Sambungkan internet untuk mengubah status kategori.')
      return
    }
    setBusyId(cat.id)
    setActionError(null)
    try {
      await setCategoryArchived(cat.id, !cat.isArchived)
      triggerRefresh()
    } catch (err) {
      setActionError(
        err instanceof DompetkuError ? err.message : 'Gagal mengubah status kategori.',
      )
    } finally {
      setBusyId(null)
    }
  }

  return (
    <div className="content-container narrow">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
        <Link to="/pengaturan" className="btn btn-sm" style={{ textDecoration: 'none' }}>
          <ArrowLeft size={15} aria-hidden="true" />
          Pengaturan
        </Link>
        <button
          type="button"
          className="btn btn-primary btn-sm"
          onClick={() => {
            setEditingCategory(null)
            setModalOpen(true)
          }}
        >
          <Plus size={15} aria-hidden="true" />
          Tambah Kategori
        </button>
      </div>

      <div className="segmented">
        <button
          type="button"
          className={`segmented-btn ${activeType === 'expense' ? 'active' : ''}`}
          onClick={() => setActiveType('expense')}
        >
          Pengeluaran
        </button>
        <button
          type="button"
          className={`segmented-btn ${activeType === 'income' ? 'active' : ''}`}
          onClick={() => setActiveType('income')}
        >
          Pemasukan
        </button>
      </div>

      <div>
        <button
          type="button"
          className={`chip-btn ${includeArchived ? 'active' : ''}`}
          onClick={() => setIncludeArchived((v) => !v)}
        >
          {includeArchived ? 'Menampilkan kategori terarsip' : 'Tampilkan kategori terarsip'}
        </button>
      </div>

      {actionError && (
        <div className="error-box" role="alert">
          {actionError}
        </div>
      )}

      {categoriesState.loading && !categoriesState.data ? (
        <StateLoadingCard message="Memuat daftar kategori..." minHeight={180} />
      ) : categoriesState.error ? (
        <StateErrorCard message={categoriesState.error} onRetry={categoriesState.reload} />
      ) : filteredCategories.length === 0 ? (
        <StateEmptyCard
          title="Belum ada kategori"
          description="Tambahkan kategori baru untuk mengelompokkan transaksi Anda."
        />
      ) : (
        <section className="glass-card" style={{ overflow: 'hidden' }}>
          {filteredCategories.map((cat) => {
            const color = sanitizeHexColor(cat.colorHex)
            return (
              <div
                key={cat.id}
                className="tx-row"
                style={{ cursor: 'default', opacity: cat.isArchived ? 0.65 : 1 }}
              >
                <div
                  className="tx-icon"
                  style={{
                    background: `${color}22`,
                    color,
                  }}
                >
                  <IconGlyph name={cat.iconName} size={17} />
                </div>

                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <strong style={{ fontSize: 14 }}>{cat.name}</strong>
                    {cat.isDefault && <span className="pill-badge">Default</span>}
                    {cat.isArchived && <span className="pill-badge">Diarsipkan</span>}
                  </div>
                </div>

                <div style={{ display: 'flex', gap: 6 }}>
                  <button
                    type="button"
                    className="icon-btn"
                    title="Ubah kategori"
                    aria-label={`Ubah kategori ${cat.name}`}
                    disabled={busyId === cat.id}
                    onClick={() => {
                      setEditingCategory(cat)
                      setModalOpen(true)
                    }}
                  >
                    <Pencil size={15} />
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    title={cat.isArchived ? 'Aktifkan kembali' : 'Arsipkan kategori'}
                    aria-label={
                      cat.isArchived
                        ? `Aktifkan kembali ${cat.name}`
                        : `Arsipkan kategori ${cat.name}`
                    }
                    disabled={busyId === cat.id}
                    onClick={() => handleToggleArchive(cat)}
                  >
                    {cat.isArchived ? <ArchiveRestore size={15} /> : <Archive size={15} />}
                  </button>
                </div>
              </div>
            )
          })}
        </section>
      )}

      <CategoryFormModal
        open={modalOpen}
        existing={editingCategory}
        initialType={activeType}
        onClose={() => {
          setModalOpen(false)
          setEditingCategory(null)
        }}
        onSaved={triggerRefresh}
      />
    </div>
  )
}
