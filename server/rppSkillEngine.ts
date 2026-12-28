import {
  EIGHT_GRADUATE_PROFILE_DIMENSIONS,
  SOLO_TAXONOMY_LEVELS,
  KKTP_RUBRIC_CRITERIA,
} from './curriculumKnowledgeBase';
import {
  deepSanitizeScienceObject,
  auditDocumentFormulas,
} from './scienceTextSanitizer';
import {
  PPA2025_OFFICIAL_CORE_RULES,
  PPA2025_PEDAGOGICAL_MODELS,
  PedagogicalModelId,
  SubjectDisciplineProfile,
  buildModelStageMappingBlock,
  buildStemFormattingV2Rule,
  resolveSubjectDiscipline,
} from './ppa2025RuleBase';
import {
  buildRppInnovationPromptBlock,
  formatRppModelWithInnovationLabel,
  type RppPedagogicalInnovation,
} from '../src/domains/academic/rppInnovationUtils';

export type { PedagogicalModelId, SubjectDisciplineProfile, RppPedagogicalInnovation };
export { PPA2025_PEDAGOGICAL_MODELS, resolveSubjectDiscipline };

/**
 * EduOS RPP Specialist Skill Engine (pedagogy_rule_engine v1.2-complete)
 *
 * Strictly grounded in:
 * - Gaya Sekolah Default: GASING × Brain-Based Learning (BBL) × Deep Learning v1.2-complete
 *   (Phase Calibration A–F, Global Guardrails BBL_01/BBL_02/GASING_01/SYNC_01, 15/25/20/15/25% Execution Stages,
 *   Non-Grading Formative Checklist, 4-Level Analytic Summative Rubric, DIFF_SUPPORT & DIFF_ENRICHMENT,
 *   Template Adapter with formal Bagian A–E sync rendering)
 * - Panduan Pembelajaran dan Asesmen (PPA) BSKAP Edisi Revisi Ke-3, Juli 2025 (4 Blok RPM, Backward Design, SOLO, Rubrik KKTP 4 Skala)
 * - Permendikdasmen No. 10 & No. 13 Tahun 2025 (8 Dimensi Profil Lulusan & Deep Learning)
 * - Keputusan Kepala BSKAP No. 046/H/KR/2025 (Selective Verbatim CP per mapel & fase)
 */

export type RppFormatMode = 'rpm_deep_learning' | 'rpp_ringkas';
export type PedagogicalStyleId = 'gasing_bbl_dl' | 'ppa_standard';
export type ClassroomFacilityMode = 'offline_papan' | 'proyektor_digital' | 'lab_praktik';
export type DifferentiationMode = 'heterogen_3_level' | 'reguler';

export type RppSyncId =
  | 'STAGE_1_GATE'
  | 'STAGE_2_CONCRETE'
  | 'STAGE_3_ABSTRACT'
  | 'STAGE_4_REFLEX'
  | 'STAGE_5_TRANSFER';

export interface PhaseCalibrationProfile {
  band: 'fase_A_to_C' | 'fase_D' | 'fase_E_to_F';
  label: string;
  mencongakMode: string;
  concreteType: string;
}

/**
 * Section 1 — Phase Calibration (v1.2-complete)
 * Prevents SD-style arithmetic drills from leaking into SMA (Fase E–F) lessons.
 */
export function resolvePhaseCalibration(phase: string): PhaseCalibrationProfile {
  const p = String(phase || '').trim().toUpperCase();
  if (p === 'A' || p === 'B' || p === 'C') {
    return {
      band: 'fase_A_to_C',
      label: `Fase ${p} (SD/MI)`,
      mencongakMode: 'Aritmetika Dasar',
      concreteType: 'Benda nyata, jari, kartu, dan permainan fisik',
    };
  }
  if (p === 'D') {
    return {
      band: 'fase_D',
      label: 'Fase D (SMP/MTs)',
      mencongakMode: 'Transisi Aljabar dan Pola',
      concreteType: 'Eksperimen sederhana, model visual, dan simulasi kelas',
    };
  }
  return {
    band: 'fase_E_to_F',
    label: `Fase ${p || 'E'} (SMA/MA/SMK)`,
    mencongakMode: 'Rapid Intuition dan Estimasi',
    concreteType: 'Studi kasus relevan (finansial, media sosial, teknologi) dan simulasi data',
  };
}

export const CANONICAL_SYNC_STAGES: Array<{
  syncId: RppSyncId;
  bagianKode: 'Bagian A' | 'Bagian B' | 'Bagian C' | 'Bagian D' | 'Bagian E';
  displayLabelRpp: string;
  displayLabelLkpd: string;
  tahap: RppStageItem['tahap'];
  namaFaseGasing: string;
  aturanPenilaian: string;
  defaultRatioGasing: number;
  defaultRatioPpa: number;
  defaultPrinsip: string[];
  defaultSolo: string;
}> = [
  {
    syncId: 'STAGE_1_GATE',
    bagianKode: 'Bagian A',
    displayLabelRpp: 'Sinkron LKPD: Bagian A',
    displayLabelLkpd: 'Bagian A: Pemanasan Cepat',
    tahap: 'Pendahuluan',
    namaFaseGasing: 'Hook & Cek Titik Kritis (GASING Titik Kritis • BBL Safe Space)',
    aturanPenilaian: 'Formatif (Non-Grading — bebas skor rapor untuk keamanan psikologis)',
    defaultRatioGasing: 0.15,
    defaultRatioPpa: 0.12,
    defaultPrinsip: ['Berkesadaran', 'Menggembirakan'],
    defaultSolo: 'Unistruktural',
  },
  {
    syncId: 'STAGE_2_CONCRETE',
    bagianKode: 'Bagian B',
    displayLabelRpp: 'Sinkron LKPD: Bagian B',
    displayLabelLkpd: 'Bagian B: Eksplorasi Konkret',
    tahap: 'Memahami',
    namaFaseGasing: 'Eksplorasi Konkret & Observasi Pola',
    aturanPenilaian: 'Formatif (Non-Grading — observasi pola + Kotak Bantuan)',
    defaultRatioGasing: 0.25,
    defaultRatioPpa: 0.28,
    defaultPrinsip: ['Berkesadaran', 'Bermakna'],
    defaultSolo: 'Multistruktural',
  },
  {
    syncId: 'STAGE_3_ABSTRACT',
    bagianKode: 'Bagian C',
    displayLabelRpp: 'Sinkron LKPD: Bagian C',
    displayLabelLkpd: 'Bagian C: Temukan Polanya',
    tahap: 'Mengaplikasi',
    namaFaseGasing: 'Penemuan Pola & Abstraksi Konsep',
    aturanPenilaian: 'Formatif (Non-Grading — abstraksi konsep & kaidah formal)',
    defaultRatioGasing: 0.20,
    defaultRatioPpa: 0.35,
    defaultPrinsip: ['Bermakna', 'Berkesadaran'],
    defaultSolo: 'Relasional',
  },
  {
    syncId: 'STAGE_4_REFLEX',
    bagianKode: 'Bagian D',
    displayLabelRpp: 'Sinkron LKPD: Bagian D',
    displayLabelLkpd: 'Bagian D: Tantangan 60 Detik',
    tahap: 'Merefleksi',
    namaFaseGasing: 'Latihan Cepat (Rapid Intuition) & Cek Mandiri',
    aturanPenilaian: 'Formatif (Non-Grading — latihan cepat spontan + Cek Mandiri)',
    defaultRatioGasing: 0.15,
    defaultRatioPpa: 0.15,
    defaultPrinsip: ['Berkesadaran', 'Menggembirakan'],
    defaultSolo: 'Relasional',
  },
  {
    syncId: 'STAGE_5_TRANSFER',
    bagianKode: 'Bagian E',
    displayLabelRpp: 'Sinkron LKPD: Bagian E',
    displayLabelLkpd: 'Bagian E: Misi Dunia Nyata',
    tahap: 'Penutup',
    namaFaseGasing: 'Aplikasi Mendalam (Misi Dunia Nyata) & Refleksi 1 Kalimat',
    aturanPenilaian: 'Sumatif (Grading — Rubrik Analitik 4 Level + Tantangan Level Bos)',
    defaultRatioGasing: 0.25,
    defaultRatioPpa: 0.10,
    defaultPrinsip: ['Bermakna', 'Berkesadaran'],
    defaultSolo: 'Abstrak yang Diperluas',
  },
];

export function getFriendlyRppSyncLabel(syncId?: RppSyncId): string {
  const found = CANONICAL_SYNC_STAGES.find((c) => c.syncId === syncId);
  return found ? found.displayLabelRpp : '';
}

export function getFriendlyBagianKode(syncId?: RppSyncId): string {
  const found = CANONICAL_SYNC_STAGES.find((c) => c.syncId === syncId);
  return found ? found.bagianKode : '';
}

export interface RppStageItem {
  tahap: 'Pendahuluan' | 'Memahami' | 'Mengaplikasi' | 'Merefleksi' | 'Penutup';
  syncId?: RppSyncId;
  syncLabel?: string;
  namaFaseGasing?: string;
  aturanPenilaian?: string;
  prinsip: string[];
  levelSolo: string;
  durasiMenit: number;
  aktivitasGuru: string[];
  aktivitasMurid: string[];
}

export interface RppObservasiFormatifRow {
  stageId: 'STAGE_1_GATE' | 'STAGE_2_CONCRETE' | 'STAGE_3_ABSTRACT' | 'STAGE_4_REFLEX';
  bagianLabel?: string;
  indikator: string;
  belumMuncul: string;
  mulaiMuncul: string;
  konsisten: string;
}

export interface RppKktpRow {
  aspek: string;
  baruMemulai: string;
  berkembang: string;
  cakap: string;
  mahir: string;
}

export interface RppValidationCheckItem {
  label: string;
  passed: boolean;
  note?: string;
}

export interface RppMeetingStepItem {
  tahap: 'Pendahuluan' | 'Inti' | 'Penutup';
  durasiMenit: number;
  aktivitasGuru: string[];
  aktivitasMurid: string[];
}

export interface RppMeetingSession {
  pertemuanKe: number;
  judulSesi: string;
  fokusKedalaman: string;
  targetSolo: string;
  bagianSinkronLkpd: string;
  durasiMenit: number;
  langkahPembelajaran: RppMeetingStepItem[];
}

export interface MultiMeetingProgressionBlueprint {
  pertemuanKe: number;
  judulSesi: string;
  fokusKedalaman: string;
  targetSolo: string;
  bagianSinkronLkpd: string;
}

/**
 * Deterministically builds a cognitive-depth progression (SOLO Taxonomy + Bagian A–E)
 * when a single RPP / Modul Ajar spans multiple meetings (e.g. Pertemuan 1 s.d. 3 = 6 JP).
 */
