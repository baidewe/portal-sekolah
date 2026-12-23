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
      const {
        source: _ignoredSource,
        id: _ignoredId,
        combinedGroupId: rawGroupId,
        combinedNote: rawNote,
        ...rest
      } = s;
      const parsedDuration = Number(rest.duration);
      const duration = Number.isFinite(parsedDuration) && parsedDuration > 0 ? parsedDuration : 1;
      const cleanGroupId = String(rawGroupId || '').trim();
      const cleanNote = String(rawNote || '').trim();
      return {
        ...rest,
        duration,
        ...(cleanGroupId ? { combinedGroupId: cleanGroupId } : {}),
        ...(cleanGroupId && cleanNote ? { combinedNote: cleanNote } : {}),
        ...(targetTenantId ? { tenantId: targetTenantId } : {}),
        ...(targetYearId ? { academicYearId: targetYearId } : {}),
        ...(targetSemesterId ? { semesterId: targetSemesterId } : {}),
        createdAt: rest.createdAt || now,
        updatedAt: now,
      };
    });

  return { deleteIds, createPayloads };
}

export interface ScheduleRestAreaItem {
  id: string;
  className: string;
  subject: string;
  teacherId: string;
  combinedGroupId?: string;
  combinedNote?: string;
}

function makeLoadMatchKey(className: unknown, subject: unknown, teacherId: unknown): string {
  return `${String(className || '').trim().toLowerCase()}||${String(subject || '').trim().toLowerCase()}||${String(teacherId || '').trim()}`;
}

/**
 * Returns true ONLY when two schedule entries explicitly belong to the same
 * combined-class group (same non-empty combinedGroupId, same teacherId, same
 * subject, and different className). All other overlaps are genuine conflicts.
 */
export function canShareTeacherSlot(
  itemA: Record<string, any> | null | undefined,
  itemB: Record<string, any> | null | undefined
): boolean {
  if (!itemA || !itemB) return false;
  const gA = String(itemA.combinedGroupId || '').trim();
  const gB = String(itemB.combinedGroupId || '').trim();
  if (!gA || gA !== gB) return false;

  const tA = String(itemA.teacherId || '').trim();
  const tB = String(itemB.teacherId || '').trim();
  if (!tA || tA !== tB) return false;

  const sA = String(itemA.subject || '').trim().toLowerCase();
  const sB = String(itemB.subject || '').trim().toLowerCase();
  if (!sA || sA !== sB) return false;

  const cA = String(itemA.className || '').trim().toLowerCase();
  const cB = String(itemB.className || '').trim().toLowerCase();
  if (!cA || !cB || cA === cB) return false;

  return true;
}

/**
 * Removes combinedGroupId & combinedNote from any group that has fewer than
 * 2 distinct classes remaining (e.g. after deleting a class or ungrouping).
 */
export function cleanupOrphanCombinedGroups<T extends Record<string, any>>(loads: T[]): T[] {
  if (!Array.isArray(loads) || loads.length === 0) return [];
  const classesByGroup = new Map<string, Set<string>>();
  for (const l of loads) {
    const gid = String(l?.combinedGroupId || '').trim();
    const cls = String(l?.className || '').trim().toLowerCase();
    if (!gid || !cls) continue;
    if (!classesByGroup.has(gid)) classesByGroup.set(gid, new Set());
    classesByGroup.get(gid)!.add(cls);
  }

  return loads.map((l) => {
    const gid = String(l?.combinedGroupId || '').trim();
    if (!gid) return l;
    const distinctCount = classesByGroup.get(gid)?.size || 0;
    if (distinctCount >= 2) return l;
    const copy = { ...l };
    delete copy.combinedGroupId;
    delete copy.combinedNote;
    return copy;
  });
}

/**
 * Propagates current combinedGroupId & combinedNote metadata from teachingLoads
 * onto loaded schedule items so newly marked combined groups work immediately
 * without requiring a full regenerate.
 */
