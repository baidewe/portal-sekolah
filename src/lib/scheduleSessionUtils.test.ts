import test from 'node:test';
import assert from 'node:assert/strict';
import { groupConsecutiveScheduleSessions } from './scheduleSessionUtils';

test('groupConsecutiveScheduleSessions merges consecutive periods for each class even when a teacher has parallel combined-class slots', () => {
  const rawSchedules = [
    { id: 's1', dayIndex: 0, periodIndex: 0, className: 'XI-IPA', subject: 'ASWAJA', teacherId: 't1', combinedGroupId: 'grp-1' },
    { id: 's2', dayIndex: 0, periodIndex: 0, className: 'XI-IPS', subject: 'ASWAJA', teacherId: 't1', combinedGroupId: 'grp-1' },
    { id: 's3', dayIndex: 0, periodIndex: 1, className: 'XI-IPA', subject: 'ASWAJA', teacherId: 't1', combinedGroupId: 'grp-1' },
    { id: 's4', dayIndex: 0, periodIndex: 1, className: 'XI-IPS', subject: 'ASWAJA', teacherId: 't1', combinedGroupId: 'grp-1' },
  ];

  const sessions = groupConsecutiveScheduleSessions(rawSchedules);
  assert.equal(sessions.length, 2);

  assert.equal(sessions[0].className, 'XI-IPA');
  assert.equal(sessions[0].jpCount, 2);
  assert.equal(sessions[0].periodRangeLabel, 'Jam ke-1–2');
  assert.deepEqual(sessions[0].slotIds, ['s1', 's3']);

  assert.equal(sessions[1].className, 'XI-IPS');
  assert.equal(sessions[1].jpCount, 2);
  assert.equal(sessions[1].periodRangeLabel, 'Jam ke-1–2');
  assert.deepEqual(sessions[1].slotIds, ['s2', 's4']);
});

test('groupConsecutiveScheduleSessions keeps split morning and afternoon sessions of the same class separate', () => {
  const rawSchedules = [
    { id: 's1', dayIndex: 1, periodIndex: 0, className: 'X', subject: 'Matematika', teacherId: 't1' },
    { id: 's2', dayIndex: 1, periodIndex: 1, className: 'X', subject: 'Matematika', teacherId: 't1' },
    { id: 's3', dayIndex: 1, periodIndex: 4, className: 'X', subject: 'Matematika', teacherId: 't1' },
  ];

  const sessions = groupConsecutiveScheduleSessions(rawSchedules);
  assert.equal(sessions.length, 2);
  assert.equal(sessions[0].periodRangeLabel, 'Jam ke-1–2');
  assert.equal(sessions[1].periodRangeLabel, 'Jam ke-5');
});
