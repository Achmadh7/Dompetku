import { doc, getDoc, getDocs, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore'
import {
  DompetkuError,
  type Category,
  type CategoryInput,
  type CategoryType,
} from '../types/dompetku'
import {
  categoriesColRef,
  mapCategoryDoc,
  mapFirebaseError,
  requireUserId,
  withTimeout,
} from './firestoreHelpers'
import { ensureUserSeeded } from './seeder'

async function ensureUniqueActiveName(
  userId: string,
  name: string,
  type: CategoryType,
  excludeId?: string,
): Promise<void> {
  const normalized = name.trim().toLowerCase()
  const snap = await getDocs(categoriesColRef(userId))
  const hasDuplicate = snap.docs.some((docSnap) => {
    if (docSnap.id === excludeId) return false
    const data = docSnap.data()
    const isArchived = Boolean(data.is_archived ?? false)
    const itemType: CategoryType = data.type === 'income' ? 'income' : 'expense'
    const existingName = String(data.name ?? '').trim().toLowerCase()
    return !isArchived && itemType === type && existingName === normalized
  })

  if (hasDuplicate) {
    throw new DompetkuError('Data dengan nama yang sama sudah ada.')
  }
}

export async function fetchCategories(includeArchived = false): Promise<Category[]> {
  try {
    const userId = requireUserId()
    let snapshot = await withTimeout(getDocs(categoriesColRef(userId)))
    if (snapshot.empty) {
      await ensureUserSeeded()
      snapshot = await withTimeout(getDocs(categoriesColRef(userId)))
    }

    const items = snapshot.docs
      .map((snap) => mapCategoryDoc(snap, userId))
      .filter((cat) => includeArchived || !cat.isArchived)

    items.sort((a, b) => {
      const archivedCmp = Number(a.isArchived) - Number(b.isArchived)
      if (archivedCmp !== 0) return archivedCmp
      const sortCmp = a.sortOrder - b.sortOrder
      if (sortCmp !== 0) return sortCmp
      return a.name.toLowerCase().localeCompare(b.name.toLowerCase(), 'id-ID')
    })

    return items
  } catch (error) {
    throw mapFirebaseError(error)
  }
}

export async function createCategory(input: CategoryInput): Promise<Category> {
  try {
    const userId = requireUserId()
    const name = input.name.trim()
    if (!name || name.length > 50) {
      throw new DompetkuError('Nama kategori harus diisi (1–50 karakter).')
    }

    await ensureUniqueActiveName(userId, name, input.type)

    const ref = doc(categoriesColRef(userId))
    await setDoc(ref, {
      user_id: userId,
      name,
      type: input.type,
      icon_name: input.iconName,
      color_hex: input.colorHex,
      sort_order: 0,
      is_default: false,
      is_archived: false,
      created_at: serverTimestamp(),
      updated_at: serverTimestamp(),
    })

    const created = await getDoc(ref)
    return mapCategoryDoc(created, userId)
  } catch (error) {
    throw mapFirebaseError(error)
  }
}

export async function updateCategory(id: string, input: CategoryInput): Promise<Category> {
  try {
    const userId = requireUserId()
    const name = input.name.trim()
    if (!name || name.length > 50) {
      throw new DompetkuError('Nama kategori harus diisi (1–50 karakter).')
    }

    const ref = doc(categoriesColRef(userId), id)
    const snap = await getDoc(ref)
    const data = snap.data()
    if (!snap.exists() || !data) {
      throw new DompetkuError('Kategori tidak ditemukan.')
    }

    const isArchived = Boolean(data.is_archived ?? false)
    if (!isArchived) {
      await ensureUniqueActiveName(userId, name, input.type, id)
    }

    await updateDoc(ref, {
      name,
      type: input.type,
      icon_name: input.iconName,
      color_hex: input.colorHex,
      updated_at: serverTimestamp(),
    })

    const updated = await getDoc(ref)
    return mapCategoryDoc(updated, userId)
  } catch (error) {
    throw mapFirebaseError(error)
  }
}

export async function setCategoryArchived(id: string, isArchived: boolean): Promise<void> {
  try {
    const userId = requireUserId()
    const ref = doc(categoriesColRef(userId), id)
    if (!isArchived) {
      const snap = await getDoc(ref)
      const data = snap.data()
      if (snap.exists() && data) {
        const type: CategoryType = data.type === 'income' ? 'income' : 'expense'
        await ensureUniqueActiveName(userId, String(data.name ?? ''), type, id)
      }
    }

    await updateDoc(ref, {
      is_archived: isArchived,
      updated_at: serverTimestamp(),
    })
  } catch (error) {
    throw mapFirebaseError(error)
  }
}
