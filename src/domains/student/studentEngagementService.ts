import {
  collection,
  doc,
  getDocs,
  getDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  addDoc,
  query,
  where,
} from 'firebase/firestore';
import { db } from '../../lib/firebase';
import type { RaportExtracurricularItem } from '../academic/raportUtils';

/**
 * 2-Way Student Engagement & Talent Domain Service
 *
 * Collections in `app_documents` (strictly multi-tenant via `tenantId`, full Virtual & /demo parity):
 * 1. `lesson_reflections`      — Student Exit-Ticket feedback per attendance session (Siswa -> Guru -> KS)
 * 2. `extracurricular_catalog` — School extracurricular catalog (Kurikulum/Admin -> Siswa -> Pembina)
 * 3. `student_extracurriculars`— Student enrollment & coach grading (auto-flows into Wali Kelas E-Raport)
 * 4. `student_talent_profiles` — Interest clusters, Fase F elective preferences, career & verified portfolios
 * 5. `student_consultations`   — Structured subject Q&A + protected aspiration channel (Siswa <-> Guru/Wali Kelas)
 */

export const MAX_STUDENT_EXTRACURRICULARS = 2;

export type UnderstandingLevel = 1 | 2 | 3 | 4;
export type LessonPaceMood = 'menyenangkan' | 'pas' | 'terlalu_cepat' | 'butuh_contoh';

