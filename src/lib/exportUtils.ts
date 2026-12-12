import { virtualDatabase } from '../foundation/sandbox/VirtualDatabase';

export interface CollectionGroup {
  id: string;
  name: string;
  description: string;
  icon?: string;
  collections: {
    key: string;
    label: string;
    description: string;
  }[];
}

/**
 * Tenant-scoped corporate backup catalog (10 school modules).
 * Strictly excludes platform control-plane collections (tenants, platform_*,
 * subscription_plans, tenant_subscriptions, feature_flags, role_permissions)
 * so Admin Sekolah can only back up & restore their own school's data.
 */
export const MODULE_COLLECTION_GROUPS: CollectionGroup[] = [
  {
    id: 'school_setup_identity',
    name: 'Setup Awal, Profil Sekolah & Akun',
    description: 'Identitas sekolah, wizard setup awal, PIN role, akun pengguna sekolah, dan undangan staf.',
    collections: [
      { key: 'school_profiles', label: 'Profil Dasar Sekolah', description: 'Identitas resmi sekolah, NPSN, jenjang, alamat, dan kontak' },
      { key: 'onboarding_states', label: 'Status Setup Awal (Wizard)', description: 'Progres kelengkapan inisialisasi portal tiap role' },
      { key: 'settings', label: 'Konfigurasi Global & PIN Role', description: 'Tahun ajaran aktif, semester, PIN kurikulum/kepsek/TU/admin' },
      { key: 'users', label: 'Pengguna Sekolah', description: 'Akun guru, staf TU, bendahara, kurikulum, kepsek, siswa, dan wali' },
      { key: 'user_roles', label: 'Relasi Peran Pengguna', description: 'Penetapan role/peran spesifik pengguna di sekolah' },
      { key: 'tenant_memberships', label: 'Keanggotaan Sekolah', description: 'Relasi keanggotaan aktif pengguna terhadap sekolah' },
      { key: 'staff_invitations', label: 'Undangan Staf & Guru', description: 'Daftar undangan email guru/staf yang dibuat saat onboarding' },
      { key: 'tenant_admin_invitations', label: 'Undangan Admin Sekolah', description: 'Daftar penunjukan/undangan admin sekolah' },
    ],
  },
  {
    id: 'academic_curriculum',
    name: 'Akademik, Kurikulum & Jadwal',
    description: 'Tahun ajaran, kalender akademik, jam pelajaran, rombel, wali kelas, jadwal KBM, dan ujian.',
    collections: [
      { key: 'academic_years', label: 'Tahun Ajaran', description: 'Master tahun pelajaran aktif dan historis' },
      { key: 'academic_semesters', label: 'Semester Akademik', description: 'Master semester ganjil/genap' },
      { key: 'academic_periods', label: 'Periode Akademik', description: 'Konfigurasi siklus & status kunci periode' },
      { key: 'academic_subjects', label: 'Mata Pelajaran', description: 'Master mata pelajaran & kurikulum' },
      { key: 'academic_classes', label: 'Master Rombel Rollover', description: 'Struktur kelas untuk otomatisasi rollover jadwal' },
      { key: 'classes', label: 'Rombongan Belajar (Kelas)', description: 'Data ruang kelas dan penetapan wali kelas' },
      { key: 'schedules', label: 'Jadwal Pelajaran', description: 'Alokasi jam pelajaran guru dan kelas' },
      { key: 'teacher_schedules', label: 'Jadwal Mengajar Guru', description: 'Distribusi jadwal mengajar guru per periode' },
      { key: 'curriculum_data', label: 'Setup Kurikulum & Kalender', description: 'Struktur waktu, kelas, wali kelas, piket, beban mengajar & kalender' },
      { key: 'curriculum_kb', label: 'Basis Pengetahuan Kurikulum (KOSP & ATP)', description: 'Kerangka kurikulum, KKTP, nilai khas KOSP, dan ATP MGMP sekolah untuk AI' },
      { key: 'prota_promes', label: 'Prota & Promes', description: 'Program tahunan dan semester guru' },
      { key: 'ketersediaan', label: 'Ketersediaan Mengajar Guru', description: 'Preferensi hari & jam kosong guru (time-off)' },
      { key: 'exam_rooms', label: 'Ruang Ujian', description: 'Data ruangan pelaksanaan asesmen/ujian' },
      { key: 'exam_schedules', label: 'Jadwal Ujian', description: 'Sesi dan jadwal tes/asesmen' },
      { key: 'exam_reports', label: 'Laporan Ujian', description: 'Rekapitulasi hasil dan berita acara ujian' },
      { key: 'academic_assessments', label: 'Penilaian Akademik', description: 'Komponen nilai formatif & sumatif' },
      { key: 'academic_grades', label: 'Nilai Siswa', description: 'Daftar nilai mata pelajaran siswa' },
      { key: 'academic_report_cards', label: 'Rapor Akademik', description: 'Kompilasi cetak rapor semester' },
    ],
  },
  {
    id: 'students',
    name: 'Kesiswaan, Absensi & Pembinaan',
    description: 'Profil siswa, wali kelas, absensi harian, catatan kasus/pelanggaran, prestasi, dan kenaikan kelas.',
    collections: [
      { key: 'student_academic_profiles', label: 'Profil Akademik Siswa', description: 'NISN, NIS, dan data kesiswaan terintegrasi' },
      { key: 'student_guardians', label: 'Data Orang Tua / Wali', description: 'Kontak dan biodata wali siswa' },
      { key: 'student_health', label: 'Rekam Kesehatan Siswa', description: 'Data fisik dan riwayat medis' },
      { key: 'student_enrollments', label: 'Riwayat Penempatan Kelas', description: 'Histori rombel dan semester siswa' },
      { key: 'student_achievements', label: 'Prestasi Siswa', description: 'Catatan kejuaraan dan capaian' },
      { key: 'student_violations', label: 'Catatan Pelanggaran & Poin', description: 'Riwayat kedisiplinan dan konseling' },
      { key: 'student_cases', label: 'Catatan Kasus Wali Kelas', description: 'Log pembinaan & tindak lanjut wali kelas' },
      { key: 'student_documents', label: 'Dokumen Kesiswaan', description: 'Ijazah, KK, Akta, dan berkas siswa' },
      { key: 'student_extracurriculars', label: 'Ekstrakurikuler', description: 'Keikutsertaan kegiatan non-akademik' },
      { key: 'student_portfolios', label: 'Portofolio Siswa', description: 'Karya dan capaian proyek pembelajaran' },
      { key: 'promotion_audits', label: 'Audit Kenaikan Kelas', description: 'Log eksekusi kenaikan/kelulusan rombel' },
      { key: 'attendance_logs', label: 'Presensi Siswa & Guru', description: 'Log kehadiran harian dan per mata pelajaran' },
    ],
  },
  {
    id: 'teachers',
    name: 'Kepegawaian & Perangkat Guru',
    description: 'Profil guru, sertifikasi, beban jam mengajar, perangkat ajar, dan jurnal piket.',
    collections: [
      { key: 'teacher_profiles', label: 'Profil Guru & Staf', description: 'NUPTK, NIP, dan biodata lengkap guru' },
      { key: 'teacher_employments', label: 'Data Kepegawaian', description: 'Status SK, golongan, TMT, dan kontrak' },
      { key: 'teacher_certifications', label: 'Sertifikasi Pendidik', description: 'Sertifikat profesi guru & PPG' },
      { key: 'teacher_teaching_loads', label: 'Beban Jam Mengajar', description: 'Total jam wajib dan tugas tambahan' },
      { key: 'teacher_tools', label: 'Perangkat Pembelajaran', description: 'Modul ajar, RPP, CP, TP, LKPD, dan ATP' },
      { key: 'teacher_documents', label: 'Dokumen Administrasi Guru', description: 'SK pembagian tugas dan portofolio guru' },
      { key: 'teacher_absences', label: 'Izin & Titip Tugas Guru', description: 'Laporan guru berhalangan & instruksi tugas untuk Guru Piket' },
      { key: 'piket_logs', label: 'Jurnal Guru Piket', description: 'Laporan harian piket dan ketertiban sekolah' },
    ],
  },
  {
    id: 'admission_ppdb',
    name: 'PPDB / Penerimaan Siswa Baru',
    description: 'Gelombang pendaftaran, pendaftar & tautan KK/KTP, verifikasi berkas, dan seleksi.',
    collections: [
      { key: 'admission_waves', label: 'Gelombang PPDB', description: 'Master gelombang, jadwal, dan kuota' },
      { key: 'admission_applicants', label: 'Data Calon Pendaftar', description: 'Formulir pendaftaran, kontak WA, dan tautan berkas KK/KTP' },
      { key: 'admission_registrations', label: 'Registrasi Formulir PPDB', description: 'Biodata lengkap & pilihan jurusan/program' },
      { key: 'admission_document_requirements', label: 'Syarat Berkas PPDB', description: 'Daftar kelengkapan dokumen pendaftaran' },
      { key: 'admission_payments', label: 'Pembayaran Formulir PPDB', description: 'Bukti bayar pendaftaran dan daftar ulang' },
      { key: 'admission_selection_configs', label: 'Konfigurasi Seleksi', description: 'Bobot nilai tes, wawancara, dan passing grade' },
      { key: 'admission_audits', label: 'Log Audit PPDB', description: 'Riwayat verifikasi berkas dan approval panitia' },
    ],
  },
  {
    id: 'supervision',
    name: 'Supervisi Kepala Sekolah',
    description: 'Instrumen supervisi kepala sekolah, observasi kelas, bukti fisik, dan tindak lanjut.',
    collections: [
      { key: 'supervisions', label: 'Sesi Supervisi', description: 'Jadwal dan status supervisi guru oleh kepala sekolah' },
      { key: 'supervision_evidences', label: 'Bukti Fisik & Eviden', description: 'Dokumen dan catatan observasi supervisi' },
      { key: 'supervision_follow_ups', label: 'Tindak Lanjut & Rekomendasi', description: 'Rencana perbaikan dan pembinaan guru' },
      { key: 'supervision_sessions', label: 'Sesi Supervisi Terintegrasi', description: 'Data sesi supervisi lengkap' },
    ],
  },
  {
    id: 'parents',
    name: 'Portal Wali Murid & Komunikasi',
    description: 'Akun orang tua, relasi anak, persetujuan kegiatan, dan utas pesan sekolah-wali.',
    collections: [
      { key: 'parents', label: 'Master Akun Wali Murid', description: 'Profil dan kontak WhatsApp orang tua' },
      { key: 'parent_student_relations', label: 'Relasi Orang Tua - Siswa', description: 'Tautan anak kandung/wali ke siswa' },
      { key: 'parent_invitations', label: 'Undangan Tautan Wali', description: 'Kode aktivasi sambung akun wali' },
      { key: 'parent_approvals', label: 'Persetujuan Kegiatan Wali', description: 'Konfirmasi izin kegiatan siswa' },
      { key: 'parent_communications', label: 'Pengumuman Orang Tua', description: 'Riwayat pengumuman langsung ke wali' },
      { key: 'parent_timelines', label: 'Linimasa Perkembangan Anak', description: 'Feed aktivitas dan kabar belajar siswa' },
      { key: 'parent_threads', label: 'Utas Chat Wali Murid', description: 'Topik percakapan antara guru/sekolah dan wali' },
      { key: 'parent_messages', label: 'Pesan Chat Wali Murid', description: 'Isi pesan komunikasi sekolah dan orang tua' },
    ],
  },
  {
    id: 'finance',
    name: 'Keuangan & Pembayaran SPP',
    description: 'Master tarif SPP, tagihan, transaksi pembayaran, kas, jurnal, beasiswa, dan gaji.',
    collections: [
      { key: 'billing_events', label: 'Event Tagihan Rutin', description: 'Jadwal penagihan SPP bulanan & DSP' },
      { key: 'payments', label: 'Log Transaksi Kasir', description: 'Riwayat pembayaran fisik & online siswa' },
      { key: 'finance_billings', label: 'Master Tagihan Siswa', description: 'Daftar invoice dan rincian pos tagihan' },
      { key: 'finance_payments', label: 'Pencatatan Pembayaran Lengkap', description: 'Audit trail kas masuk bendahara' },
      { key: 'finance_invoices', label: 'Faktur & Kuitansi', description: 'Nomor invoice resmi dan status pelunasan' },
      { key: 'finance_ledgers', label: 'Buku Besar Keuangan', description: 'Pos akun debet/kredit sekolah' },
      { key: 'finance_journals', label: 'Jurnal Transaksi Umum', description: 'Jurnal kas harian dan pengeluaran' },
      { key: 'finance_cash_flows', label: 'Arus Kas Sekolah', description: 'Laporan cash flow masuk dan keluar' },
      { key: 'finance_scholarships', label: 'Beasiswa & Keringanan', description: 'Data siswa penerima subsidi SPP' },
      { key: 'finance_payrolls', label: 'Penggajian Guru & Staf', description: 'Slip gaji dan honor mengajar' },
    ],
  },
  {
    id: 'administration_tu',
    name: 'Tata Usaha, Persuratan & Pengumuman',
    description: 'Template surat otomatis, nomor surat keluar/masuk, arsip dokumen, dan pengumuman resmi.',
    collections: [
      { key: 'letter_templates', label: 'Template Surat Resmi', description: 'Format surat aktif, dispensasi, mutasi, dll' },
      { key: 'letters', label: 'Arsip Surat Keluar / Masuk', description: 'Daftar surat terbit dan nomor agenda' },
      { key: 'doc_templates', label: 'Template Dokumen V2', description: 'Format form dan cetak dinamis' },
      { key: 'doc_items', label: 'Item Dokumen Digital', description: 'Berkas arsip digital sekolah' },
      { key: 'doc_signatures', label: 'Tanda Tangan Digital', description: 'Log otorisasi dokumen elektronik' },
      { key: 'school_announcements', label: 'Pengumuman Sekolah', description: 'Pengumuman resmi yang diterbitkan Kepala Sekolah/Admin' },
      { key: 'student_card_templates', label: 'Template Kartu Pelajar (CR80)', description: 'Desain latar & tata letak cetak kartu pelajar dari Tata Usaha' },
    ],
  },
  {
    id: 'website_archive_audit',
    name: 'Website Sekolah, Arsip & Audit',
    description: 'Profil publik, template desain website, berita CMS, arsip semester, notifikasi, dan log audit.',
    collections: [
      { key: 'tenant_public_profiles', label: 'Profil & Desain Website', description: 'Template website, warna, sambutan, logo, subdomain, dan kontak' },
      { key: 'tenant_cms_contents', label: 'Artikel & Konten Berita', description: 'Berita kegiatan, artikel, dan pengumuman publik' },
      { key: 'website_pages', label: 'Halaman Statis Website', description: 'Halaman Visi Misi, Fasilitas, dan Kontak' },
      { key: 'website_articles', label: 'Arsip Artikel Sekolah', description: 'Koleksi postingan artikel' },
      { key: 'website_settings', label: 'Pengaturan Tampilan CMS', description: 'Tema warna, navigasi menu, dan footer' },
      { key: 'school_archives', label: 'Arsip Semester & Snapshot', description: 'Rekap kompilasi akhir semester dan snapshot pemulihan' },
      { key: 'audit_logs', label: 'Log Audit Sekolah', description: 'Jejak aktivitas admin sekolah, backup, dan restore' },
      { key: 'notifications', label: 'Notifikasi Sistem', description: 'Pemberitahuan in-app pengguna sekolah' },
      { key: 'notification_jobs', label: 'Antrean Pengiriman Pesan', description: 'Queue WhatsApp & email gateway sekolah' },
      { key: 'notification_preferences', label: 'Preferensi Notifikasi', description: 'Pengaturan saluran broadcast sekolah' },
    ],
  },
];

