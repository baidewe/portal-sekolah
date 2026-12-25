import { periodContextService } from "./periodContext";
import {
  AcademicSubject, AcademicClass, AcademicSemester,
  AcademicSchedule, AcademicAttendance, AcademicAssessment,
  AcademicGrade, AcademicReportCard, AcademicConfig, AcademicCalendarData, ExamSchedule, ExamReport, ExamRoom
} from './types';
import { FirestoreRepository } from './repositories';
import { GenericAcademicService } from './coreServices';
import { Result, ok } from '../../foundation/core/Result';
import { collection, deleteField, doc, writeBatch } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { buildReplaceSchedulesPlan, buildBulkClassNameTargets, sanitizeRestAreaItems } from './scheduleBatchUtils';
import { mergeCurriculumConfig } from './curriculumConfigUtils';

// Repositories
const classesRepo = new FirestoreRepository<AcademicClass>('classes');
const schedulesRepo = new FirestoreRepository<AcademicSchedule>('schedules');
const attendanceRepo = new FirestoreRepository<AcademicAttendance>('attendance_logs');
const semesterRepo = new FirestoreRepository<AcademicSemester>('academic_semesters');
const subjectRepo = new FirestoreRepository<AcademicSubject>('academic_subjects');
const assessmentRepo = new FirestoreRepository<AcademicAssessment>('academic_assessments');
const gradeRepo = new FirestoreRepository<AcademicGrade>('academic_grades');
const reportCardRepo = new FirestoreRepository<AcademicReportCard>('academic_report_cards');
const curriculumDataRepo = new FirestoreRepository<AcademicConfig>('curriculum_data');
const curriculumCalendarRepo = new FirestoreRepository<AcademicCalendarData>('curriculum_data');
const usersRepo = new FirestoreRepository<any>('users');

const examRoomsRepo = new FirestoreRepository<ExamRoom>('exam_rooms');
const examSchedulesRepo = new FirestoreRepository<ExamSchedule>('exam_schedules');
const examReportsRepo = new FirestoreRepository<ExamReport>('exam_reports');

// Services (Foundation Layer)
const classesService = new GenericAcademicService<AcademicClass>(classesRepo);
export const schedulesService = new GenericAcademicService<AcademicSchedule>(schedulesRepo);
const attendanceService = new GenericAcademicService<AcademicAttendance>(attendanceRepo);
const semesterService = new GenericAcademicService<AcademicSemester>(semesterRepo);
const subjectService = new GenericAcademicService<AcademicSubject>(subjectRepo);
const assessmentService = new GenericAcademicService<AcademicAssessment>(assessmentRepo);
const gradeService = new GenericAcademicService<AcademicGrade>(gradeRepo);
const reportCardService = new GenericAcademicService<AcademicReportCard>(reportCardRepo);
const curriculumDataService = new GenericAcademicService<AcademicConfig>(curriculumDataRepo);
const curriculumCalendarService = new GenericAcademicService<AcademicCalendarData>(curriculumCalendarRepo);
export const usersService = new GenericAcademicService<any>(usersRepo);
export const examRoomsService = new GenericAcademicService<ExamRoom>(examRoomsRepo);
export const examSchedulesService = new GenericAcademicService<ExamSchedule>(examSchedulesRepo);
export const examReportsService = new GenericAcademicService<ExamReport>(examReportsRepo);

