# Desain Fitur: Kelas Gabungan & Mode Manual Template Matriks pada Otomatisasi Jadwal Kurikulum

**Tanggal:** 2026-12-23  
**Ruang Lingkup:** Role Kurikulum (`Beban Mengajar`, `Otomatisasi Jadwal`, `Parameter Kelas`), Engine Penjadwalan, Utilitas Batch/Rest Area, dan Pengelompokan Sesi Guru.

---

## 1. Latar Belakang & Tujuan

Sekolah dengan keterbatasan infrastruktur ruang kelas sering menggabungkan dua atau lebih rombel (misalnya `XI-IPA` dan `XI-IPS`) pada mata pelajaran umum tertentu (seperti Seni Budaya, Agama/PAI, ASWAJA, atau mapel pilihan kurikulum) yang diampu oleh 1 guru yang sama pada jam yang sama.

Selain itu, dalam praktiknya Waka Kurikulum tidak selalu ingin menyerahkan penyusunan jadwal langsung ke generator otomatis (AI/algoritma). Kurikulum perlu bisa langsung melihat **matriks template jadwal kosong** dengan seluruh mata pelajaran dari Beban Mengajar sudah siap di **Rest Area** untuk disusun secara manual, sambil tetap menyediakan tombol **Generate Otomatis (AI)** kapan pun diinginkan.

### Tujuan (Goals)
1. **Penandaan & Keterangan Kelas Gabungan:** Kurikulum dapat menandai 2+ kelas pada mapel dan guru yang sama sebagai **Kelas Gabungan** beserta keterangan opsional (mis. `"Gabungan XI-IPA & XI-IPS — Ruang Aula"`), baik saat menambah beban mengajar baru maupun menggabungkan baris beban mengajar yang sudah ada.
2. **Validasi Bentrok Cerdas pada Matriks:** Penolakan double-booking guru (`BENTROK DICEGAH`) tetap berjalan ketat untuk semua jadwal normal, namun secara otomatis **mengizinkan** penempatan guru yang sama di hari & jam yang sama khusus untuk kelas-kelas yang ditandai sebagai satu grup gabungan (`combinedGroupId` sama).
3. **Perilaku Geser Tetap Fleksibel:** Saat drag-and-drop manual di matriks, tiap blok tetap bisa digeser secara bebas satu per satu; sistem mengenali keanggotaan gabungannya untuk validasi bentrok dan penanda visual.
4. **Dukungan Generator Otomatis (AI):** Jika Kurikulum memilih Generate Otomatis, algoritma mengenali grup kelas gabungan dan berusaha menempatkan kelas-kelas anggotanya secara serempak pada slot `(dayIndex, periodIndex)` yang sama.
5. **Mode Manual Template Awal:** Saat tab **Otomatisasi Jadwal** dibuka dan belum ada jadwal tersimpan (namun parameter kelas, guru, dan beban mengajar sudah lengkap), **matriks template jadwal kosong** langsung ditampilkan sejak awal dengan **seluruh mapel beban mengajar sudah tersedia di Rest Area** (Mode Manual siap pakai), berdampingan dengan tombol **Generate Otomatis (AI)**.
6. **Administrasi JP & Absensi Tetap Normal:** Hitungan beban JP guru (kapasitas & SK Mengajar) serta alur absensi guru tetap normal per rombel seperti aturan yang sudah berjalan.

### Non-Goals
- Tidak mengubah rumus hitungan JP administratif guru (SK Mengajar/Dapodik tetap per rombel).
- Tidak mengubah form absensi guru menjadi 1 form gabungan lintas kelas (absensi tetap per kelas/rombel secara administratif).
- Tidak mengubah struktur koleksi `schedules` menjadi multi-class array per dokumen (demi kompatibilitas penuh dengan Siswa, Guru, RBAC backend, LMS, Ujian, dan Analitik).

### Anti-Goals (Hal yang Harus Dicegah)
- Melonggarkan validasi bentrok secara global (yang justru meloloskan bentrok guru nyata di luar grup gabungan).
- Memecah sesi mengajar berurutan (mis. Jam ke-1–2) pada dashboard/absensi Guru ketika 1 guru mengajar 2 kelas paralel di jam yang sama.
- Menimpa pekerjaan manual Kurikulum secara diam-diam saat tombol Generate Otomatis diklik.

