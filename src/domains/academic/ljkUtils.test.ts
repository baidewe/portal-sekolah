import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildLjkCombinedCode,
  computeCurriculumTeacherSubjectCodes,
  countActiveLjkQuestions,
  getTeacherBadgeColor,
  indexToTeacherCode,
  summarizeLjkSections,
  teacherCodeToIndex,
} from './ljkUtils';

test('teacher code & color mapping assigns consistent per-teacher colors (A=Merah, B=Biru, C=Biru Muda)', () => {
  assert.equal(indexToTeacherCode(0), 'A');
  assert.equal(indexToTeacherCode(1), 'B');
  assert.equal(indexToTeacherCode(2), 'C');
  assert.equal(indexToTeacherCode(26), 'AA');
  assert.equal(teacherCodeToIndex('A'), 0);
  assert.equal(teacherCodeToIndex('B'), 1);
  assert.equal(teacherCodeToIndex('C'), 2);
  assert.equal(teacherCodeToIndex('AA'), 26);

  assert.equal(getTeacherBadgeColor('A').name, 'Merah');
  assert.equal(getTeacherBadgeColor('B').name, 'Biru');
  assert.equal(getTeacherBadgeColor('C').name, 'Biru Muda');
  assert.notEqual(getTeacherBadgeColor('A').bgHex, getTeacherBadgeColor('B').bgHex);
  assert.notEqual(getTeacherBadgeColor('B').bgHex, getTeacherBadgeColor('C').bgHex);
});

test('computeCurriculumTeacherSubjectCodes matches Curriculum alphabetical ordering and keeps same color per teacher across subjects', () => {
  const teachers = [
    { uid: 't_zaki', name: 'Zaki Rahman' },
    { uid: 't_andi', name: 'Andi Wijaya' },
    { uid: 't_budi', name: 'Budi Santoso' },
    { uid: 't_unused', name: 'Guru Tanpa Beban' },
  ];
  const loads = [
    { teacherId: 't_andi', subject: 'Matematika' },
    { teacherId: 't_andi', subject: 'Fisika' },
    { teacherId: 't_budi', subject: 'Bahasa Indonesia' },
    { teacherId: 't_zaki', subject: 'Kimia' },
  ];

  const maps = computeCurriculumTeacherSubjectCodes(loads, teachers);
  assert.equal(maps.teacherCodes['t_andi'], 'A');
  assert.equal(maps.teacherCodes['t_budi'], 'B');
  assert.equal(maps.teacherCodes['t_zaki'], 'C');
  assert.equal(maps.teacherCodes['t_unused'], undefined);

  // Alphabetical subject codes: Bahasa Indonesia=1, Fisika=2, Kimia=3, Matematika=4
  assert.equal(maps.subjectCodes['Bahasa Indonesia'], 1);
  assert.equal(maps.subjectCodes['Fisika'], 2);
  assert.equal(maps.subjectCodes['Kimia'], 3);
  assert.equal(maps.subjectCodes['Matematika'], 4);

  // Teacher A gets Merah regardless of whether teaching Fisika (A2) or Matematika (A4)
  assert.equal(maps.teacherColors['t_andi'].name, 'Merah');
  assert.equal(buildLjkCombinedCode(maps.teacherCodes['t_andi'], maps.subjectCodes['Matematika']), 'A4');
  assert.equal(buildLjkCombinedCode(maps.teacherCodes['t_andi'], maps.subjectCodes['Fisika']), 'A2');
});

test('question count & summary helpers format flexible LJK compositions cleanly', () => {
  const cfg = {
    pgCount: 30,
    pgOptions: 'A-E' as const,
    bsCount: 5,
    pgKompleksCount: 0,
    menjodohkanCount: 0,
    isianCount: 5,
    essayCount: 3,
  };
  assert.equal(countActiveLjkQuestions(cfg), 43);
  assert.equal(summarizeLjkSections(cfg), '30 PG (A-E) • 5 B/S • 5 Isian • 3 Uraian');
});