export const UNDERSTANDING_OPTIONS: Array<{
  value: UnderstandingLevel;
  label: string;
  shortLabel: string;
  scorePercent: number;
  badgeClass: string;
}> = [
  {
    value: 4,
    label: 'Sangat Paham',
    shortLabel: 'Sangat Paham',
    scorePercent: 100,
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  {
    value: 3,
    label: 'Paham',
    shortLabel: 'Paham',
    scorePercent: 80,
    badgeClass: 'bg-blue-50 text-blue-700 border-blue-200',
  },
  {
    value: 2,
    label: 'Masih Bingung Sebagian',
    shortLabel: 'Masih Bingung',
    scorePercent: 50,
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  {
    value: 1,
    label: 'Butuh Bimbingan Ulang',
    shortLabel: 'Butuh Bimbingan',
    scorePercent: 25,
    badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
  },
];

export const PACE_OPTIONS: Array<{ value: LessonPaceMood; label: string }> = [
  { value: 'menyenangkan', label: 'Menyenangkan & Jelas' },
  { value: 'pas', label: 'Ritme Pas' },
  { value: 'terlalu_cepat', label: 'Agak Terlalu Cepat' },
  { value: 'butuh_contoh', label: 'Butuh Contoh Nyata' },
];

export const SATISFACTION_SCALE_OPTIONS: Array<{
  value: UnderstandingLevel;
  label: string;
  percent: number;
}> = [
  { value: 1, label: 'Kurang', percent: 25 },
  { value: 2, label: 'Cukup', percent: 50 },
  { value: 3, label: 'Baik', percent: 75 },
  { value: 4, label: 'Sangat Baik', percent: 100 },
];

export const SATISFACTION_RUBRIC_ASPECTS = [
  {
    key: 'satisfactionClarity' as const,
    label: 'Kejelasan Penyampaian Guru',
    hint: 'Materi dijelaskan runtut, mudah diikuti, dan jelas.',
  },
  {
    key: 'satisfactionAtmosphere' as const,
    label: 'Suasana & Kenyamanan Kelas',
    hint: 'Suasana menyenangkan, suportif, dan aman untuk bertanya.',
  },
  {
    key: 'satisfactionRelevance' as const,
    label: 'Kebermanfaatan & Keterkaitan Nyata',
    hint: 'Terasa manfaatnya atau relevan dengan kehidupan nyata.',
  },
] as const;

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

export const EXTRACURRICULAR_CATEGORIES = [
  'Wajib',
  'Olahraga',
  'Seni & Budaya',
  'Sains & Teknologi',
  'Keagamaan',
  'Kepemimpinan',
] as const;

export type ExtracurricularCategory = (typeof EXTRACURRICULAR_CATEGORIES)[number];

export const EXTRACURRICULAR_PREDICATES = ['Sangat Baik', 'Baik', 'Cukup'] as const;

export const INTEREST_CLUSTERS = [
  'Sains & Olimpiade',
  'Teknologi, Coding & Robotika',
  'Seni, Musik & Desain Visual',
  'Olahraga & Bela Diri',
  'Bahasa, Jurnalistik & Debat',
  'Organisasi & Kepemimpinan',
  'Kewirausahaan & Bisnis',
  'Sosial, Lingkungan & Relawan',
] as const;

export const FASE_F_ELECTIVE_SUBJECTS = [
  'Matematika Tingkat Lanjut',
  'Fisika',
  'Kimia',
  'Biologi',
  'Informatika',
  'Ekonomi',
  'Sosiologi',
  'Geografi',
  'Antropologi',
  'Bahasa Inggris Tingkat Lanjut',
  'Bahasa Arab / Asing Lainnya',
  'Prakarya & Kewirausahaan',
] as const;

export const CAREER_GOALS = [
  'Melanjutkan Kuliah (PTN / PTS)',
  'Sekolah Kedinasan / TNI-Polri',
  'Bekerja / Vokasi Profesional',
  'Wirausaha / Industri Kreatif',
  'Masih Eksplorasi Minat',
] as const;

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

export interface ExtracurricularCatalogItem {
  id: string;
  tenantId: string;
  name: string;
  category: ExtracurricularCategory;
  coachTeacherId: string;
  coachTeacherName: string;
  scheduleDay: string;
  scheduleTime: string;
  location?: string;
  maxQuota: number;
  description?: string;
  isOpen: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface StudentExtracurricularEnrollment {
  id: string;
  tenantId: string;
  extracurricularId: string;
  extracurricularName: string;
  coachTeacherId: string;
  coachTeacherName: string;
  userId: string; // legacy compatibility with exportUtils/services
  studentId: string;
  studentName: string;
  className: string;
  status: 'active' | 'withdrawn';
  predicate: 'Sangat Baik' | 'Baik' | 'Cukup' | '';
  description: string;
  attendanceCount?: number;
  joinedAt: number;
  evaluatedAt?: number;
  updatedAt: number;
}

export interface StudentPortfolioItem {
  id: string;
  title: string;
  category: string;
  level: 'Sekolah' | 'Kabupaten/Kota' | 'Provinsi' | 'Nasional' | 'Mandiri';
  year: string;
  description: string;
  linkUrl?: string;
  verifiedStatus: 'pending' | 'verified' | 'rejected';
  verifiedBy?: string;
  verifiedAt?: number;
}

export interface StudentTalentProfile {
  id: string; // studentId
  tenantId: string;
  studentId: string;
  studentName: string;
  className: string;
  interestClusters: string[];
  strengthsNote: string;
  preferredElectives: string[];
  careerGoal: string;
  careerDetail: string;
  portfolios: StudentPortfolioItem[];
  updatedAt: number;
}

export interface StudentConsultationItem {
  id: string;
  tenantId: string;
  type: 'subject_question' | 'aspiration';
  studentId: string;
  studentName: string;
  className: string;
  isIdentityProtected: boolean;
  targetTeacherId?: string;
  targetTeacherName?: string;
  targetRole: 'teacher' | 'homeroom' | 'school';
  subject?: string;
  title: string;
  message: string;
  status: 'open' | 'replied' | 'resolved';
  replyText?: string;
  repliedByName?: string;
  repliedAt?: number;
  createdAt: number;
  updatedAt: number;
}

// ============================================================================
// Pure Aggregation & Mapping Utilities (Testable, Zero Side-Effects)
// ============================================================================

export function matchTenantScope(item: any, tenantId?: string): boolean {
  const tid = String(tenantId || '').trim();
  if (!tid || tid === 'default') return true;
  if (!item?.tenantId) return true;
  return String(item.tenantId) === tid;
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

export function computeSingleReflectionSatisfactionPercent(r: LessonReflection): number {
  const hasRubric =
    typeof r.satisfactionClarity === 'number' ||
    typeof r.satisfactionAtmosphere === 'number' ||
    typeof r.satisfactionRelevance === 'number';
  if (hasRubric) {
    const vals = [r.satisfactionClarity, r.satisfactionAtmosphere, r.satisfactionRelevance]
      .filter((v): v is UnderstandingLevel => typeof v === 'number' && v >= 1 && v <= 4);
    if (vals.length > 0) {
      return Math.round(
        vals.reduce((sum, v) => sum + satisfactionLevelToPercent(v), 0) / vals.length
      );
    }
  }
  // Graceful fallback for legacy reflections created before the 3-aspect rubric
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

const CLIENT_PRESENT_STATUSES = new Set(['H', 'HADIR', 'T', 'TERLAMBAT', 'PRESENT', 'LATE']);
const CLIENT_ABSENT_STATUSES = new Set(['S', 'SAKIT', 'I', 'IZIN', 'A', 'ALFA', 'ALPA', 'ABSENT']);

export function inspectStudentAttendanceInLog(
  attendanceLog: Record<string, any> | null | undefined,
  studentId: string
): {
  eligibility: 'present' | 'absent' | 'not_listed';
  rawStatus: string | null;
  presentCount: number;
} {
  if (!attendanceLog) {
    return { eligibility: 'not_listed', rawStatus: null, presentCount: 0 };
  }
  const list = Array.isArray(attendanceLog.students)
    ? attendanceLog.students
    : Array.isArray(attendanceLog.records)
      ? attendanceLog.records
      : [];

  let presentCount = 0;
  let eligibility: 'present' | 'absent' | 'not_listed' = 'not_listed';
  let rawStatus: string | null = null;
  const target = String(studentId || '').trim();

  for (const row of list) {
    if (!row || typeof row !== 'object') continue;
    const st = String(row.status || '').trim().toUpperCase();
    if (CLIENT_PRESENT_STATUSES.has(st)) presentCount++;
    const uid = String(row.uid || row.studentId || row.id || '').trim();
    if (target && uid === target) {
      rawStatus = st || null;
      if (CLIENT_PRESENT_STATUSES.has(st)) {
        eligibility = 'present';
      } else if (CLIENT_ABSENT_STATUSES.has(st)) {
        eligibility = 'absent';
      }
    }
  }

  return { eligibility, rawStatus, presentCount };
}

export function isWithinReflectionWindowClient(
  sessionDateIso: string | null | undefined,
  nowMs = Date.now(),
  maxDays = REFLECTION_MAX_WINDOW_DAYS
): boolean {
  const raw = String(sessionDateIso || '').trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) return true;
  const parsedMs = Date.parse(`${raw}T23:59:59Z`);
  if (Number.isNaN(parsedMs)) return true;
  return (nowMs - parsedMs) / (24 * 60 * 60 * 1000) <= maxDays;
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

export function groupAnonymousNotes(notes: Array<string | undefined | null>): GroupedAnonymousNote[] {
  const bucket = new Map<string, GroupedAnonymousNote>();
  for (const raw of notes) {
    if (!isMeaningfulReflectionNote(raw)) continue;
    const display = String(raw || '').replace(/\s+/g, ' ').trim();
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

export interface TagBreakdownItem {
  id: string;
  label: string;
  count: number;
  percent: number;
}

export interface SessionReflectionSummary {
  attendanceLogId: string;
  date: string;
  className: string;
  subject: string;
  pertemuan?: string;
  materi?: string;
  responseCount: number;
  presentCountSnapshot?: number;
  avgUnderstandingPercent: number;
  avgSatisfactionPercent: number;
  avgClarityPercent: number;
  avgAtmospherePercent: number;
  avgRelevancePercent: number;
  needsHelpCount: number; // understanding <= 2
  unansweredQuestionsCount: number;
  topPace: LessonPaceMood | null;
  paceDistribution: Record<LessonPaceMood, number>;
  methodBreakdown: TagBreakdownItem[];
  barrierBreakdown: TagBreakdownItem[];
  groupedEasiestNotes: GroupedAnonymousNote[];
  groupedConfusionNotes: GroupedAnonymousNote[];
  groupedSuggestions: GroupedAnonymousNote[];
  totalMeaningfulNotes: number;
  /** Strictly anonymous aggregated notes (never paired with student names or individual scores) */
  anonymousNotes: string[];
  items: LessonReflection[];
}

export function summarizeReflectionsBySession(
  reflections: LessonReflection[]
): SessionReflectionSummary[] {
  const map = new Map<string, LessonReflection[]>();
  for (const r of reflections) {
    if (!r?.attendanceLogId) continue;
    const key = String(r.attendanceLogId);
    const list = map.get(key) || [];
    list.push(r);
    map.set(key, list);
  }

  const out: SessionReflectionSummary[] = [];
  for (const [logId, items] of map.entries()) {
    const first = items[0];
    const sumPct = items.reduce((s, r) => s + understandingToPercent(Number(r.understanding || 3)), 0);
    const avgUnderstandingPercent = Math.round(sumPct / items.length);

    const sumSat = items.reduce((s, r) => s + computeSingleReflectionSatisfactionPercent(r), 0);
    const avgSatisfactionPercent = Math.round(sumSat / items.length);

    const avgAspect = (key: 'satisfactionClarity' | 'satisfactionAtmosphere' | 'satisfactionRelevance') => {
      const vals = items
        .map((r) => r[key])
        .filter((v): v is UnderstandingLevel => typeof v === 'number' && v >= 1 && v <= 4);
      if (vals.length === 0) return avgSatisfactionPercent;
      return Math.round(vals.reduce((s, v) => s + satisfactionLevelToPercent(v), 0) / vals.length);
    };

    const needsHelpCount = items.filter((r) => Number(r.understanding || 3) <= 2).length;
    const unansweredQuestionsCount = items.filter(
      (r) => Boolean(String(r.questionToTeacher || '').trim()) && !String(r.teacherReply || '').trim()
    ).length;

    const paceDistribution: Record<LessonPaceMood, number> = {
      menyenangkan: 0,
      pas: 0,
      terlalu_cepat: 0,
      butuh_contoh: 0,
    };
    for (const r of items) {
      if (r.pace && paceDistribution[r.pace] !== undefined) {
        paceDistribution[r.pace]++;
      }
    }
    let topPace: LessonPaceMood | null = null;
    let bestCount = 0;
    for (const [p, c] of Object.entries(paceDistribution) as Array<[LessonPaceMood, number]>) {
      if (c > bestCount) {
        bestCount = c;
        topPace = p;
      }
    }

    // Method & Barrier quantitative breakdowns
    const methodCounts = new Map<string, number>();
    const barrierCounts = new Map<string, number>();
    for (const r of items) {
      if (Array.isArray(r.helpfulMethodTags)) {
        for (const t of new Set(r.helpfulMethodTags)) {
          methodCounts.set(t, (methodCounts.get(t) || 0) + 1);
        }
      }
      if (Array.isArray(r.barrierTags)) {
        for (const t of new Set(r.barrierTags)) {
          barrierCounts.set(t, (barrierCounts.get(t) || 0) + 1);
        }
      }
    }

    const methodBreakdown: TagBreakdownItem[] = REFLECTION_METHOD_OPTIONS.map((opt) => {
      const count = methodCounts.get(opt.id) || 0;
      return {
        id: opt.id,
        label: opt.label,
        count,
        percent: Math.round((count / Math.max(1, items.length)) * 100),
      };
    })
      .filter((x) => x.count > 0)
      .sort((a, b) => b.count - a.count);

    const barrierBreakdown: TagBreakdownItem[] = REFLECTION_BARRIER_OPTIONS.map((opt) => {
      const count = barrierCounts.get(opt.id) || 0;
      return {
        id: opt.id,
        label: opt.label,
        count,
        percent: Math.round((count / Math.max(1, items.length)) * 100),
      };
    })
      .filter((x) => x.count > 0)
      .sort((a, b) => b.count - a.count);

    const presentSnap = items.reduce(
      (max, r) => Math.max(max, Number(r.presentCountSnapshot || 0)),
      0
    );

    const groupedEasiestNotes = groupAnonymousNotes(items.map((r) => r.easiestPartNote));
    const groupedConfusionNotes = groupAnonymousNotes(
      items.flatMap((r) => [r.confusionNote, r.questionToTeacher])
    );
    const groupedSuggestions = groupAnonymousNotes(items.map((r) => r.nextMeetingSuggestion));

    const totalMeaningfulNotes =
      groupedEasiestNotes.reduce((s, n) => s + n.count, 0) +
      groupedConfusionNotes.reduce((s, n) => s + n.count, 0) +
      groupedSuggestions.reduce((s, n) => s + n.count, 0);

    const anonymousNotes = [
      ...groupedConfusionNotes.map((n) => (n.count > 1 ? `${n.text} (×${n.count})` : n.text)),
      ...groupedSuggestions.map((n) => (n.count > 1 ? `${n.text} (×${n.count})` : n.text)),
    ];

    out.push({
      attendanceLogId: logId,
      date: first.date || '',
      className: first.className || '',
      subject: first.subject || '',
      pertemuan: first.pertemuan,
      materi: first.materi,
      responseCount: items.length,
      ...(presentSnap > 0 ? { presentCountSnapshot: presentSnap } : {}),
      avgUnderstandingPercent,
      avgSatisfactionPercent,
      avgClarityPercent: avgAspect('satisfactionClarity'),
      avgAtmospherePercent: avgAspect('satisfactionAtmosphere'),
      avgRelevancePercent: avgAspect('satisfactionRelevance'),
      needsHelpCount,
      unansweredQuestionsCount,
      topPace,
      paceDistribution,
      methodBreakdown,
      barrierBreakdown,
      groupedEasiestNotes,
      groupedConfusionNotes,
      groupedSuggestions,
      totalMeaningfulNotes,
      anonymousNotes,
      items: [...items].sort((a, b) => Number(b.updatedAt || 0) - Number(a.updatedAt || 0)),
    });
  }

  return out.sort((a, b) => b.date.localeCompare(a.date));
}

export interface MonthlyTeacherSatisfactionRow {
  teacherKey: string;
  teacherId: string;
  teacherName: string;
  subjects: string[];
  classes: string[];
  sessionCount: number;
  responseCount: number;
  avgSatisfactionPercent: number;
  avgUnderstandingPercent: number;
  avgClarityPercent: number;
  avgAtmospherePercent: number;
  avgRelevancePercent: number;
  topMethodLabel?: string;
  topBarrierLabel?: string;
  meaningfulNotesCount: number;
  hasEnoughSample: boolean;
  status: 'insufficient_sample' | 'sangat_baik' | 'baik' | 'perlu_coaching';
}

/**
 * Aggregates 100% anonymous monthly learning satisfaction & understanding per teacher
 * for the Principal Dashboard (includes Minimum Sample Guard >= 3 responses for fairness).
 */
export function summarizeMonthlyTeacherSatisfaction(
  reflections: LessonReflection[],
  monthYm?: string
): {
  rows: MonthlyTeacherSatisfactionRow[];
  totalResponses: number;
  totalSessions: number;
  schoolAvgSatisfactionPercent: number | null;
  schoolAvgUnderstandingPercent: number | null;
} {
  const cleanYm = String(monthYm || '').trim();
  const filtered = (reflections || []).filter((r) => {
    if (!r) return false;
    if (!cleanYm) return true;
    return String(r.date || '').startsWith(cleanYm);
  });

  if (filtered.length === 0) {
    return {
      rows: [],
      totalResponses: 0,
      totalSessions: 0,
      schoolAvgSatisfactionPercent: null,
      schoolAvgUnderstandingPercent: null,
    };
  }

  const byTeacher = new Map<string, LessonReflection[]>();
  const allSessions = new Set<string>();
  for (const r of filtered) {
    if (r.attendanceLogId) allSessions.add(String(r.attendanceLogId));
    const key = String(r.teacherId || r.teacherName || 'unknown').trim().toLowerCase();
    const arr = byTeacher.get(key) || [];
    arr.push(r);
    byTeacher.set(key, arr);
  }

  const rows: MonthlyTeacherSatisfactionRow[] = [];
  for (const [teacherKey, list] of byTeacher.entries()) {
    const first = list[0];
    const sessions = new Set(list.map((r) => r.attendanceLogId).filter(Boolean));
    const subjects = Array.from(new Set(list.map((r) => String(r.subject || '').trim()).filter(Boolean)));
    const classes = Array.from(new Set(list.map((r) => String(r.className || '').trim()).filter(Boolean)));

    const avgSatisfactionPercent = Math.round(
      list.reduce((s, r) => s + computeSingleReflectionSatisfactionPercent(r), 0) / list.length
    );
    const avgUnderstandingPercent = Math.round(
      list.reduce((s, r) => s + understandingToPercent(Number(r.understanding || 3)), 0) / list.length
    );
    const avgAspect = (key: 'satisfactionClarity' | 'satisfactionAtmosphere' | 'satisfactionRelevance') => {
      const vals = list
        .map((r) => r[key])
        .filter((v): v is UnderstandingLevel => typeof v === 'number' && v >= 1 && v <= 4);
      if (vals.length === 0) return avgSatisfactionPercent;
      return Math.round(vals.reduce((s, v) => s + satisfactionLevelToPercent(v), 0) / vals.length);
    };

    const methodCounts = new Map<string, number>();
    const barrierCounts = new Map<string, number>();
    let meaningfulNotesCount = 0;
    for (const r of list) {
      if (Array.isArray(r.helpfulMethodTags)) {
        for (const t of new Set(r.helpfulMethodTags)) {
          methodCounts.set(t, (methodCounts.get(t) || 0) + 1);
        }
      }
      if (Array.isArray(r.barrierTags)) {
        for (const t of new Set(r.barrierTags)) {
          if (t !== 'tidak_ada') barrierCounts.set(t, (barrierCounts.get(t) || 0) + 1);
        }
      }
      if (isMeaningfulReflectionNote(r.easiestPartNote)) meaningfulNotesCount++;
      if (isMeaningfulReflectionNote(r.confusionNote)) meaningfulNotesCount++;
      if (isMeaningfulReflectionNote(r.nextMeetingSuggestion)) meaningfulNotesCount++;
    }
    const topMethodId = Array.from(methodCounts.entries()).sort((a, b) => b[1] - a[1])[0]?.[0];
    const topBarrierId = Array.from(barrierCounts.entries()).sort((a, b) => b[1] - a[1])[0]?.[0];
    const topMethodLabel = REFLECTION_METHOD_OPTIONS.find((o) => o.id === topMethodId)?.label;
    const topBarrierLabel = REFLECTION_BARRIER_OPTIONS.find((o) => o.id === topBarrierId)?.label;

    const hasEnoughSample = list.length >= PRINCIPAL_MIN_SAMPLE_RESPONSES;
    const status: MonthlyTeacherSatisfactionRow['status'] = !hasEnoughSample
      ? 'insufficient_sample'
      : avgSatisfactionPercent >= 85
        ? 'sangat_baik'
        : avgSatisfactionPercent >= 70
          ? 'baik'
          : 'perlu_coaching';

    rows.push({
      teacherKey,
      teacherId: String(first.teacherId || ''),
      teacherName: String(first.teacherName || 'Guru Mapel'),
      subjects,
      classes,
      sessionCount: sessions.size,
      responseCount: list.length,
      avgSatisfactionPercent,
      avgUnderstandingPercent,
      avgClarityPercent: avgAspect('satisfactionClarity'),
      avgAtmospherePercent: avgAspect('satisfactionAtmosphere'),
      avgRelevancePercent: avgAspect('satisfactionRelevance'),
      ...(topMethodLabel ? { topMethodLabel } : {}),
      ...(topBarrierLabel ? { topBarrierLabel } : {}),
      meaningfulNotesCount,
      hasEnoughSample,
      status,
    });
  }

  rows.sort((a, b) => {
    if (a.hasEnoughSample !== b.hasEnoughSample) return a.hasEnoughSample ? -1 : 1;
    return b.avgSatisfactionPercent - a.avgSatisfactionPercent || b.responseCount - a.responseCount;
  });

  const schoolAvgSatisfactionPercent = Math.round(
    filtered.reduce((s, r) => s + computeSingleReflectionSatisfactionPercent(r), 0) / filtered.length
  );
  const schoolAvgUnderstandingPercent = Math.round(
    filtered.reduce((s, r) => s + understandingToPercent(Number(r.understanding || 3)), 0) / filtered.length
  );

  return {
    rows,
    totalResponses: filtered.length,
    totalSessions: allSessions.size,
    schoolAvgSatisfactionPercent,
    schoolAvgUnderstandingPercent,
  };
}

export function mapEnrollmentsToRaportExtracurriculars(
  enrollments: StudentExtracurricularEnrollment[]
): RaportExtracurricularItem[] {
  return enrollments
    .filter((e) => e && e.status !== 'withdrawn' && String(e.extracurricularName || '').trim())
    .map((e, idx) => ({
      id: String(e.id || e.extracurricularId || `ek_${idx}`),
      name: String(e.extracurricularName).trim(),
      predicate: e.predicate || 'Baik',
      description:
        String(e.description || '').trim() ||
        `Aktif mengikuti kegiatan ekstrakurikuler ${e.extracurricularName} dengan baik.`,
    }));
}

export function validateExtracurricularJoin(params: {
  catalogItem: ExtracurricularCatalogItem;
  currentActiveEnrollmentsForStudent: StudentExtracurricularEnrollment[];
  currentActiveCountInCatalogItem: number;
}): { ok: boolean; error?: string } {
  const { catalogItem, currentActiveEnrollmentsForStudent, currentActiveCountInCatalogItem } = params;
  if (!catalogItem.isOpen) {
    return { ok: false, error: 'Pendaftaran ekstrakurikuler ini sedang ditutup oleh sekolah.' };
  }
  const alreadyJoined = currentActiveEnrollmentsForStudent.some(
    (e) => e.extracurricularId === catalogItem.id && e.status === 'active'
  );
  if (alreadyJoined) {
    return { ok: false, error: 'Anda sudah terdaftar di ekstrakurikuler ini.' };
  }
  if (currentActiveEnrollmentsForStudent.length >= MAX_STUDENT_EXTRACURRICULARS) {
    return {
      ok: false,
      error: `Maksimal memilih ${MAX_STUDENT_EXTRACURRICULARS} ekstrakurikuler aktif. Keluar dari salah satu jika ingin mengganti.`,
    };
  }
  if (catalogItem.maxQuota > 0 && currentActiveCountInCatalogItem >= catalogItem.maxQuota) {
    return { ok: false, error: 'Kuota peserta ekstrakurikuler ini sudah penuh.' };
  }
  return { ok: true };
}

export interface TalentSchoolAnalytics {
  totalProfiles: number;
  clusterCounts: Array<{ name: string; count: number }>;
  electiveCounts: Array<{ name: string; count: number }>;
  careerCounts: Array<{ name: string; count: number }>;
  pendingPortfoliosCount: number;
  verifiedPortfoliosCount: number;
}

export function aggregateSchoolTalentAnalytics(
  profiles: StudentTalentProfile[]
): TalentSchoolAnalytics {
  const clusterMap = new Map<string, number>();
  const electiveMap = new Map<string, number>();
  const careerMap = new Map<string, number>();
  let pendingPortfoliosCount = 0;
  let verifiedPortfoliosCount = 0;

  for (const p of profiles) {
    for (const c of p.interestClusters || []) {
      const k = String(c || '').trim();
      if (k) clusterMap.set(k, (clusterMap.get(k) || 0) + 1);
    }
    for (const el of p.preferredElectives || []) {
      const k = String(el || '').trim();
      if (k) electiveMap.set(k, (electiveMap.get(k) || 0) + 1);
    }
    if (p.careerGoal) {
      careerMap.set(p.careerGoal, (careerMap.get(p.careerGoal) || 0) + 1);
    }
    for (const pf of p.portfolios || []) {
      if (pf.verifiedStatus === 'verified') verifiedPortfoliosCount += 1;
      else if (pf.verifiedStatus === 'pending') pendingPortfoliosCount += 1;
    }
  }

  const toSorted = (m: Map<string, number>) =>
    Array.from(m.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count);

  return {
    totalProfiles: profiles.length,
    clusterCounts: toSorted(clusterMap),
    electiveCounts: toSorted(electiveMap),
    careerCounts: toSorted(careerMap),
    pendingPortfoliosCount,
    verifiedPortfoliosCount,
  };
}

// ============================================================================
// Multi-Tenant Firestore / MySQL Document Operations
// ============================================================================

export async function listLessonReflections(tenantId?: string): Promise<LessonReflection[]> {
  const snap = await getDocs(collection(db, 'lesson_reflections'));
  return snap.docs
    .map((d) => ({ id: d.id, ...(d.data() as any) }) as LessonReflection)
    .filter((r) => matchTenantScope(r, tenantId))
    .sort((a, b) => Number(b.updatedAt || b.createdAt || 0) - Number(a.updatedAt || a.createdAt || 0));
}

export async function listMyLessonReflections(
  studentId: string,
  tenantId?: string
): Promise<LessonReflection[]> {
  if (!studentId) return [];
  const snap = await getDocs(
    query(collection(db, 'lesson_reflections'), where('studentId', '==', studentId))
  );
  return snap.docs
    .map((d) => ({ id: d.id, ...(d.data() as any) }) as LessonReflection)
    .filter((r) => matchTenantScope(r, tenantId))
    .sort((a, b) => Number(b.updatedAt || b.createdAt || 0) - Number(a.updatedAt || a.createdAt || 0));
}

export async function saveLessonReflection(
  payload: Omit<LessonReflection, 'id' | 'createdAt' | 'updatedAt'> & { createdAt?: number }
): Promise<LessonReflection> {
  const id = `${payload.attendanceLogId}_${payload.studentId}`;
  const now = Date.now();
  const docData: LessonReflection = {
    ...payload,
    isAnonymous: true,
    id,
    createdAt: payload.createdAt || now,
    updatedAt: now,
  };
  await setDoc(doc(db, 'lesson_reflections', id), docData, { merge: true });
  return docData;
}

export async function replyLessonReflection(reflectionId: string, replyText: string): Promise<void> {
  const now = Date.now();
  await updateDoc(doc(db, 'lesson_reflections', reflectionId), {
    teacherReply: replyText.trim(),
    teacherRepliedAt: now,
    updatedAt: now,
  });
}

export async function listExtracurricularCatalog(
  tenantId?: string
): Promise<ExtracurricularCatalogItem[]> {
  const snap = await getDocs(collection(db, 'extracurricular_catalog'));
  return snap.docs
    .map((d) => ({ id: d.id, ...(d.data() as any) }) as ExtracurricularCatalogItem)
    .filter((item) => matchTenantScope(item, tenantId))
    .sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')));
}

export async function saveExtracurricularCatalogItem(
  item: Omit<ExtracurricularCatalogItem, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }
): Promise<string> {
  const now = Date.now();
  if (item.id) {
    await setDoc(
      doc(db, 'extracurricular_catalog', item.id),
      { ...item, updatedAt: now },
      { merge: true }
    );
    return item.id;
  }
  const ref = await addDoc(collection(db, 'extracurricular_catalog'), {
    ...item,
    createdAt: now,
    updatedAt: now,
  });
  return ref.id;
}

export async function deleteExtracurricularCatalogItem(id: string): Promise<void> {
  await deleteDoc(doc(db, 'extracurricular_catalog', id));
}

export async function listStudentExtracurriculars(
  tenantId?: string
): Promise<StudentExtracurricularEnrollment[]> {
  const snap = await getDocs(collection(db, 'student_extracurriculars'));
  return snap.docs
    .map((d) => ({ id: d.id, ...(d.data() as any) }) as StudentExtracurricularEnrollment)
    .filter((e) => matchTenantScope(e, tenantId));
}

export async function enrollStudentExtracurricular(params: {
  tenantId: string;
  catalogItem: ExtracurricularCatalogItem;
  studentId: string;
  studentName: string;
  className: string;
}): Promise<StudentExtracurricularEnrollment> {
  const id = `${params.catalogItem.id}_${params.studentId}`;
  const now = Date.now();
  const enrollment: StudentExtracurricularEnrollment = {
    id,
    tenantId: params.tenantId,
    extracurricularId: params.catalogItem.id,
    extracurricularName: params.catalogItem.name,
    coachTeacherId: params.catalogItem.coachTeacherId,
    coachTeacherName: params.catalogItem.coachTeacherName,
    userId: params.studentId,
    studentId: params.studentId,
    studentName: params.studentName,
    className: params.className,
    status: 'active',
    predicate: '',
    description: '',
    attendanceCount: 0,
    joinedAt: now,
    updatedAt: now,
  };
  await setDoc(doc(db, 'student_extracurriculars', id), enrollment, { merge: true });
  return enrollment;
}

export async function withdrawStudentExtracurricular(enrollmentId: string): Promise<void> {
  await updateDoc(doc(db, 'student_extracurriculars', enrollmentId), {
    status: 'withdrawn',
    updatedAt: Date.now(),
  });
}

export async function gradeStudentExtracurricular(
  enrollmentId: string,
  data: { predicate: 'Sangat Baik' | 'Baik' | 'Cukup'; description: string; attendanceCount?: number }
): Promise<void> {
  const now = Date.now();
  await updateDoc(doc(db, 'student_extracurriculars', enrollmentId), {
    predicate: data.predicate,
    description: data.description.trim(),
    ...(data.attendanceCount !== undefined ? { attendanceCount: data.attendanceCount } : {}),
    evaluatedAt: now,
    updatedAt: now,
  });
}

export async function getStudentTalentProfile(
  studentId: string
): Promise<StudentTalentProfile | null> {
  const snap = await getDoc(doc(db, 'student_talent_profiles', studentId));
  if (!snap.exists()) return null;
  return { id: snap.id, ...(snap.data() as any) } as StudentTalentProfile;
}

export async function listStudentTalentProfiles(
  tenantId?: string
): Promise<StudentTalentProfile[]> {
  const snap = await getDocs(collection(db, 'student_talent_profiles'));
  return snap.docs
    .map((d) => ({ id: d.id, ...(d.data() as any) }) as StudentTalentProfile)
    .filter((p) => matchTenantScope(p, tenantId));
}

export async function saveStudentTalentProfile(
  profile: Omit<StudentTalentProfile, 'id' | 'updatedAt'>
): Promise<StudentTalentProfile> {
  const now = Date.now();
  const full: StudentTalentProfile = {
    ...profile,
    id: profile.studentId,
    updatedAt: now,
  };
  await setDoc(doc(db, 'student_talent_profiles', profile.studentId), full, { merge: true });
  return full;
}

export async function verifyStudentPortfolioItem(params: {
  studentId: string;
  portfolioId: string;
  verifiedStatus: 'verified' | 'rejected';
  verifiedBy: string;
}): Promise<void> {
  const existing = await getStudentTalentProfile(params.studentId);
  if (!existing) return;
  const now = Date.now();
  const updatedPortfolios = (existing.portfolios || []).map((pf) =>
    pf.id === params.portfolioId
      ? {
          ...pf,
          verifiedStatus: params.verifiedStatus,
          verifiedBy: params.verifiedBy,
          verifiedAt: now,
        }
      : pf
  );
  await updateDoc(doc(db, 'student_talent_profiles', params.studentId), {
    portfolios: updatedPortfolios,
    updatedAt: now,
  });
}

export async function listStudentConsultations(
  tenantId?: string
): Promise<StudentConsultationItem[]> {
  const snap = await getDocs(collection(db, 'student_consultations'));
  return snap.docs
    .map((d) => ({ id: d.id, ...(d.data() as any) }) as StudentConsultationItem)
    .filter((c) => matchTenantScope(c, tenantId))
    .sort((a, b) => Number(b.updatedAt || b.createdAt || 0) - Number(a.updatedAt || a.createdAt || 0));
}

export async function createStudentConsultation(
  payload: Omit<StudentConsultationItem, 'id' | 'status' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  const now = Date.now();
  const ref = await addDoc(collection(db, 'student_consultations'), {
    ...payload,
    status: 'open',
    createdAt: now,
    updatedAt: now,
  });
  return ref.id;
}

export async function replyStudentConsultation(
  consultationId: string,
  params: { replyText: string; repliedByName: string; status?: 'replied' | 'resolved' }
): Promise<void> {
  const now = Date.now();
  await updateDoc(doc(db, 'student_consultations', consultationId), {
    replyText: params.replyText.trim(),
    repliedByName: params.repliedByName,
    repliedAt: now,
    status: params.status || 'replied',
    updatedAt: now,
  });
}