---

## 2. Pendekatan Arsitektur yang Dipilih

### Pendekatan yang Dipertimbangkan
1. **Pendekatan A (Dipilih): 1 record per kelas + metadata grup opsional (`combinedGroupId`, `combinedNote`)**
   - Setiap kelas tetap disimpan sebagai baris standar di `curriculum_data.teachingLoads` dan dokumen standar di `schedules`, ditambah field opsional `combinedGroupId?: string` dan `combinedNote?: string`.
   - **Kelebihan:** 100% backward-compatible dengan 15+ konsumen `teachingLoads` & `schedules` (RBAC `server/firestoreApi.ts`, `server/lmsApi.ts`, `server/curriculumRuleEngine.ts`, Jadwal Siswa, Absensi, Prota/Promes, Ujian, SK Mengajar, Rollover).
   - **Trade-off:** Perlu sinkronisasi grup ringan saat kelas dihapus atau gabungan dilepas.
2. **Pendekatan B (Ditolak): Mengubah `className: string` menjadi `classNames: string[]`**
   - Memecah kompatibilitas di seluruh backend RBAC, LMS, Ujian, dan dashboard siswa/guru dengan risiko regresi sangat tinggi.
3. **Pendekatan C (Ditolak): Hanya melonggarkan bentrok manual tanpa penanda di Beban Mengajar & Generator**
   - Tidak akurat membedakan bentrok nyata vs kelas gabungan, dan generator tetap memisahkan/membuang ke Rest Area.

---

## 3. Rancangan Detail per Komponen

### 3.1. Model Data (Backward-Compatible)
Semua field baru bersifat **opsional** sehingga data lama tetap valid tanpa migrasi paksa:

- **`TeachingLoad`** (`curriculum_data.teachingLoads` & `src/domains/academic/types.ts`):
  ```ts
  interface TeachingLoad {
    id: string;
    className: string;
    subject: string;
    teacherId: string;
    hours: number;
    combinedGroupId?: string; // ID unik bersama untuk kelas-kelas yang digabung
    combinedNote?: string;    // Keterangan opsional dari kurikulum (mis. "Gabung di Aula")
  }
  ```
- **`AcademicSchedule`** (`schedules` collection):
  - Menyimpan field opsional `combinedGroupId?: string` dan `combinedNote?: string` saat ditulis lewat `buildReplaceSchedulesPlan`.
- **`ScheduleRestAreaItem`** (`curriculum_data.scheduleRestArea`):
  - Menyimpan field opsional `combinedGroupId?: string` dan `combinedNote?: string`, disanitasi oleh `sanitizeRestAreaItems()` dan dipertahankan oleh `reconcileRestAreaItems()` (juga otomatis mewarisi `combinedGroupId`/`combinedNote` terbaru dari `teachingLoads` saat rekonsiliasi!).

---

### 3.2. Tab Beban Mengajar (`BebanMengajarPanel`)
1. **Mode Input Beban Mengajar Baru:**
   - Tambahkan toggle/checkbox **"Kelas Gabungan"** di form Tambah Beban Mengajar.
   - **Mode Tunggal (default):** sama persis seperti sekarang (`<select>` 1 kelas).
   - **Mode Kelas Gabungan:**
     - Pilihan kelas menjadi **multi-pilih checkbox** (minimal 2 kelas dipilih).
     - Muncul input opsional **Keterangan Gabungan** (placeholder: `Misal: Gabung di Aula / Lab Seni`).
     - Saat disubmit, sistem membuat 1 entri `TeachingLoad` per kelas terpilih dengan `combinedGroupId` yang sama (mis. `comb_${Date.now()}`) dan `combinedNote` yang sama.
     - Validasi duplikat tetap memeriksa kombinasi `(className, subject, teacherId)` untuk tiap kelas terpilih.
     - Validasi peringatan kapasitas jam guru & kapasitas slot kelas tetap berjalan **normal** (tidak berubah sesuai aturan awal).
