# Dompetku architecture

Baca versi Bahasa Indonesia di [arsitektur.md](arsitektur.md).

Dompetku is a multi-wallet personal finance app (version 2.0.0) running on web/PWA (`https://dompetkuu.web.app`) and Android (`id.dompetku.dompetku`, minSdk 26 / Android 8.0). The UI and domain logic share a single React 19 + TypeScript 5.8 codebase wrapped for Android with Capacitor 9.1, backed by Firebase Authentication and Cloud Firestore.

## System overview and client topology

Web, PWA, and Android clients call the same domain service layer in `src/services/`. Platform differences stay isolated at three integration points: native Android Google sign-in uses `@capgo/capacitor-social-login`, scheduled Android reminders use `@capacitor/local-notifications`, and native Excel file export runs through `FileExportPlugin.java`.

```mermaid
flowchart LR
  Web["Web & PWA (React 19 + Vite 8)"] --> Auth["Firebase Auth"]
  Android["Android APK (Capacitor 9.1)"] --> NativeGoogle["Credential Manager (style: standard)"]
  NativeGoogle --> Auth
  Web --> Services["Service Layer (src/services)"]
  Android --> Services
  Services --> MemCache["Memory Cache (dataStore, 5m TTL)"]
  Services --> Outbox["IndexedDB Outbox (dompetku_outbox_v1)"]
  Services --> Firestore["Cloud Firestore (users/{uid}/*)"]
  Firestore --> LocalCache["Firestore persistentLocalCache"]
  Web --> Sw["Service Worker (public/sw.js)"]
  Android --> LocalNotif["Local Notifications & FileExportPlugin"]
```

## Boot path, bundle splitting, and route transitions

Application boot starts in `src/main.tsx` and `src/App.tsx`. To keep `/login` fast on mobile networks, heavy modules stay off the initial critical path.

Opening `/login` preloads only three JavaScript files (`index.js`, `react-vendor.js`, and `rolldown-runtime.js`, roughly 102 kB gzipped). Three heavier boundaries load dynamically:

- `src/components/AuthenticatedShell.tsx` (wrapping `AppLockGate`, `DompetkuProvider`, `ToastHost`, and `AppShell`) loads only after a user signs in or when a returning session hint is present.
- `src/services/authService.ts` and the Firebase SDKs (`firebase-auth`, `firebase-firestore`, `firebase-app-check`) load dynamically from `src/hooks/useAuth.tsx` after the first paint.
- `@capgo/capacitor-social-login` is imported dynamically inside `ensureNativeSocialLogin()`, so web visitors never download the native plugin shim.

Previous sign-in state is tracked via `dompetku_has_session` in `localStorage`. First-time or signed-out visitors render `/login` on frame 1 without waiting behind a Firebase Auth loading screen. Returning signed-in users see the loading screen while `AuthenticatedShell` prefetches, avoiding a flash of `/login`.

Switching between primary routes (`/beranda`, `/analitik`, `/anggaran`, `/dompet`, `/laporan`, `/pengaturan`) stays immediate through two layers in `src/lib/routePreload.ts` and `src/hooks/useAsyncData.ts`:

1. Route chunks prefetch on pointer hover, keyboard focus, and touchstart on nav items, plus an idle preload scheduled two seconds after `window.load`.
2. `useAsyncData` holds a synchronous per-user view cache in memory that clears automatically when `clearStoreCache()` runs. Underneath it, `src/services/dataStore.ts` caches service reads for 5 minutes (`DEFAULT_TTL_MS = 300000`) and deduplicates concurrent identical requests (`inFlightRequests`).

## Directory map and module responsibilities