export const ALL_SYSTEM_COLLECTION_KEYS = Array.from(
  new Set(MODULE_COLLECTION_GROUPS.flatMap((group) => group.collections.map((c) => c.key)))
);

export const ALLOWED_TENANT_COLLECTION_SET = new Set(ALL_SYSTEM_COLLECTION_KEYS);

export interface UploadsManifestMeta {
  totalReferenced: number;
  totalExisting: number;
  totalSizeBytes: number;
  files?: { url: string; exists: boolean; sizeBytes: number }[];
}

export interface ExportMeta {
  appName: string;
  schoolName?: string;
  tenantId?: string;
  exportedAt: string;
  schemaVersion: string;
  engine?: string;
  exportedBy: string;
  tenantFilter: string;
  isVirtualMode: boolean;
  checksum?: string;
  totalCollections: number;
  totalDocuments: number;
  collectionsSummary: Record<string, number>;
  uploadsManifest?: UploadsManifestMeta;
  securityNotes?: string[];
}

export interface ExportDatabasePayload {
  _meta: ExportMeta;
  data: Record<string, any[]>;
}

export interface ExportProgress {
  currentCollection: string;
  collectionIndex: number;
  totalCollections: number;
  documentsCount: number;
  phase: 'idle' | 'fetching' | 'compressing' | 'completed' | 'error';
  errorMessage?: string;
}

