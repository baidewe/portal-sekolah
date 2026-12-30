import type {
  ExtraTaskCategory,
  ExtraTaskEquivalencyRow,
  TeachingAssignmentRow,
} from './legalDocumentTypes';

/**
 * Pure Helpers for Official SK Pembagian Tugas Mengajar & Ekuivalensi JTM Tugas Tambahan
 * (Strictly aligned with Permendikdasmen No. 11 Tahun 2025 tentang Pemenuhan Beban Kerja Guru).
 *
 * Key Regulation Rules Implemented:
 *   1. Tugas Tambahan Utama (`utama_12`): Waka, Kaprogli, Ka. Lab, Ka. Perpus, Ka. Bengkel/Unit -> 12 JTM/minggu
 *      (requires >= 12 JTM face-to-face teaching to fulfill 24 JTM linearly).
 *   2. Tugas Tambahan Lain (`lain_2`): Wali Kelas, Pembina OSIS, Ekskul, Koord. Kokurikuler -> 2 JTM/tugas,
 *      capped at MAXIMUM 6 JTM/minggu recognized toward 24 JTM fulfillment.
 *   3. Guru Wali (`guru_wali`): 2 JTM/minggu counted within total 37h30m weekly workload,
 *      tracked separately because it does NOT replace core face-to-face JTM fulfillment.
 */

export const MAX_OTHER_EXTRA_TASK_JTM = 6;
export const MIN_FULL_WORKLOAD_JTM = 24;
export const MAX_FULL_WORKLOAD_JTM = 40;
export const MIN_TEACHING_WITH_MAIN_EXTRA_JTM = 12;

export const DEFAULT_SK_KBM_LEGAL_BASIS =
  'Menimbang:\n' +
  'a. bahwa untuk kelancaran proses pembelajaran dan penyelenggaraan pendidikan pada satuan pendidikan, perlu ditetapkan pembagian beban kerja guru yang terdiri dari tugas tatap muka pembelajaran dan tugas tambahan;\n' +
  'b. bahwa pembagian tugas disusun dengan memperhatikan kebutuhan peserta didik, kompetensi guru, dan pemenuhan beban kerja sesuai ketentuan yang berlaku;\n' +
  'c. bahwa berdasarkan pertimbangan sebagaimana dimaksud pada huruf a dan huruf b, perlu menetapkan Keputusan Kepala Sekolah.\n\n' +
  'Mengingat:\n' +
  '1. Undang-Undang Nomor 20 Tahun 2003 tentang Sistem Pendidikan Nasional;\n' +
  '2. Undang-Undang Nomor 14 Tahun 2005 tentang Guru dan Dosen;\n' +
  '3. Peraturan Menteri Pendidikan Dasar dan Menengah Nomor 11 Tahun 2025 tentang Pemenuhan Beban Kerja Guru;\n' +
  '4. Peraturan Menteri Pendidikan Dasar dan Menengah Nomor 13 Tahun 2025 tentang Perubahan Kurikulum;\n' +
  '5. Hasil Rapat Dewan Guru dan Penetapan Beban Mengajar Kurikulum.';

export const DEFAULT_SURAT_TUGAS_LEGAL_BASIS =
  'Program Kerja Sekolah dan Peraturan Akademik Tahun Ajaran berjalan.';

export const EXTRA_TASK_CATEGORY_META: Record<
  ExtraTaskCategory,
  { label: string; shortLabel: string; badgeClass: string; defaultHours: number }
> = {
  utama_12: {
    label: 'Tugas Utama (12 JTM)',
    shortLabel: 'Tugas Utama',
    badgeClass: 'bg-blue-50 text-blue-800 border-blue-200',
    defaultHours: 12,
  },
  lain_2: {
    label: 'Tugas Lain (2 JTM • maks 6)',
    shortLabel: 'Tugas Lain',
    badgeClass: 'bg-indigo-50 text-indigo-800 border-indigo-200',
    defaultHours: 2,
  },
  guru_wali: {
    label: 'Guru Wali (2 JTM • 37,5 jam)',
    shortLabel: 'Guru Wali',
    badgeClass: 'bg-teal-50 text-teal-800 border-teal-200',
    defaultHours: 2,
  },
};

export interface ExtraTaskPreset {
  id: string;
  label: string;
  taskName: string;
  detail: string;
  defaultHours: number;
  category: ExtraTaskCategory;
}

