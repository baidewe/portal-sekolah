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

test('Option B anti-inflation: 1 RPP without Prota or other pillars NEVER inflates to 80-90 and stays off Top 3 podium', () => {
  const result = computeTeacherPerformanceRankings({
    tenantId: 't1',
    monthYm: '2026-12',
    scope: 'month',
    users: [
      { uid: 'g_one_rpp', name: 'Pak Baru 1 RPP', email: 'one@sch.id', role: 'teacher', tenantId: 't1' },
      { uid: 'g_empty', name: 'Bu Belum Aktif', email: 'empty@sch.id', role: 'teacher', tenantId: 't1' },
    ],
    schedules: [
      { id: 'sc1', tenantId: 't1', teacherId: 'g_one_rpp', className: 'X', subject: 'Geografi', dayIndex: 0, periodIndex: 0 },
      { id: 'sc2', tenantId: 't1', teacherId: 'g_empty', className: 'X', subject: 'Kimia', dayIndex: 1, periodIndex: 0 },
    ],
    calendarEvents: [],
    attendanceLogs: [],
    teacherDocs: [
      { id: 'd1', tenantId: 't1', teacherId: 'g_one_rpp', jenis: 'RPP', className: 'X', subject: 'Geografi', pertemuan: '1', judul: 'RPP Pertemuan 1' },
    ],
    teacherAbsences: [],
    piketLogs: [],
    protaPromes: [],
    lmsRooms: [],
    lmsMaterials: [],
    lmsAssignments: [],
    lmsSubmissions: [],
    lmsBooks: [],
    academicAssessments: [],
    lessonReflections: [],
    supervisions: [],
    supervisionFollowUps: [],
    studentConsultations: [],
    studentCases: [],
  });

  const oneRpp = result.teachers.find((t) => t.uid === 'g_one_rpp')!;
  const empty = result.teachers.find((t) => t.uid === 'g_empty')!;

  // Strictly capped low: 1 RPP without Prota <= 3/20 pts -> finalScore <= 3, activeMaxPoints = 75
  assert.ok(oneRpp.finalScore !== null && oneRpp.finalScore <= 5, `Expected low score, got ${oneRpp.finalScore}`);
  assert.equal(oneRpp.activeMaxPoints, 75);
  assert.equal(oneRpp.grade, 'PERLU_PEMBINAAN');
  assert.equal(oneRpp.pendingExternalPillars.length, 2);

  // Empty teacher remains BELUM_ADA_DATA (not 0)
  assert.equal(empty.finalScore, null);
  assert.equal(empty.grade, 'BELUM_ADA_DATA');

  // Top 3 podium must be empty since nobody achieved >= 70%
  assert.equal(result.top3.length, 0);
});

