/**
 * Dynamic Synthetic School Seed for Public SaaS Interactive Demo (/demo)
 *
 * School: SMA Nusantara Mandiri (Tenant ID: 'demo-nusantara')
 * Backbone Roles:
 *   - Kepala Sekolah  : demo_ks        (Drs. H. Ahmad Fauzi, M.Pd.)
 *   - Waka Kurikulum  : demo_kurikulum (Dewi Kartika, S.Pd., M.M.)
 *   - Guru & Wali Kls : demo_guru      (Rizal Pratama, S.Pd. — Wali Kelas XI-IPA)
 *
 * All schedule weekdays, attendance logs, piket handovers, and period dates are
 * dynamically generated relative to the visitor's current date so every tab
 * works authentically on any day of the year with zero live DB access.
 */

export const DEMO_TENANT_ID = 'demo-nusantara';
export const DEMO_SCHOOL_NAME = 'SMA Nusantara Mandiri';

export type PublicDemoRole = 'admin' | 'curriculum' | 'teacher';

export const DEMO_ROLE_ACCOUNTS: Record<
  PublicDemoRole,
  {
    uid: string;
    name: string;
    email: string;
    role: PublicDemoRole;
    shortLabel: string;
    subtitle: string;
  }
> = {
  admin: {
    uid: 'demo_ks',
    name: 'Drs. H. Ahmad Fauzi, M.Pd.',
    email: 'kepsek@smanusantara-demo.sch.id',
    role: 'admin',
    shortLabel: 'Kepala Sekolah',
    subtitle: 'Evaluasi Kepatuhan, Kehadiran & Kebijakan',
  },
  curriculum: {
    uid: 'demo_kurikulum',
    name: 'Dewi Kartika, S.Pd., M.M.',
    email: 'kurikulum@smanusantara-demo.sch.id',
    role: 'curriculum',
    shortLabel: 'Waka Kurikulum',
    subtitle: 'Jadwal, Kalender, Ujian & Verifikasi Prota',
  },
  teacher: {
    uid: 'demo_guru',
    name: 'Rizal Pratama, S.Pd.',
    email: 'rizal.pratama@smanusantara-demo.sch.id',
    role: 'teacher',
    shortLabel: 'Guru & Wali Kelas',
    subtitle: 'Absensi, RPP, Piket, Wali Kelas & LMS',
  },
};