export const EXTRA_TASK_EQUIVALENCY_PRESETS: ExtraTaskPreset[] = [
  {
    id: 'ka_lab',
    label: 'Ka. Lab (12 JTM)',
    taskName: 'Kepala Laboratorium',
    detail: 'Pengelolaan & Layanan Laboratorium Sekolah',
    defaultHours: 12,
    category: 'utama_12',
  },
  {
    id: 'waka',
    label: 'Waka (12 JTM)',
    taskName: 'Wakil Kepala Sekolah',
    detail: 'Membantu Pimpinan Bidang Kurikulum / Kesiswaan / Sarpras / Humas',
    defaultHours: 12,
    category: 'utama_12',
  },
  {
    id: 'ka_perpus',
    label: 'Ka. Perpus (12 JTM)',
    taskName: 'Kepala Perpustakaan',
    detail: 'Pengelolaan & Layanan Perpustakaan Sekolah',
    defaultHours: 12,
    category: 'utama_12',
  },
  {
    id: 'ka_bengkel',
    label: 'Ka. Bengkel/Unit (12 JTM)',
    taskName: 'Kepala Bengkel / Unit Produksi',
    detail: 'Pengelolaan Bengkel / Ruang Praktik',
    defaultHours: 12,
    category: 'utama_12',
  },
  {
    id: 'wali_kelas',
    label: 'Wali Kelas (2 JTM)',
    taskName: 'Wali Kelas',
    detail: 'Pembinaan & Administrasi Kelas',
    defaultHours: 2,
    category: 'lain_2',
  },
  {
    id: 'pembina_osis',
    label: 'Pembina OSIS/Ekskul (2 JTM)',
    taskName: 'Pembina OSIS / Ekstrakurikuler',
    detail: 'Pembinaan Kesiswaan & Ekstrakurikuler',
    defaultHours: 2,
    category: 'lain_2',
  },
  {
    id: 'koord_p5',
    label: 'Koord. Kokurikuler (2 JTM)',
    taskName: 'Koordinator Kokurikuler / P5',
    detail: 'Koordinasi Projek Penguatan Profil Pelajar',
    defaultHours: 2,
    category: 'lain_2',
  },
  {
    id: 'guru_wali',
    label: 'Guru Wali (2 JTM • 37,5 jam)',
    taskName: 'Guru Wali',
    detail: 'Pendampingan Akademik & Karakter Peserta Didik (Beban Kerja 37 Jam 30 Menit)',
    defaultHours: 2,
    category: 'guru_wali',
  },
];

const PIKET_DAY_NAMES = ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];

/**
 * Infers official Permendikdasmen 11/2025 category for legacy rows that omitted `category`.
 */
export function resolveExtraTaskCategory(row?: Partial<ExtraTaskEquivalencyRow> | null): ExtraTaskCategory {
  if (row?.category === 'utama_12' || row?.category === 'lain_2' || row?.category === 'guru_wali') {
    return row.category;
  }
  const name = String(row?.taskName || '').toLowerCase();
  if (/guru\s+wali/.test(name)) return 'guru_wali';
  if (
    /wakil\s+kepala|waka\b|kepala\s+lab|ka\.?\s*lab|kepala\s+perpustakaan|ka\.?\s*perpus|kepala\s+bengkel|unit\s+produksi|ketua\s+program|kaprogli/.test(
      name
    ) ||
    Number(row?.hours || 0) >= 12
  ) {
    return 'utama_12';
  }
  return 'lain_2';
}

export type JtmComplianceStatus = 'MEETS_24' | 'UNDER_24' | 'OVER_40' | 'NO_DATA';

export interface SkWorkloadSummary {
  sanitizedTeaching: TeachingAssignmentRow[];
  sanitizedExtra: ExtraTaskEquivalencyRow[];
  rombelCount: number;
  teachingJp: number; // Alias of teachingJtm
  teachingJtm: number;
  utamaJtm: number;
  rawLainJtm: number;
  recognizedLainJtm: number; // Capped at MAX_OTHER_EXTRA_TASK_JTM (6 JTM)
  isLainCapped: boolean;
  guruWaliJtm: number; // Tracked separately (37h30m workload, does NOT replace core JTM)
  extraTaskJp: number; // Alias of recognizedExtraJtm
  recognizedExtraJtm: number; // utamaJtm + recognizedLainJtm
  totalJp: number; // Alias of recognizedTotalJtm
  recognizedTotalJtm: number; // teachingJtm + utamaJtm + recognizedLainJtm
  jtmComplianceStatus: JtmComplianceStatus;
  missingTo24Jtm: number;
  warnings: string[];
}

