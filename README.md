# Dompetku

Aplikasi pencatat pemasukan, pengeluaran, dan arus kas bulanan multi-dompet berbasis Flutter (Material 3), Web PWA untuk iOS dan desktop, serta Supabase sebagai backend online.

## Fitur utama

- Autentikasi Google Sign-In memakai OAuth 2.0 PKCE lewat Supabase Auth. Saat pertama kali masuk, akun otomatis dibuatkan profil, dompet awal `Tunai`, dan 13 kategori default.
- Pengelolaan multi-dompet (`Tunai`, `Bank`, `E-Wallet`, `Tabungan`, `Lainnya`) beserta transfer antar dompet tanpa memengaruhi total pemasukan atau pengeluaran bulanan.
- Ringkasan arus kas bulanan dengan pemilih periode, strip dompet aktif, filter dompet dan tipe, pencarian catatan, serta riwayat transaksi per tanggal.
- Grafik analitik bulanan berupa perbandingan persentase terhadap bulan sebelumnya, grafik batang tren 6 bulan (`fl_chart`), dan proporsi per kategori beserta daftar transaksi per kategori.
- Tampilan Material 3 adaptif (mobile, tablet, desktop) dalam mode terang dan gelap, lengkap dengan pengaturan Safari iOS (`Add to Home Screen`, `viewport-fit=cover`, dan pencegahan auto-zoom pada input).

## Struktur repositori

- [`docs/PRD.md`](docs/PRD.md) berisi dokumen kebutuhan produk dan arsitektur sistem.
- [`supabase/migrations/0001_initial_schema.sql`](supabase/migrations/0001_initial_schema.sql) berisi skema PostgreSQL, Row Level Security (RLS), trigger saldo, dan fungsi RPC analitik.
- [`supabase/verify_setup.sql`](supabase/verify_setup.sql) berisi query pengecekan skema di Supabase SQL Editor.
- [`supabase/README.md`](supabase/README.md) berisi panduan setup Supabase dan Google OAuth.
- [`lib/`](lib/) berisi kode sumber Flutter berbasis fitur.
- [`web/`](web/) berisi berkas konfigurasi PWA (`index.html`, `manifest.json`, dan ikon).
- [`test/`](test/) berisi pengujian unit dan widget.

## Cara menjalankan secara lokal

1. Siapkan backend Supabase dan Google Sign-In mengikuti panduan di [`supabase/README.md`](supabase/README.md).
2. Salin [`dart_defines.example.json`](dart_defines.example.json) menjadi `dart_defines.json`, lalu isi `SUPABASE_URL` dan `SUPABASE_ANON_KEY` (publishable key) dari proyek Supabase Anda.
3. Jalankan aplikasi di Chrome pada port `8080`:
   ```powershell
   flutter pub get
   flutter run -d chrome --web-port=8080 --dart-define-from-file=dart_defines.json
   ```
4. Untuk membuat build produksi Web PWA:
   ```powershell
   flutter build web --release --dart-define-from-file=dart_defines.json
   ```

## Pengujian

```powershell
flutter analyze
flutter test
```
