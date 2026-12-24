import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildReplaceSchedulesPlan,
  buildBulkClassNameTargets,
  sanitizeRestAreaItems,
  reconcileRestAreaItems,
  canShareTeacherSlot,
  cleanupOrphanCombinedGroups,
  attachCombinedMetadataToSchedules,
  sortSchoolClassNames,
  sortRestAreaItems,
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

test('sanitizeRestAreaItems strips transient drag/slot fields, trims values, drops invalid items, and deduplicates IDs', () => {
  const result = sanitizeRestAreaItems([
    null as any,
    { id: 'r1', className: ' XI-IPA ', subject: ' Fisika ', teacherId: ' t1 ', source: 'restArea', dayIndex: 2, periodIndex: 3 },
    { id: 'r1', className: 'XI-IPA', subject: 'Fisika', teacherId: 't1' }, // duplicate id
    { className: 'X', subject: 'Biologi', teacherId: 't2' }, // missing id
    { id: 'bad', className: '', subject: 'Kimia', teacherId: 't3' }, // invalid missing className
  ]);

  assert.equal(result.length, 3);
  assert.deepEqual(result[0], { id: 'r1', className: 'XI-IPA', subject: 'Fisika', teacherId: 't1' });
  assert.notEqual(result[1].id, 'r1');
  assert.equal(result[1].className, 'XI-IPA');
  assert.ok(result[2].id.length > 0);
  assert.equal((result[0] as any).source, undefined);
  assert.equal((result[0] as any).dayIndex, undefined);
});

test('reconcileRestAreaItems recovers unplaced subjects for already-saved schedules when savedRestArea is missing', () => {
  const loads = [
    { id: 'l1', className: 'XI-IPA', subject: 'Matematika', teacherId: 't1', hours: 4 },
    { id: 'l2', className: 'XII-IPS', subject: 'Ekonomi', teacherId: 't2', hours: 2 },
  ];
  const schedule = [
    { id: 's1', className: 'XI-IPA', subject: 'Matematika', teacherId: 't1', dayIndex: 0, periodIndex: 0 },
    { id: 's2', className: 'XI-IPA', subject: 'Matematika', teacherId: 't1', dayIndex: 0, periodIndex: 1 },
    { id: 's3', className: 'XII-IPS', subject: 'Ekonomi', teacherId: 't2', dayIndex: 1, periodIndex: 0 },
    { id: 's4', className: 'XII-IPS', subject: 'Ekonomi', teacherId: 't2', dayIndex: 1, periodIndex: 1 },
  ];

  const restArea = reconcileRestAreaItems({ loads, schedule, savedRestArea: undefined });
  assert.equal(restArea.length, 2);
  assert.equal(restArea[0].className, 'XI-IPA');
  assert.equal(restArea[0].subject, 'Matematika');
  assert.equal(restArea[0].teacherId, 't1');
  assert.notEqual(restArea[0].id, restArea[1].id);
});

test('reconcileRestAreaItems preserves savedRestArea items, avoids ID collisions with schedule, and prunes items once placed or reduced', () => {
  const loads = [
    { id: 'l1', className: 'X', subject: 'PAI', teacherId: 't1', hours: 3 },
    { id: 'l2', className: 'X', subject: 'PKN', teacherId: 't2', hours: 2 },
  ];
  const schedule = [
    { id: 'collide-id', className: 'X', subject: 'PAI', teacherId: 't1', dayIndex: 0, periodIndex: 0 },
    { id: 's2', className: 'X', subject: 'PKN', teacherId: 't2', dayIndex: 0, periodIndex: 1 },
    { id: 's3', className: 'X', subject: 'PKN', teacherId: 't2', dayIndex: 0, periodIndex: 2 },
  ];
  const savedRestArea = [
    { id: 'collide-id', className: 'X', subject: 'PAI', teacherId: 't1' },
    { id: 'saved-2', className: 'X', subject: 'PAI', teacherId: 't1' },
    { id: 'stale-pkn', className: 'X', subject: 'PKN', teacherId: 't2' }, // already fully placed
    { id: 'deleted-load', className: 'X', subject: 'Sejarah', teacherId: 't9' }, // load removed
  ];

  const restArea = reconcileRestAreaItems({ loads, schedule, savedRestArea });
  assert.equal(restArea.length, 2);
  assert.ok(restArea.every((r) => r.subject === 'PAI' && r.className === 'X' && r.teacherId === 't1'));
  assert.ok(restArea.every((r) => r.id !== 'collide-id'));
  assert.ok(restArea.some((r) => r.id === 'saved-2'));
});