export function buildMultiMeetingProgressionPlan(
  startMeeting: number,
  meetingCount: number
): MultiMeetingProgressionBlueprint[] {
  const safeStart = Math.max(1, Math.round(startMeeting || 1));
  const safeCount = Math.max(1, Math.min(6, Math.round(meetingCount || 1)));
  if (safeCount === 1) {
    return [
      {
        pertemuanKe: safeStart,
        judulSesi: `Pertemuan Ke-${safeStart}: Siklus Utuh Pembelajaran Mendalam`,
        fokusKedalaman: 'Konstruksi konsep konkret, abstraksi formal, kelancaran intuisi, hingga transfer nyata',
        targetSolo: 'Unistruktural → Relasional → Abstrak yang Diperluas',
        bagianSinkronLkpd: 'Bagian A s.d. Bagian E',
      },
    ];
  }

  if (safeCount === 2) {
    return [
      {
        pertemuanKe: safeStart,
        judulSesi: `Pertemuan Ke-${safeStart}: Fondasi, Eksplorasi Konkret & Abstraksi Konsep`,
        fokusKedalaman: 'Membangun prasyarat aman, menemukan pola konkret, dan merumuskan konsep/kaidah inti',
        targetSolo: 'Unistruktural → Multistruktural → Relasional Awal',
        bagianSinkronLkpd: 'Bagian A, Bagian B & Bagian C',
      },
      {
        pertemuanKe: safeStart + 1,
        judulSesi: `Pertemuan Ke-${safeStart + 1}: Penguatan Intuisi, Transfer Mendalam & Sumatif`,
        fokusKedalaman: 'Melatih kelancaran konsep cepat, memecahkan Misi Dunia Nyata, dan refleksi metakognitif',
        targetSolo: 'Relasional → Abstrak yang Diperluas',
        bagianSinkronLkpd: 'Bagian D & Bagian E (Sumatif)',
      },
    ];
  }

  if (safeCount === 3) {
    return [
      {
        pertemuanKe: safeStart,
        judulSesi: `Pertemuan Ke-${safeStart}: Fondasi Prasyarat & Eksplorasi Konkret`,
        fokusKedalaman: 'Mengecek titik kritis prasyarat, mengeksplorasi fenomena/simulasi konkret, dan mengenali pola dasar',
        targetSolo: 'Unistruktural → Multistruktural',
        bagianSinkronLkpd: 'Bagian A & Bagian B',
      },
      {
        pertemuanKe: safeStart + 1,
        judulSesi: `Pertemuan Ke-${safeStart + 1}: Abstraksi Formal, Pendalaman Konsep & Intuisi Cepat`,
        fokusKedalaman: 'Memformalkan konsep/rumus/mekanisme, membandingkan variasi kasus, dan melatih respons cepat',
        targetSolo: 'Relasional',
        bagianSinkronLkpd: 'Bagian C & Bagian D',
      },
      {
        pertemuanKe: safeStart + 2,
        judulSesi: `Pertemuan Ke-${safeStart + 2}: Integrasi Bab, Misi Dunia Nyata & Refleksi Metakognitif`,
        fokusKedalaman: 'Mentransfer konsep ke studi kasus dunia nyata, menyusun argumen bukti, dan refleksi regulasi diri',
        targetSolo: 'Abstrak yang Diperluas',
        bagianSinkronLkpd: 'Bagian E (Sumatif)',
      },
    ];
  }

  // 4 to 6 meetings
  const plan: MultiMeetingProgressionBlueprint[] = [];
  for (let i = 0; i < safeCount; i++) {
    const pKe = safeStart + i;
    if (i === 0) {
      plan.push({
        pertemuanKe: pKe,
        judulSesi: `Pertemuan Ke-${pKe}: Fondasi Prasyarat & Eksplorasi Konkret`,
        fokusKedalaman: 'Cek titik kritis prasyarat dan eksplorasi fenomena/data konkret untuk menemukan pola awal',
        targetSolo: 'Unistruktural → Multistruktural',
        bagianSinkronLkpd: 'Bagian A & Bagian B',
      });
    } else if (i === 1) {
      plan.push({
        pertemuanKe: pKe,
        judulSesi: `Pertemuan Ke-${pKe}: Penemuan Pola & Abstraksi Konsep Inti`,
        fokusKedalaman: 'Merumuskan konsep, istilah teknis, atau rumus formal dari pola konkret serta latihan terbimbing',
        targetSolo: 'Multistruktural → Relasional',
        bagianSinkronLkpd: 'Bagian C',
      });
    } else if (i < safeCount - 1) {
      plan.push({
        pertemuanKe: pKe,
        judulSesi: `Pertemuan Ke-${pKe}: Pendalaman Relasional, Variasi Konteks & Kelancaran`,
        fokusKedalaman: 'Mengaitkan antarkonsep pada konteks lebih kompleks dan melatih intuisi cepat + Cek Mandiri',
        targetSolo: 'Relasional',
        bagianSinkronLkpd: i === safeCount - 2 ? 'Bagian C Lanjutan & Bagian D' : 'Bagian C Lanjutan',
      });
    } else {
      plan.push({
        pertemuanKe: pKe,
        judulSesi: `Pertemuan Ke-${pKe}: Integrasi Bab, Misi Dunia Nyata & Asesmen Sumatif`,
        fokusKedalaman: 'Transfer konsep ke studi kasus autentik lintas konteks, Tantangan Level Bos, dan Refleksi 1 Kalimat',
        targetSolo: 'Abstrak yang Diperluas',
        bagianSinkronLkpd: 'Bagian E (Sumatif)',
      });
    }
  }
  return plan;
}

function normalizeMeetingSteps(rawSteps: any[], minutesPerMeeting: number): RppMeetingStepItem[] {
  const safeMin = Math.max(30, Math.round(minutesPerMeeting || 90));
  const canonical: Array<{ tahap: RppMeetingStepItem['tahap']; ratio: number; defGuru: string; defMurid: string }> = [
    {
      tahap: 'Pendahuluan',
      ratio: 0.15,
      defGuru: 'Membuka sesi dengan suasana aman, apersepsi pengait, dan menyampaikan fokus kedalaman pertemuan ini.',
      defMurid: 'Menyimak tujuan sesi dan merespons pertanyaan pengait secara aktif.',
    },
    {
      tahap: 'Inti',
      ratio: 0.70,
      defGuru: 'Memandu eksplorasi, diskusi, scaffolding langkah mikro, dan umpan balik formatif sesuai fokus pertemuan.',
      defMurid: 'Mengerjakan ruang kerja LKPD yang sesuai pertemuan ini, berdiskusi kelompok, dan menyajikan temuan.',
    },
    {
      tahap: 'Penutup',
      ratio: 0.15,
      defGuru: 'Memfasilitasi simpulan sementara/refleksi singkat dan menyampaikan jembatan menuju pertemuan berikutnya.',
      defMurid: 'Menyimpulkan pemahaman sesi ini dan mencatat hal yang masih ingin diperdalam.',
    },
  ];

  const byTahap = new Map<string, any>();
  if (Array.isArray(rawSteps)) {
    for (const s of rawSteps) {
      const k = String(s?.tahap || '').toLowerCase();
      if (k.includes('pendahuluan') || k.includes('awal')) byTahap.set('Pendahuluan', s);
      else if (k.includes('inti') || k.includes('eksplorasi') || k.includes('aplikasi')) byTahap.set('Inti', s);
      else if (k.includes('penutup') || k.includes('akhir') || k.includes('refleksi')) byTahap.set('Penutup', s);
    }
  }

  const steps: RppMeetingStepItem[] = canonical.map((c, idx) => {
    const src = byTahap.get(c.tahap) || (Array.isArray(rawSteps) ? rawSteps[idx] : undefined);
    const rawDur = Number(src?.durasiMenit || 0);
    const guru = Array.isArray(src?.aktivitasGuru)
      ? src.aktivitasGuru.map(String).filter(Boolean)
      : src?.aktivitasGuru
        ? [String(src.aktivitasGuru)]
        : [c.defGuru];
    const murid = Array.isArray(src?.aktivitasMurid)
      ? src.aktivitasMurid.map(String).filter(Boolean)
      : src?.aktivitasMurid
        ? [String(src.aktivitasMurid)]
        : [c.defMurid];
    return {
      tahap: c.tahap,
      durasiMenit: Number.isFinite(rawDur) && rawDur >= 5 ? Math.round(rawDur) : Math.max(5, Math.round(safeMin * c.ratio)),
      aktivitasGuru: guru.length > 0 ? guru : [c.defGuru],
      aktivitasMurid: murid.length > 0 ? murid : [c.defMurid],
    };
  });

  const sum = steps.reduce((acc, s) => acc + s.durasiMenit, 0);
  if (sum !== safeMin && sum > 0) {
    const scaled = steps.map((s) => ({
      ...s,
      durasiMenit: Math.max(5, Math.round((s.durasiMenit / sum) * safeMin)),
    }));
    const diff = safeMin - scaled.reduce((acc, s) => acc + s.durasiMenit, 0);
    scaled[1].durasiMenit = Math.max(5, scaled[1].durasiMenit + diff);
    return scaled;
  }
  return steps;
}

export function normalizeMultiMeetingSessions(
  rawSessions: any[],
  startMeeting: number,
  meetingCount: number,
  minutesPerMeeting: number
): RppMeetingSession[] {
  const blueprint = buildMultiMeetingProgressionPlan(startMeeting, meetingCount);
  const safeMin = Math.max(30, Math.round(minutesPerMeeting || 90));
  const byNumber = new Map<number, any>();
  if (Array.isArray(rawSessions)) {
    for (const s of rawSessions) {
      const n = Number(s?.pertemuanKe || 0);
      if (n > 0) byNumber.set(n, s);
    }
  }
  return blueprint.map((bp, idx) => {
    const src = byNumber.get(bp.pertemuanKe) || (Array.isArray(rawSessions) ? rawSessions[idx] : undefined);
    return {
      pertemuanKe: bp.pertemuanKe,
      judulSesi: String(src?.judulSesi || bp.judulSesi),
      fokusKedalaman: String(src?.fokusKedalaman || bp.fokusKedalaman),
      targetSolo: String(src?.targetSolo || bp.targetSolo),
      bagianSinkronLkpd: String(src?.bagianSinkronLkpd || bp.bagianSinkronLkpd),
      durasiMenit: safeMin,
      langkahPembelajaran: normalizeMeetingSteps(src?.langkahPembelajaran, safeMin),
    };
  });
}

