/**
 * Pure PPDB Lifecycle Utilities (shared by server/ppdbApi.ts & frontend services)
 *
 * Handles:
 * 1. Magic-byte file type detection (supports mobile/non-standard MIME types while blocking spoofed files).
 * 2. Conversion eligibility & student record payload building (both PUBLIC_DIRECT_FORM & PORTAL_ACCOUNT).
 * 3. Safe withdrawal / cancellation rollback plans (WITHDRAWN status, voucher voiding, student deletion or archival).
 */

export interface DetectedPpdbFileType {
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp' | 'application/pdf';
  ext: 'jpg' | 'png' | 'webp' | 'pdf';
}

const PRIVILEGED_NON_STUDENT_ROLES = new Set([
  'platform_admin',
  'platform_engineer',
  'platform_support',
  'super_admin',
  'school_admin',
  'admin',
  'curriculum',
  'teacher',
  'tu',
  'bendahara',
  'principal',
  'kepsek',
  'admission_staff',
  'parent',
]);

/**
 * Detects a valid PPDB image or PDF strictly from file header magic bytes.
 * Allows mobile browsers that send non-standard MIME types (e.g. image/jpg,
 * image/pjpeg, application/octet-stream, or empty MIME) as long as the actual
 * binary header matches JPEG, PNG, WEBP, or PDF.
 */
export function detectPpdbFileTypeFromMagicBytes(
  buf: Uint8Array | Buffer | null | undefined,
  _declaredMime?: string
): DetectedPpdbFileType | null {
  if (!buf || buf.length < 12) return null;

  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { mimeType: 'image/jpeg', ext: 'jpg' };
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return { mimeType: 'image/png', ext: 'png' };
  }
  // WEBP: RIFF....WEBP
  if (
    buf[0] === 0x52 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x46 &&
    buf[8] === 0x57 && buf[9] === 0x45 && buf[10] === 0x42 && buf[11] === 0x50
  ) {
    return { mimeType: 'image/webp', ext: 'webp' };
  }
  // PDF: %PDF-
  if (
    buf[0] === 0x25 &&
    buf[1] === 0x50 &&
    buf[2] === 0x44 &&
    buf[3] === 0x46 &&
    buf[4] === 0x2d
  ) {
    return { mimeType: 'application/pdf', ext: 'pdf' };
  }

  return null;
}

export function isApplicantAlreadyConverted(
  applicant: Record<string, any> | null | undefined,
  existingUser?: Record<string, any> | null
): boolean {
  if (!applicant) return false;
  if (String(applicant.convertedStudentUid || '').trim()) return true;
  if (existingUser && existingUser.conversionCompleted && existingUser.role === 'student') return true;
  return false;
}

export function evaluateConversionEligibility(
  applicant: Record<string, any> | null | undefined,
  existingUser: Record<string, any> | null | undefined,
  options?: { autoCompleteReRegistration?: boolean }
): { ok: boolean; error?: string } {
  if (!applicant || typeof applicant !== 'object') {
    return { ok: false, error: 'Data pendaftar tidak ditemukan.' };
  }
  if (applicant.status === 'WITHDRAWN') {
    return { ok: false, error: 'Pendaftar berstatus mengundurkan diri (WITHDRAWN) dan tidak dapat dikonversi.' };
  }
  if (isApplicantAlreadyConverted(applicant, existingUser)) {
    return { ok: false, error: 'Pendaftar ini sudah dikonversi menjadi siswa aktif sebelumnya.' };
  }

  const status = String(applicant.status || '');
  const reReg = String(applicant.reRegistrationStatus || '');
  const allowAuto = Boolean(options?.autoCompleteReRegistration);

  if (status === 'ENROLLED' && (reReg === 'COMPLETED' || allowAuto)) {
    return { ok: true };
  }
  if (status === 'SELECTED' && allowAuto) {
    return { ok: true };
  }

  return {
    ok: false,
    error: 'Konversi hanya untuk pendaftar berstatus Lulus (SELECTED) yang telah menyelesaikan Daftar Ulang (ENROLLED).',
  };
}

