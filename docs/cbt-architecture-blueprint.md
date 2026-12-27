# Cetak Biru Arsitektur — Modul Ujian Online (CBT) Mandiri EduOS

> [!IMPORTANT]
> Dokumen ini adalah **cetak biru arsitektur & spesifikasi teknis** (tahap perencanaan — **belum ada kode yang dibangun**). Seluruh desain selaras dengan prinsip inti EduOS: Multi-Tenant ketat, Pure-BYOK (Rp 0 biaya AI pusat), hemat disk server, RBAC disiplin, dan *parity* Mode Virtual / `/demo`.

---

## 1. Visi & Posisi Arsitektur

Modul **Ujian Online (CBT) EduOS** dibangun sebagai **aplikasi mandiri (*standalone focus shell*)** seperti modul PPDB (`/s/<subdomain>/cbt` atau `/cbt` pada domain khusus sekolah), namun terintegrasi penuh dengan ekosistem operasional EduOS:

- **Autentikasi Hybrid Enterprise (`auth_mode` per Sesi):**
  - **`EXAM_CARD` *(Default Ujian Resmi STS/SAS/US)*:** Sesi ujian terisolasi menggunakan **Nomor Peserta + Password Ujian + Token Dinamis** (otomatis terbit dari pemetaan `exam_rooms` Kurikulum & tercetak pada Kartu Peserta PDF) — aman untuk komputer lab & HP pinjaman tanpa risiko lupa *logout* akun harian/Google.
  - **`SSO_TOKEN` *(Default Ulangan Harian / Tryout / Remidi)*:** Langsung memakai sesi akun portal siswa EduOS + Token tanpa perlu cetak kartu peserta.
  - **`HYBRID` *(Opsional)*:** Mengizinkan keduanya pada satu sesi; di balik layar semua mode tetap tersambung ke `student_id` asli di MySQL sehingga nilai & psikometri tetap menyatu.
- **Layar Fokus Ultra-Ringan (`/ujian` & `/cbt`):** Tanpa sidebar/menu dashboard lain saat ujian aktif; cepat dimuat di HP spesifikasi rendah maupun Chromebook lab, dengan tombol pintas dari Portal Siswa & halaman depan APK Android.
- **Tahan Beban Serentak & Jaringan Sekolah:** Menggunakan tabel MySQL terpisah (`cbt_*`) + penyimpanan jawaban lokal (`localStorage`) dengan sinkronisasi *batch* tiap 15–20 detik agar Wi-Fi putus-nyambung tidak menghilangkan jawaban siswa.

### Alur Lintas Role End-to-End

```mermaid
flowchart LR
    K["Waka Kurikulum (Jadwal, Ruang & Token)"] --> G["Guru Mapel (Bank Soal & Multi-Paket A/B/C)"]
    G --> Q["Kurasi Pra-Ujian (Cek Bobot + AI Kurator)"]
    Q --> P["Pengawas Ruang (Token, Proktor & Reset Sesi)"]
    P --> S["Siswa (/s/sekolah/cbt — Acak Paket, Nomor & Opsi)"]
    S --> A1["Analisis Butir Soal Lapis 1 (Psikometri 0 Token)"]
    A1 --> A2["AI Kurator Pasca-Ujian (BYOK — Diagnosa & Revisi)"]
    A1 --> R["Buku Nilai & E-Raport (1-Klik Sinkron TP)"]
    A2 --> B["Bank Soal Hidup (Lencana Mutu & Versioning v1/v2)"]
    B --> G
```

---

## 2. Skema Data Terisolasi (`cbt_*` di MySQL)

Terpisah dari `app_documents` agar query berkecepatan tinggi saat ratusan siswa mengakses serentak, dengan isolasi wajib `tenant_id` di setiap tabel.