export interface ImportValidationResult {
  isValid: boolean;
  isLegacyFormat: boolean;
  meta?: ExportMeta;
  detectedCollections: string[];
  allowedCollections: string[];
  blockedCollections: string[];
  totalDocuments: number;
  collectionDocCounts: Record<string, number>;
  hasChecksum: boolean;
  tenantMatches: boolean;
  validationErrors: string[];
  validationWarnings: string[];
}

export interface TenantBackupStatus {
  engine: string;
  online: boolean;
  tenantId: string;
  schoolName: string;
  totalAllowedCollections: number;
  activeCollectionsCount: number;
  totalDocuments: number;
  estimatedSizeBytes: number;
  collectionCounts: Record<string, number>;
  lastBackupAt: string | null;
  lastBackupBy: string | null;
  semesterArchivesCount: number;
  ppdbFilesCount: number;
  ppdbFilesBytes: number;
}

export interface SchoolArchiveSummary {
  id: string;
  academicYear: string;
  semester: string;
  label: string;
  createdAt: string;
  createdBy: string;
  studentCount: number;
  teacherCount: number;
  classCount: number;
  sizeBytes: number;
  checksum?: string | null;
}

export interface SchoolArchiveDetail extends SchoolArchiveSummary {
  schoolName?: string;
  classes: string[];
  students: {
    id: string;
    name: string;
    nisn: string;
    email: string;
    className: string;
    status: string;
    attendance: string;
    attendanceCount: number;
  }[];
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const idx = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const val = bytes / Math.pow(1024, idx);
  return `${val >= 10 || idx === 0 ? val.toFixed(0) : val.toFixed(2)} ${units[idx]}`;
}

