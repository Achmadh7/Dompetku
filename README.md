# Dompetku

> A multi-wallet personal finance app for tracking income, expenses, monthly bills, installments, and category budgets across web (PWA) and Android. Authenticated per user via Firebase Authentication and synced to Cloud Firestore with IndexedDB persistence and an offline write outbox.

[![Android APK Build & Tests](https://github.com/Achmadh7/Dompetku/actions/workflows/android-apk.yml/badge.svg)](https://github.com/Achmadh7/Dompetku/actions/workflows/android-apk.yml)

- **Version:** 2.0.0 · **Live web:** https://dompetkuu.web.app · **Android:** 8.0+ (API 26), package `id.dompetku.dompetku`
- **Time zone:** `Asia/Jakarta` (WIB) default for period boundaries (per-user timezone supported in Firestore profile)

## Contents

- [Features](#features)
- [Installation](#installation)
- [Tech stack](#tech-stack)
- [Project structure](#project-structure)
- [Data and privacy](#data-and-privacy)
- [FAQ](#faq)

## Features

### Cashflow and transactions

- **Beranda (`/beranda`)** shows active wallet balances, four quick actions (`Masuk`, `Keluar`, `Tagihan`, `Dompet`), monthly cashflow summary (`Ringkasan Pengeluaran`), upcoming bills with budget status, and daily transaction history grouped by date with search plus wallet/type filters.
- **Transaction modal (`TransactionFormModal`)** records income and expenses with Rupiah input formatting, keyword-based category suggestions (`category_rules`), budget health checks, edit/delete actions, and offline queuing via IndexedDB (`dompetku_outbox_v1`). Legacy `transfer` entries stay readable and deletable in history.

### Wallets and scheduled dues

- **Dompet (`/dompet`)** manages `cash`, `bank`, `ewallet`, `savings`, and `other` accounts with archive and restore toggles; first login seeds a starter `Tunai` wallet in `IDR`.
- **Tagihan (`/dompet?tab=tagihan`)** tracks monthly bills, due dates, and payments, syncing reminder schedules and displaying due items on Beranda.
- **Cicilan (`/dompet?tab=cicilan`)** manages installment plans and payment frequencies separately from monthly bills.

### Budgets, analytics, and categories

- **Anggaran (`/anggaran`)** sets monthly spending limits per expense category and tracks spent amounts against remaining headroom.
- **Analitik (`/analitik`)** compares cashflow against the previous month, renders 6-month trend bars, and charts category spending proportions.
- **Kelola Kategori (`/pengaturan/kategori`)** initializes 13 default categories (7 expense, 6 income) on first sign-in and supports creating, editing, and archiving/restoring custom categories.

### Authentication, backups, and reminders

- **Authentication (`/login`)** supports Email/Password and Google Sign-In (`@capgo/capacitor-social-login` on Android; Google Identity Services, popup, or redirect on web), with an optional local PIN lock that throttles after 5 failed attempts.
- **Reminders** surface in-app toast alerts (`ToastHost`), configurable daily check-ins, and native Android scheduled alerts via `@capacitor/local-notifications`.
- **Pengaturan (`/pengaturan`)** provides full JSON backups, date-range CSV export, CSV transaction import, transaction-based wallet balance reconciliation, full user data reset, and account deletion.

## Tech stack

| Area | Technology |
| --- | --- |
| Frontend | React 19.1, TypeScript 5.8, React Router 7.6, Lucide React 0.511, Vite 6.3 |
| UI layout | Responsive light-mode CSS tokens (collapsible floating sidebar on desktop, compact icon rail on tablet, bottom navigation bar on mobile) |
| Local cache and offline | Cloud Firestore `persistentLocalCache` (IndexedDB) and `dompetku_outbox_v1` IndexedDB outbox queue; PWA service worker (`public/sw.js`) |
| Cloud backend | Firebase 11.9 (Authentication, Cloud Firestore, App Check, Firebase Hosting) |
| Android wrapper | Capacitor 9.1 (`@capacitor/android`), `@capacitor/local-notifications` 9.0, `@capgo/capacitor-social-login` 9.0 |
| Android build | AGP 9.4.1, Gradle 9.8.2, Google Services 4.5.0, `compileSdk` 37, `targetSdk` 37, `minSdk` 26, Java 21 (Temurin) |
| CI and testing | GitHub Actions (`android-apk.yml`), Vitest 3.2.7 + Testing Library + jsdom (65 unit tests across 14 files), `npm audit` |

## Project structure

- [`.github/workflows/android-apk.yml`](.github/workflows/android-apk.yml) runs `typecheck`, `npm test`, `npm run build`, and `npm audit` on `main` pushes/PRs, plus Debug and signed R8 Release APK builds on `workflow_dispatch`.
- [`firebase.json`](firebase.json), [`firestore.rules`](firestore.rules), [`firestore.indexes.json`](firestore.indexes.json) configure Firebase Hosting (`site: "dompetkuu"`, `public: "dist"`, security headers), owner-only Firestore rules, and composite indexes.
- [`capacitor.config.ts`](capacitor.config.ts) and [`android/`](android/) contain the native Android project (`id.dompetku.dompetku`) and release R8 configuration.
- [`public/`](public/) contains PWA static assets (`manifest.json`, `sw.js`, `favicon.png`, and `icons/`).
- [`src/`](src/) contains the web application source:
  - [`src/App.tsx`](src/App.tsx) and [`src/main.tsx`](src/main.tsx) mount auth/data providers, `ErrorBoundary`, `AppLockGate`, `AppShell`, and `ToastHost`.
  - `src/pages/` defines the screens per route: `LoginPage.tsx`, `DashboardPage.tsx`, `WalletsPage.tsx`, `BudgetsPage.tsx`, `AnalyticsPage.tsx`, `CategoriesPage.tsx`, and `SettingsPage.tsx`.
  - `src/components/` holds modals and UI modules: `AppShell.tsx`, `TransactionFormModal.tsx`, `WalletFormModal.tsx`, `BillsSection.tsx`, `InstallmentsSection.tsx`, `BudgetFormModal.tsx`, `CategoryFormModal.tsx`, `Charts.tsx`, `MonthSelectorBar.tsx`, `AnimatedNumber.tsx`, `IconGlyph.tsx`, `IosInstallBanner.tsx`, `StateViews.tsx`, `AppLockGate.tsx`, and `ToastHost.tsx`.
  - `src/services/` implements domain logic and sync: `authService.ts`, `seeder.ts`, `transactionService.ts`, `walletService.ts`, `billService.ts`, `installmentService.ts`, `budgetService.ts`, `analyticsService.ts`, `categoryService.ts`, `categoryRuleService.ts`, `monthlyAggregateService.ts`, `reconciliationService.ts`, `outboxService.ts`, `reminderService.ts`, `exportImportService.ts`, `appSecurityService.ts`, `dataStore.ts`, `firestoreHelpers.ts`, and `toastService.ts`.
  - `src/hooks/`, `src/lib/`, `src/types/`, `src/styles/`, and `src/test/` hold React hooks, Firebase/timezone/Rupiah formatters, domain types, CSS tokens, and the 14 Vitest test files.

## Data and privacy

- User data (wallets, categories, transactions, budgets, monthly aggregates, bills, installments, goals, and category rules) lives in your Firebase project under `users/{uid}` and is protected by owner-only checks in [`firestore.rules`](firestore.rules). No personal data or keystore secrets reside in this repository.
- On supported browsers, Firestore caches collections locally alongside the `dompetku_outbox_v1` offline write queue; signing out runs `wipeFirestoreLocalPersistence()` to terminate Firestore and clear local IndexedDB storage.
- Manual backup and cleanup tools live in **Pengaturan (`/pengaturan`)** for JSON full backups, date-range CSV exports, CSV imports, full data reset, and account deletion.
- Firebase Hosting enforces `Content-Security-Policy`, `X-Frame-Options: DENY`, `Cross-Origin-Opener-Policy: same-origin-allow-popups`, `Strict-Transport-Security`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, and `Permissions-Policy`.

## FAQ

- **What happens when I record a transaction offline?** The write is stored in browser IndexedDB (`dompetku_outbox_v1`) and synced to Firestore once connectivity returns.
- **How are bills and installments organized?** Ongoing monthly obligations go in **Tagihan (`/dompet?tab=tagihan`)**, while multi-period payoff plans go in **Cicilan (`/dompet?tab=cicilan`)**.
- **How do I export or move my data?** Open **Pengaturan (`/pengaturan`)** to download a full JSON backup or CSV export, or import CSV transactions into an active wallet.
- **Which GitHub secrets does CI require for Release APKs?** Manual `workflow_dispatch` runs of `build-release` require four repository secrets (`ANDROID_KEYSTORE_BASE64`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`, `ANDROID_STORE_PASSWORD`); `build-debug` builds unsigned debug APKs without secrets.
- **Does local development require an `.env` file?** No. [`src/lib/firebase.ts`](src/lib/firebase.ts) defaults to the configured project settings and reads optional `VITE_*` variables only when overridden.
