# Changelog

All notable changes to Dompetku are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project uses [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.0.0] - 2026-12-08

Initial release of Dompetku for Web (PWA) and Android (`dompetku-v1.0.0-release.apk`).

### Added

- Multi-wallet personal finance workspace for Web (PWA) and Android (Capacitor 9.1, `id.dompetku.dompetku`, minSdk 26 / Android 8.0).
- Dashboard (`/beranda`) with total balance privacy toggle, primary wallet summary, `+ Pemasukan` and `- Pengeluaran` quick actions, four monthly KPI cards, a 6-month side-by-side income and expense cashflow chart with full Rupiah labels, budget status overview, upcoming bills and installments card, and daily grouped transaction history with search and type filter pills.
- Separate Catat Pemasukan and Catat Pengeluaran forms (`TransactionFormModal`) with Rupiah input formatting, Indonesian keyword auto-categorization, live budget threshold warnings on expenses, duplicate-entry detection, archiving-safe edits, and IndexedDB offline queuing (`dompetku_outbox_v1`).
- Wallets (`/dompet`) supporting `cash`, `bank`, `ewallet`, `savings`, and `other` accounts with archive and restore toggles, plus automatic starter `Tunai` wallet seeding on first sign-in.
- Monthly Bills (`/dompet?tab=tagihan`) with an interactive monthly calendar day picker (`DayCalendarPicker`), recurring due-date advancement across short months, and back-dated payment handling that preserves newer `last_paid_period` and `next_due_date` values.
- Installments (`/dompet?tab=cicilan`) for weekly and monthly tenor plans and Savings Goals (`/dompet?tab=target`) linked to wallets with progress tracking and estimated monthly saving targets.
- Monthly Budgets (`/anggaran`) per expense category with daily safe-to-spend tracking, rollover base-limit editing, Analytics (`/analitik`) with month-over-month category comparisons and income/expense proportion donuts, and Categories (`/pengaturan/kategori`) seeded with 13 defaults (7 expense, 6 income).
- Multi-sheet `.xlsx` Excel export (`/laporan`) covering Ringkasan, Transaksi, Dompet & Target, and Anggaran & Kewajiban, with native Android saving through `FileExportPlugin.java`.
- Email/Password and Google Sign-In across web (Google Identity Services, popup, and guarded redirect) and Android (`@capgo/capacitor-social-login` with `style: 'standard'` Credential Manager so all device Google accounts are selectable), plus direct-click Google re-authentication before destructive web actions so browsers do not block OAuth popups.
- Local reminder scheduling and PWA Service Worker (`public/sw.js`) background checks: exact Android notifications (`allowWhileIdle`, foreground alerts, immediate delivery for same-day and overdue obligations, automatic resync on bill and installment changes) alongside IndexedDB-backed PWA reminder checks.
- Selective WebGL2 Liquid Glass UI (`src/components/liquid-glass/`): lazy-loaded `GlassLens` active highlight pill across the desktop top dock, mobile bottom dock, Wallets tabs, and Settings tabs; `LiquidGlassSwitch` toggles; `GlassSlideToConfirm` confirmation slider; frosted translucent overlays with CSS fallback and `prefers-reduced-motion` support.
- Full-screen horizontal swipe tab navigation (`useSwipeTabs`) across the five mobile routes and nested Wallets and Settings sub-tabs with rubber-band drag, soft enter transitions, edge passthrough, and drag-back cancellation, paired with a compact 4-column mobile Settings tab bar.
- Aegean Cerulean light-mode design tokens (`src/styles/tokens.css`), Pocket Coin Seal brand assets (`public/logo.svg`, `BrandLogo`, PWA/iOS icons, Android adaptive icons, and splash screens), and an About Dompetku info row (`v1.0.0`) in Settings (`/pengaturan`).
- Bilingual architecture docs in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) and [docs/arsitektur.md](docs/arsitektur.md), `public/llms.txt`, 104 Vitest tests across 19 suites, and GitHub Actions CI/CD (`.github/workflows/android-apk.yml`).

### Performance

- Split `/login` initial load down to 3 JavaScript chunks (~102 kB gzipped) by lazy-loading `AuthenticatedShell`, Firebase SDKs, WebGL2 liquid-glass controls, and the native social login plugin.
- Added route chunk prefetching (`src/lib/routePreload.ts`), a 5-minute memory cache with request deduplication and `cacheEpoch` in-flight invalidation guards (`src/services/dataStore.ts`), synchronous view caching in `useAsyncData`, Cloud Firestore `persistentLocalCache`, and native-platform guards skipping the 60-second PWA reminder interval on Android.

### Security

- Owner-only access and strict field/range schema validation in `firestore.rules` under `users/{uid}`, blocking arbitrary wallet and category deletion to preserve transaction history.
- Local workspace PIN lock (`AppLockGate` and `appSecurityService.ts`) using PBKDF2-HMAC-SHA256 (100,000 iterations, random 16-byte salt, constant-time comparison, exponential lockout after 5 failures, forced sign-out after 10 failures, immediate idle-timer arming on PIN activation, and Firebase sign-out ordered before clearing local PIN storage).
- Android hardening in `MainActivity.java`, `FileExportPlugin.java`, `file_paths.xml`, `capacitor.config.ts`, and `android/app/build.gradle`: `FLAG_SECURE`, `setFilterTouchesWhenObscured`, disabled WebView debugging in release builds, `server.allowNavigation: []`, `FileProvider` scoped to `cache/exports/` with startup cleanup, `.xlsx`-only MIME locking, export URI allowlist with `Intent.createChooser`, R8 shrinking, and release keystore signing.
- Web security headers (`CSP`, `X-Frame-Options: DENY`, `HSTS`, `COOP: same-origin-allow-popups`, `Referrer-Policy`, `Permissions-Policy`), Excel formula-injection sanitization, and full local cache, outbox, reminder, and Firestore IndexedDB cleanup on sign-out or account deletion.