async function parseBackupApiJson(res: Response, fallbackError: string): Promise<any> {
  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  if (!contentType.includes('application/json')) {
    throw new Error(
      'Endpoint /api/backup belum aktif pada server yang sedang berjalan. Silakan restart terminal server Anda (tekan Ctrl+C lalu jalankan ulang npm run dev atau npm start).'
    );
  }
  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.success) {
    throw new Error(json?.error || fallbackError);
  }
  return json;
}

export async function fetchTenantBackupStatus(tenantId: string): Promise<TenantBackupStatus | null> {
  if (!tenantId) return null;
  const res = await fetch(`/api/backup/status?tenantId=${encodeURIComponent(tenantId)}`, {
    credentials: 'include',
  });
  const json = await parseBackupApiJson(res, 'Gagal memuat status database.');
  return json.status as TenantBackupStatus;
}

export async function fetchTenantArchives(tenantId: string): Promise<SchoolArchiveSummary[]> {
  if (!tenantId) return [];
  const res = await fetch(`/api/backup/archives?tenantId=${encodeURIComponent(tenantId)}`, {
    credentials: 'include',
  });
  const json = await parseBackupApiJson(res, 'Gagal memuat daftar arsip.');
  return (json.archives || []) as SchoolArchiveSummary[];
}

