/**
 * Deterministic Teacher KBM & RPP Compliance + Piket Handover Evaluator
 * Used by Kepala Sekolah Dashboard & Supervision to objectively evaluate:
 * 1. Teaching sessions conducted WITH vs WITHOUT an uploaded/linked RPP (Modul Ajar)
 * 2. Teacher absences & Piket task handover discipline (`teacher_absences` + `piket_logs`)
 */

export type RppComplianceTag = 'WITH_RPP' | 'WITHOUT_RPP' | 'EXAM' | 'PIKET';

export type TeacherEvaluationGrade =
  | 'SANGAT_BAIK'
  | 'BAIK'
  | 'PERLU_PEMBINAAN'
  | 'BELUM_ADA_SESI';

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

export function computeTeacherComplianceRows(params: {
  teachers: Array<{ id: string; uid?: string; name?: string; displayName?: string; email?: string }>;
  attendanceLogs: any[];
  teacherDocs: any[];
  teacherAbsences?: any[];
  piketLogs?: any[];
  tenantId?: string;
}): TeacherComplianceRow[] {
  const { teachers, attendanceLogs, teacherDocs, teacherAbsences = [], piketLogs = [], tenantId } = params;
  const matchTenant = (item: any) => !tenantId || !item?.tenantId || item.tenantId === tenantId;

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
  for (const t of teachers || []) {
    const uid = String(t.uid || t.id);
    const nm = String(t.name || t.displayName || '').trim().toLowerCase();
    if (nm) nameToUid.set(nm, uid);
  }
  for (const pl of piketLogs || []) {
    if (!matchTenant(pl)) continue;
    const directUid = String(pl.absentTeacherId || '').trim();
    const byNameUid = nameToUid.get(String(pl.absentTeacherName || '').trim().toLowerCase()) || '';
    const tid = directUid || byNameUid;
    if (!tid) continue;
    ensure(tid).piketCoverCount += 1;
  }

  // 5. Merge per teacher & evaluate objective compliance grade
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

    const rppComplianceRate =
      attendanceCount > 0 ? Math.round((sessionsWithRpp / attendanceCount) * 100) : null;

    let evaluationGrade: TeacherEvaluationGrade = 'BELUM_ADA_SESI';
    if (attendanceCount > 0 && rppComplianceRate !== null) {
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
      evaluationGrade,
    };
  });

  // Sort: teachers needing attention (sessionsWithoutRpp > 0) surface clearly, then by activity
  return rows
    .filter((r) => r.attendanceCount > 0 || r.rppCount > 0 || r.lkpdCount > 0 || r.absenceHandoverCount > 0 || r.piketCoverCount > 0)
    .sort((a, b) => {
      if (b.sessionsWithoutRpp !== a.sessionsWithoutRpp) return b.sessionsWithoutRpp - a.sessionsWithoutRpp;
      return b.attendanceCount + b.rppCount - (a.attendanceCount + a.rppCount);
    });
}
