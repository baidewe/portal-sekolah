/**
 * Shared Daily Student Attendance Aggregator
 *
 * Collapses multi-subject `attendance_logs` (including Piket cover logs)
 * on the same calendar date into 1 authoritative daily status per student:
 * - H   : Hadir (all recorded sessions H or T, zero A)
 * - P   : Bolos Parsial (present in at least 1 session AND Alpa in another session the same day)
 * - A   : Alpa Full (Alpa with zero presence that day)
 * - S/I : Sakit / Izin (no presence and no Alpa; tracks S vs I for monthly reporting)
 */

export type RawAttendanceCode = 'H' | 'D' | 'T' | 'S' | 'I' | 'A' | '';
export type DailySummaryCode = 'H' | 'P' | 'S/I' | 'A' | '-';

export interface DailyStatusConclusion {
  code: DailySummaryCode;
  detailKind: 'H' | 'P' | 'S' | 'I' | 'A' | '-';
  status: string;
  label: DailySummaryCode;
  color: string;
}

export interface StudentMonthlyAttendanceRow {
  uid: string;
  name: string;
  nis: string;
  className: string;
  activeDays: number;
  hadirDays: number;
  bolosParsialDays: number;
  sakitDays: number;
  izinDays: number;
  alpaDays: number;
  attendanceRate: number | null; // 0..100 (full hadirDays / activeDays)
}

export interface ClassDailyAttendanceSummary {
  className: string;
  studentCount: number;
  recordedStudentDays: number;
  hadirDays: number;
  bolosParsialDays: number;
  sakitIzinDays: number;
  alpaDays: number;
  attendanceRate: number | null;
}

export interface SchoolDailyAttendanceSummary {
  monthYm: string;
  todayIso: string;
  todayRecorded: number;
  todayHadir: number;
  todayBolosParsial: number;
  todaySakitIzin: number;
  todayAlpa: number;
  todayRate: number | null;
  monthRecordedStudentDays: number;
  monthHadirDays: number;
  monthBolosParsialDays: number;
  monthSakitIzinDays: number;
  monthAlpaDays: number;
  monthRate: number | null;
  byClass: ClassDailyAttendanceSummary[];
}

export function normalizeAttendanceCode(raw: unknown): RawAttendanceCode {
  const v = String(raw || '').trim().toLowerCase();
  if (v === 'h' || v === 'hadir' || v === 'present') return 'H';
  if (v === 'd' || v === 'dispen' || v === 'dispensasi' || v === 'tugas sekolah' || v === 'osis') return 'D';
  if (v === 't' || v === 'terlambat' || v === 'late') return 'T';
  if (v === 's' || v === 'sakit' || v === 'sick') return 'S';
  if (v === 'i' || v === 'izin' || v === 'excused') return 'I';
  if (v === 'a' || v === 'alfa' || v === 'alpa' || v === 'absent') return 'A';
  return '';
}

export function extractLogDateIso(log: any): string {
  const raw = String(log?.tanggal || log?.date || '').trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(raw)) return raw.slice(0, 10);
  return raw;
}

export function resolveDailyStudentStatus(records: Array<{ status?: unknown }>): DailyStatusConclusion {
  if (!Array.isArray(records) || records.length === 0) {
    return {
      code: '-',
      detailKind: '-',
      status: 'Belum ada data',
      color: 'bg-gray-100 text-gray-400',
      label: '-',
    };
  }

  let hasAlpa = false;
  let hasHadir = false;
  let hasSakit = false;
  let hasIzin = false;

  for (const r of records) {
    const code = normalizeAttendanceCode(r?.status);
    if (code === 'A') hasAlpa = true;
    else if (code === 'H' || code === 'D' || code === 'T') hasHadir = true;
    else if (code === 'S') hasSakit = true;
    else if (code === 'I') hasIzin = true;
  }

  if (hasHadir && hasAlpa) {
    return {
      code: 'P',
      detailKind: 'P',
      status: 'Bolos Parsial',
      color: 'bg-orange-100 text-orange-700 border border-orange-300',
      label: 'P',
    };
  }
  if (hasAlpa && !hasHadir) {
    return {
      code: 'A',
      detailKind: 'A',
      status: 'Alpa Full',
      color: 'bg-red-100 text-red-700 border border-red-300',
      label: 'A',
    };
  }
  if ((hasSakit || hasIzin) && !hasHadir) {
    return {
      code: 'S/I',
      detailKind: hasSakit ? 'S' : 'I',
      status: hasSakit && !hasIzin ? 'Sakit' : !hasSakit && hasIzin ? 'Izin' : 'Sakit/Izin',
      color: 'bg-blue-100 text-blue-700 border border-blue-300',
      label: 'S/I',
    };
  }
  return {
    code: 'H',
    detailKind: 'H',
    status: 'Hadir',
    color: 'bg-emerald-100 text-emerald-700 border border-emerald-300',
    label: 'H',
  };
}

