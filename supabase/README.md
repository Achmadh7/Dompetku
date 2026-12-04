# Panduan Setup Supabase untuk Dompetku

Dokumen ini menjelaskan langkah menyiapkan backend Supabase (PostgreSQL, Row Level Security, trigger saldo, RPC analitik, Realtime, dan Google Sign-In) untuk aplikasi Flutter **Dompetku**.

---

## 1. Buat Proyek & Jalankan Skema SQL

### Opsi A: Lewat Supabase Dashboard (Paling Cepat)
1. Buka [Supabase Dashboard](https://supabase.com/dashboard) dan buat proyek baru (disarankan region **Southeast Asia (Singapore)** agar latensi dari Indonesia rendah).
2. Buka menu **SQL Editor** → **New Query**.
3. Salin seluruh isi [`0001_initial_schema.sql`](migrations/0001_initial_schema.sql), tempel ke editor, lalu klik **Run**.
4. Buat query baru lagi, salin isi [`verify_setup.sql`](verify_setup.sql), lalu klik **Run** untuk memastikan hasil berikut:
   - 4 tabel (`profiles`, `wallets`, `categories`, `transactions`) muncul dengan `rowsecurity = true`.
   - 3 enum (`wallet_type`, `category_type`, `transaction_type`) terdaftar.
   - 8 trigger aktif (`on_auth_user_created` di `auth.users` dan 7 trigger di tabel `public`).
   - 3 fungsi RPC (`get_monthly_summary`, `get_monthly_cashflow_trend`, `get_monthly_category_breakdown`) terdaftar.
   - 2 tabel (`wallets`, `transactions`) masuk ke publikasi `supabase_realtime`.

### Opsi B: Lewat Supabase CLI (`npx supabase`)
Jika Anda memilih menjalankan migrasi lewat terminal dari `d:\Dompetku`:
```powershell
npx supabase login
npx supabase link --project-ref <PROJECT_REF>
npx supabase db push
```
Konfigurasi CLI dasar sudah disiapkan di [`config.toml`](config.toml).

---

## 2. Aktifkan Google Sign-In (OAuth 2.0 PKCE)

### Langkah 2.1: Siapkan OAuth Client di Google Cloud Console
1. Buka [Google Cloud Console](https://console.cloud.google.com/) dan pilih atau buat proyek.
2. Masuk ke **APIs & Services → OAuth consent screen**:
   - Pilih **External**, isi nama aplikasi **Dompetku** dan email dukungan Anda.
   - Selama status masih *Testing*, daftarkan alamat email Gmail Anda di bagian **Test users** agar bisa mencoba login.
3. Masuk ke **APIs & Services → Credentials → Create Credentials → OAuth client ID**.
4. Pilih Application type: **Web application**.
5. Pada **Authorized JavaScript origins**, tambahkan origin tempat Flutter Web berjalan:
   - `http://localhost:8080`
   - `https://<domain-pwa-produksi-anda>` (jika sudah di-deploy)
6. Pada **Authorized redirect URIs**, masukkan URL callback Supabase proyek Anda:
   ```text
   https://<PROJECT_REF>.supabase.co/auth/v1/callback
   ```
7. Klik **Create**, lalu salin **Client ID** dan **Client Secret**.

### Langkah 2.2: Hubungkan ke Supabase Authentication
1. Di Supabase Dashboard, buka **Authentication → Providers → Google**.
2. Aktifkan **Enable Sign in with Google**, tempel **Client ID** dan **Client Secret**, lalu klik **Save**.
3. Buka **Authentication → URL Configuration**:
   - **Site URL:** isi `http://localhost:8080` saat pengembangan lokal (ganti ke `https://<domain-pwa-produksi-anda>` saat rilis produksi).
   - **Redirect URLs:** tambahkan semua URL asal berikut:
     - `http://localhost:8080`
     - `http://localhost:*`
     - `https://<domain-pwa-produksi-anda>/**`
     - `id.dompetku.app://login-callback`

> [!IMPORTANT]
> **Pengujian iOS Safari PWA:**
> Pastikan domain produksi PWA memakai **HTTPS** valid dan persis terdaftar di **Redirect URLs** Supabase. Uji login Google langsung dari ikon *Add to Home Screen* di iPhone nyata (mode *standalone*).

---

## 3. Jalankan Aplikasi Flutter dengan `dart_defines.json`

1. Ambil **Project URL** dan **anon / publishable key** dari Supabase Dashboard → **Project Settings → API**.
2. Salin [`../dart_defines.example.json`](../dart_defines.example.json) menjadi `dart_defines.json` di root `d:\Dompetku` (file `dart_defines.json` sudah dikecualikan oleh `.gitignore`):
   ```json
   {
     "SUPABASE_URL": "https://<PROJECT_REF>.supabase.co",
     "SUPABASE_ANON_KEY": "<SUPABASE_ANON_KEY>"
   }
   ```
3. Jalankan aplikasi di Chrome (port tetap `8080` agar cocok dengan Google Cloud & Supabase Redirect URL):
   ```powershell
   flutter run -d chrome --web-port=8080 --dart-define-from-file=dart_defines.json
   ```
4. Untuk membuat build produksi Web PWA yang siap di-deploy ke hosting HTTPS (Vercel, Cloudflare Pages, Netlify, atau Firebase Hosting):
   ```powershell
   flutter build web --release --dart-define-from-file=dart_defines.json
   ```

> [!CAUTION]
> Hanya gunakan **`anon` (publishable) key** pada `dart_defines.json`. Jangan pernah memakai `service_role` key di aplikasi client Flutter atau Web PWA.

---

## 4. Verifikasi Login Pertama

Setelah Anda klik **Masuk dengan Google** dan login berhasil:
1. Aplikasi otomatis diarahkan ke halaman **Beranda**.
2. Buka **Table Editor** di Supabase Dashboard dan periksa:
   - `profiles` berisi 1 baris akun Anda.
   - `wallets` otomatis memiliki dompet awal **Tunai** dengan saldo `0`.
   - `categories` otomatis terisi 7 kategori pengeluaran dan 6 kategori pemasukan default.
3. Coba catat 1 pemasukan atau pengeluaran di aplikasi, lalu segarkan tabel `transactions` dan `wallets` di Supabase untuk memastikan saldo dompet ikut berubah otomatis.