| Directory or file | Responsibility |
| --- | --- |
| `src/main.tsx`, `src/App.tsx` | Activates non-render-blocking Google Fonts, registers the Service Worker, configures React Router, and splits public `/login` from the authenticated shell. |
| `src/pages/` | Eight route screens: `LoginPage`, `DashboardPage`, `AnalyticsPage`, `BudgetsPage`, `WalletsPage`, `ReportsPage`, `CategoriesPage`, and `SettingsPage`. |
| `src/components/` | Shared UI and modal components: `AppShell`, `AuthenticatedShell`, `AppLockGate`, `BrandLogo`, `TransactionFormModal`, `WalletFormModal`, `BudgetFormModal`, `CategoryFormModal`, `BillsSection`, `InstallmentsSection`, `GoalsSection`, `DayCalendarPicker`, `Charts`, `MonthSelectorBar`, `AnimatedNumber`, `ToastHost`, `IosInstallBanner`, `StateViews`, and `ErrorBoundary`. |
| `src/hooks/` | Auth context (`useAuth`), shared data and modal context (`useDompetkuData`), cached async loader (`useAsyncData`), dialog focus trap (`useDialogFocusTrap`), connectivity listener (`useOnlineStatus`), and input debouncing (`useDebounce`). |
| `src/services/` | 17 domain and infrastructure modules: authentication (`authService`), first-run account seeding (`seeder`), transactions (`transactionService`), wallets (`walletService`), categories and keyword rules (`categoryService`, `categoryRuleService`), budgets (`budgetService`), monthly aggregates (`monthlyAggregateService`), analytics (`analyticsService`), bills (`billService`), installments (`installmentService`), savings goals (`goalService`), Excel export (`excelReportService`), offline write queue (`outboxService`), reminders (`reminderService`), local PIN security (`appSecurityService`), memory cache (`dataStore`), Firestore helpers (`firestoreHelpers`), and toasts (`toastService`). |
| `src/lib/` | Firebase initialization (`firebase.ts`), OAuth client constant (`googleClientId.ts`), Rupiah and period formatting (`formatters.ts`), timezone-aware date boundaries (`timezone.ts`), icon lookup (`iconMap.ts`), iOS PWA detection (`iosPwa.ts`), Service Worker registration (`pwaSw.ts`), and route prefetching (`routePreload.ts`). |
| `public/` | Static PWA files (`manifest.json`, `sw.js`), master vector mark (`logo.svg`), favicon and app icons (`favicon.png`, `icons/`), and discovery metadata (`llms.txt`, `.well-known/ard.json`, `.well-known/ai-catalog.json`). |
| `android/` | Native Capacitor Android project (`id.dompetku.dompetku`), hardened `MainActivity.java`, native `FileExportPlugin.java`, Concept 3 adaptive icons and splash screens under `res/`, and R8 release build rules in `app/build.gradle`. |

## Cloud Firestore data model

All user records live under `users/{uid}` and are enforced by owner-only access and strict field validation in `firestore.rules`.

```mermaid
erDiagram
  USERS ||--o{ WALLETS : owns
  USERS ||--o{ CATEGORIES : owns
  USERS ||--o{ TRANSACTIONS : records
  USERS ||--o{ BUDGETS : sets
  USERS ||--o{ MONTHLY_AGGREGATES : summarizes
  USERS ||--o{ BILLS : schedules
  USERS ||--o{ INSTALLMENTS : tracks
  USERS ||--o{ GOALS : saves

  WALLETS ||--o{ TRANSACTIONS : source_or_dest
  CATEGORIES ||--o{ TRANSACTIONS : classifies
  CATEGORIES ||--o{ BUDGETS : limits
  WALLETS ||--o{ BILLS : pays
  WALLETS ||--o{ INSTALLMENTS : pays
  WALLETS ||--o{ GOALS : holds
```

Active collections under `users/{uid}`:

- `users/{uid}` holds basic profile fields (`email`, `full_name`, `avatar_url`), default currency `IDR`, timezone (`Asia/Jakarta` by default), and `seeded` status. On first login, `seeder.ts` creates one starter `Tunai` wallet and 13 default categories (7 expense, 6 income).
- `wallets` stores `cash`, `bank`, `ewallet`, `savings`, and `other` accounts with `initial_balance`, `current_balance`, and `is_archived`. Direct deletion is blocked in `firestore.rules` unless `seeded == false` during a controlled data reset or account deletion, protecting historical transaction references.
- `categories` separates `income` and `expense` categories and uses archiving instead of arbitrary deletion for the same reason.
- `transactions` records `income`, `expense`, and legacy read/delete-only `transfer` entries. Creating, editing, or deleting a transaction runs inside a Firestore `runTransaction` so `current_balance` on the wallet and the corresponding `monthly_aggregates/{YYYY-MM}` summary update atomically.
- `budgets` stores monthly expense limits per expense category (`monthly_limit`, `alert_threshold_pct` from 50 to 100, and optional `rollover_enabled`).
- `monthly_aggregates` stores monthly totals (`total_income`, `total_expense`, `net_cashflow`, `tx_count`) and per-category maps so Dashboard and Analytics read monthly summaries without scanning full transaction history on every load.
- `bills` stores recurring monthly bills with `due_day` (1 to 31), `next_due_date`, and `last_paid_period`. Paying a bill creates an expense transaction atomically and advances `next_due_date` to the next month while preserving the original `due_day` (days 29 to 31 clamp to the last day of shorter months).
- `installments` tracks multi-period installment plans (`weekly` or `monthly`), `paid_count`, and `total_tenor`.
- `goals` tracks savings targets linked to an active wallet with `target_amount`, `current_amount`, and optional `target_date`.

Four legacy collections (`recurring_rules`, `tx_templates`, `debts`, `category_rules`) remain `read` and `delete` only in `firestore.rules` so full data resets and account deletions can purge older records cleanly.

## Authentication, offline sync, and session cleanup