export function aggregateStudentMonthlyAttendance(params: {
  students: Array<{ uid?: string; id?: string; name?: string; displayName?: string; nis?: string; nisn?: string; className?: string }>;
  attendanceLogs: any[];
  monthYm: string; // e.g. '2026-12'
  tenantId?: string;
  className?: string;
}): StudentMonthlyAttendanceRow[] {
  const { students, attendanceLogs, monthYm, tenantId, className } = params;
  const targetClass = String(className || '').trim().toLowerCase();
  const matchTenant = (item: any) => !tenantId || !item?.tenantId || item.tenantId === tenantId;

  const studentMeta = new Map<string, { uid: string; name: string; nis: string; className: string }>();
  for (const s of students || []) {
    const uid = String(s.uid || s.id || '').trim();
    if (!uid) continue;
    const cls = String(s.className || className || '').trim();
    if (targetClass && cls.toLowerCase() !== targetClass) continue;
    studentMeta.set(uid, {
      uid,
      name: String(s.name || s.displayName || 'Siswa').trim(),
      nis: String(s.nis || s.nisn || '').trim(),
      className: cls,
    });
  }

  // Map: studentUid -> Map<dateIso, Array<{ status }>>
  const byStudentDate = new Map<string, Map<string, Array<{ status: RawAttendanceCode }>>>();

  for (const log of attendanceLogs || []) {
    if (!matchTenant(log)) continue;
    if (!Array.isArray(log.students)) continue;
    const logClass = String(log.className || '').trim();
    if (targetClass && logClass.toLowerCase() !== targetClass) continue;
    const dateIso = extractLogDateIso(log);
    if (!dateIso || (monthYm && !dateIso.startsWith(monthYm))) continue;

    for (const s of log.students) {
      const uid = String(s?.uid || s?.id || '').trim();
      if (!uid) continue;
      if (!studentMeta.has(uid)) {
        studentMeta.set(uid, {
          uid,
          name: String(s.name || 'Siswa').trim(),
          nis: String(s.nis || s.nisn || '').trim(),
          className: logClass || String(className || '').trim(),
        });
      }
      const code = normalizeAttendanceCode(s.status) || 'H';
      let dateMap = byStudentDate.get(uid);
      if (!dateMap) {
        dateMap = new Map();
        byStudentDate.set(uid, dateMap);
      }
      const list = dateMap.get(dateIso) || [];
      list.push({ status: code });
      dateMap.set(dateIso, list);
    }
  }

  const rows: StudentMonthlyAttendanceRow[] = [];
  for (const meta of studentMeta.values()) {
    const dateMap = byStudentDate.get(meta.uid);
    let activeDays = 0;
    let hadirDays = 0;
    let bolosParsialDays = 0;
    let sakitDays = 0;
    let izinDays = 0;
    let alpaDays = 0;

    if (dateMap) {
      for (const records of dateMap.values()) {
        const res = resolveDailyStudentStatus(records);
        if (res.code === '-') continue;
        activeDays += 1;
        if (res.detailKind === 'H') hadirDays += 1;
        else if (res.detailKind === 'P') bolosParsialDays += 1;
        else if (res.detailKind === 'S') sakitDays += 1;
        else if (res.detailKind === 'I') izinDays += 1;
        else if (res.detailKind === 'A') alpaDays += 1;
      }
    }

    rows.push({
      uid: meta.uid,
      name: meta.name,
      nis: meta.nis,
      className: meta.className,
      activeDays,
      hadirDays,
      bolosParsialDays,
      sakitDays,
      izinDays,
      alpaDays,
      attendanceRate: activeDays > 0 ? Math.round((hadirDays / activeDays) * 100) : null,
    });
  }

  return rows.sort((a, b) => a.className.localeCompare(b.className) || a.name.localeCompare(b.name));
}