export const DEMO_SCHOOL_LOGO_SVG =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96">
      <defs>
        <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#1d4ed8"/>
          <stop offset="100%" stop-color="#0f766e"/>
        </linearGradient>
      </defs>
      <circle cx="48" cy="48" r="44" fill="url(#g)"/>
      <circle cx="48" cy="48" r="38" fill="none" stroke="#ffffff" stroke-opacity="0.35" stroke-width="2"/>
      <path d="M48 22L24 34l24 12 24-12-24-12zm-16 20v14c0 6 7 11 16 11s16-5 16-11V42L48 50 32 42z" fill="#ffffff"/>
    </svg>`
  );

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function toIsoDate(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

function addDays(base: Date, delta: number): Date {
  return new Date(base.getFullYear(), base.getMonth(), base.getDate() + delta);
}

export function buildDemoSchoolSeed(referenceDate = new Date()): Record<string, Record<string, any>> {
  const now = referenceDate.getTime();
  const todayIso = toIsoDate(referenceDate);
  const year = referenceDate.getFullYear();
  const month = referenceDate.getMonth() + 1;
  const academicYearLabel = month >= 7 ? `${year}/${year + 1}` : `${year - 1}/${year}`;
  const semesterName = month >= 7 ? 'Ganjil' : 'Genap';
  const activeYearId = `demo_ay_${academicYearLabel.replace('/', '_')}`;
  const activeSemesterId = `demo_sem_${semesterName.toLowerCase()}`;
  const activePeriodId = `demo_period_${academicYearLabel.replace('/', '_')}_${semesterName.toLowerCase()}`;

  // dayIndex: 0=Senin .. 5=Sabtu; if Sunday (getDay()===0), map to 0 (Senin) so demo always has active classes
  const jsDay = referenceDate.getDay();
  const todayDayIdx = jsDay === 0 ? 0 : jsDay - 1;
  const nextDayIdx = (todayDayIdx + 1) % 6;
  const prevDayIdx = (todayDayIdx + 5) % 6;

  // Build recent dates inside current week / month for realistic heatmap & monthly recap
  const diffToMonday = jsDay === 0 ? -6 : 1 - jsDay;
  const monday = addDays(referenceDate, diffToMonday);
  const d1 = toIsoDate(monday);
  const d2 = toIsoDate(addDays(monday, 1));
  const d3 = toIsoDate(addDays(monday, 2));
  const recentDates = Array.from(new Set([d1, d2, d3, todayIso])).sort();
  const histDay1 = recentDates[0] || todayIso;
  const histDay2 = recentDates[1] || todayIso;
  const histDay3 = recentDates[2] || todayIso;

  const tenantDoc = {
    id: DEMO_TENANT_ID,
    name: DEMO_SCHOOL_NAME,
    subdomain: 'demo-nusantara',
    status: 'ACTIVE',
    planId: 'free_full',
    createdAt: now - 86400_000 * 120,
    updatedAt: now,
  };

  const students = [
    {
      uid: 'demo_stu_1',
      name: 'Alya Putri Ramadhani',
      nis: '240101',
      nisn: '0084512001',
      className: 'XI-IPA',
      email: 'alya@smanusantara-demo.sch.id',
      points: 48,
      birthPlace: 'Malang',
      birthDate: '2009-08-14',
      gender: 'Perempuan',
      religion: 'Islam',
      previousEducation: 'SMP Negeri 3 Malang',
      address: 'Jl. Soekarno Hatta No. 18 RT 03 RW 05, Lowokwaru, Kota Malang',
      fatherName: 'Hendra Wijaya',
      motherName: 'Rina Kusuma',
      fatherJob: 'Karyawan Swasta',
      motherJob: 'Guru',
      parentAddressStreet: 'Jl. Soekarno Hatta No. 18 RT 03 RW 05',
      parentAddressVillage: 'Mojolangu',
      parentAddressDistrict: 'Lowokwaru',
      parentAddressCity: 'Kota Malang',
      parentAddressProvince: 'Jawa Timur',
      biodataStatus: 'VERIFIED',
      biodataLocked: true,
      biodataVerifiedBy: DEMO_ROLE_ACCOUNTS.teacher.name,
    },
    {
      uid: 'demo_stu_2',
      name: 'Bagas Pratama Wijaya',
      nis: '240102',
      nisn: '0084512002',
      className: 'XI-IPA',
      email: 'bagas@smanusantara-demo.sch.id',
      points: 40,
      birthPlace: 'Batu',
      birthDate: '2009-03-22',
      gender: 'Laki-Laki',
      religion: 'Islam',
      previousEducation: 'SMP Negeri 1 Batu',
      address: 'Jl. Panglima Sudirman No. 41, Kota Batu',
      fatherName: 'Agus Santoso',
      motherName: 'Sri Wahyuni',
      fatherJob: 'Wiraswasta',
      motherJob: 'Ibu Rumah Tangga',
      parentAddressStreet: 'Jl. Panglima Sudirman No. 41',
      parentAddressVillage: 'Ngaglik',
      parentAddressDistrict: 'Batu',
      parentAddressCity: 'Kota Batu',
      parentAddressProvince: 'Jawa Timur',
      biodataStatus: 'PENDING_VERIFICATION',
      biodataLocked: false,
    },
    { uid: 'demo_stu_3', name: 'Citra Dewi Lestari', nis: '240103', nisn: '0084512003', className: 'XI-IPA', email: 'citra@smanusantara-demo.sch.id', points: 46 },
    { uid: 'demo_stu_4', name: 'Dimas Aditya Saputra', nis: '240104', nisn: '0084512004', className: 'XI-IPA', email: 'dimas@smanusantara-demo.sch.id', points: 32 },
    { uid: 'demo_stu_5', name: 'Eka Nabila Sari', nis: '240105', nisn: '0084512005', className: 'XI-IPA', email: 'eka@smanusantara-demo.sch.id', points: 44 },
    { uid: 'demo_stu_6', name: 'Fajar Hidayatullah', nis: '240106', nisn: '0084512006', className: 'XI-IPA', email: 'fajar@smanusantara-demo.sch.id', points: 45 },
    { uid: 'demo_stu_7', name: 'Gita Maharani', nis: '240201', nisn: '0084512007', className: 'XI-IPS', email: 'gita@smanusantara-demo.sch.id', points: 44 },
    { uid: 'demo_stu_8', name: 'Hendra Kurniawan', nis: '240202', nisn: '0084512008', className: 'XI-IPS', email: 'hendra@smanusantara-demo.sch.id', points: 38 },
    { uid: 'demo_stu_9', name: 'Intan Permata Sari', nis: '240203', nisn: '0084512009', className: 'XI-IPS', email: 'intan@smanusantara-demo.sch.id', points: 46 },
    { uid: 'demo_stu_10', name: 'Joko Nugroho', nis: '240204', nisn: '0084512010', className: 'XI-IPS', email: 'joko@smanusantara-demo.sch.id', points: 42 },
  ];

  const usersTable: Record<string, any> = {
    demo_ks: {
      uid: 'demo_ks',
      id: 'demo_ks',
      tenantId: DEMO_TENANT_ID,
      name: DEMO_ROLE_ACCOUNTS.admin.name,
      email: DEMO_ROLE_ACCOUNTS.admin.email,
      role: 'admin',
      status: 'active',
      nip: '197205141998021003',
      createdAt: now - 86400_000 * 90,
    },
    demo_kurikulum: {
      uid: 'demo_kurikulum',
      id: 'demo_kurikulum',
      tenantId: DEMO_TENANT_ID,
      name: DEMO_ROLE_ACCOUNTS.curriculum.name,
      email: DEMO_ROLE_ACCOUNTS.curriculum.email,
      role: 'curriculum',
      status: 'active',
      nip: '198108202006042011',
      createdAt: now - 86400_000 * 90,
    },
    demo_guru: {
      uid: 'demo_guru',
      id: 'demo_guru',
      tenantId: DEMO_TENANT_ID,
      name: DEMO_ROLE_ACCOUNTS.teacher.name,
      email: DEMO_ROLE_ACCOUNTS.teacher.email,
      role: 'teacher',
      status: 'active',
      nip: '199004122019031007',
      subject: 'Matematika',
      createdAt: now - 86400_000 * 90,
    },
    demo_guru_2: {
      uid: 'demo_guru_2',
      id: 'demo_guru_2',
      tenantId: DEMO_TENANT_ID,
      name: 'Siti Rahmawati, S.Pd.',
      email: 'siti.rahmawati@smanusantara-demo.sch.id',
      role: 'teacher',
      status: 'active',
      nip: '198811052014022004',
      subject: 'Fisika',
      createdAt: now - 86400_000 * 90,
    },
    demo_guru_3: {
      uid: 'demo_guru_3',
      id: 'demo_guru_3',
      tenantId: DEMO_TENANT_ID,
      name: 'Budi Santoso, S.Pd.',
      email: 'budi.santoso@smanusantara-demo.sch.id',
      role: 'teacher',
      status: 'active',
      nip: '199202182020121002',
      subject: 'Ekonomi',
      createdAt: now - 86400_000 * 90,
    },
  };

  for (const s of students) {
    usersTable[s.uid] = {
      ...s,
      id: s.uid,
      tenantId: DEMO_TENANT_ID,
      role: 'student',
      status: 'active',
      createdAt: now - 86400_000 * 80,
    };
  }

  // RBAC permissions for the 3 backbone roles
  const rolePermList: Array<{ roleId: string; permissionId: string }> = [
    ...[
      'dashboard:access',
      'academic.view',
      'academic.manage',
      'admission:read',
      'admission:verify',
      'admission:select',
      'admission:result:publish',
      'website:manage',
      'supervision:manage',
      'legal:manage',
    ].map((permissionId) => ({ roleId: 'admin', permissionId })),
    ...[
      'dashboard:access',
      'academic.view',
      'academic.manage',
      'curriculum:manage',
      'schedule:manage',
    ].map((permissionId) => ({ roleId: 'curriculum', permissionId })),
    ...[
      'dashboard:access',
      'academic.view',
      'teacher:access',
      'attendance:write',
    ].map((permissionId) => ({ roleId: 'teacher', permissionId })),
  ];
  const rolePermissionsTable: Record<string, any> = {};
  rolePermList.forEach((rp, idx) => {
    rolePermissionsTable[`demo_rp_${idx}`] = { id: `demo_rp_${idx}`, ...rp };
  });

  // Schedules: Rizal Pratama (demo_guru) has a 2-JP merged block TODAY (Jam ke-1 & 2) in XI-IPA Matematika
  // plus Informatika XI-IPS on Jam ke-3 & 4, so Teacher Dashboard immediately shows real merged JP sessions!
  const schedulesTable: Record<string, any> = {
    sched_1: {
      id: 'sched_1',
      tenantId: DEMO_TENANT_ID,
      dayIndex: todayDayIdx,
      periodIndex: 0,
      className: 'XI-IPA',
      subject: 'Matematika',
      teacherId: 'demo_guru',
      teacherName: DEMO_ROLE_ACCOUNTS.teacher.name,
    },
    sched_2: {
      id: 'sched_2',
      tenantId: DEMO_TENANT_ID,
      dayIndex: todayDayIdx,
      periodIndex: 1,
      className: 'XI-IPA',
      subject: 'Matematika',
      teacherId: 'demo_guru',
      teacherName: DEMO_ROLE_ACCOUNTS.teacher.name,
    },
    sched_3: {
      id: 'sched_3',
      tenantId: DEMO_TENANT_ID,
      dayIndex: todayDayIdx,
      periodIndex: 2,
      className: 'XI-IPA',
      subject: 'Fisika',
      teacherId: 'demo_guru_2',
      teacherName: 'Siti Rahmawati, S.Pd.',
    },
    sched_4: {
      id: 'sched_4',
      tenantId: DEMO_TENANT_ID,
      dayIndex: todayDayIdx,
      periodIndex: 2,
      className: 'XI-IPS',
      subject: 'Ekonomi',
      teacherId: 'demo_guru_3',
      teacherName: 'Budi Santoso, S.Pd.',
    },
    sched_5: {
      id: 'sched_5',
      tenantId: DEMO_TENANT_ID,
      dayIndex: nextDayIdx,
      periodIndex: 0,
      className: 'XI-IPA',
      subject: 'Matematika',
      teacherId: 'demo_guru',
      teacherName: DEMO_ROLE_ACCOUNTS.teacher.name,
    },
    sched_6: {
      id: 'sched_6',
      tenantId: DEMO_TENANT_ID,
      dayIndex: nextDayIdx,
      periodIndex: 1,
      className: 'XI-IPA',
      subject: 'Matematika',
      teacherId: 'demo_guru',
      teacherName: DEMO_ROLE_ACCOUNTS.teacher.name,
    },
    sched_7: {
      id: 'sched_7',
      tenantId: DEMO_TENANT_ID,
      dayIndex: prevDayIdx,
      periodIndex: 3,
      className: 'XI-IPS',
      subject: 'Informatika',
      teacherId: 'demo_guru',
      teacherName: DEMO_ROLE_ACCOUNTS.teacher.name,
    },
    sched_8: {
      id: 'sched_8',
      tenantId: DEMO_TENANT_ID,
      dayIndex: prevDayIdx,
      periodIndex: 4,
      className: 'XI-IPS',
      subject: 'Informatika',
      teacherId: 'demo_guru',
      teacherName: DEMO_ROLE_ACCOUNTS.teacher.name,
    },
  };

  const masterCurriculum = {
    id: 'master',
    tenantId: DEMO_TENANT_ID,
    academicYear: academicYearLabel,
    semester: semesterName,
    schoolDays: 6,
    periodsPerDay: 8,
    classes: ['XI-IPA', 'XI-IPS'],
    subjects: ['Matematika', 'Fisika', 'Ekonomi', 'Informatika'],
    homeroomTeachers: [
      { className: 'XI-IPA', teacherId: 'demo_guru', teacherName: DEMO_ROLE_ACCOUNTS.teacher.name },
      { className: 'XI-IPS', teacherId: 'demo_guru_2', teacherName: 'Siti Rahmawati, S.Pd.' },
    ],
    piketTeachers: [
      { dayIndex: 0, teacherId: todayDayIdx === 0 ? 'demo_guru' : 'demo_guru_2', teacherName: todayDayIdx === 0 ? DEMO_ROLE_ACCOUNTS.teacher.name : 'Siti Rahmawati, S.Pd.' },
      { dayIndex: 1, teacherId: todayDayIdx === 1 ? 'demo_guru' : 'demo_guru_3', teacherName: todayDayIdx === 1 ? DEMO_ROLE_ACCOUNTS.teacher.name : 'Budi Santoso, S.Pd.' },
      { dayIndex: 2, teacherId: todayDayIdx === 2 ? 'demo_guru' : 'demo_guru_2', teacherName: todayDayIdx === 2 ? DEMO_ROLE_ACCOUNTS.teacher.name : 'Siti Rahmawati, S.Pd.' },
      { dayIndex: 3, teacherId: todayDayIdx === 3 ? 'demo_guru' : 'demo_guru_3', teacherName: todayDayIdx === 3 ? DEMO_ROLE_ACCOUNTS.teacher.name : 'Budi Santoso, S.Pd.' },
      { dayIndex: 4, teacherId: todayDayIdx === 4 ? 'demo_guru' : 'demo_guru_2', teacherName: todayDayIdx === 4 ? DEMO_ROLE_ACCOUNTS.teacher.name : 'Siti Rahmawati, S.Pd.' },
      { dayIndex: 5, teacherId: todayDayIdx === 5 ? 'demo_guru' : 'demo_guru_3', teacherName: todayDayIdx === 5 ? DEMO_ROLE_ACCOUNTS.teacher.name : 'Budi Santoso, S.Pd.' },
    ],
    teachingLoads: [
      { id: 'tl_1', teacherId: 'demo_guru', teacherName: DEMO_ROLE_ACCOUNTS.teacher.name, className: 'XI-IPA', subject: 'Matematika', hours: 4 },
      { id: 'tl_2', teacherId: 'demo_guru', teacherName: DEMO_ROLE_ACCOUNTS.teacher.name, className: 'XI-IPS', subject: 'Informatika', hours: 2 },
      { id: 'tl_3', teacherId: 'demo_guru_2', teacherName: 'Siti Rahmawati, S.Pd.', className: 'XI-IPA', subject: 'Fisika', hours: 4 },
      { id: 'tl_4', teacherId: 'demo_guru_3', teacherName: 'Budi Santoso, S.Pd.', className: 'XI-IPS', subject: 'Ekonomi', hours: 3 },
    ],
    updatedAt: now,
  };

  const ipaStudents = students.filter((s) => s.className === 'XI-IPA');
  const ipsStudents = students.filter((s) => s.className === 'XI-IPS');

  // Attendance logs demonstrating:
  // - Multi-subject same-day accumulation (Dimas has H in MTK + A in FIS -> Bolos Parsial 'P'!)
  // - RPP Compliance: demo_guru (2/2 = 100% Sangat Baik), demo_guru_2 (2/2 = 100% Sangat Baik), demo_guru_3 (1/3 = 33% Perlu Pembinaan)
  const attendanceLogsTable: Record<string, any> = {
    att_1: {
      id: 'att_1',
      tenantId: DEMO_TENANT_ID,
      teacherId: 'demo_guru',
      teacherName: DEMO_ROLE_ACCOUNTS.teacher.name,
      className: 'XI-IPA',
      subject: 'Matematika',
      pertemuan: 1,
      jpCount: 2,
      periodRange: 'Jam ke-1–2 (2 JP)',
      materi: 'Komposisi Fungsi & Sifat-Sifatnya',
      lastTaughtNote: 'Selesai menjelaskan konsep komposisi f(g(x)) + 2 latihan; pertemuan depan lanjut invers fungsi.',
      linkedDocIds: ['doc_rpp_mtk_1'],
      linkedDocs: [{ id: 'doc_rpp_mtk_1', jenis: 'RPP', judul: 'Modul Ajar Bab 1: Komposisi & Invers Fungsi', pertemuan: '1', pertemuanAkhir: '4' }],
      rppCompliance: 'WITH_RPP',
      classCondition: 'Kondusif',
      targetAchieved: true,
      tanggal: histDay1,
      date: histDay1,
      students: ipaStudents.map((s) => ({
        uid: s.uid,
        name: s.name,
        status: s.uid === 'demo_stu_4' ? 'H' : 'H',
      })),
      stats: { hadir: 6, terlambat: 0, sakit: 0, izin: 0, alfa: 0 },
      createdAt: now - 86400_000 * 3,
    },
    att_2: {
      id: 'att_2',
      tenantId: DEMO_TENANT_ID,
      teacherId: 'demo_guru_2',
      teacherName: 'Siti Rahmawati, S.Pd.',
      className: 'XI-IPA',
      subject: 'Fisika',
      pertemuan: 1,
      jpCount: 2,
      materi: 'Vektor & Kinematika Gerak Lurus',
      linkedDocIds: ['doc_rpp_fis_1'],
      linkedDocs: [{ id: 'doc_rpp_fis_1', jenis: 'Modul Ajar', judul: 'Modul Ajar Fisika XI: Kinematika' }],
      rppCompliance: 'WITH_RPP',
      tanggal: histDay1,
      date: histDay1,
      // Dimas (demo_stu_4) present in MTK, ALPA in Fisika on the same day -> Bolos Parsial (P)!
      students: ipaStudents.map((s) => ({
        uid: s.uid,
        name: s.name,
        status: s.uid === 'demo_stu_4' ? 'A' : 'H',
      })),
      stats: { hadir: 5, terlambat: 0, sakit: 0, izin: 0, alfa: 1 },
      createdAt: now - 86400_000 * 3 + 3600_000,
    },
    att_3: {
      id: 'att_3',
      tenantId: DEMO_TENANT_ID,
      teacherId: 'demo_guru',
      teacherName: DEMO_ROLE_ACCOUNTS.teacher.name,
      className: 'XI-IPA',
      subject: 'Matematika',
      pertemuan: 2,
      jpCount: 2,
      periodRange: 'Jam ke-1–2 (2 JP)',
      materi: 'Fungsi Invers & Daerah Asal',
      lastTaughtNote: 'Selesai grafik fungsi invers & contoh soal 1-4; pertemuan berikut latihan soal LKPD 1.',
      linkedDocIds: ['doc_rpp_mtk_1', 'doc_lkpd_mtk_1'],
      linkedDocs: [
        { id: 'doc_rpp_mtk_1', jenis: 'RPP', judul: 'Modul Ajar Bab 1: Komposisi & Invers Fungsi', pertemuan: '1', pertemuanAkhir: '4' },
        { id: 'doc_lkpd_mtk_1', jenis: 'LKPD', judul: 'LKPD 1: Latihan Komposisi & Invers', pertemuan: '2', pertemuanAkhir: '3' },
      ],
      rppCompliance: 'WITH_RPP',
      classCondition: 'Kondusif',
      targetAchieved: true,
      tanggal: histDay2,
      date: histDay2,
      // Eka (demo_stu_5) Sakit on histDay2
      students: ipaStudents.map((s) => ({
        uid: s.uid,
        name: s.name,
        status: s.uid === 'demo_stu_5' ? 'S' : 'H',
      })),
      stats: { hadir: 5, terlambat: 0, sakit: 1, izin: 0, alfa: 0 },
      createdAt: now - 86400_000 * 2,
    },
    att_4: {
      id: 'att_4',
      tenantId: DEMO_TENANT_ID,
      teacherId: 'demo_guru_2',
      teacherName: 'Siti Rahmawati, S.Pd.',
      className: 'XI-IPA',
      subject: 'Fisika',
      pertemuan: 2,
      jpCount: 2,
      materi: 'Gerak Parabola & Praktikum Virtual',
      linkedDocIds: ['doc_rpp_fis_1'],
      linkedDocs: [{ id: 'doc_rpp_fis_1', jenis: 'Modul Ajar', judul: 'Modul Ajar Fisika XI: Kinematika' }],
      rppCompliance: 'WITH_RPP',
      tanggal: histDay2,
      date: histDay2,
      students: ipaStudents.map((s) => ({
        uid: s.uid,
        name: s.name,
        status: s.uid === 'demo_stu_5' ? 'S' : 'H',
      })),
      stats: { hadir: 5, terlambat: 0, sakit: 1, izin: 0, alfa: 0 },
      createdAt: now - 86400_000 * 2 + 3600_000,
    },
    att_5: {
      id: 'att_5',
      tenantId: DEMO_TENANT_ID,
      teacherId: 'demo_guru_3',
      teacherName: 'Budi Santoso, S.Pd.',
      className: 'XI-IPS',
      subject: 'Ekonomi',
      pertemuan: 1,
      jpCount: 2,
      materi: 'Badan Usaha & Koperasi',
      linkedDocIds: [],
      linkedDocs: [],
      rppCompliance: 'WITHOUT_RPP',
      tanggal: histDay1,
      date: histDay1,
      students: ipsStudents.map((s) => ({
        uid: s.uid,
        name: s.name,
        status: s.uid === 'demo_stu_8' ? 'A' : 'H',
      })),
      stats: { hadir: 3, terlambat: 0, sakit: 0, izin: 0, alfa: 1 },
      createdAt: now - 86400_000 * 3,
    },
    att_6: {
      id: 'att_6',
      tenantId: DEMO_TENANT_ID,
      teacherId: 'demo_guru_3',
      teacherName: 'Budi Santoso, S.Pd.',
      className: 'XI-IPS',
      subject: 'Ekonomi',
      pertemuan: 2,
      jpCount: 2,
      materi: 'Pendapatan Nasional',
      linkedDocIds: [],
      linkedDocs: [],
      rppCompliance: 'WITHOUT_RPP',
      tanggal: histDay3,
      date: histDay3,
      students: ipsStudents.map((s) => ({
        uid: s.uid,
        name: s.name,
        status: 'H',
      })),
      stats: { hadir: 4, terlambat: 0, sakit: 0, izin: 0, alfa: 0 },
      createdAt: now - 86400_000,
    },
  };

  // Pre-uploaded RPP / LKPD documents
  const teacherDocsTable: Record<string, any> = {
    doc_rpp_mtk_1: {
      id: 'doc_rpp_mtk_1',
      tenantId: DEMO_TENANT_ID,
      teacherId: 'demo_guru',
      teacherName: DEMO_ROLE_ACCOUNTS.teacher.name,
      className: 'XI-IPA',
      subject: 'Matematika',
      jenis: 'RPP',
      judul: 'Modul Ajar Bab 1: Komposisi & Invers Fungsi',
      pertemuan: '1',
      pertemuanAkhir: '4',
      fileUrl: 'https://kurikulum.kemdikbud.go.id',
      status: 'APPROVED',
      createdAt: now - 86400_000 * 14,
    },
    doc_lkpd_mtk_1: {
      id: 'doc_lkpd_mtk_1',
      tenantId: DEMO_TENANT_ID,
      teacherId: 'demo_guru',
      teacherName: DEMO_ROLE_ACCOUNTS.teacher.name,
      className: 'XI-IPA',
      subject: 'Matematika',
      jenis: 'LKPD',
      judul: 'LKPD 1: Latihan Komposisi & Invers',
      pertemuan: '2',
      pertemuanAkhir: '3',
      fileUrl: 'https://kurikulum.kemdikbud.go.id',
      status: 'APPROVED',
      createdAt: now - 86400_000 * 10,
    },
    doc_rpp_fis_1: {
      id: 'doc_rpp_fis_1',
      tenantId: DEMO_TENANT_ID,
      teacherId: 'demo_guru_2',
      teacherName: 'Siti Rahmawati, S.Pd.',
      className: 'XI-IPA',
      subject: 'Fisika',
      jenis: 'Modul Ajar',
      judul: 'Modul Ajar Fisika XI: Kinematika & Gerak Parabola',
      pertemuan: '1',
      pertemuanAkhir: '5',
      fileUrl: 'https://kurikulum.kemdikbud.go.id',
      status: 'APPROVED',
      createdAt: now - 86400_000 * 12,
    },
  };

  // Active Piket Handover for TODAY (so visitor can try 1-click "Ambil Alih Kelas Ini" + publish to LMS!)
  const teacherAbsencesTable: Record<string, any> = {
    abs_today_1: {
      id: 'abs_today_1',
      tenantId: DEMO_TENANT_ID,
      teacherId: 'demo_guru_3',
      teacherName: 'Budi Santoso, S.Pd.',
      className: 'XI-IPS',
      subject: 'Ekonomi',
      date: todayIso,
      periodLabel: 'Jam ke-3 (Ekonomi)',
      reason: 'Dinas Luar MGMP',
      taskInstructions: 'Kerjakan studi kasus Koperasi Sekolah pada halaman 42–43 lalu kumpulkan ringkasannya di Kelas Digital (LMS).',
      attachmentTitle: 'Lembar Studi Kasus Koperasi',
      attachmentUrl: 'https://kurikulum.kemdikbud.go.id',
      status: 'OPEN',
      createdAt: now - 3600_000,
    },
  };

  // Submitted 1-year Prota & Promes waiting Kurikulum verification
  const protaPromesTable: Record<string, any> = {
    [`${DEMO_TENANT_ID}_demo_guru_XI-IPA_Matematika`]: {
      id: `${DEMO_TENANT_ID}_demo_guru_XI-IPA_Matematika`,
      tenantId: DEMO_TENANT_ID,
      teacherId: 'demo_guru',
      teacherName: DEMO_ROLE_ACCOUNTS.teacher.name,
      className: 'XI-IPA',
      subject: 'Matematika',
      academicYear: academicYearLabel,
      semester: '1 Tahun (Ganjil & Genap)',
      jpPerWeek: 4,
      jpPerMeeting: 2,
      totalAvailableJP: 144,
      ganjilAvailableJP: 72,
      genapAvailableJP: 72,
      status: 'SUBMITTED_KURIKULUM',
      submittedAt: now - 86400_000 * 2,
      items: [
        {
          id: 'bab_1',
          semester: 'Ganjil',
          bab: 'Bab 1: Komposisi Fungsi dan Fungsi Invers',
          tp: 'Peserta didik memahami sifat komposisi fungsi serta menentukan fungsi invers dalam pemodelan kontekstual.',
          elemenCp: 'Aljabar dan Fungsi',
          jp: 24,
          meetings: 12,
          monthDistribution: { '7': [1, 2], '8': [1, 2, 3, 4] },
        },
        {
          id: 'bab_2',
          semester: 'Ganjil',
          bab: 'Bab 2: Lingkaran dan Garis Singgung',
          tp: 'Peserta didik menerapkan teorema lingkaran dan garis singgung untuk menyelesaikan masalah geometri.',
          elemenCp: 'Geometri',
          jp: 24,
          meetings: 12,
          monthDistribution: { '9': [1, 2, 3, 4], '10': [1, 2] },
        },
        {
          id: 'bab_3',
          semester: 'Ganjil',
          bab: 'Bab 3: Statistika Bivariat & Regresi Linear',
          tp: 'Peserta didik memodelkan hubungan dua variabel menggunakan diagram pencar dan regresi linear.',
          elemenCp: 'Analisis Data dan Peluang',
          jp: 24,
          meetings: 12,
          monthDistribution: { '10': [3, 4], '11': [1, 2, 3, 4] },
        },
        {
          id: 'bab_4',
          semester: 'Genap',
          bab: 'Bab 4: Matriks dan Transformasi Geometri',
          tp: 'Peserta didik mengoperasikan matriks dan menggunakannya untuk transformasi geometri bidang.',
          elemenCp: 'Aljabar dan Fungsi',
          jp: 36,
          meetings: 18,
          monthDistribution: { '1': [2, 3, 4], '2': [1, 2, 3, 4], '3': [1, 2] },
        },
        {
          id: 'bab_5',
          semester: 'Genap',
          bab: 'Bab 5: Turunan Fungsi Aljabar & Aplikasinya',
          tp: 'Peserta didik menggunakan konsep turunan untuk menentukan laju perubahan dan optimasi sederhana.',
          elemenCp: 'Kalkulus',
          jp: 36,
          meetings: 18,
          monthDistribution: { '4': [1, 2, 3, 4], '5': [1, 2, 3, 4] },
        },
      ],
      updatedAt: now - 86400_000 * 2,
    },
  };

  // Pre-populated Virtual LMS Room + Assignment + Interactive Flipbook for Guru
  const demoRoomId = `vroom_${DEMO_TENANT_ID}_demo_guru_xi_ipa_matematika`;
  const virtualLmsRooms: Record<string, any> = {
    [demoRoomId]: {
      id: demoRoomId,
      tenantId: DEMO_TENANT_ID,
      teacherId: 'demo_guru',
      teacherName: DEMO_ROLE_ACCOUNTS.teacher.name,
      className: 'XI-IPA',
      subject: 'Matematika',
      title: 'Matematika — Kelas XI-IPA',
      description: 'Ruang Kelas Digital resmi mata pelajaran Matematika untuk Kelas XI-IPA.',
      status: 'active',
      createdAt: now - 86400_000 * 14,
      updatedAt: now - 86400_000,
    },
  };

  const virtualLmsMaterials: Record<string, any> = {
    vmat_demo_1: {
      id: 'vmat_demo_1',
      tenantId: DEMO_TENANT_ID,
      roomId: demoRoomId,
      className: 'XI-IPA',
      subject: 'Matematika',
      teacherId: 'demo_guru',
      sourceType: 'rpp',
      title: 'Modul Ajar Bab 1: Komposisi & Invers Fungsi',
      description: 'Materi inti pertemuan 1–4 lengkap dengan contoh grafik fungsi invers.',
      fileUrl: 'https://kurikulum.kemdikbud.go.id',
      pertemuan: '1–4',
      createdAt: now - 86400_000 * 7,
    },
  };

  const virtualLmsAssignments: Record<string, any> = {
    vass_demo_1: {
      id: 'vass_demo_1',
      tenantId: DEMO_TENANT_ID,
      roomId: demoRoomId,
      className: 'XI-IPA',
      subject: 'Matematika',
      teacherId: 'demo_guru',
      title: 'Kuis Pemahaman Komposisi Fungsi',
      description: 'Kerjakan 2 soal pilihan ganda untuk mengukur pemahaman pertemuan ke-1.',
      assignmentType: 'quiz',
      dueDate: now + 86400_000 * 5,
      maxScore: 100,
      questions: [
        {
          id: 'vq_1',
          orderIndex: 0,
          questionType: 'multiple_choice',
          prompt: 'Jika f(x) = 2x + 1 dan g(x) = x - 3, maka nilai (f ∘ g)(5) adalah ...',
          options: ['3', '5', '7', '9'],
          correctAnswer: '5',
          points: 50,
        },
        {
          id: 'vq_2',
          orderIndex: 1,
          questionType: 'multiple_choice',
          prompt: 'Invers dari fungsi f(x) = 3x - 6 adalah ...',
          options: ['(x + 6) / 3', '(x - 6) / 3', '3x + 6', '(x + 3) / 6'],
          correctAnswer: '(x + 6) / 3',
          points: 50,
        },
      ],
      syncedAssessmentId: null,
      createdAt: now - 86400_000 * 3,
    },
  };

  const virtualLmsBooks: Record<string, any> = {
    vbook_demo_1: {
      id: 'vbook_demo_1',
      tenantId: DEMO_TENANT_ID,
      roomId: demoRoomId,
      teacherId: 'demo_guru',
      teacherName: DEMO_ROLE_ACCOUNTS.teacher.name,
      className: 'XI-IPA',
      subject: 'Matematika',
      title: 'Buku Interaktif: Memahami Komposisi & Invers Fungsi',
      subtitle: 'Dilengkapi studi kasus kontekstual & latihan mandiri',
      coverTheme: 'indigo',
      isPublished: true,
      accessScope: 'class_only',
      pages: [
        {
          id: 'p1',
          title: 'Konsep Mesin Fungsi Bertingkat',
          content:
            'Bayangkan sebuah pabrik pengolahan kopi: mesin pertama menggiling biji (fungsi g), lalu mesin kedua menyeduh bubuk kopi (fungsi f). Hasil akhirnya adalah komposisi fungsi f(g(x)).',
          keyTakeaway: 'Urutan komposisi sangat menentukan: pada umumnya (f ∘ g)(x) ≠ (g ∘ f)(x).',
        },
        {
          id: 'p2',
          title: 'Membalik Proses dengan Fungsi Invers',
          content:
            'Fungsi invers f⁻¹(x) mengembalikan keluaran ke masukan awalnya. Sebuah fungsi memiliki invers jika bersifat bijektif (satu-satu dan pada).',
          keyTakeaway: 'Grafik fungsi invers selalu simetris terhadap garis y = x.',
        },
      ],
      createdAt: now - 86400_000 * 5,
      updatedAt: now - 86400_000 * 2,
    },
  };

  return {
    tenants: { [DEMO_TENANT_ID]: tenantDoc },
    tenant_memberships: {
      mem_ks: { id: 'mem_ks', tenantId: DEMO_TENANT_ID, userId: 'demo_ks', role: 'admin', status: 'ACTIVE' },
      mem_kur: { id: 'mem_kur', tenantId: DEMO_TENANT_ID, userId: 'demo_kurikulum', role: 'curriculum', status: 'ACTIVE' },
      mem_guru: { id: 'mem_guru', tenantId: DEMO_TENANT_ID, userId: 'demo_guru', role: 'teacher', status: 'ACTIVE' },
    },
    school_profiles: {
      [DEMO_TENANT_ID]: {
        id: DEMO_TENANT_ID,
        tenantId: DEMO_TENANT_ID,
        schoolName: DEMO_SCHOOL_NAME,
        npsn: '20599881',
        nss: '301056101045',
        accreditation: 'A (Unggul)',
        foundationName: 'YAYASAN PENDIDIKAN NUSANTARA MANDIRI',
        address: 'Jl. Pendidikan Merdeka No. 45, Kota Malang, Jawa Timur',
        postalCode: '65141',
        village: 'Sumbersari',
        district: 'Lowokwaru',
        city: 'Kota Malang',
        province: 'Jawa Timur',
        phone: '(0341) 551-234',
        email: 'admin@smanusantara-demo.sch.id',
        website: 'https://smanusantara-demo.sch.id',
        principalName: DEMO_ROLE_ACCOUNTS.admin.name,
        principalNip: '197205141998021003',
        logoUrl: DEMO_SCHOOL_LOGO_SVG,
        jenjang: 'SMA',
      },
    },
    onboarding_states: {
      [DEMO_TENANT_ID]: {
        id: DEMO_TENANT_ID,
        tenantId: DEMO_TENANT_ID,
        completed: true,
        skipped: true,
        schoolName: DEMO_SCHOOL_NAME,
        logoUrl: DEMO_SCHOOL_LOGO_SVG,
        updatedAt: now,
      },
    },
    academic_years: {
      [activeYearId]: {
        id: activeYearId,
        tenantId: DEMO_TENANT_ID,
        name: academicYearLabel,
        isActive: true,
        status: 'active',
        startDate: `${year}-07-13`,
        endDate: `${year + 1}-06-20`,
      },
    },
    academic_semesters: {
      [activeSemesterId]: {
        id: activeSemesterId,
        tenantId: DEMO_TENANT_ID,
        academicYearId: activeYearId,
        name: semesterName,
        isActive: true,
        status: 'active',
      },
    },
    academic_periods: {
      [activePeriodId]: {
        id: activePeriodId,
        tenantId: DEMO_TENANT_ID,
        academicYearId: activeYearId,
        academicYearName: academicYearLabel,
        semesterId: activeSemesterId,
        semesterName,
        status: 'ACTIVE',
        isFrozen: false,
      },
    },
    classes: {
      cls_xi_ipa: { id: 'cls_xi_ipa', tenantId: DEMO_TENANT_ID, name: 'XI-IPA', homeroomTeacherId: 'demo_guru', homeroomTeacherName: DEMO_ROLE_ACCOUNTS.teacher.name },
      cls_xi_ips: { id: 'cls_xi_ips', tenantId: DEMO_TENANT_ID, name: 'XI-IPS', homeroomTeacherId: 'demo_guru_2', homeroomTeacherName: 'Siti Rahmawati, S.Pd.' },
    },
    users: usersTable,
    role_permissions: rolePermissionsTable,
    schedules: schedulesTable,
    curriculum_data: {
      master: masterCurriculum,
      [activeYearId]: { ...masterCurriculum, id: activeYearId },
      [`academic_calendar_${activeYearId}`]: {
        id: `academic_calendar_${activeYearId}`,
        tenantId: DEMO_TENANT_ID,
        academicYear: academicYearLabel,
        events: [
          { date: `${year}-07-13`, title: 'Hari Pertama Masuk Sekolah', isHoliday: false },
          { date: `${year}-08-17`, title: 'HUT Kemerdekaan RI', isHoliday: true },
          { date: `${year}-10-05 to ${year}-10-10`, title: 'Sumatif Tengah Semester (STS)', isHoliday: false, isExam: true },
          { date: `${year}-12-07 to ${year}-12-12`, title: 'Sumatif Akhir Semester (SAS)', isHoliday: false, isExam: true },
        ],
      },
    },
    attendance_logs: attendanceLogsTable,
    teacher_documents: teacherDocsTable,
    teacher_absences: teacherAbsencesTable,
    piket_logs: {},
    prota_promes: protaPromesTable,
    payments: {
      pay_1: { id: 'pay_1', tenantId: DEMO_TENANT_ID, studentId: 'demo_stu_1', studentName: 'Alya Putri Ramadhani', type: 'SPP Bulanan', amount: 350000, status: 'approved', createdAt: now - 86400_000 * 5 },
      pay_2: { id: 'pay_2', tenantId: DEMO_TENANT_ID, studentId: 'demo_stu_3', studentName: 'Citra Dewi Lestari', type: 'SPP Bulanan', amount: 350000, status: 'approved', createdAt: now - 86400_000 * 4 },
      pay_3: { id: 'pay_3', tenantId: DEMO_TENANT_ID, studentId: 'demo_stu_7', studentName: 'Gita Maharani', type: 'SPP Bulanan', amount: 350000, status: 'approved', createdAt: now - 86400_000 * 2 },
      pay_4: { id: 'pay_4', tenantId: DEMO_TENANT_ID, studentId: 'demo_stu_9', studentName: 'Intan Permata Sari', type: 'SPP Bulanan', amount: 350000, status: 'approved', createdAt: now - 86400_000 },
    },
    school_announcements: {
      ann_1: {
        id: 'ann_1',
        tenantId: DEMO_TENANT_ID,
        text: 'Rapat evaluasi pembelajaran tengah bulan dan supervisi perangkat RPP dilaksanakan hari Jumat pukul 13.00 WIB di Ruang Guru.',
        authorName: DEMO_ROLE_ACCOUNTS.admin.name,
        createdAt: now - 86400_000 * 2,
      },
      ann_2: {
        id: 'ann_2',
        tenantId: DEMO_TENANT_ID,
        text: 'Seluruh guru mapel dimohon menautkan RPP/Modul Ajar pada setiap sesi absensi KBM agar rekap kepatuhan tercatat otomatis.',
        authorName: DEMO_ROLE_ACCOUNTS.curriculum.name,
        createdAt: now - 86400_000,
      },
    },
    legal_documents: {
      leg_1: {
        id: 'leg_1',
        tenantId: DEMO_TENANT_ID,
        docNumber: `421.3/018/SK-KBM/${year}`,
        category: 'SK_MENGAJAR',
        title: `SK Pembagian Tugas Mengajar TA ${academicYearLabel}`,
        recipientId: 'demo_guru',
        recipientName: DEMO_ROLE_ACCOUNTS.teacher.name,
        recipientRole: 'teacher',
        issuedByName: DEMO_ROLE_ACCOUNTS.admin.name,
        issuedByTitle: 'Kepala Sekolah',
        status: 'SIGNED',
        verificationHash: 'demo9f4c82e7b1a035d6e4c81b92f0a17c3d5e6f8a9b0c1d2e3f4a5b6c7d8e9f01',
        signedAt: now - 86400_000 * 20,
        createdAt: now - 86400_000 * 21,
      },
      leg_2: {
        id: 'leg_2',
        tenantId: DEMO_TENANT_ID,
        docNumber: `421.3/021/SK-WALAS/${year}`,
        category: 'SK_WALI_KELAS',
        title: `SK Penugasan Wali Kelas XI-IPA TA ${academicYearLabel}`,
        recipientId: 'demo_guru',
        recipientName: DEMO_ROLE_ACCOUNTS.teacher.name,
        recipientRole: 'teacher',
        issuedByName: DEMO_ROLE_ACCOUNTS.admin.name,
        issuedByTitle: 'Kepala Sekolah',
        status: 'SIGNED',
        verificationHash: 'demo2a7b4c9e1f0835d2a4b6c8e0f1a3b5c7d9e1f3a5b7c9d1e3f5a7b9c1d3e5f7',
        signedAt: now - 86400_000 * 19,
        createdAt: now - 86400_000 * 20,
      },
    },
    academic_assessments: {
      ass_mtk_tp1: {
        id: 'ass_mtk_tp1',
        tenantId: DEMO_TENANT_ID,
        className: 'XI-IPA',
        subject: 'Matematika',
        teacherId: 'demo_guru',
        teacherName: DEMO_ROLE_ACCOUNTS.teacher.name,
        title: 'Nilai Sumatif Lingkup Materi 1',
        type: 'Ujian',
        date: histDay1,
        tpId: 'bab_1',
        tpBab: 'Bab 1: Komposisi Fungsi dan Fungsi Invers',
        tpText: 'Peserta didik memahami sifat komposisi fungsi serta menentukan fungsi invers dalam pemodelan kontekstual.',
        jpWeight: 24,
      },
      ass_mtk_tp2: {
        id: 'ass_mtk_tp2',
        tenantId: DEMO_TENANT_ID,
        className: 'XI-IPA',
        subject: 'Matematika',
        teacherId: 'demo_guru',
        teacherName: DEMO_ROLE_ACCOUNTS.teacher.name,
        title: 'Nilai Sumatif Lingkup Materi 2',
        type: 'Ujian',
        date: histDay2,
        tpId: 'bab_3',
        tpBab: 'Bab 3: Statistika Bivariat & Regresi Linear',
        tpText: 'Peserta didik memodelkan hubungan dua variabel menggunakan diagram pencar dan regresi linear.',
        jpWeight: 24,
      },
      ass_fis_tp1: {
        id: 'ass_fis_tp1',
        tenantId: DEMO_TENANT_ID,
        className: 'XI-IPA',
        subject: 'Fisika',
        teacherId: 'demo_guru_2',
        teacherName: 'Siti Rahmawati, S.Pd.',
        title: 'Nilai Sumatif Lingkup Materi 1',
        type: 'Ujian',
        date: histDay1,
        tpId: 'fis_tp1',
        tpBab: 'Bab 1: Vektor & Kinematika',
        tpText: 'Peserta didik mampu menganalisis vektor, kinematika, dan dinamika gerak benda.',
        jpWeight: 20,
      },
      ass_fis_tp2: {
        id: 'ass_fis_tp2',
        tenantId: DEMO_TENANT_ID,
        className: 'XI-IPA',
        subject: 'Fisika',
        teacherId: 'demo_guru_2',
        teacherName: 'Siti Rahmawati, S.Pd.',
        title: 'Nilai Formatif 1',
        type: 'Harian',
        date: histDay2,
        tpId: 'fis_tp2',
        tpBab: 'Bab 2: Pengukuran & Ketidakpastian',
        tpText: 'Peserta didik mampu melakukan analisis ketidakpastian pengukuran dalam praktikum.',
        jpWeight: 16,
      },
    },
    academic_grades: {
      ass_mtk_tp1_demo_stu_1: { id: 'ass_mtk_tp1_demo_stu_1', tenantId: DEMO_TENANT_ID, className: 'XI-IPA', subject: 'Matematika', studentId: 'demo_stu_1', studentName: 'Alya Putri Ramadhani', assessmentId: 'ass_mtk_tp1', score: 92, date: histDay1 },
      ass_mtk_tp2_demo_stu_1: { id: 'ass_mtk_tp2_demo_stu_1', tenantId: DEMO_TENANT_ID, className: 'XI-IPA', subject: 'Matematika', studentId: 'demo_stu_1', studentName: 'Alya Putri Ramadhani', assessmentId: 'ass_mtk_tp2', score: 84, date: histDay2 },
      ass_fis_tp1_demo_stu_1: { id: 'ass_fis_tp1_demo_stu_1', tenantId: DEMO_TENANT_ID, className: 'XI-IPA', subject: 'Fisika', studentId: 'demo_stu_1', studentName: 'Alya Putri Ramadhani', assessmentId: 'ass_fis_tp1', score: 90, date: histDay1 },
      ass_fis_tp2_demo_stu_1: { id: 'ass_fis_tp2_demo_stu_1', tenantId: DEMO_TENANT_ID, className: 'XI-IPA', subject: 'Fisika', studentId: 'demo_stu_1', studentName: 'Alya Putri Ramadhani', assessmentId: 'ass_fis_tp2', score: 82, date: histDay2 },
      ass_mtk_tp1_demo_stu_2: { id: 'ass_mtk_tp1_demo_stu_2', tenantId: DEMO_TENANT_ID, className: 'XI-IPA', subject: 'Matematika', studentId: 'demo_stu_2', studentName: 'Bagas Pratama Wijaya', assessmentId: 'ass_mtk_tp1', score: 86, date: histDay1 },
      ass_mtk_tp2_demo_stu_2: { id: 'ass_mtk_tp2_demo_stu_2', tenantId: DEMO_TENANT_ID, className: 'XI-IPA', subject: 'Matematika', studentId: 'demo_stu_2', studentName: 'Bagas Pratama Wijaya', assessmentId: 'ass_mtk_tp2', score: 72, date: histDay2 },
      ass_fis_tp1_demo_stu_2: { id: 'ass_fis_tp1_demo_stu_2', tenantId: DEMO_TENANT_ID, className: 'XI-IPA', subject: 'Fisika', studentId: 'demo_stu_2', studentName: 'Bagas Pratama Wijaya', assessmentId: 'ass_fis_tp1', score: 84, date: histDay1 },
      ass_fis_tp2_demo_stu_2: { id: 'ass_fis_tp2_demo_stu_2', tenantId: DEMO_TENANT_ID, className: 'XI-IPA', subject: 'Fisika', studentId: 'demo_stu_2', studentName: 'Bagas Pratama Wijaya', assessmentId: 'ass_fis_tp2', score: 78, date: histDay2 },
      ass_mtk_tp1_demo_stu_4: { id: 'ass_mtk_tp1_demo_stu_4', tenantId: DEMO_TENANT_ID, className: 'XI-IPA', subject: 'Matematika', studentId: 'demo_stu_4', studentName: 'Dimas Aditya Saputra', assessmentId: 'ass_mtk_tp1', score: 80, date: histDay1 },
      ass_mtk_tp2_demo_stu_4: { id: 'ass_mtk_tp2_demo_stu_4', tenantId: DEMO_TENANT_ID, className: 'XI-IPA', subject: 'Matematika', studentId: 'demo_stu_4', studentName: 'Dimas Aditya Saputra', assessmentId: 'ass_mtk_tp2', score: 68, date: histDay2 },
    },
    raport_subject_overrides: {},
    student_raport_records: {
      [`${DEMO_TENANT_ID}_${academicYearLabel.replace('/', '_')}_${semesterName}_demo_stu_1`]: {
        id: `${DEMO_TENANT_ID}_${academicYearLabel.replace('/', '_')}_${semesterName}_demo_stu_1`,
        tenantId: DEMO_TENANT_ID,
        studentId: 'demo_stu_1',
        studentName: 'Alya Putri Ramadhani',
        nisn: '0084512001',
        className: 'XI-IPA',
        academicYear: academicYearLabel,
        semester: semesterName,
        phase: 'F',
        status: 'DRAFT',
        extracurriculars: [
          {
            id: 'ek_demo_1',
            name: 'Pramuka',
            predicate: 'Sangat Baik',
            description: 'Aktif mengikuti kegiatan kepramukaan dan menunjukkan jiwa kepemimpinan yang tinggi.',
          },
          {
            id: 'ek_demo_2',
            name: 'Karya Ilmiah Remaja (KIR)',
            predicate: 'Baik',
            description: 'Berpartisipasi aktif dalam diskusi riset dan mampu menyusun rancangan penelitian sederhana.',
          },
        ],
        homeroomNote:
          'Ananda menunjukkan perkembangan akademik dan karakter yang sangat positif sepanjang semester ini. Pertahankan semangat belajar dan terus tingkatkan ketelitian pada materi pemodelan data.',
        updatedAt: now - 3600_000,
        updatedBy: DEMO_ROLE_ACCOUNTS.teacher.name,
      },
    },
    __virtual_lms_rooms: virtualLmsRooms,
    __virtual_lms_materials: virtualLmsMaterials,
    __virtual_lms_assignments: virtualLmsAssignments,
    __virtual_lms_books: virtualLmsBooks,
    __virtual_lms_submissions: {},
    __virtual_lms_progress: {},
    extracurricular_catalog: {
      ek_cat_pramuka: {
        id: 'ek_cat_pramuka',
        tenantId: DEMO_TENANT_ID,
        name: 'Pramuka',
        category: 'Wajib',
        coachTeacherId: DEMO_ROLE_ACCOUNTS.teacher.uid,
        coachTeacherName: DEMO_ROLE_ACCOUNTS.teacher.name,
        scheduleDay: 'Jumat',
        scheduleTime: '15:00 - 16:30',
        location: 'Lapangan Utama',
        maxQuota: 40,
        description: 'Pembinaan karakter, kepemimpinan, dan kemandirian kepramukaan.',
        isOpen: true,
        createdAt: now - 86400_000 * 30,
        updatedAt: now - 86400_000 * 5,
      },
      ek_cat_kir: {
        id: 'ek_cat_kir',
        tenantId: DEMO_TENANT_ID,
        name: 'Karya Ilmiah Remaja (KIR)',
        category: 'Sains & Teknologi',
        coachTeacherId: DEMO_ROLE_ACCOUNTS.teacher.uid,
        coachTeacherName: DEMO_ROLE_ACCOUNTS.teacher.name,
        scheduleDay: 'Rabu',
        scheduleTime: '15:00 - 16:30',
        location: 'Lab IPA',
        maxQuota: 25,
        description: 'Riset ilmiah siswa, penulisan makalah, dan persiapan lomba OSN/OPSI.',
        isOpen: true,
        createdAt: now - 86400_000 * 30,
        updatedAt: now - 86400_000 * 5,
      },
      ek_cat_futsal: {
        id: 'ek_cat_futsal',
        tenantId: DEMO_TENANT_ID,
        name: 'Futsal',
        category: 'Olahraga',
        coachTeacherId: 'demo_teacher_2',
        coachTeacherName: 'Budi Santoso, S.Pd.',
        scheduleDay: 'Sabtu',
        scheduleTime: '08:00 - 10:00',
        location: 'Lapangan Futsal',
        maxQuota: 24,
        description: 'Latihan teknik, kebugaran, dan sportivitas tim futsal sekolah.',
        isOpen: true,
        createdAt: now - 86400_000 * 30,
        updatedAt: now - 86400_000 * 5,
      },
    },
    student_extracurriculars: {
      ek_cat_pramuka_demo_stu_1: {
        id: 'ek_cat_pramuka_demo_stu_1',
        tenantId: DEMO_TENANT_ID,
        extracurricularId: 'ek_cat_pramuka',
        extracurricularName: 'Pramuka',
        coachTeacherId: DEMO_ROLE_ACCOUNTS.teacher.uid,
        coachTeacherName: DEMO_ROLE_ACCOUNTS.teacher.name,
        userId: 'demo_stu_1',
        studentId: 'demo_stu_1',
        studentName: 'Alya Putri Ramadhani',
        className: 'XI-IPA',
        status: 'active',
        predicate: 'Sangat Baik',
        description: 'Aktif mengikuti kegiatan kepramukaan dan menunjukkan jiwa kepemimpinan yang tinggi.',
        joinedAt: now - 86400_000 * 25,
        evaluatedAt: now - 86400_000 * 2,
        updatedAt: now - 86400_000 * 2,
      },
      ek_cat_kir_demo_stu_1: {
        id: 'ek_cat_kir_demo_stu_1',
        tenantId: DEMO_TENANT_ID,
        extracurricularId: 'ek_cat_kir',
        extracurricularName: 'Karya Ilmiah Remaja (KIR)',
        coachTeacherId: DEMO_ROLE_ACCOUNTS.teacher.uid,
        coachTeacherName: DEMO_ROLE_ACCOUNTS.teacher.name,
        userId: 'demo_stu_1',
        studentId: 'demo_stu_1',
        studentName: 'Alya Putri Ramadhani',
        className: 'XI-IPA',
        status: 'active',
        predicate: 'Baik',
        description: 'Berpartisipasi aktif dalam diskusi riset dan mampu menyusun rancangan penelitian sederhana.',
        joinedAt: now - 86400_000 * 25,
        evaluatedAt: now - 86400_000 * 2,
        updatedAt: now - 86400_000 * 2,
      },
      ek_cat_kir_demo_stu_2: {
        id: 'ek_cat_kir_demo_stu_2',
        tenantId: DEMO_TENANT_ID,
        extracurricularId: 'ek_cat_kir',
        extracurricularName: 'Karya Ilmiah Remaja (KIR)',
        coachTeacherId: DEMO_ROLE_ACCOUNTS.teacher.uid,
        coachTeacherName: DEMO_ROLE_ACCOUNTS.teacher.name,
        userId: 'demo_stu_2',
        studentId: 'demo_stu_2',
        studentName: 'Bagas Pratama Wijaya',
        className: 'XI-IPA',
        status: 'active',
        predicate: 'Baik',
        description: 'Teliti saat pengolahan data praktikum dan kooperatif dalam kelompok.',
        joinedAt: now - 86400_000 * 20,
        evaluatedAt: now - 86400_000 * 2,
        updatedAt: now - 86400_000 * 2,
      },
    },
    lesson_reflections: {
      demo_att_1_demo_stu_1: {
        id: 'demo_att_1_demo_stu_1',
        tenantId: DEMO_TENANT_ID,
        attendanceLogId: 'demo_att_1',
        date: histDay1,
        className: 'XI-IPA',
        subject: 'Matematika',
        pertemuan: '1',
        materi: 'Komposisi Fungsi & Fungsi Invers',
        teacherId: DEMO_ROLE_ACCOUNTS.teacher.uid,
        teacherName: DEMO_ROLE_ACCOUNTS.teacher.name,
        studentId: 'demo_stu_1',
        studentName: 'Alya Putri Ramadhani',
        isAnonymous: false,
        understanding: 4,
        pace: 'menyenangkan',
        confusionNote: '',
        questionToTeacher: 'Apakah fungsi invers selalu memiliki domain yang sama dengan range fungsi asalnya, Pak?',
        teacherReply: 'Betul sekali Alya! Domain f⁻¹ sama dengan range f, dan range f⁻¹ sama dengan domain f.',
        teacherRepliedAt: now - 7200_000,
        createdAt: now - 86400_000,
        updatedAt: now - 7200_000,
      },
      demo_att_1_demo_stu_2: {
        id: 'demo_att_1_demo_stu_2',
        tenantId: DEMO_TENANT_ID,
        attendanceLogId: 'demo_att_1',
        date: histDay1,
        className: 'XI-IPA',
        subject: 'Matematika',
        pertemuan: '1',
        materi: 'Komposisi Fungsi & Fungsi Invers',
        teacherId: DEMO_ROLE_ACCOUNTS.teacher.uid,
        teacherName: DEMO_ROLE_ACCOUNTS.teacher.name,
        studentId: 'demo_stu_2',
        studentName: 'Bagas Pratama Wijaya',
        isAnonymous: false,
        understanding: 2,
        pace: 'butuh_contoh',
        confusionNote: 'Masih bingung menentukan invers saat berbentuk pecahan rasional.',
        questionToTeacher: 'Boleh dibahas 1 contoh soal invers pecahan di awal pertemuan besok, Pak?',
        createdAt: now - 82000_000,
        updatedAt: now - 82000_000,
      },
    },
    student_talent_profiles: {
      demo_stu_1: {
        id: 'demo_stu_1',
        tenantId: DEMO_TENANT_ID,
        studentId: 'demo_stu_1',
        studentName: 'Alya Putri Ramadhani',
        className: 'XI-IPA',
        interestClusters: ['Sains & Olimpiade', 'Teknologi, Coding & Robotika'],
        strengthsNote: 'Tertarik mengikuti pembinaan OSN Matematika dan riset aplikasi edukasi.',
        preferredElectives: ['Matematika Tingkat Lanjut', 'Fisika', 'Informatika'],
        careerGoal: 'Melanjutkan Kuliah (PTN / PTS)',
        careerDetail: 'Teknik Informatika / Sains Data',
        portfolios: [
          {
            id: 'pf_demo_1',
            title: 'Juara 2 Olimpiade Sains Tingkat Kota (Matematika)',
            category: 'Prestasi / Lomba',
            level: 'Kabupaten/Kota',
            year: String(new Date().getFullYear()),
            description: 'Mewakili sekolah pada babak final OSN tingkat kota.',
            verifiedStatus: 'verified',
            verifiedBy: DEMO_ROLE_ACCOUNTS.curriculum.name,
            verifiedAt: now - 86400_000 * 10,
          },
          {
            id: 'pf_demo_2',
            title: 'Karya Tulis Ilmiah Pemodelan Kualitas Air Sederhana',
            category: 'Karya Tulis',
            level: 'Sekolah',
            year: String(new Date().getFullYear()),
            description: 'Disusun bersama tim KIR kelas XI-IPA.',
            verifiedStatus: 'pending',
          },
        ],
        updatedAt: now - 86400_000 * 2,
      },
      demo_stu_2: {
        id: 'demo_stu_2',
        tenantId: DEMO_TENANT_ID,
        studentId: 'demo_stu_2',
        studentName: 'Bagas Pratama Wijaya',
        className: 'XI-IPA',
        interestClusters: ['Olahraga & Bela Diri', 'Kewirausahaan & Bisnis'],
        strengthsNote: 'Suka manajemen tim olahraga dan praktik kewirausahaan digital.',
        preferredElectives: ['Ekonomi', 'Informatika', 'Prakarya & Kewirausahaan'],
        careerGoal: 'Wirausaha / Industri Kreatif',
        careerDetail: 'Bisnis Digital / Manajemen Olahraga',
        portfolios: [],
        updatedAt: now - 86400_000 * 3,
      },
    },
    student_consultations: {
      demo_cons_1: {
        id: 'demo_cons_1',
        tenantId: DEMO_TENANT_ID,
        type: 'aspiration',
        studentId: 'demo_stu_1',
        studentName: 'Alya Putri Ramadhani',
        className: 'XI-IPA',
        isIdentityProtected: false,
        targetTeacherName: 'Wali Kelas & Sekolah',
        targetRole: 'homeroom',
        title: 'Usulan Kelompok Belajar OSN Sore Hari',
        message: 'Pak, apakah kelas XI-IPA boleh meminjam ruang Lab IPA hari Kamis sore untuk latihan soal bersama persiapan OSN?',
        status: 'open',
        createdAt: now - 43200_000,
        updatedAt: now - 43200_000,
      },
    },
  };
}