```mermaid
erDiagram
    CBT_QUESTION_BANK ||--o{ CBT_PACKAGE_ITEMS : "direferensikan ke"
    CBT_EXAM_SESSIONS ||--o{ CBT_EXAM_PACKAGES : "memiliki (Paket A/B/C)"
    CBT_EXAM_PACKAGES ||--o{ CBT_PACKAGE_ITEMS : "berisi butir"
    CBT_EXAM_SESSIONS ||--o{ CBT_ATTEMPTS : "dikerjakan peserta"
    CBT_EXAM_PACKAGES ||--o{ CBT_ATTEMPTS : "dikunci ke peserta"
    CBT_ATTEMPTS ||--o{ CBT_ANSWERS : "menyimpan jawaban"
    CBT_QUESTION_BANK ||--o{ CBT_ITEM_ANALYTICS : "riwayat mutu"

    CBT_QUESTION_BANK {
        string id PK
        string tenant_id
        string item_code "Kode permanen mis. FIS-F-0042"
        int version "v1, v2, ..."
        string parent_item_id "Link versi sebelumnya"
        string subject
        string phase "A-F"
        string class_level "X/XI/XII"
        string tp_id "Link Prota/Promes"
        string question_type "pg|pgk|bs|matching|short|essay"
        string cognitive_level "LOTS|MOTS|HOTS"
        string stimulus_group_id "Opsional grup bacaan AKM"
        json content_json "Teks, KaTeX, gambar ringan, opsi"
        json answer_key_json "100% Server-side only"
        string curation_status "DRAFT|SIAP_UJI|SOAL_EMAS|PERLU_REVISI|GUGUR|COOLDOWN"
        int usage_count "Berapa kali pernah diujikan"
        bigint last_used_at
    }

    CBT_EXAM_SESSIONS {
        string id PK
        string tenant_id
        string exam_schedule_id "Relasi ke exam_schedules Kurikulum"
        string subject
        string class_scope
        int duration_minutes
        string active_token "Token 6 karakter dinamis"
        string auth_mode "EXAM_CARD|SSO_TOKEN|HYBRID"
        int token_interval_minutes "Default 10 menit"
        bigint token_expires_at
        string package_distribution_mode "seat_alternate|balanced_random"
        boolean shuffle_questions
        boolean shuffle_options
        boolean pin_essay_last
        boolean require_exambro
        boolean show_score_after_submit
        int lock_after_violations "Kunci otomatis setelah N pelanggaran (default 1 atau 3)"
        int max_total_violations "Batas keras total pelanggaran sebelum blokir/auto-submit"
        string status "DRAFT|READY|ACTIVE|CLOSED"
    }

    CBT_PARTICIPANT_CREDENTIALS {
        string id PK
        string tenant_id
        string student_uid
        string student_name
        string class_name
        string room_id "Dari exam_rooms Kurikulum"
        string room_name
        int seat_number
        string participant_number "Nomor Peserta unik mis. 26-01-001"
        string exam_password "Password ujian tercetak di Kartu Peserta"
        string academic_year
        string semester
    }

    CBT_EXAM_PACKAGES {
        string id PK
        string tenant_id
        string session_id FK
        string package_code "A, B, C, ..."
        string title "Paket A"
        int total_weight "Wajib setara antar-paket mis. 100"
        int question_count
        string equivalence_status "VALID|MISMATCH"
    }

    CBT_ATTEMPTS {
        string id PK
        string tenant_id
        string session_id FK
        string package_id FK
        string student_id
        string room_id "Dari exam_rooms"
        string seat_number "Nomor meja"
        string device_session_token "Single-device lock"
        json question_order_json "Urutan acak terkunci per siswa"
        int tab_violations
        int unlock_count "Berapa kali sudah dibuka kuncinya oleh pengawas"
        boolean is_locked "Status terkunci otomatis akibat pelanggaran"
        string lock_reason
        int extra_minutes
        decimal final_score
        string status "IN_PROGRESS|LOCKED|SUBMITTED|GRADED"
    }
```

---

## 3. Enam Tipe Soal Standar AKM & Kurikulum Merdeka

