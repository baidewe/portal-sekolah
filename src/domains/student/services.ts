import { ok, fail, Result } from '../../foundation/core/Result';
import { collection, query, where, getDocs, doc, getDoc, setDoc, addDoc, updateDoc, deleteDoc } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import {
  StudentAcademicProfile, StudentEnrollment, StudentGuardian,
  StudentHealth, StudentAchievement, StudentViolation,
  StudentDocument, StudentExtracurricular, StudentPortfolio
} from './types';
import { FirestoreRepository } from './repositories';
import { GenericStudentService } from './coreServices';
import { ErrorCodes, AppError } from '../../foundation/shared/ErrorCatalog';
import { virtualDatabase } from '../../foundation/sandbox/VirtualDatabase';

// Repositories
const academicProfileRepo = new FirestoreRepository<StudentAcademicProfile>('student_academic_profiles');
const guardianProfileRepo = new FirestoreRepository<StudentGuardian>('student_guardians');
const healthProfileRepo = new FirestoreRepository<StudentHealth>('student_health');
const enrollmentsRepo = new FirestoreRepository<StudentEnrollment>('student_enrollments');
const achievementsRepo = new FirestoreRepository<StudentAchievement>('student_achievements');
const violationsRepo = new FirestoreRepository<StudentViolation>('student_violations');
const documentsRepo = new FirestoreRepository<StudentDocument>('student_documents');
const extracurricularsRepo = new FirestoreRepository<StudentExtracurricular>('student_extracurriculars');
const portfoliosRepo = new FirestoreRepository<StudentPortfolio>('student_portfolios');

// Services (Foundation Layer)
const academicProfileService = new GenericStudentService<StudentAcademicProfile>(academicProfileRepo);
const guardianProfileService = new GenericStudentService<StudentGuardian>(guardianProfileRepo);
const healthProfileService = new GenericStudentService<StudentHealth>(healthProfileRepo);
const enrollmentsService = new GenericStudentService<StudentEnrollment>(enrollmentsRepo);
const achievementsService = new GenericStudentService<StudentAchievement>(achievementsRepo);
const violationsService = new GenericStudentService<StudentViolation>(violationsRepo);
const documentsService = new GenericStudentService<StudentDocument>(documentsRepo);
const extracurricularsService = new GenericStudentService<StudentExtracurricular>(extracurricularsRepo);
const portfoliosService = new GenericStudentService<StudentPortfolio>(portfoliosRepo);

// ============================================================================
// Core Profiles (Compatibility Layer)
// ============================================================================

export async function getAcademicProfile(userId: string): Promise<Result<StudentAcademicProfile>> {
  const res = await academicProfileService.getByFieldResult('userId', userId);
  if (res.isFailure) return fail(res.getError());
  const data = res.getValue();
  return data.length > 0 ? ok(data[0]) : fail(ErrorCodes.NOT_FOUND);
}

export async function upsertAcademicProfile(userId: string, data: Partial<StudentAcademicProfile>): Promise<Result<StudentAcademicProfile>> {
  const existingRes = await getAcademicProfile(userId);
  if (existingRes.isSuccess) {
    const existing = existingRes.getValue();
    return academicProfileService.updateResult(existing.id!, { ...data, updatedAt: Date.now() });
  } else {
    return academicProfileService.createResult({ ...data, userId, updatedAt: Date.now() });
  }
}

export async function getGuardianProfile(userId: string): Promise<Result<StudentGuardian>> {
  const res = await guardianProfileService.getByFieldResult('userId', userId);
  if (res.isFailure) return fail(res.getError());
  const data = res.getValue();
  return data.length > 0 ? ok(data[0]) : fail(ErrorCodes.NOT_FOUND);
}

export async function upsertGuardianProfile(userId: string, data: Partial<StudentGuardian>): Promise<Result<StudentGuardian>> {
  const existingRes = await getGuardianProfile(userId);
  if (existingRes.isSuccess) {
    const existing = existingRes.getValue();
    return guardianProfileService.updateResult(existing.id!, { ...data, updatedAt: Date.now() });
  } else {
    return guardianProfileService.createResult({ ...data, userId, updatedAt: Date.now() });
  }
}

export async function getHealthProfile(userId: string): Promise<Result<StudentHealth>> {
  const res = await healthProfileService.getByFieldResult('userId', userId);
  if (res.isFailure) return fail(res.getError());
  const data = res.getValue();
  return data.length > 0 ? ok(data[0]) : fail(ErrorCodes.NOT_FOUND);
}

