export type UnderstandingLevel = 1 | 2 | 3 | 4;
export type LessonPaceMood = 'menyenangkan' | 'pas' | 'terlalu_cepat' | 'butuh_contoh';

export const REFLECTION_MAX_WINDOW_DAYS = 7;
export const PRINCIPAL_MIN_SAMPLE_RESPONSES = 3;

export type ReflectionBarrierTag =
  | 'tidak_ada'
  | 'terlalu_cepat'
  | 'konsep_sulit'
  | 'kurang_contoh'
  | 'latihan_sulit'
  | 'kurang_fokus';

export type ReflectionMethodTag =
  | 'papan_tulis'
  | 'diskusi_kelompok'
  | 'latihan_lkpd'
  | 'praktik'
  | 'video_visual'
  | 'tanya_jawab';

export const REFLECTION_BARRIER_OPTIONS: Array<{ id: ReflectionBarrierTag; label: string }> = [
  { id: 'tidak_ada', label: 'Tidak ada kendala' },
  { id: 'terlalu_cepat', label: 'Penjelasan terlalu cepat' },
  { id: 'konsep_sulit', label: 'Konsep / istilah sulit' },
  { id: 'kurang_contoh', label: 'Kurang contoh nyata' },
  { id: 'latihan_sulit', label: 'Latihan terlalu sulit' },
  { id: 'kurang_fokus', label: 'Suasana kurang fokus' },
];

export const REFLECTION_METHOD_OPTIONS: Array<{ id: ReflectionMethodTag; label: string }> = [
  { id: 'papan_tulis', label: 'Penjelasan Papan Tulis' },
  { id: 'diskusi_kelompok', label: 'Diskusi Kelompok' },
  { id: 'latihan_lkpd', label: 'Latihan Soal / LKPD' },
  { id: 'praktik', label: 'Praktik / Percobaan' },
  { id: 'video_visual', label: 'Video / Slide Visual' },
  { id: 'tanya_jawab', label: 'Tanya Jawab / Game' },
];

export interface LessonReflection {
  id: string;
  tenantId: string;
  attendanceLogId: string;
  date: string; // YYYY-MM-DD
  className: string;
  subject: string;
  pertemuan?: string;
  materi?: string;
  teacherId: string;
  teacherName: string;
  studentId: string;
  studentName: string;
  isAnonymous: boolean;
  understanding: UnderstandingLevel;
  /** 3-aspect simple PPA 2025 satisfaction rubric (1..4 each = 25%..100%) */
  satisfactionClarity?: UnderstandingLevel;
  satisfactionAtmosphere?: UnderstandingLevel;
  satisfactionRelevance?: UnderstandingLevel;
  /** Snapshot of present student count in that session for participation rate display */
  presentCountSnapshot?: number;
  pace: LessonPaceMood;
  /** Q1 qualitative: Bagian yang paling mudah dipahami */
  easiestPartNote?: string;
  /** Q2 quantitative chips: Kendala belajar */
  barrierTags?: ReflectionBarrierTag[];
  /** Q2 qualitative: Bagian yang masih membingungkan / terlalu cepat */
  confusionNote?: string;
  /** Q3 quantitative chips: Aktivitas / metode paling membantu */
  helpfulMethodTags?: ReflectionMethodTag[];
  /** Q4 qualitative: Saran 1 hal agar pertemuan berikutnya lebih nyaman */
  nextMeetingSuggestion?: string;
  questionToTeacher?: string;
  teacherReply?: string;
  teacherRepliedAt?: number;
  createdAt: number;
  updatedAt: number;
}

export interface QualitativeReflectionAiSummaryClient {
  kekuatanHariIni: Array<{ tema: string; frekuensiLabel: string }>;
  kendalaUtama: Array<{
    tema: string;
    frekuensiLabel: string;
    tingkat: 'dominan' | 'sedang' | 'minoritas';
  }>;
  aksiPertemuanBerikutnya: string[];
  sorotanPembinaan?: string | null;
  noteCount: number;
  generatedAt: number;
  source: 'ai' | 'deterministic_fallback';
  model?: string;
  contentHash: string;
}

export function understandingToPercent(level: number): number {
  if (level >= 4) return 100;
  if (level === 3) return 80;
  if (level === 2) return 50;
  return 25;
}

export function satisfactionLevelToPercent(level?: number | null): number {
  const n = Number(level || 0);
  if (n >= 4) return 100;
  if (n === 3) return 75;
  if (n === 2) return 50;
  if (n === 1) return 25;
  return 75;
}

export function computeSingleReflectionSatisfactionPercent(r: Partial<LessonReflection>): number {
  const hasRubric =
    typeof r.satisfactionClarity === 'number' ||
    typeof r.satisfactionAtmosphere === 'number' ||
    typeof r.satisfactionRelevance === 'number';
  if (hasRubric) {
    const vals = [r.satisfactionClarity, r.satisfactionAtmosphere, r.satisfactionRelevance].filter(
      (v): v is UnderstandingLevel => typeof v === 'number' && v >= 1 && v <= 4
    );
    if (vals.length > 0) {
      return Math.round(
        vals.reduce((sum, v) => sum + satisfactionLevelToPercent(v), 0) / vals.length
      );
    }
  }
  const paceScore =
    r.pace === 'menyenangkan'
      ? 95
      : r.pace === 'pas'
        ? 80
        : r.pace === 'butuh_contoh'
          ? 65
          : 55;
  return Math.round((understandingToPercent(Number(r.understanding || 3)) + paceScore) / 2);
}

const NOISE_NOTE_RE =
  /^(\s*[-_.–—!?/]+\s*|tidak\s*ada|tdk\s*ada|ga\s*ada|gak\s*ada|enggak\s*ada|nggak\s*ada|aman|aman\s*aja|aman\s*kok|sudah\s*cukup|cukup|cukup\s*baik|sudah\s*baik|baik|bagus|oke|ok|sip|mantap|paham|sudah\s*paham|nothing|none|n\/a|\s*)$/i;

export function isMeaningfulReflectionNote(raw: unknown): boolean {
  const clean = String(raw || '')
    .replace(/\s+/g, ' ')
    .trim();
  if (clean.length < 4) return false;
  return !NOISE_NOTE_RE.test(clean);
}

export interface GroupedAnonymousNote {
  text: string;
  count: number;
}

export function groupAnonymousNotes(
  notes: Array<string | undefined | null>
): GroupedAnonymousNote[] {
  const bucket = new Map<string, GroupedAnonymousNote>();
  for (const raw of notes) {
    if (!isMeaningfulReflectionNote(raw)) continue;
    const display = String(raw || '')
      .replace(/\s+/g, ' ')
      .trim();
    const normKey = display
      .toLowerCase()
      .replace(/[.,!?;:'"()]+/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (!normKey) continue;
    const existing = bucket.get(normKey);
    if (existing) {
      existing.count += 1;
    } else {
      bucket.set(normKey, { text: display, count: 1 });
    }
  }
  return Array.from(bucket.values()).sort(
    (a, b) => b.count - a.count || a.text.localeCompare(b.text)
  );
}
