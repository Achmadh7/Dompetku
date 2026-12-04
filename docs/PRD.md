# Product Requirements Document (PRD) Dompetku

Versi 1.0 (4 Desember 2026), disetujui untuk tahap desain dan implementasi.  
Platform target: Flutter (Android dan Web PWA untuk pengguna iOS) dengan backend online Supabase (Auth, PostgreSQL, Row Level Security, RPC, Realtime) dan desain Material 3 (mode terang dan gelap).

## 1. Ringkasan eksekutif dan visi produk

### Latar belakang masalah
Banyak orang kesulitan melacak ke mana uang mereka keluar setiap bulan dan berapa sisa arus kas bersih (*net cashflow*). Catatan sering tersebar di banyak aplikasi atau *spreadsheet* yang lambat diisi saat bertransaksi. Di sisi lain, pengguna iPhone tidak selalu ingin memasang aplikasi baru dari App Store padahal membutuhkan akses cepat lewat Progressive Web App (PWA), sementara penyimpanan lokal berisiko hilang saat berganti perangkat.

### Visi produk
Dompetku adalah aplikasi pencatat keuangan pribadi multi-dompet untuk memantau pemasukan, pengeluaran, dan arus kas bulanan dari Android maupun iPhone lewat Safari PWA, dengan antarmuka Material 3 dan data tersinkronisasi penuh secara online di Supabase.

### Tujuan dan metrik keberhasilan (KPI)
| Metrik | Target MVP | Cara pengukuran |
| --- | --- | --- |
| Time-to-Log Transaction | <= 10 detik dari buka app hingga tersimpan | Durasi interaksi tombol `+ Catat` hingga konfirmasi database |
| Monthly Insight Clarity | Transfer tidak masuk ke total income/expense | Verifikasi query RPC terhadap mutasi saldo dompet |
| iOS PWA Installability | Bisa dipasang lewat Add to Home Screen Safari | Uji langsung di iPhone nyata dalam mode standalone |
| Data Consistency | Tidak ada selisih antara transaksi dan saldo dompet | Trigger atomik PostgreSQL dan uji integritas saldo |
| API Latency (Full Online) | < 500 ms (p95) untuk simpan dan muat ringkasan | Pemantauan PostgREST dan RPC latency di Supabase |

## 2. Target pengguna dan persona

Target utamanya adalah pekerja, *freelancer*, mahasiswa, atau individu di Indonesia yang memiliki beberapa sumber dana (uang tunai, rekening bank, e-wallet) dan ingin mengetahui kondisi arus kas bulanan dengan cepat.

1. Rina (27 tahun, karyawan swasta, pengguna iPhone lewat Safari PWA). Ia memiliki rekening gaji (BCA), e-wallet untuk transaksi harian (GoPay/OVO), dan uang tunai. Ia ingin memasang Dompetku ke *Home Screen* iPhone lewat Safari tanpa mengunduh aplikasi toko, lalu melihat perbandingan gaji versus pengeluaran setiap akhir bulan.
2. Bima (24 tahun, *freelancer*, pengguna Android dan web desktop). Ia sering mencatat pengeluaran lewat HP di luar rumah lalu membuka grafik analitik bulanan di layar laptop dengan akun Google yang sama.

## 3. Ruang lingkup produk

### Fitur MVP (Versi 1.0)
1. Autentikasi Google Sign-In (Supabase Auth) dengan OAuth 2.0 PKCE serta pembuatan profil, dompet awal `Tunai`, dan kategori default bahasa Indonesia otomatis saat masuk pertama kali.
2. Pengelolaan multi-dompet (`Tunai`, `Bank`, `E-Wallet`, `Tabungan`, `Lainnya`) termasuk ubah saldo awal dan pengarsipan dompet, ditambah fitur transfer antar dompet yang tidak memengaruhi laporan pemasukan atau pengeluaran bulanan.
3. Pencatatan, edit, dan hapus transaksi (`Pengeluaran`, `Pemasukan`, `Transfer`) lewat form cepat berformat Rupiah dengan penyesuaian saldo atomik di server.
4. Dashboard ringkasan bulanan (`< Nov 2026 | Des 2026 >`) yang memuat total pemasukan, total pengeluaran, arus kas bersih, total saldo gabungan seluruh dompet aktif, daftar dompet horizontal, serta riwayat transaksi per tanggal dengan filter dan pencarian.
5. Halaman analitik bulanan berisi indikator perbandingan terhadap bulan sebelumnya (*Month-over-Month*), grafik batang tren 6 bulan, dan Donut Chart rincian kategori yang bisa diketuk untuk melihat daftar transaksinya.
6. Antarmuka Material 3 adaptif (mobile, tablet, desktop) dalam mode terang dan gelap, lengkap dengan status loading, kosong, error, dan offline.
7. Konfigurasi Web PWA untuk iOS (`viewport-fit=cover`, `apple-touch-icon`, meta status bar, safe area, serta panduan pasang di Safari).