| Kode Import | Tipe Soal | Mekanisme Koreksi | Pengacakan Internal |
|---|---|---|---|
| `[PG]` | Pilihan Ganda Tunggal (A–E) | Otomatis server (`100%`) | Acak urutan opsi A–E |
| `[PGK]` | Pilihan Ganda Kompleks (pilih $\ge 2$) | Otomatis server (**All-or-Nothing**: wajib benar semua tanpa salah pilih untuk mendapat poin penuh) | Acak urutan opsi |
| `[BS]` | Benar / Salah Majemuk (3–5 pernyataan) | Otomatis server (skor per pernyataan) | Acak urutan pernyataan |
| `[JODOH]` | Menjodohkan (*Matching*) | Otomatis server (skor per pasangan) | Acak urutan kolom kanan |
| `[ISIAN]` | Isian Singkat / Numerik | Otomatis server (toleransi huruf besar/spasi + sinonim) | — |
| `[ESAI]` | Uraian / Esai | Koreksi cepat guru per nomor + opsional saran skor rubrik AI | — |

### 3 Jalur Input Soal Guru (Anti-Ribet)
1. **Upload 1 File Word (`.docx`) / Excel / Tempel Teks Massal:** Langsung mendukung keenam tag tipe soal di atas + menampilkan pratinjau hasil deteksi sebelum disimpan.
2. **Generator Soal AI Berbasis TP Prota/Promes (Pure-BYOK):** Guru pilih TP, jumlah soal, tipe, dan target kognitif (LOTS/MOTS/HOTS) → AI menyusun draf soal + kunci + kisi-kisi yang siap dikurasi guru.
3. **Editor Manual & Ambil dari Bank Soal:** Mendukung **KaTeX / `mhchem`** untuk rumus Matematika, Fisika, Kimia (ukuran teks beberapa byte, tampilan tajam) serta gambar soal terkompresi ringan (< 150 KB) atau link Google Drive.

---

## 4. Mekanisme Multi-Paket Setara (`Paket A`, `Paket B`, `Paket C`, dst.)

### A. Validasi Kesetaraan Paket (*Equivalence Guard* — 0 Token)
Sebelum sesi ujian berstatus `READY`, server otomatis memeriksa seluruh paket pada jadwal yang sama:
- **Total Bobot Sama Persis:** Misal Paket A = `100` poin, Paket B = `100` poin, Paket C = `100` poin. Jika ada paket bobotnya berbeda (misal `95`), tombol *Siap Ujian* memberi peringatan jelas.
- **Keseimbangan Kisi-Kisi:** Menampilkan tabel perbandingan jumlah soal per TP & komposisi level kognitif (LOTS/MOTS/HOTS) antar-paket.
- **Opsional Uji Kesetaraan AI:** Kurator AI dapat diminta membandingkan tingkat kesulitan redaksi Paket A vs B vs C sebelum ujian dimulai.

### B. Distribusi Paket & Pengacakan 2 Tingkat
1. **Tingkat 1 — Pembagian Paket Antar-Siswa:**
   - **Mode Selang-Seling Nomor Meja (Rekomendasi Utama):** Membaca urutan meja dari `exam_rooms` Kurikulum → Meja 1 = Paket A, Meja 2 = Paket B, Meja 3 = Paket C, Meja 4 = Paket A, dst. **Menjamin secara matematis siswa kanan-kiri berbeda paket.**
   - **Mode Acak Merata (*Balanced Random*):** Jika ruangan belum dipetakan nomor mejanya, sistem membagi Paket A, B, C secara proporsional merata.
2. **Tingkat 2 — Pengacakan di Dalam Paket:**
   - Urutan nomor soal (dengan menjaga **Blok Wacana/Stimulus AKM** tetap utuh dalam satu blok) dan urutan opsi A–E diacak menggunakan *seed* unik per `(sessionId + studentId)` lalu **dikunci di `cbt_attempts`**.
   - Jika HP siswa *refresh* atau terputus, siswa kembali ke **paket dan urutan nomor yang sama persis**.

---

## 5. Bank Soal Hidup (*Living Item Bank*) & Kurator AI 2 Lapis

### Siklus Penanda Berkelanjutan Tiap Butir Soal
Setiap butir soal membawa rekam jejak permanen (`usage_count`, daftar ujian tempat soal pernah dipakai, tanggal terakhir dipakai, dan riwayat versi `v1 → v2`):

- **Peringatan *Cooldown*:** Saat guru merakit ujian baru dan memilih soal yang baru dipakai semester ini/lalu, muncul penanda *"Baru dipakai pada STS Ganjil 2026"*.
- **Versioning Aman:** Jika soal direvisi pasca-ujian, sistem menyimpan versi baru (`v2`) tanpa mengubah arsip `v1` agar integritas nilai ujian lama tetap utuh.

