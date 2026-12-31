/**
 * Pure Deterministic Zero-History User Delete Policy & Trace Detector
 *
 * Enterprise School Governance Rule:
 * - School Admins (`super_admin`) may ONLY permanently delete "clean" accounts
 *   (duplicate registrations / onboarding typos with ZERO operational history).
 * - Accounts with ANY academic, financial, legal, schedule, LMS, CBT, or parent-link
 *   records are STRICTLY BLOCKED (NO force-delete bypass!) and must use `Suspended`
 *   or `Alumni` status instead to preserve audit & accreditation integrity.
 * - Self-deletion, Platform staff, active Principal (Kepala Sekolah), last active
 *   Admin Sekolah, cross-tenant users, and multi-tenant users are strictly protected.
 */

export type ZeroHistoryDeleteBlockCode =
  | 'CALLER_FORBIDDEN'
  | 'TARGET_NOT_FOUND'
  | 'SELF_DELETE_FORBIDDEN'
  | 'PLATFORM_ACCOUNT_PROTECTED'
  | 'PRINCIPAL_ACCOUNT_PROTECTED'
  | 'LAST_SCHOOL_ADMIN_PROTECTED'
  | 'CROSS_TENANT_FORBIDDEN'
  | 'MULTI_TENANT_USER_PROTECTED'
  | 'HAS_OPERATIONAL_HISTORY';

export interface OperationalTraceItem {
  key: string;
  label: string;
  count: number;
}

export interface ZeroHistoryDeleteEvaluation {
  eligible: boolean;
  code: ZeroHistoryDeleteBlockCode | 'ELIGIBLE';
  reason: string;
  blockingTraces: OperationalTraceItem[];
  totalBlockingRecords: number;
}

const PLATFORM_ROLE_SET = new Set([
  'platform_admin',
  'platform_engineer',
  'platform_support',
]);

const SCHOOL_ADMIN_ROLE_SET = new Set(['super_admin', 'school_admin']);
const PRINCIPAL_ROLE_SET = new Set(['admin', 'principal']);

function norm(v: unknown): string {
  return String(v || '').trim().toLowerCase();
}

function extractRoles(obj: any): string[] {
  if (!obj || typeof obj !== 'object') return [];
  const raw: string[] = [];
  if (obj.role) raw.push(String(obj.role));
  if (Array.isArray(obj.additionalRoles)) {
    for (const r of obj.additionalRoles) if (r) raw.push(String(r));
  }
  if (Array.isArray(obj.roles)) {
    for (const r of obj.roles) if (r) raw.push(String(r));
  }
  return Array.from(new Set(raw.map(norm).filter(Boolean)));
}

