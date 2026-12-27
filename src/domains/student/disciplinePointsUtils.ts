/**
 * Pure Deterministic Student Discipline Points & Reward Engine
 *
 * Shared between backend (`server/disciplinePointsApi.ts`, `server/lmsApi.ts`)
 * and frontend (`StudentDashboard`, `TeacherDashboard`, `PiketPanel`, `TeacherLmsPanel`).
 * Zero Firebase / DOM / Node-only imports so it runs identically in server, browser, and tests.
 */

export type AttendanceDisciplineStatus = 'H' | 'D' | 'T' | 'S' | 'I' | 'A';

export type PointSourceType =
  | 'attendance'
  | 'lms_task'
  | 'teacher_appreciation';

export interface DisciplinePointLogRecord {
  id: string;
  tenantId: string;
  studentUid: string;
  studentName?: string;
  className: string;
  academicYearId: string;
  semesterKey: string;
  monthYm: string; // YYYY-MM
  sourceType: PointSourceType;
  sourceRefId: string;
  subCode: string; // 'H' | 'D' | 'T' | 'S' | 'I' | 'A' | 'on_time' | 'late' | 'appreciation'
  subject: string;
  label: string;
  note?: string;
  points: number;
  maxPossiblePoints: number;
  actorUid?: string;
  actorName?: string;
  createdAt: number;
  updatedAt: number;
}

export interface StudentLeaderboardEntry {
  rank: number;
  uid: string;
  name: string;
  className: string;
  photoUrl: string;
  totalPoints: number;
  maxPossiblePoints: number;
  disciplineIndexPercent: number;
  attendancePoints: number;
  taskPoints: number;
  appreciationPoints: number;
  presentCount: number;
  dispensasiCount: number;
  onTimeTaskCount: number;
  lateTaskCount: number;
  badges: string[];
}

export const ATTENDANCE_POINT_RULES: Record<
  AttendanceDisciplineStatus,
  { points: number; maxPossible: number; label: string }
> = {
  H: { points: 4, maxPossible: 4, label: 'Hadir Tepat Waktu' },
  D: { points: 4, maxPossible: 4, label: 'Dispensasi / Tugas Sekolah' },
  T: { points: 2, maxPossible: 4, label: 'Terlambat Masuk Kelas' },
  S: { points: 2, maxPossible: 4, label: 'Sakit (Berizin)' },
  I: { points: 1, maxPossible: 4, label: 'Izin Pribadi' },
  A: { points: 0, maxPossible: 4, label: 'Alfa (Tanpa Keterangan)' },
};

export const LMS_TASK_POINT_RULES = {
  onTime: { points: 5, maxPossible: 5, label: 'Tugas Tepat Waktu' },
  late: { points: 2, maxPossible: 5, label: 'Tugas Terkumpul (Terlambat)' },
} as const;

export const APPRECIATION_BONUS_OPTIONS = [
  { value: 0, label: 'Tanpa Poin (Catatan Saja)' },
  { value: 3, label: '+3 Poin — Aktif / Membantu di Kelas' },
  { value: 5, label: '+5 Poin — Teladan / Disiplin Menonjol' },
  { value: 10, label: '+10 Poin — Prestasi / Kontribusi Istimewa' },
] as const;

export const DISPENSASI_QUICK_REASONS = [
  'Tugas OSIS',
  'Lomba / Olimpiade',
  'Paskibra / Pramuka',
  'Panitia Kegiatan Sekolah',
] as const;

export function normalizeDisciplineAttendanceStatus(raw: unknown): AttendanceDisciplineStatus {
  const v = String(raw || '').trim().toLowerCase();
  if (v === 'h' || v === 'hadir' || v === 'present') return 'H';
  if (v === 'd' || v === 'dispen' || v === 'dispensasi' || v === 'tugas sekolah' || v === 'osis') return 'D';
  if (v === 't' || v === 'terlambat' || v === 'late') return 'T';
  if (v === 's' || v === 'sakit' || v === 'sick') return 'S';
  if (v === 'i' || v === 'izin' || v === 'excused') return 'I';
  return 'A';
}

