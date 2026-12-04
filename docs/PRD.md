# Product Requirements Document (PRD) — Dompetku

**Versi Dokumen:** 1.0  
**Tanggal:** 4 Desember 2026  
**Status:** Disetujui untuk Fase Desain & Implementasi  
**Platform Target:** Flutter (Android / Mobile + Web PWA untuk Pengguna iOS)  
**Backend:** Full Online — Supabase (Auth, PostgreSQL, Row Level Security, RPC, Realtime)  
**Desain UI/UX:** Material 3 (Adaptive Light & Dark Mode)

---

## 1. Ringkasan Eksekutif & Visi Produk

### 1.1 Latar Belakang Masalah
Banyak orang kesulitan mengetahui ke mana uang mereka pergi setiap bulan dan berapa sisa arus kas bersih (*net cashflow*) mereka. Masalah yang sering terjadi saat mencatat keuangan sehari-hari:
- Catatan tersebar di beberapa aplikasi atau *spreadsheet* yang lambat diisi saat sedang bertransaksi.
- Pengguna iPhone sulit mengakses aplikasi Android pribadi atau tidak ingin mengunduh aplikasi berat dari App Store, padahal membutuhkan akses instan layaknya aplikasi *native* melalui **Progressive Web App (PWA)**.
- Penyimpanan lokal (*offline-only*) berisiko hilang saat ganti perangkat, sehingga dibutuhkan pencatatan terpusat secara **full online** agar data selalu sinkron antar perangkat secara *real-time*.

### 1.2 Visi Produk
**Dompetku** adalah aplikasi manajemen keuangan pribadi *multi-dompet* yang cepat, modern, dan responsif untuk membantu pengguna memantau **pemasukan**, **pengeluaran**, dan **arus kas bulanan** secara jelas dari mana saja—baik di Android maupun di iPhone melalui Safari PWA—dengan tampilan **Material 3** yang bersih dan data *real-time* di **Supabase**.

### 1.3 Tujuan & Metrik Keberhasilan (KPI)
| Metrik | Target MVP | Cara Pengukuran |
| --- | --- | --- |
| **Time-to-Log Transaction** | ≤ 10 detik dari buka app hingga tersimpan | Durasi interaksi tombol `+ Catat` hingga konfirmasi DB |
| **Monthly Insight Clarity** | 100% akurat (Transfer tidak dihitung income/expense) | Verifikasi query RPC vs mutasi saldo dompet |
| **iOS PWA Installability** | Dapat di-install via *Add to Home Screen* Safari | Uji langsung di iPhone nyata (Safari standalone mode) |
| **Data Consistency** | 0 selisih antara riwayat transaksi dan saldo dompet | Trigger atomik PostgreSQL & uji integritas saldo |
| **API Latency (Full Online)** | < 500 ms (p95) untuk simpan transaksi & muat ringkasan | Monitoring Supabase PostgREST & RPC latency |

---

## 2. Target Pengguna & Persona

### 2.1 Target Pengguna Utama
Individu (pekerja, *freelancer*, mahasiswa, atau rumah tangga perorangan) di Indonesia yang memiliki lebih dari satu sumber dana (misalnya uang tunai, rekening bank, dan e-wallet) dan ingin mengetahui kondisi keuangan bulanan secara instan.

### 2.2 Persona Pengguna
1. **Rina (27 tahun, Karyawan Swasta, Pengguna iPhone — iOS PWA):**
   - Punya rekening gaji (BCA), e-wallet untuk jajan/transport (GoPay/OVO), dan uang tunai.
   - Ingin ikon Dompetku ada di *Home Screen* iPhone lewat Safari PWA tanpa perlu ribet install IPA/App Store.
   - Setiap akhir bulan ingin melihat perbandingan total gaji vs pengeluaran dan kategori mana yang paling boros.
2. **Bima (24 tahun, Freelancer, Pengguna Android & Laptop Web):**
   - Sering mencatat pengeluaran di HP saat di luar rumah dan mengecek grafik analitik bulanan di layar laptop lebih besar.
   - Membutuhkan data **full online** yang otomatis sinkron saat login dengan akun Google yang sama.

---

## 3. Ruang Lingkup Produk (Scope)

### 3.1 In-Scope MVP (Versi 1.0)
1. **Autentikasi Google Sign-In (Supabase Auth):**
   - Login satu klik dengan Google (OAuth 2.0 PKCE).
   - Auto-provisioning profil pengguna, 1 dompet awal (`Tunai`), dan daftar kategori default bahasa Indonesia saat login pertama.
