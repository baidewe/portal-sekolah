import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSkWorkloadDecisionText,
  computeSkWorkloadTotals,
  extractTeacherCurriculumWorkloadDraft,
} from './skWorkloadUtils';

test('computeSkWorkloadTotals accurately sums teaching JTM + Utama 12 JTM (12 + 12 = 24 JTM -> MEETS_24)', () => {
  const res = computeSkWorkloadTotals(
    [
      { subject: 'Fisika', className: 'X-IPA', hours: 6 },
      { subject: 'Fisika', className: 'XI-IPA', hours: 6 },
    ],
    [{ taskName: 'Kepala Laboratorium', detail: 'Lab IPA', hours: 12, category: 'utama_12' }]
  );

  assert.equal(res.teachingJtm, 12);
  assert.equal(res.rombelCount, 2);
  assert.equal(res.utamaJtm, 12);
  assert.equal(res.recognizedExtraJtm, 12);
  assert.equal(res.recognizedTotalJtm, 24);
  assert.equal(res.jtmComplianceStatus, 'MEETS_24');
  assert.equal(res.missingTo24Jtm, 0);
  assert.equal(res.warnings.length, 0);
});

test('Permendikdasmen 11/2025 cap: Tugas Tambahan Lain is strictly capped at 6 JTM/week with clear warning', () => {
  const res = computeSkWorkloadTotals(
    [{ subject: 'Matematika', className: 'X', hours: 18 }],
    [
      { taskName: 'Wali Kelas X', hours: 2, category: 'lain_2' },
      { taskName: 'Pembina OSIS', hours: 2, category: 'lain_2' },
      { taskName: 'Pembina Pramuka', hours: 2, category: 'lain_2' },
      { taskName: 'Koordinator P5', hours: 2, category: 'lain_2' },
    ]
  );

  assert.equal(res.rawLainJtm, 8);
  assert.equal(res.recognizedLainJtm, 6);
  assert.equal(res.isLainCapped, true);
  assert.equal(res.recognizedTotalJtm, 24);
  assert.equal(res.jtmComplianceStatus, 'MEETS_24');
  assert.ok(res.warnings.some((w) => w.includes('maksimal 6 JTM')));
});

test('Guru Wali (2 JTM) is tracked separately in 37h30m workload and does NOT inflate core 24 JTM fulfillment', () => {
  const res = computeSkWorkloadTotals(
    [{ subject: 'Biologi', className: 'XI-IPA', hours: 22 }],
    [{ taskName: 'Guru Wali', hours: 2, category: 'guru_wali' }]
  );

  assert.equal(res.teachingJtm, 22);
  assert.equal(res.guruWaliJtm, 2);
  assert.equal(res.recognizedExtraJtm, 0);
  assert.equal(res.recognizedTotalJtm, 22);
  assert.equal(res.jtmComplianceStatus, 'UNDER_24');
  assert.equal(res.missingTo24Jtm, 2);
});

test('extractTeacherCurriculumWorkloadDraft pulls teacher loads, homeroom (lain_2), and piket as fresh editable copies', () => {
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
  assert.equal(draft.extraTaskEquivalencies[0].category, 'lain_2');
  assert.equal(draft.extraTaskEquivalencies[0].hours, 2);
});

test('buildSkWorkloadDecisionText generates official KESATU/KEDUA/KETIGA diktum with JTM and correction clause', () => {
  const text = buildSkWorkloadDecisionText({
    teachingAssignments: [{ subject: 'Biologi', className: 'XI-IPA', hours: 12 }],
    extraTaskEquivalencies: [
      { taskName: 'Kepala Laboratorium', detail: 'Lab IPA', hours: 12, category: 'utama_12' },
      { taskName: 'Guru Wali', hours: 2, category: 'guru_wali' },
    ],
    academicYear: '2026/2027',
    semester: 'Genap',
  });

  assert.ok(text.includes('KESATU :'));
  assert.ok(text.includes('12 Jam Tatap Muka (JTM)'));
  assert.ok(text.includes('24 JTM per minggu'));
  assert.ok(text.includes('37 jam 30 menit'));
  assert.ok(text.includes('KEDUA :'));
  assert.ok(text.includes('KETIGA : Apabila di kemudian hari terdapat kekeliruan'));
});
