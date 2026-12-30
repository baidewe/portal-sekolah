import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSkWorkloadDecisionText,
  computeSkWorkloadTotals,
  extractTeacherCurriculumWorkloadDraft,
} from './skWorkloadUtils';

test('computeSkWorkloadTotals accurately sums teaching JP + extra task equivalency JP (e.g. 12 JP + 12 JP Ka. Lab = 24 JP)', () => {
  const res = computeSkWorkloadTotals(
    [
      { subject: 'Fisika', className: 'X-IPA', hours: 6 },
      { subject: 'Fisika', className: 'XI-IPA', hours: 6 },
    ],
    [{ taskName: 'Kepala Laboratorium', detail: 'Lab IPA', hours: 12 }]
  );

  assert.equal(res.teachingJp, 12);
  assert.equal(res.extraTaskJp, 12);
  assert.equal(res.totalJp, 24);
  assert.equal(res.sanitizedTeaching.length, 2);
  assert.equal(res.sanitizedExtra.length, 1);
});

test('extractTeacherCurriculumWorkloadDraft pulls teacher loads, homeroom, and piket as fresh editable copies', () => {
  const draft = extractTeacherCurriculumWorkloadDraft('t-fisika', {
    teachingLoads: [
      { teacherId: 't-fisika', subject: 'Fisika', className: 'XI-IPA', hours: 4 },
      { teacherId: 't-fisika', subject: 'Fisika', className: 'X', hours: 4 },
      { teacherId: 'other', subject: 'Kimia', className: 'X', hours: 4 },
    ],
    homeroomTeachers: [{ teacherId: 't-fisika', className: 'XI-IPA' }],
    piketTeachers: [
      { teacherId: 't-fisika', dayIndex: 0 },
      { teacherId: 't-fisika', dayIndex: 3 },
    ],
  });

  assert.equal(draft.teachingAssignments.length, 2);
  assert.equal(draft.homeroomClass, 'XI-IPA');
  assert.deepEqual(draft.piketDays, ['Senin', 'Kamis']);
  assert.equal(draft.extraTaskEquivalencies.length, 1);
  assert.equal(draft.extraTaskEquivalencies[0].hours, 2);
  assert.ok(draft.extraTaskEquivalencies[0].taskName.includes('XI-IPA'));
});

test('buildSkWorkloadDecisionText produces clear combined JP narrative for teaching + Ka. Lab equivalency', () => {
  const text = buildSkWorkloadDecisionText({
    teachingAssignments: [{ subject: 'Biologi', className: 'XI-IPA', hours: 12 }],
    extraTaskEquivalencies: [{ taskName: 'Kepala Laboratorium', detail: 'Lab IPA', hours: 12 }],
  });

  assert.ok(text.includes('12 Jam Pelajaran (JP)'));
  assert.ok(text.includes('Kepala Laboratorium (ekuivalensi 12 JP/minggu)'));
  assert.ok(text.includes('24 JP per minggu'));
});