2. **Menggabungkan / Melepas Beban Mengajar yang Sudah Ada:**
   - Di **Daftar Beban Mengajar**, baris yang sudah memiliki `combinedGroupId` menampilkan badge kecil (mis. `Gabungan` + daftar kelas pasangannya & `combinedNote`).
   - Tersedia aksi cepat:
     - **"Gabungkan Kelas"** (atau pilih/tandai baris dengan mapel & guru sama → klik gabungkan + isi keterangan opsional) agar data yang sudah terlanjur diinput satu per satu tetap bisa ditandai sebagai gabungan tanpa harus hapus & input ulang.
     - **"Lepas Gabungan"** pada baris tergabung untuk menghapus `combinedGroupId`/`combinedNote` (jika grup tersisa hanya 1 kelas, otomatis dibersihkan agar tidak ada grup 1 kelas).
     - **"Edit Keterangan"** untuk mengubah `combinedNote` semua anggota grup sekaligus.

---

### 3.3. Mode Manual Template Matriks Awal vs Mode Otomatis (AI) (`OtomatisasiPanel`)

```
+-------------------------------------------------------------------+
| [Ringkasan: Total Kelas | Total Guru | Total Beban Mengajar (JP)] |
+-------------------------------------------------------------------+
| Banner Status & Kontrol:                                          |
|  - Jika grid kosong & Rest Area terisi -> "Mode Manual (Template  |
|    Siap Susun)" — geser blok dari Rest Area ke matriks, atau klik |
|    Generate Otomatis (AI).                                        |
|  - Jika sebagian/semua terisi -> "Jadwal Ditampilkan" + info sisa |
|    JP di Rest Area (jika ada).                                    |
|                                                                   |
| Tombol Aksi:                                                      |
|  [Generate Otomatis (AI)] [Simpan ke Database] [Ekspor CSV]       |
|  [Cetak PDF] [Kosongkan Grid ke Rest Area] [Hapus Jadwal]         |
+-------------------------------------------------------------------+
| Rest Area (N JP belum terdistribusi)                              |
|  [XI-IPA | A1 (Gab)] [XI-IPS | A1 (Gab)] [X | B4] ...             |
+-------------------------------------------------------------------+
| KODE MATPEL |   SENIN / SELASA / RABU / KAMIS / JUMAT / SABTU     |
|             |   (Matriks kosong siap drop / terisi hasil susunan) |
|             |                                         | KODE GURU |
+-------------------------------------------------------------------+
```

**Alur State pada `OtomatisasiPanel`:**
1. **Saat data masih dimuat (`!scheduleLoaded || loadingMasterData`):** tampil spinner pemuatan.
2. **Saat parameter belum lengkap (`!isReady`):** tampil peringatan "Data Parameter Belum Lengkap!" (sama seperti sekarang).
3. **Saat parameter lengkap (`isReady === true`) dan database masih kosong (`schedule.length === 0 && savedRestArea.length === 0`):**
   - Tidak lagi memblokir tampilan matriks di balik layar kosong!
   - Otomatis mengisi `restAreaItems` dari seluruh `loads` lewat `reconcileRestAreaItems({ loads, schedule: [], savedRestArea: [] })`.
   - Matriks jadwal kosong + Rest Area + Kode Matpel + Kode Guru **langsung tampil di awal** (Mode Manual siap susun).
4. **Saat Kurikulum langsung drag-and-drop dari Rest Area ke matriks (Mode Manual):**
   - User menyusun jadwal secara manual sesuai keinginan, lalu klik **Simpan ke Database**.
   - Baik jadwal terpasang maupun sisa di Rest Area langsung tersimpan atomik di MySQL (`schedules` + `curriculum_data.scheduleRestArea`) sehingga aman untuk dilanjutkan di sesi berikutnya.
5. **Saat Kurikulum klik "Generate Otomatis (AI)":**
   - Jika sudah ada minimal 1 blok di matriks (`schedule.length > 0`), tampilkan konfirmasi singkat (`window.confirm`) agar tidak menimpa susunan manual/tersimpan tanpa sengaja.
   - Menjalankan mekanisme `generateSchedule(...)` yang sudah ada (ditambah dukungan kelas gabungan), mengisi matriks, dan menaruh sisa yang tidak muat ke Rest Area.