export function computeAttendancePoints(rawStatus: unknown): {
  status: AttendanceDisciplineStatus;
  points: number;
  maxPossiblePoints: number;
  label: string;
} {
  const status = normalizeDisciplineAttendanceStatus(rawStatus);
  const rule = ATTENDANCE_POINT_RULES[status];
  return {
    status,
    points: rule.points,
    maxPossiblePoints: rule.maxPossible,
    label: rule.label,
  };
}

export function computeLmsTaskTimelinessPoints(params: {
  submittedAt: number;
  dueDate?: number | null;
}): {
  isOnTime: boolean;
  subCode: 'on_time' | 'late';
  points: number;
  maxPossiblePoints: number;
  label: string;
} {
  const submittedAt = Number(params.submittedAt) || Date.now();
  const dueDate = params.dueDate != null && Number(params.dueDate) > 0 ? Number(params.dueDate) : null;
  // If teacher did not set a due date, every submitted assignment counts as on-time
  const isOnTime = dueDate === null || submittedAt <= dueDate;
  const rule = isOnTime ? LMS_TASK_POINT_RULES.onTime : LMS_TASK_POINT_RULES.late;
  return {
    isOnTime,
    subCode: isOnTime ? 'on_time' : 'late',
    points: rule.points,
    maxPossiblePoints: rule.maxPossible,
    label: rule.label,
  };
}