2. **Manajemen Multi-Dompet & Transfer:**
   - Membuat, mengubah nama/ikon/warna/saldo awal, dan mengarsipkan dompet (Tunai, Bank, E-Wallet, Tabungan, Lainnya).
   - Mencatat **Transfer antar dompet** (mis. tarik tunai ATM atau top-up e-wallet) yang memindahkan saldo tanpa memengaruhi laporan Pemasukan/Pengeluaran bulanan.
3. **Pencatatan Transaksi Pemasukan & Pengeluaran:**
   - Form cepat (*Quick-Add*) dengan nominal format Rupiah (`Rp`), pilihan tipe (`Pengeluaran`, `Pemasukan`, `Transfer`), dompet, kategori, tanggal & waktu, serta catatan opsional.
   - Edit dan hapus transaksi dengan penyesuaian saldo dompet otomatis secara atomik di server.
4. **Dashboard Ringkasan & Riwayat Bulanan:**
   - Navigasi pemilih bulan (`< Nov 2026 | Des 2026 >`).
   - Kartu ringkasan bulan terpilih: **Total Pemasukan**, **Total Pengeluaran**, **Arus Kas Bersih (Selisih)**, serta **Total Saldo Gabungan** seluruh dompet aktif.
   - Daftar transaksi bulanan dikelompokkan berdasarkan tanggal dengan filter dompet, filter tipe/kategori, dan pencarian catatan.
5. **Analitik & Grafik Bulanan:**
   - **Grafik Tren 6 Bulan:** Grouped bar chart perbandingan Pemasukan vs Pengeluaran selama 6 bulan terakhir.
   - **Breakdown Kategori Bulanan:** Donut/Pie chart + daftar peringkat persentase per kategori (terpisah untuk Pengeluaran dan Pemasukan) dengan *drill-down* ke daftar transaksi kategori tersebut.
   - **Indikator Perbandingan Bulan Sebelumnya (*Month-over-Month*):** Persentase kenaikan/penurunan pengeluaran & pemasukan dibanding bulan lalu.
6. **UI/UX Material 3 & Adaptif (Mobile + Web/PWA):**
   - `ColorScheme.fromSeed`, Light & Dark Mode, tata letak adaptif (`NavigationBar` / `NavigationRail` / `NavigationDrawer`), *skeleton loading*, *empty state*, *error retry*, dan *offline banner*.
7. **Kesiapan PWA iOS & Full Online:**
   - Manifest & meta tags khusus iOS Safari (`viewport-fit=cover`, `apple-touch-icon`, status bar, safe area), panduan instalasi *Add to Home Screen*, serta pencegahan penulisan data saat koneksi internet terputus.

### 3.2 Out-of-Scope MVP (Roadmap Fase 2 / Mendatang)
Fitur berikut sengaja dikeluarkan dari MVP agar rilis pertama fokus, cepat, dan mudah digunakan:
- **Anggaran / Budgeting Bulanan:** Batas limit per kategori beserta notifikasi peringatan.
- **Transaksi Berulang (*Recurring*):** Penjadwalan otomatis gaji bulanan, cicilan, dan langganan.
- **Ekspor Laporan:** Unduh laporan bulanan ke format CSV atau PDF.
- **Lampiran Foto Struk:** Upload gambar struk transaksi ke Supabase Storage.
- **Custom Payday Cycle:** Pengaturan tanggal tutup buku bulanan kustom (mis. tanggal 25 ke 24).
- **Dompet Bersama (*Shared/Family Wallet*):** Kolaborasi beberapa akun dalam satu dompet.
- **Multi-Mata Uang Aktif & Konversi Kurs Otomatis:** MVP berfokus pada `IDR` sebagai mata uang utama.

---

## 4. Arsitektur Sistem & Alur Data

### 4.1 Arsitektur Tingkat Tinggi (Full Online)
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

