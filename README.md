# Dompetku

> A multi-wallet personal finance app for tracking income, expenses, monthly bills, installments, savings goals, category budgets, and multi-sheet Excel exports across web (PWA) and Android. Authenticated per user via Firebase Authentication and synced to Cloud Firestore with IndexedDB persistence and an offline write outbox.

- Version: 1.0.0 · Android: 8.0+ (API 26), package `id.dompetku.dompetku` (`dompetku-v1.0.0-release.apk`)
- Architecture: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) (English) · [docs/arsitektur.md](docs/arsitektur.md) (Bahasa Indonesia)
- Changelog: [CHANGELOG.md](CHANGELOG.md) · License: [MIT](LICENSE)
- Time zone: `Asia/Jakarta` (WIB) default for period boundaries, with per-user timezone support in Firestore profile

## Contents

- [Features](#features)
- [Tech stack](#tech-stack)
- [Data and privacy](#data-and-privacy)
- [FAQ](#faq)
- [License](#license)

## Features

### Dashboard and transactions

- Dashboard (`/beranda`) shows total balance with a privacy curtain toggle, primary wallet summary, soft-tinted quick actions (`+ Pemasukan` and `- Pengeluaran`), four KPI cards (Income, Expense, Net Surplus/Deficit, Safe Daily Spend), a 6-month side-by-side cashflow chart with full Rupiah labels, budget status, upcoming bills and installments, and daily transaction history grouped by date with search and type filter pills.
- Separate forms for **Catat Pemasukan** and **Catat Pengeluaran** (`TransactionFormModal`) handle Rupiah input formatting, Indonesian keyword auto-categorization, live budget impact warnings on expenses, duplicate detection, edit/delete actions (including archiving-safe edits), and offline queuing via IndexedDB (`dompetku_outbox_v1`). Legacy `transfer` entries remain readable and deletable in history.

### Wallets, bills, installments, and goals

- Dompet (`/dompet`) manages `cash`, `bank`, `ewallet`, `savings`, and `other` accounts with archive and restore toggles; first sign-in seeds a starter `Tunai` wallet in `IDR`.
- Tagihan (`/dompet?tab=tagihan`) tracks recurring monthly bills with a monthly calendar day picker (`DayCalendarPicker`), due dates, and payments, syncing device and PWA reminder schedules and surfacing upcoming obligations on Dashboard.
- Cicilan (`/dompet?tab=cicilan`) tracks multi-period installment plans (`weekly` or `monthly`) separately from recurring bills.
- Target (`/dompet?tab=target`) tracks savings goals linked to wallets with progress bars, target dates, and estimated monthly saving targets.

### Budgets, analytics, Excel export, and categories

- Anggaran (`/anggaran`) sets monthly spending limits per expense category, tracks usage and daily safe-to-spend limits, and warns as spending approaches or exceeds thresholds.
- Analitik (`/analitik`) displays 4 monthly KPI cards, category-level expense comparison against the previous month, and interactive income/expense proportion donuts with full Rupiah labels and transaction drilldown.
- Ekspor Excel (`/laporan`) exports styled multi-sheet `.xlsx` reports (Ringkasan, Transaksi, Dompet & Target, Anggaran & Kewajiban) with date presets, custom ranges, wallet/type filters, and formula-injection sanitization.
- Kelola Kategori (`/pengaturan/kategori`) initializes 13 default categories (7 expense, 6 income) on first sign-in and supports creating, editing, and archiving/restoring custom categories.

### Authentication, notifications, and security

- Authentication (`/login`) supports Email/Password and Google Sign-In (`@capgo/capacitor-social-login` using `style: 'standard'` Credential Manager on Android so all device Google accounts are selectable; Google Identity Services, popup, or guarded redirect on web). Mobile viewports render the Botanical/Cerulean Arch welcome screen, while desktop viewports render a single-layer sliding curtain card.
- Local PIN lock (`AppLockGate`) protects the authenticated workspace using PBKDF2-HMAC-SHA256 (100,000 iterations, random 16-byte salt, constant-time verification, exponential lockout after 5 failures, and automatic lock after foreground idle or background timeout).
- Notifications deliver in-app toast alerts (`ToastHost`), native Android scheduled notifications via `@capacitor/local-notifications`, and PWA background reminder checks via Service Worker (`public/sw.js`) and IndexedDB.
- Pengaturan (`/pengaturan`) uses a sticky left navigation rail with inline panels for reminders, PIN security, device/about info (`Tentang Dompetku`), full data reset, and permanent account deletion (all requiring verification).

## Tech stack

| Area | Technology |
| --- | --- |
| Frontend | React 19.1, TypeScript 5.8, React Router 7.6, Lucide React 1.87, Vite 8.4 |
| Visual system | Aegean Cerulean light-mode CSS tokens (`src/styles/tokens.css`), locked diagram colors (`#047857` income / `#DC2626` expense), Pocket Coin Seal brand mark (`BrandLogo` + `public/logo.svg`) |
| Performance and caching | 3-chunk `/login` boot split (`AuthenticatedShell`, Firebase SDK, and native social plugin lazy-loaded), `routePreload.ts`, 5-minute memory cache (`dataStore.ts`), Firestore `persistentLocalCache`, `dompetku_outbox_v1` IndexedDB queue, and PWA Service Worker (`public/sw.js`) |
| Cloud backend | Firebase 11.9 (Authentication, Cloud Firestore, App Check, Firebase Hosting) |
| Reports | `write-excel-file` 4.1 (`universal-single-thread`) |
| Android wrapper | Capacitor 9.1 (`@capacitor/android`), `@capacitor/local-notifications` 9.0, `@capgo/capacitor-social-login` 9.0 |
| Android build | AGP 9.4.1, Gradle 9.8.2, Google Services 4.5.0, `compileSdk` 37, `targetSdk` 37, `minSdk` 26, Java 21 (Temurin) |
| CI and testing | GitHub Actions (`android-apk.yml`), Vitest 5.1 + Testing Library + jsdom (19 test files, 104 tests), `npm audit` |

## Data and privacy

- User data (wallets, categories, transactions, budgets, monthly aggregates, bills, installments, and goals) lives in your Firebase project under `users/{uid}` and is protected by owner-only checks in [`firestore.rules`](firestore.rules). No personal data or keystore secrets reside in this repository.
- On supported browsers, Firestore caches collections locally alongside the `dompetku_outbox_v1` offline write queue; signing out clears local caches, outbox entries, reminder schedules, and runs `wipeFirestoreLocalPersistence()`.
- Full user data reset and permanent account deletion are available in Pengaturan (`/pengaturan`) after re-authentication.
- Firebase Hosting and the production HTML bundle enforce `Content-Security-Policy` alongside `X-Frame-Options: DENY`, `Cross-Origin-Opener-Policy: same-origin-allow-popups`, `Strict-Transport-Security`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, and `Permissions-Policy`.

## FAQ

- What happens when I record a transaction offline? The write is stored in browser IndexedDB (`dompetku_outbox_v1`) and synced to Firestore once connectivity returns.
- How are bills, installments, and goals organized? Recurring monthly obligations go in Tagihan (`/dompet?tab=tagihan`), multi-period payoff plans go in Cicilan (`/dompet?tab=cicilan`), and savings targets go in Target (`/dompet?tab=target`).
- Which GitHub secrets does CI require for Release APKs? Manual `workflow_dispatch` runs of `build-release` on `main` require four repository secrets (`ANDROID_KEYSTORE_BASE64`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`, `ANDROID_STORE_PASSWORD`); `build-debug` builds unsigned debug APKs without secrets.
- Does local development require an `.env` file? No. [`src/lib/firebase.ts`](src/lib/firebase.ts) defaults to the configured project settings and reads optional `VITE_*` variables only when overridden.

## License

Released under the [MIT License](LICENSE). Copyright (c) 2026 Achmad Hidayaullah.
