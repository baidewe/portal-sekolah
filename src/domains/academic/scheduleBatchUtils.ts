export interface ReplaceSchedulesPlanInput {
  existingSchedules: Array<Record<string, any>>;
  newSchedules: Array<Record<string, any>>;
  targetTenantId?: string;
  targetYearId?: string;
  targetSemesterId?: string;
  now?: number;
}

export interface ReplaceSchedulesPlan {
  deleteIds: string[];
  createPayloads: Array<Record<string, any>>;
}

/**
 * Computes tenant- and academic-year-scoped schedule deletions and sanitized
 * schedule insert payloads for an atomic single-request batch replacement.
 */
export function buildReplaceSchedulesPlan(input: ReplaceSchedulesPlanInput): ReplaceSchedulesPlan {
  const targetTenantId = String(input.targetTenantId || '').trim();
  const targetYearId = String(input.targetYearId || '').trim();
  const targetSemesterId = String(input.targetSemesterId || '').trim();
  const now = typeof input.now === 'number' && Number.isFinite(input.now) ? input.now : Date.now();

  const deleteIds: string[] = [];
  const seenDeleteIds = new Set<string>();
  for (const doc of input.existingSchedules || []) {
    if (!doc || typeof doc !== 'object') continue;
    const id = String(doc.id || '').trim();
    if (!id || seenDeleteIds.has(id)) continue;
    const tenantMatch = targetTenantId
      ? !doc.tenantId || doc.tenantId === targetTenantId
      : !doc.tenantId;
    const yearMatch = targetYearId
      ? !doc.academicYearId || doc.academicYearId === targetYearId
      : !doc.academicYearId;
    if (tenantMatch && yearMatch) {
      seenDeleteIds.add(id);
      deleteIds.push(id);
    }
  }

  const createPayloads: Array<Record<string, any>> = (input.newSchedules || [])
    .filter((s): s is Record<string, any> => Boolean(s) && typeof s === 'object')
    .map((s) => {
      const { source: _ignoredSource, id: _ignoredId, ...rest } = s;
      const parsedDuration = Number(rest.duration);
      const duration = Number.isFinite(parsedDuration) && parsedDuration > 0 ? parsedDuration : 1;
      return {
        ...rest,
        duration,
        ...(targetTenantId ? { tenantId: targetTenantId } : {}),
        ...(targetYearId ? { academicYearId: targetYearId } : {}),
        ...(targetSemesterId ? { semesterId: targetSemesterId } : {}),
        createdAt: rest.createdAt || now,
        updatedAt: now,
      };
    });

  return { deleteIds, createPayloads };
}

/**
 * Deduplicates and trims user IDs for single-request bulk className updates.
 */
export function buildBulkClassNameTargets(uids: Array<string | null | undefined>): string[] {
  const seen = new Set<string>();
  const clean: string[] = [];
  for (const raw of uids || []) {
    const uid = String(raw || '').trim();
    if (!uid || seen.has(uid)) continue;
    seen.add(uid);
    clean.push(uid);
  }
  return clean;
}