### Di luar cakupan MVP (Fase 2)
Fitur berikut ditunda ke rilis berikutnya agar versi awal ringkas dan cepat dipakai: anggaran/budgeting per kategori, transaksi berulang otomatis, ekspor CSV atau PDF, lampiran foto struk ke Supabase Storage, siklus tutup buku kustom (misalnya tanggal gajian), dompet bersama keluarga, dan konversi multi-mata uang selain `IDR`.

## 4. Arsitektur sistem dan alur data

### Arsitektur online
```mermaid
flowchart LR
    subgraph Client["Flutter Client (Android / iOS Safari PWA / Desktop Web)"]
        UI["Material 3 Adaptive UI"]
        State["State Management & Connectivity Guard"]
    end

    subgraph Supabase["Supabase Cloud (Full Online)"]
        Auth["Supabase Auth (Google OAuth PKCE)"]
        API["PostgREST API & RPC Functions"]
        RT["Supabase Realtime (CDC)"]
        DB["PostgreSQL + RLS + Triggers"]
    end

    UI <--> State
    State -->|OAuth Login / Token Refresh| Auth
    State -->|HTTPS CRUD & Monthly RPC| API
    API <--> DB
    DB -->|Wal Changes| RT
    RT -->|Live Sync Updates| State
```

### Alur autentikasi Google Sign-In dan auto-provisioning
```mermaid
sequenceDiagram
    actor User as Pengguna (iOS PWA / Web / Mobile)
    participant App as Flutter App
    participant SupaAuth as Supabase Auth
    participant Google as Google OAuth
    participant DB as PostgreSQL (Trigger)

    User->>App: Ketuk "Masuk dengan Google"
    App->>SupaAuth: signInWithOAuth(google, PKCE)
    SupaAuth->>Google: Redirect ke layar izin Google
    Google-->>SupaAuth: Authorization Code
    SupaAuth->>DB: Insert row ke auth.users (jika user baru)
    DB->>DB: Trigger handle_new_user() buat Profile + Dompet Tunai + Kategori Default
    SupaAuth-->>App: Redirect kembali dengan PKCE Code -> Session JWT
    App->>User: Masuk ke Dashboard Beranda bulan berjalan
```

> [!WARNING]
> Pada Safari iOS mode standalone (*Add to Home Screen*), jendela popup (`window.open`) sering diblokir atau menyimpan sesi terpisah dari kontainer PWA. Gunakan alur PKCE *same-window redirect* dengan URL redirect yang identik dengan domain PWA, dan lakukan pengujian langsung pada iPhone nyata.

### Model data
```mermaid
erDiagram
    PROFILES ||--o{ WALLETS : memiliki
    PROFILES ||--o{ CATEGORIES : memiliki
    PROFILES ||--o{ TRANSACTIONS : mencatat
    WALLETS ||--o{ TRANSACTIONS : sumber_dana
    WALLETS ||--o{ TRANSACTIONS : tujuan_transfer
    CATEGORIES ||--o{ TRANSACTIONS : mengelompokkan

    PROFILES {
        uuid id PK
        text email
        text full_name
        text avatar_url
        char currency
        text timezone
    }
    WALLETS {
        uuid id PK
        uuid user_id FK
        text name
        wallet_type type
        numeric initial_balance
        numeric current_balance
        text color_hex
        text icon_name
        boolean is_archived
    }
    CATEGORIES {
        uuid id PK
        uuid user_id FK
        text name
        category_type type
        text icon_name
        text color_hex
        boolean is_default
        boolean is_archived
    }
    TRANSACTIONS {
        uuid id PK
        uuid user_id FK
        uuid wallet_id FK
        uuid destination_wallet_id FK
        uuid category_id FK
        transaction_type type
        numeric amount
        timestamptz transaction_date
        text note
    }
```