### 4.2 Alur Autentikasi Google Sign-In & Auto-Provisioning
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
> **Catatan Implementasi Kritis untuk iOS PWA:** Di iOS Safari mode *standalone* (ikon dari *Home Screen*), membuka jendela popup (`window.open`) sering diblokir atau membuat penyimpanan sesi terisolasi dari kontainer PWA. Gunakan alur **PKCE same-window redirect** dengan URL redirect yang identik dengan domain PWA, dan lakukan pengujian langsung pada perangkat iPhone nyata (*real hardware*). Bila pada versi iOS tertentu redirect keluar kontainer PWA menimbulkan kendala, pertimbangkan menambahkan **Email OTP** sebagai metode cadangan pada rilis lanjutan.

### 4.3 Model Data (Entity-Relationship Diagram)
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

---

## 5. Spesifikasi Fungsional & User Stories

### F-01: Autentikasi & Onboarding Pengguna
- **User Story:** Sebagai pengguna baru atau lama, saya ingin masuk menggunakan akun Google saya agar seluruh data dompet dan catatan keuangan saya langsung tersimpan online dan aman.
- **Acceptance Criteria:**
  1. Halaman login menampilkan logo Dompetku, ringkasan nilai produk singkat, dan tombol utama Material 3 **"Lanjutkan dengan Google"**.
  2. Jika koneksi internet mati saat mencoba login, aplikasi menampilkan pesan error yang ramah beserta tombol **Coba Lagi**.
  3. Pengguna baru otomatis mendapatkan profil, 1 dompet default (`Tunai`, saldo `Rp 0`), 7 kategori pengeluaran default, dan 6 kategori pemasukan default tanpa harus input manual satu per satu.
  4. Khusus saat diakses melalui Safari iOS dalam mode browser biasa (bukan *standalone*), aplikasi menampilkan banner/sheet panduan opsional: *"Pasang Dompetku ke Layar Utama iPhone"* (dengan instruksi ketuk ikon *Share* → *Add to Home Screen*) yang bisa ditutup oleh pengguna.

### F-02: Manajemen Multi-Dompet & Transfer Antar Dompet
- **User Story:** Sebagai pengguna dengan beberapa sumber dana (Tunai, BCA, GoPay), saya ingin memantau saldo masing-masing dompet dan memindahkan saldo antar dompet tanpa merusak laporan pengeluaran bulanan.
- **Acceptance Criteria:**
  1. Pengguna dapat membuat dompet baru dengan mengisi: **Nama Dompet** (1–60 karakter), **Tipe** (`Tunai`, `Bank`, `E-Wallet`, `Tabungan`, `Lainnya`), **Saldo Awal** (boleh `>= 0` atau negatif jika diperlukan untuk fleksibilitas koreksi, default `0`), **Warna**, dan **Ikon**.
  2. Pengguna dapat mengubah nama, tipe, warna, ikon, serta saldo awal dompet; perubahan saldo awal otomatis menyesuaikan `current_balance` secara proporsional di server.
  3. Pengguna dapat mengarsipkan dompet (`is_archived = true`) sehingga tidak muncul di pilihan pencatatan baru, namun riwayat transaksi lamanya tetap utuh pada laporan bulan-bulan terdahulu.
  4. **Transfer Antar Dompet:**
     - Pengguna memilih **Dompet Sumber**, **Dompet Tujuan** (harus berbeda dari sumber), **Nominal (> 0)**, **Tanggal**, dan **Catatan** opsional.
     - Saldo dompet sumber berkurang sebesar nominal dan saldo dompet tujuan bertambah sebesar nominal dalam **satu transaksi database atomik**.
     - Transaksi bertipe `transfer` **tidak dihitung** dalam Total Pemasukan maupun Total Pengeluaran bulanan.
     - Jika ada biaya admin bank (mis. Rp 2.500), pengguna mencatatnya sebagai transaksi `Pengeluaran` kategori *Tagihan / Biaya Admin* (atau dicatat terpisah agar laporan biaya admin tetap akurat).