export async function createTenantArchive(params: {
  tenantId: string;
  academicYear?: string;
  semester?: string;
}): Promise<SchoolArchiveSummary> {
  const res = await fetch('/api/backup/archives', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify(params),
  });
  const json = await parseBackupApiJson(res, 'Gagal membuat arsip semester.');
  return json.archive as SchoolArchiveSummary;
}

export async function fetchTenantArchiveDetail(
  tenantId: string,
  archiveId: string
): Promise<SchoolArchiveDetail> {
  const res = await fetch(
    `/api/backup/archives/${encodeURIComponent(archiveId)}?tenantId=${encodeURIComponent(tenantId)}`,
    { credentials: 'include' }
  );
  const json = await parseBackupApiJson(res, 'Gagal membaca detail arsip.');
  return json.archive as SchoolArchiveDetail;
}

export async function fetchTenantAuditLogs(tenantId: string): Promise<any[]> {
  if (!tenantId) return [];
  const res = await fetch(`/api/backup/audit-logs?tenantId=${encodeURIComponent(tenantId)}`, {
    credentials: 'include',
  });
  const json = await parseBackupApiJson(res, 'Gagal memuat log sistem.');
  return json.logs || [];
}

export async function executeTenantCleanup(params: {
  tenantId: string;
  action: 'prune_old_attendance';
  confirmation: string;
}): Promise<{ deletedCount: number; message: string }> {
  const res = await fetch('/api/backup/cleanup', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify(params),
  });
  const json = await parseBackupApiJson(res, 'Gagal membersihkan data.');
  return { deletedCount: json.deletedCount || 0, message: json.message || 'Pembersihan selesai.' };
}

