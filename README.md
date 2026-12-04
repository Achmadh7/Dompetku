# Dompetku

Aplikasi pencatat pemasukan, pengeluaran, dan arus kas bulanan multi-dompet berbasis Flutter (Material 3), Web PWA untuk iOS dan desktop, serta Firebase sebagai backend online.

## Fitur utama

- Autentikasi Google Sign-In memakai Firebase Authentication (Google OAuth di Web/PWA serta Google Sign-In di Android). Saat pertama kali masuk, akun otomatis dibuatkan profil, dompet awal `Tunai`, dan 13 kategori default di Cloud Firestore.
- Pengelolaan multi-dompet (`Tunai`, `Bank`, `E-Wallet`, `Tabungan`, `Lainnya`) beserta transfer antar dompet dengan pembaruan saldo atomik lewat transaksi Firestore.
- Ringkasan arus kas bulanan dengan pemilih periode, strip dompet aktif, filter dompet dan tipe, pencarian catatan, serta riwayat transaksi per tanggal.
- Grafik analitik bulanan berupa perbandingan persentase terhadap bulan sebelumnya, grafik batang tren 6 bulan (`fl_chart`), dan proporsi per kategori beserta daftar transaksi per kategori.
- Tampilan Material 3 adaptif (mobile, tablet, desktop) dalam mode terang dan gelap, lengkap dengan pengaturan Safari iOS (`Add to Home Screen`, `viewport-fit=cover`, dan pencegahan auto-zoom pada input).

## Struktur repositori

- [`firebase.json`](firebase.json) berisi konfigurasi Firebase Hosting (PWA rewrite & cache header) dan aturan Firestore.
- [`firestore.rules`](firestore.rules) berisi aturan keamanan Cloud Firestore per pengguna (`users/{uid}`) beserta validasi bentuk dompet, kategori, dan transaksi.
- [`firestore.indexes.json`](firestore.indexes.json) berisi daftar index kustom Firestore.
- [`lib/`](lib/) berisi kode sumber Flutter berbasis fitur.
- [`web/`](web/) berisi berkas konfigurasi PWA (`index.html`, `manifest.json`, dan ikon).
- [`test/`](test/) berisi pengujian unit dan widget.

## Cara menjalankan secara lokal

1. Pastikan konfigurasi platform Firebase pada [`lib/core/config/firebase_config.dart`](lib/core/config/firebase_config.dart) sudah mengarah ke proyek Firebase Anda dan aturan [`firestore.rules`](firestore.rules) telah dipublikasikan.
2. Jalankan aplikasi di Chrome pada port `8080`:
   ```powershell
   flutter pub get
   flutter run -d chrome --web-port=8080
   ```
3. Untuk membuat build produksi Web PWA dan Android APK:
   ```powershell
   flutter build web --release
   flutter build apk --release
   ```

## Pengujian

```powershell
flutter analyze
flutter test
```
