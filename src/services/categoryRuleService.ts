import {
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  serverTimestamp,
  setDoc,
} from 'firebase/firestore'
import {
  DompetkuError,
  type Category,
  type CategoryKeywordRule,
  type CategoryType,
} from '../types/dompetku'
import { getOrLoadCached, invalidateCachePrefix } from './dataStore'
import {
  categoryRulesColRef,
  mapCategoryRuleDoc,
  mapFirebaseError,
  requireUserId,
  withTimeout,
} from './firestoreHelpers'

const DEFAULT_KEYWORD_CATEGORY_HINTS: ReadonlyArray<{
  type: CategoryType
  categoryNamePattern: RegExp
  keywords: readonly string[]
}> = [
  {
    type: 'expense',
    categoryNamePattern: /makan|minum|food/i,
    keywords: [
      'gofood',
      'grabfood',
      'shopeefood',
      'kopi',
      'coffee',
      'starbucks',
      'kenangan',
      'fore',
      'warteg',
      'padang',
      'makan',
      'sarapan',
      'lunch',
      'dinner',
      'resto',
      'kafe',
      'cafe',
      'bakso',
      'mie',
      'ayam',
      'mcd',
      'kfc',
      'hokben',
    ],
  },
  {
    type: 'expense',
    categoryNamePattern: /transport/i,
    keywords: [
      'gojek',
      'goride',
      'gocar',
      'grab',
      'maxim',
      'bensin',
      'pertamina',
      'shell',
      'spbu',
      'parkir',
      'tol',
      'e-toll',
      'mrt',
      'krl',
      'commuter',
      'transjakarta',
      'kereta',
      'kai',
      'ojol',
    ],
  },
  {
    type: 'expense',
    categoryNamePattern: /tagihan|utilitas|bill/i,
    keywords: [
      'pln',
      'listrik',
      'token',
      'pdam',
      'air',
      'indihome',
      'biznet',
      'firstmedia',
      'wifi',
      'internet',
      'telkomsel',
      'indosat',
      'xl',
      'pulsa',
      'paket data',
      'bpjs',
      'kos',
      'sewa',
      'cicilan',
    ],
  },
  {
    type: 'expense',
    categoryNamePattern: /belanja|shop/i,
    keywords: [
      'tokopedia',
      'shopee',
      'lazada',
      'blibli',
      'indomaret',
      'alfamart',
      'alfamidi',
      'superindo',
      'hypermart',
      'uniqlo',
      'minimarket',
      'supermarket',
      'belanja',
    ],
  },
  {
    type: 'expense',
    categoryNamePattern: /kesehatan|health/i,
    keywords: [
      'apotek',
      'kimia farma',
      'k24',
      'halodoc',
      'dokter',
      'rumah sakit',
      'klinik',
      'obat',
      'vitamin',
      'lab',
    ],
  },
  {
    type: 'expense',
    categoryNamePattern: /hiburan|entertain/i,
    keywords: [
      'netflix',
      'spotify',
      'youtube',
      'disney',
      'bioskop',
      'xxi',
      'cgv',
      'cinema',
      'steam',
      'game',
      'konser',
      'tiket',
    ],
  },
  {
    type: 'income',
    categoryNamePattern: /gaji|salary/i,
    keywords: ['gaji', 'payroll', 'salary', 'honor'],
  },
  {
    type: 'income',
    categoryNamePattern: /bonus|thr/i,
    keywords: ['bonus', 'thr', 'insentif', 'komisi'],
  },
  {
    type: 'income',
    categoryNamePattern: /invest/i,
    keywords: ['dividen', 'kupon', 'bunga', 'reksadana', 'saham', 'deposito', 'bibit', 'stockbit'],
  },
  {
    type: 'income',
    categoryNamePattern: /bisnis|sampingan|freelance/i,
    keywords: ['invoice', 'client', 'proyek', 'project', 'freelance', 'penjualan', 'omzet'],
  },
]

/**
 * Pure local auto-categorization engine. Checks user-defined rules first (sorted by priority),
 * then falls back to built-in Indonesian merchant/keyword heuristics.
 */
export function suggestCategoryForNote(params: {
  note: string
  type: CategoryType
  categories: Category[]
  customRules?: CategoryKeywordRule[]
}): Category | null {
  const normalized = params.note.trim().toLowerCase()
  if (normalized.length < 2) return null

  const activeCategories = params.categories.filter((c) => !c.isArchived && c.type === params.type)
  if (activeCategories.length === 0) return null

  // 1. User-defined custom rules (highest priority first)
  const customRules = [...(params.customRules ?? [])]
    .filter((r) => r.type === params.type && r.keyword.trim().length >= 2)
    .sort((a, b) => b.priority - a.priority)

  for (const rule of customRules) {
    if (normalized.includes(rule.keyword.trim().toLowerCase())) {
      const cat = activeCategories.find((c) => c.id === rule.categoryId)
      if (cat) return cat
    }
  }

  // 2. Built-in Indonesian keyword heuristics
  for (const hint of DEFAULT_KEYWORD_CATEGORY_HINTS) {
    if (hint.type !== params.type) continue
    const matchedKeyword = hint.keywords.some((kw) => normalized.includes(kw))
    if (!matchedKeyword) continue

    const cat = activeCategories.find((c) => hint.categoryNamePattern.test(c.name))
    if (cat) return cat
  }

  return null
}

export async function fetchCategoryRules(): Promise<CategoryKeywordRule[]> {
  try {
    const userId = requireUserId()
    return getOrLoadCached(userId, 'category_rules', async () => {
      const snap = await withTimeout(getDocs(categoryRulesColRef(userId)))
      return snap.docs
        .map((d) => mapCategoryRuleDoc(d, userId))
        .sort((a, b) => b.priority - a.priority)
    })
  } catch (error) {
    throw mapFirebaseError(error)
  }
}

export async function createCategoryRule(params: {
  keyword: string
  type: CategoryType
  categoryId: string
  priority?: number
}): Promise<CategoryKeywordRule> {
  try {
    const userId = requireUserId()
    const keyword = params.keyword.trim().toLowerCase()
    if (keyword.length < 2 || keyword.length > 60) {
      throw new DompetkuError('Kata kunci harus 2–60 karakter.')
    }

    const ref = doc(categoryRulesColRef(userId))
    await withTimeout(
      setDoc(ref, {
        user_id: userId,
        keyword,
        type: params.type,
        category_id: params.categoryId,
        priority: Math.max(0, Math.min(1000, Math.round(params.priority ?? 10))),
        created_at: serverTimestamp(),
        updated_at: serverTimestamp(),
      }),
    )

    invalidateCachePrefix(userId, 'category_rules')
    const saved = await withTimeout(getDoc(ref))
    return mapCategoryRuleDoc(saved, userId)
  } catch (error) {
    throw mapFirebaseError(error)
  }
}

export async function deleteCategoryRule(id: string): Promise<void> {
  try {
    const userId = requireUserId()
    await withTimeout(deleteDoc(doc(categoryRulesColRef(userId), id)))
    invalidateCachePrefix(userId, 'category_rules')
  } catch (error) {
    throw mapFirebaseError(error)
  }
}