function triggerJsonDownload(payload: unknown, filename: string) {
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/**
 * Perform corporate tenant-locked database export to a downloadable JSON file.
 */
export async function executeDatabaseExport(options: {
  selectedCollections?: string[];
  tenantId: string;
  schoolName?: string;
  userEmail?: string;
  isVirtualMode?: boolean;
  onProgress?: (progress: ExportProgress) => void;
}): Promise<{
  success: boolean;
  filename: string;
  totalDocs: number;
  checksum?: string;
  uploadsReferenced?: number;
  message?: string;
}> {
  const {
    selectedCollections = ALL_SYSTEM_COLLECTION_KEYS,
    tenantId,
    schoolName,
    userEmail = 'Admin Sekolah',
    isVirtualMode = false,
    onProgress,
  } = options;

  const targetCollections = (selectedCollections.length > 0 ? selectedCollections : ALL_SYSTEM_COLLECTION_KEYS)
    .filter((k) => ALLOWED_TENANT_COLLECTION_SET.has(k));

  if (!tenantId || tenantId === 'ALL') {
    return {
      success: false,
      filename: '',
      totalDocs: 0,
      message: 'Identitas sekolah (tenantId) aktif tidak ditemukan. Muat ulang halaman dan coba lagi.',
    };
  }

  try {
    // 1) Virtual Sandbox Mode export (client-side isolated)
    if (isVirtualMode || virtualDatabase.isActive()) {
      const exportedData: Record<string, any[]> = {};
      const collectionsSummary: Record<string, number> = {};
      let totalDocsCount = 0;

      for (let i = 0; i < targetCollections.length; i++) {
        const colKey = targetCollections[i];
        onProgress?.({
          currentCollection: colKey,
          collectionIndex: i + 1,
          totalCollections: targetCollections.length,
          documentsCount: totalDocsCount,
          phase: 'fetching',
        });

        const vItems = await virtualDatabase.getDocs(colKey);
        const filtered = vItems
          .map((item) => ({ ...item }))
          .filter((item) => item.tenantId === undefined || item.tenantId === tenantId);

        exportedData[colKey] = filtered;
        collectionsSummary[colKey] = filtered.length;
        totalDocsCount += filtered.length;
      }

      const now = new Date();
      const dateReadable = now.toISOString().split('T')[0];
      const timeTag = now.toISOString().replace(/[:.]/g, '-').slice(11, 19);
      const filename = `backup_${tenantId}_${dateReadable}_${timeTag}_virtual.json`;

      const payload: ExportDatabasePayload = {
        _meta: {
          appName: 'EduOS Portal Sekolah',
          schoolName: schoolName || tenantId,
          tenantId,
          exportedAt: now.toISOString(),
          schemaVersion: '3.0.0',
          engine: 'virtual_sandbox',
          exportedBy: userEmail,
          tenantFilter: tenantId,
          isVirtualMode: true,
          totalCollections: targetCollections.length,
          totalDocuments: totalDocsCount,
          collectionsSummary,
        },
        data: exportedData,
      };

      triggerJsonDownload(payload, filename);
      onProgress?.({
        currentCollection: 'Selesai',
        collectionIndex: targetCollections.length,
        totalCollections: targetCollections.length,
        documentsCount: totalDocsCount,
        phase: 'completed',
      });

      return { success: true, filename, totalDocs: totalDocsCount };
    }

    // 2) Live MySQL Corporate Backend Export (Tenant-Locked + SHA-256 + Audit Log)
    onProgress?.({
      currentCollection: 'Mengambil & memverifikasi data di server MySQL...',
      collectionIndex: Math.max(1, Math.floor(targetCollections.length / 2)),
      totalCollections: targetCollections.length,
      documentsCount: 0,
      phase: 'fetching',
    });

    const res = await fetch('/api/backup/export', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({
        tenantId,
        selectedCollections: targetCollections,
      }),
    });

    const json = await parseBackupApiJson(res, 'Server menolak permintaan ekspor backup.');

    onProgress?.({
      currentCollection: 'Menyusun file JSON terverifikasi SHA-256...',
      collectionIndex: targetCollections.length,
      totalCollections: targetCollections.length,
      documentsCount: json.totalDocs || 0,
      phase: 'compressing',
    });

    triggerJsonDownload(json.payload, json.filename);

    onProgress?.({
      currentCollection: 'Selesai',
      collectionIndex: targetCollections.length,
      totalCollections: targetCollections.length,
      documentsCount: json.totalDocs || 0,
      phase: 'completed',
    });

    return {
      success: true,
      filename: json.filename,
      totalDocs: json.totalDocs || 0,
      checksum: json.payload?._meta?.checksum,
      uploadsReferenced: json.payload?._meta?.uploadsManifest?.totalReferenced || 0,
    };
  } catch (error: any) {
    console.error('executeDatabaseExport error:', error);
    onProgress?.({
      currentCollection: 'Error',
      collectionIndex: 0,
      totalCollections: targetCollections.length,
      documentsCount: 0,
      phase: 'error',
      errorMessage: error.message || 'Terjadi kesalahan saat mengekspor database',
    });
    return {
      success: false,
      filename: '',
      totalDocs: 0,
      message: error.message || 'Gagal mengekspor data',
    };
  }
}

/**
 * Validate imported JSON file against corporate tenant-lock & allowlist rules.
 */