export function attachCombinedMetadataToSchedules<T extends Record<string, any>>(
  schedules: T[],
  loads: Array<Record<string, any>>
): Array<T & { combinedGroupId?: string; combinedNote?: string }> {
  if (!Array.isArray(schedules) || schedules.length === 0) return [];
  if (!Array.isArray(loads) || loads.length === 0) return schedules;

  const metaByKey = new Map<string, { combinedGroupId: string; combinedNote?: string }>();
  for (const l of loads) {
    if (!l || typeof l !== 'object') continue;
    const gid = String(l.combinedGroupId || '').trim();
    if (!gid) continue;
    const key = makeLoadMatchKey(l.className, l.subject, l.teacherId);
    const note = String(l.combinedNote || '').trim();
    metaByKey.set(key, {
      combinedGroupId: gid,
      ...(note ? { combinedNote: note } : {}),
    });
  }

  return schedules.map((s) => {
    if (!s || typeof s !== 'object') return s;
    const key = makeLoadMatchKey(s.className, s.subject, s.teacherId);
    const meta = metaByKey.get(key);
    if (meta) {
      const next: any = { ...s, combinedGroupId: meta.combinedGroupId };
      if (meta.combinedNote) next.combinedNote = meta.combinedNote;
      else delete next.combinedNote;
      return next;
    }
    if (s.combinedGroupId || s.combinedNote) {
      const next: any = { ...s };
      delete next.combinedGroupId;
      delete next.combinedNote;
      return next;
    }
    return s;
  });
}

/**
 * Sanitizes Rest Area schedule items for persistence (strips transient drag/slot
 * fields, trims text, drops malformed records, and guarantees unique IDs).
 */
export function sanitizeRestAreaItems(
  items: Array<Record<string, any>> | null | undefined
): ScheduleRestAreaItem[] {
  if (!Array.isArray(items) || items.length === 0) return [];
  const seenIds = new Set<string>();
  const clean: ScheduleRestAreaItem[] = [];

  for (let idx = 0; idx < items.length; idx++) {
    const raw = items[idx];
    if (!raw || typeof raw !== 'object') continue;
    const className = String(raw.className || '').trim();
    const subject = String(raw.subject || '').trim();
    const teacherId = String(raw.teacherId || '').trim();
    if (!className || !subject || !teacherId) continue;

    let id = String(raw.id || '').trim();
    if (!id || seenIds.has(id)) {
      let seq = idx;
      do {
        id = `rest-${seq}-${className}-${teacherId}`;
        seq += 1;
      } while (seenIds.has(id));
    }
    seenIds.add(id);
    const combinedGroupId = String(raw.combinedGroupId || '').trim();
    const combinedNote = String(raw.combinedNote || '').trim();
    clean.push({
      id,
      className,
      subject,
      teacherId,
      ...(combinedGroupId ? { combinedGroupId } : {}),
      ...(combinedGroupId && combinedNote ? { combinedNote } : {}),
    });
  }

  return clean;
}

/**
 * Reconciles undistributed Rest Area items from teaching loads, placed schedule
 * slots, and any previously persisted Rest Area items.
 *
 * - Recovers missing blocks for schedules saved before Rest Area persistence existed.
 * - Preserves saved Rest Area item IDs when still unplaced, avoiding ID collisions
 *   with placed schedule documents.
 * - Prunes stale Rest Area entries once placed or removed from teaching loads.
 */
