# Panduan Deploy Portal Sekolah (EduOS SaaS): Lokal → GitHub → cPanel

Aplikasi ini berjalan **100% mandiri** menggunakan **Node.js + Express + MySQL + Disk Storage (`uploads/`) + Google OAuth 2.0** dengan arsitektur **Pure BYOK** untuk AI Gemini & WhatsApp Fonnte (Rp 0 biaya API pusat).

---

## 1. Menjalankan & Pengujian di Komputer Lokal (Laragon)

1. Pastikan **Laragon** menyala (`Start All`) dan database `portal_sekolah` sudah dibuat.
2. Salin `.env.example` menjadi `.env` lalu lengkapi minimal:
   ```env
   NODE_ENV=development
   DB_HOST=127.0.0.1
   DB_PORT=3306
   DB_USER=root
   DB_PASSWORD=
   DB_NAME=portal_sekolah
   JWT_SECRET=isi_kode_acak_panjang_minimal_32_karakter
   INTEGRATION_ENCRYPTION_KEY=isi_kunci_enkripsi_panjang_minimal_32_karakter
   VITE_GOOGLE_CLIENT_ID=xxxx.apps.googleusercontent.com
   GOOGLE_CLIENT_ID=xxxx.apps.googleusercontent.com
   ```
3. Jalankan mode pengembangan:
   ```bash
   npm run dev
   ```
4. Build & uji mode produksi lokal sebelum deploy:
   ```bash
   npm run build
   NODE_ENV=production npm start
   ```

---

## 2. Migrasi Database MySQL ke cPanel (Pertama Kali)

Saat pertama kali dijalankan di cPanel, `server.cjs` **otomatis membuat seluruh tabel inti** (`app_documents`, `auth_users`, `tenant_integrations`, `tenant_ai_usage`) secara idempoten. Untuk membawa data lokal Anda:

1. Buka **HeidiSQL** di Laragon → klik kanan database `portal_sekolah` → **Export database as SQL**.
2. Centang **Create** pada Tables, dan pilih Data: **Insert** → simpan sebagai `portal_sekolah.sql`.
3. Di **cPanel Hosting**:
   - Buka **MySQL® Database Wizard**: buat database baru, buat user + password, centang **ALL PRIVILEGES**.
   - Buka **phpMyAdmin** → pilih database baru → tab **Import** → pilih `portal_sekolah.sql` → **Go**.

---

## 3. Setup Node.js App di cPanel

1. Login cPanel → buka menu **Setup Node.js App** → klik **Create Application**:
   - **Node.js version**: `20.x` atau `22.x`
   - **Application mode**: `Production`
   - **Application root**: `portal-sekolah`
   - **Application URL**: pilih domain/subdomain Anda (misal `portal.sekolahanda.sch.id`)
   - **Application startup file**: `dist/server.cjs`
2. Masukkan **Environment Variables** pada aplikasi Node.js tersebut:
   - `NODE_ENV` = `production`
   - `DB_HOST` = `localhost` *(atau `127.0.0.1` sesuai host MySQL cPanel)*
   - `DB_PORT` = `3306`
   - `DB_NAME` = *(nama database cPanel)*
   - `DB_USER` = *(user database cPanel)*
   - `DB_PASSWORD` = *(password database cPanel)*
   - `JWT_SECRET` = *(string acak 32+ karakter — JANGAN diubah setelah live agar sesi tetap valid)*
   - `INTEGRATION_ENCRYPTION_KEY` = *(string acak 32+ karakter — JANGAN diubah setelah sekolah menyimpan API Key Gemini/Fonnte)*
   - `COOKIE_SECURE` = `true` *(pastikan domain sudah aktif SSL/HTTPS)*
   - `VITE_GOOGLE_CLIENT_ID` = *(Google OAuth Client ID Anda)*
   - `GOOGLE_CLIENT_ID` = *(sama dengan di atas)*
   - `VITE_CORE_DOMAINS` = *(domain utama SaaS Anda, misal `portal.sekolahanda.sch.id`)*
   - `PORTAL_BASE_URL` = *(misal `https://portal.sekolahanda.sch.id` — dipakai di tautan WA bulanan orang tua)*
3. Di **Google Cloud Console → Credentials → OAuth 2.0 Client ID**:
   - Tambahkan `https://domain-anda.sch.id` ke **Authorized JavaScript origins**.
   - Pastikan **OAuth Consent Screen** berstatus **Published (In Production)** agar semua guru, siswa, dan wali murid dapat login.

---

## 4. Upload / Deploy ke cPanel (Anti Kehabisan RAM Build)

Shared hosting cPanel sering membatasi RAM untuk `vite build`. Cara paling stabil:

1. **Build di komputer lokal** (pastikan `.env` lokal berisi `VITE_GOOGLE_CLIENT_ID` dan `VITE_CORE_DOMAINS` yang sesuai untuk domain production Anda saat menjalankan build!):
   ```bash
   npm run build
   ```
2. **Upload ke folder `portal-sekolah` di cPanel** (via File Manager / ZIP atau Git deploy):
   - Folder `dist/` (hasil build terbaru — berisi frontend + `dist/server.cjs`)
   - File `package.json` dan `package-lock.json`
   - Folder `uploads/` *(jika Anda sudah memiliki logo/berkas unggahan lokal yang ingin ikut dipindahkan; jangan timpa saat update rutin!)*
3. Di **cPanel → Setup Node.js App**:
   - Klik **Run NPM Install** (cukup saat pertama kali atau saat `package.json` berubah).
   - Klik **Restart**.
4. Uji endpoint kesehatan di browser: `https://domain-anda.sch.id/api/health` → harus mengembalikan `{"status":"ok","database":"mysql",...}`.