export function validateImportPayload(parsedJson: any, expectedTenantId?: string): ImportValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!parsedJson || typeof parsedJson !== 'object') {
    return {
      isValid: false,
      isLegacyFormat: false,
      detectedCollections: [],
      allowedCollections: [],
      blockedCollections: [],
      totalDocuments: 0,
      collectionDocCounts: {},
      hasChecksum: false,
      tenantMatches: false,
      validationErrors: ['Format file bukan merupakan objek JSON yang valid.'],
      validationWarnings: [],
    };
  }

  const isNewFormat = Boolean(parsedJson._meta && parsedJson.data && typeof parsedJson.data === 'object');
  const isLegacyFormat = !isNewFormat && Object.values(parsedJson).every((v) => Array.isArray(v));

  let dataObj: Record<string, any[]> = {};
  let meta: ExportMeta | undefined = undefined;

  if (isNewFormat) {
    dataObj = parsedJson.data;
    meta = parsedJson._meta;
  } else if (isLegacyFormat) {
    dataObj = parsedJson;
    warnings.push('File menggunakan format backup legacy v1.0 (tanpa header metadata & tanpa checksum SHA-256).');
  } else {
    const potentialCollections = Object.keys(parsedJson).filter((k) => Array.isArray(parsedJson[k]));
    if (potentialCollections.length > 0) {
      for (const k of potentialCollections) {
        dataObj[k] = parsedJson[k];
      }
      warnings.push(`Ditemukan ${potentialCollections.length} koleksi yang dapat dipulihkan dari struktur datar.`);
    } else {
      errors.push('Struktur file JSON tidak mengandung array koleksi data yang dikenali.');
    }
  }

  // Tenant Lock check
  const fileTenantId = meta?.tenantId || (meta?.tenantFilter && meta.tenantFilter !== 'ALL' ? meta.tenantFilter : undefined);
  let tenantMatches = true;
  if (expectedTenantId && fileTenantId && fileTenantId !== expectedTenantId) {
    tenantMatches = false;
    errors.push(
      `Tenant Lock: File backup ini milik sekolah "${fileTenantId}", sedangkan sekolah aktif saat ini adalah "${expectedTenantId}". Pemulihan lintas sekolah diblokir.`
    );
  } else if (!fileTenantId) {
    warnings.push('File backup lama tidak memiliki kunci tenantId. Server akan menstempel tenant sekolah aktif dan memblokir baris milik sekolah lain.');
  }

  const hasChecksum = Boolean(meta?.checksum && typeof meta.checksum === 'string');
  if (!hasChecksum) {
    warnings.push('File tidak memiliki checksum SHA-256 (format v1/v2). File backup v3.0 ke atas otomatis diverifikasi integritasnya di server.');
  }

  const detectedCollections = Object.keys(dataObj);
  const allowedCollections: string[] = [];
  const blockedCollections: string[] = [];
  const collectionDocCounts: Record<string, number> = {};
  let totalDocuments = 0;

  for (const col of detectedCollections) {
    const list = dataObj[col];
    if (!Array.isArray(list)) {
      warnings.push(`Koleksi "${col}" bukan array dan akan dilewati.`);
      continue;
    }

    if (!ALLOWED_TENANT_COLLECTION_SET.has(col) || col === 'audit_logs') {
      blockedCollections.push(col);
      continue;
    }

    allowedCollections.push(col);
    collectionDocCounts[col] = list.length;
    totalDocuments += list.length;
  }

  if (blockedCollections.length > 0) {
    warnings.push(
      `${blockedCollections.length} koleksi sistem/pusat (${blockedCollections.slice(0, 6).join(', ')}${blockedCollections.length > 6 ? ', ...' : ''}) otomatis diblokir agar tidak mengubah konfigurasi platform atau log audit.`
    );
  }

  if (allowedCollections.length === 0) {
    errors.push('Tidak ada koleksi sekolah yang valid untuk dipulihkan dalam file ini.');
  }

  return {
    isValid: errors.length === 0,
    isLegacyFormat,
    meta,
    detectedCollections,
    allowedCollections,
    blockedCollections,
    totalDocuments,
    collectionDocCounts,
    hasChecksum,
    tenantMatches,
    validationErrors: errors,
    validationWarnings: warnings,
  };
}

/**
 * Execute tenant-locked restore via secure server endpoint (/api/backup/restore) or Virtual Sandbox.
 */