6. **Tombol "Kosongkan Grid ke Rest Area (Tanpa Simpan)":**
   - Memindahkan seluruh blok dari matriks kembali ke Rest Area (reset ke template manual kosong di memori lokal tanpa menghapus DB sebelum klik Simpan).
7. **Tombol "Hapus Jadwal":**
   - Menghapus jadwal & `scheduleRestArea` di database seperti sekarang, lalu otomatis kembali ke tampilan template manual kosong dengan seluruh beban mengajar siap di Rest Area.

---

### 3.4. Validasi Bentrok Drag & Drop untuk Kelas Gabungan (`handleDropToCell`)
Perilaku geser tetap **satu per satu (bebas)**, dengan aturan validasi baru yang ditarik ke helper murni teruji (`canShareTeacherSlot` di `scheduleBatchUtils.ts`):

- **Aturan `canShareTeacherSlot(itemA, itemB)`:**
  - Mengembalikan `true` **HANYA JIKA**:
    1. Keduanya memiliki `combinedGroupId` yang tidak kosong dan **identik** (`a.combinedGroupId === b.combinedGroupId`),
    2. Keduanya memiliki `teacherId` yang sama,
    3. Keduanya memiliki `subject` yang sama (case-insensitive trimmed), dan
    4. Keduanya berada pada `className` yang **berbeda** (bukan sel kelas yang sama).
  - Untuk semua kasus lain → `false` (tetap bentrok!).
- **Penerapan pada `handleDropToCell(e, d, p, cls)`:**
  - Saat mengecek `doubleBooked` di slot target `(d, p)`:
    - Abaikan konflik hanya untuk item yang memenuhi `canShareTeacherSlot(draggedItemWithTargetClass, s)`.
    - Jika guru tersebut sudah mengajar item lain di `(d, p)` yang **bukan** satu `combinedGroupId` → **TETAP DITOLAK** dengan pesan `BENTROK DICEGAH`.
    - Jika diperbolehkan karena satu `combinedGroupId` → penempatan diizinkan dan tampil notifikasi info (warna biru/hijau lembut, bukan error): `"Kelas Gabungan dikenali: <subject> (<classA> + <classB>) pada <Hari> Jam ke-<N>"` (plus `combinedNote` jika ada).
  - Cek bentrok saat **tukar sel (`swapDoubleBooked`)** juga memakai `canShareTeacherSlot` yang sama.
  - **Indikator Visual:**
    - Di Rest Area dan di sel matriks, blok yang punya `combinedGroupId` diberi penanda visual kecil (mis. badge/titik ungu-indigo `Gab` atau border aksen indigo) dan `title` tooltip yang memuat keterangan gabungan (`combinedNote`) serta daftar kelas pasangannya.

---

### 3.5. Dukungan Kelas Gabungan pada Generator Otomatis (`scheduleGenerator.ts`)
- Sebelum memecah beban menjadi blok JP (`blockSize` maks 3):
  - Beban mengajar yang memiliki `combinedGroupId` sama (dengan `teacherId` & `subject` sama dan minimal 2 kelas unik) dikelompokkan sebagai **Combined Block** untuk jam bersama (`sharedHours = Math.min(...memberHours)`), sementara jika ada selisih jam di salah satu kelas, sisanya dijadwalkan sebagai blok reguler biasa.
  - Untuk sebuah **Combined Block** dengan daftar `memberClasses = [cls1, cls2, ...]`:
    - Slot `(d, p..p+blockSize-1)` valid jika `teacherTimetable[teacherId]` kosong **DAN** `classTimetable[c]` kosong untuk **semua** `c` dalam `memberClasses`.
    - Saat ditempatkan (di backtracking maupun greedy fallback), tandai `teacherTimetable[teacherId]` dan seluruh `classTimetable[c]` terpakai, lalu emit 1 item `schedule` per kelas anggota dengan membawa `combinedGroupId` dan `combinedNote`.
    - Saat backtrack, lepaskan semuanya secara serempak.
  - Jika sebuah Combined Block tidak menemukan slot bersama yang kosong, item-item kelas anggotanya tidak ditempatkan dan otomatis masuk ke **Rest Area** (lengkap dengan `combinedGroupId` & `combinedNote`) melalui `reconcileRestAreaItems`.

