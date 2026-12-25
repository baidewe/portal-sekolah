import { AcademicConfig, AcademicSemesterMaster, AcademicYear } from '../academic/types';
import { mergeCurriculumConfigChain } from '../academic/curriculumConfigUtils';

export interface RawFirestoreDoc {
  id: string;
  data: Record<string, any>;
}

export interface UsersReadinessSummary {
  teachersCount: number;
  studentsCount: number;
  placedStudentsCount: number;
  parentsCount: number;
}

export interface CurriculumDocsReadinessResult {
  curriculumConfig: AcademicConfig | null;
  calendarEvents: any[];
}

export interface ResolvedReadinessPeriod {
  activeYear: AcademicYear | null;
  planningYear: AcademicYear | null;
  activeSemester: AcademicSemesterMaster | null;
  planningSemester: AcademicSemesterMaster | null;
}

/**
 * Resolves the active Academic Year and Semester consistently with PeriodContext
 * (`Mesin Waktu`): prioritizes explicit `state === 'ACTIVE'` before legacy `isActive`
 * flags (preventing a stale closed year with `isActive: true` from shadowing the real
 * active year), and falls back to any `state === 'ACTIVE'` semester if `academicYearId`
 * differs on legacy records.
 */
export function resolveActivePeriodForReadiness(
  allYears: AcademicYear[],
  allSemesters: AcademicSemesterMaster[],
): ResolvedReadinessPeriod {
  const years = Array.isArray(allYears) ? allYears : [];
  const semesters = Array.isArray(allSemesters) ? allSemesters : [];

  const activeYear =
    years.find((y) => y.state === 'ACTIVE') ||
    years.find((y) => y.isActive && y.state !== 'CLOSED' && y.state !== 'ARCHIVED') ||
    years.find((y) => y.isActive) ||
    null;

  const planningYear = !activeYear
    ? years.find((y) => y.state === 'PLANNING') || null
    : null;

  const targetYearForSem = activeYear || planningYear;

  const activeSemester =
    semesters.find(
      (s) => s.state === 'ACTIVE' && (!activeYear?.id || s.academicYearId === activeYear.id),
    ) ||
    semesters.find((s) => s.state === 'ACTIVE') ||
    semesters.find(
      (s) =>
        s.isActive &&
        s.state !== 'CLOSED' &&
        s.state !== 'ARCHIVED' &&
        (!activeYear?.id || s.academicYearId === activeYear.id),
    ) ||
    semesters.find(
      (s) => s.isActive && s.state !== 'CLOSED' && s.state !== 'ARCHIVED',
    ) ||
    null;

  const planningSemester =
    !activeSemester && targetYearForSem?.id
      ? semesters.find(
          (s) => s.state === 'PLANNING' && s.academicYearId === targetYearForSem.id,
        ) || null
      : null;

  return {
    activeYear,
    planningYear,
    activeSemester,
    planningSemester,
  };
}

function matchesTenant(docData: Record<string, any>, tenantId?: string | null): boolean {
  if (!tenantId) return true;
  if (!docData?.tenantId) return true;
  return String(docData.tenantId) === String(tenantId);
}

/**
 * Computes teachers, students (including how many have a class assigned), and parents counts
 * from a single `users` collection scan so onboarding readiness does not issue 3 separate queries.
 */
export function summarizeUsersForReadiness(
  users: Array<Record<string, any>>,
  tenantId?: string | null,
): UsersReadinessSummary {
  let teachersCount = 0;
  let studentsCount = 0;
  let placedStudentsCount = 0;
  let parentsCount = 0;

  for (const u of users || []) {
    if (!u || !matchesTenant(u, tenantId)) continue;
    const allRoles = new Set<string>(
      [
        u.role,
        ...(Array.isArray(u.roles) ? u.roles : []),
        ...(Array.isArray(u.additionalRoles) ? u.additionalRoles : []),
      ]
        .filter(Boolean)
        .map((r) => String(r).toLowerCase()),
    );

    if (allRoles.has('teacher')) {
      teachersCount++;
    }
    if (String(u.role || '').toLowerCase() === 'student') {
      studentsCount++;
      if (typeof u.className === 'string' && u.className.trim().length > 0) {
        placedStudentsCount++;
      }
    }
    if (allRoles.has('parent')) {
      parentsCount++;
    }
  }

  return {
    teachersCount,
    studentsCount,
    placedStudentsCount,
    parentsCount,
  };
}

/**
 * Resolves the effective curriculum config and academic calendar from a single
 * `curriculum_data` collection scan, merging `activeYearId -> master -> other tenant docs`
 * so partial year docs never hide saved classes, time structure, or teaching loads.
 */
export function resolveCurriculumDocsForReadiness(
  docs: RawFirestoreDoc[],
  activeYearId?: string | null,
  tenantId?: string | null,
): CurriculumDocsReadinessResult {
  const byId = new Map<string, Record<string, any>>();
  for (const d of docs || []) {
    if (!d?.id) continue;
    byId.set(d.id, { ...d.data, id: d.id });
  }

  // 1. Academic calendar: tenant-scoped doc first, then legacy 'academic_calendar'
  const scopedCal = tenantId ? byId.get(`academic_calendar_${tenantId}`) : undefined;
  const legacyCal = byId.get('academic_calendar');
  const calendarEvents: any[] =
    (Array.isArray(scopedCal?.academic_calendar) && scopedCal!.academic_calendar.length > 0
      ? scopedCal!.academic_calendar
      : null) ||
    (Array.isArray(legacyCal?.academic_calendar) ? legacyCal!.academic_calendar : []);

  // 2. Curriculum config candidates in strict priority order:
  //    activeYearId -> master -> other non-calendar docs matching tenant (most recently updated first)
  const candidates: AcademicConfig[] = [];
  const seen = new Set<string>();

  const pushIfPresent = (docId?: string | null) => {
    if (!docId || seen.has(docId) || docId.startsWith('academic_calendar')) return;
    const item = byId.get(docId);
    if (item && matchesTenant(item, tenantId)) {
      candidates.push(item as AcademicConfig);
      seen.add(docId);
    }
  };

  pushIfPresent(activeYearId);
  pushIfPresent('master');

  const others = Array.from(byId.entries())
    .filter(
      ([id, data]) =>
        !seen.has(id) &&
        !id.startsWith('academic_calendar') &&
        matchesTenant(data, tenantId),
    )
    .sort((a, b) => Number(b[1]?.updatedAt || 0) - Number(a[1]?.updatedAt || 0));

  for (const [, data] of others) {
    candidates.push(data as AcademicConfig);
  }

  return {
    curriculumConfig: mergeCurriculumConfigChain(candidates),
    calendarEvents,
  };
}
