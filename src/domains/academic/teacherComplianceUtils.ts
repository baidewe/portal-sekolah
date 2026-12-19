import {
  groupConsecutiveScheduleSessions,
  isSessionAlreadyLogged,
} from '../../lib/scheduleSessionUtils';
import {
  getEventsOnDate,
  doesEventAffectClass,
} from '../../lib/academicCalendarUtils';

/**
 * Deterministic Teacher KBM, SOP Attendance & RPP Compliance + Piket Handover Evaluator
 * Used by Kepala Sekolah Dashboard & Guru Dashboard to objectively track:
 * 1. SOP Attendance Discipline: scheduled effective sessions vs actual logged sessions (excluding holidays/exams & Piket/Izin)
 * 2. Exact missed meeting numbers ("Pertemuan ke-X") for Guru Dashboard reminder alerts
 * 3. Teaching sessions conducted WITH vs WITHOUT an uploaded/linked RPP (Modul Ajar)
 * 4. Teacher absences & Piket task handover discipline (`teacher_absences` + `piket_logs`)
 */

export type RppComplianceTag = 'WITH_RPP' | 'WITHOUT_RPP' | 'EXAM' | 'PIKET';

export type TeacherEvaluationGrade =
  | 'SANGAT_BAIK'
  | 'BAIK'
  | 'PERLU_PEMBINAAN'
  | 'BELUM_ADA_SESI';

export interface MissedSopSession {
  dateIso: string; // YYYY-MM-DD
  dateLabelId: string; // e.g. "Kam, 17/12/2026"
  dayIndex: number; // 0=Senin..5=Sabtu
  teacherId: string;
  className: string;
  subject: string;
  periodRangeLabel: string;
  jpCount: number;
  pertemuanKe: number;
  isToday: boolean;
}

export interface TeacherComplianceRow {
  id: string;
  uid: string;
  name: string;
  attendanceCount: number; // Total KBM sessions taught directly by teacher (excludes piket cover)
  sessionsWithRpp: number;
  sessionsWithoutRpp: number;
  rppComplianceRate: number | null; // 0..100 or null when attendanceCount === 0
  rppCount: number;
  lkpdCount: number;
  absenceHandoverCount: number; // Submitted Izin / Titip Tugas to Piket
  absenceHandledCount: number;  // Handled by Piket teacher
  piketCoverCount: number;      // Times covered by Piket in piket_logs
  // SOP Attendance Discipline metrics
  scheduledSopSessions: number; // Effective non-holiday, non-piket sessions in evaluation period
  missedSopSessions: number;    // Scheduled sessions with NO teacher log and NO piket/izin handover
  sopAttendanceRate: number | null; // 0..100 or null when scheduledSopSessions === 0
  missedSopDetails: MissedSopSession[];
  evaluationGrade: TeacherEvaluationGrade;
}

export const EVALUATION_GRADE_META: Record<
  TeacherEvaluationGrade,
  { label: string; badgeClass: string }
> = {
  SANGAT_BAIK: {
    label: 'Sangat Baik',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  BAIK: {
    label: 'Baik',
    badgeClass: 'bg-blue-50 text-blue-700 border-blue-200',
  },
  PERLU_PEMBINAAN: {
    label: 'Perlu Pembinaan',
    badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
  },
  BELUM_ADA_SESI: {
    label: 'Belum Ada Sesi',
    badgeClass: 'bg-slate-100 text-slate-600 border-slate-200',
  },
};

export function hasLinkedRppInLog(log: any): boolean {
  if (!log) return false;
  if (log.rppCompliance === 'WITH_RPP') return true;
  if (log.rppCompliance === 'WITHOUT_RPP') return false;
  if (Array.isArray(log.linkedDocs) && log.linkedDocs.length > 0) {
    return log.linkedDocs.some((d: any) => {
      const kind = String(d?.jenis || d?.type || '').toUpperCase();
      return !kind || kind.includes('RPP') || kind.includes('MODUL');
    });
  }
  if (Array.isArray(log.linkedDocIds) && log.linkedDocIds.length > 0) {
    return true;
  }
  return false;
}

const SHORT_DAY_NAMES = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];
const JS_TO_EDUOS_DAY = [6, 0, 1, 2, 3, 4, 5]; // JS 0=Sun->6, 1=Mon->0

