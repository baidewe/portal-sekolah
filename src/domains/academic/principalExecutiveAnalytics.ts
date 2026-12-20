import {
  computeTeacherComplianceRows,
  type TeacherComplianceRow,
  type TeacherEvaluationGrade,
} from './teacherComplianceUtils';
import {
  aggregateSchoolDailyAttendance,
  type ClassDailyAttendanceSummary,
} from './dailyAttendanceUtils';

/**
 * Lapis 1 — Deterministic Principal Executive Evidence Aggregator
 *
 * Pure, side-effect-free operational intelligence engine shared identically by:
 * - Backend API (`server/principalAnalyticsApi.ts` reading MySQL `app_documents` + `lms_books`)
 * - Mode Virtual / Public Demo (`src/foundation/sandbox/VirtualDatabase.ts`)
 *
 * Computes 4 objective operational pillars + priority anomalies + compact AI evidence packet (~800 tokens)
 * with ZERO LLM guesswork on numbers, teacher names, class names, or compliance rates.
 */

export type ExecutiveHealthStatus = 'SEHAT' | 'PERLU_PERHATIAN' | 'KRITIS' | 'AWAL_OPERASIONAL';

export type ActionTargetRole =
  | 'Waka Kurikulum'
  | 'Guru & Wali Kelas'
  | 'Guru Piket'
  | 'Tata Usaha & Bendahara'
  | 'Kepala Sekolah';

export interface ExecutivePriorityAlert {
  id: string;
  severity: 'high' | 'medium' | 'info';
  targetRole: ActionTargetRole;
  pillar: 'kbmGuru' | 'akademikSiswa' | 'kurikulumSupervisi' | 'tuKeuanganPpdb';
  title: string;
  evidence: string;
}

export interface PrincipalExecutiveSnapshot {
  meta: {
    tenantId: string;
    schoolName: string;
    monthYm: string;
    todayIso: string;
    generatedAt: number;
    kktpDefault: number;
    totalStudents: number;
    totalTeachers: number;
    totalClasses: number;
  };
  overallHealthScore: number | null; // 0..100 weighted average across pillars with data
  overallStatus: ExecutiveHealthStatus;
  pillars: {
    kbmGuru: {
      score: number | null;
      activeTeachers: number;
      totalSessionsLogged: number;
      scheduledSopSessions: number;
      totalMissedSopSessions: number;
      avgSopAttendanceRate: number | null;
      totalSessionsWithRpp: number;
      totalSessionsWithoutRpp: number;
      avgRppComplianceRate: number | null;
      piketHandoverCount: number;
      piketHandledCount: number;
      publishedLmsBooks: number;
      attentionTeachers: Array<{
        name: string;
        attendanceCount: number;
        sopAttendanceRate: number | null;
        missedSopSessions: number;
        rppComplianceRate: number | null;
        sessionsWithoutRpp: number;
        evaluationGrade: TeacherEvaluationGrade;
        sampleMissed: string[];
      }>;
      topTeachers: Array<{
        name: string;
        attendanceCount: number;
        sopAttendanceRate: number | null;
        rppComplianceRate: number | null;
      }>;
    };
    akademikSiswa: {
      score: number | null;
      monthAttendanceRate: number | null;
      todayAttendanceRate: number | null;
      recordedStudentDays: number;
      hadirDays: number;
      bolosParsialDays: number;
      sakitIzinDays: number;
      alpaFullDays: number;
      attentionClasses: Array<{
        className: string;
        studentCount: number;
        attendanceRate: number | null;
        bolosParsialDays: number;
        alpaDays: number;
      }>;
      gradedEntriesCount: number;
      avgGradeOverall: number | null;
      belowKktpSubjects: Array<{
        subject: string;
        avgScore: number;
        sampleCount: number;
      }>;
      recentCasesCount: number;
      topCaseCategories: Array<{ category: string; count: number }>;
      reflectionCount: number;
      avgReflectionUnderstanding: number | null;
      openConsultationsCount: number;
    };
    kurikulumSupervisi: {
      score: number | null;
      scheduledSlotsCount: number;
      protaTotal: number;
      protaApproved: number;
      protaPending: number;
      protaDraft: number;
      protaApprovalRate: number | null;
      supervisionTotal: number;
      supervisionCompleted: number;
      supervisionAvgScore: number | null;
      openFollowUpsCount: number;
      publishedExamsCount: number;
    };
    tuKeuanganPpdb: {
      score: number | null;
      activeStudentsCount: number;
      biodataLockedCount: number;
      biodataCompleteCount: number;
      biodataReadinessRate: number | null;
      legalDocsIssuedCount: number;
      legalDocsSignedCount: number;
      approvedRevenueIdr: number;
      paymentsApprovedCount: number;
      paymentsPendingCount: number;
      paymentsTotalCount: number;
      paymentCollectionRate: number | null;
      ppdbTotalRegistrants: number;
      ppdbPendingReview: number;
      ppdbAccepted: number;
    };
  };
  priorityAlerts: ExecutivePriorityAlert[];
}