## 5. Spesifikasi fungsional dan user stories

### F-01: Autentikasi dan onboarding pengguna
Sebagai pengguna, saya ingin masuk memakai akun Google agar seluruh dompet dan catatan keuangan tersimpan online.

Kriteria penerimaan:
1. Halaman login menampilkan ikon Dompetku, penjelasan singkat aplikasi, dan tombol utama "Masuk dengan Google".
2. Saat koneksi internet mati, aplikasi menampilkan pesan kegagalan yang jelas serta tidak membiarkan pengguna bingung dengan spinner tanpa akhir.
3. Akun baru otomatis dibuatkan profil, 1 dompet `Tunai` bersaldo `Rp 0`, 7 kategori pengeluaran default, dan 6 kategori pemasukan default.
4. Saat dibuka di browser Safari iOS biasa (belum dipasang ke layar utama), aplikasi menampilkan banner panduan instalasi yang bisa ditutup oleh pengguna.

### F-02: Manajemen multi-dompet dan transfer antar dompet
Sebagai pengguna dengan beberapa sumber dana, saya ingin memantau saldo tiap dompet dan memindahkan saldo antar dompet tanpa mengacaukan laporan pengeluaran bulanan.

Kriteria penerimaan:
1. Pengguna dapat membuat dompet dengan nama (1 sampai 60 karakter), tipe (`Tunai`, `Bank`, `E-Wallet`, `Tabungan`, `Lainnya`), saldo awal, warna, dan ikon.
2. Mengubah saldo awal dompet otomatis menyesuaikan `current_balance` secara proporsional di server.
3. Mengarsipkan dompet (`is_archived = true`) menyembunyikannya dari form pencatatan baru tanpa menghapus riwayat transaksi di laporan bulan-bulan lama.
4. Transfer antar dompet mewajibkan dompet tujuan berbeda dari dompet sumber dan nominal lebih dari 0, memindahkan saldo secara atomik dalam satu transaksi database, serta tidak masuk ke total pemasukan atau pengeluaran bulanan. Biaya admin bank (jika ada) dicatat terpisah sebagai transaksi pengeluaran.

### F-03: Pencatatan, edit, dan hapus transaksi
Sebagai pengguna, saya ingin mencatat transaksi dalam beberapa ketukan saja.

Kriteria penerimaan:
1. Tombol `+ Catat` membuka Modal Bottom Sheet (mobile) atau Dialog (tablet/desktop).
2. Segmented control menyediakan pilihan `Pengeluaran` (default), `Pemasukan`, dan `Transfer`.
3. Input nominal memakai keyboard angka, otomatis memformat pemisah ribuan Indonesia (`150000` menjadi `150.000`), dan wajib lebih dari 0.
4. Pilihan kategori tersaring otomatis mengikuti tipe transaksi dan hanya menampilkan kategori aktif.
5. Mengedit atau menghapus transaksi otomatis membalikkan dampak saldo lama dan menerapkan dampak saldo baru di server.

### F-04: Dashboard bulanan dan riwayat transaksi
Sebagai pengguna, saya ingin langsung melihat total pemasukan, total pengeluaran, selisih bersih bulan ini, dan rincian harian saat membuka aplikasi.

Kriteria penerimaan:
1. Pemilih bulan berada di bagian atas Beranda dan Analitik, default mengikuti bulan berjalan di zona waktu `Asia/Jakarta`.
2. Kartu ringkasan menampilkan Arus Kas Bersih beserta badge status (`Surplus`, `Defisit`, atau `Seimbang`), Pemasukan, Pengeluaran, dan Total Saldo Semua Dompet.
3. Strip dompet menampilkan saldo terkini tiap dompet aktif dengan tautan cepat ke menu Dompet.
4. Daftar transaksi dikelompokkan berdasarkan tanggal (`Hari ini`, `Kemarin`, atau tanggal lengkap Indonesia) dengan filter dompet, filter tipe, dan pencarian teks catatan.