export function buildAttendancePointLogId(logId: string, studentUid: string): string {
  const cleanLog = String(logId || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
  const cleanUid = String(studentUid || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
  return `pts_att_${cleanLog}_${cleanUid}`.slice(0, 120);
}

export function buildLmsTaskPointLogId(assignmentId: string, studentUid: string): string {
  const cleanAss = String(assignmentId || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
  const cleanUid = String(studentUid || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
  return `pts_lms_${cleanAss}_${cleanUid}`.slice(0, 120);
}

export function buildAppreciationNotePointLogId(caseId: string, studentUid: string): string {
  const cleanCase = String(caseId || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
  const cleanUid = String(studentUid || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
  return `pts_note_${cleanCase}_${cleanUid}`.slice(0, 120);
}

export function toMonthYm(dateOrMs: string | number | Date): string {
  if (typeof dateOrMs === 'string' && /^\d{4}-\d{2}/.test(dateOrMs.trim())) {
    return dateOrMs.trim().slice(0, 7);
  }
  const d = dateOrMs instanceof Date ? dateOrMs : new Date(Number(dateOrMs) || Date.now());
  if (Number.isNaN(d.getTime())) {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  }
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export function computeDisciplineBadges(stats: {
  disciplineIndexPercent: number;
  totalPoints: number;
  presentCount: number;
  dispensasiCount: number;
  alpaCount: number;
  onTimeTaskCount: number;
  lateTaskCount: number;
  appreciationPoints: number;
}): string[] {
  const badges: string[] = [];
  const totalSessions = stats.presentCount + stats.dispensasiCount + stats.alpaCount;
  if (totalSessions >= 3 && stats.alpaCount === 0 && stats.disciplineIndexPercent >= 95) {
    badges.push('Disiplin Emas');
  }
  if (stats.onTimeTaskCount >= 2 && stats.lateTaskCount === 0) {
    badges.push('Anti-Deadline');
  }
  if (stats.dispensasiCount >= 1) {
    badges.push('Aktifis Sekolah');
  }
  if (stats.appreciationPoints >= 5) {
    badges.push('Bintang Apresiasi');
  }
  return badges.slice(0, 3);
}

/**
 * Aggregates point logs + active student roster into ranked Top-N leaderboards
 * (fairly sorted by totalPoints desc, then disciplineIndexPercent desc, then name asc).
 * Never exposes bottom-ranked students when sliced to `topLimit` (default 5).
 */
export function buildDisciplineLeaderboard(params: {
  students: Array<{ uid: string; name: string; className: string; photoUrl?: string }>;
  logs: Array<{
    studentUid: string;
    sourceType: string;
    subCode: string;
    points: number;
    maxPossiblePoints?: number;
  }>;
  topLimit?: number;
}): {
  rankedAll: StudentLeaderboardEntry[];
  topEntries: StudentLeaderboardEntry[];
} {
  const topLimit = Math.max(1, Math.min(20, Number(params.topLimit || 5)));
  const accMap = new Map<
    string,
    {
      uid: string;
      name: string;
      className: string;
      photoUrl: string;
      totalPoints: number;
      maxPossiblePoints: number;
      attendancePoints: number;
      taskPoints: number;
      appreciationPoints: number;
      presentCount: number;
      dispensasiCount: number;
      alpaCount: number;
      onTimeTaskCount: number;
      lateTaskCount: number;
    }
  >();

  for (const st of params.students || []) {
    if (!st.uid) continue;
    accMap.set(st.uid, {
      uid: st.uid,
      name: st.name || 'Siswa',
      className: st.className || '',
      photoUrl: st.photoUrl || '',
      totalPoints: 0,
      maxPossiblePoints: 0,
      attendancePoints: 0,
      taskPoints: 0,
      appreciationPoints: 0,
      presentCount: 0,
      dispensasiCount: 0,
      alpaCount: 0,
      onTimeTaskCount: 0,
      lateTaskCount: 0,
    });
  }

  for (const log of params.logs || []) {
    const entry = accMap.get(log.studentUid);
    if (!entry) continue;
    const pts = Math.max(0, Number(log.points || 0));
    const maxPts = Math.max(0, Number(log.maxPossiblePoints || 0));
    entry.totalPoints += pts;

    if (log.sourceType === 'attendance') {
      entry.attendancePoints += pts;
      entry.maxPossiblePoints += maxPts > 0 ? maxPts : 4;
      if (log.subCode === 'H') entry.presentCount += 1;
      else if (log.subCode === 'D') entry.dispensasiCount += 1;
      else if (log.subCode === 'A') entry.alpaCount += 1;
    } else if (log.sourceType === 'lms_task') {
      entry.taskPoints += pts;
      entry.maxPossiblePoints += maxPts > 0 ? maxPts : 5;
      if (log.subCode === 'on_time') entry.onTimeTaskCount += 1;
      else if (log.subCode === 'late') entry.lateTaskCount += 1;
    } else if (log.sourceType === 'teacher_appreciation') {
      entry.appreciationPoints += pts;
      // Bonus appreciation increases totalPoints without inflating required maxPossible denominator
    }
  }

  const rankedAll: StudentLeaderboardEntry[] = Array.from(accMap.values())
    .map((e) => {
      const rawPct =
        e.maxPossiblePoints > 0
          ? Math.min(100, Math.round(((e.attendancePoints + e.taskPoints) / e.maxPossiblePoints) * 100))
          : e.totalPoints > 0
            ? 100
            : 0;
      const badges = computeDisciplineBadges({
        disciplineIndexPercent: rawPct,
        totalPoints: e.totalPoints,
        presentCount: e.presentCount,
        dispensasiCount: e.dispensasiCount,
        alpaCount: e.alpaCount,
        onTimeTaskCount: e.onTimeTaskCount,
        lateTaskCount: e.lateTaskCount,
        appreciationPoints: e.appreciationPoints,
      });
      return {
        rank: 0,
        uid: e.uid,
        name: e.name,
        className: e.className,
        photoUrl: e.photoUrl,
        totalPoints: e.totalPoints,
        maxPossiblePoints: e.maxPossiblePoints,
        disciplineIndexPercent: rawPct,
        attendancePoints: e.attendancePoints,
        taskPoints: e.taskPoints,
        appreciationPoints: e.appreciationPoints,
        presentCount: e.presentCount,
        dispensasiCount: e.dispensasiCount,
        onTimeTaskCount: e.onTimeTaskCount,
        lateTaskCount: e.lateTaskCount,
        badges,
      };
    })
    .sort(
      (a, b) =>
        b.totalPoints - a.totalPoints ||
        b.disciplineIndexPercent - a.disciplineIndexPercent ||
        a.name.localeCompare(b.name, 'id')
    )
    .map((entry, idx) => ({ ...entry, rank: idx + 1 }));

  const topEntries = rankedAll.filter((e) => e.totalPoints > 0).slice(0, topLimit);
  return { rankedAll, topEntries };
}