### F-03: Pencatatan, Edit, & Hapus Transaksi
- **User Story:** Sebagai pengguna, saya ingin mencatat pengeluaran atau pemasukan hanya dalam beberapa ketukan agar kebiasaan mencatat keuangan tidak terasa merepotkan.
- **Acceptance Criteria:**
  1. Tombol FAB (`+ Catat`) selalu mudah dijangkau di layar utama, membuka Modal Bottom Sheet (mobile) atau Dialog (layar lebar).
  2. Terdapat *Segmented Control* Material 3 untuk memilih: **Pengeluaran** (default) | **Pemasukan** | **Transfer**.
  3. Input nominal menggunakan papan ketik numerik (`inputmode="numeric"`/`decimal`), otomatis memformat pemisah ribuan Indonesia (`150000` → `150.000`), dan wajib bernilai `> 0`.
  4. Pilihan **Kategori** otomatis tersaring sesuai tipe (`expense` atau `income`) dan hanya menampilkan kategori yang aktif (`is_archived = false`).
  5. Pengguna dapat mengedit nominal, tipe, dompet, kategori, tanggal, atau catatan transaksi yang sudah tersimpan; trigger database otomatis membalikkan dampak saldo lama dan menerapkan dampak saldo baru.
  6. Pengguna dapat menghapus transaksi melalui dialog konfirmasi; saldo dompet terkait otomatis dikembalikan ke kondisi sebelum transaksi ada.

### F-04: Dashboard Bulanan & Riwayat Transaksi
- **User Story:** Sebagai pengguna, saya ingin langsung melihat total pemasukan, total pengeluaran, selisih bersih bulan ini, dan rincian transaksi harian saat membuka aplikasi.
- **Acceptance Criteria:**
  1. Pemilih periode bulan (`< Bulan Tahun >`) berada di bagian atas Dashboard dan Analytics, default mengarah ke bulan berjalan sesuai zona waktu pengguna (`Asia/Jakarta`).
  2. **Kartu Ringkasan Bulanan** menampilkan secara jelas:
     - **Pemasukan Bulan Ini** (warna semantik hijau/positif)
     - **Pengeluaran Bulan Ini** (warna semantik merah/terakota)
     - **Arus Kas Bersih (Selisih)** = `Pemasukan - Pengeluaran` dengan badge status *Surplus* atau *Defisit*
     - **Total Saldo Semua Dompet Aktif**
  3. **Kartu Dompet Horizontal:** Menampilkan saldo terkini masing-masing dompet aktif dengan pintasan ke halaman manajemen dompet.
  4. **Daftar Transaksi Bulanan:** Dikelompokkan per tanggal (mis. *Hari Ini*, *Kemarin*, *Senin, 2 Des 2026*) dengan subtotal pemasukan/pengeluaran harian opsional, mendukung filter berdasarkan **Dompet**, **Tipe**, **Kategori**, serta **Pencarian teks catatan**.

### F-05: Analitik & Grafik Bulanan
- **User Story:** Sebagai pengguna, saya ingin melihat grafik tren perbandingan pemasukan vs pengeluaran antar bulan dan persentase kategori pengeluaran terbesar agar saya bisa mengambil keputusan finansial yang lebih baik.
- **Acceptance Criteria:**
  1. **Ringkasan Perbandingan (*Month-over-Month*):** Menampilkan perbandingan persentase pengeluaran dan pemasukan bulan terpilih terhadap bulan sebelumnya (contoh: *"Pengeluaran turun 12,4% dibanding November 2026"*).
  2. **Grafik Tren Arus Kas 6 Bulan:** Grouped bar chart yang menampilkan 6 bulan berurutan berakhir pada bulan terpilih (termasuk bulan yang nilainya `Rp 0`), dengan *tooltip* interaktif saat batang diketuk/disorot.
  3. **Breakdown Kategori (Donut Chart + Daftar Peringkat):**
     - Toggle **Pengeluaran** / **Pemasukan**.
     - Menampilkan Donut Chart dengan total di tengah lingkaran, disertai daftar kategori berurutan dari nominal terbesar ke terkecil beserta persentase (`%`) dan nominal Rupiah.
     - Mengetuk salah satu kategori pada daftar/grafik akan membuka daftar transaksi khusus kategori tersebut pada bulan terpilih (*drill-down*).

### F-06: Manajemen Kategori & Pengaturan Aplikasi
- **User Story:** Sebagai pengguna, saya ingin menambah kategori sesuai gaya hidup saya dan mengatur tampilan terang/gelap.
- **Acceptance Criteria:**
  1. Daftar kategori default Indonesia tersedia otomatis saat akun dibuat:
     - *Pengeluaran:* Makan & Minum, Transportasi, Belanja, Tagihan & Utilitas, Kesehatan, Hiburan, Lainnya.
     - *Pemasukan:* Gaji, Bonus & THR, Bisnis & Sampingan, Investasi, Hadiah, Lainnya.
  2. Pengguna dapat menambah kategori baru (nama unik per tipe, ikon, warna), mengubah kategori yang ada, atau mengarsipkan kategori yang tidak dipakai.
  3. Pengguna dapat mengganti tema **Sistem / Terang (Light) / Gelap (Dark)** dan melakukan **Keluar (Sign Out)**.