/**
 * Sanitizes and computes Permendikdasmen No. 11/2025 compliant JTM totals:
 * Total JTM Diakui = JTM Tatap Muka + Tugas Tambahan Utama (12 JTM) + min(6, Tugas Tambahan Lain).
 * Guru Wali (2 JTM) is tracked separately in 37h30m weekly workload.
 */
export function computeSkWorkloadTotals(
  teachingAssignments?: TeachingAssignmentRow[],
  extraTaskEquivalencies?: ExtraTaskEquivalencyRow[]
): SkWorkloadSummary {
  const sanitizedTeaching: TeachingAssignmentRow[] = (teachingAssignments || [])
    .map((r) => ({
      subject: String(r?.subject || '').trim(),
      className: String(r?.className || '').trim(),
      hours: Math.max(0, Math.round(Number(r?.hours || 0))),
    }))
    .filter((r) => r.subject.length > 0 || r.className.length > 0 || r.hours > 0);

  const sanitizedExtra: ExtraTaskEquivalencyRow[] = (extraTaskEquivalencies || [])
    .map((r) => ({
      taskName: String(r?.taskName || '').trim(),
      detail: String(r?.detail || '').trim(),
      hours: Math.max(0, Math.round(Number(r?.hours || 0))),
      category: resolveExtraTaskCategory(r),
    }))
    .filter((r) => r.taskName.length > 0 || r.hours > 0);

  const rombelCount = new Set(
    sanitizedTeaching.map((r) => r.className.toLowerCase()).filter(Boolean)
  ).size;

  const teachingJtm = sanitizedTeaching.reduce((s, r) => s + r.hours, 0);
  let utamaJtm = 0;
  let rawLainJtm = 0;
  let guruWaliJtm = 0;

  for (const row of sanitizedExtra) {
    if (row.category === 'utama_12') {
      utamaJtm += row.hours;
    } else if (row.category === 'guru_wali') {
      guruWaliJtm += row.hours;
    } else {
      rawLainJtm += row.hours;
    }
  }

  const recognizedLainJtm = Math.min(MAX_OTHER_EXTRA_TASK_JTM, rawLainJtm);
  const isLainCapped = rawLainJtm > MAX_OTHER_EXTRA_TASK_JTM;
  const recognizedExtraJtm = utamaJtm + recognizedLainJtm;
  const recognizedTotalJtm = teachingJtm + recognizedExtraJtm;

  let jtmComplianceStatus: JtmComplianceStatus = 'NO_DATA';
  if (sanitizedTeaching.length > 0 || sanitizedExtra.length > 0) {
    if (recognizedTotalJtm > MAX_FULL_WORKLOAD_JTM) {
      jtmComplianceStatus = 'OVER_40';
    } else if (recognizedTotalJtm >= MIN_FULL_WORKLOAD_JTM) {
      jtmComplianceStatus = 'MEETS_24';
    } else {
      jtmComplianceStatus = 'UNDER_24';
    }
  }

  const missingTo24Jtm =
    jtmComplianceStatus === 'UNDER_24'
      ? Math.max(0, MIN_FULL_WORKLOAD_JTM - recognizedTotalJtm)
      : 0;

  const warnings: string[] = [];
  if (isLainCapped) {
    warnings.push(
      `Akumulasi Tugas Tambahan Lain tercatat ${rawLainJtm} JTM, namun sesuai Permendikdasmen No. 11/2025 yang diakui maksimal ${MAX_OTHER_EXTRA_TASK_JTM} JTM/minggu.`
    );
  }
  if (utamaJtm > 0 && teachingJtm > 0 && teachingJtm < MIN_TEACHING_WITH_MAIN_EXTRA_JTM) {
    warnings.push(
      `Guru dengan Tugas Tambahan Utama (${utamaJtm} JTM) saat ini memiliki ${teachingJtm} JTM tatap muka (disarankan minimal ${MIN_TEACHING_WITH_MAIN_EXTRA_JTM} JTM tatap muka untuk memenuhi 24 JTM secara linear).`
    );
  }
  if (jtmComplianceStatus === 'OVER_40') {
    warnings.push(
      `Total JTM diakui (${recognizedTotalJtm} JTM/minggu) melampaui batas maksimal standar ${MAX_FULL_WORKLOAD_JTM} JTM/minggu.`
    );
  }

  return {
    sanitizedTeaching,
    sanitizedExtra,
    rombelCount,
    teachingJp: teachingJtm,
    teachingJtm,
    utamaJtm,
    rawLainJtm,
    recognizedLainJtm,
    isLainCapped,
    guruWaliJtm,
    extraTaskJp: recognizedExtraJtm,
    recognizedExtraJtm,
    totalJp: recognizedTotalJtm,
    recognizedTotalJtm,
    jtmComplianceStatus,
    missingTo24Jtm,
    warnings,
  };
}

