export type RppInnovationMode = 'none' | 'inject' | 'standalone';

export type RppInnovationTargetStage =
  | 'ALL'
  | 'STAGE_1_GATE'
  | 'STAGE_2_CONCRETE'
  | 'STAGE_3_ABSTRACT'
  | 'STAGE_4_REFLEX'
  | 'STAGE_5_TRANSFER';

export interface RppPedagogicalInnovation {
  mode: RppInnovationMode;
  /** Name of the custom learning model or injected pedagogical technique */
  name: string;
  /** For mode === 'inject': which RPP/LKPD stage receives the injected innovation */
  targetStage?: RppInnovationTargetStage;
  /** MANDATORY whenever mode !== 'none': concrete teacher-designed learning steps / syntax */
  designSteps: string;
  /** Optional media, classroom tools, or student output specific to the innovation */
  mediaOrOutput?: string;
}

export const MIN_INNOVATION_NAME_LENGTH = 3;
export const MIN_INNOVATION_DESIGN_STEPS_LENGTH = 25;

export const RPP_INNOVATION_TARGET_STAGE_LABELS: Record<RppInnovationTargetStage, string> = {
  ALL: 'Seluruh Alur Pembelajaran (Bagian A–E)',
  STAGE_1_GATE: 'Bagian A — Pendahuluan / Pemanasan & Pemantik',
  STAGE_2_CONCRETE: 'Bagian B — Eksplorasi Konkret & Pengamatan',
  STAGE_3_ABSTRACT: 'Bagian C — Penemuan Pola & Abstraksi Konsep',
  STAGE_4_REFLEX: 'Bagian D — Latihan Cepat & Cek Mandiri',
  STAGE_5_TRANSFER: 'Bagian E — Aplikasi Dunia Nyata, Penyajian & Refleksi',
};

export const VALID_INNOVATION_TARGET_STAGES = new Set<string>(
  Object.keys(RPP_INNOVATION_TARGET_STAGE_LABELS)
);

export const INNOVATION_INJECT_QUICK_NAMES = [
  'Gallery Walk',
  'Think-Pair-Share',
  'Jigsaw',
  'Roleplay / Simulasi Peran',
  'Station Rotation',
  'Debat Pro-Kontra',
  'Snowball Throwing',
  'Kearifan Lokal / Permainan Tradisional',
] as const;

export const INNOVATION_STANDALONE_QUICK_NAMES = [
  'Design Thinking',
  'Flipped Classroom',
  'Socratic Seminar',
  'Teaching Factory (TEFA)',
  'Service Learning',
  'Case-Based Learning',
] as const;

export interface RppInnovationValidationResult {
  valid: boolean;
  error?: string;
  normalized?: RppPedagogicalInnovation;
}

/**
 * Procedurally validates teacher pedagogical innovation input.
 * Shared identically by frontend UI and backend RPP APIs:
 * whenever `mode` is 'inject' or 'standalone', the teacher MUST supply BOTH
 * a clear innovation name AND concrete learning steps / instructional design (`designSteps`).
 */
export function validateRppInnovation(raw: any): RppInnovationValidationResult {
  if (!raw || typeof raw !== 'object') {
    return { valid: true, normalized: undefined };
  }

  const rawMode = String(raw.mode || 'none').trim().toLowerCase();
  if (rawMode === 'none' || rawMode === '') {
    return { valid: true, normalized: undefined };
  }

  if (rawMode !== 'inject' && rawMode !== 'standalone') {
    return {
      valid: false,
      error: 'Mode inovasi pembelajaran tidak valid. Pilih Injeksi ke Model Utama atau Model Inovasi Mandiri.',
    };
  }

  const name = String(raw.name || '').trim().replace(/\s+/g, ' ').slice(0, 120);
  if (name.length < MIN_INNOVATION_NAME_LENGTH) {
    return {
      valid: false,
      error: 'Nama model atau teknik inovasi pembelajaran wajib diisi (minimal 3 karakter).',
    };
  }

  const designSteps = String(raw.designSteps || '').trim().slice(0, 2000);
  const compactSteps = designSteps.replace(/\s+/g, ' ');
  if (compactSteps.length < MIN_INNOVATION_DESIGN_STEPS_LENGTH) {
    return {
      valid: false,
      error: `Guru yang berinovasi wajib menuliskan langkah / desain pembelajarannya secara jelas (minimal ${MIN_INNOVATION_DESIGN_STEPS_LENGTH} karakter, misalnya urutan aktivitas guru & murid) agar AI menyusun RPP dan LKPD sesuai rancangan Anda.`,
    };
  }

  const rawTargetStage = String(raw.targetStage || 'ALL').trim().toUpperCase();
  const targetStage: RppInnovationTargetStage =
    rawMode === 'inject' && VALID_INNOVATION_TARGET_STAGES.has(rawTargetStage)
      ? (rawTargetStage as RppInnovationTargetStage)
      : 'ALL';

  const mediaOrOutput = String(raw.mediaOrOutput || '').trim().slice(0, 300);

  return {
    valid: true,
    normalized: {
      mode: rawMode,
      name,
      targetStage,
      designSteps,
      ...(mediaOrOutput ? { mediaOrOutput } : {}),
    },
  };
}

/**
 * Formats the official model label displayed on RPP identity header and archive badges.
 */