export function resolveApplicantStudentUid(applicant: Record<string, any>, existingUser?: Record<string, any> | null): string {
  const existingConverted = String(applicant.convertedStudentUid || '').trim();
  if (existingConverted) return existingConverted;

  const createdBy = String(applicant.createdBy || '').trim();
  if (createdBy && createdBy !== 'public_ppdb' && existingUser) {
    return createdBy;
  }

  const cleanAppId = String(applicant.id || '').trim().replace(/[^a-zA-Z0-9_-]/g, '');
  return `ppdb_stu_${cleanAppId || Date.now()}`;
}

export function buildConvertedStudentRecords(input: {
  applicant: Record<string, any>;
  tenantId: string;
  existingUser?: Record<string, any> | null;
  assignedClassName?: string;
  actorUid: string;
  now?: number;
}) {
  const { applicant, tenantId, existingUser, actorUid } = input;
  const now = typeof input.now === 'number' ? input.now : Date.now();
  const cleanClassName = String(input.assignedClassName || '').trim();
  const studentUid = resolveApplicantStudentUid(applicant, existingUser);

  const nis = String(applicant.registrationNumber || '').trim();
  const nisn = String(applicant.nisn || applicant.nationalId || '').trim();
  const fullName = String(applicant.fullName || existingUser?.name || 'Siswa Baru').trim();
  const email = String(applicant.email || existingUser?.email || '').trim().toLowerCase();
  const phone = String(applicant.phone || existingUser?.phone || '').trim();
  const parentName = String(applicant.parentName || existingUser?.parentName || '').trim();
  const address = String(applicant.address || existingUser?.address || '').trim();
  const gender = String(applicant.gender || existingUser?.gender || '').trim();
  const birthPlace = String(applicant.birthPlace || existingUser?.birthPlace || '').trim();
  const birthDate = String(applicant.birthDate || existingUser?.birthDate || '').trim();
  const schoolOrigin = String(applicant.schoolOrigin || existingUser?.schoolOrigin || '').trim();

  const existingRoles = Array.isArray(existingUser?.roles)
    ? existingUser!.roles.filter((r: any) => r && r !== 'applicant' && r !== 'withdrawn_student')
    : [];
  const nextRoles = Array.from(new Set(['student', ...existingRoles]));

  const userDoc: Record<string, any> = {
    ...(existingUser || {}),
    uid: studentUid,
    id: studentUid,
    tenantId,
    role: 'student',
    roles: nextRoles,
    name: fullName,
    displayName: fullName,
    email,
    nis,
    nisn,
    nationalId: String(applicant.nationalId || existingUser?.nationalId || '').trim(),
    phone,
    waParentNumber: String(existingUser?.waParentNumber || phone).trim(),
    parentName,
    address,
    gender,
    birthPlace,
    birthDate,
    schoolOrigin,
    status: 'active',
    conversionCompleted: true,
    ppdbApplicantId: String(applicant.id || ''),
    ppdbRegistrationNumber: nis,
    entryYear: String(applicant.academicYear || ''),
    ...(cleanClassName ? { className: cleanClassName } : {}),
    createdAt: existingUser?.createdAt || now,
    updatedAt: now,
  };

  const membershipDocId = `mem_${tenantId}_${studentUid}`.slice(0, 190);
  const membershipDoc: Record<string, any> = {
    id: membershipDocId,
    tenantId,
    userId: studentUid,
    email,
    name: fullName,
    role: 'student',
    roles: ['student'],
    status: 'active',
    source: 'ppdb_conversion',
    ppdbApplicantId: String(applicant.id || ''),
    createdAt: now,
    updatedAt: now,
  };

  const academicProfileDocId = `sap_${studentUid}`.slice(0, 190);
  const academicProfileDoc: Record<string, any> = {
    id: academicProfileDocId,
    userId: studentUid,
    tenantId,
    fullName,
    nis,
    nisn,
    status: 'active',
    entryYear: String(applicant.academicYear || ''),
    ...(cleanClassName ? { className: cleanClassName } : {}),
    ppdbApplicantId: String(applicant.id || ''),
    updatedAt: now,
  };

  const applicantPatch: Record<string, any> = {
    status: 'ENROLLED',
    reRegistrationStatus: 'COMPLETED',
    publishedAt: applicant.publishedAt || now,
    enrolledBy: applicant.enrolledBy || actorUid,
    convertedStudentUid: studentUid,
    convertedAt: now,
    convertedBy: actorUid,
    ...(cleanClassName ? { assignedClassName: cleanClassName } : {}),
    updatedAt: now,
  };

  return {
    studentUid,
    userDoc,
    membershipDocId,
    membershipDoc,
    academicProfileDocId,
    academicProfileDoc,
    applicantPatch,
  };
}