test('reconcileRestAreaItems aggregates duplicate teachingLoad entries without double-counting placed slots', () => {
  const loads = [
    { id: 'l1', className: 'XI-IPA', subject: 'Bahasa Indonesia', teacherId: 't1', hours: 2 },
    { id: 'l2', className: 'XI-IPA', subject: ' bahasa indonesia ', teacherId: 't1', hours: 2 },
  ];
  const schedule = [
    { id: 's1', className: 'XI-IPA', subject: 'Bahasa Indonesia', teacherId: 't1', dayIndex: 0, periodIndex: 0 },
    { id: 's2', className: 'XI-IPA', subject: 'Bahasa Indonesia', teacherId: 't1', dayIndex: 0, periodIndex: 1 },
  ];

  const restArea = reconcileRestAreaItems({ loads, schedule, savedRestArea: [] });
  assert.equal(restArea.length, 2);
});

test('reconcileRestAreaItems returns sanitized savedRestArea when loads is empty', () => {
  const restArea = reconcileRestAreaItems({
    loads: [],
    schedule: [],
    savedRestArea: [{ id: 'keep-1', className: 'X', subject: 'IPA', teacherId: 't1' }],
  });
  assert.deepEqual(restArea, [{ id: 'keep-1', className: 'X', subject: 'IPA', teacherId: 't1' }]);
});

test('canShareTeacherSlot allows identical combinedGroupId with same teacher+subject in different classes, rejects all other overlaps', () => {
  const a = { className: 'XI-IPA', subject: 'ASWAJA', teacherId: 't1', combinedGroupId: 'grp-1' };
  const b = { className: 'XI-IPS', subject: ' aswaja ', teacherId: 't1', combinedGroupId: 'grp-1' };
  const sameClass = { className: 'XI-IPA', subject: 'ASWAJA', teacherId: 't1', combinedGroupId: 'grp-1' };
  const diffGroup = { className: 'XII-IPA', subject: 'ASWAJA', teacherId: 't1', combinedGroupId: 'grp-2' };
  const noGroup = { className: 'XI-IPS', subject: 'ASWAJA', teacherId: 't1' };
  const diffSubject = { className: 'XI-IPS', subject: 'PAI', teacherId: 't1', combinedGroupId: 'grp-1' };
  const diffTeacher = { className: 'XI-IPS', subject: 'ASWAJA', teacherId: 't2', combinedGroupId: 'grp-1' };

  assert.equal(canShareTeacherSlot(a, b), true);
  assert.equal(canShareTeacherSlot(a, sameClass), false);
  assert.equal(canShareTeacherSlot(a, diffGroup), false);
  assert.equal(canShareTeacherSlot(a, noGroup), false);
  assert.equal(canShareTeacherSlot(a, diffSubject), false);
  assert.equal(canShareTeacherSlot(a, diffTeacher), false);
});

test('cleanupOrphanCombinedGroups strips combinedGroupId and combinedNote when fewer than 2 distinct classes remain in a group', () => {
  const cleaned = cleanupOrphanCombinedGroups([
    { id: '1', className: 'XI-IPA', subject: 'ASWAJA', teacherId: 't1', hours: 2, combinedGroupId: 'grp-valid', combinedNote: 'Aula' },
    { id: '2', className: 'XI-IPS', subject: 'ASWAJA', teacherId: 't1', hours: 2, combinedGroupId: 'grp-valid', combinedNote: 'Aula' },
    { id: '3', className: 'X', subject: 'Seni Budaya', teacherId: 't2', hours: 2, combinedGroupId: 'grp-orphan', combinedNote: 'Lab' },
  ]);

  assert.equal(cleaned[0].combinedGroupId, 'grp-valid');
  assert.equal(cleaned[1].combinedGroupId, 'grp-valid');
  assert.equal(cleaned[2].combinedGroupId, undefined);
  assert.equal(cleaned[2].combinedNote, undefined);
});

