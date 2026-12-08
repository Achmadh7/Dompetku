# Changelog

All notable changes to Dompetku are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project uses [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.0.0] - 2026-12-08

Initial release of Dompetku for Web (PWA) and Android (`dompetku-v1.0.0-release.apk`).

### Added

- Multi-wallet personal finance workspace for Web (PWA) and Android (Capacitor 9.1, `id.dompetku.dompetku`, minSdk 26 / Android 8.0).
- Dashboard (`/beranda`) with total balance privacy curtain toggle, primary wallet summary, soft-tinted `+ Pemasukan` and `- Pengeluaran` quick actions, four monthly KPI cards, side-by-side 6-month income/expense cashflow chart with full Rupiah labels, budget status overview, upcoming bills and installments card, and daily grouped transaction history with search and type filter pills.
- Separate **Catat Pemasukan** and **Catat Pengeluaran** forms (`TransactionFormModal`) with Rupiah input formatting, Indonesian keyword auto-categorization, live budget threshold warnings on expenses, duplicate-entry detection, archiving-safe edits, and IndexedDB offline queuing (`dompetku_outbox_v1`).
- Wallets (`/dompet`) supporting `cash`, `bank`, `ewallet`, `savings`, and `other` accounts with archive/restore toggles and automatic starter `Tunai` wallet seeding on first sign-in.
- Monthly Bills (`/dompet?tab=tagihan`) with an interactive monthly calendar day picker (`DayCalendarPicker`), recurring due-date advancement across short months, and quick payment recording.
- Installments (`/dompet?tab=cicilan`) for weekly and monthly tenor plans and Savings Goals (`/dompet?tab=target`) linked to wallets with progress tracking and estimated monthly saving targets.
- Monthly Budgets (`/anggaran`) per expense category with daily safe-to-spend tracking, Analytics (`/analitik`) with month-over-month category comparisons and income/expense proportion donuts, and Categories (`/pengaturan/kategori`) seeded with 13 defaults (7 expense, 6 income).
- Multi-sheet `.xlsx` Excel export (`/laporan`) covering Ringkasan, Transaksi, Dompet & Target, and Anggaran & Kewajiban, including native Android saving via `FileExportPlugin.java`.
- Email/Password and Google Sign-In across web (Google Identity Services, popup, and guarded redirect) and Android (`@capgo/capacitor-social-login` with `style: 'standard'` Credential Manager so all signed-in device Google accounts appear), paired with the mobile welcome flow and single-layer desktop sliding login curtain.
- Aegean Cerulean light-mode design tokens (`src/styles/tokens.css`), Pocket Coin Seal brand identity (`public/logo.svg`, `BrandLogo`, PWA/iOS icons, Android adaptive icons, and splash screens), and an About Dompetku info row in Settings (`/pengaturan`).
- Bilingual architecture documentation in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) and [docs/arsitektur.md](docs/arsitektur.md), discovery metadata (`public/llms.txt`, `public/.well-known/`), 90 Vitest unit tests across 17 suites, and GitHub Actions CI/CD (`.github/workflows/android-apk.yml`).

### Performance

- Split `/login` initial load down to 3 JavaScript chunks (~102 kB gzipped) by lazy-loading `AuthenticatedShell`, Firebase SDKs, and the native social login plugin.
- Added route chunk prefetching (`src/lib/routePreload.ts`), a 5-minute memory cache with request deduplication (`src/services/dataStore.ts`), synchronous view caching in `useAsyncData`, and Cloud Firestore `persistentLocalCache`.

### Security

- Owner-only access and strict field/range schema validation in `firestore.rules` under `users/{uid}`, blocking arbitrary wallet and category deletion to preserve transaction history integrity.
- Local workspace PIN lock (`AppLockGate` and `appSecurityService.ts`) backed by PBKDF2-HMAC-SHA256 (100,000 iterations, random 16-byte salt, constant-time comparison, exponential lockout after 5 failures, and automatic idle/background locking).
- Android hardening in `MainActivity.java` and `android/app/build.gradle` (`FLAG_SECURE`, `setFilterTouchesWhenObscured`, disabled WebView debugging in release builds, R8 minification/shrinking, and enforced release keystore signing).
- Web security headers (`CSP`, `X-Frame-Options: DENY`, `HSTS`, `COOP: same-origin-allow-popups`, `Referrer-Policy`, `Permissions-Policy`), Excel formula-injection sanitization, and full local cache, outbox, reminder, and Firestore IndexedDB cleanup on sign-out or account deletion.