---

## 6. Spesifikasi UI/UX Material 3

### 6.1 Bahasa Visual & Token Desain Material 3
- **Tema Utama:** Material 3 (`useMaterial3: true`) menggunakan `ColorScheme.fromSeed` dengan warna benih (*seed color*) **Teal Finansial (`#0F766E`)** yang memberi kesan tepercaya, tenang, dan kontras tinggi baik pada mode terang maupun gelap.
- **Warna Semantik Keuangan (Harmonized M3 Roles):**
  - Pemasukan (*Income*): Hijau zamrud terkalibrasi (kontras ≥ 4.5:1 di atas `surface`).
  - Pengeluaran (*Expense*): Merah karang/terakota lembut (tidak menyilaukan pada mode gelap).
  - Transfer (*Transfer*): Biru slate/netral (`primary` atau `secondary`).
- **Tipografi & Angka Keuangan:**
  - Keluarga huruf modern yang bersih dan mudah dibaca di layar kecil (mis. `Plus Jakarta Sans` atau `Inter` yang dibundel di aset Flutter agar konsisten di iOS Safari dan Android).
  - Seluruh angka nominal Rupiah wajib menggunakan `fontFeatures: [FontFeature.tabularFigures()]` agar digit selalu sejajar vertikal dalam daftar transaksi maupun kartu ringkasan.
- **Bentuk & Elevasi:**
  - Kartu ringkasan & wadah grafik menggunakan radius `16dp`–`24dp` (*rounded extra-large/large* khas M3) dengan *tonal surface elevation* (`surfaceContainerLow` / `surfaceContainer`) daripada bayangan hitam pekat.

### 6.2 Navigasi & Tata Letak Adaptif (*Responsive Breakpoints*)
| Lebar Layar | Jenis Perangkat | Pola Navigasi Material 3 | Struktur Konten |
| --- | --- | --- | --- |
| `< 600 dp` | Smartphone (iOS PWA / Android) | `NavigationBar` di bawah (4 tab: **Beranda**, **Analitik**, **Dompet**, **Pengaturan**) + `FAB` (`+ Catat`) | 1 kolom vertikal, form tambah via `ModalBottomSheet` |
| `600 – 1023 dp` | Tablet / iPad | `NavigationRail` di kiri + `FAB` di rail | 2 kolom untuk kartu ringkasan & grafik |
| `>= 1024 dp` | Desktop Web | `NavigationDrawer` permanen / rail diperluas | Grid multi-kolom (Summary + Chart berdampingan), form tambah via `Dialog` terpusat |

### 6.3 Inventaris Layar & State Wajib
Setiap layar yang terhubung dengan data Supabase wajib mengimplementasikan **4 state standar**:
1. **Loading State:** *Shimmer / skeleton placeholder* berbentuk kartu/baris (menghindari layout jump saat data datang).
2. **Data State:** Konten utama dengan angka terformat `Rp` dan animasi transisi ringan.
3. **Empty State:** Ilustrasi/ikon M3 sederhana + penjelasan singkat + tombol aksi langsung (mis. *"Belum ada transaksi di bulan Desember 2026"* → tombol **Catat Transaksi Pertama**).
4. **Error & Offline State:** Banner persisten non-blokir di bagian atas saat koneksi terputus (*"Anda sedang offline — sambungkan internet untuk mencatat atau menyinkronkan data"*) serta tombol **Muat Ulang** saat permintaan API gagal.

---

## 7. Spesifikasi Teknis Full Online (Supabase) & Keamanan

### 7.1 Prinsip Full Online
- **Single Source of Truth:** Tidak ada database SQLite/Drift lokal untuk sinkronisasi offline. Seluruh operasi `CREATE`, `READ`, `UPDATE`, dan `DELETE` langsung memanggil Supabase melalui HTTPS.
- **Connectivity Guard:** Aplikasi memantau status konektivitas serta menangkap timeout/network exception secara anggun. Tombol simpan pada form transaksi menonaktifkan pengiriman ganda (*double-submit protection*) dengan indikator *loading* hingga server merespons sukses.
- **Realtime Sync:** Menggunakan `supabase.channel(...)` pada tabel `transactions` dan `wallets` (difilter `user_id`) agar perubahan dari satu perangkat langsung memperbarui tampilan di perangkat lain yang sedang terbuka.