export function aggregateSchoolDailyAttendance(params: {
  students: Array<{ uid?: string; id?: string; name?: string; className?: string; status?: string }>;
  attendanceLogs: any[];
  monthYm: string;
  todayIso: string;
  tenantId?: string;
}): SchoolDailyAttendanceSummary {
  const { students, attendanceLogs, monthYm, todayIso, tenantId } = params;
  const matchTenant = (item: any) => !tenantId || !item?.tenantId || item.tenantId === tenantId;

  const classStudentCounts = new Map<string, number>();
  for (const s of students || []) {
    if (!matchTenant(s)) continue;
    const status = String(s.status || '').toLowerCase();
    if (status === 'graduated' || status === 'suspended') continue;
    const cls = String(s.className || '').trim();
    if (!cls) continue;
    classStudentCounts.set(cls, (classStudentCounts.get(cls) || 0) + 1);
  }

  // Group month logs by className -> studentUid -> dateIso -> records
  const monthBuckets = new Map<string, Map<string, Map<string, Array<{ status: RawAttendanceCode }>>>>();
  // Group today logs by studentUid -> records
  const todayBuckets = new Map<string, Array<{ status: RawAttendanceCode }>>();

  for (const log of attendanceLogs || []) {
    if (!matchTenant(log)) continue;
    if (!Array.isArray(log.students)) continue;
    const dateIso = extractLogDateIso(log);
    if (!dateIso) continue;
    const cls = String(log.className || 'Tanpa Kelas').trim() || 'Tanpa Kelas';

    const inMonth = !monthYm || dateIso.startsWith(monthYm);
    const isToday = dateIso === todayIso;
    if (!inMonth && !isToday) continue;

    for (const s of log.students) {
      const uid = String(s?.uid || s?.id || '').trim();
      if (!uid) continue;
      const code = normalizeAttendanceCode(s.status) || 'H';

      if (inMonth) {
        let clsMap = monthBuckets.get(cls);
        if (!clsMap) {
          clsMap = new Map();
          monthBuckets.set(cls, clsMap);
        }
        let stMap = clsMap.get(uid);
        if (!stMap) {
          stMap = new Map();
          clsMap.set(uid, stMap);
        }
        const recs = stMap.get(dateIso) || [];
        recs.push({ status: code });
        stMap.set(dateIso, recs);
      }

      if (isToday) {
        const tRecs = todayBuckets.get(uid) || [];
        tRecs.push({ status: code });
        todayBuckets.set(uid, tRecs);
      }
    }
  }

  let todayRecorded = 0;
  let todayHadir = 0;
  let todayBolosParsial = 0;
  let todaySakitIzin = 0;
  let todayAlpa = 0;

  for (const recs of todayBuckets.values()) {
    const res = resolveDailyStudentStatus(recs);
    if (res.code === '-') continue;
    todayRecorded += 1;
    if (res.code === 'H') todayHadir += 1;
    else if (res.code === 'P') todayBolosParsial += 1;
    else if (res.code === 'S/I') todaySakitIzin += 1;
    else if (res.code === 'A') todayAlpa += 1;
  }

  const allClasses = new Set<string>([...classStudentCounts.keys(), ...monthBuckets.keys()]);
  const byClass: ClassDailyAttendanceSummary[] = [];

  let monthRecordedStudentDays = 0;
  let monthHadirDays = 0;
  let monthBolosParsialDays = 0;
  let monthSakitIzinDays = 0;
  let monthAlpaDays = 0;

  for (const cls of Array.from(allClasses).sort((a, b) => a.localeCompare(b))) {
    const clsMap = monthBuckets.get(cls);
    let recordedStudentDays = 0;
    let hadirDays = 0;
    let bolosParsialDays = 0;
    let sakitIzinDays = 0;
    let alpaDays = 0;

    if (clsMap) {
      for (const stMap of clsMap.values()) {
        for (const recs of stMap.values()) {
          const res = resolveDailyStudentStatus(recs);
          if (res.code === '-') continue;
          recordedStudentDays += 1;
          if (res.code === 'H') hadirDays += 1;
          else if (res.code === 'P') bolosParsialDays += 1;
          else if (res.code === 'S/I') sakitIzinDays += 1;
          else if (res.code === 'A') alpaDays += 1;
        }
      }
    }

    monthRecordedStudentDays += recordedStudentDays;
    monthHadirDays += hadirDays;
    monthBolosParsialDays += bolosParsialDays;
    monthSakitIzinDays += sakitIzinDays;
    monthAlpaDays += alpaDays;

    const studentCount = classStudentCounts.get(cls) || (clsMap ? clsMap.size : 0);
    if (studentCount > 0 || recordedStudentDays > 0) {
      byClass.push({
        className: cls,
        studentCount,
        recordedStudentDays,
        hadirDays,
        bolosParsialDays,
        sakitIzinDays,
        alpaDays,
        attendanceRate: recordedStudentDays > 0 ? Math.round((hadirDays / recordedStudentDays) * 100) : null,
      });
    }
  }

  return {
    monthYm,
    todayIso,
    todayRecorded,
    todayHadir,
    todayBolosParsial,
    todaySakitIzin,
    todayAlpa,
    todayRate: todayRecorded > 0 ? Math.round((todayHadir / todayRecorded) * 100) : null,
    monthRecordedStudentDays,
    monthHadirDays,
    monthBolosParsialDays,
    monthSakitIzinDays,
    monthAlpaDays,
    monthRate:
      monthRecordedStudentDays > 0 ? Math.round((monthHadirDays / monthRecordedStudentDays) * 100) : null,
    byClass,
  };
}
