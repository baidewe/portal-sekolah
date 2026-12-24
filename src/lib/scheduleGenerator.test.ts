import test from 'node:test';
import assert from 'node:assert/strict';
import { generateSchedule } from './scheduleGenerator';

test('generateSchedule places combined-class group loads synchronously in the exact same dayIndex and periodIndex', () => {
  const loads = [
    {
      id: 'l1',
      className: 'XI-IPA',
      subject: 'ASWAJA',
      teacherId: 't1',
      hours: 2,
      combinedGroupId: 'grp-aswaja',
      combinedNote: 'Gabung Aula',
    },
    {
      id: 'l2',
      className: 'XI-IPS',
      subject: 'ASWAJA',
      teacherId: 't1',
      hours: 2,
      combinedGroupId: 'grp-aswaja',
      combinedNote: 'Gabung Aula',
    },
  ];
  const teachers = [{ uid: 't1', name: 'Guru A', maxHours: 24, timeOff: ['0-0', '0-1'] }];

  const result = generateSchedule(loads, teachers, 2, 2);
  assert.equal(result.length, 4);

  const ipaSlots = result
    .filter((s) => s.className === 'XI-IPA')
    .map((s) => `${s.dayIndex}-${s.periodIndex}`)
    .sort();
  const ipsSlots = result
    .filter((s) => s.className === 'XI-IPS')
    .map((s) => `${s.dayIndex}-${s.periodIndex}`)
    .sort();

  assert.deepEqual(ipaSlots, ipsSlots);
  // Must respect time-off (day 0 blocked -> must be on day 1)
  assert.deepEqual(ipaSlots, ['1-0', '1-1']);
  assert.ok(result.every((s) => s.combinedGroupId === 'grp-aswaja' && s.combinedNote === 'Gabung Aula'));
});

test('generateSchedule still prevents teacher double-booking for non-combined loads', () => {
  const loads = [
    { id: 'l1', className: 'XI-IPA', subject: 'Fisika', teacherId: 't1', hours: 2 },
    { id: 'l2', className: 'XI-IPS', subject: 'Fisika', teacherId: 't1', hours: 2 },
  ];
  const teachers = [{ uid: 't1', name: 'Guru A', maxHours: 24, timeOff: [] }];

  const result = generateSchedule(loads, teachers, 2, 2);
  assert.equal(result.length, 4);

  const slotsByTeacher = new Set(result.map((s) => `${s.dayIndex}-${s.periodIndex}`));
  assert.equal(slotsByTeacher.size, 4);
});

test('generateSchedule handles unequal hours in a combined group by pairing shared hours and scheduling remainder individually', () => {
  const loads = [
    { id: 'l1', className: 'XI-IPA', subject: 'Seni Budaya', teacherId: 't1', hours: 2, combinedGroupId: 'grp-sb' },
    { id: 'l2', className: 'XI-IPS', subject: 'Seni Budaya', teacherId: 't1', hours: 3, combinedGroupId: 'grp-sb' },
  ];
  const teachers = [{ uid: 't1', name: 'Guru Seni', maxHours: 24, timeOff: [] }];

  const result = generateSchedule(loads, teachers, 3, 3);
  assert.equal(result.length, 5);

  const combinedItems = result.filter((s) => s.combinedGroupId === 'grp-sb');
  assert.equal(combinedItems.length, 4);
  const ipaCombined = combinedItems.filter((s) => s.className === 'XI-IPA').map((s) => `${s.dayIndex}-${s.periodIndex}`).sort();
  const ipsCombined = combinedItems.filter((s) => s.className === 'XI-IPS').map((s) => `${s.dayIndex}-${s.periodIndex}`).sort();
  assert.deepEqual(ipaCombined, ipsCombined);

  const remainder = result.filter((s) => !s.combinedGroupId);
  assert.equal(remainder.length, 1);
  assert.equal(remainder[0].className, 'XI-IPS');
});
