import { getIconComponent } from '../lib/iconMap'

interface IconGlyphProps {
  name?: string | null
  size?: number
}

export function IconGlyph({ name, size = 18 }: IconGlyphProps) {
  const Icon = getIconComponent(name)
  return <Icon size={size} strokeWidth={2} aria-hidden="true" />
}