export interface StructuredRppDocument {
  judulRpp: string;
  format: RppFormatMode;
  pedagogicalStyle?: PedagogicalStyleId;
  pedagogicalModelId?: PedagogicalModelId;
  pedagogicalInnovation?: RppPedagogicalInnovation;
  phaseCalibration?: PhaseCalibrationProfile;
  identitas: {
    satuanPendidikan: string;
    mataPelajaran: string;
    fase: string;
    kelas: string;
    semester: string;
    tahunPelajaran: string;
    pertemuanKe: number;
    pertemuanAkhir?: number;
    jumlahPertemuan?: number;
    jpPerPertemuan?: number;
    alokasiWaktuLabel: string;
    totalMenit: number;
    jpCount: number;
    namaGuru: string;
    kepalaSekolah: string;
    modelPembelajaranLabel: string;
  };
  identifikasi: {
    kesiapanMurid: string;
    asesmenAwal: string;
    tindakLanjutSiap: string;
    tindakLanjutBelumSiap: string;
    karakteristikMateri: string;
    dimensiProfilLulusan: string[];
  };
  desainPembelajaran: {
    capaianPembelajaran: string;
    tujuanPembelajaran: string[];
    pemahamanBermakna: string;
    pertanyaanPemantik: string[];
    praktikPedagogis: string;
    kemitraanPembelajaran: string;
    lingkunganPembelajaran: string;
    pemanfaatanDigital: string;
  };
  pengalamanBelajar: RppStageItem[];
  pertemuanSesi?: RppMeetingSession[];
  diferensiasi: {
    perluBimbingan: string;
    cukup: string;
    mahir: string;
  };
  observasiFormatif?: RppObservasiFormatifRow[];
  asesmen: {
    assessmentAsLearning: string;
    assessmentForLearning: string;
    assessmentOfLearning: string;
    contohSoalAtauTugas: string[];
    rubrikKktp: RppKktpRow[];
  };
  remedialPengayaan: {
    remedial: string;
    pengayaan: string;
  };
  validationChecklist?: RppValidationCheckItem[];
  referensiRegulasi: string[];
}

export const PEDAGOGICAL_STYLE_LABELS: Record<PedagogicalStyleId, string> = {
  gasing_bbl_dl: 'GASING × BBL × Deep Learning v1.2 (Standar Sekolah)',
  ppa_standard: 'RPM Standar PPA BSKAP 2025',
};

export const PEDAGOGICAL_MODEL_SKILLS: Record<
  PedagogicalModelId,
  { label: string; syntaxGuide: string }
> = Object.fromEntries(
  Object.entries(PPA2025_PEDAGOGICAL_MODELS).map(([k, spec]) => [
    k,
    { label: spec.label, syntaxGuide: spec.syntaxGuide },
  ])
) as Record<PedagogicalModelId, { label: string; syntaxGuide: string }>;

export const CLASSROOM_FACILITY_GUIDES: Record<ClassroomFacilityMode, string> = {
  offline_papan:
    'Sarana kelas luring sederhana (papan tulis, buku paket/cetak, lembar kertas diskusi). Hindari aktivitas yang mewajibkan proyektor atau internet; pemanfaatan digital cukup opsional sebagai pengayaan di rumah.',
  proyektor_digital:
    'Kelas dilengkapi proyektor/layar & akses media digital. Manfaatkan tayangan simulasi/video singkat, kuis formatif digital, atau Buku Digital Interaktif EduOS.',
  lab_praktik:
    'Menggunakan laboratorium / ruang praktik atau perangkat murid (HP/laptop). Rancang lembar kerja eksperimen/simulasi interaktif langsung di kelas.',
};

// Includes abbreviated school codes like "MAT WAJIB", "MAT. LANJUT", plus Biologi, Fisika, Kimia, IPA
const SCIENCE_SUBJECT_REGEX =
  /(\bmat\b|matematika|mtk|fisika|kimia|biologi|ipa|kalkulus|statistika)/i;

export function isScienceFormulaSubject(subject: string): boolean {
  return SCIENCE_SUBJECT_REGEX.test(String(subject || ''));
}

export const INDONESIAN_EYD_GRAMMAR_RULE = `ATURAN TATA BAHASA INDONESIA BAKU (WAJIB — EYD V / PUEBI):
1. Seluruh teks keluaran WAJIB menggunakan Bahasa Indonesia yang baik, benar, baku sesuai KBBI dan EYD Edisi V (PUEBI).
2. Gunakan struktur kalimat efektif (SPOK jelas), ejaan baku (mis. "menganalisis" bukan "menganalisa", "praktik" bukan "praktek", "aktivitas" bukan "aktifitas", "mengubah" bukan "merubah", "sistematis" bukan "sistimatis", "hipotesis" bukan "hipotesa", "diagnosis" bukan "diagnosa", "memengaruhi" bukan "mempengaruhi").
3. Gunakan tanda baca yang tepat (titik, koma, titik dua, tanda hubung), tanpa singkatan non-baku (hindari "yg", "dg", "utk", "dll." di tengah kalimat utama), tanpa salah ketik (typo), dan hindari campur kode bahasa Inggris yang tidak perlu kecuali istilah pedagogi/teknis resmi yang dicetak wajar.`;

export function buildScienceNotationRule(subject: string): string {
  return buildStemFormattingV2Rule(subject);
}

/**
 * Deterministic Minute-Budget Validator:
 * Guarantees all 5 stages exist in canonical order, carry proper Sync IDs + friendly Bagian A–E labels,
 * and sum EXACTLY to `targetMinutes` (default v1.2-complete ratios: 15% / 25% / 20% / 15% / 25%).
 */
export function normalizeRppTimeline(
  rawStages: any[],
  targetMinutes: number,
  style: PedagogicalStyleId = 'gasing_bbl_dl'
): RppStageItem[] {
  const safeTarget = Math.max(30, Math.round(Number(targetMinutes) || 90));

  const byStage = new Map<string, any>();
  const bySyncId = new Map<string, any>();

  if (Array.isArray(rawStages)) {
    for (const st of rawStages) {
      const syncKey = String(st?.syncId || '').trim().toUpperCase();
      if (syncKey) bySyncId.set(syncKey, st);

      const key = String(st?.tahap || '').trim().toLowerCase();
      if (key.includes('pendahuluan') || key.includes('awal') || key.includes('gate') || key.includes('stage_1')) {
        byStage.set('Pendahuluan', st);
      } else if (key.includes('memahami') || key.includes('konkret') || key.includes('concrete') || key.includes('stage_2')) {
        byStage.set('Memahami', st);
      } else if (key.includes('mengaplikasi') || key.includes('aplikasi') || key.includes('abstrak') || key.includes('abstract') || key.includes('stage_3')) {
        byStage.set('Mengaplikasi', st);
      } else if (key.includes('merefleksi') || key.includes('refleksi') || key.includes('reflex') || key.includes('mencongak') || key.includes('stage_4')) {
        byStage.set('Merefleksi', st);
      } else if (key.includes('penutup') || key.includes('akhir') || key.includes('transfer') || key.includes('stage_5')) {
        byStage.set('Penutup', st);
      }
    }
  }

  const normalized: RppStageItem[] = CANONICAL_SYNC_STAGES.map((c) => {
    const src = bySyncId.get(c.syncId) || byStage.get(c.tahap);
    const rawMin = Number(src?.durasiMenit || 0);
    const ratio = style === 'gasing_bbl_dl' ? c.defaultRatioGasing : c.defaultRatioPpa;
    const prinsipArr = Array.isArray(src?.prinsip)
      ? src.prinsip.map(String).filter(Boolean)
      : c.defaultPrinsip;
    const guruArr = Array.isArray(src?.aktivitasGuru)
      ? src.aktivitasGuru.map(String).filter(Boolean)
      : src?.aktivitasGuru
        ? [String(src.aktivitasGuru)]
        : ['Memfasilitasi kegiatan belajar sesuai tahap ini secara aktif, sistematis, dan terarah.'];
    const muridArr = Array.isArray(src?.aktivitasMurid)
      ? src.aktivitasMurid.map(String).filter(Boolean)
      : src?.aktivitasMurid
        ? [String(src.aktivitasMurid)]
        : ['Berpartisipasi aktif mengeksplorasi, berdiskusi, dan menyampaikan hasil pemikiran secara runtut.'];

    return {
      tahap: c.tahap,
      syncId: c.syncId,
      syncLabel: style === 'gasing_bbl_dl' ? c.displayLabelRpp : undefined,
      namaFaseGasing:
        style === 'gasing_bbl_dl'
          ? String(src?.namaFaseGasing || c.namaFaseGasing)
          : src?.namaFaseGasing
            ? String(src.namaFaseGasing)
            : undefined,
      aturanPenilaian:
        style === 'gasing_bbl_dl'
          ? String(src?.aturanPenilaian || c.aturanPenilaian)
          : src?.aturanPenilaian
            ? String(src.aturanPenilaian)
            : undefined,
      prinsip: prinsipArr.length > 0 ? prinsipArr : c.defaultPrinsip,
      levelSolo: String(src?.levelSolo || c.defaultSolo),
      durasiMenit:
        Number.isFinite(rawMin) && rawMin >= 5
          ? Math.round(rawMin)
          : Math.max(5, Math.round(safeTarget * ratio)),
      aktivitasGuru: guruArr,
      aktivitasMurid: muridArr,
    };
  });

  // Scale proportionally if sum != targetMinutes, then absorb rounding delta on Memahami (index 1) or Mengaplikasi (index 2)
  const currentSum = normalized.reduce((acc, s) => acc + s.durasiMenit, 0);
  if (currentSum !== safeTarget && currentSum > 0) {
    const scaled = normalized.map((s) => ({
      ...s,
      durasiMenit: Math.max(5, Math.round((s.durasiMenit / currentSum) * safeTarget)),
    }));
    const newSum = scaled.reduce((acc, s) => acc + s.durasiMenit, 0);
    const diff = safeTarget - newSum;
    if (scaled[2].durasiMenit + diff >= 5) {
      scaled[2].durasiMenit += diff;
    } else {
      scaled[1].durasiMenit = Math.max(5, scaled[1].durasiMenit + diff);
    }
    return scaled;
  }

  return normalized;
}

export interface BuildRppPromptInput {
  groundingPromptText: string;
  verbatimCpText: string;
  schoolName: string;
  teacherName: string;
  principalName: string;
  subject: string;
  className: string;
  phase: string;
  semester: string;
  academicYear: string;
  topic: string;
  pertemuan: number;
  pertemuanAkhir?: number;
  jpCount: number;
  jpMinutes: number;
  kktp: number;
  format: RppFormatMode;
  pedagogicalStyle?: PedagogicalStyleId;
  pedagogicalModel: PedagogicalModelId;
  classroomMode: ClassroomFacilityMode;
  differentiationMode: DifferentiationMode;
  selectedTp?: string;
  selectedTps?: string[];
  linkedPromesTitle?: string;
  linkedPromesJP?: number;
  linkedPromesCpElement?: string;
  teacherNotes?: string;
  pedagogicalInnovation?: RppPedagogicalInnovation;
}

/**
 * Parses authoritative Prota/Promes TP lines selected by the teacher.
 * Supports either an explicit `selectedTps` array or a newline-delimited `selectedTp` string.
 */