---

### 3.6. Kompatibilitas Hilir & Edge Cases
1. **Pengelompokan Sesi Mengajar Guru (`src/lib/scheduleSessionUtils.ts`):**
   - Perbaiki `groupConsecutiveScheduleSessions()` agar mengelompokkan slot per kunci `(dayIndex, className, subject)` terlebih dahulu sebelum menggabungkan `periodIndex` berurutan, lalu mengurutkan hasil akhir secara kronologis `(dayIndex, startPeriodIndex, className)`.
   - **Hasil:** Jika guru mengajar kelas gabungan `XI-IPA` & `XI-IPS` pada Senin Jam ke-1 dan Jam ke-2, Absensi Guru & Ringkasan Hari Ini menampilkan 2 sesi utuh:
     - `Jam ke-1–2 (2 JP): XI-IPA — ASWAJA`
     - `Jam ke-1–2 (2 JP): XI-IPS — ASWAJA`
     (tidak terpecah menjadi 4 sesi terpisah masing-masing 1 JP).
2. **Hapus / Rename Kelas di `ParameterMasterPanel`:**
   - Saat kelas dihapus: jika sebuah `combinedGroupId` akhirnya hanya menyisakan 1 beban mengajar, otomatis hapus `combinedGroupId` dan `combinedNote` dari baris tersisa tersebut.
   - Saat kelas di-rename: `combinedGroupId` dan `combinedNote` tetap dipertahankan pada `teachingLoads` & `schedules`.
3. **Ekspor CSV:**
   - Menambahkan kolom opsional `Keterangan` (berisi label gabungan / `combinedNote` jika ada, kosong jika reguler).
4. **Rekonsiliasi Rest Area (`reconcileRestAreaItems`):**
   - Tetap mencocokkan berdasarkan `(className, subject, teacherId)` dan otomatis menyisipkan/menyinkronkan `combinedGroupId` serta `combinedNote` dari `teachingLoads` terkini (jadi meskipun Kurikulum baru menambahkan tanda gabungan setelah jadwal pernah disimpan, indikator gabungan dan validasi drag-drop langsung aktif!).

---

## 4. Rencana Pengujian & Verifikasi
1. **Unit Test (`scheduleBatchUtils.test.ts`):**
   - `canShareTeacherSlot`: mengizinkan `combinedGroupId` sama (kelas beda, guru & mapel sama), menolak `combinedGroupId` beda/kosong, menolak kelas sama, menolak beda mapel/guru.
   - `sanitizeRestAreaItems` & `reconcileRestAreaItems`: melestarikan dan menyinkronkan `combinedGroupId` + `combinedNote` dari `loads`, serta menghasilkan full Rest Area saat `schedule = []` (Mode Manual template awal).
   - `buildReplaceSchedulesPlan`: melestarikan `combinedGroupId` & `combinedNote` saat menyimpan ke `schedules`.
2. **Unit Test (`scheduleGenerator.test.ts` — baru):**
   - Grup gabungan ditempatkan pada `(dayIndex, periodIndex)` yang sama di seluruh kelas anggota tanpa bentrok dengan kelas/guru lain.
   - Beban reguler tetap menolak double-booking guru di slot yang sama.
3. **Unit Test (`scheduleSessionUtils.test.ts` — baru/update):**
   - Sesi gabungan paralel Jam 1–2 (`XI-IPA` & `XI-IPS` oleh guru yang sama) tetap tergabung menjadi 2 sesi utuh `Jam ke-1–2 (2 JP)` (bukan 4 sesi 1 JP).
4. **Verifikasi Build & Typecheck:**
   - `npx tsx --test` pada semua test akademik/schedule.
   - `npm run lint` (`tsc --noEmit`).
   - `npm run build`.
