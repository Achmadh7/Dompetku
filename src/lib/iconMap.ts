import {
  Banknote,
  Bolt,
  Briefcase,
  Car,
  Coffee,
  CreditCard,
  Film,
  Gift,
  GraduationCap,
  HeartPulse,
  Home,
  Landmark,
  MoreHorizontal,
  PiggyBank,
  Plane,
  Receipt,
  ShoppingBag,
  Smartphone,
  Store,
  Tag,
  TrendingUp,
  Utensils,
  Wallet,
  type LucideIcon,
} from 'lucide-react'
import type { WalletType } from '../types/dompetku'

export interface IconOption {
  name: string
  label: string
  icon: LucideIcon
}

export const WALLET_ICON_OPTIONS: IconOption[] = [
  { name: 'payments', label: 'Tunai', icon: Banknote },
  { name: 'account_balance', label: 'Bank', icon: Landmark },
  { name: 'smartphone', label: 'E-Wallet', icon: Smartphone },
  { name: 'savings', label: 'Tabungan', icon: PiggyBank },
  { name: 'account_balance_wallet', label: 'Dompet', icon: Wallet },
  { name: 'credit_card', label: 'Kartu', icon: CreditCard },
]

export const WALLET_TYPE_ICON_MAP: Record<WalletType, string> = {
  cash: 'payments',
  bank: 'account_balance',
  ewallet: 'smartphone',
  savings: 'savings',
  other: 'account_balance_wallet',
}

export const CATEGORY_ICON_OPTIONS: IconOption[] = [
  { name: 'restaurant', label: 'Makan', icon: Utensils },
  { name: 'directions_car', label: 'Transportasi', icon: Car },
  { name: 'shopping_bag', label: 'Belanja', icon: ShoppingBag },
  { name: 'receipt_long', label: 'Tagihan', icon: Receipt },
  { name: 'medical_services', label: 'Kesehatan', icon: HeartPulse },
  { name: 'movie', label: 'Hiburan', icon: Film },
  { name: 'work', label: 'Gaji', icon: Briefcase },
  { name: 'card_giftcard', label: 'Bonus', icon: Gift },
  { name: 'storefront', label: 'Bisnis', icon: Store },
  { name: 'trending_up', label: 'Investasi', icon: TrendingUp },
  { name: 'redeem', label: 'Hadiah', icon: Gift },
  { name: 'home', label: 'Rumah', icon: Home },
  { name: 'school', label: 'Pendidikan', icon: GraduationCap },
  { name: 'coffee', label: 'Kopi', icon: Coffee },
  { name: 'bolt', label: 'Listrik', icon: Bolt },
  { name: 'flight', label: 'Perjalanan', icon: Plane },
  { name: 'more_horiz', label: 'Lainnya', icon: MoreHorizontal },
  { name: 'category', label: 'Umum', icon: Tag },
]

export const COLOR_HEX_PALETTE = [
  '#0F766E',
  '#0284C7',
  '#059669',
  '#D97706',
  '#EA580C',
  '#DC2626',
  '#DB2777',
  '#7C3AED',
  '#475569',
] as const

const ALL_ICONS = [...WALLET_ICON_OPTIONS, ...CATEGORY_ICON_OPTIONS]

export function getIconComponent(name: string | null | undefined): LucideIcon {
  const found = ALL_ICONS.find((opt) => opt.name === name)
  return found?.icon ?? Tag
}

export function sanitizeHexColor(hex: string | null | undefined, fallback = '#0F766E'): string {
  if (!hex) return fallback
  const trimmed = hex.trim()
  return /^#[0-9a-fA-F]{6}$/.test(trimmed) ? trimmed : fallback
}