### Lapis 1 — Analisis Psikometri Deterministik (`0 Token AI`)
Begitu ujian ditutup, server otomatis menghitung standar **Teori Tes Klasik (CTT)** berdasarkan `question_bank_id` (tetap akurat meski nomor & huruf opsi diacak antar-siswa):

| Metrik | Rumus / Indikator | Klasifikasi Otomatis |
|---|---|---|
| **Indeks Kesukaran ($P$)** | Proporsi peserta yang menjawab benar | $>0{,}70$ Mudah · $0{,}30\text{–}0{,}70$ Sedang · $<0{,}30$ Sukar |
| **Daya Pembeda ($D$)** | $P_{\text{27\% atas}} - P_{\text{27\% bawah}}$ | $\ge 0{,}30$ Baik · $0{,}15\text{–}0{,}29$ Cukup · $<0{,}15$ Lemah · $<0$ Anomali |
| **Efektivitas Pengecoh** | Persentase pemilih tiap opsi A/B/C/D/E | Pengecoh `0%` = mati; pengecoh lebih banyak dipilih kelompok atas = curiga kunci salah |
| **Keadilan Antar-Paket** | Perbandingan rata-rata & simpangan baku Paket A vs B vs C | Menandai jika ada paket yang rata-rata skornya jomplang terlalu rendah/tinggi |

Dari hasil Lapis 1, setiap soal otomatis menerima **Lencana Status Mutu**:
- 🟢 **`SOAL_EMAS`** — Kesukaran sedang/ideal & daya pembeda baik (siap simpan untuk bank soal unggulan).
- 🟡 **`PERLU_REVISI`** — Terlalu mudah/sukar atau memiliki pengecoh mati (`0%`).
- 🔴 **`ANOMALI / GUGUR`** — Daya pembeda negatif ($D < 0$, indikasi kunci keliru atau redaksi jebakan).
- 🔒 **`COOLDOWN`** — Diistirahatkan sementara oleh guru/Kurikulum.

### Lapis 2 — AI sebagai Kurator Butir Soal (*On-Demand*, Pure-BYOK)
AI hanya dipanggil saat diklik guru/Waka Kurikulum (tidak berjalan terus-menerus) dan diprioritaskan pada soal yang bermasalah agar hemat token:
1. **Kurasi Pra-Ujian:** Memeriksa kejelasan redaksi, kesesuaian dengan TP Prota/Promes & target LOTS/MOTS/HOTS, kebebasan bias, serta kesetaraan kesulitan antar-Paket A/B/C.
2. **Kurasi Pasca-Ujian:** Menerima teks soal + statistik Lapis 1 ($P$, $D$, sebaran pilihan A–E), lalu menghasilkan:
   - Diagnosis penyebab anomali (misal ambiguitas kata *"kecuali"*, kemungkinan kunci salah, atau miskonsepsi umum siswa).
   - Usulan teks revisi siap klik **Terapkan sebagai Versi Baru (`v2`)** — keputusan akhir cukup disetujui oleh **Guru Mapel** agar operasional cepat, namun **seluruh status kesiapan soal, hasil analisis mutu, dan log revisi otomatis tereport ke dashboard Waka Kurikulum & Kepala Sekolah** (terintegrasi dengan laporan evaluasi mutu Lapis 1 & 2).

---

## 6. Keamanan Ujian, Anti-Curang & Ketahanan Jaringan