export function parseLockedProtaTps(selectedTp?: string, selectedTps?: string[]): string[] {
  const rawList: string[] = [];
  if (Array.isArray(selectedTps)) {
    for (const item of selectedTps) {
      const cleaned = String(item || '').trim();
      if (cleaned) rawList.push(cleaned);
    }
  }
  if (rawList.length === 0 && selectedTp) {
    const parts = String(selectedTp)
      .split(/\r?\n+/)
      .map((s) => s.trim())
      .filter(Boolean);
    rawList.push(...parts);
  }
  const seen = new Set<string>();
  const deduped: string[] = [];
  for (const tp of rawList) {
    const key = tp.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      deduped.push(tp);
    }
  }
  return deduped;
}

/**
 * Filters national verbatim CP elements (BSKAP 046/2025) to only the element(s)
 * relevant to the teacher's selected Prota chapter (`cpElement`) or topic title,
 * preventing unrelated elements (e.g. Statistika/Matriks) from appearing on a Trigonometri RPP.
 */
export function selectRelevantVerbatimCpText(
  verbatimCp: {
    cpSummary?: string;
    elementDetails?: Array<{ element: string; text: string }>;
  },
  linkedPromesCpElement?: string,
  topic?: string
): string {
  const details = Array.isArray(verbatimCp?.elementDetails) ? verbatimCp.elementDetails : [];
  if (details.length === 0) {
    return String(verbatimCp?.cpSummary || '').trim();
  }

  const normalize = (s: string) =>
    String(s || '')
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

  const matchElements = (query: string) => {
    const qNorm = normalize(query);
    if (!qNorm) return [];
    const qTokens = qNorm.split(' ').filter((w) => w.length >= 4 && !['bab', 'dan', 'atau', 'pada', 'yang', 'untuk', 'dalam', 'dengan', 'serta'].includes(w));

    return details.filter((el) => {
      const elNorm = normalize(el.element);
      if (!elNorm) return false;
      if (elNorm === qNorm || elNorm.includes(qNorm) || qNorm.includes(elNorm)) return true;
      if (qTokens.length > 0) {
        const elTokens = elNorm.split(' ').filter((w) => w.length >= 4);
        return elTokens.some((et) => qTokens.some((qt) => et === qt || et.includes(qt) || qt.includes(et)));
      }
      return false;
    });
  };

  const byCpElement = linkedPromesCpElement ? matchElements(linkedPromesCpElement) : [];
  if (byCpElement.length > 0) {
    return byCpElement.map((el) => `${el.element}: ${el.text}`).join('\n');
  }

  const byTopic = topic ? matchElements(topic) : [];
  if (byTopic.length > 0) {
    return byTopic.map((el) => `${el.element}: ${el.text}`).join('\n');
  }

  return details.map((el) => `${el.element}: ${el.text}`).join('\n');
}

/**
 * Guarantees 100% Prota -> RPP TP alignment:
 * When the teacher links official Prota/Promes TP(s), those verbatim TP(s) are ALWAYS preserved
 * as the authoritative `tujuanPembelajaran` list so AI cannot drift or drop required sub-topics.
 */
export function reconcileProtaTujuanPembelajaran(
  aiTps: unknown,
  lockedProtaTps: string[],
  topic: string
): string[] {
  if (lockedProtaTps.length > 0) {
    return [...lockedProtaTps];
  }
  if (Array.isArray(aiTps)) {
    const cleaned = aiTps.map((t) => String(t || '').trim()).filter(Boolean);
    if (cleaned.length > 0) return cleaned;
  }
  return [`Peserta didik mampu memahami, menerapkan, dan merefleksikan konsep ${topic} secara kontekstual.`];
}

