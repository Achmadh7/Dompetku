# Panduan setup Supabase untuk Dompetku

Dokumen ini berisi langkah menyiapkan backend Supabase (PostgreSQL, Row Level Security, trigger saldo, RPC analitik, Realtime, dan Google Sign-In) untuk aplikasi Flutter Dompetku.

## 1. Buat proyek dan jalankan skema SQL

### Lewat Supabase Dashboard
1. Buka [Supabase Dashboard](https://supabase.com/dashboard) dan buat proyek baru (disarankan region Southeast Asia (Singapore) agar latensi dari Indonesia rendah).
2. Buka menu **SQL Editor** lalu pilih **New Query**.
3. Salin seluruh isi [`0001_initial_schema.sql`](migrations/0001_initial_schema.sql), tempel ke editor, lalu klik **Run**.
4. Buka tab query baru lagi, salin isi [`verify_setup.sql`](verify_setup.sql), lalu klik **Run** untuk mengecek hasil berikut:
   - 4 tabel (`profiles`, `wallets`, `categories`, `transactions`) muncul dengan `rowsecurity = true`.
   - 3 enum (`wallet_type`, `category_type`, `transaction_type`) terdaftar.
   - 8 trigger aktif (`on_auth_user_created` di `auth.users` dan 7 trigger di tabel `public`).
   - 3 fungsi RPC (`get_monthly_summary`, `get_monthly_cashflow_trend`, `get_monthly_category_breakdown`) terdaftar.
   - 2 tabel (`wallets`, `transactions`) masuk ke publikasi `supabase_realtime`.

### Lewat Supabase CLI (`npx supabase`)
Jika Anda memilih menjalankan migrasi lewat terminal dari `d:\Dompetku`:
```powershell
npx supabase login
npx supabase link --project-ref <PROJECT_REF>
npx supabase db push
```
Konfigurasi dasar proyek sudah disiapkan di [`config.toml`](config.toml).

## 2. Aktifkan Google Sign-In (OAuth 2.0 PKCE)

### Siapkan OAuth Client di Google Cloud Console
1. Buka [Google Cloud Console](https://console.cloud.google.com/) dan pilih atau buat proyek.
2. Masuk ke **Google Auth Platform → Branding** (atau OAuth consent screen), isi nama aplikasi **Dompetku** dan email kontak Anda.
3. Di menu **Audience**, bila status masih Testing, daftarkan alamat Gmail Anda pada **Test users** agar bisa mencoba login.
4. Di menu **Clients**, klik **+ Create Client**, lalu pilih tipe **Web application**.
5. Pada bagian Authorized JavaScript origins, tambahkan `http://localhost:8080` (dan `https://<domain-pwa-produksi-anda>` saat rilis produksi).
6. Pada bagian Authorized redirect URIs, masukkan URL callback Supabase proyek Anda:
   ```text
   https://<PROJECT_REF>.supabase.co/auth/v1/callback
   ```
7. Klik **Create**, lalu salin Client ID dan Client Secret.

### Hubungkan ke Supabase Authentication
1. Di Supabase Dashboard, buka **Authentication → Sign In / Providers → Google**.
2. Aktifkan **Enable Sign in with Google**, tempel Client ID dan Client Secret, lalu klik **Save**.
3. Buka **Authentication → URL Configuration**:
   - Isi **Site URL** dengan `http://localhost:8080` saat pengembangan lokal (ganti ke `https://<domain-pwa-produksi-anda>` saat rilis produksi).
   - Pada **Redirect URLs**, tambahkan `http://localhost:8080`, `http://localhost:*`, `https://<domain-pwa-produksi-anda>/**`, dan `id.dompetku.app://login-callback`.

> [!IMPORTANT]
> Pastikan domain produksi PWA memakai HTTPS valid dan terdaftar persis di Redirect URLs Supabase. Uji login Google langsung dari ikon *Add to Home Screen* di iPhone nyata (mode standalone).

## 3. Jalankan aplikasi Flutter dengan `dart_defines.json`

1. Ambil Project URL dan Publishable key (`sb_publishable_...`) dari Supabase Dashboard di **Project Settings → API Keys** (atau `anon public` di tab Legacy API Keys).
2. Salin [`../dart_defines.example.json`](../dart_defines.example.json) menjadi `dart_defines.json` di root `d:\Dompetku` (sudah diabaikan oleh `.gitignore`):
   ```json
   {
     "SUPABASE_URL": "https://<PROJECT_REF>.supabase.co",
     "SUPABASE_ANON_KEY": "<SUPABASE_ANON_KEY>"
   }
   ```
3. Jalankan aplikasi di Chrome pada port `8080`:
   ```powershell
   flutter run -d chrome --web-port=8080 --dart-define-from-file=dart_defines.json
   ```
4. Untuk membuat build produksi Web PWA yang siap di-deploy ke hosting HTTPS:
   ```powershell
   flutter build web --release --dart-define-from-file=dart_defines.json
   ```

> [!CAUTION]
> Hanya gunakan `anon` / `publishable` key pada `dart_defines.json`. Jangan pernah menyertakan `secret` atau `service_role` key ke kode Flutter maupun build Web PWA.

## 4. Verifikasi login pertama

Setelah klik **Masuk dengan Google** dan login berhasil:
1. Aplikasi masuk ke halaman **Beranda**.
2. Di **Table Editor** Supabase Dashboard, pastikan `profiles` berisi 1 baris akun Anda, `wallets` memiliki dompet awal `Tunai` bersaldo `0`, dan `categories` terisi 7 kategori pengeluaran serta 6 kategori pemasukan default.
3. Catat 1 pemasukan atau pengeluaran di aplikasi, lalu muat ulang tabel `transactions` dan `wallets` untuk memastikan saldo dompet berubah otomatis.
