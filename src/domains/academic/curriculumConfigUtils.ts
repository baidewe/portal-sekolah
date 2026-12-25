import { AcademicConfig } from './types';

const NON_EMPTY_ARRAY_FALLBACK_KEYS = new Set(['classes', 'teachingLoads']);
const NON_EMPTY_STRING_KEYS = new Set(['startTime', 'fridayStartTime']);

/**
 * Merges a primary year-scoped curriculum config (`curriculum_data/<activeYearId>`)
 * with a fallback legacy/master config (`curriculum_data/master`).
 *
 * Partial year documents (e.g. created when saving `scheduleRestArea` via schedule batch)
 * must inherit missing `startTime`, `periodDuration`, `daysPerWeek`, `classes`, and
 * `teachingLoads` from `master`, while preserving explicit year-scoped overrides
 * (including an explicit empty `scheduleRestArea: []`).
 */
export function mergeCurriculumConfig(
  primary?: AcademicConfig | null,
  fallback?: AcademicConfig | null,
): AcademicConfig | null {
  if (!primary && !fallback) return null;
  if (!primary) return { ...fallback! };
  if (!fallback) return { ...primary };

  const merged: Record<string, any> = { ...fallback };

  for (const [key, value] of Object.entries(primary)) {
    if (value === undefined || value === null) {
      continue;
    }

    if (NON_EMPTY_STRING_KEYS.has(key) && typeof value === 'string' && value.trim() === '') {
      continue;
    }

    if (NON_EMPTY_ARRAY_FALLBACK_KEYS.has(key)) {
      if (Array.isArray(value)) {
        const fallbackArr = (fallback as Record<string, any>)[key];
        if (value.length > 0 || !Array.isArray(fallbackArr) || fallbackArr.length === 0) {
          merged[key] = value;
        }
      }
      continue;
    }

    merged[key] = value;
  }

  // Keep primary scheduleRestArea authoritative when explicitly present (even if empty [])
  if (Array.isArray(primary.scheduleRestArea)) {
    merged.scheduleRestArea = primary.scheduleRestArea;
  }

  return merged as AcademicConfig;
}

/**
 * Merges a priority-ordered list of curriculum configs (highest priority first).
 */
export function mergeCurriculumConfigChain(
  configs: Array<AcademicConfig | null | undefined>,
): AcademicConfig | null {
  return configs.reduce<AcademicConfig | null>(
    (acc, next) => mergeCurriculumConfig(acc, next),
    null,
  );
}

/**
 * Checks whether the school's time structure (Struktur Hari & Jam Pelajaran)
 * has been configured in the resolved curriculum config.
 */
export function hasTimeStructureConfigured(config?: AcademicConfig | null): boolean {
  if (!config) return false;
  return Boolean(
    (typeof config.startTime === 'string' && config.startTime.trim().length > 0) ||
      (typeof config.fridayStartTime === 'string' && config.fridayStartTime.trim().length > 0) ||
      Number(config.periodDuration) > 0 ||
      Number(config.daysPerWeek) > 0,
  );
}