export function buildRppSkillPrompt(input: BuildRppPromptInput): string {
  const startMeeting = Math.max(1, Math.round(input.pertemuan || 1));
  const rawEndMeeting = Math.max(startMeeting, Math.round(input.pertemuanAkhir || startMeeting));
  const meetingCount = Math.min(6, rawEndMeeting - startMeeting + 1);
  const endMeeting = startMeeting + meetingCount - 1;
  const jpPerPertemuan = Math.max(1, Math.round(input.jpCount || 2));
  const totalJp = jpPerPertemuan * meetingCount;
  const minutesPerMeeting = jpPerPertemuan * input.jpMinutes;
  const totalMinutes = minutesPerMeeting * meetingCount;
  const isMultiMeeting = meetingCount >= 2;
  const progressionPlan = buildMultiMeetingProgressionPlan(startMeeting, meetingCount);

  const lockedProtaTps = parseLockedProtaTps(input.selectedTp, input.selectedTps);
  const style: PedagogicalStyleId = input.pedagogicalStyle || 'gasing_bbl_dl';
  const phaseCal = resolvePhaseCalibration(input.phase);
  const discipline = resolveSubjectDiscipline(input.subject);
  const modelMeta = PEDAGOGICAL_MODEL_SKILLS[input.pedagogicalModel] || PEDAGOGICAL_MODEL_SKILLS.pbl;
  const activeInnovation =
    input.pedagogicalInnovation && input.pedagogicalInnovation.mode !== 'none'
      ? input.pedagogicalInnovation
      : undefined;
  const effectiveModelLabel = formatRppModelWithInnovationLabel(modelMeta.label, activeInnovation);
  const modelStageMapping =
    activeInnovation?.mode === 'standalone'
      ? ''
      : buildModelStageMappingBlock(input.pedagogicalModel, 'rpp');
  const innovationPromptBlock = buildRppInnovationPromptBlock(activeInnovation, modelMeta.label, 'rpp');
  const facilityGuide = CLASSROOM_FACILITY_GUIDES[input.classroomMode] || CLASSROOM_FACILITY_GUIDES.proyektor_digital;
  const scienceRule = buildScienceNotationRule(input.subject);

  const soloRef = SOLO_TAXONOMY_LEVELS.slice(1)
    .map((s) => `- ${s.level}: ${s.summary} (KKO: ${s.verbs.join(', ')})`)
    .join('\n');

  const formatGuide =
    input.format === 'rpp_ringkas'
      ? 'Gaya Dokumen: RPP RINGKAS (1–2 halaman cetak) — padat, operasional, langsung pada inti kegiatan dan rubrik penilaian tanpa kalimat bertele-tele.'
      : 'Gaya Dokumen: PERENCANAAN PEMBELAJARAN MENDALAM (RPM / MODUL AJAR LENGKAP) — detail, komprehensif, siap supervisi pengawas & kepala sekolah.';

  const minStage1 = Math.max(5, Math.round(totalMinutes * 0.15));
  const minStage2 = Math.max(5, Math.round(totalMinutes * 0.25));
  const minStage3 = Math.max(5, Math.round(totalMinutes * 0.20));
  const minStage4 = Math.max(5, Math.round(totalMinutes * 0.15));
  const minStage5 = Math.max(5, totalMinutes - (minStage1 + minStage2 + minStage3 + minStage4));

  const gasingBblDlBlueprint =
    style === 'gasing_bbl_dl'
      ? `
PEDAGOGY RULE ENGINE v1.2-COMPLETE (STANDAR SEKOLAH — GASING × BBL × DEEP LEARNING):

1. KALIBRASI FASE OTOMATIS (${phaseCal.label}) & DISIPLIN ILMU (${discipline.label}):
   - Fokus Bagian D (Latihan Cepat): ${discipline.stage4NameOverride}${discipline.isStemFormula ? ` (${phaseCal.mencongakMode})` : ''} — WAJIB sesuai jenjang, hindari soal terlalu kekanak-kanakan pada jenjang SMA/Fase E–F.
   - Bentuk Tahap Konkret / Tahap 2: ${phaseCal.concreteType}.

2. GUARDRAILS NEUROSAINS & PEDAGOGI (LARANGAN KERAS AI):
   - BBL_01_COGNITIVE_LOAD: ${discipline.bbl01AdaptedRule}
   - BBL_02_EMOTIONAL_SAFETY: Asesmen Titik Kritis (Bagian A) hingga Latihan Cepat (Bagian D) WAJIB non-grading (tidak masuk nilai rapor) untuk mencegah aktivasi stres/amygdala (selaras PPA 2025 Hal. 36).
   - GASING_01_NO_JARGON_FIRST: Gunakan bahasa sehari-hari dulu di Bagian A & B; ${discipline.abstractionNoun} BARU BOLEH muncul di Bagian C (Tahap 3 Abstrak).
   - SYNC_01_STRICT_MAPPING: Setiap aktivitas peserta didik di RPP WAJIB selaras 1-to-1 dengan ruang kerja pada LKPD (Bagian A s.d. Bagian E). Dilarang merancang LKPD yang hanya berupa kumpulan soal pilihan ganda.
   - ADAPTASI TAHAP 4 UNTUK ${discipline.label.toUpperCase()}: Fokus Bagian D adalah "${discipline.stage4NameOverride}" (${discipline.stage4ToolNote}).
   - FORMATTING (SYNC_ID_RENDERING): Jangan menulis kode mentah seperti "STAGE_1_GATE" atau "DIFF_SUPPORT" di dalam narasi prose guru/murid! Gunakan istilah formal yang ramah baca seperti "(Sinkron LKPD: Bagian A)" s.d. "(Sinkron LKPD: Bagian E)", "Kotak Bantuan", dan "Tantangan Level Bos". Kode "syncId" hanya diisi pada properti JSON "syncId".

${modelStageMapping}

3. BLUEPRINT 5 TAHAP & ALOKASI WAKTU RESMI (15% / 25% / 20% / 15% / 25% = ${totalMinutes} menit):
   - Bagian A (syncId: "STAGE_1_GATE", tahap: "Pendahuluan", ~${minStage1} menit / 15%): Hook & Cek Titik Kritis (DL Joyful • BBL Dopamin & Safe Space). Buat 1 pertanyaan pemantik yang menimbulkan rasa ingin tahu + 2–3 cek prasyarat cepat + skenario penguatan 2 menit jika peserta didik belum siap. Tanpa jargon teknis formal & tanpa skor rapor.
   - Bagian B (syncId: "STAGE_2_CONCRETE", tahap: "Memahami", ~${minStage2} menit / 25%): Eksplorasi Konkret (DL Meaningful • BBL Multisensori). Rancang aktivitas konkret sesuai kalibrasi fase (${phaseCal.concreteType}) dan karakter ${discipline.label}. Guru memandu observasi pola/pengalaman nyata tanpa membocorkan istilah teknis abstrak; sinkron dengan tabel observasi/pencatatan pada LKPD Bagian B dan siapkan intervensi langkah mikro 3–5 menit.
   - Bagian C (syncId: "STAGE_3_ABSTRACT", tahap: "Mengaplikasi", ~${minStage3} menit / 20%): Penemuan Pola & Abstraksi (DL Mindful • BBL Chunking). Sediakan pertanyaan penuntun (scaffolding) untuk menghubungkan hasil eksplorasi Bagian B menjadi ${discipline.abstractionNoun}, sinkron dengan kalimat rumpang terbimbing "Temukan Polanya" pada LKPD Bagian C.
   - Bagian D (syncId: "STAGE_4_REFLEX", tahap: "Merefleksi", ~${minStage4} menit / 15%): ${discipline.stage4NameOverride} (BBL Otomatisasi Memori). Siapkan 5 latihan/pertanyaan cepat yang dilakukan ${discipline.stage4ToolNote}, sinkron dengan "Tantangan 60 Detik" & "Cek Mandiri" pada LKPD Bagian D.
   - Bagian E (syncId: "STAGE_5_TRANSFER", tahap: "Penutup", ~${minStage5} menit / 25%): Aplikasi Mendalam & Refleksi (DL Meaningful & Mindful • BBL Konsolidasi Memori). Berikan 1 misi autentik / studi kasus / unjuk kerja dunia nyata untuk diskusi atau praktik ("Misi Dunia Nyata") + panduan menutup kelas dengan refleksi metakognitif 1 kalimat. Ini adalah SATU-SATUNYA tahap asesmen sumatif (grading).

4. MESIN RUBRIK PENILAIAN (FORMATIF & SUMATIF):
   - Asesmen Formatif (Bagian A s.d. Bagian D): MURNI NON-GRADING (BBL_02). WAJIB menghasilkan array "observasiFormatif" berupa checklist observasi cepat 3 level ("Belum Muncul" | "Mulai Muncul" | "Konsisten") untuk memantau proses berpikir saat eksplorasi dan latihan cepat.
   - Asesmen Sumatif (KHUSUS Bagian E / STAGE_5_TRANSFER): GRADING (masuk penilaian capaian pembelajaran). WAJIB menyusun "rubrikKktp" analitik 4 level ("1 - Perlu Bimbingan" = baruMemulai, "2 - Cukup" = berkembang, "3 - Baik" = cakap, "4 - Sangat Baik" = mahir) dengan 3 kriteria WAJIB berikut secara formal (tanpa singkatan internal AI):
     1) "Ketepatan Konsep & Pola" — akurasi penerapan ${discipline.abstractionNoun} dari Tahap 3 tanpa kesalahan prosedural mendasar.
     2) "Transfer & Analisis Konteks Nyata" — kemampuan menggunakan pemahaman untuk memecahkan studi kasus / menghasilkan karya atau performa nyata di Tahap 5.
     3) "Kesadaran Proses Berpikir" — kejelasan argumen, alasan pengambilan keputusan, dan kualitas refleksi 1 kalimat.

5. MESIN DIFERENSIASI (SCAFFOLDING VS PENGAYAAN):
   - "perluBimbingan" (Strategi Langkah Mikro & Pengurangan Beban Kognitif): Skenario intervensi 3–5 menit saat peserta didik tidak lulus cek titik kritis atau kesulitan melihat pola di Bagian B/C — guru memecah soal menjadi langkah mikro, kembali ke alat peraga/analogi lebih sederhana, atau memasangkan dengan tutor sebaya; tersinkron dengan "Kotak Bantuan (Hint Box)" berisi contoh terisi sebagian pada LKPD Bagian B & C.
   - "cukup": Mengikuti alur inti Bagian A s.d. Bagian E dengan umpan balik formatif real-time.
   - "mahir" (Transfer Lintas Konteks & Rekayasa Balik): DILARANG memberi soal rutin tambahan dengan angka lebih besar. Berikan peran "Konsultan Kelompok" atau tantangan membuat soal balik (reverse problem) bagi peserta didik yang tuntas 100% di Bagian D dalam separuh waktu, tersinkron dengan "Tantangan Level Bos" di akhir LKPD Bagian E.
`
      : '';

  const observasiFormatifSchema =
    style === 'gasing_bbl_dl'
      ? `  "observasiFormatif": [
    {
      "stageId": "STAGE_1_GATE",
      "indikator": "Kesiapan prasyarat & keberanian merespons pada Pemanasan Cepat (Bagian A)",
      "belumMuncul": "Deskripsi observasi belum muncul",
      "mulaiMuncul": "Deskripsi observasi mulai muncul",
      "konsisten": "Deskripsi observasi konsisten"
    },
    {
      "stageId": "STAGE_2_CONCRETE",
      "indikator": "Kemampuan mengamati dan menemukan pola pada Eksplorasi Konkret (Bagian B)",
      "belumMuncul": "...",
      "mulaiMuncul": "...",
      "konsisten": "..."
    },
    {
      "stageId": "STAGE_3_ABSTRACT",
      "indikator": "Ketepatan merumuskan pola menjadi ${discipline.abstractionNoun} (Bagian C)",
      "belumMuncul": "...",
      "mulaiMuncul": "...",
      "konsisten": "..."
    },
    {
      "stageId": "STAGE_4_REFLEX",
      "indikator": "Kelancaran ${discipline.stage4NameOverride} & kejujuran Cek Mandiri (Bagian D)",
      "belumMuncul": "...",
      "mulaiMuncul": "...",
      "konsisten": "..."
    }
  ],`
      : '';

  return `Anda adalah Pakar Perancang Perencanaan Pembelajaran Mendalam (Deep Learning) Indonesia yang bekerja berdasarkan regulasi resmi Kemendikdasmen 2025:
- Panduan Pembelajaran dan Asesmen (PPA) BSKAP Edisi Revisi Ke-3 Juli 2025 (4 Blok Resmi: Identifikasi, Desain Pembelajaran, Pengalaman Belajar, Asesmen + Backward Design)
- Permendikdasmen No. 10 & No. 13 Tahun 2025 (8 Dimensi Profil Lulusan)
- Keputusan Kepala BSKAP No. 046/H/KR/2025 (CP Verbatim Resmi)

${input.groundingPromptText}

CP RESMI VERBATIM BSKAP 046/H/KR/2025 (${input.subject} — Fase ${input.phase}):
"""
${input.verbatimCpText}
"""

TAKSONOMI SOLO RESMI (PPA 2025 Lampiran 1):
${soloRef}

SPESIFIKASI PERMINTAAN GURU:
- Satuan Pendidikan: ${input.schoolName}
- Guru Pengampu: ${input.teacherName}
- Mata Pelajaran / Kelas / Fase: ${input.subject} / ${input.className} / Fase ${input.phase}
- Semester / Tahun Pelajaran: ${input.semester} / ${input.academicYear}
- Topik / Materi Pokok: ${input.topic}
- Cakupan Pertemuan: ${
    isMultiMeeting
      ? `Pertemuan ke-${startMeeting} s.d. ke-${endMeeting} (${meetingCount} Pertemuan berjenjang — Modul Ajar 1 Bab)`
      : `Pertemuan ke-${startMeeting} (1 Pertemuan)`
  }
- Alokasi Waktu WAJIB TEPAT: ${
    isMultiMeeting
      ? `${meetingCount} Pertemuan × ${jpPerPertemuan} JP × ${input.jpMinutes} menit = ${totalJp} JP (${totalMinutes} menit total, masing-masing ${minutesPerMeeting} menit/pertemuan)`
      : `${jpPerPertemuan} JP × ${input.jpMinutes} menit = ${totalMinutes} menit`
  }
- KKTP Acuan: ${input.kktp}
${
  isMultiMeeting
    ? `\nARAHAN WAJIB MODUL AJAR MULTI-PERTEMUAN BERJENJANG (PPA 2025 LAMPIRAN 8–9 HAL. 110–116):
Karena Bab ini diselesaikan dalam ${meetingCount} pertemuan, WAJIB tunjukkan eskalasi JENJANG KEDALAMAN KONSEP (Taksonomi SOLO) dari pertemuan ke pertemuan — BUKAN mengulang kegiatan yang sama! WAJIB sertakan array "pertemuanSesi" berisi TEPAT ${meetingCount} sesi berurutan (masing-masing tepat ${minutesPerMeeting} menit = Pendahuluan + Inti + Penutup):
${progressionPlan
  .map(
    (bp) =>
      `  * ${bp.judulSesi} (${minutesPerMeeting} menit) | Target SOLO: ${bp.targetSolo} | Fokus: ${bp.fokusKedalaman} | ${bp.bagianSinkronLkpd}`
  )
  .join('\n')}`
    : ''
}
${input.linkedPromesTitle ? `- Bab Prota/Promes Terkait: ${input.linkedPromesTitle} (${input.linkedPromesJP || 0} JP${input.linkedPromesCpElement ? ` • Elemen CP: ${input.linkedPromesCpElement}` : ''})` : ''}
${
  lockedProtaTps.length > 0
    ? `- TUJUAN PEMBELAJARAN (TP) RESMI DARI PROTA/PROMES GURU (WAJIB VERBATIM & TERKUNCI):
${lockedProtaTps.map((tp, idx) => `  ${idx + 1}. "${tp}"`).join('\n')}
  ATURAN WAJIB SINKRONISASI PROTA → RPP:
  * Array JSON "desainPembelajaran.tujuanPembelajaran" WAJIB berisi redaksi TP Prota di atas secara UTUH/VERBATIM (dilarang mengganti, mempersempit, atau menghilangkan satu pun cakupan materi di dalamnya!).
  * Seluruh pertanyaan pemantik, aktivitas Bagian A–E, latihan cepat Bagian D, Misi Dunia Nyata Bagian E, dan Rubrik KKTP WAJIB mencakup SEMUA konten & kompetensi dalam TP Prota di atas secara 100% selaras (Backward Design).`
    : ''
}
${input.teacherNotes ? `- Catatan Khusus Guru: "${input.teacherNotes}"` : ''}

SKILL PEDAGOGIS YANG DIPILIH:
- Gaya RPP: ${PEDAGOGICAL_STYLE_LABELS[style]}
- ${formatGuide}
- Model Pembelajaran: ${effectiveModelLabel}.${activeInnovation?.mode === 'standalone' ? ' (Ikuti rancangan langkah/desain inovasi mandiri guru di bawah sebagai sintaks utama!)' : ` ${modelMeta.syntaxGuide}`}
- Kondisi Sarana Kelas: ${facilityGuide}
- Diferensiasi: ${
    input.differentiationMode === 'heterogen_3_level'
      ? 'Wajib susun strategi diferensiasi konkret untuk 3 tingkat kesiapan murid (Perlu Bimbingan, Cukup, Mahir).'
      : 'Susun pendampingan reguler yang tetap adaptif pada murid yang membutuhkan bantuan maupun pengayaan.'
  }
- Prinsip Backward Design (PPA hal. 32–33): Pastikan Tujuan Pembelajaran, Bukti Asesmen (Rubrik KKTP 4 skala: ${KKTP_RUBRIC_CRITERIA.join(', ')}), dan Aktivitas Belajar saling selaras 100%.
- Dimensi Profil Lulusan (pilih 2–4 paling relevan PERSIS dari daftar 8 resmi): ${EIGHT_GRADUATE_PROFILE_DIMENSIONS.join('; ')}.
${innovationPromptBlock}
${PPA2025_OFFICIAL_CORE_RULES}
${gasingBblDlBlueprint}
${INDONESIAN_EYD_GRAMMAR_RULE}${scienceRule}

KEMBALIKAN JSON MURNI (tanpa markdown codefence) dengan skema PERSIS berikut:
{
  "judulRpp": "Judul spesifik & profesional sesuai EYD V",
  "identifikasi": {
    "kesiapanMurid": "Pemetaan kesiapan kognitif/prasyarat peserta didik",
    "asesmenAwal": "1 pertanyaan pemantik penasaran + 2–3 soal diagnostik lisan cepat (non-grading) + skenario remedial 2 menit",
    "tindakLanjutSiap": "Tindak lanjut jika >60% peserta didik siap lanjut ke Eksplorasi Konkret (Bagian B)",
    "tindakLanjutBelumSiap": "Skenario penguatan singkat 2–5 menit langkah mikro jika <=60% peserta didik perlu review prasyarat",
    "karakteristikMateri": "Sifat materi: pengetahuan esensial, aplikatif, serta nilai & karakter",
    "dimensiProfilLulusan": ["Penalaran Kritis", "Kolaborasi"]
  },
  "desainPembelajaran": {
    "tujuanPembelajaran": ["TP operasional 1 (Kompetensi + Konten + target SOLO)", "TP operasional 2"],
    "pemahamanBermakna": "Esensi konsep yang tetap melekat dalam kehidupan nyata peserta didik",
    "pertanyaanPemantik": ["Pertanyaan pemantik yang membangkitkan rasa ingin tahu (bahasa sehari-hari, tanpa jargon)"],
    "praktikPedagogis": "Penjelasan ringkas penerapan model pembelajaran terpilih (${modelMeta.label}) dan prinsip Pembelajaran Mendalam (tanpa menyebut kode/istilah internal AI)",
    "kemitraanPembelajaran": "Kolaborasi antarpeserta didik (Konsultan Kelompok) dan keterlibatan orang tua/komunitas",
    "lingkunganPembelajaran": "Budaya belajar aman psikologis (BBL Safe Space), inklusif, saling memuliakan",
    "pemanfaatanDigital": "Pemanfaatan media/teknologi digital yang realistis sesuai sarana kelas"
  },
  "pengalamanBelajar": [
    {
      "tahap": "Pendahuluan",
      "syncId": "STAGE_1_GATE",
      "namaFaseGasing": "Hook & Cek Titik Kritis",
      "aturanPenilaian": "Formatif (Non-Grading)",
      "prinsip": ["Berkesadaran", "Menggembirakan"],
      "levelSolo": "Unistruktural",
      "durasiMenit": ${minStage1},
      "aktivitasGuru": ["... (termasuk 2–3 cek prasyarat cepat & skenario penguatan 2 menit, tanpa jargon abstrak)"],
      "aktivitasMurid": ["... (sinkron dengan LKPD Bagian A: Pemanasan Cepat)"]
    },
    {
      "tahap": "Memahami",
      "syncId": "STAGE_2_CONCRETE",
      "namaFaseGasing": "Eksplorasi Konkret",
      "aturanPenilaian": "Formatif (Non-Grading)",
      "prinsip": ["Berkesadaran", "Bermakna"],
      "levelSolo": "Multistruktural",
      "durasiMenit": ${minStage2},
      "aktivitasGuru": ["... (memandu eksplorasi konkret sesuai karakter ${discipline.label} tanpa membocorkan istilah teknis abstrak)"],
      "aktivitasMurid": ["... (mengisi tabel observasi / pencatatan pola pada LKPD Bagian B)"]
    },
    {
      "tahap": "Mengaplikasi",
      "syncId": "STAGE_3_ABSTRACT",
      "namaFaseGasing": "Penemuan Pola & Abstraksi",
      "aturanPenilaian": "Formatif (Non-Grading)",
      "prinsip": ["Bermakna", "Berkesadaran"],
      "levelSolo": "Relasional",
      "durasiMenit": ${minStage3},
      "aktivitasGuru": ["... (pertanyaan penuntun menghubungkan hasil Bagian B ke ${discipline.abstractionNoun})"],
      "aktivitasMurid": ["... (melengkapi kalimat rumpang 'Temukan Polanya' pada LKPD Bagian C)"]
    },
    {
      "tahap": "Merefleksi",
      "syncId": "STAGE_4_REFLEX",
      "namaFaseGasing": "${discipline.stage4NameOverride}",
      "aturanPenilaian": "Formatif (Non-Grading)",
      "prinsip": ["Berkesadaran", "Menggembirakan"],
      "levelSolo": "Relasional",
      "durasiMenit": ${minStage4},
      "aktivitasGuru": ["... (memandu 5 latihan cepat ${discipline.stage4ToolNote})"],
      "aktivitasMurid": ["... (mengerjakan Tantangan 60 Detik & mengisi Cek Mandiri pada LKPD Bagian D)"]
    },
    {
      "tahap": "Penutup",
      "syncId": "STAGE_5_TRANSFER",
      "namaFaseGasing": "Aplikasi Mendalam & Refleksi",
      "aturanPenilaian": "Sumatif (Grading — Rubrik 4 Level)",
      "prinsip": ["Bermakna", "Berkesadaran"],
      "levelSolo": "Abstrak yang Diperluas",
      "durasiMenit": ${minStage5},
      "aktivitasGuru": ["... (memfasilitasi Misi Dunia Nyata, diskusi kelompok, dan refleksi metakognitif 1 kalimat)"],
      "aktivitasMurid": ["... (menyelesaikan Misi Dunia Nyata & menulis Refleksi 1 Kalimat pada LKPD Bagian E)"]
    }
  ],
${
  isMultiMeeting
    ? `  "pertemuanSesi": [
${progressionPlan
  .map(
    (bp) => `    {
      "pertemuanKe": ${bp.pertemuanKe},
      "judulSesi": "${bp.judulSesi}",
      "fokusKedalaman": "${bp.fokusKedalaman}",
      "targetSolo": "${bp.targetSolo}",
      "bagianSinkronLkpd": "${bp.bagianSinkronLkpd}",
      "durasiMenit": ${minutesPerMeeting},
      "langkahPembelajaran": [
        { "tahap": "Pendahuluan", "durasiMenit": ${Math.max(10, Math.round(minutesPerMeeting * 0.15))}, "aktivitasGuru": ["..."], "aktivitasMurid": ["..."] },
        { "tahap": "Inti", "durasiMenit": ${Math.max(15, Math.round(minutesPerMeeting * 0.70))}, "aktivitasGuru": ["..."], "aktivitasMurid": ["..."] },
        { "tahap": "Penutup", "durasiMenit": ${Math.max(5, minutesPerMeeting - Math.max(10, Math.round(minutesPerMeeting * 0.15)) - Math.max(15, Math.round(minutesPerMeeting * 0.70)))}, "aktivitasGuru": ["..."], "aktivitasMurid": ["..."] }
      ]
    }`
  )
  .join(',\n')}
  ],`
    : ''
}
  "diferensiasi": {
    "perluBimbingan": "Skenario intervensi 3–5 menit (langkah mikro, analogi lebih sederhana, atau tutor sebaya) tersinkron dengan Kotak Bantuan (contoh terisi sebagian) pada LKPD Bagian B dan Bagian C",
    "cukup": "Aktivitas inti standar mengikuti alur Bagian A hingga Bagian E dengan umpan balik formatif langsung",
    "mahir": "Tanpa soal rutin tambahan berangka besar; diberi peran Konsultan Kelompok atau tantangan soal balik (reverse problem) tersinkron dengan Tantangan Level Bos di akhir LKPD Bagian E"
  },
${observasiFormatifSchema}
  "asesmen": {
    "assessmentAsLearning": "Cek Mandiri pada akhir Bagian D (LKPD) dan Refleksi 1 Kalimat pada Bagian E (berkesadaran)",
    "assessmentForLearning": "Observasi formatif non-grading (Belum Muncul | Mulai Muncul | Konsisten) pada Bagian A hingga Bagian D",
    "assessmentOfLearning": "Penilaian sumatif autentik Misi Dunia Nyata pada Bagian E menggunakan Rubrik Analitik 4 Level",
    "contohSoalAtauTugas": ["Butir Misi Dunia Nyata 1 (kontekstual Bagian E)", "Butir Analisis & Argumen Keputusan 2", "Butir Refleksi 1 Kalimat (Mindful)"],
    "rubrikKktp": [
      {
        "aspek": "Ketepatan Konsep & Pola",
        "baruMemulai": "1 - Perlu Bimbingan: ...",
        "berkembang": "2 - Cukup: ...",
        "cakap": "3 - Baik (Tuntas KKTP): ...",
        "mahir": "4 - Sangat Baik: ..."
      },
      {
        "aspek": "Transfer & Analisis Konteks Nyata",
        "baruMemulai": "1 - Perlu Bimbingan: ...",
        "berkembang": "2 - Cukup: ...",
        "cakap": "3 - Baik (Tuntas KKTP): ...",
        "mahir": "4 - Sangat Baik: ..."
      },
      {
        "aspek": "Kesadaran Proses Berpikir",
        "baruMemulai": "1 - Perlu Bimbingan: ...",
        "berkembang": "2 - Cukup: ...",
        "cakap": "3 - Baik (Tuntas KKTP): ...",
        "mahir": "4 - Sangat Baik: ..."
      }
    ]
  },
  "remedialPengayaan": {
    "remedial": "Langkah bimbingan ulang langkah mikro dan analogi konkret bagi peserta didik di bawah kriteria Baik",
    "pengayaan": "Peran Konsultan Kelompok dan Tantangan Level Bos (lintas konteks / reverse problem) bagi peserta didik kriteria Sangat Baik"
  }
}
PENTING: Total semua "durasiMenit" pada "pengalamanBelajar" HARUS tepat berjumlah ${totalMinutes} menit.`;
}

