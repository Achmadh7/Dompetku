import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { SidebarGlassVariant, ThemePreference } from '../types/dompetku'

const THEME_STORAGE_KEY = 'dompetku.themePreference'
const SIDEBAR_VARIANT_KEY = 'dompetku.sidebarVariant'
const SIDEBAR_COLLAPSED_KEY = 'dompetku.sidebarCollapsed'

interface ThemeContextValue {
  preference: ThemePreference
  resolvedTheme: 'light' | 'dark'
  setPreference: (pref: ThemePreference) => void
  sidebarVariant: SidebarGlassVariant
  setSidebarVariant: (variant: SidebarGlassVariant) => void
  sidebarCollapsed: boolean
  toggleSidebarCollapsed: () => void
}

const ThemeContext = createContext<ThemeContextValue | undefined>(undefined)

function getSystemTheme(): 'light' | 'dark' {
  if (typeof window === 'undefined') return 'dark'
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [preference, setPreferenceState] = useState<ThemePreference>(() => {
    const saved = localStorage.getItem(THEME_STORAGE_KEY)
    return saved === 'light' || saved === 'dark' || saved === 'system' ? saved : 'dark'
  })

  const [systemTheme, setSystemTheme] = useState<'light' | 'dark'>(getSystemTheme)

  const [sidebarVariant, setSidebarVariantState] = useState<SidebarGlassVariant>(() => {
    const saved = localStorage.getItem(SIDEBAR_VARIANT_KEY)
    return saved === 'minimal' || saved === 'rim' || saved === 'pill' ? saved : 'minimal'
  })

  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    return localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === 'true'
  })

  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    const onChange = () => setSystemTheme(media.matches ? 'dark' : 'light')
    media.addEventListener('change', onChange)
    return () => media.removeEventListener('change', onChange)
  }, [])

  const resolvedTheme = preference === 'system' ? systemTheme : preference

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', resolvedTheme)
  }, [resolvedTheme])

  const setPreference = (pref: ThemePreference) => {
    setPreferenceState(pref)
    localStorage.setItem(THEME_STORAGE_KEY, pref)
  }

  const setSidebarVariant = (variant: SidebarGlassVariant) => {
    setSidebarVariantState(variant)
    localStorage.setItem(SIDEBAR_VARIANT_KEY, variant)
  }

  const toggleSidebarCollapsed = () => {
    setSidebarCollapsed((prev) => {
      const next = !prev
      localStorage.setItem(SIDEBAR_COLLAPSED_KEY, String(next))
      return next
    })
  }

  const value = useMemo(
    () => ({
      preference,
      resolvedTheme,
      setPreference,
      sidebarVariant,
      setSidebarVariant,
      sidebarCollapsed,
      toggleSidebarCollapsed,
    }),
    [preference, resolvedTheme, sidebarVariant, sidebarCollapsed],
  )

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext)
  if (!ctx) throw new Error('useTheme must be used within ThemeProvider')
  return ctx
}
