import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'id.dompetku.dompetku',
  appName: 'Dompetku',
  webDir: 'dist',
  server: {
    allowNavigation: [
      'dompetkuu.web.app',
      'dompetkuu.firebaseapp.com',
      'dompetku-12ce8.web.app',
      'dompetku-12ce8.firebaseapp.com',
      'accounts.google.com',
      'apis.google.com',
    ],
  },
  android: {
    allowMixedContent: false,
    webContentsDebuggingEnabled: false,
  },
  plugins: {
    LocalNotifications: {
      iconColor: '#0F766E',
    },
    SocialLogin: {
      providers: {
        google: true,
        facebook: false,
        apple: false,
        twitter: false,
      },
    },
  },
}

export default config