export async function upsertHealthProfile(userId: string, data: Partial<StudentHealth>): Promise<Result<StudentHealth>> {
  const existingRes = await getHealthProfile(userId);
  if (existingRes.isSuccess) {
    const existing = existingRes.getValue();
    return healthProfileService.updateResult(existing.id!, { ...data, updatedAt: Date.now() });
  } else {
    return healthProfileService.createResult({ ...data, userId, updatedAt: Date.now() });
  }
}

// ============================================================================
// Multi-record Collections (Compatibility Layer)
// ============================================================================

export const getEnrollments = async (userId: string): Promise<Result<StudentEnrollment[]>> => {
  return enrollmentsService.getByFieldResult('userId', userId);
};
export const getAchievements = async (userId: string): Promise<Result<StudentAchievement[]>> => {
  return achievementsService.getByFieldResult('userId', userId);
};
export const getViolations = async (userId: string): Promise<Result<StudentViolation[]>> => {
  return violationsService.getByFieldResult('userId', userId);
};
export const getDocuments = async (userId: string): Promise<Result<StudentDocument[]>> => {
  return documentsService.getByFieldResult('userId', userId);
};
export const getExtracurriculars = async (userId: string): Promise<Result<StudentExtracurricular[]>> => {
  return extracurricularsService.getByFieldResult('userId', userId);
};
export const getPortfolios = async (userId: string): Promise<Result<StudentPortfolio[]>> => {
  return portfoliosService.getByFieldResult('userId', userId);
};

// Cross-domain Finance Facade for Student UI
export const getStudentPayments = async (studentId: string) => {
  const { getPaymentsByStudentResult } = await import('../finance/services');
  return getPaymentsByStudentResult(studentId);
};

export const getStudentBillingEvents = async () => {
  const { getBillingEventsResult } = await import('../finance/services');
  return getBillingEventsResult();
};

export const createStudentPayment = async (paymentData: any) => {
  const { createPaymentResult } = await import('../finance/services');
  return createPaymentResult(paymentData);
};

export const deleteStudentPayment = async (paymentId: string) => {
  const { deletePaymentResult } = await import('../finance/services');
  return deletePaymentResult(paymentId);
};

export const updateStudentProfile = async (studentId: string, updates: any) => {
  const { usersService } = await import('../academic/services');
  return usersService.updateResult(studentId, updates);
};

export const getStudentClasses = async () => {
  const { getClasses } = await import('../academic/services');
  return getClasses();
};

export const getStudentSchedulesByClass = async (classId: string) => {
  const { schedulesService } = await import('../academic/services');
  return schedulesService.getByFieldResult('classId', classId);
};

export const getGlobalSettings = async () => {
  const { FirestoreRepository } = await import('./repositories');
  const settingsRepo = new FirestoreRepository<any>('settings');
  try {
    const data = await settingsRepo.findById('global');
    return { isSuccess: true, isFailure: false, getValue: () => data } as any;
  } catch (e) {
    return { isSuccess: false, isFailure: true, getError: () => "Failed" } as any;
  }
};

export const getStudentsByClassIdResult = async (classId: string) => {
  try {
    if (virtualDatabase.isActive()) {
      const items = await virtualDatabase.getDocs('users', item => item.role === 'student' && item.classId === classId);
      return ok(items.map(d => ({ id: d.id, ...d })));
    }
    const q = query(collection(db, 'users'), where('role', '==', 'student'), where('classId', '==', classId));
    const snap = await getDocs(q);
    return ok(snap.docs.map(d => ({ id: d.id, ...d.data() })));
  } catch (e: any) {
    return fail(ErrorCodes.DATABASE_ERROR);
  }
};

export interface ParentLinkCodeInfo {
  code: string;
  expiresAt: number;
  ttlMs: number;
  tenantId: string;
}

export interface ConnectedParentConnection {
  id: string;
  parentId: string;
  name: string;
  email: string;
  phone: string;
  relationRole: string;
  linkedAt: number | null;
}

export async function generateParentLinkCodeApi(
  tenantId?: string,
  force = false
): Promise<Result<ParentLinkCodeInfo>> {
  try {
    const res = await fetch('/api/parent-link/student/generate', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tenantId: tenantId || '', force }),
    });
    const json = await res.json().catch(() => null);
    if (!res.ok || !json?.success || !json?.code) {
      return fail(json?.error || 'Gagal membuat kode koneksi orang tua.');
    }
    return ok({
      code: String(json.code),
      expiresAt: Number(json.expiresAt || 0),
      ttlMs: Number(json.ttlMs || 0),
      tenantId: String(json.tenantId || tenantId || ''),
    });
  } catch (e: any) {
    return fail(e?.message || 'Gagal menghubungi server.');
  }
}

