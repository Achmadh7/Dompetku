import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

const PRODUCTION_META_CSP = [
  "default-src 'self'",
  "script-src 'self' https://accounts.google.com/gsi/client https://apis.google.com https://www.gstatic.com/recaptcha/ https://www.google.com/recaptcha/ https://www.recaptcha.net",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://accounts.google.com/gsi/style",
  "font-src 'self' https://fonts.gstatic.com data:",
  "img-src 'self' data: https://lh3.googleusercontent.com https://*.googleusercontent.com",
  "connect-src 'self' https://firestore.googleapis.com https://identitytoolkit.googleapis.com https://securetoken.googleapis.com https://firebaseappcheck.googleapis.com https://firebaseinstallations.googleapis.com https://www.googleapis.com https://dompetku-12ce8.firebaseapp.com https://dompetkuu.firebaseapp.com https://accounts.google.com https://www.google.com/recaptcha/ https://www.recaptcha.net",
  "frame-src 'self' https://accounts.google.com https://dompetku-12ce8.firebaseapp.com https://dompetkuu.firebaseapp.com https://www.google.com/recaptcha/ https://www.recaptcha.net",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join('; ')

export default defineConfig({
  plugins: [
    react(),
    {
      name: 'inject-production-csp-meta',
      apply: 'build',
      transformIndexHtml(html) {
        const metaTag = `    <meta http-equiv="Content-Security-Policy" content="${PRODUCTION_META_CSP}" />\n`
        return html.replace('  </head>', `${metaTag}  </head>`)
      },
    },
  ],
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          const normalizedId = id.replace(/\\/g, '/')
          if (
            normalizedId.includes('/node_modules/react/') ||
            normalizedId.includes('/node_modules/react-dom/') ||
            normalizedId.includes('/node_modules/react-router')
          ) {
            return 'react-vendor'
          }
          if (
            normalizedId.includes('/node_modules/firebase/') ||
            normalizedId.includes('/node_modules/@firebase/')
          ) {
            return 'firebase'
          }
        },
      },
    },
  },
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    css: true,
  },
})