1. **Kunci Jawaban 100% Server-Side:** API tidak pernah mengirimkan `answer_key_json` ke browser siswa sebelum ujian selesai/ditutup.
2. **Token Sesi Dinamis + Jadwal Terkunci:** Akses soal hanya terbuka pada rentang jam jadwal Kurikulum + input token aktif 6 karakter dari pengawas ruang.
3. **Single-Device Lock:** `device_session_token` mencegah 1 akun dipakai login di 2 perangkat bersamaan; Pengawas Ruang memiliki tombol **Reset Login** bila HP siswa mati/ganti perangkat.
4. **Hard Proctoring (Auto-Lock + Batas Maksimal Pelanggaran):**
   - Setiap keluar layar penuh, pindah tab/aplikasi, atau kehilangan fokus tercatat ke server secara real-time.
   - **Auto-Lock:** Begitu siswa mencapai ambang pelanggaran (misal pelanggaran ke-1 atau sesuai pengaturan `lock_after_violations`), lembar ujian **langsung terkunci otomatis** (`status = LOCKED`, soal disembunyikan) hingga Pengawas Ruang menekan **Buka Kunci** (tercatat di `unlock_count` + berita acara).
   - **Batas Keras (`max_total_violations`):** Jika siswa melampaui batas maksimal pelanggaran yang ditetapkan sekolah (misal maksimal 3× pelanggaran/buka kunci), sistem menolak buka kunci biasa dan langsung mengakhiri sesi (*force submit* atau wajib eskalasi berita acara Waka Kurikulum).
5. **Strategi Exambro & Aplikasi Mobile (Android APK & iOS):**
   - **Satu Aplikasi EduOS (Hybrid via Capacitor — 1 Codebase React/Vite):** Tidak perlu membangun aplikasi terpisah. Aplikasi mobile EduOS berfungsi sebagai portal siswa sehari-hari, lalu otomatis berubah menjadi **Mode Exambro Ketat** begitu siswa masuk ke sesi ujian `/cbt`.
   - **Android (`.apk` Mandiri — Siap 100% Exambro Penuh):**
     - Dapat didistribusikan gratis sebagai file `.apk` resmi sekolah tanpa wajib Play Store.
     - Mendukung `FLAG_SECURE` (blokir screenshot & screen recording), **Lock Task Mode / Screen Pinning** (kunci tombol Home/Recent/Split-Screen), deteksi floating window/overlay, dan *signed header* anti-spoofing (`X-EduOS-Exambro-Sig`) yang diverifikasi server saat `require_exambro = true`.
   - **iOS (iPhone / iPad — Terbatas Kebijakan Apple):**
     - **Bisa menjadi Exambro penuh** menggunakan framework resmi Apple **`AEAssessmentSession` (Assessment Mode)** yang mengunci penuh iPhone/iPad (mematikan notifikasi, Siri, screenshot, clipboard, pindah app), **tetapi** mensyaratkan distribusi via **Apple App Store** (akun Apple Developer Program berbayar \$99/tahun) dan persetujuan *entitlement* asesmen dari Apple (tidak bisa pasang file bebas seperti `.apk`).
     - **Solusi Praktis untuk Siswa Pengguna iPhone sebelum rilis App Store:** Mendukung **Safe Exam Browser (SEB) for iOS** (gratis di App Store) atau Safari dengan *Hard Proctoring Auto-Lock* + deteksi pindah aplikasi yang tetap mengunci sesi di sisi server.
6. **Offline-Resilient Auto-Save:** Setiap klik jawaban langsung tersimpan ke `localStorage` (`0 ms`), lalu dikirim *batch* ke server setiap 15–20 detik. Indikator status koneksi tampil jelas di sudut layar siswa; jika Wi-Fi sempat putus, siswa tetap bisa lanjut mengerjakan dan jawaban otomatis tersinkron saat sinyal pulih.

---

## 6B. Ringkasan Keputusan Final yang Dikunci

