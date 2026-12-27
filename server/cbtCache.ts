import type { RowDataPacket } from 'mysql2';

export const DEFAULT_CBT_CACHE_TTL_MS = 60_000;

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

export interface CbtCachedQuestionRow {
  id: string;
  item_code: string;
  question_type: string;
  cognitive_level: string;
  difficulty_level: string | null;
  stimulus_group_id: string | null;
  content_json: any;
  answer_key_json: any;
  default_weight: number;
}

export interface CbtCachedPackageItemRow {
  question_id: string;
  weight_override: number | null;
  order_index: number;
  question_type: string;
  stimulus_group_id: string | null;
  content_json: any;
  default_weight: number;
}

class BoundedTtlMap<T> {
  private readonly store = new Map<string, CacheEntry<T>>();
  private readonly maxEntries: number;

  constructor(maxEntries: number) {
    this.maxEntries = maxEntries;
  }

  get(key: string, nowMs: number = Date.now()): T | undefined {
    const entry = this.store.get(key);
    if (!entry) return undefined;
    if (nowMs >= entry.expiresAt) {
      this.store.delete(key);
      return undefined;
    }
    return entry.value;
  }

  set(key: string, value: T, ttlMs: number = DEFAULT_CBT_CACHE_TTL_MS, nowMs: number = Date.now()): void {
    if (this.store.has(key)) {
      this.store.delete(key);
    } else if (this.store.size >= this.maxEntries) {
      // Evict oldest entry (FIFO) to keep Node.js memory strictly bounded on cPanel
      const oldestKey = this.store.keys().next().value;
      if (oldestKey !== undefined) {
        this.store.delete(oldestKey);
      }
    }
    this.store.set(key, { value, expiresAt: nowMs + ttlMs });
  }

  invalidatePrefix(prefix: string): number {
    let removed = 0;
    for (const key of Array.from(this.store.keys())) {
      if (key.startsWith(prefix)) {
        this.store.delete(key);
        removed += 1;
      }
    }
    return removed;
  }

  clear(): void {
    this.store.clear();
  }

  size(): number {
    return this.store.size;
  }
}

// Strictly static/read-only exam content caches (NEVER student attempts, answers, locks, or dynamic tokens)
const sessionPackagesCache = new BoundedTtlMap<RowDataPacket[]>(300);
const packageByIdCache = new BoundedTtlMap<RowDataPacket | null>(600);
const packageItemsCache = new BoundedTtlMap<CbtCachedPackageItemRow[]>(600);
const questionByIdCache = new BoundedTtlMap<CbtCachedQuestionRow>(3000);

export async function getCachedSessionPackages(
  tenantId: string,
  sessionId: string,
  fetcher: () => Promise<RowDataPacket[]>,
  options?: { ttlMs?: number; nowMs?: number }
): Promise<RowDataPacket[]> {
  const nowMs = options?.nowMs ?? Date.now();
  const ttlMs = options?.ttlMs ?? DEFAULT_CBT_CACHE_TTL_MS;
  const key = `${tenantId}:${sessionId}`;
  const hit = sessionPackagesCache.get(key, nowMs);
  if (hit !== undefined) return hit;

  const rows = await fetcher();
  sessionPackagesCache.set(key, rows, ttlMs, nowMs);
  for (const row of rows) {
    if (row && row.id) {
      packageByIdCache.set(`${tenantId}:${String(row.id)}`, row, ttlMs, nowMs);
    }
  }
  return rows;
}

export async function getCachedPackageById(
  tenantId: string,
  packageId: string,
  fetcher: () => Promise<RowDataPacket | null>,
  options?: { ttlMs?: number; nowMs?: number }
): Promise<RowDataPacket | null> {
  if (!packageId) return null;
  const nowMs = options?.nowMs ?? Date.now();
  const ttlMs = options?.ttlMs ?? DEFAULT_CBT_CACHE_TTL_MS;
  const key = `${tenantId}:${packageId}`;
  const hit = packageByIdCache.get(key, nowMs);
  if (hit !== undefined) return hit;

  const row = await fetcher();
  packageByIdCache.set(key, row, ttlMs, nowMs);
  return row;
}

export async function getCachedPackageItems(
  tenantId: string,
  packageId: string,
  fetcher: () => Promise<CbtCachedPackageItemRow[]>,
  options?: { ttlMs?: number; nowMs?: number }
): Promise<CbtCachedPackageItemRow[]> {
  const nowMs = options?.nowMs ?? Date.now();
  const ttlMs = options?.ttlMs ?? DEFAULT_CBT_CACHE_TTL_MS;
  const key = `${tenantId}:${packageId}`;
  const hit = packageItemsCache.get(key, nowMs);
  if (hit !== undefined) return hit;

  const rows = await fetcher();
  packageItemsCache.set(key, rows, ttlMs, nowMs);
  return rows;
}

export async function getCachedQuestionsByIds(
  tenantId: string,
  questionIds: string[],
  fetcher: (missingIds: string[]) => Promise<CbtCachedQuestionRow[]>,
  options?: { ttlMs?: number; nowMs?: number }
): Promise<Map<string, CbtCachedQuestionRow>> {
  const nowMs = options?.nowMs ?? Date.now();
  const ttlMs = options?.ttlMs ?? DEFAULT_CBT_CACHE_TTL_MS;
  const result = new Map<string, CbtCachedQuestionRow>();
  const missing: string[] = [];
  const seenMissing = new Set<string>();

  for (const rawId of questionIds) {
    const id = String(rawId || '').trim();
    if (!id) continue;
    const hit = questionByIdCache.get(`${tenantId}:${id}`, nowMs);
    if (hit !== undefined) {
      result.set(id, hit);
    } else if (!seenMissing.has(id)) {
      seenMissing.add(id);
      missing.push(id);
    }
  }

  if (missing.length > 0) {
    const fetched = await fetcher(missing);
    for (const row of fetched) {
      if (!row || !row.id) continue;
      const id = String(row.id);
      questionByIdCache.set(`${tenantId}:${id}`, row, ttlMs, nowMs);
      result.set(id, row);
    }
  }

  return result;
}

/**
 * Invalidates all cached CBT packages, package items, and questions for a single tenant.
 * Must be called immediately after any question/package write so teacher edits take effect instantly.
 */
export function invalidateCbtCache(tenantId: string): void {
  const cleanTid = String(tenantId || '').trim();
  if (!cleanTid) return;
  const prefix = `${cleanTid}:`;
  sessionPackagesCache.invalidatePrefix(prefix);
  packageByIdCache.invalidatePrefix(prefix);
  packageItemsCache.invalidatePrefix(prefix);
  questionByIdCache.invalidatePrefix(prefix);
}

export function clearAllCbtCache(): void {
  sessionPackagesCache.clear();
  packageByIdCache.clear();
  packageItemsCache.clear();
  questionByIdCache.clear();
}

export function getCbtCacheStats() {
  return {
    sessionPackages: sessionPackagesCache.size(),
    packageById: packageByIdCache.size(),
    packageItems: packageItemsCache.size(),
    questions: questionByIdCache.size(),
  };
}
