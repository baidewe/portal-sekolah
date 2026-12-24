import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeCurriculumConfig, hasTimeStructureConfigured } from './curriculumConfigUtils';
import type { AcademicConfig } from './types';

test('mergeCurriculumConfig inherits time structure, classes, and teachingLoads when year doc only has scheduleRestArea', () => {
  const yearDoc: AcademicConfig = {
    id: 'ay_2026_2027',
    scheduleRestArea: [
      { id: 'r1', className: 'X', subject: 'FISIKA', teacherId: 't1' },
    ],
  };

  const masterDoc: AcademicConfig = {
    id: 'master',
    startTime: '12:00',
    periodDuration: 40,
    daysPerWeek: 6,
    periodsPerDay: 6,
    breakCount: 1,
    breakDuration: 30,
    break1AfterPeriod: 2,
    fridayStartTime: '13:00',
    fridayPeriodDuration: 30,
    classes: ['X', 'XI-IPA', 'XI-IPS', 'XII-IPA', 'XII-IPS'],
    teachingLoads: [
      { id: 'l1', className: 'X', subject: 'GEOGRAFI', teacherId: 't1', hours: 2 },
      { id: 'l2', className: 'XI-IPS', subject: 'GEOGRAFI', teacherId: 't1', hours: 3 },
    ],
    scheduleRestArea: [
      { id: 'old1', className: 'X', subject: 'OLD', teacherId: 't9' },
    ],
  };

  const merged = mergeCurriculumConfig(yearDoc, masterDoc);
  assert.ok(merged);
  assert.equal(merged.id, 'ay_2026_2027');
  assert.equal(merged.startTime, '12:00');
  assert.equal(merged.periodDuration, 40);
  assert.equal(merged.daysPerWeek, 6);
  assert.deepEqual(merged.classes, ['X', 'XI-IPA', 'XI-IPS', 'XII-IPA', 'XII-IPS']);
  assert.equal(merged.teachingLoads?.length, 2);
  // Active year rest area overrides legacy master rest area
  assert.equal(merged.scheduleRestArea?.length, 1);
  assert.equal(merged.scheduleRestArea?.[0].id, 'r1');
  assert.equal(hasTimeStructureConfigured(merged), true);
});

test('mergeCurriculumConfig preserves explicit empty scheduleRestArea from active year', () => {
  const yearDoc: AcademicConfig = {
    id: 'ay_2026_2027',
    scheduleRestArea: [],
  };
  const masterDoc: AcademicConfig = {
    id: 'master',
    startTime: '07:00',
    classes: ['X'],
    scheduleRestArea: [
      { id: 'old1', className: 'X', subject: 'MAT', teacherId: 't1' },
    ],
  };

  const merged = mergeCurriculumConfig(yearDoc, masterDoc);
  assert.ok(merged);
  assert.deepEqual(merged.scheduleRestArea, []);
  assert.equal(merged.startTime, '07:00');
  assert.deepEqual(merged.classes, ['X']);
});

test('mergeCurriculumConfig lets non-empty active year values override master values', () => {
  const yearDoc: AcademicConfig = {
    id: 'ay_2026_2027',
    startTime: '07:15',
    periodDuration: 45,
    classes: ['X-1', 'X-2'],
    teachingLoads: [
      { id: 'new1', className: 'X-1', subject: 'MAT', teacherId: 't2', hours: 4 },
    ],
  };
  const masterDoc: AcademicConfig = {
    id: 'master',
    startTime: '12:00',
    periodDuration: 40,
    daysPerWeek: 6,
    classes: ['X'],
    teachingLoads: [
      { id: 'old1', className: 'X', subject: 'GEO', teacherId: 't1', hours: 2 },
    ],
  };

  const merged = mergeCurriculumConfig(yearDoc, masterDoc);
  assert.ok(merged);
  assert.equal(merged.startTime, '07:15');
  assert.equal(merged.periodDuration, 45);
  assert.equal(merged.daysPerWeek, 6);
  assert.deepEqual(merged.classes, ['X-1', 'X-2']);
  assert.equal(merged.teachingLoads?.length, 1);
  assert.equal(merged.teachingLoads?.[0].id, 'new1');
});

test('hasTimeStructureConfigured returns false for empty or restArea-only doc', () => {
  assert.equal(hasTimeStructureConfigured(null), false);
  assert.equal(hasTimeStructureConfigured({ id: 'ay_2026', scheduleRestArea: [] }), false);
  assert.equal(hasTimeStructureConfigured({ startTime: '' }), false);
  assert.equal(hasTimeStructureConfigured({ startTime: '12:00' }), true);
  assert.equal(hasTimeStructureConfigured({ periodDuration: 40 }), true);
  assert.equal(hasTimeStructureConfigured({ daysPerWeek: 6 }), true);
});
