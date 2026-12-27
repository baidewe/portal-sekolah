import { computeTeacherComplianceRows } from './teacherComplianceUtils';
import {
  computeSingleReflectionSatisfactionPercent,
  PRINCIPAL_MIN_SAMPLE_RESPONSES,
} from '../student/reflectionTypesAndUtils';

/**
 * Pure Deterministic 6-Pillar Teacher Performance & Book Innovation Engine (IPKG)
 *
 * 6 Base Pillars (Weighted 100% with automatic weight normalization for N/A pillars):
 *   1. Disiplin SOP Absensi & Jurnal KBM (25%)
 *   2. Kesiapan Perangkat Ajar: Prota/Promes & Kepatuhan RPP (20%)
 *   3. Aktivitas LMS, Evaluasi & Ketepatan Koreksi (20%)
 *   4. Kepuasan & Pemahaman Siswa — Refleksi Anonim, min >= 3 sampel (15%)
 *   5. Hasil Supervisi Akademik & Tindak Lanjut (10%)
 *   6. Respon Konsultasi & Pembinaan Siswa (10%)
 *
 * Plus Value — Nilai Plus Inovasi Konten Buku Interaktif (+0 s.d. +5 poin bonus):
 *   Rewards productive authors of published interactive LMS books (`lms_books`)
 *   without penalizing colleagues who have not yet published books.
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
  score: number | null; // 0..100 or null when not applicable / insufficient sample
  detail: string;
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
  baseScore: number | null; // 0..100 weighted across available pillars
  bookInnovationBonus: number; // 0..5
  finalScore: number | null; // min(100, baseScore + bookInnovationBonus)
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

function norm(v: unknown): string {
  return String(v || '').trim().toLowerCase();
}

function resolveMonthYm(monthYm?: string): string {
  if (monthYm && /^\d{4}-\d{2}$/.test(monthYm.trim())) return monthYm.trim();
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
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
  const st = norm(u.status || 'active');
  if (st === 'suspended' || st === 'disabled' || st === 'graduated') return false;
  const roles = [
    norm(u.role),
    ...(Array.isArray(u.additionalRoles) ? u.additionalRoles.map(norm) : []),
  ];
  return roles.includes('teacher');
}

function clamp100(v: number): number {
  return Math.max(0, Math.min(100, Math.round(v)));
}

export function resolvePerformanceGrade(finalScore: number | null): TeacherPerformanceGrade {
  if (finalScore === null) return 'BELUM_ADA_DATA';
  if (finalScore >= 90) return 'ISTIMEWA';
  if (finalScore >= 80) return 'SANGAT_BAIK';
  if (finalScore >= 70) return 'BAIK';
  return 'PERLU_PEMBINAAN';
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
    // >= 3 published books = maximum +5 innovation reward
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
 * Main deterministic evaluator: computes ranked 6-pillar + Book Innovation
 * performance report for every active teacher in the tenant.
 */