function toIsoDate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function parseIsoDate(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

function formatDateLabelId(iso: string, dayIndex: number): string {
  const [y, m, d] = iso.split('-');
  const dayShort = SHORT_DAY_NAMES[dayIndex] || '';
  return `${dayShort}, ${d}/${m}/${y}`;
}

function normKey(v: unknown): string {
  return String(v || '').trim().toLowerCase();
}

function isExcusedByPiketOrLeave(params: {
  dateIso: string;
  teacherId: string;
  teacherNameLower?: string;
  className: string;
  subject: string;
  teacherAbsences: any[];
  piketLogs: any[];
  attendanceLogsOnDate: any[];
}): boolean {
  const { dateIso, teacherId, teacherNameLower, className, subject, teacherAbsences, piketLogs, attendanceLogsOnDate } =
    params;
  const clsNorm = normKey(className);
  const subjNorm = normKey(subject);

  // 1. Excused if teacher submitted Izin / Titip Tugas (`teacher_absences`) for that date & class/subject
  const hasLeave = teacherAbsences.some((abs) => {
    const absDate = String(abs?.date || abs?.tanggal || '');
    if (absDate !== dateIso) return false;
    const tidMatch = String(abs?.teacherId || '') === teacherId;
    const clsMatch = normKey(abs?.className) === clsNorm;
    const subjMatch = !abs?.subject || normKey(abs?.subject) === subjNorm;
    return tidMatch && clsMatch && subjMatch;
  });
  if (hasLeave) return true;

  // 2. Excused if Guru Piket took over in `piket_logs`
  const hasPiket = piketLogs.some((pl) => {
    const plDate = String(pl?.date || pl?.tanggal || '');
    if (plDate !== dateIso) return false;
    const clsMatch = normKey(pl?.className) === clsNorm;
    const subjMatch = !pl?.subject || normKey(pl?.subject) === subjNorm;
    if (!clsMatch || !subjMatch) return false;
    const directUid = String(pl?.absentTeacherId || '');
    const byName = normKey(pl?.absentTeacherName);
    return (directUid && directUid === teacherId) || (teacherNameLower && byName === teacherNameLower) || true;
  });
  if (hasPiket) return true;

  // 3. Excused if mirrored piket/exam log exists in `attendance_logs` for that class & subject
  const hasMirrorPiket = attendanceLogsOnDate.some((l) => {
    if (l?.source !== 'piket' && l?.rppCompliance !== 'PIKET' && l?.rppCompliance !== 'EXAM') return false;
    return normKey(l?.className) === clsNorm && normKey(l?.subject) === subjNorm;
  });
  return hasMirrorPiket;
}

/**
 * Computes exact scheduled vs unlogged (missed SOP) sessions across an inclusive date range,
 * skipping official calendar holidays/exam suspensions and Piket/Izin handovers,
 * and assigning accurate sequential `pertemuanKe` per (teacher, class, subject).
 */
export function computeTeacherSopAudit(params: {
  schedules: any[];
  attendanceLogs: any[];
  teacherAbsences?: any[];
  piketLogs?: any[];
  calendarEvents?: any[];
  startIso: string;
  endIso: string;
  todayIso: string;
  includeTodayInMissed?: boolean;
  teacherIdFilter?: string;
  teacherNameMap?: Map<string, string>;
  tenantId?: string;
}): {
  missedSessions: MissedSopSession[];
  perTeacherStats: Map<
    string,
    { scheduledSopSessions: number; missedSopSessions: number; missedSopDetails: MissedSopSession[] }
  >;
} {
  const {
    schedules = [],
    attendanceLogs = [],
    teacherAbsences = [],
    piketLogs = [],
    calendarEvents = [],
    startIso,
    endIso,
    todayIso,
    includeTodayInMissed = false,
    teacherIdFilter,
    teacherNameMap,
    tenantId,
  } = params;

  const matchTenant = (item: any) => !tenantId || !item?.tenantId || item.tenantId === tenantId;

  const scopedSchedules = schedules.filter(
    (s) =>
      s &&
      matchTenant(s) &&
      s.teacherId &&
      s.className &&
      s.subject &&
      (!teacherIdFilter || String(s.teacherId) === teacherIdFilter)
  );
  const scopedLogs = attendanceLogs.filter((l) => l && matchTenant(l));
  const scopedAbsences = teacherAbsences.filter((a) => a && matchTenant(a));
  const scopedPiket = piketLogs.filter((p) => p && matchTenant(p));

  const perTeacherStats = new Map<
    string,
    { scheduledSopSessions: number; missedSopSessions: number; missedSopDetails: MissedSopSession[] }
  >();
  const ensureTeacher = (tid: string) => {
    if (!perTeacherStats.has(tid)) {
      perTeacherStats.set(tid, { scheduledSopSessions: 0, missedSopSessions: 0, missedSopDetails: [] });
    }
    return perTeacherStats.get(tid)!;
  };

  if (scopedSchedules.length === 0) {
    return { missedSessions: [], perTeacherStats };
  }

  // Fair baseline start date: never penalize days before the school/teacher actually started logging KBM
  let earliestActivityIso = '';
  for (const l of scopedLogs) {
    const d = String(l.tanggal || l.date || '').trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(d) && (!earliestActivityIso || d < earliestActivityIso)) {
      earliestActivityIso = d;
    }
  }
  for (const p of scopedPiket) {
    const d = String(p.tanggal || p.date || '').trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(d) && (!earliestActivityIso || d < earliestActivityIso)) {
      earliestActivityIso = d;
    }
  }
  // If there are zero logs yet in this tenant, only inspect `todayIso` (avoid false alarms on Day 1)
  const effectiveStartIso = earliestActivityIso
    ? earliestActivityIso > startIso
      ? earliestActivityIso
      : startIso
    : todayIso;

  // Group schedules by teacherId + dayIndex
  const schedByTeacher = new Map<string, any[]>();
  for (const s of scopedSchedules) {
    const tid = String(s.teacherId);
    if (!schedByTeacher.has(tid)) schedByTeacher.set(tid, []);
    schedByTeacher.get(tid)!.push(s);
  }

  // Baseline max `pertemuan` logged strictly BEFORE `effectiveStartIso` per (teacherId, className, subject)
  const runningPertemuanMap = new Map<string, number>();
  for (const l of scopedLogs) {
    const d = String(l.tanggal || l.date || '').trim();
    if (!d || d >= effectiveStartIso) continue;
    const tid = String(l.teacherId || '');
    const pairKey = `${tid}::${normKey(l.className)}::${normKey(l.subject)}`;
    const pNum = Number(l.pertemuan || 0);
    if (Number.isFinite(pNum) && pNum > (runningPertemuanMap.get(pairKey) || 0)) {
      runningPertemuanMap.set(pairKey, pNum);
    }
  }

  // Index logs by date for fast lookup
  const logsByDate = new Map<string, any[]>();
  for (const l of scopedLogs) {
    const d = String(l.tanggal || l.date || '').trim();
    if (!d) continue;
    if (!logsByDate.has(d)) logsByDate.set(d, []);
    logsByDate.get(d)!.push(l);
  }

  const missedSessions: MissedSopSession[] = [];
  const cursor = parseIsoDate(effectiveStartIso);
  const endDate = parseIsoDate(endIso);

  while (cursor <= endDate) {
    const dateIso = toIsoDate(cursor);
    const dayIndex = JS_TO_EDUOS_DAY[cursor.getDay()];
    const isToday = dateIso === todayIso;

    // Skip Sundays (dayIndex 6) unless explicitly scheduled
    const activeCalEvents = getEventsOnDate(calendarEvents, dateIso);
    const isOfficialHoliday = activeCalEvents.some((ev) => ev.eventType === 'HOLIDAY');
    const suspendingBlocks = activeCalEvents.filter((ev) => ev.suspendKbm);

    if (!isOfficialHoliday) {
      const dateLogs = logsByDate.get(dateIso) || [];

      for (const [tid, teacherScheds] of schedByTeacher.entries()) {
        const dayScheds = teacherScheds.filter((s) => {
          if (Number(s.dayIndex) !== dayIndex) return false;
          return !suspendingBlocks.some((ev) => doesEventAffectClass(ev, s.className));
        });
        if (dayScheds.length === 0) continue;

        const groupedSessions = groupConsecutiveScheduleSessions(dayScheds);
        const teacherLogsOnDate = dateLogs.filter(
          (l) => String(l.teacherId || '') === tid && l.source !== 'piket' && l.rppCompliance !== 'PIKET'
        );
        const teacherNameLower = teacherNameMap?.get(tid);

        for (const session of groupedSessions) {
          const pairKey = `${tid}::${normKey(session.className)}::${normKey(session.subject)}`;
          const samePairCount = groupedSessions.filter(
            (other) =>
              normKey(other.className) === normKey(session.className) &&
              normKey(other.subject) === normKey(session.subject)
          ).length;

          const matchedLog = isSessionAlreadyLogged(session, samePairCount, teacherLogsOnDate);
          const excused =
            !matchedLog &&
            isExcusedByPiketOrLeave({
              dateIso,
              teacherId: tid,
              teacherNameLower,
              className: session.className,
              subject: session.subject,
              teacherAbsences: scopedAbsences,
              piketLogs: scopedPiket,
              attendanceLogsOnDate: dateLogs,
            });

          const prevP = runningPertemuanMap.get(pairKey) || 0;
          if (matchedLog) {
            const loggedP = Number(matchedLog.pertemuan || 0);
            runningPertemuanMap.set(pairKey, Math.max(prevP + 1, Number.isFinite(loggedP) ? loggedP : prevP + 1));
            if (!isToday || includeTodayInMissed) {
              ensureTeacher(tid).scheduledSopSessions += 1;
            }
          } else if (excused) {
            // Excused via Piket/Izin: still advances pertemuan sequence, does NOT penalize SOP
            runningPertemuanMap.set(pairKey, prevP + 1);
          } else {
            const nextP = prevP + 1;
            runningPertemuanMap.set(pairKey, nextP);
            if (!isToday || includeTodayInMissed) {
              const missed: MissedSopSession = {
                dateIso,
                dateLabelId: formatDateLabelId(dateIso, dayIndex),
                dayIndex,
                teacherId: tid,
                className: session.className,
                subject: session.subject,
                periodRangeLabel: session.periodRangeLabel,
                jpCount: session.jpCount,
                pertemuanKe: nextP,
                isToday,
              };
              missedSessions.push(missed);
              const tStat = ensureTeacher(tid);
              tStat.scheduledSopSessions += 1;
              tStat.missedSopSessions += 1;
              tStat.missedSopDetails.push(missed);
            }
          }
        }
      }
    }

    cursor.setDate(cursor.getDate() + 1);
  }

  // Newest missed first for clean display
  missedSessions.sort((a, b) => (b.dateIso !== a.dateIso ? b.dateIso.localeCompare(a.dateIso) : b.pertemuanKe - a.pertemuanKe));
  for (const st of perTeacherStats.values()) {
    st.missedSopDetails.sort((a, b) =>
      b.dateIso !== a.dateIso ? b.dateIso.localeCompare(a.dateIso) : b.pertemuanKe - a.pertemuanKe
    );
  }

  return { missedSessions, perTeacherStats };
}

