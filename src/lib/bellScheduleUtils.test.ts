import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createRamadhanPreset,
  isSpecialTimeModeActive,
  resolveEffectiveBellConfig,
  buildDayBellTimeline,
  getPeriodClockRange,
  type BellScheduleConfig,
  type SpecialTimeModeConfig,
} from './bellScheduleUtils';

const BASE_CONFIG: BellScheduleConfig = {
  startTime: '07:00',
  periodDuration: 45,
  breakCount: 2,
  breakDuration: 15,
  break1AfterPeriod: 4,
  break2AfterPeriod: 6,
  fridayStartTime: '07:00',
  fridayPeriodDuration: 35,
  fridayBreakCount: 2,
  fridayBreakDuration: 15,
  fridayBreak1AfterPeriod: 4,
  fridayBreak2AfterPeriod: 6,
};

test('isSpecialTimeModeActive handles off, manual, and inclusive date_range modes safely', () => {
  assert.equal(isSpecialTimeModeActive(undefined, '2027-02-20'), false);
  assert.equal(isSpecialTimeModeActive({ mode: 'off', label: 'Mode Ramadhan' }, '2027-02-20'), false);
  assert.equal(isSpecialTimeModeActive({ mode: 'manual', label: 'Mode Ramadhan' }, '2027-02-20'), true);

  const rangeCfg: SpecialTimeModeConfig = {
    mode: 'date_range',
    label: 'Mode Ramadhan',
    startDate: '2027-02-18',
    endDate: '2027-03-19',
  };
  assert.equal(isSpecialTimeModeActive(rangeCfg, '2027-02-17'), false);
  assert.equal(isSpecialTimeModeActive(rangeCfg, '2027-02-18'), true);
  assert.equal(isSpecialTimeModeActive(rangeCfg, '2027-03-01'), true);
  assert.equal(isSpecialTimeModeActive(rangeCfg, '2027-03-19'), true);
  assert.equal(isSpecialTimeModeActive(rangeCfg, '2027-03-20'), false);

  // Missing or inverted date_range stays safely inactive
  assert.equal(
    isSpecialTimeModeActive({ mode: 'date_range', label: 'Ramadhan', startDate: '2027-03-20', endDate: '2027-02-18' }, '2027-03-01'),
    false
  );
  assert.equal(
    isSpecialTimeModeActive({ mode: 'date_range', label: 'Ramadhan', startDate: '', endDate: '2027-03-19' }, '2027-03-01'),
    false
  );
});

test('createRamadhanPreset builds shorter JP and break defaults while preserving safe bounds', () => {
  const preset = createRamadhanPreset(BASE_CONFIG);
  assert.equal(preset.label, 'Mode Ramadhan');
  assert.equal(preset.periodDuration, 30);
  assert.equal(preset.fridayPeriodDuration, 25);
  assert.equal(preset.breakCount, 1);
  assert.equal(preset.breakDuration, 10);
  assert.equal(preset.break1AfterPeriod, 4);
});

test('resolveEffectiveBellConfig switches between normal and special schedules and honors forceMode for PDF pre-print', () => {
  const ramadhan: SpecialTimeModeConfig = {
    ...createRamadhanPreset(BASE_CONFIG),
    mode: 'date_range',
    startDate: '2027-02-18',
    endDate: '2027-03-19',
    startTime: '07:30',
    periodDuration: 30,
    breakCount: 1,
    breakDuration: 10,
    break1AfterPeriod: 4,
  };

  const onNormalDay = resolveEffectiveBellConfig(
    { ...BASE_CONFIG, specialTimeMode: ramadhan },
    { dateIso: '2027-01-15' }
  );
  assert.equal(onNormalDay.isSpecialActive, false);
  assert.equal(onNormalDay.bell.startTime, '07:00');
  assert.equal(onNormalDay.bell.periodDuration, 45);

  const onRamadhanDay = resolveEffectiveBellConfig(
    { ...BASE_CONFIG, specialTimeMode: ramadhan },
    { dateIso: '2027-02-25' }
  );
  assert.equal(onRamadhanDay.isSpecialActive, true);
  assert.equal(onRamadhanDay.activeLabel, 'Mode Ramadhan');
  assert.equal(onRamadhanDay.bell.startTime, '07:30');
  assert.equal(onRamadhanDay.bell.periodDuration, 30);
  assert.equal(onRamadhanDay.bell.breakCount, 1);

  const forcedForPrePrint = resolveEffectiveBellConfig(
    { ...BASE_CONFIG, specialTimeMode: ramadhan },
    { dateIso: '2027-01-15', forceMode: 'special' }
  );
  assert.equal(forcedForPrePrint.isSpecialActive, true);
  assert.equal(forcedForPrePrint.bell.periodDuration, 30);

  const forcedNormal = resolveEffectiveBellConfig(
    { ...BASE_CONFIG, specialTimeMode: ramadhan },
    { dateIso: '2027-02-25', forceMode: 'normal' }
  );
  assert.equal(forcedNormal.isSpecialActive, false);
  assert.equal(forcedNormal.bell.periodDuration, 45);
});

test('buildDayBellTimeline and getPeriodClockRange compute exact period times, shifted breaks, and dismissal time', () => {
  const normalTimeline = buildDayBellTimeline(BASE_CONFIG, { isFriday: false, periodsPerDay: 8 });
  // 07:00 + 8*45m (360m) + 2*15m (30m) = 07:00 + 6h30m = 13:30
  assert.equal(normalTimeline.endTime, '13:30');
  assert.equal(normalTimeline.rows.filter((r) => r.type === 'break').length, 2);

  const ramadhanBell: BellScheduleConfig = {
    ...BASE_CONFIG,
    startTime: '07:30',
    periodDuration: 30,
    breakCount: 1,
    breakDuration: 15,
    break1AfterPeriod: 3, // shifted break after period 3!
  };
  const ramadhanTimeline = buildDayBellTimeline(ramadhanBell, { isFriday: false, periodsPerDay: 8 });
  // 07:30 + 8*30m (240m) + 1*15m = 07:30 + 4h15m = 11:45
  assert.equal(ramadhanTimeline.endTime, '11:45');
  assert.equal(ramadhanTimeline.rows.filter((r) => r.type === 'break').length, 1);
  const breakRow = ramadhanTimeline.rows.find((r) => r.type === 'break')!;
  assert.equal(breakRow.startTime, '09:00');
  assert.equal(breakRow.endTime, '09:15');

  // Period 1-2 (indices 0..1): 07:30 - 08:30
  assert.equal(
    getPeriodClockRange(ramadhanBell, { isFriday: false, startPeriodIndex: 0, endPeriodIndex: 1 }),
    '07:30 - 08:30'
  );
  // Period 3-4 (indices 2..3) spans break after period 3 (09:00-09:15): 08:30 - 09:45
  assert.equal(
    getPeriodClockRange(ramadhanBell, { isFriday: false, startPeriodIndex: 2, endPeriodIndex: 3 }),
    '08:30 - 09:45'
  );
  // Period 4 (index 3) starts after break at 09:15 - 09:45
  assert.equal(
    getPeriodClockRange(ramadhanBell, { isFriday: false, startPeriodIndex: 3 }),
    '09:15 - 09:45'
  );
});
