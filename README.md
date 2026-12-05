# Dompetku

Aplikasi pencatat pemasukan, pengeluaran, dan arus kas bulanan multi-dompet berbasis **React + TypeScript + Vite (PWA)** dengan antarmuka **Floating Glass** dan **Firebase** sebagai backend online.

## Fitur utama

- Autentikasi Google Sign-In memakai Firebase Authentication (popup otomatis di desktop/web, redirect same-origin untuk Safari iOS PWA). Saat pertama kali masuk, akun otomatis dibuatkan profil, dompet awal `Tunai`, dan 13 kategori default di Cloud Firestore.
- Pengelolaan multi-dompet (`Tunai`, `Bank`, `E-Wallet`, `Tabungan`, `Lainnya`) termasuk arsip/pulihkan serta transfer antar dompet dengan pembaruan saldo atomik lewat transaksi Firestore (`runTransaction`).
- Ringkasan arus kas bulanan dengan pemilih periode, strip dompet aktif, filter dompet & tipe transaksi, pencarian catatan, serta riwayat transaksi per tanggal.
- Grafik analitik bulanan berupa perbandingan persentase terhadap bulan sebelumnya, grafik batang tren 6 bulan, dan Donut Chart proporsi per kategori dengan drill-down daftar transaksi.
- Antarmuka adaptif Floating Glass Sidebar (desktop/tablet) dan Floating Bottom Dock + FAB (mobile/iOS PWA) dengan pilihan tema (`Sistem`, `Terang`, `Gelap`) serta gaya sidebar kaca.

## Struktur repositori

- [`firebase.json`](firebase.json) berisi konfigurasi Firebase Hosting (`dist/`) dan aturan Firestore.
- [`firestore.rules`](firestore.rules) berisi aturan keamanan Cloud Firestore per pengguna (`users/{uid}`) beserta validasi bentuk dompet, kategori, dan transaksi.
- [`firestore.indexes.json`](firestore.indexes.json) berisi daftar index kustom Firestore.
- [`src/`](src/) berisi kode sumber React + TypeScript (`types/`, `lib/`, `services/`, `hooks/`, `components/`, `pages/`).
- [`public/`](public/) berisi aset PWA (`manifest.json`, `favicon.png`, dan ikon).

## Cara menjalankan secara lokal

```powershell
npm install
npm run dev
```

Aplikasi berjalan di `http://localhost:8080`.

## Pengujian & Build

```powershell
npm run typecheck
npm test
npm run build
```
