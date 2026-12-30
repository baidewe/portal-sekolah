import { computeTeacherComplianceRows } from './teacherComplianceUtils';
import {
  computeSingleReflectionSatisfactionPercent,
  PRINCIPAL_MIN_SAMPLE_RESPONSES,
} from '../student/reflectionTypesAndUtils';
import {
  normalizeCalendarEvent,
  doesEventAffectClass,
  parseIsoDateRange,
  expandIsoDateRange,
} from '../../lib/academicCalendarUtils';

/**
 * Pure Deterministic 6-Pillar Teacher Performance & Book Innovation Engine (IPKG v2)
 *
 * Option B — Cumulative Fair Scoring (Anti-Inflation) + Calendar-Scheduled TP RPP Coverage:
 *   4 Teacher-Controlled Mandatory Pillars (75 pts cumulative — NEVER inflated when empty):
 *     1. Disiplin SOP Absensi & Jurnal KBM (25 pts)
 *     2. Kesiapan Perangkat Ajar: Prota/Promes (25%) & Keterpenuhan RPP vs TP Terjadwal (75%) (20 pts)
 *     3. Aktivitas LMS, Evaluasi & Ketepatan Koreksi (20 pts)
 *     4. Respon Konsultasi & Pembinaan Siswa (10 pts)
 *
 *   2 Externally-Triggered Pillars (25 pts — 0 pts until data arrives, excluded from active ceiling so teachers are never punished if Principal hasn't supervised yet or students haven't submitted >=3 reflections):
 *     5. Kepuasan & Pemahaman Siswa — Refleksi Anonim, min >= 3 sampel (15 pts)
 *     6. Hasil Supervisi Akademik & Tindak Lanjut (10 pts)
 *
 *   Plus Value — Nilai Plus Inovasi Konten Buku Interaktif (+0 s.d. +5 poin bonus)
 *
 *   - `baseScore` (0..100): Pure cumulative weighted sum across all 6 pillars (empty = 0 pts).
 *   - `finalScore` (0..100): min(100, round(baseScore + bookInnovationBonus)).
 *   - `activeMaxPoints` (75 | 85 | 90 | 100): 75 mandatory teacher pts + open external pillars.
 *   - `activeAchievementPercent` (0..100): fair achievement ratio against `activeMaxPoints` used for grade & podium eligibility.
 *
 * Zero Firebase / DOM / Node-only imports so it runs identically in server, browser, and tests.
 */

export type TeacherPerformanceGrade =
  | 'ISTIMEWA'
  | 'SANGAT_BAIK'
  | 'BAIK'
  | 'PERLU_PEMBINAAN'
  | 'BELUM_ADA_DATA';

export interface TeacherPillarScore {
  key: 'sopKbm' | 'perangkat' | 'lmsEvaluasi' | 'refleksiSiswa' | 'supervisi' | 'pembinaan';
  label: string;
  shortLabel: string;
  weight: number; // Base weight (25, 20, 20, 15, 10, 10)
  control: 'teacher' | 'external';
  score: number | null; // 0..100 or null when external pillar not yet triggered
  weightedPoints: number; // Actual cumulative contribution (0..weight, 1 decimal)
  isActiveInCeiling: boolean; // True for all teacher pillars; true for external pillars once score !== null
  detail: string;
}

export interface PendingExternalPillar {
  key: 'refleksiSiswa' | 'supervisi';
  label: string;
  weight: number;
}

export interface TeacherBookInnovationStats {
  publishedBooksCount: number;
  draftBooksCount: number;
  totalInteractiveObjects: number;
  schoolAvgPublishedBooks: number;
  bonusPoints: number; // 0..5
  reason: string;
}

export interface TeacherPerformanceRow {
  rank: number;
  uid: string;
  name: string;
  email: string;
  photoUrl: string;
  subjects: string[];
  classesCount: number;
  baseScore: number | null; // 0..100 pure cumulative sum of weightedPoints across 6 pillars
  bookInnovationBonus: number; // 0..5
  finalScore: number | null; // min(100, round(baseScore + bookInnovationBonus))
  activeMaxPoints: number; // 75 | 85 | 90 | 100
  activeAchievementPercent: number | null; // 0..100 fair achievement against activeMaxPoints
  pendingExternalPillars: PendingExternalPillar[];
  grade: TeacherPerformanceGrade;
  pillars: TeacherPillarScore[];
  bookStats: TeacherBookInnovationStats;
  evidence: {
    scheduledSopSessions: number;
    loggedKbmSessions: number;
    missedSopSessions: number;
    rppComplianceRate: number | null;
    protaTotal: number;
    protaApproved: number;
    assignedSubjectClassPairs: number;
    protaCoveredPairs: number;
    scheduledDueTpCount: number;
    coveredDueTpCount: number;
    tpRppCoverageRate: number | null;
    semesterKey: 'ganjil' | 'genap';
    rppArchiveCount: number;
    lkpdArchiveCount: number;
    lmsMaterialsCount: number;
    lmsAssignmentsCount: number;
    lmsSubmissionsTotal: number;
    lmsSubmissionsReviewed: number;
    assessmentsCount: number;
    reflectionCount: number;
    reflectionSatisfactionPercent: number | null;
    supervisionCount: number;
    supervisionAvgScore: number | null;
    openFollowUpsCount: number;
    consultationsTotal: number;
    consultationsAnswered: number;
    studentNotesCount: number;
  };
  badges: string[];
  improvementHints: string[];
}

export interface TeacherPerformanceDatasetInput {
  tenantId?: string;
  monthYm?: string; // YYYY-MM (used when scope === 'month')
  scope?: 'month' | 'semester';
  users: any[];
  schedules: any[];
  calendarEvents: any[];
  academicYears?: any[];
  academicSemesters?: any[];
  attendanceLogs: any[];
  teacherDocs: any[];
  teacherAbsences: any[];
  piketLogs: any[];
  protaPromes: any[];
  lmsRooms?: any[];
  lmsMaterials?: any[];
  lmsAssignments?: any[];
  lmsSubmissions?: any[];
  lmsBooks?: any[];
  academicAssessments?: any[];
  academicGrades?: any[];
  lessonReflections?: any[];
  supervisions?: any[];
  supervisionFollowUps?: any[];
  studentConsultations?: any[];
  studentCases?: any[];
}

export const TEACHER_PERFORMANCE_GRADE_META: Record<
  TeacherPerformanceGrade,
  { label: string; badgeClass: string }
