import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildReplaceSchedulesPlan,
  buildBulkClassNameTargets,
} from './scheduleBatchUtils';

test('buildReplaceSchedulesPlan deletes only matching tenant+year schedules and prepares sanitized new records', () => {
  const existingSchedules = [
    { id: 'old-match-1', tenantId: 'school-a', academicYearId: 'ay-2026', subject: 'MTK' },
    { id: 'old-legacy-null', subject: 'IPA' }, // legacy doc without tenantId/yearId
    { id: 'other-year', tenantId: 'school-a', academicYearId: 'ay-2025', subject: 'IPS' },
    { id: 'other-tenant', tenantId: 'school-b', academicYearId: 'ay-2026', subject: 'BIN' },
    { tenantId: 'school-a', academicYearId: 'ay-2026', subject: 'NO-ID' }, // missing id ignored
  ];

  const newSchedules = [
    {
      id: 'temp-client-id-1',
      source: 'restArea',
      className: 'X-1',
      subject: 'Matematika',
      teacherId: 't1',
      dayIndex: 0,
      periodIndex: 1,
      duration: '2',
    },
    {
      className: 'XI-IPA',
      subject: 'Fisika',
      teacherId: 't2',
      dayIndex: 1,
      periodIndex: 0,
    },
  ];

  const plan = buildReplaceSchedulesPlan({
    existingSchedules,
    newSchedules,
    targetTenantId: 'school-a',
    targetYearId: 'ay-2026',
    targetSemesterId: 'sem-2',
    now: 1700000000000,
  });

  assert.deepEqual(plan.deleteIds, ['old-match-1', 'old-legacy-null']);
  assert.equal(plan.createPayloads.length, 2);

  assert.equal((plan.createPayloads[0] as any).source, undefined);
  assert.equal((plan.createPayloads[0] as any).id, undefined);
  assert.equal(plan.createPayloads[0].duration, 2);
  assert.equal(plan.createPayloads[0].tenantId, 'school-a');
  assert.equal(plan.createPayloads[0].academicYearId, 'ay-2026');
  assert.equal(plan.createPayloads[0].semesterId, 'sem-2');
  assert.equal(plan.createPayloads[0].updatedAt, 1700000000000);

  assert.equal(plan.createPayloads[1].duration, 1);
  assert.equal(plan.createPayloads[1].className, 'XI-IPA');
});

test('buildReplaceSchedulesPlan handles empty newSchedules (Hapus Jadwal) without deleting other tenants', () => {
  const plan = buildReplaceSchedulesPlan({
    existingSchedules: [
      { id: 's1', tenantId: 'school-a', academicYearId: 'ay-2026' },
      { id: 's2', tenantId: 'school-b', academicYearId: 'ay-2026' },
    ],
    newSchedules: [],
    targetTenantId: 'school-a',
    targetYearId: 'ay-2026',
  });

  assert.deepEqual(plan.deleteIds, ['s1']);
  assert.deepEqual(plan.createPayloads, []);
});

test('buildBulkClassNameTargets deduplicates and filters invalid student UIDs', () => {
  assert.deepEqual(
    buildBulkClassNameTargets([' u1 ', 'u2', 'u1', '', '   ', 'u3']),
    ['u1', 'u2', 'u3']
  );
});

test('buildReplaceSchedulesPlan never wipes tenant- or year-scoped schedules when target scope is empty, and sanitizes invalid new entries', () => {
  const plan = buildReplaceSchedulesPlan({
    existingSchedules: [
      { id: 'scoped-a', tenantId: 'school-a', academicYearId: 'ay-2026' },
      { id: 'scoped-b', tenantId: 'school-b', academicYearId: 'ay-2026' },
      { id: 'legacy-unscoped' },
    ],
    newSchedules: [
      null as any,
      { className: 'X-1', subject: 'MTK', duration: 'abc' },
    ],
    targetTenantId: '',
    targetYearId: '',
  });

  assert.deepEqual(plan.deleteIds, ['legacy-unscoped']);
  assert.equal(plan.createPayloads.length, 1);
  assert.equal(plan.createPayloads[0].duration, 1);
});
