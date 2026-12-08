# Arsitektur Dompetku

Read the English version in [ARCHITECTURE.md](ARCHITECTURE.md).

Dompetku adalah aplikasi pencatatan keuangan pribadi multi-dompet versi 2.0.0 yang berjalan di web (PWA di `https://dompetkuu.web.app`) dan Android (`id.dompetku.dompetku`, minSdk 26 / Android 8.0). Seluruh kode antarmuka dan logika domain berbagi satu basis kode React 19 + TypeScript 5.8 yang dibungkus untuk Android menggunakan Capacitor 9.1, dengan Firebase Authentication dan Cloud Firestore sebagai backend cloud.

## Gambaran sistem dan topologi klien

Klien web, PWA, dan Android mengakses lapisan service yang sama di `src/services/`. Perbedaan platform ditangani di titik integrasi yang sempit: autentikasi Google native menggunakan `@capgo/capacitor-social-login`, pengingat terjadwal Android menggunakan `@capacitor/local-notifications`, dan ekspor berkas Excel di Android melewati plugin native `FileExportPlugin.java`.

```mermaid
flowchart LR
  Web["Web & PWA (React 19 + Vite 8)"] --> Auth["Firebase Auth"]
  Android["Android APK (Capacitor 9.1)"] --> NativeGoogle["Credential Manager (style: standard)"]
  NativeGoogle --> Auth
  Web --> Services["Lapisan Service (src/services)"]
  Android --> Services
  Services --> MemCache["Memory Cache (dataStore, TTL 5 mnt)"]
  Services --> Outbox["IndexedDB Outbox (dompetku_outbox_v1)"]
  Services --> Firestore["Cloud Firestore (users/{uid}/*)"]
  Firestore --> LocalCache["Firestore persistentLocalCache"]
  Web --> Sw["Service Worker (public/sw.js)"]
  Android --> LocalNotif["Local Notifications & FileExportPlugin"]
```

## Jalur boot, pemisahan bundle, dan perpindahan halaman

Titik masuk aplikasi berada di `src/main.tsx` dan `src/App.tsx`. Untuk menjaga waktu render awal halaman `/login` tetap rendah di jaringan seluler, jalur awal memisahkan aset berat ke chunk dinamis.

Halaman `/login` hanya memuat tiga berkas JavaScript awal saat pertama dibuka (`index.js`, `react-vendor.js`, dan `rolldown-runtime.js`, sekitar 102 kB gzip). Tiga bagian berat lainnya dimuat secara dinamis:

- `src/components/AuthenticatedShell.tsx` (membungkus `AppLockGate`, `DompetkuProvider`, `ToastHost`, dan `AppShell`) baru diunduh saat pengguna sudah login atau ketika penanda sesi aktif.
- `src/services/authService.ts` dan seluruh SDK Firebase (`firebase-auth`, `firebase-firestore`, `firebase-app-check`) dimuat secara dinamis dari `src/hooks/useAuth.tsx` setelah paint pertama.
- `@capgo/capacitor-social-login` dimuat lewat `import()` dinamis di dalam `ensureNativeSocialLogin()` sehingga pengunjung web tidak pernah mengunduh modul plugin native.

Status login sebelumnya dicatat melalui kunci `dompetku_has_session` di `localStorage`. Pengunjung yang belum pernah login langsung melihat `/login` pada frame pertama tanpa menunggu layar muat Firebase Auth. Pengunjung yang sebelumnya sudah login tetap melihat layar transisi sambil `AuthenticatedShell` di-prefetch, sehingga tidak sempat berkedip ke halaman `/login`.

Perpindahan antar tab utama (`/beranda`, `/analitik`, `/anggaran`, `/dompet`, `/laporan`, `/pengaturan`) dipercepat dengan dua mekanisme di `src/lib/routePreload.ts` dan `src/hooks/useAsyncData.ts`:

1. Chunk halaman di-prefetch saat kursor mengarah, menerima fokus, atau disentuh pada tombol navigasi, serta lewat idle preload dua detik setelah `window.load`.
2. `useAsyncData` menyimpan cache tampilan sinkron per pengguna di memori dan ikut terhapus otomatis ketika `clearStoreCache()` dipanggil. Lapisan service di bawahnya memakai `src/services/dataStore.ts` dengan TTL bawaan 5 menit (`DEFAULT_TTL_MS = 300000`) dan deduplikasi request yang sedang berjalan (`inFlightRequests`).

## Peta direktori dan tanggung jawab modul

| Direktori atau berkas | Tanggung jawab utama |
| --- | --- |
| `src/main.tsx`, `src/App.tsx` | Mengaktifkan font Google non-render-blocking, mendaftarkan Service Worker, mengatur router, serta memisahkan rute publik `/login` dan shell terautentikasi. |
| `src/pages/` | Delapan halaman rute: `LoginPage`, `DashboardPage`, `AnalyticsPage`, `BudgetsPage`, `WalletsPage`, `ReportsPage`, `CategoriesPage`, dan `SettingsPage`. |
| `src/components/` | Komponen antarmuka lintas halaman: `AppShell`, `AuthenticatedShell`, `AppLockGate`, `BrandLogo`, `TransactionFormModal`, `WalletFormModal`, `BudgetFormModal`, `CategoryFormModal`, `BillsSection`, `InstallmentsSection`, `GoalsSection`, `DayCalendarPicker`, `Charts`, `MonthSelectorBar`, `AnimatedNumber`, `ToastHost`, `IosInstallBanner`, `StateViews`, dan `ErrorBoundary`. |
| `src/hooks/` | Konteks autentikasi (`useAuth`), konteks data dan modal global (`useDompetkuData`), loader ber-cache (`useAsyncData`), fokus dialog (`useDialogFocusTrap`), status jaringan (`useOnlineStatus`), dan debounce input (`useDebounce`). |
| `src/services/` | 17 modul domain dan infrastruktur: autentikasi (`authService`), seeding akun awal (`seeder`), transaksi (`transactionService`), dompet (`walletService`), kategori dan aturan kata kunci (`categoryService`, `categoryRuleService`), anggaran (`budgetService`), agregat bulanan (`monthlyAggregateService`), analitik (`analyticsService`), tagihan (`billService`), cicilan (`installmentService`), target tabungan (`goalService`), laporan Excel (`excelReportService`), antrean offline (`outboxService`), pengingat (`reminderService`), keamanan PIN (`appSecurityService`), cache memori (`dataStore`), helper Firestore (`firestoreHelpers`), dan notifikasi toast (`toastService`). |
| `src/lib/` | Inisialisasi Firebase (`firebase.ts`), konstanta OAuth (`googleClientId.ts`), format Rupiah dan periode (`formatters.ts`), batas tanggal berbasis zona waktu (`timezone.ts`), pemetaan ikon (`iconMap.ts`), deteksi iOS PWA (`iosPwa.ts`), registrasi Service Worker (`pwaSw.ts`), dan preload rute (`routePreload.ts`). |
| `public/` | Aset statis PWA (`manifest.json`, `sw.js`), master logo vektor (`logo.svg`), favicon dan ikon aplikasi (`favicon.png`, `icons/`), serta berkas discovery (`llms.txt`, `.well-known/ard.json`, `.well-known/ai-catalog.json`). |
| `android/` | Proyek native Capacitor (`id.dompetku.dompetku`), konfigurasi keamanan `MainActivity.java`, plugin ekspor lokal `FileExportPlugin.java`, adaptive icon dan splash screen Konsep 3 di `res/`, serta konfigurasi R8 release di `app/build.gradle`. |

## Model data Cloud Firestore

Seluruh data pengguna terisolasi di bawah dokumen `users/{uid}` dengan validasi kepemilikan dan skema ketat di `firestore.rules`.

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

Penjelasan ringkas tiap koleksi aktif:

- `users/{uid}` menyimpan profil dasar (`email`, `full_name`, `avatar_url`), mata uang bawaan `IDR`, zona waktu (`Asia/Jakarta` secara bawaan), dan status `seeded`. Saat login pertama, `seeder.ts` membuat satu dompet awal `Tunai` serta 13 kategori bawaan (7 pengeluaran, 6 pemasukan).
- `wallets` menyimpan akun `cash`, `bank`, `ewallet`, `savings`, dan `other` beserta `initial_balance`, `current_balance`, dan status arsip (`is_archived`). Penghapusan paksa diblokir oleh `firestore.rules` kecuali saat reset data penuh atau penghapusan akun (`seeded == false`) agar riwayat transaksi tidak kehilangan referensi.
- `categories` memisahkan kategori `income` dan `expense`. Sama seperti dompet, kategori dinonaktifkan lewat arsip dan tidak dihapus sembarangan.
- `transactions` mencatat `income`, `expense`, dan entri lama `transfer` (baca dan hapus saja). Pencatatan, perubahan, dan penghapusan dijalankan lewat `runTransaction` Firestore agar saldo dompet (`current_balance`) dan dokumen ringkasan bulanan (`monthly_aggregates/{YYYY-MM}`) selalu berubah secara atomik.
- `budgets` menyimpan batas pengeluaran bulanan per kategori pengeluaran (`monthly_limit`, `alert_threshold_pct` 50 sampai 100 persen, dan opsi `rollover_enabled`).
- `monthly_aggregates` menyimpan total pemasukan, total pengeluaran, arus kas bersih, jumlah transaksi, dan rekap per kategori tiap periode `YYYY-MM` agar Dashboard dan Analitik tidak perlu memindai seluruh riwayat setiap kali dimuat.
- `bills` menyimpan tagihan rutin bulanan dengan `due_day` (1 sampai 31), `next_due_date`, dan `last_paid_period`. Pembayaran tagihan membuat transaksi pengeluaran secara atomik lalu memajukan jatuh tempo ke bulan berikutnya sambil mempertahankan `due_day` asli (tanggal 29 sampai 31 otomatis menyesuaikan akhir bulan pada bulan pendek).
- `installments` menyimpan rencana cicilan bertenor (`weekly` atau `monthly`), jumlah yang sudah dibayar (`paid_count`), dan `total_tenor`.
- `goals` menyimpan target tabungan yang terhubung ke salah satu dompet aktif lengkap dengan `target_amount`, `current_amount`, dan `target_date`.

Empat koleksi legacy (`recurring_rules`, `tx_templates`, `debts`, `category_rules`) dibiarkan pada mode `read` dan `delete` saja di `firestore.rules` untuk mendukung pembersihan menyeluruh saat reset data atau penghapusan akun.

## Alur autentikasi, offline, dan pembersihan sesi

### Autentikasi lintas platform

- Di web, `LoginPage.tsx` menyediakan login Email/Password, pendaftaran akun baru, reset kata sandi, serta login Google (Google Identity Services pada tampilan mobile web, atau `signInWithPopup` dengan fallback `signInWithRedirect` yang dijaga flag `dompetku_auth_redirect_pending` di `sessionStorage` agar iframe auth tidak dimuat pada kunjungan biasa).
- Di Android APK, `authService.ts` memakai `SocialLogin.login` dengan opsi `style: 'standard'` dan `forcePrompt: true`. Opsi ini memanggil `GetSignInWithGoogleOption` pada Android Credential Manager sehingga bottom sheet sistem selalu menampilkan semua akun Google yang terpasang di perangkat, lalu menukar `idToken` ke Firebase Auth lewat `signInWithCredential`.
- Pada `LoginPage.tsx` versi desktop (`>= 640px`), panel Masuk (`left: 0`) dan Daftar (`left: 50%`) berada di sisi terpisah dengan satu tirai geser (`420ms var(--ease-drawer)`) dan crossfade teks terpisah, sehingga perpindahan cepat tidak saling menumpuk.

### Mode offline dan sinkronisasi antrean

Firestore diinisialisasi dengan `persistentLocalCache` (`persistentSingleTabManager` di native Android dan `persistentMultipleTabManager` di web). Ketika transaksi baru dicatat saat perangkat offline, `transactionService.ts` menyimpannya ke IndexedDB `dompetku_outbox_v1` (store `pending_transactions`) dengan `clientRequestId` unik. Begitu koneksi pulih atau aplikasi kembali aktif, `DompetkuProvider` menjalankan `syncPendingOutboxTransactions()` secara otomatis dan menjaga agar tidak ada penulisan ganda.

