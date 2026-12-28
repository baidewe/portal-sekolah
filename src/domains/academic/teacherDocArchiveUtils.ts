import type { RppPedagogicalInnovation } from './rppInnovationUtils';

export interface TeacherDocAiSetup {
  format: 'rpm_deep_learning' | 'rpp_ringkas';
  pedagogicalStyle?: 'gasing_bbl_dl' | 'ppa_standard';
  pedagogicalModel:
    | 'pbl'
    | 'pjbl'
    | 'discovery'
    | 'praktikum'
    | 'kolaboratif'
    | 'ctl_stem'
    | 'game_based'
    | 'genre_based';
  classroomMode: 'offline_papan' | 'proyektor_digital' | 'lab_praktik';
  differentiationMode: 'heterogen_3_level' | 'reguler';
  jpCount: number;
  selectedTp?: string;
  linkedPromesTitle?: string;
  linkedPromesJP?: number;
  teacherNotes?: string;
  pedagogicalInnovation?: RppPedagogicalInnovation;
  modelUsed?: string;
}

export type TeacherDocSourceType = 'ai_structured' | 'ai_lkpd_synced' | 'ai_draft' | 'upload' | 'link';
export type TeacherDocArchiveViewScope = 'active' | 'archive' | 'all';

export interface TeacherDocRecord {
  id: string;
  tenantId?: string;
  teacherId?: string;
  pertemuan?: string;
  pertemuanAkhir?: string;
  jenis?: string;
  judul?: string;
  link?: string;
  fileName?: string;
  fileUrl?: string;
  className?: string;
  subject?: string;
  academicYearId?: string;
  academicYearName?: string;
  semesterId?: string;
  semesterKey?: 'ganjil' | 'genap';
  semesterName?: string;
  sourceType?: TeacherDocSourceType;
  aiSetup?: TeacherDocAiSetup;
  structuredRpp?: Record<string, any> | null;
  structuredLkpd?: Record<string, any> | null;
  linkedRppDocId?: string;
  clonedFromDocId?: string;
  clonedFromAcademicYearName?: string;
  updatedAt?: number;
  createdAt?: number;
}

/**
 * Returns true if the document should be shown as part of the currently active/viewing academic year.
 * Legacy documents uploaded prior to year-stamping (without `academicYearId`) stay visible in active view
 * for 100% backward compatibility.
 */
export function isDocInActiveAcademicYear(
  doc: Pick<TeacherDocRecord, 'academicYearId'>,
  activeYearId?: string | null,
): boolean {
  if (!activeYearId) return true;
  if (!doc.academicYearId) return true;
  return String(doc.academicYearId) === String(activeYearId);
}

/**
 * Returns true if the document belongs to a previous/different academic year archive.
 */
export function isDocArchivedFromOtherYear(
  doc: Pick<TeacherDocRecord, 'academicYearId'>,
  activeYearId?: string | null,
): boolean {
  if (!activeYearId || !doc.academicYearId) return false;
  return String(doc.academicYearId) !== String(activeYearId);
}

/**
 * Filters teacher documents by archive scope ('active' | 'archive' | 'all'),
 * optional specific archived academicYearId, and optional className.
 */
export function filterTeacherDocsByArchiveScope<T extends TeacherDocRecord>(
  docs: T[],
  options: {
    scope: TeacherDocArchiveViewScope;
    activeYearId?: string | null;
    archiveYearFilter?: string;
    classFilter?: string;
  },
): T[] {
  const { scope, activeYearId, archiveYearFilter, classFilter } = options;
  return (docs || []).filter((d) => {
    if (classFilter && d.className !== classFilter) return false;
    if (scope === 'active') {
      return isDocInActiveAcademicYear(d, activeYearId);
    }
    if (scope === 'archive') {
      if (!isDocArchivedFromOtherYear(d, activeYearId)) return false;
      if (archiveYearFilter && String(d.academicYearId || '') !== archiveYearFilter) {
        return false;
      }
      return true;
    }
    // 'all'
    if (archiveYearFilter && String(d.academicYearId || '') !== archiveYearFilter) {
      return false;
    }
    return true;
  });
}

/**
 * Extracts distinct archived academic year options (excluding the active year),
 * sorted most recent first.
 */
export function extractArchivedYearOptions(
  docs: TeacherDocRecord[],
  activeYearId?: string | null,
): Array<{ yearId: string; yearName: string; count: number }> {
  const map = new Map<string, { yearId: string; yearName: string; count: number; latestTs: number }>();
  for (const d of docs || []) {
    if (!isDocArchivedFromOtherYear(d, activeYearId)) continue;
    const yId = String(d.academicYearId || '');
    const yName = String(d.academicYearName || yId);
    const ts = Number(d.updatedAt || d.createdAt || 0);
    const existing = map.get(yId);
    if (existing) {
      existing.count += 1;
      if (ts > existing.latestTs) existing.latestTs = ts;
    } else {
      map.set(yId, { yearId: yId, yearName: yName, count: 1, latestTs: ts });
    }
  }
  return Array.from(map.values())
    .sort((a, b) => b.latestTs - a.latestTs || b.yearName.localeCompare(a.yearName))
    .map(({ yearId, yearName, count }) => ({ yearId, yearName, count }));
}

/**
 * Deep-clones a saved Structured RPP JSON for reuse in a new academic year/semester,
 * updating identity year/semester/class/subject without mutating the archived copy.
 */
export function prepareStructuredRppForNewYear<T extends Record<string, any>>(
  sourceRpp: T,
  params: {
    academicYearName?: string;
    semesterName?: string;
    className?: string;
    subject?: string;
  },
): T {
  const cloned = JSON.parse(JSON.stringify(sourceRpp || {})) as Record<string, any>;
  if (!cloned.identitas || typeof cloned.identitas !== 'object') {
    cloned.identitas = {};
  }
  if (params.academicYearName) {
    cloned.identitas.tahunPelajaran = params.academicYearName;
    cloned.identitas.tahunAjaran = params.academicYearName;
  }
  if (params.semesterName) {
    cloned.identitas.semester = params.semesterName;
  }
  if (params.className) {
    cloned.identitas.kelas = params.className;
  }
  if (params.subject) {
    cloned.identitas.mataPelajaran = params.subject;
  }
  return cloned as T;
}

/**
 * Builds a zero-disk-duplication clone of an archived uploaded/linked document
 * into the currently active academic year & semester.
 */
export function buildClonedDocForActiveYear(
  sourceDoc: TeacherDocRecord,
  params: {
    newId: string;
    targetYearId?: string;
    targetYearName?: string;
    targetSemesterId?: string;
    targetSemesterKey?: 'ganjil' | 'genap';
    targetSemesterName?: string;
    nowMs?: number;
  },
): TeacherDocRecord {
  const now = params.nowMs ?? Date.now();
  const nextStructured = sourceDoc.structuredRpp
    ? prepareStructuredRppForNewYear(sourceDoc.structuredRpp, {
        academicYearName: params.targetYearName,
        semesterName: params.targetSemesterName,
      })
    : undefined;

  return {
    ...sourceDoc,
    id: params.newId,
    academicYearId: params.targetYearId || '',
    academicYearName: params.targetYearName || '',
    semesterId: params.targetSemesterId || '',
    semesterKey: params.targetSemesterKey,
    semesterName: params.targetSemesterName || '',
    structuredRpp: nextStructured,
    clonedFromDocId: sourceDoc.id,
    clonedFromAcademicYearName: sourceDoc.academicYearName || 'Arsip Sebelumnya',
    createdAt: now,
    updatedAt: now,
  };
}
