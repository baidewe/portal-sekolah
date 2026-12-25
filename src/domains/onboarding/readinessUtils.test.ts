import test from 'node:test';
import assert from 'node:assert/strict';
import {
  resolveActivePeriodForReadiness,
  summarizeUsersForReadiness,
  resolveCurriculumDocsForReadiness,
} from './readinessUtils';

test('summarizeUsersForReadiness counts students, placed students, teachers, and parents with tenant isolation', () => {
  const users = [
    { role: 'student', name: 'Ariella', className: 'XII-IPS', tenantId: 'school-a' },
    { role: 'student', name: 'Juliana', className: 'XI-IPA' }, // legacy without tenantId
    { role: 'student', name: 'Unplaced', className: '', tenantId: 'school-a' },
    { role: 'student', name: 'OtherTenant', className: 'X', tenantId: 'school-b' },
    { role: 'teacher', name: 'Hosna', tenantId: 'school-a' },
    { role: 'curriculum', additionalRoles: ['teacher'], name: 'Waka', tenantId: 'school-a' },
    { role: 'parent', name: 'Ortu 1', tenantId: 'school-a' },
  ];

  const summary = summarizeUsersForReadiness(users, 'school-a');
  assert.equal(summary.studentsCount, 3);
  assert.equal(summary.placedStudentsCount, 2);
  assert.equal(summary.teachersCount, 2);
  assert.equal(summary.parentsCount, 1);
});

test('resolveCurriculumDocsForReadiness merges partial activeYear doc with master and extracts calendar', () => {
  const docs = [
    {
      id: 'ay_2026_2027',
      data: {
        tenantId: 'dipowagir',
        scheduleRestArea: [],
        updatedAt: 2000,
      },
    },
    {
      id: 'master',
      data: {
        startTime: '12:00',
        periodDuration: 40,
        daysPerWeek: 6,
        classes: ['X', 'XI-IPA', 'XI-IPS', 'XII-IPA', 'XII-IPS'],
        teachingLoads: [
          { id: 'l1', className: 'X', subject: 'GEOGRAFI', teacherId: 't1', hours: 2 },
        ],
        updatedAt: 1000,
      },
    },
    {
      id: 'academic_calendar',
      data: {
        academic_calendar: [{ title: 'Hari Pertama', date: '2026-07-13' }],
      },
    },
  ];

  const resolved = resolveCurriculumDocsForReadiness(docs, 'ay_2026_2027', 'dipowagir');
  assert.ok(resolved.curriculumConfig);
  assert.equal(resolved.curriculumConfig?.startTime, '12:00');
  assert.equal(resolved.curriculumConfig?.classes?.length, 5);
  assert.equal(resolved.curriculumConfig?.teachingLoads?.length, 1);
  assert.deepEqual(resolved.curriculumConfig?.scheduleRestArea, []);
  assert.equal(resolved.calendarEvents.length, 1);
});

test('resolveCurriculumDocsForReadiness falls back to previous year doc when neither activeYear nor master has classes', () => {
  const docs = [
    {
      id: 'ay_2026_2027',
      data: { tenantId: 'dipowagir', scheduleRestArea: [], updatedAt: 3000 },
    },
    {
      id: 'ay_2025_2026',
      data: {
        tenantId: 'dipowagir',
        startTime: '12:00',
        classes: ['X', 'XI-IPA'],
        teachingLoads: [{ id: 'l1', className: 'X', subject: 'MAT', teacherId: 't1', hours: 4 }],
        updatedAt: 2000,
      },
    },
  ];

  const resolved = resolveCurriculumDocsForReadiness(docs, 'ay_2026_2027', 'dipowagir');
  assert.equal(resolved.curriculumConfig?.startTime, '12:00');
  assert.deepEqual(resolved.curriculumConfig?.classes, ['X', 'XI-IPA']);
  assert.equal(resolved.curriculumConfig?.teachingLoads?.length, 1);
});

test('resolveCurriculumDocsForReadiness preserves piketTeachers and homeroomTeachers from master when activeYear only has scheduleRestArea', () => {
  const docs = [
    {
      id: 'ay_2026_2027',
      data: { tenantId: 'dipowagir', scheduleRestArea: [], updatedAt: 4000 },
    },
    {
      id: 'master',
      data: {
        classes: ['X', 'XI-IPA'],
        piketTeachers: [
          { dayIndex: 4, teacherId: 'ira', teacherName: 'IRA MAULASARI' },
        ],
        homeroomTeachers: [
          { className: 'X', teacherId: 'lely', teacherName: 'LELY ANGGRAINI' },
        ],
        updatedAt: 1000,
      },
    },
  ];

  const resolved = resolveCurriculumDocsForReadiness(docs, 'ay_2026_2027', 'dipowagir');
  assert.equal(resolved.curriculumConfig?.piketTeachers?.length, 1);
  assert.equal(resolved.curriculumConfig?.piketTeachers?.[0].teacherName, 'IRA MAULASARI');
  assert.equal(resolved.curriculumConfig?.homeroomTeachers?.length, 1);
  assert.equal(resolved.curriculumConfig?.homeroomTeachers?.[0].teacherName, 'LELY ANGGRAINI');
});

test('resolveActivePeriodForReadiness prioritizes state ACTIVE over stale closed year with isActive true', () => {
  const years: any[] = [
    { id: 'ay_2025', name: '2025/2026', state: 'CLOSED', isActive: true },
    { id: 'ay_2026', name: '2026/2027', state: 'ACTIVE', isActive: true },
  ];
  const semesters: any[] = [
    { id: 'sem_old', academicYearId: 'ay_2025', type: 'GENAP', state: 'CLOSED', isActive: false },
    { id: 'sem_2026_genap', academicYearId: 'ay_2026', type: 'GENAP', state: 'ACTIVE', isActive: true },
  ];

  const resolved = resolveActivePeriodForReadiness(years, semesters);
  assert.equal(resolved.activeYear?.id, 'ay_2026');
  assert.equal(resolved.activeSemester?.id, 'sem_2026_genap');
});

test('resolveActivePeriodForReadiness falls back to active semester when academicYearId differs on legacy data', () => {
  const years: any[] = [
    { id: 'ay_2026', name: '2026/2027', state: 'ACTIVE', isActive: true },
  ];
  const semesters: any[] = [
    { id: 'sem_genap', academicYearId: 'legacy_year_id', type: 'GENAP', state: 'ACTIVE', isActive: true },
  ];

  const resolved = resolveActivePeriodForReadiness(years, semesters);
  assert.equal(resolved.activeYear?.id, 'ay_2026');
  assert.equal(resolved.activeSemester?.id, 'sem_genap');
});
