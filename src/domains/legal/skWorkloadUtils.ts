import type { ExtraTaskEquivalencyRow, TeachingAssignmentRow } from './legalDocumentTypes';

/**
 * Pure Helpers for Official SK Pembagian Tugas Mengajar & Ekuivalensi Tugas Tambahan
 * (Aligned with Permendikdasmen No. 11 Tahun 2025 tentang Pemenuhan Beban Kerja Guru).
 *
 * Shared between Generate Massal SK Mengajar, Buat Surat Tugas / SK Custom Editor,
 * Preview Modal, and A4 PDF Exporter.
 */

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

export interface ExtraTaskPreset {
  id: string;
  label: string;
  taskName: string;
  detail: string;
  defaultHours: number;
}

export const EXTRA_TASK_EQUIVALENCY_PRESETS: ExtraTaskPreset[] = [
  {
    id: 'ka_lab',
    label: 'Ka. Lab (12 JP)',
    taskName: 'Kepala Laboratorium',
    detail: 'Pengelolaan & Layanan Laboratorium Sekolah',
    defaultHours: 12,
  },
  {
    id: 'waka',
    label: 'Waka (12 JP)',
    taskName: 'Wakil Kepala Sekolah',
    detail: 'Membantu Pimpinan Bidang Kurikulum / Kesiswaan / Sarpras / Humas',
    defaultHours: 12,
  },
  {
    id: 'ka_perpus',
    label: 'Ka. Perpus (12 JP)',
    taskName: 'Kepala Perpustakaan',
    detail: 'Pengelolaan & Layanan Perpustakaan Sekolah',
    defaultHours: 12,
  },
  {
    id: 'ka_bengkel',
    label: 'Ka. Bengkel/Unit (12 JP)',
    taskName: 'Kepala Bengkel / Unit Produksi',
    detail: 'Pengelolaan Bengkel / Ruang Praktik',
    defaultHours: 12,
  },
  {
    id: 'wali_kelas',
    label: 'Wali Kelas (2 JP)',
    taskName: 'Wali Kelas',
    detail: 'Pembinaan & Administrasi Kelas',
    defaultHours: 2,
  },
  {
    id: 'pembina_osis',
    label: 'Pembina OSIS/Ekskul (2 JP)',
    taskName: 'Pembina OSIS / Ekstrakurikuler',
    detail: 'Pembinaan Kesiswaan & Ekstrakurikuler',
    defaultHours: 2,
  },
  {
    id: 'koord_p5',
    label: 'Koord. Kokurikuler (2 JP)',
    taskName: 'Koordinator Kokurikuler / P5',
    detail: 'Koordinasi Projek Penguatan Profil Pelajar',
    defaultHours: 2,
  },
];

const PIKET_DAY_NAMES = ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];

/**
 * Sanitizes and sums teaching assignments + extra task equivalencies (JP/week).
 */
export function computeSkWorkloadTotals(
  teachingAssignments?: TeachingAssignmentRow[],
  extraTaskEquivalencies?: ExtraTaskEquivalencyRow[]
): {
  sanitizedTeaching: TeachingAssignmentRow[];
  sanitizedExtra: ExtraTaskEquivalencyRow[];
  teachingJp: number;
  extraTaskJp: number;
  totalJp: number;
} {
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
    }))
    .filter((r) => r.taskName.length > 0 || r.hours > 0);

  const teachingJp = sanitizedTeaching.reduce((s, r) => s + r.hours, 0);
  const extraTaskJp = sanitizedExtra.reduce((s, r) => s + r.hours, 0);

  return {
    sanitizedTeaching,
    sanitizedExtra,
    teachingJp,
    extraTaskJp,
    totalJp: teachingJp + extraTaskJp,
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
 * Generates clean formal Indonesian SK decision text matching Generate Massal SK Mengajar,
 * automatically reflecting teaching JP + extra task equivalency JP totals.
 */
export function buildSkWorkloadDecisionText(params: {
  teachingAssignments?: TeachingAssignmentRow[];
  extraTaskEquivalencies?: ExtraTaskEquivalencyRow[];
  homeroomClass?: string;
  piketDays?: string[];
}): string {
  const { sanitizedTeaching, sanitizedExtra, teachingJp, extraTaskJp, totalJp } =
    computeSkWorkloadTotals(params.teachingAssignments, params.extraTaskEquivalencies);

  const extraLabels = sanitizedExtra.map((t) =>
    t.hours > 0 ? `${t.taskName} (ekuivalensi ${t.hours} JP/minggu)` : t.taskName
  );
  if (params.homeroomClass && !sanitizedExtra.some((t) => t.taskName.toLowerCase().includes('wali kelas'))) {
    extraLabels.push(`Wali Kelas ${params.homeroomClass}`);
  }
  if (params.piketDays && params.piketDays.length > 0) {
    extraLabels.push(`Guru Piket Hari ${params.piketDays.join(', ')}`);
  }

  const parts: string[] = [];
  if (sanitizedTeaching.length > 0 && sanitizedExtra.length > 0) {
    parts.push(
      `Menugaskan kepada yang bersangkutan untuk melaksanakan Kegiatan Belajar Mengajar (KBM) tatap muka sebanyak ${teachingJp} Jam Pelajaran (JP) per minggu serta melaksanakan tugas tambahan sebagai ${extraLabels.join(', ')} sehingga total beban kerja yang diakui sebanyak ${totalJp} JP per minggu sesuai rincian terlampir.`
    );
  } else if (sanitizedTeaching.length > 0) {
    parts.push(
      `Menugaskan kepada yang bersangkutan untuk melaksanakan proses Kegiatan Belajar Mengajar (KBM) sebanyak ${teachingJp} Jam Pelajaran (JP) per minggu sesuai rincian beban ajar terlampir` +
        (extraLabels.length > 0 ? `, serta melaksanakan tugas tambahan sebagai ${extraLabels.join(' dan ')}.` : '.')
    );
  } else if (sanitizedExtra.length > 0) {
    parts.push(
      `Menugaskan kepada yang bersangkutan untuk melaksanakan tugas tambahan sebagai ${extraLabels.join(', ')} dengan total ekuivalensi beban kerja sebesar ${extraTaskJp} Jam Pelajaran (JP) per minggu sesuai rincian terlampir.`
    );
  } else {
    parts.push(
      'Menugaskan kepada yang bersangkutan untuk melaksanakan tugas sebagaimana tercantum pada keputusan ini dengan penuh tanggung jawab.'
    );
  }

  parts.push('Keputusan ini berlaku sejak tanggal ditetapkan dan wajib dilaksanakan dengan penuh tanggung jawab.');
  return parts.join(' ');
}
