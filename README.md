# Dompetku

> A multi-wallet personal finance app for tracking income, expenses, monthly bills, installments, savings goals, category budgets, and multi-sheet Excel exports across web (PWA) and Android. Authenticated per user via Firebase Authentication and synced to Cloud Firestore with IndexedDB persistence and an offline write outbox.

- **Version:** 2.0.0 · **Live web:** https://dompetkuu.web.app · **Android:** 8.0+ (API 26), package `id.dompetku.dompetku`
- **Time zone:** `Asia/Jakarta` (WIB) default for period boundaries (per-user timezone supported in Firestore profile)

## Contents

- [Features](#features)
- [Tech stack](#tech-stack)
- [Project structure](#project-structure)
- [Data and privacy](#data-and-privacy)
- [FAQ](#faq)

## Features

### Dashboard and transactions

- **Dashboard (`/beranda`)** shows total balance with privacy curtain toggle, primary wallet summary, four KPI cards (Income, Expense, Net Surplus/Deficit, Safe Daily Spend), a 6-month cashflow bar chart, budget status, upcoming bills/installments, and daily transaction history grouped by date with search and mint type filter pills.
- **Transaction modal (`TransactionFormModal`)** records income and expenses with Rupiah input formatting, built-in Indonesian keyword auto-categorization, live budget impact checks, duplicate detection, edit/delete actions (including archiving-safe edits), and offline queuing via IndexedDB (`dompetku_outbox_v1`). Legacy `transfer` entries remain readable and deletable in history.

### Wallets, bills, installments, and goals

- **Dompet (`/dompet`)** manages `cash`, `bank`, `ewallet`, `savings`, and `other` accounts with archive and restore toggles; first login seeds a starter `Tunai` wallet in `IDR`.
- **Tagihan (`/dompet?tab=tagihan`)** tracks recurring monthly bills, due dates, and payments, syncing device and PWA reminder schedules and surfacing upcoming obligations on Dashboard.
- **Cicilan (`/dompet?tab=cicilan`)** tracks multi-period installment plans (`weekly` or `monthly`) separately from recurring bills.
- **Target (`/dompet?tab=target`)** tracks savings goals linked to wallets with progress bars, target dates, and estimated monthly saving targets.

### Budgets, analytics, Excel export, and categories

- **Anggaran (`/anggaran`)** sets monthly spending limits per expense category, tracks usage and daily safe-to-spend limits, and warns as spending approaches or exceeds thresholds.
- **Analitik (`/analitik`)** displays 4 monthly KPI cards, category-level expense comparison against the previous month, and interactive income/expense proportion donuts with transaction drilldown.
- **Ekspor Excel (`/laporan`)** exports styled multi-sheet `.xlsx` reports (Ringkasan, Transaksi, Dompet & Target, Anggaran & Kewajiban) with date presets, custom ranges, wallet/type filters, and formula-injection sanitization.
- **Kelola Kategori (`/pengaturan/kategori`)** initializes 13 default categories (7 expense, 6 income) on first sign-in and supports creating, editing, and archiving/restoring custom categories.

### Authentication, notifications, and security

- **Authentication (`/login`)** supports Email/Password and Google Sign-In (`@capgo/capacitor-social-login` on Android; Google Identity Services, popup, or redirect on web).
- **Local PIN lock (`AppLockGate`)** protects the entire authenticated workspace using PBKDF2-HMAC-SHA256 (100,000 iterations, random 16-byte salt, constant-time verification, exponential lockout after 5 failures, and automatic lock after foreground idle or background timeout).
- **Notifications** deliver in-app toast alerts (`ToastHost`), native Android scheduled notifications via `@capacitor/local-notifications`, and PWA background reminder checks via Service Worker (`public/sw.js`) and IndexedDB.
- **Pengaturan (`/pengaturan`)** uses a sticky left navigation rail with inline panels for reminders, PIN security, full data reset, and permanent account deletion (all requiring verification).

## Tech stack

| Area | Technology |
| --- | --- |
| Frontend | React 19.1, TypeScript 5.8, React Router 7.6, Lucide React 1.87, Vite 8.4 |
| UI layout | Solid matte light-mode CSS tokens (Apple-style top floating dock on desktop/tablet, floating bottom dock on mobile) |
| Local cache and offline | Cloud Firestore `persistentLocalCache` (IndexedDB), `dompetku_outbox_v1` IndexedDB outbox queue, and PWA Service Worker (`public/sw.js`) |
| Cloud backend | Firebase 11.9 (Authentication, Cloud Firestore, App Check, Firebase Hosting) |
| Reports | `write-excel-file` 4.1 (`universal-single-thread`) |
| Android wrapper | Capacitor 9.1 (`@capacitor/android`), `@capacitor/local-notifications` 9.0, `@capgo/capacitor-social-login` 9.0 |
| Android build | AGP 9.4.1, Gradle 9.8.2, Google Services 4.5.0, `compileSdk` 37, `targetSdk` 37, `minSdk` 26, Java 21 (Temurin) |
| CI and testing | GitHub Actions (`android-apk.yml`), Vitest 5.1 + Testing Library + jsdom, `npm audit` |

## Project structure

- [`.github/workflows/android-apk.yml`](.github/workflows/android-apk.yml) runs `typecheck`, `npm test`, `npm run build`, and `npm audit` on `main` pushes/PRs, plus Debug and signed R8 Release APK builds on `workflow_dispatch`.
- [`firebase.json`](firebase.json), [`firestore.rules`](firestore.rules), [`firestore.indexes.json`](firestore.indexes.json) configure Firebase Hosting (`site: "dompetkuu"`, `public: "dist"`, CSP and security headers) and owner-only Firestore rules.
- [`capacitor.config.ts`](capacitor.config.ts) and [`android/`](android/) contain the native Android project (`id.dompetku.dompetku`) and release R8 configuration.
- [`public/`](public/) contains PWA static assets (`manifest.json`, `sw.js`, `favicon.png`, and `icons/`).
- [`src/`](src/) contains the application source:
  - [`src/App.tsx`](src/App.tsx) and [`src/main.tsx`](src/main.tsx) mount auth/data providers, `ErrorBoundary`, `AppLockGate`, `AppShell`, and `ToastHost`.
  - `src/pages/` defines screens per route: `LoginPage.tsx`, `DashboardPage.tsx`, `WalletsPage.tsx`, `BudgetsPage.tsx`, `AnalyticsPage.tsx`, `ReportsPage.tsx`, `CategoriesPage.tsx`, and `SettingsPage.tsx`.
  - `src/components/` holds modals and UI modules: `AppShell.tsx`, `TransactionFormModal.tsx`, `WalletFormModal.tsx`, `BillsSection.tsx`, `InstallmentsSection.tsx`, `GoalsSection.tsx`, `BudgetFormModal.tsx`, `CategoryFormModal.tsx`, `Charts.tsx`, `MonthSelectorBar.tsx`, `AnimatedNumber.tsx`, `IconGlyph.tsx`, `IosInstallBanner.tsx`, `StateViews.tsx`, `AppLockGate.tsx`, and `ToastHost.tsx`.
  - `src/services/` implements domain logic and sync: `authService.ts`, `seeder.ts`, `transactionService.ts`, `walletService.ts`, `billService.ts`, `installmentService.ts`, `goalService.ts`, `budgetService.ts`, `analyticsService.ts`, `excelReportService.ts`, `categoryService.ts`, `categoryRuleService.ts`, `monthlyAggregateService.ts`, `outboxService.ts`, `reminderService.ts`, `appSecurityService.ts`, `dataStore.ts`, `firestoreHelpers.ts`, and `toastService.ts`.
  - `src/hooks/`, `src/lib/`, `src/types/`, `src/styles/`, and `src/test/` hold React hooks, Firebase/timezone/Rupiah formatters, domain types, CSS tokens, and Vitest test suites.

## Data and privacy

- User data (wallets, categories, transactions, budgets, monthly aggregates, bills, installments, and goals) lives in your Firebase project under `users/{uid}` and is protected by owner-only checks in [`firestore.rules`](firestore.rules). No personal data or keystore secrets reside in this repository.
- On supported browsers, Firestore caches collections locally alongside the `dompetku_outbox_v1` offline write queue; signing out clears local caches, outbox entries, reminder schedules, and runs `wipeFirestoreLocalPersistence()`.
- Full user data reset and permanent account deletion are available in **Pengaturan (`/pengaturan`)** after re-authentication.
- Firebase Hosting and the production HTML bundle enforce `Content-Security-Policy` alongside `X-Frame-Options: DENY`, `Cross-Origin-Opener-Policy: same-origin-allow-popups`, `Strict-Transport-Security`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, and `Permissions-Policy`.

## FAQ

- **What happens when I record a transaction offline?** The write is stored in browser IndexedDB (`dompetku_outbox_v1`) and synced to Firestore once connectivity returns.
- **How are bills, installments, and goals organized?** Recurring monthly obligations go in **Tagihan (`/dompet?tab=tagihan`)**, multi-period payoff plans go in **Cicilan (`/dompet?tab=cicilan`)**, and savings targets go in **Target (`/dompet?tab=target`)**.
- **Which GitHub secrets does CI require for Release APKs?** Manual `workflow_dispatch` runs of `build-release` on `main` require four repository secrets (`ANDROID_KEYSTORE_BASE64`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`, `ANDROID_STORE_PASSWORD`); `build-debug` builds unsigned debug APKs without secrets.
- **Does local development require an `.env` file?** No. [`src/lib/firebase.ts`](src/lib/firebase.ts) defaults to the configured project settings and reads optional `VITE_*` variables only when overridden.