export function evaluateZeroHistoryDeleteEligibility(params: {
  actorUid: string;
  actorRoles: Iterable<string>;
  actorTenantIds: Iterable<string>;
  targetTenantId: string;
  targetUid: string;
  targetUser: Record<string, any> | null;
  targetMembershipTenantIds: string[];
  otherActiveSchoolAdminsCount: number;
  operationalTraces: OperationalTraceItem[];
}): ZeroHistoryDeleteEvaluation {
  const actorRolesSet = new Set(Array.from(params.actorRoles || []).map(norm).filter(Boolean));
  const actorTenantSet = new Set(Array.from(params.actorTenantIds || []).map((s) => String(s || '').trim()).filter(Boolean));
  const isPlatformStaff =
    actorRolesSet.has('platform_admin') || actorRolesSet.has('platform_engineer');
  const isSchoolAdmin =
    isPlatformStaff ||
    actorRolesSet.has('super_admin') ||
    actorRolesSet.has('school_admin');

  const blockingTraces = (params.operationalTraces || []).filter((t) => t && Number(t.count) > 0);
  const totalBlockingRecords = blockingTraces.reduce((sum, t) => sum + Number(t.count || 0), 0);

  if (!isSchoolAdmin) {
    return {
      eligible: false,
      code: 'CALLER_FORBIDDEN',
      reason: 'Akses ditolak (RBAC): Hanya Admin Sekolah yang berwenang menghapus akun bersih.',
      blockingTraces,
      totalBlockingRecords,
    };
  }

  const cleanTargetUid = String(params.targetUid || '').trim();
  if (!cleanTargetUid || !params.targetUser) {
    return {
      eligible: false,
      code: 'TARGET_NOT_FOUND',
      reason: 'Profil akun pengguna tidak ditemukan.',
      blockingTraces,
      totalBlockingRecords,
    };
  }

  if (cleanTargetUid === String(params.actorUid || '').trim()) {
    return {
      eligible: false,
      code: 'SELF_DELETE_FORBIDDEN',
      reason: 'Anda tidak dapat menghapus akun Anda sendiri.',
      blockingTraces,
      totalBlockingRecords,
    };
  }

  const targetRoles = extractRoles(params.targetUser);
  const targetStatus = norm(params.targetUser.status || 'active');
  const targetIsPlatform =
    params.targetUser.isPlatformAdmin === true ||
    targetRoles.some((r) => PLATFORM_ROLE_SET.has(r));

  if (targetIsPlatform) {
    return {
      eligible: false,
      code: 'PLATFORM_ACCOUNT_PROTECTED',
      reason: 'Akun staf Platform dilindungi sistem dan tidak dapat dihapus dari panel sekolah.',
      blockingTraces,
      totalBlockingRecords,
    };
  }

  const targetIsPrincipal = targetRoles.some((r) => PRINCIPAL_ROLE_SET.has(r));
  if (targetIsPrincipal && targetStatus !== 'suspended') {
    return {
      eligible: false,
      code: 'PRINCIPAL_ACCOUNT_PROTECTED',
      reason:
        'Akun Kepala Sekolah aktif dilindungi pemisahan wewenang (Enterprise RBAC). Gunakan status Nonaktif jika terjadi pergantian jabatan.',
      blockingTraces,
      totalBlockingRecords,
    };
  }

  const targetIsSchoolAdmin = targetRoles.some((r) => SCHOOL_ADMIN_ROLE_SET.has(r));
  if (targetIsSchoolAdmin && targetStatus !== 'suspended' && params.otherActiveSchoolAdminsCount < 1) {
    return {
      eligible: false,
      code: 'LAST_SCHOOL_ADMIN_PROTECTED',
      reason:
        'Tidak dapat menghapus Admin Sekolah aktif terakhir agar akses kendali sekolah tidak terkunci.',
      blockingTraces,
      totalBlockingRecords,
    };
  }

  const scopedTenantId = String(params.targetTenantId || '').trim();
  const userTenantId = String(params.targetUser.tenantId || '').trim();
  const membershipTenants = Array.from(
    new Set(
      (params.targetMembershipTenantIds || [])
        .map((t) => String(t || '').trim())
        .filter((t) => t && t !== 'default')
    )
  );

  // Tenant isolation check for non-platform callers
  if (!isPlatformStaff && scopedTenantId) {
    const callerOwnsTenant = actorTenantSet.size === 0 || actorTenantSet.has(scopedTenantId);
    const targetInTenant =
      !userTenantId ||
      userTenantId === 'default' ||
      userTenantId === scopedTenantId ||
      membershipTenants.includes(scopedTenantId);

    if (!callerOwnsTenant || !targetInTenant) {
      return {
        eligible: false,
        code: 'CROSS_TENANT_FORBIDDEN',
        reason: 'Akses ditolak (Tenant Isolation): Pengguna bukan anggota sekolah Anda.',
        blockingTraces,
        totalBlockingRecords,
      };
    }
  }

  // Multi-tenant safety: never hard-delete `auth_users` if this account is also active in another school
  const otherSchoolTenants = membershipTenants.filter(
    (tid) => scopedTenantId && tid !== scopedTenantId
  );
  if (otherSchoolTenants.length > 0) {
    return {
      eligible: false,
      code: 'MULTI_TENANT_USER_PROTECTED',
      reason:
        'Akun ini juga terdaftar di sekolah lain pada platform. Gunakan status Nonaktif (Suspended) agar aksesnya di sekolah lain tidak terganggu.',
      blockingTraces,
      totalBlockingRecords,
    };
  }

  // STRICT ZERO-HISTORY GUARD (NO force-delete bypass!)
  if (blockingTraces.length > 0) {
    const summary = blockingTraces.map((t) => `${t.label} (${t.count})`).join(', ');
    return {
      eligible: false,
      code: 'HAS_OPERATIONAL_HISTORY',
      reason: `Akun tidak dapat dihapus permanen karena sudah memiliki jejak data operasional: ${summary}. Gunakan status Nonaktif (Suspended) agar arsip sekolah tetap utuh.`,
      blockingTraces,
      totalBlockingRecords,
    };
  }

  return {
    eligible: true,
    code: 'ELIGIBLE',
    reason: 'Akun bersih (0 jejak data akademik, keuangan, maupun legal) — aman dihapus permanen.',
    blockingTraces: [],
    totalBlockingRecords: 0,
  };
}

/**
 * Pure scanner over `app_documents` collections to detect any operational references to `targetUid`.
 */