/**
 * Extracts an editable SK workload draft from Curriculum Master data for a single teacher.
 * Does NOT mutate Curriculum master — returns fresh editable copies for the SK form.
 */
export function extractTeacherCurriculumWorkloadDraft(
  teacherUid: string,
  currMaster?: {
    teachingLoads?: any[];
    homeroomTeachers?: any[];
    piketTeachers?: any[];
  } | null
): {
  teachingAssignments: TeachingAssignmentRow[];
  extraTaskEquivalencies: ExtraTaskEquivalencyRow[];
  homeroomClass: string;
  piketDays: string[];
} {
  const uid = String(teacherUid || '').trim();
  if (!uid || !currMaster) {
    return {
      teachingAssignments: [],
      extraTaskEquivalencies: [],
      homeroomClass: '',
      piketDays: [],
    };
  }

  const teachingAssignments: TeachingAssignmentRow[] = (currMaster.teachingLoads || [])
    .filter((l: any) => String(l?.teacherId || '').trim() === uid && l?.subject && l?.className)
    .map((l: any) => ({
      subject: String(l.subject).trim(),
      className: String(l.className).trim(),
      hours: Math.max(1, Math.round(Number(l.hours || 2))),
    }))
    .sort((a, b) =>
      a.subject !== b.subject
        ? a.subject.localeCompare(b.subject, 'id')
        : a.className.localeCompare(b.className, 'id', { numeric: true })
    );

  const hrMatch = (currMaster.homeroomTeachers || []).find(
    (h: any) => String(h?.teacherId || '').trim() === uid && h?.className
  );
  const homeroomClass = hrMatch ? String(hrMatch.className).trim() : '';

  const piketDaysSet = new Set<string>();
  for (const p of currMaster.piketTeachers || []) {
    if (String(p?.teacherId || '').trim() !== uid) continue;
    const dIdx = Number(p?.dayIndex);
    if (Number.isFinite(dIdx) && dIdx >= 0 && dIdx < PIKET_DAY_NAMES.length) {
      piketDaysSet.add(PIKET_DAY_NAMES[dIdx]);
    }
  }
  const piketDays = Array.from(piketDaysSet);

  const extraTaskEquivalencies: ExtraTaskEquivalencyRow[] = [];
  if (homeroomClass) {
    extraTaskEquivalencies.push({
      taskName: `Wali Kelas ${homeroomClass}`,
      detail: `Pembinaan & Administrasi Kelas ${homeroomClass}`,
      hours: 2,
      category: 'lain_2',
    });
  }

  return {
    teachingAssignments,
    extraTaskEquivalencies,
    homeroomClass,
    piketDays,
  };
}

/**
 * Generates official Permendikdasmen No. 11/2025 Indonesian SK Diktum (`KESATU`, `KEDUA`, `KETIGA`)
 * with exact recognized JTM breakdown, separate Guru Wali workload note, and mandatory correction clause.
 */
