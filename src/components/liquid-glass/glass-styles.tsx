import { useEffect } from 'react'
import { TEMPO_CSS } from './engine'

const STYLE_ID = 'dompetku-liquid-glass-keyframes'

const GLASS_KEYFRAMES_CSS = `
${TEMPO_CSS}
@keyframes dompetku-glass-spin {
  to { transform: rotate(360deg); }
}
@keyframes dompetku-glass-in {
  from { opacity: 0; transform: translateY(4px); filter: blur(2px); }
  to { opacity: 1; transform: translateY(0); filter: blur(0); }
}
[data-glass-spin] {
  animation: dompetku-glass-spin 720ms linear infinite;
}
[data-glass-in] {
  animation: dompetku-glass-in 220ms cubic-bezier(0.23, 1, 0.32, 1) both;
}
`

let injected = false

export function GlassStyles() {
  useEffect(() => {
    if (injected || typeof document === 'undefined') return
    if (!document.getElementById(STYLE_ID)) {
      const style = document.createElement('style')
      style.id = STYLE_ID
      style.textContent = GLASS_KEYFRAMES_CSS
      document.head.appendChild(style)
    }
    injected = true
  }, [])
  return null
}