function buildDefaultObservasiFormatif(
  rawObs: any[],
  topic: string,
  subject: string
): RppObservasiFormatifRow[] {
  const discipline = resolveSubjectDiscipline(subject);
  const defaults: RppObservasiFormatifRow[] = [
    {
      stageId: 'STAGE_1_GATE',
      bagianLabel: 'Bagian A (Pemanasan Cepat)',
      indikator: `Kesiapan prasyarat dan respons pada cek titik kritis materi ${topic}`,
      belumMuncul: 'Belum mampu menjawab prasyarat dasar dan masih ragu merespons.',
      mulaiMuncul: 'Mampu menjawab sebagian prasyarat dengan bantuan pancingan lisan guru.',
      konsisten: 'Menjawab prasyarat secara akurat, percaya diri, dan siap lanjut.',
    },
    {
      stageId: 'STAGE_2_CONCRETE',
      bagianLabel: 'Bagian B (Eksplorasi Konkret)',
      indikator: 'Kemampuan mengamati pengalaman/kasus konkret dan mencatat pola',
      belumMuncul: 'Masih kesulitan membaca pola konkret sehingga memerlukan intervensi langkah mikro 3–5 menit.',
      mulaiMuncul: 'Mengenali sebagian pola dengan panduan pertanyaan guru atau Kotak Bantuan.',
      konsisten: 'Menemukan pola secara mandiri dan menjelaskannya dengan bahasa sehari-hari yang jelas.',
    },
    {
      stageId: 'STAGE_3_ABSTRACT',
      bagianLabel: 'Bagian C (Temukan Polanya)',
      indikator: `Ketepatan merumuskan pola konkret ke ${discipline.abstractionNoun}`,
      belumMuncul: `Belum dapat melengkapi kalimat rumpang untuk merumuskan ${discipline.abstractionNoun}.`,
      mulaiMuncul: `Mampu merumuskan dan menerapkan ${discipline.abstractionNoun} setelah melihat contoh terisi sebagian.`,
      konsisten: `Merumuskan dan menerapkan ${discipline.abstractionNoun} secara tepat, runtut, dan minim kesalahan.`,
    },
    {
      stageId: 'STAGE_4_REFLEX',
      bagianLabel: 'Bagian D (Tantangan 60 Detik)',
      indikator: `Kelancaran ${discipline.stage4NameOverride} dan kejujuran Cek Mandiri`,
      belumMuncul: 'Masih sangat ragu merespons latihan cepat dan belum menyadari bagian yang belum dipahami.',
      mulaiMuncul: 'Cukup lancar pada latihan dasar dan mulai menyadari bagian yang perlu diulang.',
      konsisten: `Respons cepat dan tepat (${discipline.stage4ToolNote}) serta menilai pemahaman diri secara objektif.`,
    },
  ];

  const byStage = new Map<string, any>();
  if (Array.isArray(rawObs)) {
    for (const item of rawObs) {
      const k = String(item?.stageId || '').trim().toUpperCase();
      if (k) byStage.set(k, item);
    }
  }

  return defaults.map((def) => {
    const src = byStage.get(def.stageId);
    return {
      stageId: def.stageId,
      bagianLabel: def.bagianLabel,
      indikator: String(src?.indikator || def.indikator),
      belumMuncul: String(src?.belumMuncul || def.belumMuncul),
      mulaiMuncul: String(src?.mulaiMuncul || def.mulaiMuncul),
      konsisten: String(src?.konsisten || def.konsisten),
    };
  });
}