### F-05: Analitik dan grafik bulanan
Sebagai pengguna, saya ingin melihat perbandingan tren antar bulan dan persentase kategori pengeluaran terbesar.

Kriteria penerimaan:
1. Kartu perbandingan menampilkan selisih persentase pengeluaran dan pemasukan terhadap bulan sebelumnya (atau menyatakan belum ada pembanding bila bulan sebelumnya nol).
2. Grafik batang menampilkan pemasukan vs pengeluaran selama 6 bulan berurutan berakhir pada bulan terpilih dengan tooltip interaktif.
3. Donut Chart menampilkan proporsi kategori (toggle `Pengeluaran` / `Pemasukan`) beserta daftar peringkat persentase dan nominal yang bisa diketuk untuk membuka daftar transaksi kategori tersebut.

### F-06: Manajemen kategori dan pengaturan
Sebagai pengguna, saya ingin menyesuaikan daftar kategori serta tema aplikasi.

Kriteria penerimaan:
1. Kategori default bahasa Indonesia tersedia otomatis saat akun dibuat (Pengeluaran: Makan & Minum, Transportasi, Belanja, Tagihan & Utilitas, Kesehatan, Hiburan, Lainnya; Pemasukan: Gaji, Bonus & THR, Bisnis & Sampingan, Investasi, Hadiah, Lainnya).
2. Pengguna dapat menambah, mengubah, dan mengarsipkan kategori kustom.
3. Pengguna dapat mengganti tema (`Sistem`, `Terang`, `Gelap`) dan keluar dari akun melalui dialog konfirmasi.

## 6. Spesifikasi UI/UX Material 3

Tema utama dibangun dengan `ColorScheme.fromSeed` memakai warna benih `#0F766E` untuk mode terang dan gelap, dilengkapi warna semantik Pemasukan (hijau zamrud) dan Pengeluaran (merah terakota) yang lolos kontras WCAG AA (minimal 4.5:1 teks normal). Seluruh angka nominal Rupiah memakai `FontFeature.tabularFigures()` agar digit sejajar vertikal.

Tata letak adaptif mengikuti tiga breakpoint lebar layar:

| Lebar layar | Perangkat | Pola navigasi Material 3 | Struktur konten |
| --- | --- | --- | --- |
| `< 600 dp` | Smartphone (iOS PWA / Android) | `NavigationBar` di bawah (4 tab) + `FAB` (`Catat`) | 1 kolom vertikal, form via `ModalBottomSheet` |
| `600-1023 dp` | Tablet / iPad | `NavigationRail` berlabel di kiri + `FAB` | Layout lebar nyaman dengan grid 2 kolom di Dompet |
| `>= 1024 dp` | Desktop Web | `NavigationRail` yang dapat diperluas/diciutkan + `FAB` | Kolom ringkasan berdampingan dengan daftar/grafik, form via `Dialog` |

Setiap layar yang memuat data menyediakan empat state standar: indikator loading dengan keterangan proses, tampilan data, tampilan kosong disertai penyebab dan tombol aksi, serta tampilan error dengan tombol `Coba lagi` dan banner offline di bagian atas saat jaringan terputus.

## 7. Spesifikasi teknis online dan keamanan Supabase

Seluruh operasi baca dan tulis memakai Supabase HTTPS API tanpa cache lokal SQLite/Drift, dilengkapi channel Supabase Realtime pada tabel `wallets` dan `transactions` agar perubahan antar perangkat tersinkron otomatis.

Keamanan di sisi server dijaga oleh Row Level Security (`auth.uid() = user_id`) pada seluruh tabel, validasi kepemilikan `wallet_id`, `destination_wallet_id`, dan `category_id` (anti-IDOR), proteksi kolom `wallets.current_balance` lewat trigger database, serta parameter `p_timezone` (`Asia/Jakarta`) pada seluruh fungsi analitik agar transaksi awal bulan di Indonesia tidak tergeser ke bulan sebelumnya akibat UTC.