export interface PrincipalAnalyticsRawInput {
  tenantId: string;
  schoolName: string;
  monthYm?: string; // YYYY-MM
  todayIso?: string; // YYYY-MM-DD
  kktpDefault?: number;
  users: any[];
  classesCount?: number;
  schedules: any[];
  calendarEvents: any[];
  attendanceLogs: any[];
  teacherDocs: any[];
  teacherAbsences: any[];
  piketLogs: any[];
  protaPromes: any[];
  lmsBooks?: any[];
  academicAssessments?: any[];
  academicGrades?: any[];
  studentCases?: any[];
  supervisions?: any[];
  supervisionFollowUps?: any[];
  examSchedules?: any[];
  payments?: any[];
  legalDocs?: any[];
  admissionRegistrations?: any[];
  lessonReflections?: any[];
  studentConsultations?: any[];
}

function clampScore(v: number): number {
  return Math.max(0, Math.min(100, Math.round(v)));
}

function avgOrNull(values: Array<number | null | undefined>): number | null {
  const valid = values.filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
  if (valid.length === 0) return null;
  return clampScore(valid.reduce((a, b) => a + b, 0) / valid.length);
}

function getTodayIso(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

function isBiodataSufficientlyFilled(stu: any): boolean {
  if (!stu) return false;
  if (stu.biodataLocked || stu.biodataVerifiedAt) return true;
  const hasNisn = Boolean(String(stu.nisn || stu.nis || '').trim());
  const hasBirth = Boolean(String(stu.birthPlace || stu.tempatLahir || '').trim());
  const hasParent = Boolean(String(stu.fatherName || stu.namaAyah || stu.motherName || stu.namaIbu || '').trim());
  return hasNisn && hasBirth && hasParent;
}

export function buildPrincipalExecutiveSnapshot(
  input: PrincipalAnalyticsRawInput
): PrincipalExecutiveSnapshot {
  const tenantId = String(input.tenantId || 'default').trim();
  const todayIso = input.todayIso || getTodayIso();
  const monthYm = input.monthYm && /^\d{4}-\d{2}$/.test(input.monthYm) ? input.monthYm : todayIso.slice(0, 7);
  const kktpDefault = Math.max(50, Math.min(100, Number(input.kktpDefault) || 75));

  const matchTenant = (item: any) => !tenantId || tenantId === 'default' || !item?.tenantId || item.tenantId === tenantId;

  const users = (input.users || []).filter(matchTenant);
  const teachers = users.filter(
    (u) =>
      u &&
      (u.role === 'teacher' || (Array.isArray(u.additionalRoles) && u.additionalRoles.includes('teacher'))) &&
      u.status !== 'inactive'
  );
  const students = users.filter((u) => u && u.role === 'student' && u.status !== 'graduated' && u.status !== 'inactive');

  const schedules = (input.schedules || []).filter(matchTenant);
  const attendanceLogs = (input.attendanceLogs || []).filter(matchTenant);
  const teacherDocs = (input.teacherDocs || []).filter(matchTenant);
  const teacherAbsences = (input.teacherAbsences || []).filter(matchTenant);
  const piketLogs = (input.piketLogs || []).filter(matchTenant);
  const protaPromes = (input.protaPromes || []).filter(matchTenant);
  const lmsBooks = (input.lmsBooks || []).filter(matchTenant);
  const academicAssessments = (input.academicAssessments || []).filter(matchTenant);
  const academicGrades = (input.academicGrades || []).filter(matchTenant);
  const studentCases = (input.studentCases || []).filter(matchTenant);
  const supervisions = (input.supervisions || []).filter(matchTenant);
  const supervisionFollowUps = (input.supervisionFollowUps || []).filter(matchTenant);
  const examSchedules = (input.examSchedules || []).filter(matchTenant);
  const payments = (input.payments || []).filter(matchTenant);
  const legalDocs = (input.legalDocs || []).filter(matchTenant);
  const admissionRegs = (input.admissionRegistrations || []).filter(matchTenant);
  const lessonReflections = (input.lessonReflections || []).filter(matchTenant);
  const studentConsultations = (input.studentConsultations || []).filter(matchTenant);

  const distinctClasses = new Set<string>();
  students.forEach((s) => {
    if (s.className) distinctClasses.add(String(s.className).trim());
  });
  schedules.forEach((s) => {
    if (s.className) distinctClasses.add(String(s.className).trim());
  });
  const totalClasses = Math.max(Number(input.classesCount || 0), distinctClasses.size);

  // ============================================================================
  // PILAR 1: KBM & DISIPLIN GURU
  // ============================================================================
  const complianceRows: TeacherComplianceRow[] = computeTeacherComplianceRows({
    teachers,
    attendanceLogs,
    teacherDocs,
    teacherAbsences,
    piketLogs,
    schedules,
    calendarEvents: input.calendarEvents || [],
    todayIso,
    evaluationMonth: monthYm,
    tenantId,
  });

  const totalSessionsLogged = complianceRows.reduce((s, r) => s + r.attendanceCount, 0);
  const totalSessionsWithRpp = complianceRows.reduce((s, r) => s + r.sessionsWithRpp, 0);
  const totalSessionsWithoutRpp = complianceRows.reduce((s, r) => s + r.sessionsWithoutRpp, 0);
  const scheduledSopSessions = complianceRows.reduce((s, r) => s + r.scheduledSopSessions, 0);
  const totalMissedSopSessions = complianceRows.reduce((s, r) => s + r.missedSopSessions, 0);
  const piketHandoverCount = complianceRows.reduce((s, r) => s + Math.max(r.absenceHandoverCount, r.piketCoverCount), 0);
  const piketHandledCount = complianceRows.reduce((s, r) => s + Math.max(r.absenceHandledCount, r.piketCoverCount), 0);

  const avgSopAttendanceRate =
    scheduledSopSessions > 0
      ? clampScore(((scheduledSopSessions - totalMissedSopSessions) / scheduledSopSessions) * 100)
      : null;
  const avgRppComplianceRate =
    totalSessionsLogged > 0
      ? clampScore((totalSessionsWithRpp / totalSessionsLogged) * 100)
      : null;

  const publishedLmsBooks = lmsBooks.filter((b) => String(b?.status || '').toLowerCase() === 'published').length;

  const kbmScore = avgOrNull([avgSopAttendanceRate, avgRppComplianceRate]);

  const attentionTeachers = complianceRows
    .filter((r) => r.evaluationGrade === 'PERLU_PEMBINAAN' || r.missedSopSessions > 0 || r.sessionsWithoutRpp > 0)
    .slice(0, 5)
    .map((r) => ({
      name: r.name,
      attendanceCount: r.attendanceCount,
      sopAttendanceRate: r.sopAttendanceRate,
      missedSopSessions: r.missedSopSessions,
      rppComplianceRate: r.rppComplianceRate,
      sessionsWithoutRpp: r.sessionsWithoutRpp,
      evaluationGrade: r.evaluationGrade,
      sampleMissed: r.missedSopDetails
        .slice(0, 3)
        .map((m) => `${m.className} ${m.subject} Pert.${m.pertemuanKe} (${m.dateLabelId})`),
    }));

  const topTeachers = complianceRows
    .filter((r) => r.evaluationGrade === 'SANGAT_BAIK' && r.attendanceCount > 0)
    .sort((a, b) => b.attendanceCount - a.attendanceCount)
    .slice(0, 5)
    .map((r) => ({
      name: r.name,
      attendanceCount: r.attendanceCount,
      sopAttendanceRate: r.sopAttendanceRate,
      rppComplianceRate: r.rppComplianceRate,
    }));

  // ============================================================================
  // PILAR 2: AKADEMIK & KEDISIPLINAN SISWA
  // ============================================================================
  const dailySummary = aggregateSchoolDailyAttendance({
    students,
    attendanceLogs,
    monthYm,
    todayIso,
    tenantId,
  });

  const attentionClasses = [...(dailySummary.byClass || [])]
    .filter((c: ClassDailyAttendanceSummary) => c.recordedStudentDays > 0)
    .sort((a, b) => {
      const issueA = a.bolosParsialDays * 2 + a.alpaDays * 2;
      const issueB = b.bolosParsialDays * 2 + b.alpaDays * 2;
      if (issueB !== issueA) return issueB - issueA;
      return (a.attendanceRate ?? 100) - (b.attendanceRate ?? 100);
    })
    .slice(0, 5)
    .map((c) => ({
      className: c.className,
      studentCount: c.studentCount,
      attendanceRate: c.attendanceRate,
      bolosParsialDays: c.bolosParsialDays,
      alpaDays: c.alpaDays,
    }));

  // Subject average grades vs KKTP
  const assessmentById = new Map<string, any>();
  for (const a of academicAssessments) {
    if (a?.id) assessmentById.set(String(a.id), a);
  }
  const subjScores = new Map<string, { sum: number; count: number }>();
  let totalGradeSum = 0;
  let totalGradeCount = 0;
  for (const g of academicGrades) {
    const score = Number(g?.score ?? g?.nilai ?? NaN);
    if (!Number.isFinite(score) || score < 0 || score > 100) continue;
    const linkedAss = g?.assessmentId ? assessmentById.get(String(g.assessmentId)) : null;
    const subj = String(g?.subject || linkedAss?.subject || '').trim();
    totalGradeSum += score;
    totalGradeCount += 1;
    if (subj) {
      const cur = subjScores.get(subj) || { sum: 0, count: 0 };
      cur.sum += score;
      cur.count += 1;
      subjScores.set(subj, cur);
    }
  }
  const avgGradeOverall = totalGradeCount > 0 ? Math.round((totalGradeSum / totalGradeCount) * 10) / 10 : null;
  const belowKktpSubjects = Array.from(subjScores.entries())
    .map(([subject, s]) => ({
      subject,
      avgScore: Math.round((s.sum / s.count) * 10) / 10,
      sampleCount: s.count,
    }))
    .filter((s) => s.avgScore < kktpDefault)
    .sort((a, b) => a.avgScore - b.avgScore)
    .slice(0, 5);

  const monthPrefix = `${monthYm}-`;
  const monthCases = studentCases.filter((c) => {
    const dStr = String(c?.date || '');
    if (dStr.startsWith(monthPrefix)) return true;
    const ts = Number(c?.createdAt || 0);
    if (ts > 0) {
      const dt = new Date(ts);
      const ym = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
      return ym === monthYm;
    }
    return false;
  });
  const caseCatMap = new Map<string, number>();
  for (const c of monthCases) {
    const cat = String(c?.category || 'Catatan Umum').trim();
    caseCatMap.set(cat, (caseCatMap.get(cat) || 0) + 1);
  }
  const topCaseCategories = Array.from(caseCatMap.entries())
    .map(([category, count]) => ({ category, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 4);

  const academicGradeScore =
    avgGradeOverall !== null ? clampScore((avgGradeOverall / Math.max(1, kktpDefault)) * 85) : null;

  const monthReflections = lessonReflections.filter((r) => {
    const dStr = String(r?.date || '');
    if (dStr.startsWith(monthPrefix)) return true;
    const ts = Number(r?.createdAt || r?.updatedAt || 0);
    if (ts > 0) {
      const dt = new Date(ts);
      return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}` === monthYm;
    }
    return false;
  });
  const avgReflectionUnderstanding =
    monthReflections.length > 0
      ? clampScore(
          monthReflections.reduce((sum, r) => {
            const lv = Number(r?.understanding || 3);
            const pct = lv >= 4 ? 100 : lv === 3 ? 80 : lv === 2 ? 50 : 25;
            return sum + pct;
          }, 0) / monthReflections.length
        )
      : null;
  const openConsultationsCount = studentConsultations.filter(
    (c) => String(c?.status || 'open').toLowerCase() === 'open'
  ).length;

  const studentPillarScore = avgOrNull([dailySummary.monthRate, academicGradeScore]);

  // ============================================================================
  // PILAR 3: KURIKULUM & SUPERVISI
  // ============================================================================
  let protaApproved = 0;
  let protaPending = 0;
  let protaDraft = 0;
  for (const p of protaPromes) {
    const st = String(p?.status || 'draft').toLowerCase();
    if (
      st === 'approved' ||
      st === 'approved_principal' ||
      st === 'signed' ||
      st === 'verified_ks' ||
      st === 'published'
    ) {
      protaApproved += 1;
    } else if (
      st === 'submitted' ||
      st === 'pending' ||
      st === 'curriculum_verified' ||
      st === 'verified_curriculum' ||
      st === 'verified' ||
      st === 'review'
    ) {
      protaPending += 1;
    } else {
      protaDraft += 1;
    }
  }
  const protaTotal = protaPromes.length;
  const protaApprovalRate = protaTotal > 0 ? clampScore((protaApproved / protaTotal) * 100) : null;

  let supCompleted = 0;
  let supScoreSum = 0;
  let supScoreCount = 0;
  for (const s of supervisions) {
    const st = String(s?.status || '').toLowerCase();
    if (st === 'completed' || st === 'approved' || st === 'verified' || st === 'reviewed' || st === 'selesai') {
      supCompleted += 1;
    }
    const sc = Number(s?.finalScore ?? s?.score ?? NaN);
    if (Number.isFinite(sc) && sc > 0) {
      supScoreSum += sc;
      supScoreCount += 1;
    }
  }
  const supervisionTotal = supervisions.length;
  const supervisionCompletionRate =
    supervisionTotal > 0 ? clampScore((supCompleted / supervisionTotal) * 100) : null;
  const supervisionAvgScore = supScoreCount > 0 ? Math.round((supScoreSum / supScoreCount) * 10) / 10 : null;

  const openFollowUpsCount = supervisionFollowUps.filter((f) => {
    const st = String(f?.status || 'open').toLowerCase();
    return st !== 'completed' && st !== 'closed' && st !== 'verified' && st !== 'selesai';
  }).length;

  const publishedExamsCount = examSchedules.filter((e) => String(e?.status || '').toLowerCase() === 'published').length;

  const scheduleReadyScore = schedules.length > 0 ? 100 : null;
  const kurikulumScore = avgOrNull([
    protaApprovalRate,
    supervisionCompletionRate,
    protaApprovalRate === null && supervisionCompletionRate === null ? scheduleReadyScore : null,
  ]);

  // ============================================================================
  // PILAR 4: TATA USAHA, KEUANGAN & PPDB
  // ============================================================================
  const biodataLockedCount = students.filter((s) => Boolean(s.biodataLocked || s.biodataVerifiedAt)).length;
  const biodataCompleteCount = students.filter(isBiodataSufficientlyFilled).length;
  const biodataReadinessRate =
    students.length > 0 ? clampScore((biodataCompleteCount / students.length) * 100) : null;

  const legalDocsIssuedCount = legalDocs.length;
  const legalDocsSignedCount = legalDocs.filter(
    (d) => Boolean(d?.signatureHash || d?.signedAt || String(d?.status || '').toLowerCase() === 'signed')
  ).length;

  let approvedRevenueIdr = 0;
  let paymentsApprovedCount = 0;
  let paymentsPendingCount = 0;
  for (const p of payments) {
    const st = String(p?.status || '').toLowerCase();
    if (st === 'approved' || st === 'lunas' || st === 'paid') {
      paymentsApprovedCount += 1;
      approvedRevenueIdr += Number(p?.paidAmount ?? p?.amount ?? 0) || 0;
    } else if (st !== 'rejected' && st !== 'cancelled') {
      paymentsPendingCount += 1;
    }
  }
  const paymentsTotalCount = paymentsApprovedCount + paymentsPendingCount;
  const paymentCollectionRate =
    paymentsTotalCount > 0 ? clampScore((paymentsApprovedCount / paymentsTotalCount) * 100) : null;

  const ppdbTotalRegistrants = admissionRegs.length;
  const ppdbPendingReview = admissionRegs.filter((r) => {
    const st = String(r?.status || '').toLowerCase();
    return st === 'pending' || st === 'submitted' || st === 'verification' || st === 'draft';
  }).length;
  const ppdbAccepted = admissionRegs.filter((r) => {
    const st = String(r?.status || '').toLowerCase();
    return st === 'accepted' || st === 'approved' || st === 'diterima' || st === 'enrolled';
  }).length;

  const tuKeuanganScore = avgOrNull([biodataReadinessRate, paymentCollectionRate]);

  // ============================================================================
  // OVERALL HEALTH SCORE & DETERMINISTIC PRIORITY ALERTS
  // ============================================================================
  const overallHealthScore = avgOrNull([kbmScore, studentPillarScore, kurikulumScore, tuKeuanganScore]);
  let overallStatus: ExecutiveHealthStatus = 'AWAL_OPERASIONAL';
  if (overallHealthScore !== null) {
    if (overallHealthScore >= 85) overallStatus = 'SEHAT';
    else if (overallHealthScore >= 65) overallStatus = 'PERLU_PERHATIAN';
    else overallStatus = 'KRITIS';
  }

  const priorityAlerts: ExecutivePriorityAlert[] = [];

  if (totalMissedSopSessions > 0) {
    const topNames = attentionTeachers
      .filter((t) => t.missedSopSessions > 0)
      .slice(0, 3)
      .map((t) => `${t.name} (${t.missedSopSessions}x)`)
      .join(', ');
    priorityAlerts.push({
      id: 'alert_sop_absen',
      severity: totalMissedSopSessions >= 5 || (avgSopAttendanceRate !== null && avgSopAttendanceRate < 80) ? 'high' : 'medium',
      targetRole: 'Guru & Wali Kelas',
      pillar: 'kbmGuru',
      title: `${totalMissedSopSessions} sesi KBM belum tercatat SOP Absen bulan ${monthYm}`,
      evidence: `Kepatuhan SOP Absen sekolah ${avgSopAttendanceRate ?? 0}% (${scheduledSopSessions - totalMissedSopSessions}/${scheduledSopSessions} sesi). Prioritas pembinaan: ${topNames || 'lihat tabel guru'}.`,
    });
  }

  if (totalSessionsWithoutRpp > 0) {
    priorityAlerts.push({
      id: 'alert_rpp_compliance',
      severity: avgRppComplianceRate !== null && avgRppComplianceRate < 75 ? 'high' : 'medium',
      targetRole: 'Waka Kurikulum',
      pillar: 'kbmGuru',
      title: `${totalSessionsWithoutRpp} sesi mengajar berlangsung tanpa tautan RPP/Modul Ajar`,
      evidence: `Kepatuhan RPP saat ini ${avgRppComplianceRate ?? 0}% dari ${totalSessionsLogged} sesi KBM tercatat.`,
    });
  }

  if (dailySummary.monthBolosParsialDays > 0 || dailySummary.monthAlpaDays >= 3) {
    const topCls = attentionClasses
      .slice(0, 3)
      .map((c) => `${c.className} (P:${c.bolosParsialDays}, A:${c.alpaDays})`)
      .join(', ');
    priorityAlerts.push({
      id: 'alert_student_discipline',
      severity: dailySummary.monthBolosParsialDays >= 5 || dailySummary.monthAlpaDays >= 10 ? 'high' : 'medium',
      targetRole: 'Guru & Wali Kelas',
      pillar: 'akademikSiswa',
      title: `Deteksi ${dailySummary.monthBolosParsialDays} kasus Bolos Parsial & ${dailySummary.monthAlpaDays} Alpa Full`,
      evidence: `Kehadiran harian bulan ${monthYm}: ${dailySummary.monthRate ?? 0}%. Kelas prioritas pendampingan wali kelas: ${topCls || '-'}.`,
    });
  }

  if (belowKktpSubjects.length > 0) {
    priorityAlerts.push({
      id: 'alert_below_kktp',
      severity: 'medium',
      targetRole: 'Waka Kurikulum',
      pillar: 'akademikSiswa',
      title: `${belowKktpSubjects.length} mata pelajaran memiliki rata-rata nilai di bawah KKTP (${kktpDefault})`,
      evidence: belowKktpSubjects.map((s) => `${s.subject}: ${s.avgScore}`).join(' • '),
    });
  }

  if (protaPending > 0 || openFollowUpsCount > 0) {
    priorityAlerts.push({
      id: 'alert_kurikulum_queue',
      severity: openFollowUpsCount >= 3 || protaPending >= 5 ? 'medium' : 'info',
      targetRole: 'Waka Kurikulum',
      pillar: 'kurikulumSupervisi',
      title: `Antrean verifikasi perangkat & supervisi memerlukan tindak lanjut`,
      evidence: `${protaPending} Prota/Promes menunggu verifikasi (${protaApproved}/${protaTotal} disahkan) • ${openFollowUpsCount} tindak lanjut supervisi masih terbuka.`,
    });
  }

  if (piketHandoverCount > piketHandledCount) {
    priorityAlerts.push({
      id: 'alert_piket_unhandled',
      severity: 'medium',
      targetRole: 'Guru Piket',
      pillar: 'kbmGuru',
      title: `${piketHandoverCount - piketHandledCount} laporan titip tugas guru belum tercatat ditangani Piket`,
      evidence: `Total serah-terima izin bulan ini: ${piketHandledCount}/${piketHandoverCount} tertangani.`,
    });
  }

  if (students.length > 0 && biodataReadinessRate !== null && biodataReadinessRate < 80) {
    priorityAlerts.push({
      id: 'alert_tu_biodata',
      severity: 'info',
      targetRole: 'Tata Usaha & Bendahara',
      pillar: 'tuKeuanganPpdb',
      title: `Kesiapan biodata identitas E-Raport baru ${biodataReadinessRate}% (${biodataLockedCount} terkunci)`,
      evidence: `${students.length - biodataCompleteCount} dari ${students.length} siswa aktif belum melengkapi data identitas rapor.`,
    });
  }

  if (paymentsPendingCount > 0) {
    priorityAlerts.push({
      id: 'alert_finance_pending',
      severity: paymentCollectionRate !== null && paymentCollectionRate < 70 ? 'medium' : 'info',
      targetRole: 'Tata Usaha & Bendahara',
      pillar: 'tuKeuanganPpdb',
      title: `${paymentsPendingCount} tagihan/pembayaran menunggu verifikasi atau pelunasan`,
      evidence: `Rasio pelunasan ${paymentCollectionRate ?? 0}% (${paymentsApprovedCount}/${paymentsTotalCount} transaksi disetujui).`,
    });
  }

  // Sort high -> medium -> info
  if (
    avgReflectionUnderstanding !== null &&
    monthReflections.length >= 3 &&
    avgReflectionUnderstanding < 65
  ) {
    priorityAlerts.push({
      id: 'alert_low_reflection_understanding',
      severity: 'medium',
      targetRole: 'Waka Kurikulum',
      pillar: 'akademikSiswa',
      title: `Pemahaman refleksi kelas siswa rendah (${avgReflectionUnderstanding}%)`,
      evidence: `Dari ${monthReflections.length} refleksi siswa bulan ini, rata-rata pemahaman < 65%. Perlu evaluasi metode ajar bersama guru mapel.`,
    });
  }
  if (openConsultationsCount >= 3) {
    priorityAlerts.push({
      id: 'alert_open_student_consultations',
      severity: 'info',
      targetRole: 'Guru & Wali Kelas',
      pillar: 'akademikSiswa',
      title: `${openConsultationsCount} konsultasi/aspirasi siswa belum dibalas`,
      evidence: `Terdapat pertanyaan materi atau aspirasi siswa yang masih berstatus terbuka di panel Siswa & Ekskul.`,
    });
  }

  const sevRank = { high: 0, medium: 1, info: 2 };
  priorityAlerts.sort((a, b) => sevRank[a.severity] - sevRank[b.severity]);

  return {
    meta: {
      tenantId,
      schoolName: input.schoolName || 'Satuan Pendidikan',
      monthYm,
      todayIso,
      generatedAt: Date.now(),
      kktpDefault,
      totalStudents: students.length,
      totalTeachers: teachers.length,
      totalClasses,
    },
    overallHealthScore,
    overallStatus,
    pillars: {
      kbmGuru: {
        score: kbmScore,
        activeTeachers: teachers.length,
        totalSessionsLogged,
        scheduledSopSessions,
        totalMissedSopSessions,
        avgSopAttendanceRate,
        totalSessionsWithRpp,
        totalSessionsWithoutRpp,
        avgRppComplianceRate,
        piketHandoverCount,
        piketHandledCount,
        publishedLmsBooks,
        attentionTeachers,
        topTeachers,
      },
      akademikSiswa: {
        score: studentPillarScore,
        monthAttendanceRate: dailySummary.monthRate,
        todayAttendanceRate: dailySummary.todayRate,
        recordedStudentDays: dailySummary.monthRecordedStudentDays,
        hadirDays: dailySummary.monthHadirDays,
        bolosParsialDays: dailySummary.monthBolosParsialDays,
        sakitIzinDays: dailySummary.monthSakitIzinDays,
        alpaFullDays: dailySummary.monthAlpaDays,
        attentionClasses,
        gradedEntriesCount: totalGradeCount,
        avgGradeOverall,
        belowKktpSubjects,
        recentCasesCount: monthCases.length,
        topCaseCategories,
        reflectionCount: monthReflections.length,
        avgReflectionUnderstanding,
        openConsultationsCount,
      },
      kurikulumSupervisi: {
        score: kurikulumScore,
        scheduledSlotsCount: schedules.length,
        protaTotal,
        protaApproved,
        protaPending,
        protaDraft,
        protaApprovalRate,
        supervisionTotal,
        supervisionCompleted: supCompleted,
        supervisionAvgScore,
        openFollowUpsCount,
        publishedExamsCount,
      },
      tuKeuanganPpdb: {
        score: tuKeuanganScore,
        activeStudentsCount: students.length,
        biodataLockedCount,
        biodataCompleteCount,
        biodataReadinessRate,
        legalDocsIssuedCount,
        legalDocsSignedCount,
        approvedRevenueIdr,
        paymentsApprovedCount,
        paymentsPendingCount,
        paymentsTotalCount,
        paymentCollectionRate,
        ppdbTotalRegistrants,
        ppdbPendingReview,
        ppdbAccepted,
      },
    },
    priorityAlerts,
  };
}

/**
 * Serializes the deterministic 4-pillar snapshot into a compact (~700–1,000 token)
 * factual evidence packet ready for Lapis 2 Principal Executive AI Skills.
 */
export function serializeExecutiveSnapshotForAi(snap: PrincipalExecutiveSnapshot): string {
  const { meta, pillars, priorityAlerts } = snap;
  const k = pillars.kbmGuru;
  const s = pillars.akademikSiswa;
  const c = pillars.kurikulumSupervisi;
  const t = pillars.tuKeuanganPpdb;

  const lines = [
    `EXECUTIVE EVIDENCE SNAPSHOT — ${meta.schoolName} (Periode ${meta.monthYm}, KKTP ${meta.kktpDefault})`,
    `Populasi: ${meta.totalStudents} siswa, ${meta.totalTeachers} guru, ${meta.totalClasses} kelas | Skor Kesehatan Keseluruhan: ${snap.overallHealthScore ?? 'N/A'}/100 (${snap.overallStatus})`,
    '',
    `[PILAR 1 — KBM & DISIPLIN GURU] Skor: ${k.score ?? 'N/A'}/100`,
    `- Sesi KBM tercatat: ${k.totalSessionsLogged} | SOP Absen: ${k.avgSopAttendanceRate ?? 'N/A'}% (${k.totalMissedSopSessions} sesi lalai dari ${k.scheduledSopSessions} sesi wajib)`,
    `- Kepatuhan RPP: ${k.avgRppComplianceRate ?? 'N/A'}% (${k.totalSessionsWithRpp} dengan RPP, ${k.totalSessionsWithoutRpp} tanpa RPP) | Piket: ${k.piketHandledCount}/${k.piketHandoverCount} tertangani | Buku LMS terbit: ${k.publishedLmsBooks}`,
    k.attentionTeachers.length > 0
      ? `- Guru butuh perhatian: ${k.attentionTeachers.map((x) => `${x.name} [SOP:${x.sopAttendanceRate ?? '-'}%, lalai:${x.missedSopSessions}, RPP:${x.rppComplianceRate ?? '-'}%, tanpaRPP:${x.sessionsWithoutRpp}]`).join('; ')}`
      : '- Guru butuh perhatian: tidak ada anomali tercatat.',
    k.topTeachers.length > 0
      ? `- Guru teladan: ${k.topTeachers.map((x) => `${x.name} (${x.attendanceCount} sesi, SOP:${x.sopAttendanceRate ?? '-'}%, RPP:${x.rppComplianceRate ?? '-'}%)`).join('; ')}`
      : '',
    '',
    `[PILAR 2 — AKADEMIK & KEDISIPLINAN SISWA] Skor: ${s.score ?? 'N/A'}/100`,
    `- Kehadiran harian bulan ini: ${s.monthAttendanceRate ?? 'N/A'}% (${s.recordedStudentDays} hari-siswa) | Bolos Parsial: ${s.bolosParsialDays} | Alpa Full: ${s.alpaFullDays} | Sakit/Izin: ${s.sakitIzinDays}`,
    s.attentionClasses.length > 0
      ? `- Kelas prioritas: ${s.attentionClasses.map((x) => `${x.className} (Hadir:${x.attendanceRate ?? '-'}%, BolosParsial:${x.bolosParsialDays}, Alpa:${x.alpaDays})`).join('; ')}`
      : '',
    `- Rata-rata nilai tercatat: ${s.avgGradeOverall ?? 'N/A'} (${s.gradedEntriesCount} entri) | Mapel < KKTP: ${s.belowKktpSubjects.length > 0 ? s.belowKktpSubjects.map((x) => `${x.subject}(${x.avgScore})`).join(', ') : 'tidak ada'}`,
    `- Catatan kasus bulan ini: ${s.recentCasesCount}${s.topCaseCategories.length > 0 ? ` (${s.topCaseCategories.map((x) => `${x.category}:${x.count}`).join(', ')})` : ''} | Refleksi siswa: ${s.reflectionCount} respon (rata paham: ${s.avgReflectionUnderstanding ?? 'N/A'}%) | Konsultasi/aspirasi terbuka: ${s.openConsultationsCount}`,
    '',
    `[PILAR 3 — KURIKULUM & SUPERVISI] Skor: ${c.score ?? 'N/A'}/100`,
    `- Slot jadwal aktif: ${c.scheduledSlotsCount} | Prota/Promes: ${c.protaApproved} disahkan, ${c.protaPending} menunggu verifikasi, ${c.protaDraft} draf (total ${c.protaTotal})`,
    `- Supervisi: ${c.supervisionCompleted}/${c.supervisionTotal} selesai (rata skor: ${c.supervisionAvgScore ?? 'N/A'}) | Tindak lanjut terbuka: ${c.openFollowUpsCount} | Jadwal ujian terbit: ${c.publishedExamsCount}`,
    '',
    `[PILAR 4 — TATA USAHA, KEUANGAN & PPDB] Skor: ${t.score ?? 'N/A'}/100`,
    `- Biodata E-Raport siswa: ${t.biodataReadinessRate ?? 'N/A'}% siap (${t.biodataLockedCount}/${t.activeStudentsCount} terkunci) | Berkas Legal/SK: ${t.legalDocsSignedCount}/${t.legalDocsIssuedCount} E-Sign`,
    `- Keuangan: Rp ${t.approvedRevenueIdr.toLocaleString('id-ID')} terverifikasi (${t.paymentCollectionRate ?? 'N/A'}% dari ${t.paymentsTotalCount} transaksi, ${t.paymentsPendingCount} pending) | PPDB: ${t.ppdbTotalRegistrants} pendaftar (${t.ppdbAccepted} diterima, ${t.ppdbPendingReview} menunggu)`,
    '',
    `[TEMUAN PRIORITAS TERDETEKSI (${priorityAlerts.length})]`,
    ...priorityAlerts.map((a, i) => `${i + 1}. [${a.severity.toUpperCase()} | ${a.targetRole}] ${a.title} — ${a.evidence}`),
  ];

  return lines.filter((l) => l !== '').join('\n');
}