test('Calendar-scheduled monthly TP RPP coverage evaluates only due TPs up to monthYm while honoring Kurikulum holidays', () => {
  const baseInput = {
    tenantId: 't1',
    users: [
      { uid: 'g1', name: 'Bu Prota', email: 'g1@sch.id', role: 'teacher', tenantId: 't1' },
    ],
    schedules: [
      // Teaches every Monday (dayIndex 0)
      { id: 'sc1', tenantId: 't1', teacherId: 'g1', className: 'X-IPA', subject: 'Matematika', dayIndex: 0, duration: 2 },
    ],
    academicYears: [{ id: 'ay1', tenantId: 't1', name: '2026/2027', isActive: true }],
    academicSemesters: [
      {
        id: 'sem1',
        tenantId: 't1',
        academicYearId: 'ay1',
        name: 'Ganjil',
        type: 'ganjil',
        startDate: '2026-07-20',
        endDate: '2026-12-15',
        isActive: true,
      },
    ],
    calendarEvents: [
      // Holiday on Mon 2026-08-17 shifts subsequent meetings by 1 week
      { date: '2026-08-17', description: 'HUT RI', eventType: 'HOLIDAY', suspendKbm: true, affectedGrades: ['ALL'] },
    ],
    attendanceLogs: [],
    teacherDocs: [
      // Only TP 1.1 (meetings 1..6, Jul–Aug) has an RPP so far!
      {
        id: 'rpp1',
        tenantId: 't1',
        teacherId: 'g1',
        jenis: 'RPP',
        className: 'X-IPA',
        subject: 'Matematika',
        semesterKey: 'ganjil',
        pertemuan: '1',
        pertemuanAkhir: '6',
        judul: 'RPP Eksponen TP 1.1',
        aiSetup: { selectedTp: 'TP 1.1: Memahami sifat bilangan berpangkat dan eksponen' },
      },
    ],
    teacherAbsences: [],
    piketLogs: [],
    protaPromes: [
      {
        id: 'prota1',
        tenantId: 't1',
        teacherId: 'g1',
        className: 'X-IPA',
        subject: 'Matematika',
        status: 'APPROVED',
        chapters: [
          {
            id: 'ch1',
            semester: 'ganjil',
            title: 'Bab 1 Eksponen',
            tps: [
              { id: 'tp1', code: 'TP 1.1', description: 'Memahami sifat bilangan berpangkat dan eksponen', meetings: 6 },
            ],
          },
          {
            id: 'ch2',
            semester: 'ganjil',
            title: 'Bab 2 Logaritma',
            tps: [
              { id: 'tp2', code: 'TP 2.1', description: 'Menyelesaikan persamaan logaritma kontekstual', meetings: 6 },
            ],
          },
        ],
      },
    ],
    lmsRooms: [],
    lmsMaterials: [],
    lmsAssignments: [],
    lmsSubmissions: [],
    lmsBooks: [],
    academicAssessments: [],
    lessonReflections: [],
    supervisions: [],
    supervisionFollowUps: [],
    studentConsultations: [],
    studentCases: [],
  };

  // In August 2026: Meetings 1..6 are Jul 20, 27, Aug 3, 10, (17 holiday!), 24, 31 -> TP 2.1 starts Sep 7 (NOT due yet in Aug!)
  const augRes = computeTeacherPerformanceRankings({
    ...baseInput,
    monthYm: '2026-08',
    scope: 'month',
  });
  const augRow = augRes.teachers[0];
  assert.equal(augRow.evidence.scheduledDueTpCount, 1);
  assert.equal(augRow.evidence.coveredDueTpCount, 1);
  assert.equal(augRow.evidence.tpRppCoverageRate, 100);
  const augPerangkat = augRow.pillars.find((p) => p.key === 'perangkat')!;
  assert.equal(augPerangkat.score, 100);
  assert.equal(augPerangkat.weightedPoints, 20);

  // In December 2026: BOTH TP 1.1 and TP 2.1 are due -> 1/2 covered (50% RPP) -> Perangkat = 25%*100 + 75%*50 = 63% (~12.6/20)
  const decRes = computeTeacherPerformanceRankings({
    ...baseInput,
    monthYm: '2026-12',
    scope: 'month',
  });
  const decRow = decRes.teachers[0];
  assert.equal(decRow.evidence.scheduledDueTpCount, 2);
  assert.equal(decRow.evidence.coveredDueTpCount, 1);
  assert.equal(decRow.evidence.tpRppCoverageRate, 50);
  const decPerangkat = decRow.pillars.find((p) => p.key === 'perangkat')!;
  assert.equal(decPerangkat.score, 63);
  assert.equal(decPerangkat.weightedPoints, 12.6);
});