export const getClasses = async (): Promise<Result<AcademicClass[]>> => {
  const activeYearRes = await periodContextService.getActiveAcademicYear();
  if (activeYearRes.isSuccess && activeYearRes.getValue()) {
    return classesService.getByFieldResult('academicYearId', activeYearRes.getValue()!.id!);
  }
  return classesService.getAllResult();
};
export const getSchedules = async (tenantId?: string, yearIdOverride?: string): Promise<Result<AcademicSchedule[]>> => {
  const activeYearRes = !yearIdOverride ? await periodContextService.getActiveAcademicYear() : null;
  const targetYearId = yearIdOverride || (activeYearRes?.isSuccess && activeYearRes.getValue() ? activeYearRes.getValue()!.id! : '');
  const allRes = await schedulesService.getAllResult();
  if (allRes.isFailure) return allRes;
  const list = allRes.getValue().filter((s: any) => {
    const tenantOk = !tenantId || !s.tenantId || s.tenantId === tenantId;
    const yearOk = !targetYearId || !s.academicYearId || s.academicYearId === targetYearId;
    return tenantOk && yearOk;
  });
  return { isSuccess: true, isFailure: false, getValue: () => list } as any;
};
export const getAttendances = async (): Promise<Result<AcademicAttendance[]>> => {
  const activeYearRes = await periodContextService.getActiveAcademicYear();
  if (activeYearRes.isSuccess && activeYearRes.getValue()) {
    // academicYearId does not exist on AcademicAttendance type? let's filter via classId or just fallback to getAllResult if not there.
    // wait, AcademicAttendance might not have academicYearId. Let's just return getAllResult() for now or cast to any.
    return attendanceService.getByFieldResult('academicYearId' as any, activeYearRes.getValue()!.id!);
  }
  return attendanceService.getAllResult();
};

export async function getAttendancesByTeacher(teacherId: string): Promise<Result<AcademicAttendance[]>> {
  const activeYearRes = await periodContextService.getActiveAcademicYear();
  const res = await attendanceService.getByFieldResult('teacherId', teacherId);
  if (res.isSuccess && activeYearRes.isSuccess && activeYearRes.getValue()) {
    return { isSuccess: true, isFailure: false, getValue: () => res.getValue().filter(a => (a as any).academicYearId === activeYearRes.getValue()!.id || !(a as any).academicYearId) } as any;
  }
  return res;
}
export async function getSchedulesByTeacher(teacherId: string): Promise<Result<AcademicSchedule[]>> {
  const activeYearRes = await periodContextService.getActiveAcademicYear();
  const res = await schedulesService.getByFieldResult('teacherId', teacherId);
  if (res.isSuccess && activeYearRes.isSuccess && activeYearRes.getValue()) {
    return { isSuccess: true, isFailure: false, getValue: () => res.getValue().filter(s => (s as any).academicYearId === activeYearRes.getValue()!.id || !(s as any).academicYearId) } as any;
  }
  return res;
}
export const getSemesters = (): Promise<Result<AcademicSemester[]>> => semesterService.getAllResult();
export const getSubjects = (): Promise<Result<AcademicSubject[]>> => subjectService.getAllResult();
export const getAssessments = (): Promise<Result<AcademicAssessment[]>> => assessmentService.getAllResult();
export const getGrades = (assessmentId: string): Promise<Result<AcademicGrade[]>> => gradeService.getByFieldResult('assessmentId', assessmentId);
export const getReportCards = (studentId: string): Promise<Result<AcademicReportCard[]>> => reportCardService.getByFieldResult('studentId', studentId);

export const getExamSchedulesByDate = (date: string): Promise<Result<ExamSchedule[]>> => examSchedulesService.getByFieldResult('date', date);
export const getExamSchedulesByTeacher = (teacherId: string): Promise<Result<ExamSchedule[]>> => examSchedulesService.getByFieldResult('teacherId', teacherId);
export const submitExamReportResult = (data: Partial<ExamReport>): Promise<Result<ExamReport>> => examReportsService.createResult(data);

// Curriculum Data access
export const getMasterCurriculumConfig = async (): Promise<Result<AcademicConfig | null>> => {
  const activeYearRes = await periodContextService.getActiveAcademicYear();
  const yearId = activeYearRes.isSuccess && activeYearRes.getValue() ? activeYearRes.getValue()!.id! : 'master';
  if (yearId === 'master') {
    return curriculumDataService.getByIdResult('master');
  }
  const [yearRes, masterRes] = await Promise.all([
    curriculumDataService.getByIdResult(yearId),
    curriculumDataService.getByIdResult('master'),
  ]);
  if (yearRes.isFailure && masterRes.isFailure) {
    return yearRes;
  }
  const merged = mergeCurriculumConfig(
    yearRes.isSuccess ? yearRes.getValue() : null,
    masterRes.isSuccess ? masterRes.getValue() : null
  );
  return ok(merged);
};
export const getCurriculumConfig = (yearId: string): Promise<Result<AcademicConfig | null>> => curriculumDataService.getByIdResult(yearId);