### 7.2 Aturan Keamanan Data (Row Level Security & Anti-IDOR)
- **RLS Aktif di Semua Tabel:** Setiap baris data pada `profiles`, `wallets`, `categories`, dan `transactions` terikat ketat dengan `auth.uid() = user_id`.
- **Validasi Kepemilikan Relasi (Anti-IDOR):** Kebijakan `WITH CHECK` dan trigger validasi pada `transactions` memastikan pengguna **tidak bisa** menyisipkan `wallet_id`, `destination_wallet_id`, atau `category_id` milik pengguna lain.
- **Proteksi Saldo di Server:** Kolom `wallets.current_balance` dilindungi trigger PostgreSQL sehingga tidak dapat dimanipulasi langsung dari API client; hanya berubah melalui trigger transaksi atau penyesuaian `initial_balance`.
- **Konsistensi Zona Waktu Bulanan:** Seluruh fungsi analitik RPC menerima parameter `p_timezone` (default `'Asia/Jakarta'`) sehingga transaksi pada tanggal 1 pukul `00:15 WIB` tetap dihitung pada bulan berjalan di Indonesia, bukan bergeser ke bulan sebelumnya karena UTC (`17:15 UTC` hari sebelumnya).

### 7.3 Daftar Endpoint & RPC Supabase
| Operasi | Mekanisme Supabase | Keterangan |
| --- | --- | --- |
| Login Google | `supabase.auth.signInWithOAuth` | PKCE flow, auto-trigger profil/dompet/kategori saat user baru |
| Daftar Dompet Aktif | `PostgREST SELECT wallets` | Filter `is_archived = false`, urut `sort_order, created_at` |
| Daftar Transaksi Bulanan | `PostgREST SELECT transactions` | Join `wallets` & `categories`, rentang tanggal bulan terpilih |
| Tambah / Ubah / Hapus Transaksi | `PostgREST INSERT / UPDATE / DELETE` | Trigger atomik memperbarui `wallets.current_balance` |
| Ringkasan Bulanan | `RPC get_monthly_summary` | Income, expense, net cashflow, perbandingan bulan lalu, total saldo |
| Tren 6 Bulan | `RPC get_monthly_cashflow_trend` | Deret 6 bulan lengkap untuk Grouped Bar Chart |
| Breakdown Kategori | `RPC get_monthly_category_breakdown` | Agregasi nominal & persentase per kategori untuk Donut Chart |

---

## 8. Spesifikasi Teknis Flutter Web PWA untuk Pengguna iOS

Agar pengguna iPhone merasakan pengalaman mendekati aplikasi *native* ketika membuka lewat Safari maupun setelah *Add to Home Screen*:

1. **Konfigurasi `web/manifest.json` & Meta Tag `web/index.html`:**
   - `display: "standalone"`, `start_url: "/"`, `orientation: "portrait-primary"` (atau `any` untuk tablet/desktop).
   - Meta tag Safari iOS:
     - `<meta name="apple-mobile-web-app-capable" content="yes">`
     - `<meta name="mobile-web-app-capable" content="yes">`
     - `<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">` (atau selaras dengan `theme-color` light/dark).
     - `<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">` — **Dilarang** memakai `user-scalable=no` / `maximum-scale=1` demi aksesibilitas.
     - `<link rel="apple-touch-icon" sizes="180x180" href="icons/apple-touch-icon.png">` dengan latar belakang solid (tanpa transparansi agar tidak hitam di iOS).
     - `<meta name="theme-color" media="(prefers-color-scheme: light)" content="...">` dan versi dark-nya agar warna bilah status Safari sesuai tema.
2. **Safe Area, Notch, & Home Indicator:**
   - Seluruh halaman Flutter dibungkus `SafeArea` secara tepat (termasuk padding bawah untuk *Bottom Sheet* dan `NavigationBar` agar tidak bertabrakan dengan *Home Indicator* iPhone).
3. **Kualitas Input & Touch di iOS Safari:**
   - CSS dasar di `index.html`: `-webkit-tap-highlight-color: transparent`, `overscroll-behavior: none` pada `html, body` agar gestur tarik layar tidak memicu *pull-to-refresh* browser secara tidak sengaja saat menggulir daftar transaksi.
   - Ukuran teks input web minimal `16px` untuk mencegah iOS Safari melakukan *auto-zoom* saat mengetik nominal/catatan.
   - Ukuran area sentuh (*touch target*) tombol minimal `48x48 dp`.