| Aspek | Keputusan Final |
|---|---|
| **Mode Autentikasi Peserta Ujian** | **Hybrid Enterprise (`auth_mode` per sesi):** `EXAM_CARD` (Nomor Peserta + Password Ujian + Token) sebagai default ujian resmi Kurikulum, `SSO_TOKEN` untuk ulangan harian/tryout, dan `HYBRID` opsional. |
| **Pelimpahan Operasional Ujian (Least Privilege)** | **Waka Kurikulum** dapat melimpahkan akses ujian langsung (`cbt_delegations`, mendukung masa berlaku otomatis & pencabutan 1 klik) ke 2 tingkatan: **Panitia Ujian (`COMMITTEE`)** (akses penuh ruang, jadwal, kartu, sesi, token, proktor, tinjauan soal) dan **Operator CBT (`OPERATOR`)** (sinkron/cetak kartu, putar token, buka/tutup sesi, proktor semua ruang tanpa mengubah ruang/jadwal/soal). Tersedia ruang kerja terisolasi **`Panitia / Operator Ujian`** (`ExamCommitteeDashboard`). |
| **Otoritas Bank Soal** | **Guru Mapel** memegang wewenang penuh atas soal & persetujuan `SIAP_UJI` / revisinya; **Waka Kurikulum / Panitia Ujian (`COMMITTEE`) / Admin** dapat meninjau, membantu pengelolaan, dan menautkan ke jadwal ujian; rekap mutu otomatis mengalir ke Kurikulum & Kepala Sekolah. |
| **Pelanggaran Pindah Tab / Fokus** | **Auto-Lock** (lembar soal langsung terkunci & butuh *Buka Kunci* pengawas) dengan **batas maksimal pelanggaran** yang terukur (melewati batas = terkunci permanen / *force submit* + tercatat di berita acara). |
| **Skema Skor `[PGK]` (PG Kompleks)** | **All-or-Nothing** (wajib tepat seluruh pilihan benar tanpa salah pilih untuk mendapat poin penuh, guna menguji ketelitian dan analisis). |

---

## 7. Integrasi ke Buku Nilai, E-Raport & Akreditasi

- **1 Daftar Nilai Terpadu:** Siswa dari Paket A, B, dan C otomatis tergabung dalam 1 tabel nilai ujian (skala `0–100`) lengkap dengan kolom informasi paket yang dikerjakan.
- **1-Klik Tarik ke Buku Nilai & E-Raport:** Menulis ke `academic_assessments` (tipe `Sumatif` / `STS` / `SAS`) + `academic_grades` lengkap dengan referensi **`tpId` / `tpText`** dari Bank Soal sehingga deskripsi TP tertinggi/terendah E-Raport terisi otomatis.
- **Cetak Laporan Resmi Ber-Kop Surat Sekolah:**
  - Kisi-Kisi Ujian per Paket
  - Laporan Analisis Butir Soal ($P$, $D$, Efektivitas Pengecoh, Status Kurasi) — siap untuk bukti **Akreditasi Sekolah & Supervisi Pengawas Dinas**.
  - Rekap Berita Acara & Daftar Hadir CBT terhubung ke modul cetak [ExamManagementPanel.tsx](file:///d:/antigravity/portal-sekolah/src/pages/curriculum/ExamManagementPanel.tsx).

---

## 8. Peta Jalan Pembangunan Bertahap (4 Fase)

| Fase | Fokus Utama | Deliverable Utama |
|---|---|---|
| **Fase 1** | **Pondasi CBT & Relasi Kurikulum** | Tabel `cbt_*` (termasuk `cbt_participant_credentials`), integrasi panel CBT + Token + Auth Hybrid + Kartu Peserta/Proktor di [ExamManagementPanel.tsx](file:///d:/antigravity/portal-sekolah/src/pages/curriculum/ExamManagementPanel.tsx), route standalone `/ujian` & `/s/<sekolah>/ujian` (Hybrid Auth), tombol masuk dari Portal Siswa, dan *parity* Mode Virtual. |
| **Fase 2** | **Bank Soal Hidup & Studio Multi-Paket Guru** | 6 tipe soal AKM, Import 1 file Word/Excel/teks, Generator Soal AI berbasis TP, editor rumus KaTeX, Multi-Paket A/B/C + *Equivalence Guard* bobot & kisi-kisi, serta penanda *usage lineage* & *versioning*. |
| **Fase 3** | **Mesin Ujian Siswa & Layar Proktor** | Distribusi paket selang-seling nomor meja / acak merata, pengacakan nomor + blok stimulus + opsi terkunci per siswa, *offline-resilient auto-save*, single-device lock, soft proctoring, Exambro opsional, dan kontrol Reset/Tambah Waktu pengawas. |
| **Fase 4** | **Psikometri Lapis 1, Kurator AI Lapis 2 & E-Raport** | Kalkulasi otomatis $P$, $D$, pengecoh & keadilan antar-paket, Kurator AI pra/pasca-ujian (BYOK), koreksi esai cepat, 1-klik sinkron ke Buku Nilai/E-Raport, dan ekspor laporan Analisis Butir Soal ber-Kop Surat. |