test('Option B fair active ceiling: full teacher-controlled pillars earn ISTIMEWA even before Principal supervision/reflections, and Book Innovator leads #1', () => {
  const result = computeTeacherPerformanceRankings({
    tenantId: 't1',
    monthYm: '2026-12',
    scope: 'month',
    users: [
      { uid: 'g1', name: 'Bu Inovator', email: 'g1@sch.id', role: 'teacher', tenantId: 't1' },
      { uid: 'g2', name: 'Pak Standar', email: 'g2@sch.id', role: 'teacher', tenantId: 't1' },
      { uid: 's1', name: 'Siswa Bukan Guru', email: 's1@sch.id', role: 'student', tenantId: 't1' },
    ],
    schedules: [
      { id: 'sc1', tenantId: 't1', teacherId: 'g1', className: 'X', subject: 'Matematika', dayIndex: 0, duration: 2 },
      { id: 'sc2', tenantId: 't1', teacherId: 'g2', className: 'X', subject: 'Fisika', dayIndex: 1, duration: 2 },
    ],
    calendarEvents: [],
    attendanceLogs: [
      { id: 'a1', tenantId: 't1', teacherId: 'g1', className: 'X', subject: 'Matematika', tanggal: '2026-12-28', rppCompliance: 'WITH_RPP' },
      { id: 'a2', tenantId: 't1', teacherId: 'g2', className: 'X', subject: 'Fisika', tanggal: '2026-12-29', rppCompliance: 'WITH_RPP' },
    ],
    teacherDocs: [
      { id: 'd1', tenantId: 't1', teacherId: 'g1', jenis: 'RPP', className: 'X', subject: 'Matematika', pertemuan: '1', aiSetup: { selectedTp: 'TP 1.1' } },
      { id: 'd2', tenantId: 't1', teacherId: 'g2', jenis: 'RPP', className: 'X', subject: 'Fisika', pertemuan: '1', aiSetup: { selectedTp: 'TP 1.1' } },
    ],
    teacherAbsences: [],
    piketLogs: [],
    protaPromes: [
      {
        id: 'p1',
        tenantId: 't1',
        teacherId: 'g1',
        className: 'X',
        subject: 'Matematika',
        status: 'APPROVED',
        chapters: [{ id: 'c1', semester: 'ganjil', title: 'Bab 1', tps: [{ id: 't1', code: 'TP 1.1', description: 'Kompetensi 1', meetings: 2 }] }],
      },
      {
        id: 'p2',
        tenantId: 't1',
        teacherId: 'g2',
        className: 'X',
        subject: 'Fisika',
        status: 'APPROVED',
        chapters: [{ id: 'c2', semester: 'ganjil', title: 'Bab 1', tps: [{ id: 't2', code: 'TP 1.1', description: 'Kompetensi 1', meetings: 2 }] }],
      },
    ],
    lmsRooms: [
      { id: 'r1', tenantId: 't1', teacherId: 'g1' },
      { id: 'r2', tenantId: 't1', teacherId: 'g2' },
    ],
    lmsMaterials: [
      { id: 'm1', tenantId: 't1', roomId: 'r1', teacherId: 'g1', createdAt: new Date('2026-12-07').getTime() },
      { id: 'm2', tenantId: 't1', roomId: 'r1', teacherId: 'g1', createdAt: new Date('2026-12-08').getTime() },
      { id: 'm3', tenantId: 't1', roomId: 'r2', teacherId: 'g2', createdAt: new Date('2026-12-08').getTime() },
      { id: 'm4', tenantId: 't1', roomId: 'r2', teacherId: 'g2', createdAt: new Date('2026-12-09').getTime() },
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
    // g1 has 3 reflections (counted -> activeMaxPoints = 90), g2 has only 1 reflection (< 3 guard -> pending -> activeMaxPoints = 75)
    lessonReflections: [
      { tenantId: 't1', teacherId: 'g1', satisfactionScore: 95, sessionDate: '2026-12-07' },
      { tenantId: 't1', teacherId: 'g1', satisfactionScore: 90, sessionDate: '2026-12-07' },
      { tenantId: 't1', teacherId: 'g1', satisfactionScore: 95, sessionDate: '2026-12-07' },
      { tenantId: 't1', teacherId: 'g2', satisfactionScore: 20, sessionDate: '2026-12-08' },
    ],
    supervisions: [],
    supervisionFollowUps: [],
    studentConsultations: [],
    studentCases: [
      { tenantId: 't1', teacherId: 'g1', createdAt: new Date('2026-12-07').getTime() },
      { tenantId: 't1', teacherId: 'g1', createdAt: new Date('2026-12-08').getTime() },
      { tenantId: 't1', teacherId: 'g1', createdAt: new Date('2026-12-09').getTime() },
      { tenantId: 't1', teacherId: 'g2', createdAt: new Date('2026-12-07').getTime() },
      { tenantId: 't1', teacherId: 'g2', createdAt: new Date('2026-12-08').getTime() },
      { tenantId: 't1', teacherId: 'g2', createdAt: new Date('2026-12-09').getTime() },
    ],
  });

  assert.equal(result.teachers.length, 2);
  assert.equal(result.top3.length, 2);
  assert.equal(result.top3[0].uid, 'g1');
  assert.equal(result.top3[0].bookInnovationBonus, 5);
  assert.ok(result.top3[0].badges.includes('Inovator Buku Digital'));
  assert.equal(result.top3[0].activeMaxPoints, 90);
  assert.equal(result.top3[0].grade, 'ISTIMEWA');

  // Verify g2: < 3 reflections kept pending (activeMaxPoints = 75), pure cumulative score = 75/75 -> 100% -> ISTIMEWA (fair!)
  const g2 = result.teachers.find((t) => t.uid === 'g2')!;
  const g2Refleksi = g2.pillars.find((p) => p.key === 'refleksiSiswa')!;
  assert.equal(g2Refleksi.score, null);
  assert.equal(g2Refleksi.weightedPoints, 0);
  assert.equal(g2.activeMaxPoints, 75);
  assert.equal(g2.finalScore, 75);
  assert.equal(g2.activeAchievementPercent, 100);
  assert.equal(g2.grade, 'ISTIMEWA');
  assert.equal(g2.bookInnovationBonus, 0);
});
