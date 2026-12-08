// Theme colors shared by every canvas glass control; light/dark match the hero slider.
export type GlassThemeName = 'light' | 'dark'

export type GlassTokens = {
  /** Page color the glass refracts where nothing is drawn beneath it. */
  surface: string
  track: string
  accent: string
  accentDeep: string
  frostCenter: string
  frostEdge: string
  text: string
  textMuted: string
  well: string
}

export const glassTokens: Record<GlassThemeName, GlassTokens> = {
  light: {
    surface: '#F3F7FA',
    track: '#CBD5E1',
    accent: '#0369A1',
    accentDeep: '#0C4A6E',
    frostCenter: '#FFFFFF',
    frostEdge: '#E2E8F0',
    text: '#0F172A',
    textMuted: '#475569',
    well: 'rgba(15, 23, 42, 0.06)',
  },
  dark: {
    surface: '#17181c',
    track: '#34353b',
    accent: '#3291FF',
    accentDeep: '#02458f',
    frostCenter: '#2a2c31',
    frostEdge: '#1c1d21',
    text: '#f5f5f7',
    textMuted: '#8d8d95',
    well: 'rgba(255, 255, 255, 0.06)',
  },
}

export function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '')
  const n = parseInt(h.length === 3 ? h.replace(/./g, '$&$&') : h.slice(0, 6), 16)
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]
}