/**
 * Safety guard ensuring a withdrawal/delete never deletes an account that also
 * carries teacher, staff, admin, or parent roles.
 */
export function canSafelyDeleteUserAccount(userDoc: Record<string, any> | null | undefined): boolean {
  if (!userDoc || typeof userDoc !== 'object') return false;
  const allRoles = [
    userDoc.role,
    ...(Array.isArray(userDoc.roles) ? userDoc.roles : []),
    ...(Array.isArray(userDoc.additionalRoles) ? userDoc.additionalRoles : []),
  ]
    .filter(Boolean)
    .map((r) => String(r).trim().toLowerCase());

  if (allRoles.some((r) => PRIVILEGED_NON_STUDENT_ROLES.has(r))) {
    return false;
  }
  return true;
}

export function buildWithdrawalPlan(input: {
  applicant: Record<string, any>;
  existingUser?: Record<string, any> | null;
  reason: string;
  actorUid: string;
  actorName: string;
  studentDataAction: 'delete' | 'deactivate';
  now?: number;
}) {
  const { applicant, existingUser, actorUid, actorName } = input;
  const now = typeof input.now === 'number' ? input.now : Date.now();
  const cleanReason = String(input.reason || '').trim();

  const targetStudentUid =
    String(applicant.convertedStudentUid || '').trim() ||
    (applicant.createdBy && applicant.createdBy !== 'public_ppdb' && existingUser?.conversionCompleted
      ? String(applicant.createdBy).trim()
      : '');

  let studentAction: 'none' | 'delete' | 'deactivate' = 'none';
  let deactivatedUserPatch: Record<string, any> | null = null;

  if (targetStudentUid && existingUser) {
    if (input.studentDataAction === 'delete' && canSafelyDeleteUserAccount(existingUser)) {
      studentAction = 'delete';
    } else {
      studentAction = 'deactivate';
      const clone: Record<string, any> = { ...existingUser };
      delete clone.className;
      if (canSafelyDeleteUserAccount(existingUser)) {
        clone.role = 'withdrawn_student';
        clone.roles = ['withdrawn_student'];
        clone.status = 'withdrawn';
      }
      clone.conversionCompleted = false;
      clone.withdrawnAt = now;
      clone.withdrawnReason = cleanReason;
      clone.updatedAt = now;
      deactivatedUserPatch = clone;
    }
  } else if (targetStudentUid && input.studentDataAction === 'delete') {
    studentAction = 'delete';
  }

  const hasUnredeemedVoucher = Boolean(applicant.voucherCode) && !applicant.voucherRedeemedAt;
  const applicantPatch: Record<string, any> = {
    ...applicant,
    status: 'WITHDRAWN',
    reRegistrationStatus: 'EXPIRED',
    withdrawnAt: now,
    withdrawnBy: actorName || actorUid,
    withdrawnReason: cleanReason,
    ...(hasUnredeemedVoucher ? { voucherVoidedAt: now } : {}),
    updatedAt: now,
  };

  if (studentAction === 'delete' || studentAction === 'deactivate') {
    delete applicantPatch.convertedStudentUid;
    delete applicantPatch.assignedClassName;
  }

  return {
    targetStudentUid: targetStudentUid || null,
    studentAction,
    deactivatedUserPatch,
    applicantPatch,
    voidedVoucher: hasUnredeemedVoucher,
  };
}
