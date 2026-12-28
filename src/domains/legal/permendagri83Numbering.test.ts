import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeNextContinuousSequence,
  extractSequenceFromDocNumber,
  formatPermendagri83DocNumber,
  getDefaultClassificationForLegalKind,
  getPermendagri83Catalog,
  resolveJenjangBand,
} from './permendagri83Numbering';

test('getPermendagri83Catalog produces exact SMA 400.3.8.x codes matching Permendagri 83/2022', () => {
  const catalog = getPermendagri83Catalog('SMA', 'SMAS Islam Diponegoro Wagir');
  const codes = catalog.map((c) => c.code);
  for (const expected of [
    '400.3.8',
    '400.3.8.1',
    '400.3.8.2',
    '400.3.8.3',
    '400.3.8.4',
    '400.3.8.5',
    '400.3.8.6',
    '400.3.8.7',
    '400.3.8.8',
    '400.3.10',
    '400.3.11',
  ]) {
    assert.equal(codes.includes(expected), true, `Missing ${expected}`);
  }
  assert.equal(resolveJenjangBand('', 'SMK Negeri 1'), 'SMK');
  assert.equal(resolveJenjangBand('SMP', ''), 'SMP');
  assert.equal(resolveJenjangBand('SD', ''), 'SD');
});

test('formatPermendagri83DocNumber keeps document type infix and pads sequence cleanly', () => {
  const num1 = formatPermendagri83DocNumber({
    classificationCode: '400.3.8.1',
    sequenceNumber: 1,
    infix: 'SK-KBM',
    schoolShortCode: 'SMAIDIPWA',
    issuedDate: '2026-12-28',
  });
  assert.equal(num1, '400.3.8.1/001/SK-KBM/SMAIDIPWA/XII/2026');

  const num2 = formatPermendagri83DocNumber({
    classificationCode: '400.3.8.6',
    sequenceNumber: 2,
    infix: 'ST',
    schoolShortCode: 'SMAIDIPWA',
    issuedDate: '2026-12-28',
  });
  assert.equal(num2, '400.3.8.6/002/ST/SMAIDIPWA/XII/2026');

  const num3 = formatPermendagri83DocNumber({
    classificationCode: '400.3.8',
    sequenceNumber: 3,
    infix: 'SU',
    schoolShortCode: 'SMAIDIPWA',
    issuedDate: '2026-01-05',
  });
  assert.equal(num3, '400.3.8/003/SU/SMAIDIPWA/I/2026');
});

test('computeNextContinuousSequence continues sequentially across mixed letters and SKs and resets next year', () => {
  assert.equal(extractSequenceFromDocNumber('400.3.8/004/SU/SMAIDIPWA/XII/2026', '2026'), 4);
  assert.equal(extractSequenceFromDocNumber('400.3.8/004/SU/SMAIDIPWA/XII/2026', '2027'), 0);

  // Letter #001 -> SK #002 -> Surat Tugas #003 => next MUST be 4!
  const next2026 = computeNextContinuousSequence({
    year: '2026',
    configLastSeq: 2,
    existingDocNumbers: [
      { docNumber: '400.3.8/001/SU/SMAIDIPWA/XII/2026' },
      { docNumber: '400.3.8.1/002/SK-KBM/SMAIDIPWA/XII/2026' },
      { docNumber: '400.3.8.6/003/ST/SMAIDIPWA/XII/2026' },
    ],
  });
  assert.equal(next2026, 4);

  // New calendar year 2027 resets cleanly to 1
  const next2027 = computeNextContinuousSequence({
    year: '2027',
    configLastSeq: 0,
    existingDocNumbers: [
      { docNumber: '400.3.8/001/SU/SMAIDIPWA/XII/2026' },
      { docNumber: '400.3.8.6/003/ST/SMAIDIPWA/XII/2026' },
    ],
  });
  assert.equal(next2027, 1);
});

test('getDefaultClassificationForLegalKind maps SK Mengajar & Wali Kelas to Kurikulum (.1)', () => {
  const skKbm = getDefaultClassificationForLegalKind('SK_TUGAS_MENGAJAR', 'SMA', '');
  assert.equal(skKbm.classificationCode, '400.3.8.1');
  assert.equal(skKbm.infix, 'SK-KBM');

  const skWali = getDefaultClassificationForLegalKind('SK_WALI_KELAS', 'SMA', '');
  assert.equal(skWali.classificationCode, '400.3.8.1');
  assert.equal(skWali.infix, 'SK');
});