function buildDefaultGasingRubrik(
  rawRubrik: any[],
  topic: string,
  subject: string
): RppKktpRow[] {
  const discipline = resolveSubjectDiscipline(subject);
  const conceptPhrase = discipline.isStemFormula ? 'konsep dan rumus' : 'konsep dan kaidah';
  const mandatoryDefaults: RppKktpRow[] = [
    {
      aspek: 'Ketepatan Konsep & Pola',
      baruMemulai: `1 - Perlu Bimbingan: Masih melakukan kesalahan mendasar dalam menerapkan ${conceptPhrase} ${topic} dari Bagian C.`,
      berkembang: `2 - Cukup: Menerapkan sebagian besar langkah ${conceptPhrase} ${topic} dengan benar, namun masih terdapat kekeliruan kecil.`,
      cakap: `3 - Baik (Tuntas): Menerapkan ${conceptPhrase} ${topic} dari Bagian C secara tepat tanpa kesalahan mendasar.`,
      mahir: `4 - Sangat Baik: Menerapkan ${conceptPhrase} ${topic} secara tepat, efektif, dan mampu memverifikasi kebenaran langkahnya secara mandiri.`,
    },
    {
      aspek: 'Transfer & Analisis Konteks Nyata',
      baruMemulai: '1 - Perlu Bimbingan: Belum mampu mengaitkan konsep yang dipelajari dengan studi kasus Misi Dunia Nyata di Bagian E.',
      berkembang: '2 - Cukup: Mampu mengenali unsur masalah dunia nyata, tetapi solusi yang disusun masih sebagian atau kurang lengkap.',
      cakap: '3 - Baik (Tuntas): Mampu menganalisis dan memecahkan studi kasus Misi Dunia Nyata di Bagian E secara logis dan relevan.',
      mahir: '4 - Sangat Baik: Mampu memecahkan studi kasus dunia nyata secara mendalam serta memprediksi dampak jika variabel konteks diubah.',
    },
    {
      aspek: 'Kesadaran Proses Berpikir',
      baruMemulai: '1 - Perlu Bimbingan: Belum mampu menjelaskan alasan di balik jawaban maupun menuliskan refleksi 1 kalimat yang bermakna.',
      berkembang: '2 - Cukup: Menyampaikan alasan pengambilan keputusan secara singkat, tetapi refleksi belum menunjukkan kesadaran proses berpikir.',
      cakap: '3 - Baik (Tuntas): Menjelaskan argumen dan alasan keputusan dengan jelas serta menulis refleksi 1 kalimat yang jujur dan bermakna.',
      mahir: '4 - Sangat Baik: Menguraikan alur berpikir secara runtut, mengevaluasi strategi sendiri, dan merumuskan refleksi 1 kalimat yang tajam.',
    },
  ];

  if (!Array.isArray(rawRubrik) || rawRubrik.length === 0) {
    return mandatoryDefaults;
  }

  return mandatoryDefaults.map((def, idx) => {
    const matched =
      rawRubrik.find((r: any) =>
        String(r?.aspek || '').toLowerCase().includes(def.aspek.split(' ')[0].toLowerCase())
      ) || rawRubrik[idx];
    return {
      aspek: String(matched?.aspek || def.aspek),
      baruMemulai: String(matched?.baruMemulai || def.baruMemulai),
      berkembang: String(matched?.berkembang || def.berkembang),
      cakap: String(matched?.cakap || def.cakap),
      mahir: String(matched?.mahir || def.mahir),
    };
  });
}

