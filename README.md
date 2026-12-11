<div align="center">

# 💰 Dompetku

### Smart Multi-Wallet Personal Finance Manager

[![Version](https://img.shields.io/badge/version-1.0.0-blue.svg)](https://github.com/yourusername/dompetku/releases)
[![License](https://img.shields.io/badge/license-MIT-green.svg)](LICENSE)
[![Platform](https://img.shields.io/badge/platform-Web%20%7C%20Android-lightgrey.svg)]()
[![Android](https://img.shields.io/badge/Android-8.0%2B-3DDC84.svg?logo=android)]()
[![Firebase](https://img.shields.io/badge/Firebase-11.9-FFCA28.svg?logo=firebase)]()
[![React](https://img.shields.io/badge/React-19.1-61DAFB.svg?logo=react)]()
[![TypeScript](https://img.shields.io/badge/TypeScript-5.8-3178C6.svg?logo=typescript)]()

**[Features](#-features)** • **[Demo](#-demo)** • **[Tech Stack](#-tech-stack)** • **[Getting Started](#-getting-started)** • **[Architecture](#-architecture)** • **[Contributing](#-contributing)**

---

</div>

## 📖 Overview

**Dompetku** is a comprehensive personal finance management application designed for the Indonesian market. Track your income, expenses, bills, installments, and savings goals across multiple wallets—all with offline support, real-time sync, and powerful analytics.

Built as a Progressive Web App (PWA) with native Android support, Dompetku offers:
- 🏦 **Multi-wallet management** - Cash, bank accounts, e-wallets, savings, and more
- 📊 **Smart budgeting** - Set category limits with real-time tracking and warnings
- 📱 **Cross-platform** - Seamless experience on web and Android
- 🔒 **Secure & private** - Firebase Authentication with optional PIN lock
- ✈️ **Offline-first** - Continue working without internet, auto-sync when back online
- 📈 **Rich analytics** - Visual insights with interactive charts and Excel exports

### Quick Links

- 📱 **Android APK**: `dompetku-v1.0.0-release.apk` (API 26+, package: `id.dompetku.dompetku`)
- 📚 **Architecture Docs**: [English](docs/ARCHITECTURE.md) · [Bahasa Indonesia](docs/arsitektur.md)
- 📝 **Changelog**: [CHANGELOG.md](CHANGELOG.md)
- 🌏 **Default Timezone**: Asia/Jakarta (WIB) with per-user timezone support

---

## 📑 Table of Contents

- [📖 Overview](#-overview)
- [✨ Features](#-features)
- [🎬 Demo](#-demo)
- [🛠 Tech Stack](#-tech-stack)
- [🚀 Getting Started](#-getting-started)
- [🏗 Architecture](#-architecture)
- [🔐 Data & Privacy](#-data--privacy)
- [💡 FAQ](#-faq)
- [🤝 Contributing](#-contributing)
- [📄 License](#-license)

---

## ✨ Features

### 🏠 Dashboard and transactions

- **Comprehensive Dashboard** (`/beranda`) 
  - Total balance with privacy curtain toggle
  - Primary wallet summary with soft-tinted quick actions
  - Four KPI cards: Income, Expense, Net Surplus/Deficit, Safe Daily Spend
  - 6-month side-by-side cashflow chart with full Rupiah labels
  - Budget status overview
  - Upcoming bills and installments tracker
  - Daily transaction history with search and type filters

- **Smart Transaction Forms**
  - Separate forms for income (**Catat Pemasukan**) and expenses (**Catat Pengeluaran**)
  - Automatic Rupiah formatting
  - Indonesian keyword auto-categorization
  - Live budget impact warnings
  - Duplicate detection
  - Offline queuing via IndexedDB (`dompetku_outbox_v1`)

### 💼 Wallets, Bills, Installments & Goals

- **Multi-Wallet Management** (`/dompet`)
  - Support for `cash`, `bank`, `ewallet`, `savings`, and `other` account types
  - Archive and restore functionality
  - Multi-currency support (default: IDR)
  - First sign-in creates a starter `Tunai` wallet

- **Recurring Bills** (`/dompet?tab=tagihan`)
  - Track monthly recurring bills
  - Monthly calendar day picker for due dates
  - Payment tracking and history
  - Device and PWA reminder schedules
  - Dashboard integration for upcoming obligations

- **Installment Plans** (`/dompet?tab=cicilan`)
  - Multi-period installment tracking
  - Support for weekly or monthly payment schedules
  - Separate from recurring bills for clarity

- **Savings Goals** (`/dompet?tab=target`)
  - Link goals to specific wallets
  - Progress bars and visual tracking
  - Target dates with estimated monthly saving requirements

### 📊 Budgets, Analytics & Reports

- **Budget Management** (`/anggaran`)
  - Set monthly spending limits per expense category
  - Real-time usage tracking
  - Daily safe-to-spend calculations
  - Warning alerts when approaching or exceeding limits

- **Analytics Dashboard** (`/analitik`)
  - 4 monthly KPI cards
  - Category-level expense comparison vs. previous month
  - Interactive income/expense proportion donuts
  - Full Rupiah labels with transaction drilldown

- **Excel Export** (`/laporan`)
  - Multi-sheet styled `.xlsx` reports:
    - **Ringkasan** (Summary)
    - **Transaksi** (Transactions)
    - **Dompet & Target** (Wallets & Goals)
    - **Anggaran & Kewajiban** (Budgets & Obligations)
  - Date presets and custom ranges
  - Wallet and type filters
  - Formula-injection sanitization

- **Category Management** (`/pengaturan/kategori`)
  - 13 default categories (7 expense, 6 income) on first sign-in
  - Create, edit, archive, and restore custom categories

### 🔐 Security & Authentication

- **Multiple Sign-In Methods** (`/login`)
  - Email/Password authentication
  - Google Sign-In with Credential Manager on Android
  - Google Identity Services on web (popup or redirect)
  - Responsive welcome screen (Botanical/Cerulean Arch design)

- **Local PIN Protection** (`AppLockGate`)
  - PBKDF2-HMAC-SHA256 encryption (100,000 iterations)
  - Random 16-byte salt with constant-time verification
  - Exponential lockout after 5 failed attempts
  - Auto-lock after idle or background timeout

- **Smart Notifications**
  - In-app toast alerts (`ToastHost`)
  - Native Android scheduled notifications
  - PWA background reminder checks via Service Worker
  - IndexedDB-powered notification queue

- **Privacy-First Settings** (`/pengaturan`)
  - Sticky left navigation rail
  - Inline panels for reminders, PIN security, device info
  - Full data reset option
  - Permanent account deletion (with verification)

---

## 🎬 Demo

> **Note**: Screenshots and demo GIFs coming soon!

### Key Screens

- 🏠 Dashboard with KPI cards and cashflow chart
- 💳 Multi-wallet management interface
- 📊 Analytics with interactive charts
- 📱 Mobile-responsive design
- 🔒 PIN lock screen

---

## 🛠 Tech Stack

### Core Technologies

| Category | Stack |
| --- | --- |
| **Frontend Framework** | React 19.1 • TypeScript 5.8 • React Router 7.6 |
| **UI & Icons** | Lucide React 1.87 • Custom Aegean Cerulean design system |
| **Build & Dev Tools** | Vite 8.4 • Vitest 5.1 • Testing Library |
| **Backend & Cloud** | Firebase 11.9 (Auth, Firestore, App Check, Hosting) |
| **Mobile Platform** | Capacitor 9.1 • Android SDK (API 26-37) |
| **Data & Storage** | Cloud Firestore • IndexedDB • PWA Service Worker |
| **Reports & Export** | write-excel-file 4.1 (universal-single-thread) |
| **Authentication** | Firebase Auth • Google Sign-In • Local PIN (PBKDF2) |

### Design System

- **Visual Theme**: Aegean Cerulean light-mode design (`src/styles/tokens.css`)
- **Brand Colors**: 
  - Income: `#047857` (Emerald)
  - Expense: `#DC2626` (Red)
- **Logo**: Pocket Coin Seal brand mark (`BrandLogo` + `public/logo.svg`)

### Performance Optimizations

- ⚡ **3-chunk lazy loading**: Separate bundles for `AuthenticatedShell`, Firebase SDK, and native plugins
- 🗄️ **5-minute memory cache** via `dataStore.ts`
- 💾 **Firestore persistent local cache** for offline access
- 📦 **IndexedDB outbox queue** (`dompetku_outbox_v1`) for offline writes
- 🔄 **Route preloading** via `routePreload.ts`
- 🌐 **PWA Service Worker** (`public/sw.js`) for background sync

### Android Build Configuration

| Component | Version/Value |
| --- | --- |
| **Android Gradle Plugin** | 9.4.1 |
| **Gradle** | 9.8.2 |
| **Google Services** | 4.5.0 |
| **Compile SDK** | 37 |
| **Target SDK** | 37 |
| **Min SDK** | 26 (Android 8.0+) |
| **Java** | 21 (Temurin) |
| **Package ID** | `id.dompetku.dompetku` |

### Testing & CI

- ✅ **Unit Tests**: Vitest + Testing Library + jsdom
  - 19 test files
  - 104 test cases
- 🔒 **Security Audits**: `npm audit` in CI pipeline
- 🤖 **CI/CD**: GitHub Actions (`android-apk.yml`)
- 📦 **Build Variants**: Debug (unsigned) and Release (signed)

---

## 🚀 Getting Started

### Prerequisites

Before you begin, ensure you have the following installed:

- **Node.js** 18+ and npm
- **Git** for version control
- **Firebase CLI** (`npm install -g firebase-tools`)
- **Android Studio** (for Android development)
- **Java 21** (Temurin recommended)

### Installation

1. **Clone the repository**
   ```bash
   git clone https://github.com/yourusername/dompetku.git
   cd dompetku
   ```

2. **Install dependencies**
   ```bash
   npm install
   ```
### Development

#### Web Development

```bash
# Start development server (http://localhost:8080)
npm run dev

# Type checking
npm run typecheck

# Run tests
npm test

# Run tests in watch mode
npm run test:watch

# Build for production
npm run build

# Preview production build
npm run preview
```

#### Android Development

```bash
# Sync web assets to Android
npm run cap:sync

# Open in Android Studio
npx cap open android
```

Then build and run from Android Studio, or use:

```bash
# Build debug APK
cd android
./gradlew assembleDebug

# Build release APK (requires keystore)
./gradlew assembleRelease
```

### Project Structure

```
dompetku/
├── android/              # Capacitor Android project
├── docs/                 # Architecture documentation
├── public/               # Static assets
│   ├── sw.js            # PWA Service Worker
│   └── logo.svg         # Brand logo
├── src/
│   ├── components/      # React components
│   ├── lib/             # Utilities and Firebase config
│   ├── styles/          # CSS tokens and global styles
│   └── ...
├── firestore.rules      # Firestore security rules
├── firestore.indexes.json
├── capacitor.config.ts  # Capacitor configuration
├── vite.config.ts       # Vite build configuration
└── package.json
```

---

## 🏗 Architecture

Dompetku follows a modern, offline-first architecture with Firebase backend and IndexedDB for local persistence.

### High-Level Overview

```
┌─────────────────┐
│   React SPA     │
│  (Vite + TS)    │
└────────┬────────┘
         │
    ┌────┴────┐
    │         │
┌───▼───┐ ┌──▼─────────┐
│ Local │ │  Firebase  │
│Storage│ │  Firestore │
└───────┘ └────────────┘
    │
┌───▼─────────────┐
│   IndexedDB     │
│  (Outbox Queue) │
└─────────────────┘
```

### Key Architectural Patterns

- **Offline-First**: All writes queued in IndexedDB, synced when online
- **Security-First**: Firestore rules enforce owner-only access
- **Performance-First**: Lazy loading, route preloading, persistent cache
- **Privacy-First**: Local PIN lock, no external data sharing

For detailed architecture documentation, see:
- 📘 [ARCHITECTURE.md](docs/ARCHITECTURE.md) (English)
- 📗 [arsitektur.md](docs/arsitektur.md) (Bahasa Indonesia)

---

## 🔐 Data & Privacy

### Your Data, Your Control

Dompetku is designed with privacy as a core principle:

#### 🔒 Data Storage & Access

- **User Data Location**: All personal data (wallets, categories, transactions, budgets, bills, installments, goals) is stored in **your Firebase project** under `users/{uid}`
- **Access Control**: Firestore security rules ([`firestore.rules`](firestore.rules)) enforce owner-only read/write access
- **No Repository Secrets**: No personal data, API keys, or keystore secrets are stored in this repository
- **Local Caching**: Supported browsers cache Firestore collections locally alongside the `dompetku_outbox_v1` offline queue

#### 🛡️ Security Measures

- **Authentication**: Firebase Authentication with Email/Password and Google Sign-In
- **Local Protection**: Optional PIN lock with PBKDF2-HMAC-SHA256 encryption (100k iterations)
- **Content Security**: 
  - `Content-Security-Policy` header
  - `X-Frame-Options: DENY`
  - `Cross-Origin-Opener-Policy: same-origin-allow-popups`
  - `Strict-Transport-Security`
  - `X-Content-Type-Options: nosniff`
  - `Referrer-Policy`
  - `Permissions-Policy`

#### 🗑️ Data Management

- **Sign Out**: Automatically clears local caches, outbox entries, reminder schedules, and runs `wipeFirestoreLocalPersistence()`
- **Data Reset**: Full user data reset available in Settings (`/pengaturan`)
- **Account Deletion**: Permanent account deletion with verification (removes all user data from Firestore)

#### 📡 Offline & Sync

- **Offline Queue**: Writes stored in browser IndexedDB (`dompetku_outbox_v1`)
- **Auto Sync**: Automatically syncs to Firestore when connectivity returns
- **Persistent Cache**: Firestore maintains local cache for offline access

---

## 💡 FAQ

<details>
<summary><strong>What happens when I record a transaction offline?</strong></summary>

The write is stored in browser IndexedDB (`dompetku_outbox_v1`) and automatically synced to Firestore once connectivity returns. You'll see a pending indicator until sync completes.
</details>

<details>
<summary><strong>How are bills, installments, and goals organized?</strong></summary>

- **Tagihan** (`/dompet?tab=tagihan`): Recurring monthly obligations (rent, subscriptions, utilities)
- **Cicilan** (`/dompet?tab=cicilan`): Multi-period payoff plans (loans, payment plans)
- **Target** (`/dompet?tab=target`): Savings goals linked to specific wallets
</details>

<details>
<summary><strong>Which GitHub secrets are required for CI/CD Release APKs?</strong></summary>

Manual `workflow_dispatch` runs of `build-release` on the `main` branch require four repository secrets:
- `ANDROID_KEYSTORE_BASE64`: Base64-encoded keystore file
- `ANDROID_KEY_ALIAS`: Keystore key alias
- `ANDROID_KEY_PASSWORD`: Key password
- `ANDROID_STORE_PASSWORD`: Keystore password

The `build-debug` workflow builds unsigned debug APKs without requiring secrets.
</details>

<details>
<summary><strong>Does local development require an .env file?</strong></summary>

No. [`src/lib/firebase.ts`](src/lib/firebase.ts) uses hardcoded Firebase config by default and only reads optional `VITE_*` environment variables when you want to override the defaults.
</details>

<details>
<summary><strong>Can I use this for my own project?</strong></summary>

Absolutely! Dompetku is released under the MIT License. Fork it, customize it, and deploy to your own Firebase project. See [Getting Started](#-getting-started) for setup instructions.
</details>

<details>
<summary><strong>What languages are supported?</strong></summary>

Currently, the UI is in **Bahasa Indonesia** with plans for multi-language support in future versions. The codebase and documentation are in English.
</details>

<details>
<summary><strong>How do I report bugs or request features?</strong></summary>

Please open an issue on GitHub with:
- Bug reports: Steps to reproduce, expected vs actual behavior, screenshots if applicable
- Feature requests: Use case, proposed solution, and any relevant examples
</details>

---

## 🤝 Contributing

Contributions are welcome! Whether it's bug fixes, new features, documentation improvements, or translations, your help is appreciated.

### How to Contribute

1. **Fork the repository**
2. **Create a feature branch** (`git checkout -b feature/amazing-feature`)
3. **Make your changes**
   - Follow existing code style and conventions
   - Add tests for new features
   - Update documentation as needed
4. **Run tests** (`npm test`)
5. **Commit your changes** (`git commit -m 'Add amazing feature'`)
6. **Push to your branch** (`git push origin feature/amazing-feature`)
7. **Open a Pull Request**

### Development Guidelines

- Write clean, maintainable TypeScript code
- Follow React best practices and hooks patterns
- Ensure all tests pass before submitting PR
- Keep commits atomic and well-described
- Update README and docs for significant changes

### Areas for Contribution

- 🌐 **i18n**: Multi-language support
- 📱 **iOS Support**: Capacitor iOS implementation
- 🎨 **Themes**: Dark mode and custom color schemes
- 📊 **Analytics**: Additional chart types and insights
- 🔔 **Notifications**: Enhanced reminder features
- 🧪 **Testing**: Increase test coverage
- 📚 **Documentation**: Tutorials, guides, and examples

---

## 🙏 Acknowledgments

- **Firebase** for the robust backend infrastructure
- **React** and **Vite** teams for excellent developer experience
- **Capacitor** for seamless native integration
- **Lucide** for beautiful, consistent icons
- The open-source community for inspiration and tools

---

## 📄 License

This project is licensed under the **MIT License** - see the [LICENSE](LICENSE) file for details.

```
MIT License

Copyright (c) 2026 Achmad Hidayaullah

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT.
```

---

<div align="center">

**[⬆ Back to Top](#-dompetku)**

Made with ❤️ by [Achmad Hidayaullah](https://github.com/yourusername)

If you find this project useful, please consider giving it a ⭐!

</div>
