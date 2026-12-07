import { doc, getDoc, getDocs, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore'
import { sanitizeHexColor } from '../lib/iconMap'
import {
  DompetkuError,
  type Category,
  type CategoryInput,
  type CategoryType,
} from '../types/dompetku'
import { getOrLoadCached, invalidateCachePrefix } from './dataStore'
import {
  categoriesColRef,
  mapCategoryDoc,
  mapFirebaseError,
  requireUserId,
  withTimeout,
} from './firestoreHelpers'
import { ensureUserSeeded, markUserSeeded } from './seeder'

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

export async function fetchAllCategoriesRaw(userId: string): Promise<Category[]> {
  return getOrLoadCached(userId, 'categories:all', async () => {
    let snapshot = await withTimeout(getDocs(categoriesColRef(userId)))
    if (snapshot.empty) {
      await ensureUserSeeded()
      snapshot = await withTimeout(getDocs(categoriesColRef(userId)))
    } else {
      markUserSeeded(userId)
    }

    const items = snapshot.docs.map((snap) => mapCategoryDoc(snap, userId))

    items.sort((a, b) => {
      const archivedCmp = Number(a.isArchived) - Number(b.isArchived)
      if (archivedCmp !== 0) return archivedCmp
      const sortCmp = a.sortOrder - b.sortOrder
      if (sortCmp !== 0) return sortCmp
      return a.name.toLowerCase().localeCompare(b.name.toLowerCase(), 'id-ID')
    })

    return items
  })
}

export async function fetchCategories(includeArchived = false): Promise<Category[]> {
  try {
    const userId = requireUserId()
    const all = await fetchAllCategoriesRaw(userId)
    return includeArchived ? all : all.filter((cat) => !cat.isArchived)
  } catch (error) {
    throw mapFirebaseError(error)
  }
}

export async function createCategory(input: CategoryInput): Promise<Category> {
  try {
    const userId = requireUserId()
    const name = input.name.trim()
    if (!name || name.length > 50) {
      throw new DompetkuError('Nama kategori harus diisi (1 sampai 50 karakter).')
    }

    await ensureUniqueActiveName(userId, name, input.type)
    const safeColor = sanitizeHexColor(input.colorHex, '#475569')
    const safeIcon = input.iconName.slice(0, 40) || 'category'

    const ref = doc(categoriesColRef(userId))
    await setDoc(ref, {
      user_id: userId,
      name,
      type: input.type,
      icon_name: safeIcon,
      color_hex: safeColor,
      sort_order: 0,
      is_default: false,
      is_archived: false,
      created_at: serverTimestamp(),
      updated_at: serverTimestamp(),
    })

    invalidateCachePrefix(userId, 'categories')
    const created = await getDoc(ref)
    return mapCategoryDoc(created, userId)
  } catch (error) {
    throw mapFirebaseError(error)
  }
}

export async function ensureSystemCategory(params: {
  name: string
  type: CategoryType
  iconName: string
  colorHex: string
}): Promise<Category> {
  const userId = requireUserId()
  const existingAll = await fetchAllCategoriesRaw(userId)
  const normalized = params.name.trim().toLowerCase()
  const found = existingAll.find(
    (c) => !c.isArchived && c.type === params.type && c.name.trim().toLowerCase() === normalized,
  )
  if (found) return found

  const archivedMatch = existingAll.find(
    (c) => c.isArchived && c.type === params.type && c.name.trim().toLowerCase() === normalized,
  )
  if (archivedMatch) {
    await setCategoryArchived(archivedMatch.id, false)
    return { ...archivedMatch, isArchived: false }
  }

  return createCategory({
    name: params.name,
    type: params.type,
    iconName: params.iconName,
    colorHex: params.colorHex,
  })
}

export async function updateCategory(id: string, input: CategoryInput): Promise<Category> {
  try {
    const userId = requireUserId()
    const name = input.name.trim()
    if (!name || name.length > 50) {
      throw new DompetkuError('Nama kategori harus diisi (1 sampai 50 karakter).')
    }

    const ref = doc(categoriesColRef(userId), id)
    const snap = await getDoc(ref)
    const data = snap.data()
    if (!snap.exists() || !data) {
      throw new DompetkuError('Kategori tidak ditemukan.')
    }

    const existingType = (data.type as CategoryType) ?? input.type
    const isArchived = Boolean(data.is_archived ?? false)
    if (!isArchived) {
      await ensureUniqueActiveName(userId, name, existingType, id)
    }

    const safeColor = sanitizeHexColor(input.colorHex, '#475569')
    const safeIcon = input.iconName.slice(0, 40) || 'category'

    await updateDoc(ref, {
      name,
      icon_name: safeIcon,
      color_hex: safeColor,
      updated_at: serverTimestamp(),
    })

    invalidateCachePrefix(userId, 'categories')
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
    invalidateCachePrefix(userId, 'categories')
  } catch (error) {
    throw mapFirebaseError(error)
  }
}