export function validateAndNormalizeStructuredRpp(
  rawJson: any,
  meta: BuildRppPromptInput
): StructuredRppDocument {
  const sanitizedRaw = deepSanitizeScienceObject(rawJson || {});
  const startMeeting = Math.max(1, Math.round(meta.pertemuan || 1));
  const rawEndMeeting = Math.max(startMeeting, Math.round(meta.pertemuanAkhir || startMeeting));
  const meetingCount = Math.min(6, rawEndMeeting - startMeeting + 1);
  const endMeeting = startMeeting + meetingCount - 1;
  const jpPerPertemuan = Math.max(1, Math.round(meta.jpCount || 2));
  const totalJp = jpPerPertemuan * meetingCount;
  const minutesPerMeeting = jpPerPertemuan * meta.jpMinutes;
  const totalMenit = minutesPerMeeting * meetingCount;
  const isMultiMeeting = meetingCount >= 2;
  const style: PedagogicalStyleId = meta.pedagogicalStyle || 'gasing_bbl_dl';
  const phaseCal = resolvePhaseCalibration(meta.phase);
  const modelMeta = PEDAGOGICAL_MODEL_SKILLS[meta.pedagogicalModel] || PEDAGOGICAL_MODEL_SKILLS.pbl;
  const activeInnovation =
    meta.pedagogicalInnovation && meta.pedagogicalInnovation.mode !== 'none'
      ? meta.pedagogicalInnovation
      : undefined;
  const effectiveModelLabel = formatRppModelWithInnovationLabel(modelMeta.label, activeInnovation);

  // Enforce official 8 DPL subset
  const rawDpl = Array.isArray(sanitizedRaw?.identifikasi?.dimensiProfilLulusan)
    ? sanitizedRaw.identifikasi.dimensiProfilLulusan.map(String)
    : [];
  const validDpl = rawDpl
    .map((d: string) =>
      EIGHT_GRADUATE_PROFILE_DIMENSIONS.find(
        (official) =>
          official.toLowerCase() === d.toLowerCase().trim() ||
          official.toLowerCase().includes(d.toLowerCase().trim())
      )
    )
    .filter(Boolean) as string[];
  const finalDpl =
    validDpl.length > 0
      ? Array.from(new Set(validDpl)).slice(0, 4)
      : ['Penalaran Kritis', 'Kolaborasi', 'Kemandirian'];

  const rawRubrik = Array.isArray(sanitizedRaw?.asesmen?.rubrikKktp)
    ? sanitizedRaw.asesmen.rubrikKktp
    : [];

  const rubrikKktp: RppKktpRow[] =
    style === 'gasing_bbl_dl'
      ? buildDefaultGasingRubrik(rawRubrik, meta.topic, meta.subject)
      : rawRubrik.length > 0
        ? rawRubrik.map((r: any, idx: number) => ({
            aspek: String(r?.aspek || `Aspek Kompetensi ${idx + 1}`),
            baruMemulai: String(r?.baruMemulai || 'Baru mengenali konsep dasar dengan bantuan penuh.'),
            berkembang: String(r?.berkembang || 'Memahami beberapa bagian konsep namun belum mengaitkannya secara utuh.'),
            cakap: String(r?.cakap || 'Mampu menganalisis dan menerapkan konsep secara mandiri sesuai TP (Tuntas KKTP).'),
            mahir: String(r?.mahir || 'Mampu mengevaluasi, menggeneralisasi, dan mentransfer konsep ke konteks nyata baru.'),
          }))
        : [
            {
              aspek: `Penguasaan Konsep & Penerapan ${meta.topic}`,
              baruMemulai: 'Mengidentifikasi unsur dasar secara terpisah dengan bimbingan guru.',
              berkembang: 'Menjelaskan beberapa aspek materi secara berurutan namun belum mengaitkan sebab-akibat.',
              cakap: 'Menganalisis hubungan antarkonsep dan menerapkannya pada kasus nyata secara tepat (Tuntas).',
              mahir: 'Mengevaluasi solusi secara kritis dan merancang penerapan inovatif pada konteks baru.',
            },
          ];

  const lockedProtaTps = parseLockedProtaTps(meta.selectedTp, meta.selectedTps);
  const tps = reconcileProtaTujuanPembelajaran(
    sanitizedRaw?.desainPembelajaran?.tujuanPembelajaran,
    lockedProtaTps,
    meta.topic
  );

  const pengalamanBelajar = normalizeRppTimeline(sanitizedRaw?.pengalamanBelajar, totalMenit, style);
  const pertemuanSesi = isMultiMeeting
    ? normalizeMultiMeetingSessions(
        sanitizedRaw?.pertemuanSesi,
        startMeeting,
        meetingCount,
        minutesPerMeeting
      )
    : undefined;
  const observasiFormatif =
    style === 'gasing_bbl_dl'
      ? buildDefaultObservasiFormatif(sanitizedRaw?.observasiFormatif, meta.topic, meta.subject)
      : undefined;

  const doc: StructuredRppDocument = {
    judulRpp: String(sanitizedRaw?.judulRpp || `Perencanaan Pembelajaran Mendalam: ${meta.topic}`),
    format: meta.format,
    pedagogicalStyle: style,
    pedagogicalModelId: meta.pedagogicalModel,
    ...(activeInnovation ? { pedagogicalInnovation: activeInnovation } : {}),
    phaseCalibration: style === 'gasing_bbl_dl' ? phaseCal : undefined,
    identitas: {
      satuanPendidikan: meta.schoolName,
      mataPelajaran: meta.subject,
      fase: meta.phase,
      kelas: meta.className,
      semester: meta.semester,
      tahunPelajaran: meta.academicYear,
      pertemuanKe: startMeeting,
      ...(isMultiMeeting
        ? {
            pertemuanAkhir: endMeeting,
            jumlahPertemuan: meetingCount,
            jpPerPertemuan,
          }
        : {
            pertemuanAkhir: startMeeting,
            jumlahPertemuan: 1,
            jpPerPertemuan,
          }),
      alokasiWaktuLabel: isMultiMeeting
        ? `${meetingCount} Pertemuan × ${jpPerPertemuan} JP × ${meta.jpMinutes} menit = ${totalJp} JP (${totalMenit} menit)`
        : `${jpPerPertemuan} JP × ${meta.jpMinutes} menit (${totalMenit} menit)`,
      totalMenit,
      jpCount: totalJp,
      namaGuru: meta.teacherName,
      kepalaSekolah: meta.principalName,
      modelPembelajaranLabel: effectiveModelLabel,
    },
    identifikasi: {
      kesiapanMurid: String(
        sanitizedRaw?.identifikasi?.kesiapanMurid ||
          'Peserta didik memiliki variasi pengetahuan awal terkait konsep prasyarat materi.'
      ),
      asesmenAwal: String(
        sanitizedRaw?.identifikasi?.asesmenAwal ||
          'Pertanyaan pemantik pembangkit rasa ingin tahu dan 2–3 soal diagnostik lisan cepat (non-grading) disertai skenario remedial 2 menit bila peserta didik lupa prasyarat.'
      ),
      tindakLanjutSiap: String(
        sanitizedRaw?.identifikasi?.tindakLanjutSiap ||
          'Jika lebih dari 60% peserta didik siap lanjut, pembelajaran langsung masuk ke Eksplorasi Konkret (Bagian B).'
      ),
      tindakLanjutBelumSiap: String(
        sanitizedRaw?.identifikasi?.tindakLanjutBelumSiap ||
          'Jika 60% atau kurang peserta didik perlu review, guru memberikan penguatan langkah mikro 2–5 menit dengan analogi sederhana sebelum masuk eksplorasi inti.'
      ),
      karakteristikMateri: String(
        sanitizedRaw?.identifikasi?.karakteristikMateri ||
          'Memuat pengetahuan esensial, aplikatif pada konteks keseharian, serta penguatan nilai dan karakter.'
      ),
      dimensiProfilLulusan: finalDpl,
    },
    desainPembelajaran: {
      capaianPembelajaran: meta.verbatimCpText,
      tujuanPembelajaran: tps,
      pemahamanBermakna: String(
        sanitizedRaw?.desainPembelajaran?.pemahamanBermakna ||
          `Penguasaan ${meta.topic} membekali peserta didik mengambil keputusan dan memecahkan persoalan nyata secara logis.`
      ),
      pertanyaanPemantik: Array.isArray(sanitizedRaw?.desainPembelajaran?.pertanyaanPemantik)
        ? sanitizedRaw.desainPembelajaran.pertanyaanPemantik.map(String).filter(Boolean)
        : [`Mengapa pemahaman tentang ${meta.topic} penting dalam kehidupan sehari-hari kita?`],
      praktikPedagogis: String(
        sanitizedRaw?.desainPembelajaran?.praktikPedagogis ||
          `Penerapan model ${effectiveModelLabel} terintegrasi prinsip Pembelajaran Mendalam (berkesadaran, bermakna, dan menggembirakan).`
      ),
      kemitraanPembelajaran: String(
        sanitizedRaw?.desainPembelajaran?.kemitraanPembelajaran ||
          'Kolaborasi antarpeserta didik dalam kelompok heterogen, peran Konsultan Kelompok (tutor sebaya), serta keterlibatan orang tua untuk refleksi belajar di rumah.'
      ),
      lingkunganPembelajaran: String(
        sanitizedRaw?.desainPembelajaran?.lingkunganPembelajaran ||
          'Iklim kelas aman secara psikologis (BBL Safe Space), inklusif, saling memuliakan, serta memberi ruang peserta didik mencoba dan berargumen tanpa takut salah.'
      ),
      pemanfaatanDigital: String(
        sanitizedRaw?.desainPembelajaran?.pemanfaatanDigital ||
          (meta.classroomMode === 'offline_papan'
            ? 'Opsional sebagai bahan bacaan atau pengayaan mandiri melalui Buku Digital EduOS di luar jam tatap muka.'
            : 'Pemanfaatan media visual, simulasi data interaktif, dan Buku Digital EduOS selama pembelajaran.')
      ),
    },
    pengalamanBelajar,
    ...(pertemuanSesi ? { pertemuanSesi } : {}),
    diferensiasi: {
      perluBimbingan: String(
        sanitizedRaw?.diferensiasi?.perluBimbingan ||
          'Intervensi 3–5 menit dengan memecah soal menjadi langkah mikro, kembali ke analogi lebih sederhana, atau memasangkan dengan tutor sebaya; tersinkron dengan Kotak Bantuan (contoh terisi sebagian) pada LKPD Bagian B dan Bagian C.'
      ),
      cukup: String(
        sanitizedRaw?.diferensiasi?.cukup ||
          'Mengikuti alur inti Bagian A hingga Bagian E secara berkelompok dengan umpan balik formatif langsung dari guru.'
      ),
      mahir: String(
        sanitizedRaw?.diferensiasi?.mahir ||
          'Tidak diberi soal rutin tambahan berangka besar; diberi peran Konsultan Kelompok atau tantangan membuat soal balik (reverse problem) yang tersinkron dengan Tantangan Level Bos di akhir LKPD Bagian E.'
      ),
    },
    observasiFormatif,
    asesmen: {
      assessmentAsLearning: String(
        sanitizedRaw?.asesmen?.assessmentAsLearning ||
          'Cek Mandiri pada akhir Bagian D dan Refleksi 1 Kalimat pada Bagian E (berkesadaran).'
      ),
      assessmentForLearning: String(
        sanitizedRaw?.asesmen?.assessmentForLearning ||
          'Observasi formatif non-grading (Belum Muncul | Mulai Muncul | Konsisten) pada Bagian A hingga Bagian D untuk pemetaan dan umpan balik waktu nyata.'
      ),
      assessmentOfLearning: String(
        sanitizedRaw?.asesmen?.assessmentOfLearning ||
          `Penilaian sumatif autentik Misi Dunia Nyata pada Bagian E menggunakan Rubrik Analitik 4 Level (batas tuntas: kriteria 3 - Baik / KKTP ${meta.kktp}).`
      ),
      contohSoalAtauTugas: Array.isArray(sanitizedRaw?.asesmen?.contohSoalAtauTugas)
        ? sanitizedRaw.asesmen.contohSoalAtauTugas
            .map((s: any) => String(s).replace(/^\s*\d+\.\s+/, '').trim())
            .filter(Boolean)
        : [`Analisislah satu permasalahan nyata terkait ${meta.topic}, jelaskan alasan keputusanmu, lalu tuliskan refleksi 1 kalimat.`],
      rubrikKktp,
    },
    remedialPengayaan: {
      remedial: String(
        sanitizedRaw?.remedialPengayaan?.remedial ||
          'Bimbingan ulang langkah mikro menggunakan contoh konkret dan Kotak Bantuan bagi peserta didik di bawah kriteria Baik.'
      ),
      pengayaan: String(
        sanitizedRaw?.remedialPengayaan?.pengayaan ||
          'Peran Konsultan Kelompok dan eksplorasi Tantangan Level Bos lintas konteks atau perancangan soal balik bagi peserta didik kriteria Sangat Baik.'
      ),
    },
    referensiRegulasi: [
      ...(style === 'gasing_bbl_dl'
        ? [`Standar Pedagogi Sekolah v1.2: GASING × Brain-Based Learning (BBL) × Deep Learning (${phaseCal.label})`]
        : []),
      'Permendikdasmen No. 10 & No. 13 Tahun 2025 (8 Dimensi Profil Lulusan & Pembelajaran Mendalam)',
      'Keputusan Kepala BSKAP No. 046/H/KR/2025 (Capaian Pembelajaran Resmi)',
      'Panduan Pembelajaran dan Asesmen (PPA) BSKAP Edisi Revisi Ke-3, Juli 2025',
    ],
  };

  // Run deterministic post-sanitization & automated validation checklist (6 checks from v1.2-complete + STEM audit)
  const cleanDoc = deepSanitizeScienceObject(doc);
  const formulaIssues = auditDocumentFormulas(cleanDoc);
  const totalStageMinutes = cleanDoc.pengalamanBelajar.reduce((s, st) => s + st.durasiMenit, 0);
  const hasAll5SyncIds = CANONICAL_SYNC_STAGES.every(
    (c, idx) => cleanDoc.pengalamanBelajar[idx]?.syncId === c.syncId
  );

  cleanDoc.validationChecklist = [
    {
      label: 'Seluruh 5 tahapan tersinkron RPP ↔ LKPD (Bagian A s.d. Bagian E) dengan label formal ramah baca',
      passed: hasAll5SyncIds,
    },
    {
      label: `Total alokasi waktu tepat ${totalMenit} menit (${totalJp} JP) sesuai proporsi tahapan`,
      passed: totalStageMinutes === totalMenit,
      note: `Aktual: ${totalStageMinutes} menit`,
    },
    {
      label: `Kalibrasi jenjang aktif (${phaseCal.label}: ${phaseCal.mencongakMode})`,
      passed: true,
    },
    {
      label: 'Bagian A–D formatif non-grading & Rubrik Sumatif 4 level khusus Bagian E (Misi Dunia Nyata)',
      passed:
        style !== 'gasing_bbl_dl' ||
        (Array.isArray(cleanDoc.observasiFormatif) &&
          cleanDoc.observasiFormatif.length === 4 &&
          cleanDoc.asesmen.rubrikKktp.length >= 3),
    },
    {
      label: 'Diferensiasi Scaffolding (Kotak Bantuan) & Pengayaan (Tantangan Level Bos) selaras',
      passed: Boolean(cleanDoc.diferensiasi.perluBimbingan && cleanDoc.diferensiasi.mahir),
    },
    {
      label: 'Audit EYD V & teks persamaan Matematika/Fisika/Kimia/Biologi bersih tanpa galat',
      passed: formulaIssues.length === 0,
      note: formulaIssues.length > 0 ? formulaIssues[0] : 'Bebas galat notasi',
    },
    ...(activeInnovation
      ? [
          {
            label: `Inovasi Pembelajaran Guru (${activeInnovation.mode === 'standalone' ? 'Mandiri' : 'Injeksi'}: ${activeInnovation.name}) terintegrasi sesuai langkah desain guru`,
            passed: Boolean(activeInnovation.designSteps && activeInnovation.designSteps.trim().length >= 25),
          },
        ]
      : []),
  ];

  return cleanDoc;
}