test('reconcileRestAreaItems and attachCombinedMetadataToSchedules sync combinedGroupId and combinedNote from latest teachingLoads', () => {
  const loads = [
    { id: 'l1', className: 'XI-IPA', subject: 'Seni Budaya', teacherId: 't1', hours: 2, combinedGroupId: 'grp-seni', combinedNote: 'Ruang Aula' },
    { id: 'l2', className: 'XI-IPS', subject: 'Seni Budaya', teacherId: 't1', hours: 2, combinedGroupId: 'grp-seni', combinedNote: 'Ruang Aula' },
  ];
  const savedSchedules = [
    { id: 's1', className: 'XI-IPA', subject: 'Seni Budaya', teacherId: 't1', dayIndex: 0, periodIndex: 0 },
  ];

  const enriched = attachCombinedMetadataToSchedules(savedSchedules, loads);
  assert.equal(enriched[0].combinedGroupId, 'grp-seni');
  assert.equal(enriched[0].combinedNote, 'Ruang Aula');

  // Reconcile should carry combinedGroupId & combinedNote onto Rest Area items (including manual template mode with schedule=[])
  const restArea = reconcileRestAreaItems({ loads, schedule: savedSchedules, savedRestArea: [] });
  assert.equal(restArea.length, 3);
  assert.ok(restArea.every((r) => r.combinedGroupId === 'grp-seni' && r.combinedNote === 'Ruang Aula'));

  const fullManualRest = reconcileRestAreaItems({ loads, schedule: [], savedRestArea: [] });
  assert.equal(fullManualRest.length, 4);
  assert.ok(fullManualRest.every((r) => r.combinedGroupId === 'grp-seni'));
});

test('buildReplaceSchedulesPlan preserves clean combinedGroupId and combinedNote while omitting empty strings', () => {
  const plan = buildReplaceSchedulesPlan({
    existingSchedules: [],
    newSchedules: [
      { className: 'XI-IPA', subject: 'ASWAJA', teacherId: 't1', dayIndex: 0, periodIndex: 0, combinedGroupId: ' grp-1 ', combinedNote: ' Ruang Aula ' },
      { className: 'X', subject: 'MTK', teacherId: 't2', dayIndex: 0, periodIndex: 1, combinedGroupId: '  ', combinedNote: '' },
    ],
    targetTenantId: 'school-a',
    targetYearId: 'ay-2026',
  });

  assert.equal(plan.createPayloads[0].combinedGroupId, 'grp-1');
  assert.equal(plan.createPayloads[0].combinedNote, 'Ruang Aula');
  assert.equal(plan.createPayloads[1].combinedGroupId, undefined);
  assert.equal(plan.createPayloads[1].combinedNote, undefined);
});

test('sortSchoolClassNames orders Roman and numeric grades naturally from lowest to highest', () => {
  assert.deepEqual(
    sortSchoolClassNames(['XI-IPA', 'XI-IPS', 'XII-IPA', 'XII-IPS', 'X']),
    ['X', 'XI-IPA', 'XI-IPS', 'XII-IPA', 'XII-IPS']
  );
  assert.deepEqual(
    sortSchoolClassNames(['12-IPA', '10-2', '10-10', '10-1', '11-IPS', '11-IPA']),
    ['10-1', '10-2', '10-10', '11-IPA', '11-IPS', '12-IPA']
  );
  assert.deepEqual(
    sortSchoolClassNames(['IX-A', 'VII-B', 'VIII-A', 'VII-A']),
    ['VII-A', 'VII-B', 'VIII-A', 'IX-A']
  );
  assert.deepEqual(
    sortSchoolClassNames(['9B', '7A', '10A', '8C', '2A']),
    ['2A', '7A', '8C', '9B', '10A']
  );
});

test('sortRestAreaItems sorts by class level, then teacher code (A..Z..AA), then numeric subject code', () => {
  const teacherCodes: Record<string, string> = {
    t1: 'A',
    t2: 'B',
    t27: 'AA',
    t3: 'G',
  };
  const subjectCodes: Record<string, number> = {
    ASWAJA: 1,
    EKONOMI: 6,
    PAI: 15,
    FISIKA: 2,
  };
  const items = [
    { id: '1', className: 'XII-IPS', teacherId: 't1', subject: 'ASWAJA' },
    { id: '2', className: 'X', teacherId: 't27', subject: 'ASWAJA' },
    { id: '3', className: 'X', teacherId: 't1', subject: 'PAI' },
    { id: '4', className: 'X', teacherId: 't1', subject: 'FISIKA' },
    { id: '5', className: 'XI-IPA', teacherId: 't3', subject: 'EKONOMI' },
    { id: '6', className: 'X', teacherId: 't2', subject: 'ASWAJA' },
  ];

  const sorted = sortRestAreaItems(items, teacherCodes, subjectCodes);
  assert.deepEqual(
    sorted.map((i) => `${i.className}|${teacherCodes[i.teacherId]}${subjectCodes[i.subject]}`),
    ['X|A2', 'X|A15', 'X|B1', 'X|AA1', 'XI-IPA|G6', 'XII-IPS|A1']
  );
});
