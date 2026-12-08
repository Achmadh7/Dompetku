import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './styles/tokens.css'
import './styles/global.css'
import './styles/liquid-glass.css'
import { App } from './App'
import { registerPwaServiceWorker } from './lib/pwaSw'

const fontLink = document.getElementById('google-fonts-css') as HTMLLinkElement | null
if (fontLink) {
  fontLink.media = 'all'
}

registerPwaServiceWorker()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
