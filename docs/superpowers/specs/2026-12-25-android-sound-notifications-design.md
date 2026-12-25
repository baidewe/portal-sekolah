# Design Spec: Android Sound Notifications, Badge Counter & Quiet Hours (EduOS Universal)

**Date:** 2026-12-25  
**Scope:** Backend MySQL + FCM HTTP v1 Push Engine, Server Event Triggers, Web/APK Notification Center + Quiet Hours, Android Native FCM Service + Custom Chimes + App Icon Badge.

## 1. Goals & User Requirements
- **7 Core Notification Triggers:**
  1. **Prota/Promes:** Guru mengajukan (`SUBMITTED`) → Waka Kurikulum; Kurikulum/KS meminta revisi (`NEEDS_REVISION`/`REJECTED`, urgent) atau menyetujui (`CURRICULUM_VERIFIED`, `PRINCIPAL_APPROVED`) → Guru (dan KS saat diverifikasi Kurikulum).
  2. **Izin / Titip Tugas ke Guru Piket:** Guru melapor izin/kelas kosong (`teacher_absences`) → Guru Piket terjadwal hari tersebut (fallback semua tim piket) + Waka Kurikulum (**urgent chime**).
  3. **Supervisi Administrasi:** Penugasan, pengiriman bukti, permintaan revisi, dan hasil review supervisi (`notification_jobs`) → Guru / Supervisor terkait.
  4. **Feedback & Interaksi Siswa:** Refleksi belajar siswa (`lesson_reflections`) dan konsultasi siswa (`student_consultations`) → Guru pengampu.
  5. **Pengumuman Kepala Sekolah / Admin:** Pengumuman baru (`school_announcements`) → seluruh Guru & staf aktif sekolah.
  6. **Peringatan SOP Absensi dari Kepala Sekolah:** Tombol 1-klik di Rapor Kepatuhan KS (`POST /api/notifications/sop-reminder`) → Guru terkait (**urgent chime**).
  7. **Publikasi / Revisi Jadwal KBM & Ujian:** Saat Waka Kurikulum memublikasikan jadwal KBM atau jadwal ujian (`POST /api/notifications/schedule-published`) → seluruh Guru aktif sekolah.
- **Audio & UX Behavior:**
  - 2 nada chime elegan bawaan APK (`eduos_chime_soft.wav` untuk rutin, `eduos_chime_urgent.wav` untuk Piket / SOP KS / Revisi).
  - Muncul sebagai **Heads-up Notification** (pop-up banner saat layar aktif) dan tampil di **Lock Screen** + tetap berbunyi saat layar HP mati.
  - **App Icon Badge Counter** menampilkan jumlah notifikasi belum dibaca dan tersinkron saat notif dibaca di web/APK.
  - **Jam Tenang (Quiet Hours):** default `21:00–06:00` WIB (dapat diatur tiap user). Saat jam tenang, notifikasi tetap masuk dan memperbarui badge ikon, namun diarahkan ke channel senyap (`eduos_silent`) tanpa bunyi.
- **Non-Goals:** Pengingat masuk kelas lokal (No. 1) dan balasan otomatis piket (No. 2) sengaja tidak dimasukkan sesuai pilihan pengguna.

## 2. Approaches Considered
- **Approach A (WorkManager Polling + Local Alarm):** Zero external setup, namun memicu ~11.500+ request polling/hari ke DomaiNesia cPanel dan tertunda hingga ~15 menit saat layar mati.
- **Approach B (Selected — Hybrid FCM HTTP v1 Push + In-App Fallback):**
  - Instan **1–3 detik** saat layar mati (Android Doze Mode compatible), **0 polling background** di cPanel, gratis tanpa batas dari Google, menggunakan `google-auth-library` yang sudah ada di `package.json` tanpa dependensi baru.
  - **Graceful Fallback:** bila `FCM_SERVICE_ACCOUNT_JSON` / `google-services.json` belum dipasang, in-app Notification Bell + badge + Web Audio chime tetap bekerja penuh tanpa error dan APK tetap bisa di-build di GitHub Actions.

## 3. Architecture & RBAC Boundaries
- **MySQL Tables (`server/db.ts`):**
  - `user_device_tokens`: mapping `(user_uid, tenant_id, fcm_token, platform, app_version)`. User hanya boleh mendaftarkan/menghapus token miliknya sendiri; logout menghapus token dari device agar tidak bocor lintas akun.
  - `user_notifications`: inbox terisolasi per `(tenant_id, user_uid)` beserta `channel_tier`, `is_read`, `deep_link`.
  - `user_notification_prefs`: pengaturan `quiet_enabled`, `quiet_start`, `quiet_end`, `sound_enabled`, `tz_offset_minutes` per `user_uid`.
- **RBAC Enforcement:**
  - `register-token`, `unregister-token`, `inbox`, `mark-read`, `prefs`, `test-self`: strictly scoped to authenticated `getSessionUser(req).uid`.
  - `sop-reminder`: strictly `admin`, `super_admin`, `curriculum`, `platform_admin`.
  - `schedule-published`: strictly `curriculum`, `admin`, `super_admin`, `platform_admin`.
  - Automatic Firestore hooks (`prota_promes`, `teacher_absences`, `notification_jobs`, `lesson_reflections`, `student_consultations`, `school_announcements`): only trigger AFTER `enforceCollectionWriteRBAC` passes and DB write commits, non-blocking (`catch` logged).
- **Android Native (`android/app`):**
  - `NotificationHelper.kt`: 3 Notification Channels (`eduos_general_v1` + `eduos_chime_soft.wav`, `eduos_urgent_v1` + `eduos_chime_urgent.wav`, `eduos_silent_v1` tanpa suara), `IMPORTANCE_HIGH` + `VISIBILITY_PUBLIC` + `setShowBadge(true)` + `setNumber(unreadCount)`.
  - `EduOSMessagingService.kt`: menangani pesan data-only FCM saat foreground, background, maupun layar mati.
  - `EduOSBridge.kt` & `MainActivity.kt`: jembatan aman untuk meminta izin `POST_NOTIFICATIONS` (Android 13+), membaca token FCM (`getFcmToken()`), sinkron badge (`syncUnreadBadge(count)`), serta tes suara native.
  - Conditional `google-services` plugin di `android/app/build.gradle.kts` + decoding optional secret `ANDROID_GOOGLE_SERVICES_JSON` di `.github/workflows/build-android-apk.yml`.