### Urutan keluar akun dan hapus akun

Saat pengguna keluar atau menghapus akun permanen, `authService.ts` menjalankan pembersihan berurutan: menghapus cache seed, `clearStoreCache()`, cache periode agregat, zona waktu aktif, toast, kunci sensitif di `localStorage`, antrean outbox, jadwal notifikasi lokal, logout Google native, `firebaseSignOut`, `wipeFirestoreLocalPersistence()` (`terminate` lalu `clearIndexedDbPersistence`), serta pembersihan cache dinamis Service Worker.

## Arsitektur keamanan

1. Isolasi dan validasi server: setiap jalur di `firestore.rules` memeriksa `request.auth.uid == userId`, membatasi daftar field yang diizinkan (`keys().hasOnly`), rentang nominal (`0.01` sampai `1e12`), panjang catatan (maksimal 280 karakter), serta kesesuaian tipe kategori dengan jenis transaksi.
2. Kunci PIN lokal (`src/services/appSecurityService.ts` & `src/components/AppLockGate.tsx`): PIN 4 sampai 8 digit di-hash menggunakan PBKDF2-HMAC-SHA256 sebanyak 100.000 iterasi dengan salt acak 16 byte dan verifikasi constant-time. Lima kegagalan beruntun memicu lockout eksponensial. Aplikasi juga mengunci ulang secara otomatis setelah idle di foreground atau jeda di background.
3. Pengamanan Web & Hosting: `firebase.json` dan `vite.config.ts` menerapkan `Content-Security-Policy`, `X-Frame-Options: DENY`, `Cross-Origin-Opener-Policy: same-origin-allow-popups`, `Strict-Transport-Security`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, dan `Permissions-Policy`. Ekspor Excel (`excelReportService.ts`) menyaring karakter awal `=`, `+`, `-`, `@` untuk mencegah injeksi formula.
4. Pengamanan Android (`MainActivity.java` & `android/app/build.gradle`): mengaktifkan `FLAG_SECURE` untuk mencegah tangkapan layar dan kebocoran pratinjau di daftar aplikasi terkini, mengaktifkan `setFilterTouchesWhenObscured(true)` terhadap serangan overlay/tapjacking, menonaktifkan debugging WebView di build release, serta mengaktifkan R8 `minifyEnabled` dan `shrinkResources` dengan kewajiban keystore produksi (`android/key.properties`).

## Sistem visual, aset, dan pengujian

Identitas visual aplikasi memakai palet Tema 7 (Aegean Cerulean `#0369A1`, Deep `#0C4A6E`, permukaan latar `#F3F7FA`, aksen lembut `#E0F2FE`) yang didefinisikan di `src/styles/tokens.css`. Warna diagram arus kas dikunci tetap memakai hijau Masuk (`#047857`) dan merah Keluar (`#DC2626`) dengan batang terpisah berdampingan serta tampilan nominal Rupiah penuh di semua grafik.

Logo dan ikon aplikasi memakai desain Konsep 3 (Pocket Coin Seal) yang bersumber dari vektor yang sama di `public/logo.svg`, `src/components/BrandLogo.tsx`, `public/favicon.png`, `public/icons/*` (termasuk varian maskable), `android/app/src/main/res/drawable-v24/ic_launcher_foreground.xml`, `values/ic_launcher_background.xml`, 15 berkas `mipmap-*`, dan 11 berkas `splash.png`.

Pengujian otomatis dijalankan menggunakan Vitest 5.1, Testing Library, dan jsdom dengan total 17 berkas uji (90 kasus uji) yang mencakup logika transaksi, agregat, anggaran, zona waktu, hashing PIN, autentikasi native/web, form pemasukan/pengeluaran terpisah, pemilih kalender tagihan, ekspor Excel, dan antrean offline. Pipeline CI di `.github/workflows/android-apk.yml` menjalankan `npm run typecheck`, `npm test`, `npm run build`, dan `npm audit` pada push/PR ke `main`, serta build APK Debug dan signed Release melalui `workflow_dispatch`.