export function formatRppModelWithInnovationLabel(
  baseModelLabel: string,
  innovation?: RppPedagogicalInnovation
): string {
  if (!innovation || innovation.mode === 'none') {
    return baseModelLabel;
  }
  if (innovation.mode === 'standalone') {
    return `${innovation.name} (Model Inovasi Mandiri)`;
  }
  return `${baseModelLabel} + Injeksi: ${innovation.name}`;
}

/**
 * Builds the authoritative prompt directive block injected into both RPP and synced LKPD AI engines.
 */
export function buildRppInnovationPromptBlock(
  innovation: RppPedagogicalInnovation | undefined,
  baseModelLabel: string,
  targetDoc: 'rpp' | 'lkpd'
): string {
  if (!innovation || innovation.mode === 'none') return '';

  const stageTargetLabel =
    RPP_INNOVATION_TARGET_STAGE_LABELS[innovation.targetStage || 'ALL'] ||
    RPP_INNOVATION_TARGET_STAGE_LABELS.ALL;
  const mediaLine = innovation.mediaOrOutput
    ? `- Media / Alat / Produk Khusus Inovasi: ${innovation.mediaOrOutput}\n`
    : '';

  if (innovation.mode === 'standalone') {
    return `
INOVASI PEMBELAJARAN MANDIRI GURU (MODE BERDIRI SENDIRI — WAJIB DIIKUTI SEBAGAI SINTAKS UTAMA):
- Nama Model Inovasi Mandiri: ${innovation.name}
- Rancangan Langkah / Desain Pembelajaran Guru (WAJIB DIWUJUDKAN KONKRET):
"""
${innovation.designSteps}
"""
${mediaLine}- ATURAN WAJIB IMPLEMENTASI (${targetDoc === 'rpp' ? 'RPP / MODUL AJAR' : 'LKPD TERSINKRON'}):
  1. GANTIKAN sintaks model bawaan dengan langkah/desain pembelajaran inovasi guru di atas sebagai tulang punggung utama kegiatan belajar!
  2. Petakan secara natural seluruh langkah inovasi guru ke dalam 5 blok sinkronisasi Bagian A s.d. Bagian E (STAGE_1_GATE s.d. STAGE_5_TRANSFER) sehingga struktur RPP ↔ LKPD tetap sinkron 1-to-1, alokasi waktu tetap presisi, serta prinsip PPA 2025 (3 Prinsip Deep Learning, Backward Design, Formatif Non-Grading Bagian A–D, Sumatif Rubrik KKTP 4 Level Bagian E) tetap terpenuhi 100%.
  3. ${
    targetDoc === 'rpp'
      ? 'Pada "desainPembelajaran.praktikPedagogis", uraikan secara tegas penerapan model inovasi mandiri guru ini, dan pada "pengalamanBelajar" (aktivitasGuru & aktivitasMurid) jabarkan langkah konkret dari rancangan guru — DILARANG hanya menulis nama model di judul lalu isinya kembali ke template generik!'
      : 'Pada "tahapanLkpd", sediakan wadah kerja nyata siswa (instruksi, tabel/kanvas pencatatan, atau ruang aktivitas) yang benar-benar menjalankan langkah inovasi guru di atas secara 1-to-1 dengan RPP!'
  }
`;
  }

  // Mode: 'inject' (hybrid injection into existing base model)
  return `
INOVASI PEMBELAJARAN HYBRID GURU (MODE INJEKSI KE MODEL UTAMA — WAJIB TERINTEGRASI NYATA):
- Model Utama (Tulang Punggung): ${baseModelLabel}
- Teknik / Variasi Inovasi yang Di-injek: ${innovation.name}
- Tahap Sasaran Injeksi: ${stageTargetLabel}
- Rancangan Langkah / Desain Injeksi Guru (WAJIB DIWUJUDKAN KONKRET):
"""
${innovation.designSteps}
"""
${mediaLine}- ATURAN WAJIB IMPLEMENTASI (${targetDoc === 'rpp' ? 'RPP / MODUL AJAR' : 'LKPD TERSINKRON'}):
  1. Pertahankan tulang punggung model utama (${baseModelLabel}) dan struktur sinkronisasi Bagian A s.d. Bagian E, lalu SUNTIKKAN langkah/desain inovasi "${innovation.name}" secara konkret pada "${stageTargetLabel}".
  2. ${
    targetDoc === 'rpp'
      ? 'Pada "desainPembelajaran.praktikPedagogis", jelaskan integrasi model utama + injeksi inovasi guru. Pada "pengalamanBelajar" (aktivitasGuru & aktivitasMurid) di tahap sasaran, wajib tampak jelas skenario aktivitas sesuai rancangan langkah guru — DILARANG hanya menempelkan nama inovasi tanpa mengubah langkah aktivitas kelas!'
      : 'Pada "tahapanLkpd" di tahap sasaran, hadirkan instruksi kerja, tabel/kanvas, atau ruang aktivitas siswa yang benar-benar mewadahi teknik inovasi guru ini sehingga LKPD 100% sinkron dengan RPP!'
  }
  3. Tetap jaga 100% pagar pengaman PPA 2025 (TP terkunci Prota/Promes, kalibrasi fase, Formatif Non-Grading Bagian A–D, Sumatif Rubrik KKTP 4 Level Bagian E).
`;
}