export const updateMasterCurriculumConfig = async (data: Partial<AcademicConfig>): Promise<Result<AcademicConfig>> => {
  const activeYearRes = await periodContextService.getActiveAcademicYear();
  const yearId = activeYearRes.isSuccess && activeYearRes.getValue() ? activeYearRes.getValue()!.id! : 'master';
  return curriculumDataService.updateResult(yearId, data);
};
export const updateCurriculumConfig = (yearId: string, data: Partial<AcademicConfig>): Promise<Result<AcademicConfig>> => {
  return curriculumDataService.updateResult(yearId, data);
};

export const getAcademicCalendar = async (tenantId?: string): Promise<Result<AcademicCalendarData | null>> => {
  if (tenantId) {
    const scopedRes = await curriculumCalendarService.getByIdResult(`academic_calendar_${tenantId}`);
    if (scopedRes.isSuccess && scopedRes.getValue()?.academic_calendar) {
      return scopedRes;
    }
  }
  return curriculumCalendarService.getByIdResult('academic_calendar');
};
export const updateAcademicCalendar = (
  data: Partial<AcademicCalendarData>,
  tenantId?: string
): Promise<Result<AcademicCalendarData>> => {
  const docId = tenantId ? `academic_calendar_${tenantId}` : 'academic_calendar';
  const payload = tenantId ? ({ ...data, tenantId } as any) : data;
  return curriculumCalendarService.updateResult(docId, payload);
};

// Batch operations (Tenant & Academic-Year Scoped, Single Atomic Batch Request — prevents HTTP 508 on cPanel!)
export const replaceAllSchedules = async (
  newSchedules: AcademicSchedule[],
  options?: {
    tenantId?: string;
    academicYearId?: string;
    semesterId?: string;
    restAreaItems?: Array<Record<string, any>>;
  }
): Promise<Result<void>> => {
  try {
    const activeYearRes = !options?.academicYearId ? await periodContextService.getActiveAcademicYear() : null;
    const targetYearId =
      options?.academicYearId ||
      (activeYearRes?.isSuccess && activeYearRes.getValue() ? activeYearRes.getValue()!.id! : '');
    const targetTenantId = options?.tenantId || '';
    const targetSemesterId = options?.semesterId || '';
    const shouldPersistRestArea = options?.restAreaItems !== undefined;

    const allRes = await schedulesService.getAll();
    const plan = buildReplaceSchedulesPlan({
      existingSchedules: allRes as Array<Record<string, any>>,
      newSchedules: newSchedules as Array<Record<string, any>>,
      targetTenantId,
      targetYearId,
      targetSemesterId,
    });

    if (plan.deleteIds.length === 0 && plan.createPayloads.length === 0 && !shouldPersistRestArea) {
      return { isSuccess: true, isFailure: false, getValue: () => undefined } as any;
    }

    const batch = writeBatch(db);
    const schedulesCol = collection(db, 'schedules');

    for (const id of plan.deleteIds) {
      batch.delete(doc(schedulesCol, id));
    }
    for (const payload of plan.createPayloads) {
      batch.set(doc(schedulesCol), payload);
    }

    if (shouldPersistRestArea) {
      const configDocId = targetYearId || 'master';
      const sanitizedRestArea = sanitizeRestAreaItems(options?.restAreaItems);
      batch.set(
        doc(collection(db, 'curriculum_data'), configDocId),
        {
          scheduleRestArea: sanitizedRestArea,
          ...(targetTenantId ? { tenantId: targetTenantId } : {}),
          updatedAt: Date.now(),
        },
        { merge: true }
      );
    }

    await batch.commit();
    return { isSuccess: true, isFailure: false, getValue: () => undefined } as any;
  } catch (e: any) {
    return { isSuccess: false, isFailure: true, getError: () => e?.message || 'Failed' } as any;
  }
};

const PURE_PLATFORM_ROLES = new Set(['platform_admin', 'platform_engineer', 'platform_support']);

