import assert from 'node:assert/strict';
import {
  clearAllCbtCache,
  getCachedPackageById,
  getCachedPackageItems,
  getCachedQuestionsByIds,
  getCachedSessionPackages,
  getCbtCacheStats,
  invalidateCbtCache,
  type CbtCachedPackageItemRow,
  type CbtCachedQuestionRow,
} from './cbtCache';

async function runTests() {
  clearAllCbtCache();

  // 1. Question cache hit + partial miss fetching + tenant isolation
  let dbCalls = 0;
  const fetcher = async (missingIds: string[]): Promise<CbtCachedQuestionRow[]> => {
    dbCalls += 1;
    return missingIds.map((id) => ({
      id,
      item_code: `MAT-${id}`,
      question_type: 'pg',
      cognitive_level: 'MOTS',
      difficulty_level: 'SEDANG',
      stimulus_group_id: null,
      content_json: JSON.stringify({ questionText: `Soal ${id}` }),
      answer_key_json: JSON.stringify({ correctOptionId: 'a' }),
      default_weight: 2,
    }));
  };

  const t0 = 1_000_000;
  const first = await getCachedQuestionsByIds('tenantA', ['q1', 'q2'], fetcher, { ttlMs: 60_000, nowMs: t0 });
  assert.equal(first.size, 2);
  assert.equal(dbCalls, 1, 'First read should hit DB once');

  // Second read within TTL -> 0 DB calls
  const second = await getCachedQuestionsByIds('tenantA', ['q1', 'q2'], fetcher, {
    ttlMs: 60_000,
    nowMs: t0 + 30_000,
  });
  assert.equal(second.size, 2);
  assert.equal(dbCalls, 1, 'Warm cache hit must not query DB');

  // Partial miss (q3 new) -> queries ONLY q3
  let lastMissing: string[] = [];
  const third = await getCachedQuestionsByIds(
    'tenantA',
    ['q1', 'q3'],
    async (missing) => {
      lastMissing = missing;
      return fetcher(missing);
    },
    { ttlMs: 60_000, nowMs: t0 + 35_000 }
  );
  assert.deepEqual(lastMissing, ['q3']);
  assert.equal(third.size, 2);
  assert.equal(dbCalls, 2);

  // Tenant B isolated from Tenant A
  const tenantB = await getCachedQuestionsByIds('tenantB', ['q1'], fetcher, {
    ttlMs: 60_000,
    nowMs: t0 + 35_000,
  });
  assert.equal(tenantB.size, 1);
  assert.equal(dbCalls, 3, 'Different tenant must not share cache keys');

  // 2. Session packages & package items cache + tenant-scoped invalidation
  let pkgCalls = 0;
  const pkgs = await getCachedSessionPackages(
    'tenantA',
    'sess1',
    async () => {
      pkgCalls += 1;
      return [{ id: 'pkgA', package_code: 'A', title: 'Paket A', question_count: 2 } as any];
    },
    { ttlMs: 60_000, nowMs: t0 }
  );
  assert.equal(pkgs.length, 1);
  assert.equal(pkgCalls, 1);

  // PackageById was warm-populated by getCachedSessionPackages!
  let pkgByIdCalls = 0;
  const pkgA = await getCachedPackageById(
    'tenantA',
    'pkgA',
    async () => {
      pkgByIdCalls += 1;
      return null;
    },
    { ttlMs: 60_000, nowMs: t0 + 1000 }
  );
  assert.equal(pkgA?.id, 'pkgA');
  assert.equal(pkgByIdCalls, 0, 'Package lookup by ID should be pre-warmed');

  let piCalls = 0;
  const piRows = await getCachedPackageItems(
    'tenantA',
    'pkgA',
    async (): Promise<CbtCachedPackageItemRow[]> => {
      piCalls += 1;
      return [
        {
          question_id: 'q1',
          weight_override: null,
          order_index: 1,
          question_type: 'pg',
          stimulus_group_id: null,
          content_json: '{}',
          default_weight: 2,
        },
      ];
    },
    { ttlMs: 60_000, nowMs: t0 }
  );
  assert.equal(piRows.length, 1);
  assert.equal(piCalls, 1);

  // Invalidate tenantA only -> tenantB remains warm!
  invalidateCbtCache('tenantA');
  const statsAfterInv = getCbtCacheStats();
  assert.equal(statsAfterInv.sessionPackages, 0);
  assert.equal(statsAfterInv.packageById, 0);
  assert.equal(statsAfterInv.packageItems, 0);
  assert.equal(statsAfterInv.questions, 1, 'Tenant B cached question should stay warm');

  // 3. TTL expiration check
  const expiredRead = await getCachedQuestionsByIds('tenantB', ['q1'], fetcher, {
    ttlMs: 60_000,
    nowMs: t0 + 120_000,
  });
  assert.equal(expiredRead.size, 1);
  assert.equal(dbCalls, 4, 'Expired entry must re-fetch from DB');

  clearAllCbtCache();
  console.log('ALL CBT RAM CACHE TESTS PASSED!');
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