export function buildSkWorkloadDecisionText(params: {
  teachingAssignments?: TeachingAssignmentRow[];
  extraTaskEquivalencies?: ExtraTaskEquivalencyRow[];
  homeroomClass?: string;
  piketDays?: string[];
  academicYear?: string;
  semester?: string;
}): string {
  const summary = computeSkWorkloadTotals(params.teachingAssignments, params.extraTaskEquivalencies);
  const {
    sanitizedTeaching,
    sanitizedExtra,
    rombelCount,
    teachingJtm,
    recognizedExtraJtm,
    recognizedTotalJtm,
    isLainCapped,
    guruWaliJtm,
  } = summary;

  const coreExtraRows = sanitizedExtra.filter((r) => r.category !== 'guru_wali');
  const guruWaliRows = sanitizedExtra.filter((r) => r.category === 'guru_wali');

  const extraLabels = coreExtraRows.map((t) =>
    t.hours > 0 ? `${t.taskName} (ekuivalensi ${t.hours} JTM/minggu)` : t.taskName
  );
  if (
    params.homeroomClass &&
    !coreExtraRows.some((t) => t.taskName.toLowerCase().includes('wali kelas'))
  ) {
    extraLabels.push(`Wali Kelas ${params.homeroomClass}`);
  }
  if (params.piketDays && params.piketDays.length > 0) {
    extraLabels.push(`Guru Piket Hari ${params.piketDays.join(', ')}`);
  }

  const rombelPhrase = rombelCount > 0 ? ` pada ${rombelCount} rombongan belajar` : '';
  const capPhrase = isLainCapped
    ? ` (dengan batas pengakuan tugas tambahan lain maksimal ${MAX_OTHER_EXTRA_TASK_JTM} JTM/minggu sesuai ketentuan)`
    : '';
  const guruWaliPhrase =
    guruWaliRows.length > 0
      ? ` Selain itu, yang bersangkutan ditugaskan sebagai ${guruWaliRows.map((g) => g.taskName).join(', ')} (ekuivalen ${guruWaliJtm} JTM dalam perhitungan total beban kerja mingguan 37 jam 30 menit).`
      : '';

  let kesatu = '';
  if (sanitizedTeaching.length > 0 && coreExtraRows.length > 0) {
    kesatu =
      `Menugaskan kepada yang bersangkutan untuk melaksanakan Kegiatan Belajar Mengajar (KBM) tatap muka sebanyak ${teachingJtm} Jam Tatap Muka (JTM) per minggu${rombelPhrase} serta melaksanakan tugas tambahan sebagai ${extraLabels.join(', ')} dengan ekuivalensi diakui sebesar ${recognizedExtraJtm} JTM/minggu${capPhrase}, sehingga total beban kerja yang diakui sebanyak ${recognizedTotalJtm} JTM per minggu sesuai rincian tabel di bawah ini.${guruWaliPhrase}`;
  } else if (sanitizedTeaching.length > 0) {
    kesatu =
      `Menugaskan kepada yang bersangkutan untuk melaksanakan Kegiatan Belajar Mengajar (KBM) tatap muka sebanyak ${teachingJtm} Jam Tatap Muka (JTM) per minggu${rombelPhrase} sesuai rincian tabel di bawah ini` +
      (extraLabels.length > 0 ? `, serta melaksanakan tugas tambahan sebagai ${extraLabels.join(' dan ')}.` : '.') +
      guruWaliPhrase;
  } else if (coreExtraRows.length > 0) {
    kesatu =
      `Menugaskan kepada yang bersangkutan untuk melaksanakan tugas tambahan sebagai ${extraLabels.join(', ')} dengan total ekuivalensi beban kerja diakui sebesar ${recognizedExtraJtm} JTM per minggu${capPhrase} sesuai rincian tabel di bawah ini.${guruWaliPhrase}`;
  } else if (guruWaliRows.length > 0) {
    kesatu = `Menugaskan kepada yang bersangkutan sebagai ${guruWaliRows.map((g) => g.taskName).join(', ')} (ekuivalen ${guruWaliJtm} JTM dalam total beban kerja mingguan 37 jam 30 menit) sesuai rincian tabel di bawah ini.`;
  } else {
    kesatu =
      'Menugaskan kepada yang bersangkutan untuk melaksanakan tugas sebagaimana tercantum pada keputusan ini dengan penuh tanggung jawab.';
  }

  const periodSuffix = [
    params.semester ? `Semester ${params.semester}` : '',
    params.academicYear ? `Tahun Pelajaran ${params.academicYear}` : '',
  ]
    .filter(Boolean)
    .join(' ');

  const kedua = periodSuffix
    ? `Keputusan ini berlaku selama ${periodSuffix} sejak tanggal ditetapkan, dan seluruh pelaksanaan tugas wajib dilaporkan secara berkala kepada Kepala Sekolah.`
    : 'Keputusan ini berlaku sejak tanggal ditetapkan dan wajib dilaksanakan dengan penuh tanggung jawab serta dilaporkan kepada Kepala Sekolah.';

  const ketiga =
    'Apabila di kemudian hari terdapat kekeliruan dalam keputusan ini, akan diadakan perbaikan sebagaimana mestinya.';

  return `KESATU : ${kesatu}\nKEDUA : ${kedua}\nKETIGA : ${ketiga}`;
}