### Cross-platform authentication

- On web, `LoginPage.tsx` supports Email/Password login, sign-up, password reset, and Google Sign-In (Google Identity Services on mobile web viewports, or `signInWithPopup` with a `signInWithRedirect` fallback gated by `dompetku_auth_redirect_pending` in `sessionStorage` so normal visits skip loading auth iframes).
- On Android APK, `authService.ts` invokes `SocialLogin.login` with `style: 'standard'` and `forcePrompt: true`. That triggers Android Credential Manager's `GetSignInWithGoogleOption`, showing every Google account signed in on the device in the system bottom sheet, then exchanges the returned `idToken` with Firebase Auth via `signInWithCredential`.
- On desktop viewports (`>= 640px`), `LoginPage.tsx` places the sign-in panel at `left: 0` and the sign-up panel at `left: 50%` behind a single-layer sliding curtain (`420ms var(--ease-drawer)`) with staggered text crossfades so rapid toggles stay clean and never overlap.

### Offline mode and outbox sync

Firestore initializes with `persistentLocalCache` (`persistentSingleTabManager` on native Android and `persistentMultipleTabManager` on web). When a user records a new transaction while offline, `transactionService.ts` writes it to IndexedDB `dompetku_outbox_v1` (store `pending_transactions`) with a unique `clientRequestId`. When connectivity returns or the app resumes, `DompetkuProvider` runs `syncPendingOutboxTransactions()` to flush pending entries without duplicating writes.

### Sign-out and account deletion sequence

Signing out or permanently deleting an account runs a fixed cleanup sequence in `authService.ts`: clear seed cache, `clearStoreCache()`, clear aggregate period cache, reset active timezone, clear active toasts, wipe sensitive `localStorage` keys, clear the user's offline outbox, cancel scheduled local reminders, sign out of native Google credentials, call `firebaseSignOut`, run `wipeFirestoreLocalPersistence()` (`terminate` followed by `clearIndexedDbPersistence`), and clear dynamic Service Worker caches.

## Security architecture

1. Server-side isolation and schema checks: every path in `firestore.rules` checks `request.auth.uid == userId`, restricts allowed keys via `keys().hasOnly`, bounds monetary values (`0.01` to `1e12`), caps note length at 280 characters, and enforces category-to-transaction type matching.
2. Local PIN lock (`src/services/appSecurityService.ts` and `src/components/AppLockGate.tsx`): 4 to 8 digit PINs are hashed with PBKDF2-HMAC-SHA256 using 100,000 iterations, a random 16-byte salt, and constant-time comparison. Five failed attempts trigger exponential lockout, and the workspace re-locks after foreground idle or background elapsed time.
3. Web and hosting hardening: `firebase.json` and `vite.config.ts` enforce `Content-Security-Policy`, `X-Frame-Options: DENY`, `Cross-Origin-Opener-Policy: same-origin-allow-popups`, `Strict-Transport-Security`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, and `Permissions-Policy`. Excel exports (`excelReportService.ts`) sanitize leading `=`, `+`, `-`, and `@` characters to block formula injection.
4. Android hardening (`MainActivity.java` and `android/app/build.gradle`): enables `FLAG_SECURE` to block screenshots and Recents preview leakage, sets `setFilterTouchesWhenObscured(true)` against overlay/tapjacking attacks, disables WebView remote debugging on release builds, and turns on R8 `minifyEnabled` and `shrinkResources` with mandatory signing via `android/key.properties`.

## Visual system, assets, and testing

The UI uses the Aegean Cerulean palette (`#0369A1` primary, `#0C4A6E` deep, `#F3F7FA` base background, `#E0F2FE` soft accent) defined in `src/styles/tokens.css`. Cashflow chart colors stay locked to green for income (`#047857`) and red for expense (`#DC2626`) with side-by-side bars and full Rupiah figures across all charts.

Brand assets share one vector source for the Pocket Coin Seal mark (Concept 3) across `public/logo.svg`, `src/components/BrandLogo.tsx`, `public/favicon.png`, `public/icons/*` (including maskable variants), `android/app/src/main/res/drawable-v24/ic_launcher_foreground.xml`, `values/ic_launcher_background.xml`, 15 `mipmap-*` launcher PNGs, and 11 `splash.png` screens.

Automated tests run on Vitest 5.1, Testing Library, and jsdom across 17 test files (90 tests) covering transaction writes, monthly aggregates, budgets, timezone boundaries, PIN hashing, native and web auth flows, separated income/expense forms, the monthly bill calendar picker, Excel export, and offline outbox queuing. GitHub Actions (`.github/workflows/android-apk.yml`) runs `npm run typecheck`, `npm test`, `npm run build`, and `npm audit` on pushes and PRs to `main`, plus Debug and signed Release APK builds via `workflow_dispatch`.