export async function getStudentParentConnectionsApi(
  tenantId?: string
): Promise<Result<ConnectedParentConnection[]>> {
  try {
    const qs = tenantId ? `?tenantId=${encodeURIComponent(tenantId)}` : '';
    const res = await fetch(`/api/parent-link/student/connections${qs}`, {
      method: 'GET',
      credentials: 'include',
    });
    const json = await res.json().catch(() => null);
    if (!res.ok || !json?.success) {
      return fail(json?.error || 'Gagal memuat daftar orang tua terhubung.');
    }
    return ok(Array.isArray(json.connections) ? json.connections : []);
  } catch (e: any) {
    return fail(e?.message || 'Gagal menghubungi server.');
  }
}

export async function revokeParentConnectionApi(
  relationId: string,
  tenantId?: string
): Promise<Result<void>> {
  try {
    const qs = tenantId ? `?tenantId=${encodeURIComponent(tenantId)}` : '';
    const res = await fetch(`/api/parent-link/student/connections/${encodeURIComponent(relationId)}${qs}`, {
      method: 'DELETE',
      credentials: 'include',
    });
    const json = await res.json().catch(() => null);
    if (!res.ok || !json?.success) {
      return fail(json?.error || 'Gagal memutus koneksi orang tua.');
    }
    return ok(undefined);
  } catch (e: any) {
    return fail(e?.message || 'Gagal menghubungi server.');
  }
}

export async function redeemParentLinkCodeApi(
  code: string,
  tenantId?: string
): Promise<Result<{ studentId: string; studentName: string; relationId: string }>> {
  try {
    const res = await fetch('/api/parent-link/redeem', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code, tenantId: tenantId || '' }),
    });
    const json = await res.json().catch(() => null);
    if (!res.ok || !json?.success) {
      return fail(json?.error || 'Gagal menautkan akun siswa.');
    }
    return ok({
      studentId: String(json.studentId || ''),
      studentName: String(json.studentName || 'Siswa'),
      relationId: String(json.relationId || ''),
    });
  } catch (e: any) {
    return fail(e?.message || 'Gagal menghubungi server.');
  }
}

export async function linkParentByStudentIdentityApi(params: {
  nisn: string;
  birthDate: string;
  parentPhone?: string;
  tenantId?: string;
}): Promise<Result<{ studentId: string; studentName: string; relationId: string }>> {
  try {
    const res = await fetch('/api/parent-link/link-by-identity', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        nisn: params.nisn,
        birthDate: params.birthDate,
        parentPhone: params.parentPhone || '',
        tenantId: params.tenantId || '',
      }),
    });
    const json = await res.json().catch(() => null);
    if (!res.ok || !json?.success) {
      return fail(json?.error || 'Gagal memverifikasi data siswa.');
    }
    return ok({
      studentId: String(json.studentId || ''),
      studentName: String(json.studentName || 'Siswa'),
      relationId: String(json.relationId || ''),
    });
  } catch (e: any) {
    return fail(e?.message || 'Gagal menghubungi server.');
  }
}

export async function getConnectedParents(_waParentNumber: string): Promise<any[]> {
  const res = await getStudentParentConnectionsApi();
  return res.isSuccess ? res.getValue() : [];
}

export async function getOrGenerateParentLinkCode(_studentId: string): Promise<string | null> {
  const res = await generateParentLinkCodeApi(undefined, false);
  return res.isSuccess ? res.getValue().code : null;
}

export async function getStudentIdByLinkCode(code: string): Promise<Result<string>> {
  const res = await redeemParentLinkCodeApi(code);
  if (res.isFailure) return fail(res.getError());
  return ok(res.getValue().studentId);
}

export async function getStudentFallbackName(studentId: string): Promise<string> {
  try {
    if (virtualDatabase.isActive()) {
      const data = await virtualDatabase.getDoc('users', studentId);
      if (data) return data.name || data.displayName || 'Siswa';
    } else {
      const userSnap = await getDoc(doc(db, 'users', studentId));
      if (userSnap.exists()) {
        const data = userSnap.data();
        return data.name || data.displayName || 'Siswa';
      }
    }
  } catch (e) {
    console.error("Failed to fetch user fallback", e);
  }
  return 'Nama Siswa';
}