export function detectDocumentOperationalTraces(
  targetUid: string,
  docsByCollection: Record<string, Array<Record<string, any>>>
): OperationalTraceItem[] {
  const uid = String(targetUid || '').trim();
  if (!uid) return [];

  const traces: OperationalTraceItem[] = [];
  const pushIfPositive = (key: string, label: string, count: number) => {
    if (count > 0) traces.push({ key, label, count });
  };

  // 1. Schedules
  const schedules = docsByCollection.schedules || [];
  pushIfPositive(
    'schedules',
    'Jadwal Mengajar',
    schedules.filter((d) => String(d?.teacherId || '') === uid).length
  );

  // 2. Curriculum teaching loads & homeroom references
  const currDocs = docsByCollection.curriculum_data || [];
  let currRefs = 0;
  for (const d of currDocs) {
    if (Array.isArray(d?.teachingLoads)) {
      currRefs += d.teachingLoads.filter((l: any) => String(l?.teacherId || '') === uid).length;
    }
    if (Array.isArray(d?.homeroomTeachers)) {
      currRefs += d.homeroomTeachers.filter((h: any) => String(h?.teacherId || '') === uid).length;
    }
  }
  pushIfPositive('curriculum_loads', 'Beban Ajar / Wali Kelas', currRefs);

  // 3. Attendance & KBM logs (teacher or student entry)
  const attLogs = docsByCollection.attendance_logs || [];
  const attCount = attLogs.filter((d) => {
    if (String(d?.teacherId || '') === uid || String(d?.studentId || '') === uid) return true;
    if (d?.records && typeof d.records === 'object' && Object.prototype.hasOwnProperty.call(d.records, uid)) {
      return true;
    }
    if (Array.isArray(d?.students)) {
      return d.students.some((s: any) => String(s?.studentId || s?.uid || s?.id || '') === uid);
    }
    return false;
  }).length;
  pushIfPositive('attendance_logs', 'Absensi & Jurnal KBM', attCount);

  // 4. Prota / Promes
  const protas = docsByCollection.prota_promes || [];
  pushIfPositive(
    'prota_promes',
    'Prota / Promes',
    protas.filter((d) => String(d?.teacherId || '') === uid).length
  );

  // 5. Teacher Documents (RPP / LKPD / Modul)
  const teacherDocs = docsByCollection.teacher_documents || [];
  pushIfPositive(
    'teacher_documents',
    'Arsip RPP / LKPD',
    teacherDocs.filter((d) => String(d?.teacherId || '') === uid).length
  );

  // 6. Academic Assessments & Grades
  const assessments = docsByCollection.academic_assessments || [];
  const grades = docsByCollection.academic_grades || [];
  const evalCount =
    assessments.filter((d) => String(d?.teacherId || '') === uid).length +
    grades.filter((d) => String(d?.teacherId || '') === uid || String(d?.studentId || '') === uid)
      .length;
  pushIfPositive('academic_eval', 'Nilai & Asesmen Akademik', evalCount);

  // 7. Payments / SPP
  const payments = docsByCollection.payments || [];
  const payCount = payments.filter(
    (d) =>
      String(d?.studentId || '') === uid ||
      String(d?.userId || '') === uid ||
      String(d?.verifiedByUid || '') === uid
  ).length;
  pushIfPositive('payments', 'Transaksi Pembayaran / SPP', payCount);

  // 8. Legal Docs / SK Resmi
  const legalDocs = docsByCollection.teacher_legal_docs || [];
  const legalCount = legalDocs.filter(
    (d) =>
      String(d?.recipientUid || '') === uid ||
      String(d?.teacherId || '') === uid ||
      String(d?.createdByUid || '') === uid ||
      String(d?.signerUid || '') === uid
  ).length;
  pushIfPositive('legal_docs', 'SK & Dokumen Legal', legalCount);

  // 9. Supervisions & Follow-ups
  const supervisions = [
    ...(docsByCollection.supervisions || []),
    ...(docsByCollection.supervision_sessions || []),
    ...(docsByCollection.supervision_follow_ups || []),
  ];
  const supCount = supervisions.filter(
    (d) =>
      String(d?.teacherId || '') === uid ||
      String(d?.teacherUid || '') === uid ||
      String(d?.supervisorId || '') === uid
  ).length;
  pushIfPositive('supervisions', 'Supervisi Akademik', supCount);

  // 10. Student Cases, Consultations & Reflections
  const studentActivity = [
    ...(docsByCollection.student_cases || []),
    ...(docsByCollection.student_consultations || []),
    ...(docsByCollection.lesson_reflections || []),
  ];
  const stuActCount = studentActivity.filter(
    (d) => String(d?.studentId || '') === uid || String(d?.teacherId || '') === uid
  ).length;
  pushIfPositive('student_guidance', 'Pembinaan / Konsultasi / Refleksi', stuActCount);

  // 11. Parent-Student Links
  const parentLinks = docsByCollection.parent_student_links || [];
  const parentLinkCount = parentLinks.filter(
    (d) => String(d?.parentUid || d?.parentId || '') === uid || String(d?.studentUid || d?.studentId || '') === uid
  ).length;
  pushIfPositive('parent_links', 'Tautan Orang Tua–Siswa', parentLinkCount);

  // 12. Teacher Absences & Piket Logs
  const piketActivity = [
    ...(docsByCollection.teacher_absences || []),
    ...(docsByCollection.piket_logs || []),
  ];
  const piketCount = piketActivity.filter(
    (d) =>
      String(d?.teacherId || '') === uid ||
      String(d?.absentTeacherId || '') === uid ||
      String(d?.piketTeacherId || '') === uid
  ).length;
  pushIfPositive('piket_logs', 'Izin & Log Piket', piketCount);

  // 13. Admission Registrations (PPDB)
  const ppdbDocs = docsByCollection.admission_registrations || [];
  const ppdbCount = ppdbDocs.filter(
    (d) => String(d?.userId || d?.applicantUid || d?.studentUid || '') === uid
  ).length;
  pushIfPositive('ppdb', 'Berkas PPDB', ppdbCount);

  return traces;
}
