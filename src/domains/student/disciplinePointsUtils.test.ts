import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildAppreciationNotePointLogId,
  buildAttendancePointLogId,
  buildDisciplineLeaderboard,
  buildLmsTaskPointLogId,
  computeAttendancePoints,
  computeLmsTaskTimelinessPoints,
  normalizeDisciplineAttendanceStatus,
} from './disciplinePointsUtils';
import {
  normalizeAttendanceCode,
  resolveDailyStudentStatus,
} from '../academic/dailyAttendanceUtils';

test('Attendance points: H and D (Dispensasi Tugas Sekolah) both earn +4, T/S +2, I +1, A 0', () => {
  assert.equal(computeAttendancePoints('H').points, 4);
  assert.equal(computeAttendancePoints('D').points, 4);
  assert.equal(computeAttendancePoints('Dispensasi').points, 4);
  assert.equal(computeAttendancePoints('OSIS').points, 4);
  assert.equal(computeAttendancePoints('T').points, 2);
  assert.equal(computeAttendancePoints('S').points, 2);
  assert.equal(computeAttendancePoints('I').points, 1);
  assert.equal(computeAttendancePoints('A').points, 0);
  assert.equal(normalizeDisciplineAttendanceStatus('dispen'), 'D');
});

test('Daily attendance aggregator treats D (Dispensasi OSIS/Sekolah) as present (H), never absent/bolos', () => {
  assert.equal(normalizeAttendanceCode('D'), 'D');
  assert.equal(normalizeAttendanceCode('Dispensasi'), 'D');

  const fullDayDispen = resolveDailyStudentStatus([{ status: 'D' }, { status: 'D' }]);
  assert.equal(fullDayDispen.code, 'H');

  const mixedHadirDispen = resolveDailyStudentStatus([{ status: 'H' }, { status: 'D' }]);
  assert.equal(mixedHadirDispen.code, 'H');
});

test('LMS task timeliness awards +5 on-time and +2 late based on locked submittedAt vs dueDate', () => {
  const due = Date.UTC(2026, 11, 28, 10, 0, 0);
  const onTime = computeLmsTaskTimelinessPoints({ submittedAt: due - 60_000, dueDate: due });
  assert.equal(onTime.isOnTime, true);
  assert.equal(onTime.points, 5);
  assert.equal(onTime.subCode, 'on_time');

  const late = computeLmsTaskTimelinessPoints({ submittedAt: due + 60_000, dueDate: due });
  assert.equal(late.isOnTime, false);
  assert.equal(late.points, 2);
  assert.equal(late.subCode, 'late');

  const noDue = computeLmsTaskTimelinessPoints({ submittedAt: due, dueDate: null });
  assert.equal(noDue.isOnTime, true);
  assert.equal(noDue.points, 5);
});

test('Deterministic log IDs prevent duplicate point awards on edits or re-submissions', () => {
  assert.equal(buildAttendancePointLogId('log_123', 'stu_1'), 'pts_att_log_123_stu_1');
  assert.equal(buildLmsTaskPointLogId('ass_99', 'stu_1'), 'pts_lms_ass_99_stu_1');
  assert.equal(buildAppreciationNotePointLogId('case_7', 'stu_1'), 'pts_note_case_7_stu_1');
});

test('Top-5 Leaderboard ranks fairly across attendance, Dispensasi, LMS tasks, and appreciation, and hides bottom ranks from topEntries', () => {
  const students = [
    { uid: 's1', name: 'Alya OSIS', className: 'X', photoUrl: '/u/1.jpg' },
    { uid: 's2', name: 'Budi Tepat', className: 'X', photoUrl: '' },
    { uid: 's3', name: 'Citra Rajin', className: 'X', photoUrl: '' },
    { uid: 's4', name: 'Deni', className: 'X', photoUrl: '' },
    { uid: 's5', name: 'Eka', className: 'X', photoUrl: '' },
    { uid: 's6', name: 'Fajar Alfa', className: 'X', photoUrl: '' },
  ];

  const logs = [
    // s1: 2x H (+8) + 1x D OSIS (+4) + 2x on_time task (+10) + appreciation (+5) = 27 pts (100% index)
    { studentUid: 's1', sourceType: 'attendance', subCode: 'H', points: 4, maxPossiblePoints: 4 },
    { studentUid: 's1', sourceType: 'attendance', subCode: 'H', points: 4, maxPossiblePoints: 4 },
    { studentUid: 's1', sourceType: 'attendance', subCode: 'D', points: 4, maxPossiblePoints: 4 },
    { studentUid: 's1', sourceType: 'lms_task', subCode: 'on_time', points: 5, maxPossiblePoints: 5 },
    { studentUid: 's1', sourceType: 'lms_task', subCode: 'on_time', points: 5, maxPossiblePoints: 5 },
    { studentUid: 's1', sourceType: 'teacher_appreciation', subCode: 'appreciation', points: 5, maxPossiblePoints: 0 },
    // s2..s5 have descending positive points
    { studentUid: 's2', sourceType: 'attendance', subCode: 'H', points: 4, maxPossiblePoints: 4 },
    { studentUid: 's2', sourceType: 'lms_task', subCode: 'on_time', points: 5, maxPossiblePoints: 5 },
    { studentUid: 's3', sourceType: 'attendance', subCode: 'H', points: 4, maxPossiblePoints: 4 },
    { studentUid: 's4', sourceType: 'attendance', subCode: 'T', points: 2, maxPossiblePoints: 4 },
    { studentUid: 's5', sourceType: 'attendance', subCode: 'I', points: 1, maxPossiblePoints: 4 },
    // s6: Alfa (0 points) — must NOT appear in topEntries!
    { studentUid: 's6', sourceType: 'attendance', subCode: 'A', points: 0, maxPossiblePoints: 4 },
  ];

  const { rankedAll, topEntries } = buildDisciplineLeaderboard({
    students,
    logs,
    topLimit: 5,
  });

  assert.equal(rankedAll.length, 6);
  assert.equal(topEntries.length, 5);
  assert.equal(topEntries[0].uid, 's1');
  assert.equal(topEntries[0].totalPoints, 27);
  assert.equal(topEntries[0].disciplineIndexPercent, 100);
  assert.equal(topEntries[0].dispensasiCount, 1);
  assert.ok(topEntries[0].badges.includes('Disiplin Emas'));
  assert.ok(topEntries[0].badges.includes('Anti-Deadline'));
  assert.ok(topEntries[0].badges.includes('Aktifis Sekolah'));
  assert.equal(topEntries.some((e) => e.uid === 's6'), false);
});