export function computeTeacherPerformanceRankings(
  input: TeacherPerformanceDatasetInput
): {
  monthYm: string;
  scope: 'month' | 'semester';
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
  const matchTenant = (d: any) => !tenantId || tenantId === 'default' || !d?.tenantId || d.tenantId === tenantId;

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

  // Reuse existing SOP attendance + RPP compliance engine for Pillar 1 & 2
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

    // --- PILAR 1: Disiplin SOP Absensi & Jurnal KBM (25%) ---
    const scheduledSop = comp?.scheduledSopSessions ?? 0;
    const loggedKbm = comp?.attendanceCount ?? 0;
    const missedSop = comp?.missedSopSessions ?? 0;
    let sopScore: number | null = null;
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
          : 'Belum ada jadwal efektif pada periode ini';

    // --- PILAR 2: Kesiapan Perangkat Ajar: Prota/Promes & Kepatuhan RPP (20%) ---
    const myProta = protaPromes.filter((p) => String(p.teacherId || '') === uid);
    const protaApproved = myProta.filter((p) => {
      const st = String(p.status || '').toUpperCase();
      return st === 'APPROVED' || st === 'CURRICULUM_VERIFIED' || st === 'VERIFIED';
    }).length;
    let protaScore: number | null = null;
    if (myProta.length > 0) {
      const sumProta = myProta.reduce((acc, p) => {
        const st = String(p.status || '').toUpperCase();
        if (st === 'APPROVED') return acc + 100;
        if (st === 'CURRICULUM_VERIFIED' || st === 'VERIFIED') return acc + 90;
        if (st === 'SUBMITTED') return acc + 75;
        return acc + 45;
      }, 0);
      protaScore = clamp100(sumProta / myProta.length);
    } else if (subjects.length > 0 && scheduledSop > 0) {
      protaScore = 0;
    }

    const rppArchiveCount = comp?.rppCount ?? 0;
    const lkpdArchiveCount = comp?.lkpdCount ?? 0;
    const rppComplianceRate = comp?.rppComplianceRate ?? null;
    let rppPartScore: number | null = rppComplianceRate;
    if (rppPartScore === null && (rppArchiveCount > 0 || lkpdArchiveCount > 0)) {
      rppPartScore = rppArchiveCount > 0 && lkpdArchiveCount > 0 ? 95 : 80;
    }

    const perangkatParts = [protaScore, rppPartScore].filter((v): v is number => v !== null);
    const perangkatScore =
      perangkatParts.length > 0
        ? clamp100(perangkatParts.reduce((a, b) => a + b, 0) / perangkatParts.length)
        : null;
    const perangkatDetail =
      perangkatParts.length > 0
        ? `Prota sah ${protaApproved}/${myProta.length} • RPP ${rppComplianceRate !== null ? `${rppComplianceRate}%` : `${rppArchiveCount} arsip`}`
        : 'Belum ada perangkat ajar tercatat';

    // --- PILAR 3: Aktivitas LMS, Evaluasi & Ketepatan Koreksi (20%) ---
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
    const totalLmsOutputs = myMaterials.length + myAssignments.length + bookStatRaw.pub + myAssessments.length;

    let lmsEvalScore: number | null = null;
    if (mySubRows.length > 0) {
      const reviewRate = (myReviewedSubs.length / mySubRows.length) * 100;
      const outputScore = Math.min(100, 60 + totalLmsOutputs * 10);
      lmsEvalScore = clamp100(reviewRate * 0.6 + outputScore * 0.4);
    } else if (totalLmsOutputs > 0) {
      lmsEvalScore = clamp100(Math.min(100, 65 + totalLmsOutputs * 10));
    } else if (loggedKbm >= 3) {
      lmsEvalScore = 40; // Taught >= 3 meetings without any LMS material/task/assessment yet
    }
    const lmsDetail =
      mySubRows.length > 0
        ? `Koreksi ${myReviewedSubs.length}/${mySubRows.length} tugas • ${myMaterials.length} materi • ${myAssessments.length} penilaian`
        : totalLmsOutputs > 0
          ? `${myMaterials.length} materi • ${myAssignments.length} tugas • ${myAssessments.length} penilaian`
          : 'Belum ada aktivitas LMS/penilaian';

    // --- PILAR 4: Kepuasan & Pemahaman Siswa — Refleksi Anonim (15%, min >= 3) ---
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
          ? `Sampel ${myReflections.length}/${PRINCIPAL_MIN_SAMPLE_RESPONSES} (belum masuk bobot)`
          : 'Belum ada refleksi siswa pada periode ini';

    // --- PILAR 5: Hasil Supervisi Akademik (10%) ---
    const mySupervisions = supervisions.filter((sup) => {
      const tid = String(sup.teacherId || sup.teacherUid || '').trim();
      const matched = tid ? tid === uid : norm(sup.teacherName) === norm(name);
      if (!matched) return false;
      const st = norm(sup.status);
      const hasScore = Number.isFinite(Number(sup.finalScore ?? sup.totalScore ?? sup.score));
      return (st === 'completed' || st === 'selesai' || hasScore) && matchesPeriodDate(sup.date || sup.completedAt || sup.createdAt, monthYm, scope);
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
        : 'Belum ada jadwal supervisi selesai (bobot dinormalisasi)';

    // --- PILAR 6: Respon Konsultasi & Pembinaan Siswa (10%) ---
    const myConsults = studentConsultations.filter(
      (c) =>
        (String(c.teacherId || '') === uid || norm(c.teacherName) === norm(name)) &&
        matchesPeriodDate(c.createdAt, monthYm, scope)
    );
    const answeredConsults = myConsults.filter(
      (c) => Boolean(String(c.teacherReply || c.reply || '').trim()) || norm(c.status) === 'answered'
    );
    const myNotes = studentCases.filter(
      (c) =>
        String(c.teacherId || '') === uid &&
        matchesPeriodDate(c.createdAt, monthYm, scope)
    );

    let pembinaanScore: number | null = null;
    if (myConsults.length > 0) {
      const replyRate = (answeredConsults.length / myConsults.length) * 100;
      const noteBonus = Math.min(10, myNotes.length * 5);
      pembinaanScore = clamp100(replyRate * 0.9 + noteBonus);
    } else if (myNotes.length > 0) {
      pembinaanScore = clamp100(Math.min(100, 75 + myNotes.length * 10));
    }
    const pembinaanDetail =
      myConsults.length > 0
        ? `${answeredConsults.length}/${myConsults.length} konsultasi dijawab • ${myNotes.length} catatan siswa`
        : myNotes.length > 0
          ? `${myNotes.length} catatan perkembangan/apresiasi siswa`
          : 'Belum ada konsultasi/catatan pada periode ini';

    const pillars: TeacherPillarScore[] = [
      {
        key: 'sopKbm',
        label: 'Disiplin SOP Absensi & Jurnal KBM',
        shortLabel: 'SOP KBM',
        weight: PILLAR_WEIGHTS.sopKbm,
        score: sopScore,
        detail: sopDetail,
      },
      {
        key: 'perangkat',
        label: 'Kesiapan Perangkat Ajar (Prota & RPP)',
        shortLabel: 'Perangkat',
        weight: PILLAR_WEIGHTS.perangkat,
        score: perangkatScore,
        detail: perangkatDetail,
      },
      {
        key: 'lmsEvaluasi',
        label: 'Aktivitas LMS, Penilaian & Koreksi',
        shortLabel: 'LMS & Nilai',
        weight: PILLAR_WEIGHTS.lmsEvaluasi,
        score: lmsEvalScore,
        detail: lmsDetail,
      },
      {
        key: 'refleksiSiswa',
        label: 'Kepuasan & Pemahaman Siswa (Anonim)',
        shortLabel: 'Refleksi',
        weight: PILLAR_WEIGHTS.refleksiSiswa,
        score: reflectionSatisfactionPercent,
        detail: refleksiDetail,
      },
      {
        key: 'supervisi',
        label: 'Hasil Supervisi Akademik',
        shortLabel: 'Supervisi',
        weight: PILLAR_WEIGHTS.supervisi,
        score: supervisionScore,
        detail: supervisiDetail,
      },
      {
        key: 'pembinaan',
        label: 'Respon Konsultasi & Pembinaan Siswa',
        shortLabel: 'Pembinaan',
        weight: PILLAR_WEIGHTS.pembinaan,
        score: pembinaanScore,
        detail: pembinaanDetail,
      },
    ];

    // Auto-normalized weighted average across pillars that have real data
    const activePillars = pillars.filter((p) => p.score !== null);
    const activeWeightSum = activePillars.reduce((acc, p) => acc + p.weight, 0);
    const baseScore =
      activeWeightSum > 0
        ? Math.round(
            (activePillars.reduce((acc, p) => acc + (p.score as number) * p.weight, 0) /
              activeWeightSum) *
              10
          ) / 10
        : null;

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
        : bookStats.bonusPoints > 0
          ? Math.min(100, 75 + bookStats.bonusPoints)
          : null;

    const grade = resolvePerformanceGrade(finalScore);

    // Recognition badges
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
    if (perangkatScore !== null && perangkatScore >= 90) {
      badges.push('Perangkat Lengkap');
    }

    // Actionable, polite self-improvement hints
    const improvementHints: string[] = [];
    if (missedSop > 0) {
      improvementHints.push(
        `Lengkapi ${missedSop} sesi absensi & jurnal KBM yang masih terlewat sesuai jadwal kalender.`
      );
    }
    if (rppComplianceRate !== null && rppComplianceRate < 85) {
      improvementHints.push(
        `Tautkan arsip RPP pada setiap sesi absensi KBM (saat ini kepatuhan RPP ${rppComplianceRate}%).`
      );
    } else if (myProta.length === 0 && subjects.length > 0) {
      improvementHints.push('Susun & ajukan Prota/Promes ke Waka Kurikulum agar perangkat ajar lengkap.');
    }
    const unreviewedSubs = mySubRows.length - myReviewedSubs.length;
    if (unreviewedSubs > 0) {
      improvementHints.push(
        `Periksa/konfirmasi ${unreviewedSubs} pengumpulan tugas atau LKS fisik siswa di Kelas Digital (LMS).`
      );
    }
    const unansweredConsults = myConsults.length - answeredConsults.length;
    if (unansweredConsults > 0) {
      improvementHints.push(
        `Balas ${unansweredConsults} pertanyaan konsultasi siswa di tab Siswa & Ekskul.`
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

  // Sort: highest finalScore -> highest bookInnovationBonus -> publishedBooksCount -> baseScore -> name
  const rankedTeachers = computedRows
    .sort((a, b) => {
      const aHas = a.finalScore !== null ? 1 : 0;
      const bHas = b.finalScore !== null ? 1 : 0;
      if (aHas !== bHas) return bHas - aHas;
      const scoreDiff = (b.finalScore ?? -1) - (a.finalScore ?? -1);
      if (scoreDiff !== 0) return scoreDiff;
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

  return {
    monthYm,
    scope,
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
    top3: evaluated.slice(0, 3),
    teachers: rankedTeachers,
  };
}
