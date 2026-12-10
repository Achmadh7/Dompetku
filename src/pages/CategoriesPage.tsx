import { Archive, ArchiveRestore, Pencil, Plus } from 'lucide-react'
import { useState } from 'react'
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
import { useSwipeTabs } from '../hooks/useSwipeTabs'
import { sanitizeHexColor } from '../lib/iconMap'
import { fetchCategories, setCategoryArchived } from '../services/categoryService'
import { showToast } from '../services/toastService'
import {
  DompetkuError,
  type Category,
  type CategoryType,
} from '../types/dompetku'

const CATEGORY_TAB_ORDER: readonly CategoryType[] = ['expense', 'income']

export function CategoriesPage() {
  const { refreshNonce, triggerRefresh } = useDompetku()
  const isOnline = useOnlineStatus()

  const [activeType, setActiveType] = useState<CategoryType>('expense')
  const { ref: tabSwipeRef, motionRef: tabMotionRef } = useSwipeTabs({
    items: CATEGORY_TAB_ORDER,
    activeItem: activeType,
    onChange: setActiveType,
    edgePassthrough: true,
  })
  const [includeArchived, setIncludeArchived] = useState(false)
  const [modalOpen, setModalOpen] = useState(false)
  const [editingCategory, setEditingCategory] = useState<Category | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)

  const categoriesState = useAsyncData(
    () => fetchCategories(includeArchived),
    [includeArchived, refreshNonce],
    includeArchived ? 'categories:all' : 'categories:active',
  )

  const filteredCategories = (categoriesState.data ?? []).filter((c) => c.type === activeType)

  const applyArchiveToggle = async (
    cat: Category,
    targetArchived: boolean,
    isUndo = false,
  ) => {
    if (!isOnline) {
      const msg = 'Sambungkan internet untuk mengubah status kategori.'
      setActionError(msg)
      showToast({ tone: 'error', title: 'Gagal mengubah status kategori', description: msg })
      return
    }
    setBusyId(cat.id)
    setActionError(null)
    try {
      await setCategoryArchived(cat.id, targetArchived)
      triggerRefresh()
      if (isUndo) {
        showToast({
          tone: 'success',
          title: targetArchived
            ? `Kategori ${cat.name} diarsipkan kembali`
            : `Kategori ${cat.name} dipulihkan`,
        })
      } else {
        showToast({
          tone: 'info',
          title: targetArchived
            ? `Kategori ${cat.name} diarsipkan`
            : `Kategori ${cat.name} dipulihkan`,
          description: targetArchived
            ? 'Histori transaksi lama tetap aman tersimpan.'
            : 'Kembali tampil di daftar kategori aktif.',
          durationMs: 5500,
          action: {
            label: 'Urungkan',
            onClick: () => void applyArchiveToggle(cat, !targetArchived, true),
          },
        })
      }
    } catch (err) {
      const msg = err instanceof DompetkuError ? err.message : 'Gagal mengubah status kategori.'
      setActionError(msg)
      showToast({ tone: 'error', title: 'Gagal mengubah status kategori', description: msg })
    } finally {
      setBusyId(null)
    }
  }

  const handleToggleArchive = (cat: Category) => applyArchiveToggle(cat, !cat.isArchived, false)

  return (
    <div ref={tabSwipeRef} className="stack-col">
      <section className="glass-card card-pad strip-bar auth-stagger-1" aria-label="Kontrol kategori">
        <div className="segmented segmented-inline">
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

        <div className="strip-actions">
          <button
            type="button"
            className={`chip-btn ${includeArchived ? 'active' : ''}`}
            onClick={() => setIncludeArchived((v) => !v)}
          >
            {includeArchived ? 'Menampilkan terarsip' : 'Tampilkan kategori terarsip'}
          </button>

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
      </section>

      {actionError && (
        <div className="error-box" role="alert">
          {actionError}
        </div>
      )}

      <div ref={tabMotionRef} className="stack-col">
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
          <section className="categories-grid cascade-list" aria-label="Daftar kategori">
            {filteredCategories.map((cat) => {
              const color = sanitizeHexColor(cat.colorHex)
              return (
                <div
                  key={cat.id}
                  className={`glass-card category-card${cat.isArchived ? ' is-archived' : ''}`}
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
                    <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
                      <strong style={{ fontSize: 14, overflowWrap: 'anywhere' }}>{cat.name}</strong>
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
      </div>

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