export function computeTeacherComplianceRows(params: {
  teachers: Array<{ id: string; uid?: string; name?: string; displayName?: string; email?: string }>;
  attendanceLogs: any[];
  teacherDocs: any[];
  teacherAbsences?: any[];
  piketLogs?: any[];
  schedules?: any[];
  calendarEvents?: any[];
  todayIso?: string;
  evaluationMonth?: string; // YYYY-MM (defaults to current month)
  tenantId?: string;
}): TeacherComplianceRow[] {
  const {
    teachers,
    attendanceLogs,
    teacherDocs,
    teacherAbsences = [],
    piketLogs = [],
    schedules = [],
    calendarEvents = [],
    tenantId,
  } = params;
  const matchTenant = (item: any) => !tenantId || !item?.tenantId || item.tenantId === tenantId;

  const now = new Date();
  const todayIso = params.todayIso || toIsoDate(now);
  const evalMonth = params.evaluationMonth || todayIso.slice(0, 7);
  const monthStartIso = `${evalMonth}-01`;
  // Evaluate up to yesterday (or end of selected past month) so today's upcoming classes are never penalized early
  const [ey, em] = evalMonth.split('-').map(Number);
  const monthLastDay = new Date(ey, em, 0);
  const monthEndIso = toIsoDate(monthLastDay);
  const effectiveEndIso = monthEndIso < todayIso ? monthEndIso : todayIso;

  const statsMap = new Map<
    string,
    {
      attendanceCount: number;
      sessionsWithRpp: number;
      sessionsWithoutRpp: number;
      rppCount: number;
      lkpdCount: number;
      absenceHandoverCount: number;
      absenceHandledCount: number;
      piketCoverCount: number;
    }
  >();

  const ensure = (key: string) => {
    if (!statsMap.has(key)) {
      statsMap.set(key, {
        attendanceCount: 0,
        sessionsWithRpp: 0,
        sessionsWithoutRpp: 0,
        rppCount: 0,
        lkpdCount: 0,
        absenceHandoverCount: 0,
        absenceHandledCount: 0,
        piketCoverCount: 0,
      });
    }
    return statsMap.get(key)!;
  };

  // 1. Attendance logs -> direct KBM sessions + per-session RPP compliance
  for (const log of attendanceLogs || []) {
    if (!matchTenant(log)) continue;
    if (log.source === 'piket' || log.rppCompliance === 'PIKET' || log.rppCompliance === 'EXAM') continue;
    const tid = String(log.teacherId || '').trim();
    if (!tid) continue;
    const st = ensure(tid);
    st.attendanceCount += 1;
    if (hasLinkedRppInLog(log)) {
      st.sessionsWithRpp += 1;
    } else {
      st.sessionsWithoutRpp += 1;
    }
  }

  // 2. Uploaded teacher documents (RPP / Modul Ajar & LKPD)
  for (const docItem of teacherDocs || []) {
    if (!matchTenant(docItem)) continue;
    const tid = String(docItem.teacherId || '').trim();
    if (!tid) continue;
    const st = ensure(tid);
    const kind = String(docItem.jenis || docItem.type || '').toUpperCase();
    if (kind.includes('RPP') || kind.includes('MODUL')) {
      st.rppCount += 1;
    } else if (kind.includes('LKPD')) {
      st.lkpdCount += 1;
    }
  }

  // 3. Teacher absences (Izin & Titip Tugas to Piket)
  for (const abs of teacherAbsences || []) {
    if (!matchTenant(abs)) continue;
    const tid = String(abs.teacherId || '').trim();
    if (!tid) continue;
    const st = ensure(tid);
    st.absenceHandoverCount += 1;
    if (abs.status === 'HANDLED') {
      st.absenceHandledCount += 1;
    }
  }

  // 4. Piket takeover logs (match by absentTeacherId or normalized absentTeacherName)
  const nameToUid = new Map<string, string>();
  const uidToNameLower = new Map<string, string>();
  for (const t of teachers || []) {
    const uid = String(t.uid || t.id);
    const nm = String(t.name || t.displayName || '').trim().toLowerCase();
    if (nm) {
      nameToUid.set(nm, uid);
      uidToNameLower.set(uid, nm);
      uidToNameLower.set(t.id, nm);
    }
  }
  for (const pl of piketLogs || []) {
    if (!matchTenant(pl)) continue;
    const directUid = String(pl.absentTeacherId || '').trim();
    const byNameUid = nameToUid.get(String(pl.absentTeacherName || '').trim().toLowerCase()) || '';
    const tid = directUid || byNameUid;
    if (!tid) continue;
    ensure(tid).piketCoverCount += 1;
  }

  // 5. SOP Attendance Audit (Scheduled vs Logged, excluding holidays/exams & Piket/Izin)
  const sopAudit =
    schedules.length > 0
      ? computeTeacherSopAudit({
          schedules,
          attendanceLogs,
          teacherAbsences,
          piketLogs,
          calendarEvents,
          startIso: monthStartIso,
          endIso: effectiveEndIso,
          todayIso,
          includeTodayInMissed: false,
          teacherNameMap: uidToNameLower,
          tenantId,
        })
      : { missedSessions: [], perTeacherStats: new Map() };

  // 6. Merge per teacher & evaluate objective 2-pillar compliance grade (SOP Attendance + RPP)
  const rows: TeacherComplianceRow[] = (teachers || []).map((t) => {
    const uid = String(t.uid || t.id);
    const a = statsMap.get(uid);
    const b = uid !== t.id ? statsMap.get(t.id) : undefined;

    const attendanceCount = (a?.attendanceCount || 0) + (b?.attendanceCount || 0);
    const sessionsWithRpp = (a?.sessionsWithRpp || 0) + (b?.sessionsWithRpp || 0);
    const sessionsWithoutRpp = (a?.sessionsWithoutRpp || 0) + (b?.sessionsWithoutRpp || 0);
    const rppCount = (a?.rppCount || 0) + (b?.rppCount || 0);
    const lkpdCount = (a?.lkpdCount || 0) + (b?.lkpdCount || 0);
    const absenceHandoverCount = (a?.absenceHandoverCount || 0) + (b?.absenceHandoverCount || 0);
    const absenceHandledCount = (a?.absenceHandledCount || 0) + (b?.absenceHandledCount || 0);
    const piketCoverCount = (a?.piketCoverCount || 0) + (b?.piketCoverCount || 0);

    const sopA = sopAudit.perTeacherStats.get(uid);
    const sopB = uid !== t.id ? sopAudit.perTeacherStats.get(t.id) : undefined;
    const scheduledSopSessions = (sopA?.scheduledSopSessions || 0) + (sopB?.scheduledSopSessions || 0);
    const missedSopSessions = (sopA?.missedSopSessions || 0) + (sopB?.missedSopSessions || 0);
    const missedSopDetails = [...(sopA?.missedSopDetails || []), ...(sopB?.missedSopDetails || [])];

    const rppComplianceRate =
      attendanceCount > 0 ? Math.round((sessionsWithRpp / attendanceCount) * 100) : null;
    const sopAttendanceRate =
      scheduledSopSessions > 0
        ? Math.max(0, Math.min(100, Math.round(((scheduledSopSessions - missedSopSessions) / scheduledSopSessions) * 100)))
        : null;

    let evaluationGrade: TeacherEvaluationGrade = 'BELUM_ADA_SESI';
    if (scheduledSopSessions > 0 && sopAttendanceRate !== null) {
      if (missedSopSessions >= 3 || sopAttendanceRate < 75) {
        evaluationGrade = 'PERLU_PEMBINAAN';
      } else if (attendanceCount > 0 && rppComplianceRate !== null) {
        if (
          rppComplianceRate >= 85 &&
          sessionsWithoutRpp <= 1 &&
          sopAttendanceRate >= 90 &&
          missedSopSessions <= 1
        ) {
          evaluationGrade = 'SANGAT_BAIK';
        } else if (rppComplianceRate >= 60 && sessionsWithoutRpp < 3 && sopAttendanceRate >= 75) {
          evaluationGrade = 'BAIK';
        } else {
          evaluationGrade = 'PERLU_PEMBINAAN';
        }
      } else if (missedSopSessions > 0) {
        evaluationGrade = 'PERLU_PEMBINAAN';
      } else {
        evaluationGrade = sopAttendanceRate >= 90 ? 'SANGAT_BAIK' : 'BAIK';
      }
    } else if (attendanceCount > 0 && rppComplianceRate !== null) {
      if (rppComplianceRate >= 85 && sessionsWithoutRpp <= 1) {
        evaluationGrade = 'SANGAT_BAIK';
      } else if (rppComplianceRate >= 60 && sessionsWithoutRpp < 3) {
        evaluationGrade = 'BAIK';
      } else {
        evaluationGrade = 'PERLU_PEMBINAAN';
      }
    }

    return {
      id: t.id,
      uid,
      name: t.name || t.displayName || t.email || 'Guru',
      attendanceCount,
      sessionsWithRpp,
      sessionsWithoutRpp,
      rppComplianceRate,
      rppCount,
      lkpdCount,
      absenceHandoverCount,
      absenceHandledCount,
      piketCoverCount,
      scheduledSopSessions,
      missedSopSessions,
      sopAttendanceRate,
      missedSopDetails,
      evaluationGrade,
    };
  });

  // Sort: teachers with missed SOP sessions or sessions without RPP surface first
  return rows
    .filter(
      (r) =>
        r.missedSopSessions > 0 ||
        r.scheduledSopSessions > 0 ||
        r.attendanceCount > 0 ||
        r.rppCount > 0 ||
        r.lkpdCount > 0 ||
        r.absenceHandoverCount > 0 ||
        r.piketCoverCount > 0
    )
    .sort((a, b) => {
      if (b.missedSopSessions !== a.missedSopSessions) return b.missedSopSessions - a.missedSopSessions;
      if (b.sessionsWithoutRpp !== a.sessionsWithoutRpp) return b.sessionsWithoutRpp - a.sessionsWithoutRpp;
      return b.attendanceCount + b.rppCount - (a.attendanceCount + a.rppCount);
    });
}
