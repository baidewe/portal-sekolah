import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildMailMergeBatchItems,
  isDatabaseBoundVariable,
  normalizeUserDocToMailMergeRecipient,
  resolveDefaultBatchNumberingPolicy,
} from './letterMailMergeUtils';

test('isDatabaseBoundVariable distinguishes student/teacher identity vars from shared event vars', () => {
  assert.equal(isDatabaseBoundVariable('nama_siswa', 'student'), true);
  assert.equal(isDatabaseBoundVariable('kelas', 'student'), true);
  assert.equal(isDatabaseBoundVariable('nisn', 'student'), true);
  assert.equal(isDatabaseBoundVariable('nama_orang_tua', 'student'), true);
  assert.equal(isDatabaseBoundVariable('hari_tanggal_kegiatan', 'student'), false);
  assert.equal(isDatabaseBoundVariable('waktu_kegiatan', 'student'), false);
  assert.equal(isDatabaseBoundVariable('tempat_kegiatan', 'student'), false);
  assert.equal(isDatabaseBoundVariable('acara', 'student'), false);

  assert.equal(isDatabaseBoundVariable('nama_guru', 'teacher'), true);
  assert.equal(isDatabaseBoundVariable('nip', 'teacher'), true);
  assert.equal(isDatabaseBoundVariable('kelas', 'teacher'), false);
});

test('buildMailMergeBatchItems supports shared single number for Undangan Raport (all students)', () => {
  const s1 = normalizeUserDocToMailMergeRecipient(
    { id: 'stu_1', name: 'CAHYONE ADHI RAGIL', className: 'X', nisn: '0117623981', fatherName: 'Budi Santoso' },
    'student'
  );
  const s2 = normalizeUserDocToMailMergeRecipient(
    { id: 'stu_2', name: 'SITI AMINAH', className: 'XI-IPA', nisn: '0117623982' },
    'student'
  );

  assert.equal(resolveDefaultBatchNumberingPolicy('UND'), 'shared_single');
  assert.equal(resolveDefaultBatchNumberingPolicy('SKET'), 'sequential_per_recipient');

  const res = buildMailMergeBatchItems({
    templateContent:
      'Dengan hormat,\nKami mengundang Orang Tua dari {{nama_siswa}} ({{kelas}}) pada {{hari_tanggal_kegiatan}} untuk {{acara}}.',
    sharedVariables: {
      hari_tanggal_kegiatan: 'Sabtu, 20 Desember 2026',
      acara: 'Pengambilan Raport Semester Ganjil',
    },
    recipients: [s1, s2],
    tujuanStyle: 'parent_of_student',
    numberingPolicy: 'shared_single',
    classificationCode: '000.1.5',
    docTypeInfix: 'UND',
    schoolShortCode: 'SMAIDIPWA',
    issuedDate: '2026-12-18',
    startSequenceNumber: 5,
  });

  assert.equal(res.items.length, 2);
  assert.equal(res.highestSequenceUsed, 5, 'Shared invitation must consume only 1 continuous sequence number');
  assert.equal(res.items[0].nomor, '000.1.5/005/UND/SMAIDIPWA/XII/2026');
  assert.equal(res.items[1].nomor, '000.1.5/005/UND/SMAIDIPWA/XII/2026');
  assert.match(res.items[0].tujuan, /CAHYONE ADHI RAGIL \(Kelas X\) — Bpk\/Ibu Budi Santoso/);
  assert.match(res.items[0].content, /CAHYONE ADHI RAGIL \(X\)/);
  assert.match(res.items[1].content, /SITI AMINAH \(XI-IPA\)/);
  assert.match(res.items[1].content, /Pengambilan Raport Semester Ganjil/);
});

test('buildMailMergeBatchItems supports sequential individual numbers for SKET PIP batch', () => {
  const s1 = normalizeUserDocToMailMergeRecipient({ id: 'stu_1', name: 'ANDI', className: 'X', nisn: '1001' }, 'student');
  const s2 = normalizeUserDocToMailMergeRecipient({ id: 'stu_2', name: 'BUDI', className: 'X', nisn: '1002' }, 'student');
  const s3 = normalizeUserDocToMailMergeRecipient({ id: 'stu_3', name: 'CITRA', className: 'XI', nisn: '1003' }, 'student');

  const res = buildMailMergeBatchItems({
    templateContent: 'Menerangkan bahwa {{nama_siswa}} (NISN {{nisn}}, Kelas {{kelas}}) adalah penerima PIP.',
    sharedVariables: {},
    recipients: [s1, s2, s3],
    tujuanStyle: 'student_direct',
    numberingPolicy: 'sequential_per_recipient',
    classificationCode: '400.3.8.8',
    docTypeInfix: 'SKET',
    schoolShortCode: 'SMAIDIPWA',
    issuedDate: '2026-12-20',
    startSequenceNumber: 6,
  });

  assert.equal(res.highestSequenceUsed, 8);
  assert.equal(res.items[0].nomor, '400.3.8.8/006/SKET/SMAIDIPWA/XII/2026');
  assert.equal(res.items[1].nomor, '400.3.8.8/007/SKET/SMAIDIPWA/XII/2026');
  assert.equal(res.items[2].nomor, '400.3.8.8/008/SKET/SMAIDIPWA/XII/2026');
});