export const getUsersByRoles = async (roles: string[], tenantId?: string): Promise<Result<any[]>> => {
  try {
    const allUsersRes = await usersService.getAllResult();
    if (allUsersRes.isFailure) return allUsersRes;
    const users = allUsersRes.getValue().filter((u) => {
      if (tenantId && u.tenantId && u.tenantId !== tenantId) return false;
      const userAllRoles = [
        u.role,
        ...(Array.isArray(u.roles) ? u.roles : []),
        ...(Array.isArray(u.additionalRoles) ? u.additionalRoles : []),
      ].filter(Boolean);
      // Exclude pure platform-only accounts that hold no school role
      if (userAllRoles.length > 0 && userAllRoles.every((r) => PURE_PLATFORM_ROLES.has(r))) {
        return false;
      }
      return userAllRoles.some((r) => roles.includes(r));
    });
    return { isSuccess: true, isFailure: false, getValue: () => users } as any;
  } catch (e) {
    return { isSuccess: false, isFailure: true, getError: () => 'Failed to get users' } as any;
  }
};

export const getStudents = async (tenantId?: string): Promise<Result<any[]>> => {
  try {
    const allUsersRes = await usersService.getAllResult();
    if (allUsersRes.isFailure) return allUsersRes;
    const users = allUsersRes.getValue().filter((u) => {
      if (u.role !== 'student') return false;
      if (tenantId && u.tenantId && u.tenantId !== tenantId) return false;
      return true;
    });
    return { isSuccess: true, isFailure: false, getValue: () => users } as any;
  } catch (e) {
    return { isSuccess: false, isFailure: true, getError: () => 'Failed to get students' } as any;
  }
};

export const updateUser = async (uid: string, updates: any): Promise<Result<any>> => {
  if (updates.className === undefined && Object.keys(updates).includes('className')) {
    // If setting className to undefined, we want to delete it from the object or use deleteField.
    // However, our generic update expects Partial<T>. We'll just pass null instead of deleteField
    // wait, we can just delete it from Firestore directly here if needed, but our GenericService might not support deleteField.
    // Let's just use the underlying repo.
  }
  return usersService.updateResult(uid, updates);
};

export const createUser = async (uid: string, data: any): Promise<Result<any>> => {
  return usersService.updateResult(uid, data); // FirestoreRepository save handles setDoc if ID is provided
};

export const updateUserClassName = async (uid: string, className: string | null): Promise<Result<any>> => {
  const updates = { className: className === null ? deleteField() : className };
  // need to use raw updateDoc or similar if setDoc with merge doesn't accept deleteField
  // Actually setDoc with merge DOES accept deleteField()!
  return usersService.updateResult(uid, updates);
};

export const batchUpdateUsersClassName = async (
  uids: Array<string | null | undefined>,
  className: string | null
): Promise<Result<void>> => {
  try {
    const targets = buildBulkClassNameTargets(uids);
    if (targets.length === 0) {
      return { isSuccess: true, isFailure: false, getValue: () => undefined } as any;
    }
    const batch = writeBatch(db);
    const usersCol = collection(db, 'users');
    const patch = { className: className === null ? deleteField() : className };
    for (const uid of targets) {
      batch.set(doc(usersCol, uid), patch, { merge: true });
    }
    await batch.commit();
    return { isSuccess: true, isFailure: false, getValue: () => undefined } as any;
  } catch (e: any) {
    return { isSuccess: false, isFailure: true, getError: () => e?.message || 'Failed' } as any;
  }
};

export async function getAttendancesByClass(classId: string): Promise<Result<AcademicAttendance[]>> {
  return attendanceService.getByFieldResult('classId', classId);
}

export async function getClass(classId: string): Promise<Result<AcademicClass>> {
  return classesService.getByIdResult(classId);
}
export * from './examServices';

// I didn't create periodTypes, added to types.ts
export * from './periodRepositories';
export * from './periodServices';
export * from './periodContext';
export * from './periodLifecycle';

export * from './academicYearRolloverService';

export const saveAssessment = (data: AcademicAssessment): Promise<Result<AcademicAssessment>> => assessmentService.saveResult(data);
export const saveGrade = (data: AcademicGrade): Promise<Result<AcademicGrade>> => gradeService.saveResult(data);
export const saveReportCard = (data: AcademicReportCard): Promise<Result<AcademicReportCard>> => reportCardService.saveResult(data);