export async function executeDatabaseImport(options: {
  parsedJson: any;
  tenantId: string;
  selectedCollections?: string[];
  isVirtualMode?: boolean;
  onProgress?: (progress: {
    currentCollection: string;
    completedDocs: number;
    totalDocs: number;
    percent: number;
  }) => void;
}): Promise<{
  success: boolean;
  totalRestored: number;
  restoredCollections: string[];
  preRestoreSnapshotId?: string;
  message?: string;
}> {
  const { parsedJson, tenantId, selectedCollections, isVirtualMode = false, onProgress } = options;

  if (!tenantId || tenantId === 'ALL') {
    return {
      success: false,
      totalRestored: 0,
      restoredCollections: [],
      message: 'Identitas sekolah (tenantId) aktif tidak ditemukan.',
    };
  }

  const validation = validateImportPayload(parsedJson, tenantId);
  if (!validation.isValid) {
    return {
      success: false,
      totalRestored: 0,
      restoredCollections: [],
      message: validation.validationErrors.join(' '),
    };
  }

  const dataObj: Record<string, any[]> = parsedJson._meta && parsedJson.data ? parsedJson.data : parsedJson;
  const collectionsToImport = (
    selectedCollections && selectedCollections.length > 0
      ? selectedCollections
      : validation.allowedCollections
  ).filter((c) => ALLOWED_TENANT_COLLECTION_SET.has(c) && c !== 'audit_logs' && Array.isArray(dataObj[c]));

  if (collectionsToImport.length === 0) {
    return {
      success: false,
      totalRestored: 0,
      restoredCollections: [],
      message: 'Tidak ada koleksi valid yang dipilih untuk dipulihkan.',
    };
  }

  const totalTargetDocs = collectionsToImport.reduce((sum, c) => sum + (dataObj[c]?.length || 0), 0);

  try {
    // 1) Virtual Sandbox Mode restore
    if (isVirtualMode || virtualDatabase.isActive()) {
      let totalRestored = 0;
      const restoredCollections: string[] = [];

      for (const colName of collectionsToImport) {
        const docsList = dataObj[colName];
        if (!Array.isArray(docsList) || docsList.length === 0) continue;

        for (const docItem of docsList) {
          const { id, ...data } = docItem;
          const targetId = id || `doc_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
          await virtualDatabase.updateDoc(colName, targetId, { id: targetId, ...data, tenantId });
          totalRestored++;
          onProgress?.({
            currentCollection: colName,
            completedDocs: totalRestored,
            totalDocs: Math.max(totalTargetDocs, 1),
            percent: Math.round((totalRestored / Math.max(totalTargetDocs, 1)) * 100),
          });
        }
        restoredCollections.push(colName);
      }

      return { success: true, totalRestored, restoredCollections };
    }

    // 2) Live MySQL Transactional Server Restore
    onProgress?.({
      currentCollection: 'Memverifikasi SHA-256, membuat Pre-Restore Snapshot & memulihkan ke MySQL...',
      completedDocs: 0,
      totalDocs: totalTargetDocs,
      percent: 35,
    });

    const res = await fetch('/api/backup/restore', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({
        tenantId,
        payload: parsedJson,
        selectedCollections: collectionsToImport,
      }),
    });

    let json: any;
    try {
      json = await parseBackupApiJson(res, 'Pemulihan database ditolak oleh server.');
    } catch (parseErr: any) {
      return {
        success: false,
        totalRestored: 0,
        restoredCollections: [],
        message: parseErr.message || 'Pemulihan database ditolak oleh server.',
      };
    }

    onProgress?.({
      currentCollection: 'Selesai',
      completedDocs: json.totalRestored || totalTargetDocs,
      totalDocs: totalTargetDocs,
      percent: 100,
    });

    return {
      success: true,
      totalRestored: json.totalRestored || 0,
      restoredCollections: json.restoredCollections || [],
      preRestoreSnapshotId: json.preRestoreSnapshotId,
    };
  } catch (err: any) {
    console.error('executeDatabaseImport error:', err);
    return {
      success: false,
      totalRestored: 0,
      restoredCollections: [],
      message: err.message || 'Gagal menghubungi server saat memulihkan data.',
    };
  }
}

/**
 * Generic helper to export tabular data to CSV.
 */
export function exportToCSV(
  data: Record<string, any>[],
  filename = 'export_data.csv',
  headers?: { key: string; label: string }[]
): void {
  if (!data || data.length === 0) {
    console.warn('exportToCSV: Data kosong.');
    return;
  }

  const columns = headers || Object.keys(data[0]).map((key) => ({ key, label: key }));
  const headerRow = columns.map((c) => `"${c.label.replace(/"/g, '""')}"`).join(',');

  const rows = data.map((item) => {
    return columns
      .map((c) => {
        const val = item[c.key];
        if (val === undefined || val === null) return '""';
        if (typeof val === 'object') return `"${JSON.stringify(val).replace(/"/g, '""')}"`;
        return `"${String(val).replace(/"/g, '""')}"`;
      })
      .join(',');
  });

  const csvContent = '\uFEFF' + [headerRow, ...rows].join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.setAttribute('href', url);
  link.setAttribute('download', filename.endsWith('.csv') ? filename : `${filename}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/**
 * Generic helper to export JSON object to downloadable file.
 */
export function exportToJSON(data: any, filename = 'export_data.json'): void {
  const jsonStr = JSON.stringify(data, null, 2);
  const blob = new Blob([jsonStr], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.setAttribute('href', url);
  link.setAttribute('download', filename.endsWith('.json') ? filename : `${filename}.json`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