> = {
  ISTIMEWA: {
    label: 'Istimewa (Teladan)',
    badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  },
  SANGAT_BAIK: {
    label: 'Sangat Baik',
    badgeClass: 'bg-blue-50 text-blue-800 border-blue-200',
  },
  BAIK: {
    label: 'Baik',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  PERLU_PEMBINAAN: {
    label: 'Perlu Pembinaan',
    badgeClass: 'bg-rose-50 text-rose-800 border-rose-200',
  },
  BELUM_ADA_DATA: {
    label: 'Belum Ada Data',
    badgeClass: 'bg-slate-100 text-slate-600 border-slate-200',
  },
};

const PILLAR_WEIGHTS = {
  sopKbm: 25,
  perangkat: 20,
  lmsEvaluasi: 20,
  refleksiSiswa: 15,
  supervisi: 10,
  pembinaan: 10,
} as const;

const TEACHER_CONTROLLED_BASE_POINTS =
  PILLAR_WEIGHTS.sopKbm +
  PILLAR_WEIGHTS.perangkat +
  PILLAR_WEIGHTS.lmsEvaluasi +
  PILLAR_WEIGHTS.pembinaan; // 75

const JS_TO_EDUOS_DAY = [6, 0, 1, 2, 3, 4, 5]; // JS 0=Sun->6, 1=Mon->0..6=Sat->5

function norm(v: unknown): string {
  return String(v || '').trim().toLowerCase();
}

function normCompact(v: unknown): string {
  return norm(v).replace(/\s+/g, ' ');
}

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

function resolveMonthYm(monthYm?: string): string {
  if (monthYm && /^\d{4}-\d{2}$/.test(monthYm.trim())) return monthYm.trim();
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

function getMonthEndIso(monthYm: string): string {
  const [y, m] = monthYm.split('-').map(Number);
  const lastDay = new Date(y, m, 0).getDate();
  return `${y}-${String(m).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
}

function toIsoDate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function parseSafeDate(raw: unknown): Date | null {
  const s = String(raw || '').trim();
  if (!s) return null;
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) {
    return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  }
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d;
}

function matchesPeriodDate(rawDate: unknown, monthYm: string, scope: 'month' | 'semester'): boolean {
  if (scope === 'semester') return true;
  if (rawDate == null || rawDate === '') return true;
  if (typeof rawDate === 'string' && /^\d{4}-\d{2}/.test(rawDate.trim())) {
    return rawDate.trim().slice(0, 7) === monthYm;
  }
  const ts = Number(rawDate);
  if (Number.isFinite(ts) && ts > 1_000_000_000) {
    const d = new Date(ts);
    if (!Number.isNaN(d.getTime())) {
      const ym = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      return ym === monthYm;
    }
  }
  return true;
}

function isTeacherUser(u: any): boolean {
  if (!u) return false;
  if (u.isPlatformAdmin === true) return false;
  const st = norm(u.status || 'active');
  if (st === 'suspended' || st === 'disabled' || st === 'graduated') return false;
  const primaryRole = norm(u.role);
  const roles = [
    primaryRole,
    ...(Array.isArray(u.additionalRoles) ? u.additionalRoles.map(norm) : []),
  ];
  if (
    roles.includes('platform_admin') ||
    roles.includes('platform_engineer') ||
    roles.includes('platform_support')
  ) {
    return false;
  }
  if (primaryRole === 'super_admin' || primaryRole === 'school_admin') {
    return false;
  }
  return roles.includes('teacher');
}

function clamp100(v: number): number {
  return Math.max(0, Math.min(100, Math.round(v)));
}

export function resolvePerformanceGrade(achievementPercent: number | null): TeacherPerformanceGrade {
  if (achievementPercent === null) return 'BELUM_ADA_DATA';
  if (achievementPercent >= 90) return 'ISTIMEWA';
  if (achievementPercent >= 80) return 'SANGAT_BAIK';
  if (achievementPercent >= 70) return 'BAIK';
  return 'PERLU_PEMBINAAN';
}

interface SemesterWindow {
  semesterKey: 'ganjil' | 'genap';
  startIso: string;
  endIso: string;
  cutoffEndIso: string;
  monthIndexInSemester: number; // 1..6
}

/**
 * Resolves exact semester date window from Curriculum `academic_semesters` & `academic_years`,
 * falling back cleanly to standard Indonesian academic calendar bounds.
 */
function resolveSemesterWindow(params: {
  scope: 'month' | 'semester';
  monthYm: string;
  academicYears?: any[];
  academicSemesters?: any[];
}): SemesterWindow {
  const { scope, monthYm, academicYears = [], academicSemesters = [] } = params;
  const [yr, mo] = monthYm.split('-').map(Number);
  const monthSemKey: 'ganjil' | 'genap' = mo >= 7 ? 'ganjil' : 'genap';
  const monthEndIso = getMonthEndIso(monthYm);

  const activeSem =
    academicSemesters.find((s) => s && (s.isActive || norm(s.status) === 'active')) || null;
  const activeSemKey: 'ganjil' | 'genap' = activeSem
    ? norm(activeSem.type || activeSem.name).includes('genap')
      ? 'genap'
      : 'ganjil'
    : monthSemKey;

  const targetSemKey: 'ganjil' | 'genap' = scope === 'month' ? monthSemKey : activeSemKey;

  // Try matching an exact academic_semesters document covering this month/semester
  let matchedSemDoc: any = null;
  if (scope === 'month') {
    matchedSemDoc =
      academicSemesters.find((s) => {
        if (!s?.startDate || !s?.endDate) return false;
        const sStart = String(s.startDate).slice(0, 10);
        const sEnd = String(s.endDate).slice(0, 10);
        const monthStartIso = `${monthYm}-01`;
        return sStart <= monthEndIso && sEnd >= monthStartIso;
      }) ||
      academicSemesters.find(
        (s) =>
          s &&
          norm(s.type || s.name).includes(targetSemKey) &&
          String(s.startDate || '').startsWith(String(yr))
      ) ||
      null;
  } else {
    matchedSemDoc = activeSem;
  }

  let baseStartYear = targetSemKey === 'ganjil' ? yr : yr - 1;
  if (scope === 'semester') {
    const activeYear = academicYears.find((y) => y && (y.isActive || norm(y.status) === 'active')) || academicYears[0];
    const ymMatch = String(activeYear?.name || '').match(/(20\d{2})/);
    if (ymMatch) {
      baseStartYear = Number(ymMatch[1]);
    }
  }

  const fallbackStartIso =
    targetSemKey === 'ganjil' ? `${baseStartYear}-07-15` : `${baseStartYear + 1}-01-05`;
  const fallbackEndIso =
    targetSemKey === 'ganjil' ? `${baseStartYear}-12-15` : `${baseStartYear + 1}-06-15`;

  const parsedStart = parseSafeDate(matchedSemDoc?.startDate);
  const parsedEnd = parseSafeDate(matchedSemDoc?.endDate);
  const startIso = parsedStart ? toIsoDate(parsedStart) : fallbackStartIso;
  const endIso = parsedEnd ? toIsoDate(parsedEnd) : fallbackEndIso;

  const monthIndexInSemester =
    targetSemKey === 'ganjil'
      ? Math.max(1, Math.min(6, mo - 6))
      : Math.max(1, Math.min(6, mo));

  return {
    semesterKey: targetSemKey,
    startIso,
    endIso,
    cutoffEndIso: scope === 'month' ? monthEndIso : endIso,
    monthIndexInSemester,
  };
}

/**
 * Builds ordered effective meeting ISO dates across the semester for a (teacher, subject, className),
 * honoring Kurikulum Academic Calendar non-KBM events (`HOLIDAY`, `EXAM`, `suspendKbm`, `affectedGrades`).
 */
function buildEffectiveMeetingDatesForPair(params: {
  teacherSchedules: any[];
  subject: string;
  className: string;
  startIso: string;
  endIso: string;
  normalizedCalEvents: ReturnType<typeof normalizeCalendarEvent>[];
}): string[] {
  const { teacherSchedules, subject, className, startIso, endIso, normalizedCalEvents } = params;
  const subjNorm = normCompact(subject);
  const clsNorm = normCompact(className);

  const teachingDays = new Set<number>();
  for (const s of teacherSchedules) {
    if (normCompact(s.subject) === subjNorm && normCompact(s.className) === clsNorm) {
      const dIdx = Number(s.dayIndex);
      if (Number.isFinite(dIdx) && dIdx >= 0 && dIdx <= 5) {
        teachingDays.add(dIdx);
      }
    }
  }
  if (teachingDays.size === 0) return [];

  const nonEffectiveDates = new Set<string>();
  for (const ev of normalizedCalEvents) {
    if (!ev.suspendKbm) continue;
    if (!doesEventAffectClass(ev, className)) continue;
    const range = parseIsoDateRange(ev.date);
    if (!range) continue;
    for (const dIso of expandIsoDateRange(range.start, range.end, 120)) {
      nonEffectiveDates.add(dIso);
    }
  }

  const startDate = parseSafeDate(startIso);
  const endDate = parseSafeDate(endIso);
  if (!startDate || !endDate || startDate > endDate) return [];

  const dates: string[] = [];
  const cursor = new Date(startDate.getTime());
  let guard = 0;
  while (cursor <= endDate && guard < 220) {
    const dIdx = JS_TO_EDUOS_DAY[cursor.getDay()];
    if (teachingDays.has(dIdx)) {
      const iso = toIsoDate(cursor);
      if (!nonEffectiveDates.has(iso)) {
        dates.push(iso);
      }
    }
    cursor.setDate(cursor.getDate() + 1);
    guard++;
  }
  return dates;
}

interface ScheduledTpSlot {
  chapterTitle: string;
  chapterTpCount: number;
  tpCode: string;
  tpDescription: string;
  meetings: number;
  startMeeting: number;
  endMeeting: number;
  startDate: string;
  endDate: string;
}

function extractScheduledTpsFromProta(params: {
  protaDoc: any;
  semesterKey: 'ganjil' | 'genap';
  meetingDates: string[];
}): ScheduledTpSlot[] {
  const { protaDoc, semesterKey, meetingDates } = params;
  const slots: ScheduledTpSlot[] = [];
  let cursor = 0;

  if (Array.isArray(protaDoc?.chapters) && protaDoc.chapters.length > 0) {
    const semChapters = protaDoc.chapters.filter((ch: any) => {
      const chSem = norm(ch?.semester);
      return !chSem || chSem === semesterKey;
    });

    for (const ch of semChapters) {
      const chapterTitle = String(ch?.title || '').trim();
      const tps = Array.isArray(ch?.tps) ? ch.tps : [];
      if (tps.length === 0 && chapterTitle) {
        const mCount = Math.max(1, Math.round(Number(ch?.meetings || 1)));
        const startMeeting = cursor + 1;
        const endMeeting = cursor + mCount;
        const startDate = meetingDates[cursor] || '';
        const endDate =
          meetingDates[Math.min(meetingDates.length - 1, cursor + mCount - 1)] || startDate;
        slots.push({
          chapterTitle,
          chapterTpCount: 1,
          tpCode: '',
          tpDescription: chapterTitle,
          meetings: mCount,
          startMeeting,
          endMeeting,
          startDate,
          endDate,
        });
        cursor += mCount;
        continue;
      }

      for (const tp of tps) {
        const mCount = Math.max(1, Math.round(Number(tp?.meetings || 1)));
        const startMeeting = cursor + 1;
        const endMeeting = cursor + mCount;
        const startDate = meetingDates[cursor] || '';
        const endDate =
          meetingDates[Math.min(meetingDates.length - 1, cursor + mCount - 1)] || startDate;
        slots.push({
          chapterTitle,
          chapterTpCount: tps.length,
          tpCode: String(tp?.code || '').trim(),
          tpDescription: String(tp?.description || tp?.tp || chapterTitle).trim(),
          meetings: mCount,
          startMeeting,
          endMeeting,
          startDate,
          endDate,
        });
        cursor += mCount;
      }
    }
    return slots;
  }

  // Fallback for legacy flat `materials[]` Prota documents
  const materials = Array.isArray(protaDoc?.materials) ? protaDoc.materials : [];
  if (materials.length === 0) return [];

  const docSemRaw = norm(protaDoc?.semesterName || protaDoc?.semesterId);
  if (docSemRaw && ((semesterKey === 'ganjil' && docSemRaw.includes('genap')) || (semesterKey === 'genap' && docSemRaw.includes('ganjil')))) {
    return [];
  }

  for (const m of materials) {
    const title = String(m?.title || '').trim();
    if (!title) continue;
    const mCount = Math.max(1, Math.round(Number(m?.meetings || 1)));
    const startMeeting = cursor + 1;
    const endMeeting = cursor + mCount;
    const startDate = meetingDates[cursor] || '';
    const endDate =
      meetingDates[Math.min(meetingDates.length - 1, cursor + mCount - 1)] || startDate;
    slots.push({
      chapterTitle: title,
      chapterTpCount: 1,
      tpCode: '',
      tpDescription: String(m?.tp || title).trim(),
      meetings: mCount,
      startMeeting,
      endMeeting,
      startDate,
      endDate,
    });
    cursor += mCount;
  }

  return slots;
}

function isRppDocument(doc: any): boolean {
  if (!doc) return false;
  const kind = norm(doc.jenis || doc.type || 'rpp');
  return kind.includes('rpp') || kind.includes('modul');
}

function getRppSearchableTpText(doc: any): string {
  const parts: string[] = [];
  if (doc?.judul) parts.push(String(doc.judul));
  if (doc?.aiSetup?.selectedTp) parts.push(String(doc.aiSetup.selectedTp));
  if (doc?.aiSetup?.linkedPromesTitle) parts.push(String(doc.aiSetup.linkedPromesTitle));
  const structTps = doc?.structuredRpp?.desainPembelajaran?.tujuanPembelajaran;
  if (Array.isArray(structTps)) {
    for (const t of structTps) parts.push(String(t || ''));
  } else if (typeof structTps === 'string') {
    parts.push(structTps);
  }
  return parts.join(' \n ');
}

function doesRppCoverTp(
  doc: any,
  tp: ScheduledTpSlot,
  consumedByChapterFallback: Set<string>
): boolean {
  const text = getRppSearchableTpText(doc);
  const textNorm = normCompact(text);

  // 1. Explicit TP Code match (e.g. "TP 1.1" or "1.1")
  if (tp.tpCode) {
    const codePattern = new RegExp(`(^|[^a-z0-9])${escapeRegex(tp.tpCode.toLowerCase())}([^a-z0-9]|$)`, 'i');
    if (codePattern.test(textNorm)) return true;
  }

  // 2. Explicit TP Description snippet match (strong semantic match >= 16 chars)
  const descNorm = normCompact(tp.tpDescription);
  if (descNorm.length >= 16) {
    const snippet = descNorm.slice(0, Math.min(36, descNorm.length));
    if (textNorm.includes(snippet)) return true;
  }

  // 3. Meeting range overlap (supports both manual PDF RPP uploads & AI RPPs with `pertemuan`/`pertemuanAkhir`)
  const pStart = Number(doc?.pertemuan);
  if (Number.isFinite(pStart) && pStart >= 1) {
    const rawEnd = Number(doc?.pertemuanAkhir);
    const pEnd = Number.isFinite(rawEnd) && rawEnd >= pStart ? rawEnd : pStart;
    const span = pEnd - pStart + 1;
    // Anti-gaming guard: ignore absurdly wide single-RPP ranges (e.g. pertemuan 1..20) unless explicit TP matched above
    const maxAllowedSpan = Math.max(6, tp.meetings + 3);
    if (span <= maxAllowedSpan && pStart <= tp.endMeeting && pEnd >= tp.startMeeting) {
      return true;
    }
  }

  // 4. Chapter-title fallback (consumes 1 RPP per matched TP in that chapter to prevent 1 file covering 5 TPs)
  const chapNorm = normCompact(tp.chapterTitle);
  const docId = String(doc?.id || doc?.judul || Math.random());
  if (
    chapNorm.length >= 5 &&
    !consumedByChapterFallback.has(docId) &&
    (normCompact(doc?.aiSetup?.linkedPromesTitle) === chapNorm || textNorm.includes(chapNorm))
  ) {
    consumedByChapterFallback.add(docId);
    return true;
  }

  return false;
}

function protaDocStatusScore(protaDoc: any): number {
  const st = String(protaDoc?.status || '').toUpperCase();
  if (st === 'APPROVED') return 100;
  if (st === 'CURRICULUM_VERIFIED' || st === 'VERIFIED') return 90;
  if (st === 'SUBMITTED') return 70;
  return 35;
}

/**
 * Computes Nilai Plus Inovasi Konten Buku Interaktif (+0 s.d. +5) fairly
 * based on published books count, interactive richness, and productivity relative to school peers.
 */
export function computeBookInnovationBonus(params: {
  publishedBooksCount: number;
  draftBooksCount: number;
  totalInteractiveObjects: number;
  schoolAvgPublishedBooks: number;
  maxPublishedBooksInSchool: number;
}): TeacherBookInnovationStats {
  const pub = Math.max(0, Math.round(params.publishedBooksCount || 0));
  const drafts = Math.max(0, Math.round(params.draftBooksCount || 0));
  const objs = Math.max(0, Math.round(params.totalInteractiveObjects || 0));
  const avg = Number((params.schoolAvgPublishedBooks || 0).toFixed(2));
  const maxInSchool = Math.max(0, Math.round(params.maxPublishedBooksInSchool || 0));

  let bonusPoints = 0;
  let reason = 'Belum ada buku interaktif terbit';

  if (pub === 0) {
    bonusPoints = 0;
    reason =
      drafts > 0
        ? `${drafts} draf buku belum diterbitkan ke kelas`
        : 'Belum ada buku interaktif terbit';
  } else if (pub === 1) {
    const richOrAboveAvg = objs >= 5 || (avg > 0 && pub > avg);
    bonusPoints = richOrAboveAvg ? 3 : 2;
    reason = richOrAboveAvg
      ? `1 buku terbit kaya interaksi (${objs} objek)`
      : '1 buku interaktif terbit';
  } else if (pub === 2) {
    const isTopProductive =
      (maxInSchool >= 2 && pub === maxInSchool && pub > avg) || objs >= 10;
    bonusPoints = isTopProductive ? 5 : objs >= 6 || pub > avg ? 4 : 3;
    reason = `2 buku interaktif terbit (${objs} objek interaktif)`;
  } else {
    bonusPoints = 5;
    reason = `Sangat produktif: ${pub} buku interaktif terbit (${objs} objek)`;
  }

  return {
    publishedBooksCount: pub,
    draftBooksCount: drafts,
    totalInteractiveObjects: objs,
    schoolAvgPublishedBooks: avg,
    bonusPoints,
    reason,
  };
}

/**
 * Main deterministic evaluator: computes ranked 6-pillar (Option B Cumulative Fair) + Book Innovation
 * performance report for every active teacher in the tenant.
 */
export function computeTeacherPerformanceRankings(
  input: TeacherPerformanceDatasetInput
): {
  monthYm: string;
  scope: 'month' | 'semester';
  semesterKey: 'ganjil' | 'genap';
  schoolSummary: {
    totalTeachers: number;
    evaluatedTeachers: number;
    avgFinalScore: number | null;
    istimewaCount: number;
    sangatBaikCount: number;
    baikCount: number;
    perluPembinaanCount: number;
    totalPublishedBooks: number;
    bookInnovatorsCount: number;
  };
  top3: TeacherPerformanceRow[];
  teachers: TeacherPerformanceRow[];
} {
  const tenantId = input.tenantId;
  const scope: 'month' | 'semester' = input.scope === 'semester' ? 'semester' : 'month';
  const monthYm = resolveMonthYm(input.monthYm);
  const matchTenant = (d: any) =>
    !tenantId || tenantId === 'default' || !d?.tenantId || d.tenantId === tenantId;

  const teachersRaw = (input.users || []).filter((u) => matchTenant(u) && isTeacherUser(u));
  const schedules = (input.schedules || []).filter(matchTenant);
  const attendanceLogs = (input.attendanceLogs || []).filter(matchTenant);
  const teacherDocs = (input.teacherDocs || []).filter(matchTenant);
  const teacherAbsences = (input.teacherAbsences || []).filter(matchTenant);
  const piketLogs = (input.piketLogs || []).filter(matchTenant);
  const protaPromes = (input.protaPromes || []).filter(matchTenant);
  const lmsMaterials = (input.lmsMaterials || []).filter(matchTenant);
  const lmsAssignments = (input.lmsAssignments || []).filter(matchTenant);
  const lmsSubmissions = (input.lmsSubmissions || []).filter(matchTenant);
  const lmsBooks = (input.lmsBooks || []).filter(matchTenant);
  const academicAssessments = (input.academicAssessments || []).filter(matchTenant);
  const lessonReflections = (input.lessonReflections || []).filter(matchTenant);
  const supervisions = (input.supervisions || []).filter(matchTenant);
  const supervisionFollowUps = (input.supervisionFollowUps || []).filter(matchTenant);
  const studentConsultations = (input.studentConsultations || []).filter(matchTenant);
  const studentCases = (input.studentCases || []).filter(matchTenant);
  const academicYears = (input.academicYears || []).filter(matchTenant);
  const academicSemesters = (input.academicSemesters || []).filter(matchTenant);

  const normalizedCalEvents = (input.calendarEvents || []).map((ev) => normalizeCalendarEvent(ev));
  const semWindow = resolveSemesterWindow({
    scope,
    monthYm,
    academicYears,
    academicSemesters,
  });

  // Reuse existing SOP attendance + RPP compliance engine for Pillar 1 & KBM RPP attachment rate
  const complianceRows = computeTeacherComplianceRows({
    teachers: teachersRaw,
    attendanceLogs,
    teacherDocs,
    teacherAbsences,
    piketLogs,
    schedules,
    calendarEvents: input.calendarEvents || [],
    evaluationMonth: scope === 'month' ? monthYm : undefined,
    tenantId,
  });
  const complianceByUid = new Map(complianceRows.map((c) => [c.uid, c]));

  // Precompute school-wide interactive book averages for relative innovation scoring
  const booksByTeacher = new Map<string, { pub: number; draft: number; objs: number }>();
  for (const b of lmsBooks) {
    const tid = String(b.teacherId || b.teacher_id || '').trim();
    if (!tid) continue;
    const cur = booksByTeacher.get(tid) || { pub: 0, draft: 0, objs: 0 };
    const isPub = norm(b.status) === 'published';
    if (isPub) {
      cur.pub += 1;
      cur.objs += Math.max(0, Number(b.objectCount ?? b.object_count ?? 0));
    } else {
      cur.draft += 1;
    }
    booksByTeacher.set(tid, cur);
  }
  const totalPublishedBooks = Array.from(booksByTeacher.values()).reduce((s, v) => s + v.pub, 0);
  const schoolAvgPublishedBooks =
    teachersRaw.length > 0 ? totalPublishedBooks / teachersRaw.length : 0;
  const maxPublishedBooksInSchool = Array.from(booksByTeacher.values()).reduce(
    (m, v) => Math.max(m, v.pub),
    0
  );

  // Index LMS room ownership & assignments
  const roomOwnerById = new Map<string, string>();
  for (const r of input.lmsRooms || []) {
    const rid = String(r.id || '').trim();
    const tid = String(r.teacherId || r.teacher_id || '').trim();
    if (rid && tid) roomOwnerById.set(rid, tid);
  }
  const assignmentOwnerById = new Map<string, string>();
  for (const a of lmsAssignments) {
    const aid = String(a.id || '').trim();
    const tid =
      String(a.teacherId || a.teacher_id || '').trim() ||
      roomOwnerById.get(String(a.roomId || a.room_id || '').trim()) ||
      '';
    if (aid && tid) assignmentOwnerById.set(aid, tid);
  }

  const computedRows: TeacherPerformanceRow[] = teachersRaw.map((t) => {
    const uid = String(t.uid || t.id || '').trim();
    const name = String(t.name || t.displayName || t.email || 'Guru').trim();
    const email = String(t.email || '').trim();
    const photoUrl = String(t.photoUrl || t.photoURL || '').trim();
    const comp = complianceByUid.get(uid);

    // Subjects & classes taught by this teacher
    const mySchedules = schedules.filter((s) => String(s.teacherId || '') === uid);
    const subjects = Array.from(
      new Set(mySchedules.map((s) => String(s.subject || '').trim()).filter(Boolean))
    );
    const classesCount = new Set(
      mySchedules.map((s) => String(s.className || '').trim()).filter(Boolean)
    ).size;

    // Distinct assigned (className, subject) teaching pairs
    const assignedPairsMap = new Map<string, { className: string; subject: string }>();
    for (const s of mySchedules) {
      const cls = String(s.className || '').trim();
      const subj = String(s.subject || '').trim();
      if (!cls || !subj) continue;
      const key = `${normCompact(cls)}::${normCompact(subj)}`;
      if (!assignedPairsMap.has(key)) assignedPairsMap.set(key, { className: cls, subject: subj });
    }
    const assignedPairs = Array.from(assignedPairsMap.values());

    // --- PILAR 1: Disiplin SOP Absensi & Jurnal KBM (25%, Kendali Guru) ---
    const scheduledSop = comp?.scheduledSopSessions ?? 0;
    const loggedKbm = comp?.attendanceCount ?? 0;
    const missedSop = comp?.missedSopSessions ?? 0;
    let sopScore = 0;
    if (scheduledSop > 0 && comp?.sopAttendanceRate !== null && comp?.sopAttendanceRate !== undefined) {
      sopScore = clamp100(comp.sopAttendanceRate);
    } else if (loggedKbm > 0) {
      sopScore = 100;
    }
    const sopDetail =
      scheduledSop > 0
        ? `${loggedKbm}/${scheduledSop} sesi terisi (${missedSop} terlewat)`
        : loggedKbm > 0
          ? `${loggedKbm} sesi KBM tercatat`
          : 'Belum ada absensi & jurnal KBM tercatat (0/25 poin)';

    // --- PILAR 2: Kesiapan Perangkat Ajar: Prota/Promes (25%) & RPP vs TP Terjadwal (75%) (20%, Kendali Guru) ---
    const myProta = protaPromes.filter((p) => String(p.teacherId || '') === uid);
    const myDocs = teacherDocs.filter((d) => String(d.teacherId || '') === uid);
    const myRppDocs = myDocs.filter(isRppDocument);
    const protaApproved = myProta.filter((p) => {
      const st = String(p.status || '').toUpperCase();
      return st === 'APPROVED' || st === 'CURRICULUM_VERIFIED' || st === 'VERIFIED';
    }).length;
    const rppArchiveCount = comp?.rppCount ?? myRppDocs.length;
    const lkpdArchiveCount = comp?.lkpdCount ?? 0;
    const rppComplianceRate = comp?.rppComplianceRate ?? null;

    // Pair-level evaluation so a teacher teaching 4 classes cannot score 100% with just 1 Prota
    const targetPairs: Array<{ className: string; subject: string }> =
      assignedPairs.length > 0
        ? assignedPairs
        : myProta.map((p) => ({
            className: String(p.className || '').trim(),
            subject: String(p.subject || '').trim(),
          }));

    const findBestProtaForPair = (cls: string, subj: string) => {
      const matches = myProta.filter((p) => {
        const clsOk = !cls || !p.className || normCompact(p.className) === normCompact(cls);
        const subjOk = !subj || !p.subject || normCompact(p.subject) === normCompact(subj);
        return clsOk && subjOk;
      });
      if (matches.length === 0) return null;
      return matches.sort((a, b) => protaDocStatusScore(b) - protaDocStatusScore(a))[0];
    };

    let protaScoreSum = 0;
    let protaCoveredPairs = 0;
    let scheduledDueTpCount = 0;
    let coveredDueTpCount = 0;
    let pairsWithDueTps = 0;
    let pairsWithoutProtaRppFallbackSum = 0;
    let pairsWithoutProtaCount = 0;

    for (const pair of targetPairs) {
      const protaDoc = findBestProtaForPair(pair.className, pair.subject);
      if (!protaDoc) {
        pairsWithoutProtaCount += 1;
        // Count RPPs uploaded for this pair even without Prota (strictly capped at 20% for this pair)
        const pairRpps = myRppDocs.filter((d) => {
          const clsOk = !d.className || !pair.className || normCompact(d.className) === normCompact(pair.className);
          const subjOk = !d.subject || !pair.subject || normCompact(d.subject) === normCompact(pair.subject);
          return clsOk && subjOk;
        });
        pairsWithoutProtaRppFallbackSum += Math.min(20, pairRpps.length * 10);
        continue;
      }

      protaCoveredPairs += 1;
      protaScoreSum += protaDocStatusScore(protaDoc);

      const meetingDates = buildEffectiveMeetingDatesForPair({
        teacherSchedules: mySchedules,
        subject: pair.subject || String(protaDoc.subject || ''),
        className: pair.className || String(protaDoc.className || ''),
        startIso: semWindow.startIso,
        endIso: semWindow.endIso,
        normalizedCalEvents,
      });

      const allSemTps = extractScheduledTpsFromProta({
        protaDoc,
        semesterKey: semWindow.semesterKey,
        meetingDates,
      });

      if (allSemTps.length === 0) continue;

      // Filter TPs that are scheduled/due up to the evaluated period
      const dueTps = allSemTps.filter((tp, idx) => {
        if (scope === 'semester') return true;
        if (tp.startDate) {
          return tp.startDate <= semWindow.cutoffEndIso;
        }
        // Fallback when schedule dates are absent: proportional slice by semester month (1..6)
        const dueCountApprox = Math.max(
          1,
          Math.ceil((allSemTps.length * semWindow.monthIndexInSemester) / 6)
        );
        return idx < dueCountApprox;
      });

      if (dueTps.length === 0) continue;

      pairsWithDueTps += 1;
      scheduledDueTpCount += dueTps.length;

      // Match teacher's RPPs for this pair & semester
      const pairRppDocs = myRppDocs.filter((d) => {
        const clsOk = !d.className || !pair.className || normCompact(d.className) === normCompact(pair.className);
        const subjOk = !d.subject || !pair.subject || normCompact(d.subject) === normCompact(pair.subject);
        const semOk = !d.semesterKey || norm(d.semesterKey) === semWindow.semesterKey;
        return clsOk && subjOk && semOk;
      });

      const consumedFallback = new Set<string>();
      for (const tp of dueTps) {
        if (pairRppDocs.some((doc) => doesRppCoverTp(doc, tp, consumedFallback))) {
          coveredDueTpCount += 1;
        }
      }
    }

    const totalTargetPairs = targetPairs.length;
    const protaPartScore =
      totalTargetPairs > 0
        ? clamp100(protaScoreSum / totalTargetPairs)
        : myProta.length > 0
          ? clamp100(
              myProta.reduce((acc, p) => acc + protaDocStatusScore(p), 0) / myProta.length
            )
          : 0;

    let tpRppCoverageRate: number | null = null;
    let rppPartScore = 0;

    if (scheduledDueTpCount > 0) {
      const rawCoverage = (coveredDueTpCount / scheduledDueTpCount) * 100;
      tpRppCoverageRate = clamp100(rawCoverage);

      // Weight across all assigned teaching pairs (pairs without Prota drag proportional RPP readiness down)
      const pairCoverageFactor =
        totalTargetPairs > 0 ? protaCoveredPairs / totalTargetPairs : 1;
      const fallbackUnprotaContribution =
        totalTargetPairs > 0 ? pairsWithoutProtaRppFallbackSum / totalTargetPairs : 0;
      const pairWeightedTpScore = rawCoverage * pairCoverageFactor + fallbackUnprotaContribution;

      // Blend with real KBM RPP attachment compliance when KBM logs exist
      rppPartScore =
        rppComplianceRate !== null
          ? clamp100(pairWeightedTpScore * 0.75 + rppComplianceRate * 0.25)
          : clamp100(pairWeightedTpScore);
    } else if (myProta.length > 0) {
      // Teacher has Prota (e.g. legacy Prota without chapters/TPs or holiday month with 0 TPs due yet)
      if (rppComplianceRate !== null) {
        rppPartScore = clamp100(rppComplianceRate);
      } else if (rppArchiveCount > 0) {
        // Progressive fallback (never 1 RPP = 80!): target at least 4 RPPs/semester or 2/month when TP list absent
        const fallbackTarget = scope === 'month' ? 2 : 6;
        rppPartScore = clamp100((rppArchiveCount / fallbackTarget) * 100);
      } else {
        rppPartScore = 0;
      }
    } else if (rppArchiveCount > 0) {
      // Uploaded RPP without creating Prota/Promes first -> strictly capped low (max 20% of RPP part => max 3 pts of 20!)
      rppPartScore = Math.min(20, rppArchiveCount * 10);
    }

    const perangkatScore =
      protaPartScore === 0 && rppPartScore === 0
        ? 0
        : clamp100(protaPartScore * 0.25 + rppPartScore * 0.75);

    const perangkatDetail =
      scheduledDueTpCount > 0
        ? `Prota ${protaCoveredPairs}/${Math.max(1, totalTargetPairs)} mapel (${protaApproved} sah) • RPP ${coveredDueTpCount}/${scheduledDueTpCount} TP terjadwal (${tpRppCoverageRate}%)`
        : myProta.length > 0
          ? `Prota ${protaApproved}/${myProta.length} sah • ${rppArchiveCount} arsip RPP${pairsWithDueTps === 0 ? ' (belum ada rincian TP terjadwal di bulan ini)' : ''}`
          : rppArchiveCount > 0
            ? `Belum susun Prota/Promes (${rppArchiveCount} RPP belum terikat jadwal TP — maks 3/20 poin)`
            : 'Belum ada Prota/Promes maupun arsip RPP (0/20 poin)';

    // --- PILAR 3: Aktivitas LMS, Evaluasi & Ketepatan Koreksi (20%, Kendali Guru) ---
    const myMaterials = lmsMaterials.filter(
      (m) =>
        (String(m.teacherId || m.teacher_id || '') === uid ||
          roomOwnerById.get(String(m.roomId || m.room_id || '')) === uid) &&
        matchesPeriodDate(m.createdAt ?? m.created_at, monthYm, scope)
    );
    const myAssignments = lmsAssignments.filter(
      (a) =>
        (String(a.teacherId || a.teacher_id || '') === uid ||
          roomOwnerById.get(String(a.roomId || a.room_id || '')) === uid) &&
        matchesPeriodDate(a.createdAt ?? a.created_at, monthYm, scope)
    );
    const mySubRows = lmsSubmissions.filter((s) => {
      const owner =
        assignmentOwnerById.get(String(s.assignmentId || s.assignment_id || '')) ||
        roomOwnerById.get(String(s.roomId || s.room_id || '')) ||
        '';
      return owner === uid && matchesPeriodDate(s.submittedAt ?? s.submitted_at, monthYm, scope);
    });
    const myReviewedSubs = mySubRows.filter((s) => {
      if (String(s.status || '') === 'graded') return true;
      const meta = typeof s.metadata === 'object' ? s.metadata : {};
      return meta?.physicalVerification === 'confirmed' || meta?.physicalVerification === 'rejected';
    });
    const myAssessments = academicAssessments.filter(
      (a) =>
        String(a.teacherId || '') === uid &&
        matchesPeriodDate(a.date || a.createdAt, monthYm, scope)
    );

    const bookStatRaw = booksByTeacher.get(uid) || { pub: 0, draft: 0, objs: 0 };
    const totalLmsOutputs =
      myMaterials.length + myAssignments.length + bookStatRaw.pub + myAssessments.length;

    // Progressive target (eliminates "1 upload = 75%" inflation)
    const targetLmsOutputs =
      scope === 'month'
        ? Math.min(8, Math.max(3, classesCount || 3))
        : Math.min(20, Math.max(8, (classesCount || 2) * 3));
    const outputProgressScore =
      totalLmsOutputs > 0 ? clamp100((totalLmsOutputs / targetLmsOutputs) * 100) : 0;

    let lmsEvalScore = 0;
    if (mySubRows.length > 0) {
      const reviewRate = (myReviewedSubs.length / mySubRows.length) * 100;
      lmsEvalScore = clamp100(reviewRate * 0.6 + outputProgressScore * 0.4);
    } else {
      lmsEvalScore = outputProgressScore;
    }

    const lmsDetail =
      mySubRows.length > 0
        ? `Koreksi ${myReviewedSubs.length}/${mySubRows.length} tugas • ${totalLmsOutputs}/${targetLmsOutputs} target materi/evaluasi`
        : totalLmsOutputs > 0
          ? `${totalLmsOutputs}/${targetLmsOutputs} target output (${myMaterials.length} materi • ${myAssignments.length} tugas • ${myAssessments.length} nilai)`
          : `Belum ada aktivitas LMS/evaluasi (0/${targetLmsOutputs} target)`;

    // --- PILAR 4: Kepuasan & Pemahaman Siswa — Refleksi Anonim (15%, Eksternal, min >= 3) ---
    const myReflections = lessonReflections.filter(
      (r) =>
        (String(r.teacherId || '') === uid || norm(r.teacherName) === norm(name)) &&
        matchesPeriodDate(r.sessionDate || r.createdAt, monthYm, scope)
    );
    let reflectionSatisfactionPercent: number | null = null;
    if (myReflections.length >= PRINCIPAL_MIN_SAMPLE_RESPONSES) {
      const sumPct = myReflections.reduce(
        (acc, r) => acc + computeSingleReflectionSatisfactionPercent(r),
        0
      );
      reflectionSatisfactionPercent = clamp100(sumPct / myReflections.length);
    }
    const refleksiDetail =
      reflectionSatisfactionPercent !== null
        ? `${reflectionSatisfactionPercent}% kepuasan (${myReflections.length} respons anonim)`
        : myReflections.length > 0
          ? `Menunggu sampel siswa ${myReflections.length}/${PRINCIPAL_MIN_SAMPLE_RESPONSES} (belum masuk plafon aktif)`
          : 'Menunggu refleksi siswa (belum masuk plafon aktif)';

    // --- PILAR 5: Hasil Supervisi Akademik (10%, Eksternal — Menunggu Jadwal KS) ---
    const mySupervisions = supervisions.filter((sup) => {
      const tid = String(sup.teacherId || sup.teacherUid || '').trim();
      const matched = tid ? tid === uid : norm(sup.teacherName) === norm(name);
      if (!matched) return false;
      const st = norm(sup.status);
      const hasScore = Number.isFinite(Number(sup.finalScore ?? sup.totalScore ?? sup.score));
      return (
        (st === 'completed' || st === 'selesai' || hasScore) &&
        matchesPeriodDate(sup.date || sup.completedAt || sup.createdAt, monthYm, scope)
      );
    });
    const myOpenFollowUps = supervisionFollowUps.filter((fu) => {
      const tid = String(fu.teacherId || fu.teacherUid || '').trim();
      const matched = tid ? tid === uid : norm(fu.teacherName) === norm(name);
      return matched && norm(fu.status) !== 'completed' && norm(fu.status) !== 'selesai';
    });

    let supervisionAvgScore: number | null = null;
    let supervisionScore: number | null = null;
    if (mySupervisions.length > 0) {
      const scores = mySupervisions
        .map((s) => Number(s.finalScore ?? s.totalScore ?? s.score))
        .filter((n) => Number.isFinite(n) && n >= 0);
      if (scores.length > 0) {
        supervisionAvgScore = clamp100(scores.reduce((a, b) => a + b, 0) / scores.length);
        const followUpPenalty = Math.min(15, myOpenFollowUps.length * 5);
        supervisionScore = clamp100(supervisionAvgScore - followUpPenalty);
      }
    }
    const supervisiDetail =
      supervisionScore !== null
        ? `Rata-rata ${supervisionAvgScore} (${mySupervisions.length} supervisi${myOpenFollowUps.length > 0 ? `, ${myOpenFollowUps.length} RTL terbuka` : ''})`
        : 'Menunggu supervisi Kepala Sekolah (belum masuk plafon aktif)';

    // --- PILAR 6: Respon Konsultasi & Pembinaan Siswa (10%, Kendali Guru) ---
    const myConsults = studentConsultations.filter(
      (c) =>
        (String(c.teacherId || '') === uid || norm(c.teacherName) === norm(name)) &&
        matchesPeriodDate(c.createdAt, monthYm, scope)
    );
    const answeredConsults = myConsults.filter(
      (c) => Boolean(String(c.teacherReply || c.reply || '').trim()) || norm(c.status) === 'answered'
    );
    const myNotes = studentCases.filter(
      (c) => String(c.teacherId || '') === uid && matchesPeriodDate(c.createdAt, monthYm, scope)
    );

    const targetNotes = scope === 'month' ? 3 : 8;
    const noteProgress = clamp100((myNotes.length / targetNotes) * 100);
    let pembinaanScore = 0;
    if (myConsults.length > 0) {
      const replyRate = (answeredConsults.length / myConsults.length) * 100;
      pembinaanScore = clamp100(replyRate * 0.75 + noteProgress * 0.25);
    } else {
      pembinaanScore = noteProgress;
    }
    const pembinaanDetail =
      myConsults.length > 0
        ? `${answeredConsults.length}/${myConsults.length} konsultasi dijawab • ${myNotes.length}/${targetNotes} catatan pembinaan`
        : myNotes.length > 0
          ? `${myNotes.length}/${targetNotes} target catatan perkembangan/apresiasi siswa`
          : `Belum ada konsultasi/catatan pembinaan (0/${targetNotes} target)`;

    // Check whether this teacher has ANY real recorded activity in the period (otherwise BELUM_ADA_DATA)
    const hasAnyActivity =
      scheduledSop > 0 ||
      loggedKbm > 0 ||
      myProta.length > 0 ||
      rppArchiveCount > 0 ||
      lkpdArchiveCount > 0 ||
      totalLmsOutputs > 0 ||
      mySubRows.length > 0 ||
      reflectionSatisfactionPercent !== null ||
      supervisionScore !== null ||
      myConsults.length > 0 ||
      myNotes.length > 0;

    const makePillar = (
      key: TeacherPillarScore['key'],
      label: string,
      shortLabel: string,
      weight: number,
      control: 'teacher' | 'external',
      score: number | null,
      detail: string
    ): TeacherPillarScore => {
      const effectiveScore = control === 'teacher' && !hasAnyActivity ? null : score;
      const weightedPoints =
        effectiveScore !== null ? round1((effectiveScore * weight) / 100) : 0;
      const isActiveInCeiling =
        control === 'teacher' ? true : effectiveScore !== null;
      return {
        key,
        label,
        shortLabel,
        weight,
        control,
        score: effectiveScore,
        weightedPoints,
        isActiveInCeiling,
        detail,
      };
    };

    const pillars: TeacherPillarScore[] = [
      makePillar(
        'sopKbm',
        'Disiplin SOP Absensi & Jurnal KBM',
        'SOP KBM',
        PILLAR_WEIGHTS.sopKbm,
        'teacher',
        sopScore,
        sopDetail
      ),
      makePillar(
        'perangkat',
        'Kesiapan Perangkat Ajar (Prota & RPP Terjadwal)',
        'Perangkat',
        PILLAR_WEIGHTS.perangkat,
        'teacher',
        perangkatScore,
        perangkatDetail
      ),
      makePillar(
        'lmsEvaluasi',
        'Aktivitas LMS, Penilaian & Koreksi',
        'LMS & Nilai',
        PILLAR_WEIGHTS.lmsEvaluasi,
        'teacher',
        lmsEvalScore,
        lmsDetail
      ),
      makePillar(
        'refleksiSiswa',
        'Kepuasan & Pemahaman Siswa (Anonim)',
        'Refleksi',
        PILLAR_WEIGHTS.refleksiSiswa,
        'external',
        reflectionSatisfactionPercent,
        refleksiDetail
      ),
      makePillar(
        'supervisi',
        'Hasil Supervisi Akademik',
        'Supervisi',
        PILLAR_WEIGHTS.supervisi,
        'external',
        supervisionScore,
        supervisiDetail
      ),
      makePillar(
        'pembinaan',
        'Respon Konsultasi & Pembinaan Siswa',
        'Pembinaan',
        PILLAR_WEIGHTS.pembinaan,
        'teacher',
        pembinaanScore,
        pembinaanDetail
      ),
    ];

    // --- OPTION B: Pure Cumulative Weighted Points + Transparent Active Ceiling ---
    const pendingExternalPillars: PendingExternalPillar[] = [];
    let activeMaxPoints = TEACHER_CONTROLLED_BASE_POINTS; // Always 75 for the 4 teacher-controlled pillars
    if (reflectionSatisfactionPercent !== null) {
      activeMaxPoints += PILLAR_WEIGHTS.refleksiSiswa;
    } else {
      pendingExternalPillars.push({
        key: 'refleksiSiswa',
        label: 'Refleksi Siswa',
        weight: PILLAR_WEIGHTS.refleksiSiswa,
      });
    }
    if (supervisionScore !== null) {
      activeMaxPoints += PILLAR_WEIGHTS.supervisi;
    } else {
      pendingExternalPillars.push({
        key: 'supervisi',
        label: 'Supervisi KS',
        weight: PILLAR_WEIGHTS.supervisi,
      });
    }

    const rawCumulativeSum = round1(
      pillars.reduce((acc, p) => acc + p.weightedPoints, 0)
    );
    const baseScore = hasAnyActivity ? rawCumulativeSum : null;

    // --- NILAI PLUS: INOVASI PRODUKSI BUKU INTERAKTIF (+0..+5) ---
    const bookStats = computeBookInnovationBonus({
      publishedBooksCount: bookStatRaw.pub,
      draftBooksCount: bookStatRaw.draft,
      totalInteractiveObjects: bookStatRaw.objs,
      schoolAvgPublishedBooks,
      maxPublishedBooksInSchool,
    });

    const finalScore =
      baseScore !== null
        ? Math.min(100, Math.round(baseScore + bookStats.bonusPoints))
        : null;

    const activeAchievementPercent =
      baseScore !== null && activeMaxPoints > 0
        ? Math.min(100, Math.round(((baseScore + bookStats.bonusPoints) / activeMaxPoints) * 100))
        : null;

    const grade = resolvePerformanceGrade(activeAchievementPercent);

    // Recognition badges (only awarded on genuine substantive achievement)
    const badges: string[] = [];
    if (bookStats.bonusPoints >= 3 || bookStats.publishedBooksCount >= 2) {
      badges.push('Inovator Buku Digital');
    }
    if (sopScore === 100 && loggedKbm >= 2) {
      badges.push('Disiplin SOP 100%');
    }
    if (reflectionSatisfactionPercent !== null && reflectionSatisfactionPercent >= 90) {
      badges.push('Favorit Siswa');
    }
    if (perangkatScore >= 90 && protaApproved > 0 && (scheduledDueTpCount === 0 || coveredDueTpCount >= scheduledDueTpCount)) {
      badges.push('Perangkat Lengkap');
    }

    // Actionable, polite self-improvement hints
    const improvementHints: string[] = [];
    if (missedSop > 0) {
      improvementHints.push(
        `Lengkapi ${missedSop} sesi absensi & jurnal KBM yang masih terlewat sesuai jadwal kalender.`
      );
    } else if (hasAnyActivity && loggedKbm === 0) {
      improvementHints.push(
        'Catat absensi & jurnal KBM secara rutin untuk membuka bobot terbesar (25 poin).'
      );
    }
    if (myProta.length === 0 && (subjects.length > 0 || rppArchiveCount > 0)) {
      improvementHints.push(
        'Susun & ajukan Prota/Promes ke Waka Kurikulum terlebih dahulu agar pemenuhan RPP per TP terjadwal terhitung penuh (20 poin).'
      );
    } else if (scheduledDueTpCount > 0 && coveredDueTpCount < scheduledDueTpCount) {
      const remainingTp = scheduledDueTpCount - coveredDueTpCount;
      improvementHints.push(
        `Lengkapi ${remainingTp} RPP lagi untuk memenuhi seluruh ${scheduledDueTpCount} TP yang terjadwal pada periode ini (${coveredDueTpCount}/${scheduledDueTpCount} TP terpenuhi).`
      );
    } else if (rppComplianceRate !== null && rppComplianceRate < 85) {
      improvementHints.push(
        `Tautkan arsip RPP pada setiap sesi absensi KBM (saat ini kepatuhan RPP ${rppComplianceRate}%).`
      );
    }
    const unreviewedSubs = mySubRows.length - myReviewedSubs.length;
    if (unreviewedSubs > 0) {
      improvementHints.push(
        `Periksa/konfirmasi ${unreviewedSubs} pengumpulan tugas atau LKS fisik siswa di Kelas Digital (LMS).`
      );
    } else if (hasAnyActivity && totalLmsOutputs < targetLmsOutputs) {
      improvementHints.push(
        `Tambahkan materi, tugas, atau asesmen di LMS/Nilai (${totalLmsOutputs}/${targetLmsOutputs} target periode ini).`
      );
    }
    const unansweredConsults = myConsults.length - answeredConsults.length;
    if (unansweredConsults > 0) {
      improvementHints.push(
        `Balas ${unansweredConsults} pertanyaan konsultasi siswa di tab Siswa & Ekskul.`
      );
    } else if (hasAnyActivity && myNotes.length < targetNotes) {
      improvementHints.push(
        `Catat pembinaan/apresiasi perkembangan siswa (${myNotes.length}/${targetNotes} target periode ini).`
      );
    }
    if (bookStats.publishedBooksCount === 0) {
      improvementHints.push(
        'Terbitkan karya Buku Interaktif di Kelas Digital (LMS) untuk meraih Nilai Plus Inovasi hingga +5 poin.'
      );
    } else if (bookStats.bonusPoints < 5) {
      improvementHints.push(
        'Tambah konten atau objek interaktif pada Buku Digital Anda untuk meraih Nilai Plus Inovasi maksimal (+5).'
      );
    }

    return {
      rank: 0,
      uid,
      name,
      email,
      photoUrl,
      subjects,
      classesCount,
      baseScore,
      bookInnovationBonus: bookStats.bonusPoints,
      finalScore,
      activeMaxPoints,
      activeAchievementPercent,
      pendingExternalPillars,
      grade,
      pillars,
      bookStats,
      evidence: {
        scheduledSopSessions: scheduledSop,
        loggedKbmSessions: loggedKbm,
        missedSopSessions: missedSop,
        rppComplianceRate,
        protaTotal: myProta.length,
        protaApproved,
        assignedSubjectClassPairs: totalTargetPairs,
        protaCoveredPairs,
        scheduledDueTpCount,
        coveredDueTpCount,
        tpRppCoverageRate,
        semesterKey: semWindow.semesterKey,
        rppArchiveCount,
        lkpdArchiveCount,
        lmsMaterialsCount: myMaterials.length,
        lmsAssignmentsCount: myAssignments.length,
        lmsSubmissionsTotal: mySubRows.length,
        lmsSubmissionsReviewed: myReviewedSubs.length,
        assessmentsCount: myAssessments.length,
        reflectionCount: myReflections.length,
        reflectionSatisfactionPercent,
        supervisionCount: mySupervisions.length,
        supervisionAvgScore,
        openFollowUpsCount: myOpenFollowUps.length,
        consultationsTotal: myConsults.length,
        consultationsAnswered: answeredConsults.length,
        studentNotesCount: myNotes.length,
      },
      badges: badges.slice(0, 3),
      improvementHints: improvementHints.slice(0, 4),
    };
  });

  // Sort: evaluated first -> highest finalScore (real cumulative pts) -> highest activeAchievementPercent -> bookBonus -> name
  const rankedTeachers = computedRows
    .sort((a, b) => {
      const aHas = a.finalScore !== null ? 1 : 0;
      const bHas = b.finalScore !== null ? 1 : 0;
      if (aHas !== bHas) return bHas - aHas;
      const scoreDiff = (b.finalScore ?? -1) - (a.finalScore ?? -1);
      if (scoreDiff !== 0) return scoreDiff;
      const achDiff = (b.activeAchievementPercent ?? -1) - (a.activeAchievementPercent ?? -1);
      if (achDiff !== 0) return achDiff;
      if (b.bookInnovationBonus !== a.bookInnovationBonus) {
        return b.bookInnovationBonus - a.bookInnovationBonus;
      }
      if (b.bookStats.publishedBooksCount !== a.bookStats.publishedBooksCount) {
        return b.bookStats.publishedBooksCount - a.bookStats.publishedBooksCount;
      }
      const baseDiff = (b.baseScore ?? -1) - (a.baseScore ?? -1);
      if (baseDiff !== 0) return baseDiff;
      return a.name.localeCompare(b.name, 'id');
    })
    .map((row, idx) => ({ ...row, rank: idx + 1 }));

  const evaluated = rankedTeachers.filter((t) => t.finalScore !== null);
  const avgFinalScore =
    evaluated.length > 0
      ? Math.round(
          (evaluated.reduce((s, t) => s + (t.finalScore as number), 0) / evaluated.length) * 10
        ) / 10
      : null;

  // Podium Top 3 strictly requires at least `BAIK` (>= 70% achievement on active pillars) — no false golden medals!
  const podiumQualified = evaluated.filter(
    (t) => (t.activeAchievementPercent ?? 0) >= 70
  );

  return {
    monthYm,
    scope,
    semesterKey: semWindow.semesterKey,
    schoolSummary: {
      totalTeachers: rankedTeachers.length,
      evaluatedTeachers: evaluated.length,
      avgFinalScore,
      istimewaCount: rankedTeachers.filter((t) => t.grade === 'ISTIMEWA').length,
      sangatBaikCount: rankedTeachers.filter((t) => t.grade === 'SANGAT_BAIK').length,
      baikCount: rankedTeachers.filter((t) => t.grade === 'BAIK').length,
      perluPembinaanCount: rankedTeachers.filter((t) => t.grade === 'PERLU_PEMBINAAN').length,
      totalPublishedBooks,
      bookInnovatorsCount: rankedTeachers.filter((t) => t.bookInnovationBonus > 0).length,
    },
    top3: podiumQualified.slice(0, 3),
    teachers: rankedTeachers,
  };
}