export function reconcileRestAreaItems(input: {
  loads: Array<Record<string, any>>;
  schedule: Array<Record<string, any>>;
  savedRestArea?: Array<Record<string, any>> | null;
}): ScheduleRestAreaItem[] {
  const cleanSaved = sanitizeRestAreaItems(input.savedRestArea);
  const loads = Array.isArray(input.loads) ? input.loads : [];
  const schedule = Array.isArray(input.schedule) ? input.schedule : [];

  if (loads.length === 0) {
    return cleanSaved;
  }

  const usedIds = new Set<string>();
  for (const s of schedule) {
    const sid = String(s?.id || '').trim();
    if (sid) usedIds.add(sid);
  }

  const placedByKey = new Map<string, number>();
  for (const s of schedule) {
    if (!s || typeof s !== 'object') continue;
    const key = makeLoadMatchKey(s.className, s.subject, s.teacherId);
    if (key === '||||') continue;
    placedByKey.set(key, (placedByKey.get(key) || 0) + 1);
  }

  const savedByKey = new Map<string, ScheduleRestAreaItem[]>();
  for (const item of cleanSaved) {
    const key = makeLoadMatchKey(item.className, item.subject, item.teacherId);
    const bucket = savedByKey.get(key) || [];
    bucket.push(item);
    savedByKey.set(key, bucket);
  }

  interface AggregatedLoad {
    key: string;
    loadId: string;
    className: string;
    subject: string;
    teacherId: string;
    requiredHours: number;
    combinedGroupId?: string;
    combinedNote?: string;
  }

  const aggregatedLoads: AggregatedLoad[] = [];
  const loadByKey = new Map<string, AggregatedLoad>();
  for (let idx = 0; idx < loads.length; idx++) {
    const l = loads[idx];
    if (!l || typeof l !== 'object') continue;
    const className = String(l.className || '').trim();
    const subject = String(l.subject || '').trim();
    const teacherId = String(l.teacherId || '').trim();
    const hours = Math.max(0, Math.floor(Number(l.hours) || 0));
    if (!className || !subject || !teacherId || hours <= 0) continue;

    const combinedGroupId = String(l.combinedGroupId || '').trim();
    const combinedNote = String(l.combinedNote || '').trim();
    const key = makeLoadMatchKey(className, subject, teacherId);
    const existing = loadByKey.get(key);
    if (existing) {
      existing.requiredHours += hours;
      if (!existing.combinedGroupId && combinedGroupId) {
        existing.combinedGroupId = combinedGroupId;
        if (combinedNote) existing.combinedNote = combinedNote;
      }
    } else {
      const entry: AggregatedLoad = {
        key,
        loadId: String(l.id || idx).trim() || String(idx),
        className,
        subject,
        teacherId,
        requiredHours: hours,
        ...(combinedGroupId ? { combinedGroupId } : {}),
        ...(combinedGroupId && combinedNote ? { combinedNote } : {}),
      };
      loadByKey.set(key, entry);
      aggregatedLoads.push(entry);
    }
  }

  const allocateId = (preferred: string, fallbackPrefix: string): string => {
    const cleanPref = String(preferred || '').trim();
    if (cleanPref && !usedIds.has(cleanPref)) {
      usedIds.add(cleanPref);
      return cleanPref;
    }
    let counter = 0;
    let candidate = `${fallbackPrefix}-${counter}`;
    while (usedIds.has(candidate)) {
      counter += 1;
      candidate = `${fallbackPrefix}-${counter}`;
    }
    usedIds.add(candidate);
    return candidate;
  };

  const result: ScheduleRestAreaItem[] = [];
  for (const load of aggregatedLoads) {
    const placedCount = placedByKey.get(load.key) || 0;
    const missingCount = Math.max(0, load.requiredHours - placedCount);
    if (missingCount === 0) continue;

    const savedQueue = savedByKey.get(load.key) || [];
    for (let i = 0; i < missingCount; i++) {
      const reused = savedQueue[i];
      const id = allocateId(reused?.id || '', `unplaced-${load.loadId}`);
      result.push({
        id,
        className: load.className,
        subject: load.subject,
        teacherId: load.teacherId,
        ...(load.combinedGroupId ? { combinedGroupId: load.combinedGroupId } : {}),
        ...(load.combinedGroupId && load.combinedNote ? { combinedNote: load.combinedNote } : {}),
      });
    }
  }

  return result;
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
