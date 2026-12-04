# Dompetku

Aplikasi pencatat pemasukan, pengeluaran, dan arus kas bulanan pribadi multi-dompet berbasis **Flutter (Material 3)**, **PWA untuk iOS & Desktop**, dan **Supabase** (*full online*).

## Fitur Utama

- **Autentikasi Google Sign-In:** Login OAuth 2.0 PKCE lewat Supabase Auth dengan pembuatan profil, dompet awal `Tunai`, dan 13 kategori default secara otomatis saat masuk pertama kali.
- **Multi-Dompet & Transfer Antar Dompet:** Kelola sumber dana (`Tunai`, `Bank`, `E-Wallet`, `Tabungan`, `Lainnya`) serta catat transfer antar dompet tanpa memengaruhi total pemasukan atau pengeluaran bulanan.
- **Ringkasan & Riwayat Bulanan:** Pemilih periode bulan, kartu arus kas bersih, strip dompet aktif, filter dompet/tipe, pencarian catatan, serta pengelompokan transaksi per tanggal.
- **Analitik Bulanan:** Perbandingan persentase terhadap bulan sebelumnya, grafik batang tren 6 bulan (`fl_chart`), dan grafik proporsi kategori dengan rincian transaksi per kategori.
- **UI/UX Material 3 & Kesiapan PWA iOS:** Tata letak adaptif 3 breakpoint (mobile, tablet, desktop), mode terang dan gelap, serta konfigurasi Safari iOS (*Add to Home Screen*, `viewport-fit=cover`, dan pencegahan auto-zoom input).

## Struktur Repositori

- [`docs/PRD.md`](docs/PRD.md): Dokumen kebutuhan produk dan arsitektur sistem.
- [`supabase/migrations/0001_initial_schema.sql`](supabase/migrations/0001_initial_schema.sql): Skema PostgreSQL, Row Level Security (RLS), trigger saldo atomik, dan fungsi RPC analitik.
- [`supabase/verify_setup.sql`](supabase/verify_setup.sql): Query pengecekan skema di Supabase SQL Editor.
- [`supabase/README.md`](supabase/README.md): Panduan setup Supabase dan Google OAuth.
- [`lib/`](lib/): Kode sumber Flutter berbasis fitur.
- [`web/`](web/): Konfigurasi PWA (`index.html`, `manifest.json`, dan ikon).
- [`test/`](test/): Pengujian unit dan widget.

## Cara Menjalankan Secara Lokal

1. Siapkan backend Supabase dan Google Sign-In mengikuti panduan di [`supabase/README.md`](supabase/README.md).
2. Salin [`dart_defines.example.json`](dart_defines.example.json) menjadi `dart_defines.json`, lalu isi `SUPABASE_URL` dan `SUPABASE_ANON_KEY` (publishable key) dari proyek Supabase Anda.
3. Jalankan di Chrome (port `8080`):
   ```powershell
   flutter pub get
   flutter run -d chrome --web-port=8080 --dart-define-from-file=dart_defines.json
   ```
4. Untuk build produksi Web PWA:
   ```powershell
   flutter build web --release --dart-define-from-file=dart_defines.json
   ```

## Pengujian

```powershell
flutter analyze
flutter test
```