4. **First-Load Experience & Strategi Service Worker:**
   - Menyediakan **HTML Splash Loader** ringan di `index.html` (logo Dompetku + indikator muat) yang tampil instan sementara Flutter Web engine (`CanvasKit` / `Skwasm`) selesai diunduh.
   - **Aturan Cache PWA untuk Sistem Full Online:** Service worker hanya men-cache aset statis aplikasi (`main.dart.js`/`.wasm`, ikon, font), dan **tidak pernah** men-cache respons API Supabase (`*.supabase.co`) agar data saldo dan transaksi selalu akurat dari server.

---

## 9. Rekomendasi Struktur Proyek Flutter (Untuk Tahap Implementasi)

Struktur berbasis fitur (*feature-first*) agar kode modular, mudah dirawat, dan siap untuk tahap pengembangan kode Flutter:

```text
lib/
├── main.dart
├── app/
│   ├── app.dart                  # MaterialApp.router + Theme M3 Light/Dark
│   ├── router.dart               # GoRouter + Auth redirect guard
│   └── theme/
│       └── app_theme.dart        # ColorScheme.fromSeed + Typography tabularFigures
├── core/
│   ├── config/                   # Env (--dart-define SUPABASE_URL & ANON_KEY)
│   ├── network/                  # Connectivity banner & error mapper
│   ├── supabase/                 # Supabase client provider & auth listener
│   └── utils/                    # Formatter Rupiah (intl) & helper tanggal WIB
└── features/
    ├── auth/                     # Google Sign-In screen & iOS PWA install prompt
    ├── dashboard/                # Monthly summary card, wallet strip, recent list
    ├── transactions/             # Quick-add bottom sheet, filter, search, detail
    ├── analytics/                # 6-month bar chart, category donut chart, MoM
    ├── wallets/                  # Multi-wallet CRUD & transfer form
    └── settings/                 # Category manager, theme switcher, sign out
```

Paket Flutter utama yang direkomendasikan saat inisialisasi nanti:
- `supabase_flutter` (Auth, PostgREST, RPC, Realtime)
- `flutter_riverpod` (State management reaktif & clean async state)
- `go_router` (Navigasi URL-aware untuk Web/PWA & deep link callback OAuth)
- `fl_chart` (Grafik batang & donut interaktif bergaya Material 3)
- `intl` (Format mata uang `IDR` dan penanggalan Indonesia `id_ID`)
- `connectivity_plus` (Deteksi status jaringan untuk banner offline)

---

## 10. Rencana Pengujian & Kriteria Rilis MVP

1. **Verifikasi Keamanan & Integritas Database (Supabase):**
   - Uji *User A* tidak dapat membaca, mengubah, atau menyisipkan transaksi ke `wallet_id` milik *User B* (RLS & anti-IDOR).
   - Uji 3 skenario mutasi saldo: tambah `income`, tambah `expense`, tambah `transfer` antar 2 dompet, edit nominal/dompet, dan hapus transaksi → saldo `current_balance` harus 100% cocok dengan hitungan manual.
   - Uji transaksi di perbatasan bulan (`30 Nov 23:55 WIB` vs `1 Des 00:05 WIB`) pada fungsi RPC `get_monthly_summary`.
2. **Verifikasi Fungsional & UI Material 3:**
   - Uji responsivitas pada 3 ukuran layar (`375px` iPhone, `768px` iPad, `1440px` Desktop).
   - Uji Mode Terang & Mode Gelap, termasuk keterbacaan angka nominal dan warna grafik.
   - Uji seluruh *state*: loading, empty month, error retry, dan simulasi jaringan offline.
3. **Verifikasi Perangkat Nyata iOS Safari PWA:**
   - Pasang PWA ke *Home Screen* iPhone via Safari (*Add to Home Screen*).
   - Uji login **Google Sign-In** dari ikon Home Screen (mode `standalone`) hingga kembali terautentikasi di halaman Dashboard.
   - Uji *SafeArea* di sekitar *Dynamic Island*/*Notch* dan *Home Indicator*, input nominal tanpa *auto-zoom*, serta tidak adanya *sticky hover* saat tombol diketuk.
