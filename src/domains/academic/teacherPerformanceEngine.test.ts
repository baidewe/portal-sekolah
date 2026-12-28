import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeBookInnovationBonus,
  computeTeacherPerformanceRankings,
} from './teacherPerformanceEngine';

test('computeBookInnovationBonus rewards productive published book authors (+0..+5) without penalizing 0-book teachers', () => {
  const zero = computeBookInnovationBonus({
    publishedBooksCount: 0,
    draftBooksCount: 1,
    totalInteractiveObjects: 0,
    schoolAvgPublishedBooks: 1,
    maxPublishedBooksInSchool: 3,
  });
  assert.equal(zero.bonusPoints, 0);

  const onePlain = computeBookInnovationBonus({
    publishedBooksCount: 1,
    draftBooksCount: 0,
    totalInteractiveObjects: 2,
    schoolAvgPublishedBooks: 1.5,
    maxPublishedBooksInSchool: 3,
  });
  assert.equal(onePlain.bonusPoints, 2);

  const oneRich = computeBookInnovationBonus({
    publishedBooksCount: 1,
    draftBooksCount: 0,
    totalInteractiveObjects: 8,
    schoolAvgPublishedBooks: 0.5,
    maxPublishedBooksInSchool: 1,
  });
  assert.equal(oneRich.bonusPoints, 3);

  const threePublished = computeBookInnovationBonus({
    publishedBooksCount: 3,
    draftBooksCount: 0,
    totalInteractiveObjects: 18,
    schoolAvgPublishedBooks: 1,
    maxPublishedBooksInSchool: 3,
  });
  assert.equal(threePublished.bonusPoints, 5);
});

test('computeTeacherPerformanceRankings auto-normalizes N/A pillars, guards <3 reflections, and elevates Book Innovator to #1', () => {
  const result = computeTeacherPerformanceRankings({
    tenantId: 't1',
    monthYm: '2026-12',
    scope: 'semester',
    users: [
      { uid: 'g1', name: 'Bu Inovator', email: 'g1@sch.id', role: 'teacher', tenantId: 't1' },
      { uid: 'g2', name: 'Pak Standar', email: 'g2@sch.id', role: 'teacher', tenantId: 't1' },
      { uid: 's1', name: 'Siswa Bukan Guru', email: 's1@sch.id', role: 'student', tenantId: 't1' },
    ],
    schedules: [
      { id: 'sc1', tenantId: 't1', teacherId: 'g1', className: 'X', subject: 'Matematika', dayIndex: 0, periodIndex: 0 },
      { id: 'sc2', tenantId: 't1', teacherId: 'g2', className: 'X', subject: 'Fisika', dayIndex: 1, periodIndex: 0 },
    ],
    calendarEvents: [],
    attendanceLogs: [
      { id: 'a1', tenantId: 't1', teacherId: 'g1', className: 'X', subject: 'Matematika', tanggal: '2026-12-07', rppCompliance: 'WITH_RPP' },
      { id: 'a2', tenantId: 't1', teacherId: 'g2', className: 'X', subject: 'Fisika', tanggal: '2026-12-08', rppCompliance: 'WITH_RPP' },
    ],
    teacherDocs: [
      { id: 'd1', tenantId: 't1', teacherId: 'g1', jenis: 'RPP' },
      { id: 'd2', tenantId: 't1', teacherId: 'g2', jenis: 'RPP' },
    ],
    teacherAbsences: [],
    piketLogs: [],
    protaPromes: [
      { id: 'p1', tenantId: 't1', teacherId: 'g1', status: 'APPROVED' },
      { id: 'p2', tenantId: 't1', teacherId: 'g2', status: 'APPROVED' },
    ],
    lmsRooms: [
      { id: 'r1', tenantId: 't1', teacherId: 'g1' },
      { id: 'r2', tenantId: 't1', teacherId: 'g2' },
    ],
    lmsMaterials: [
      { id: 'm1', tenantId: 't1', roomId: 'r1', teacherId: 'g1', createdAt: Date.now() },
      { id: 'm2', tenantId: 't1', roomId: 'r2', teacherId: 'g2', createdAt: Date.now() },
    ],
    lmsAssignments: [],
    lmsSubmissions: [],
    // g1 published 3 rich interactive books (+5 innovation bonus), g2 published 0
    lmsBooks: [
      { id: 'b1', tenantId: 't1', teacherId: 'g1', status: 'published', objectCount: 6 },
      { id: 'b2', tenantId: 't1', teacherId: 'g1', status: 'published', objectCount: 5 },
      { id: 'b3', tenantId: 't1', teacherId: 'g1', status: 'published', objectCount: 7 },
    ],
    academicAssessments: [
      { id: 'as1', tenantId: 't1', teacherId: 'g1', date: '2026-12-07' },
      { id: 'as2', tenantId: 't1', teacherId: 'g2', date: '2026-12-08' },
    ],
    // g1 has 3 reflections (counted!), g2 has only 1 reflection (< 3 guard -> null, auto-normalized!)
    lessonReflections: [
      { tenantId: 't1', teacherId: 'g1', satisfactionScore: 95, sessionDate: '2026-12-07' },
      { tenantId: 't1', teacherId: 'g1', satisfactionScore: 90, sessionDate: '2026-12-07' },
      { tenantId: 't1', teacherId: 'g1', satisfactionScore: 95, sessionDate: '2026-12-07' },
      { tenantId: 't1', teacherId: 'g2', satisfactionScore: 20, sessionDate: '2026-12-08' },
    ],
    supervisions: [],
    supervisionFollowUps: [],
    studentConsultations: [],
    studentCases: [],
  });

  assert.equal(result.teachers.length, 2);
  assert.equal(result.top3[0].uid, 'g1');
  assert.equal(result.top3[0].bookInnovationBonus, 5);
  assert.ok(result.top3[0].badges.includes('Inovator Buku Digital'));
  assert.ok((result.top3[0].finalScore || 0) >= (result.teachers[1].finalScore || 0));

  // Verify < 3 reflections sample guard prevented g2's single low reflection from pulling score down
  const g2 = result.teachers.find((t) => t.uid === 'g2')!;
  const g2Refleksi = g2.pillars.find((p) => p.key === 'refleksiSiswa')!;
  assert.equal(g2Refleksi.score, null);
  assert.equal(g2.bookInnovationBonus, 0);
});