| Operasi | Mekanisme Supabase | Keterangan |
| --- | --- | --- |
| Login Google | `supabase.auth.signInWithOAuth` | PKCE flow dengan auto-trigger profil, dompet awal, dan kategori |
| Daftar dompet aktif | PostgREST `SELECT wallets` | Filter `is_archived = false`, urut `sort_order, created_at` |
| Daftar transaksi bulanan | PostgREST `SELECT transactions` | Join `wallets` dan `categories`, rentang tanggal bulan terpilih |
| Tambah / ubah / hapus transaksi | PostgREST `INSERT / UPDATE / DELETE` | Trigger atomik memperbarui `wallets.current_balance` |
| Ringkasan bulanan | `RPC get_monthly_summary` | Pemasukan, pengeluaran, arus kas bersih, bulan lalu, total saldo |
| Tren 6 bulan | `RPC get_monthly_cashflow_trend` | Deret 6 bulan lengkap untuk grafik batang |
| Breakdown kategori | `RPC get_monthly_category_breakdown` | Agregasi nominal, jumlah transaksi, dan persentase kategori |

## 8. Spesifikasi teknis Flutter Web PWA untuk iOS

1. Berkas `web/manifest.json` memakai `display: "standalone"`, `start_url: "/"`, serta ikon `192x192` dan `512x512` (termasuk varian maskable).
2. Berkas `web/index.html` menyertakan `<meta name="apple-mobile-web-app-capable" content="yes">`, `apple-touch-icon.png` ukuran 180x180 berlatar solid tanpa transparansi, `theme-color` terpisah untuk mode terang dan gelap, serta `viewport-fit=cover` tanpa `user-scalable=no`.
3. Seluruh tampilan Flutter memakai `SafeArea` agar tidak tertutup notch, Dynamic Island, atau Home Indicator iPhone.
4. CSS dasar menonaktifkan sorotan ketuk abu-abu (`-webkit-tap-highlight-color: transparent`), mematikan tarik-untuk-muat-ulang browser (`overscroll-behavior: none`), dan menjaga ukuran input minimal `16px` agar Safari tidak melakukan auto-zoom saat mengetik.
5. Splash loader HTML ringan tampil sebelum frame pertama Flutter dirender agar pengguna tidak melihat layar putih kosong di jaringan seluler.

## 9. Struktur proyek Flutter

```text
lib/
├── main.dart
├── app/
│   ├── app.dart                  # MaterialApp.router dan konfigurasi tema Material 3
│   ├── adaptive_shell.dart       # Navigasi adaptif mobile, tablet, dan desktop
│   ├── router.dart               # GoRouter dan guard autentikasi
│   └── theme/
│       └── app_theme.dart        # ColorScheme.fromSeed, FinanceColors, dan ThemeMode
├── core/
│   ├── config/                   # Pembacaan --dart-define SUPABASE_URL & ANON_KEY
│   ├── data/                     # Interface repository, implementasi Supabase, dan provider
│   ├── network/                  # Pemantau status konektivitas
│   ├── utils/                    # Formatter Rupiah, tanggal Indonesia, parser JSON, iOS PWA
│   └── widgets/                  # Banner offline, status view, pemilih bulan, panduan iOS
└── features/
    ├── auth/                     # Layar setup Supabase dan login Google
    ├── dashboard/                # Ringkasan bulanan, dompet aktif, dan riwayat transaksi
    ├── transactions/             # Model dan form catat/ubah/hapus transaksi
    ├── analytics/                # Grafik tren 6 bulan, donut kategori, dan drill-down
    ├── wallets/                  # Pengelolaan multi-dompet
    └── settings/                 # Pengaturan tema, kategori kustom, dan keluar akun
```

## 10. Rencana pengujian

1. Keamanan dan integritas database: pastikan User A tidak bisa membaca atau menyisipkan transaksi ke dompet User B, pastikan mutasi `income`, `expense`, dan `transfer` menghasilkan saldo yang cocok, serta uji transaksi perbatasan bulan pada `get_monthly_summary`.
2. Fungsional dan responsivitas UI: uji 3 ukuran layar (mobile, tablet, desktop), mode terang dan gelap, serta kondisi loading, kosong, error, dan offline.
3. Perangkat nyata iOS Safari PWA: pasang aplikasi ke Home Screen iPhone lewat Safari, uji login Google dari ikon Home Screen dalam mode standalone, periksa `SafeArea`, dan uji input nominal tanpa auto-zoom.
