import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeNextPpdbAcademicYear,
  getPpdbTargetStartYear,
  generatePpdbVoucherCode,
  normalizeWaPhoneToIntl,
  buildWhatsAppFallbackUrl,
  buildPpdbStatusCheckUrl,
  formatPpdbStudentRegistrationWa,
  formatPpdbCommitteeNewApplicantWa,
  formatPpdbCommitteeRevisionWa,
  formatPpdbStatusUpdateWa,
} from './ppdbUtils';

test('computeNextPpdbAcademicYear increments activeAcademicYear when provided', () => {
  assert.equal(computeNextPpdbAcademicYear('2026/2027'), '2027/2028');
  assert.equal(computeNextPpdbAcademicYear('2025/2026'), '2026/2027');
});

test('computeNextPpdbAcademicYear follows Indonesian Jul-Jun academic calendar when activeAcademicYear is absent', () => {
  assert.equal(computeNextPpdbAcademicYear(null, new Date('2026-12-22T09:00:00+07:00')), '2027/2028');
  assert.equal(computeNextPpdbAcademicYear(undefined, new Date('2027-02-15T09:00:00+07:00')), '2027/2028');
  assert.equal(computeNextPpdbAcademicYear('', new Date('2027-06-30T09:00:00+07:00')), '2027/2028');
  assert.equal(computeNextPpdbAcademicYear('', new Date('2027-07-01T09:00:00+07:00')), '2028/2029');
});

test('getPpdbTargetStartYear extracts start year safely', () => {
  assert.equal(getPpdbTargetStartYear('2027/2028'), 2027);
  assert.equal(getPpdbTargetStartYear('invalid', new Date('2026-12-22T09:00:00+07:00')), 2027);
});

test('generatePpdbVoucherCode produces expected KPN-YY-XXXXXX format', () => {
  assert.equal(generatePpdbVoucherCode('2027/2028', 'A7F3K9'), 'KPN-27-A7F3K9');
  const randomCode = generatePpdbVoucherCode('2027/2028');
  assert.match(randomCode, /^KPN-27-[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{6}$/);
});

test('normalizeWaPhoneToIntl and buildWhatsAppFallbackUrl format Indonesian WA numbers safely', () => {
  assert.equal(normalizeWaPhoneToIntl('0812-3456-7890'), '6281234567890');
  assert.equal(normalizeWaPhoneToIntl('+62 812 3456 7890'), '6281234567890');
  assert.equal(normalizeWaPhoneToIntl('81234567890'), '6281234567890');
  assert.equal(
    buildWhatsAppFallbackUrl('0812-3456-7890', 'Halo Panitia'),
    'https://wa.me/6281234567890?text=Halo%20Panitia'
  );
  assert.equal(buildWhatsAppFallbackUrl('123', 'Halo'), '');
});

test('buildPpdbStatusCheckUrl handles custom domains and SaaS tenant basePaths', () => {
  assert.equal(
    buildPpdbStatusCheckUrl('https://dipowagir.sch.id/', '', 'PPDB-2027-ABC123'),
    'https://dipowagir.sch.id/ppdb?reg=PPDB-2027-ABC123'
  );
  assert.equal(
    buildPpdbStatusCheckUrl('https://eduos.id', '/s/dipowagir', 'PPDB-2027-ABC123'),
    'https://eduos.id/s/dipowagir/ppdb?reg=PPDB-2027-ABC123'
  );
});

test('WhatsApp message formatters include registration number, committee alerts, and optional acceptance coupon', () => {
  const studentMsg = formatPpdbStudentRegistrationWa({
    schoolName: 'SMA Islam Diponegoro Wagir',
    fullName: 'Budi Santoso',
    registrationNumber: 'PPDB-2027-ABC123',
    academicYear: '2027/2028',
    statusCheckUrl: 'https://dipowagir.sch.id/ppdb?reg=PPDB-2027-ABC123',
  });
  assert.match(studentMsg, /PPDB-2027-ABC123/);
  assert.match(studentMsg, /2027\/2028/);
  assert.match(studentMsg, /https:\/\/dipowagir\.sch\.id\/ppdb\?reg=PPDB-2027-ABC123/);

  const committeeMsg = formatPpdbCommitteeNewApplicantWa({
    schoolName: 'SMA Islam Diponegoro Wagir',
    fullName: 'Budi Santoso',
    schoolOrigin: 'SMPN 1 Wagir',
    applicantType: 'Reguler',
    phone: '081234567890',
    registrationNumber: 'PPDB-2027-ABC123',
    academicYear: '2027/2028',
  });
  assert.match(committeeMsg, /PENDAFTAR PPDB BARU/i);
  assert.match(committeeMsg, /Budi Santoso/);
  assert.match(committeeMsg, /SMPN 1 Wagir/);

  const revisionCommitteeMsg = formatPpdbCommitteeRevisionWa({
    schoolName: 'SMA Islam Diponegoro Wagir',
    fullName: 'Budi Santoso',
    registrationNumber: 'PPDB-2027-ABC123',
    updatedDocs: ['KK', 'KTP'],
  });
  assert.match(revisionCommitteeMsg, /REVISI BERKAS/i);
  assert.match(revisionCommitteeMsg, /KK, KTP/);

  const acceptedWithCoupon = formatPpdbStatusUpdateWa({
    schoolName: 'SMA Islam Diponegoro Wagir',
    fullName: 'Budi Santoso',
    registrationNumber: 'PPDB-2027-ABC123',
    status: 'SELECTED',
    statusCheckUrl: 'https://dipowagir.sch.id/ppdb?reg=PPDB-2027-ABC123',
    acceptanceMessage: 'Selamat! Anda berhak mendapatkan GRATIS 1 Stel Seragam. Tunjukkan kupon ini ke TU.',
    voucherCode: 'KPN-27-A7F3K9',
    voucherTitle: 'Gratis 1 Stel Seragam',
    voucherExpiresAt: new Date('2027-03-25T12:00:00+07:00').getTime(),
  });
  assert.match(acceptedWithCoupon, /DITERIMA/);
  assert.match(acceptedWithCoupon, /KPN-27-A7F3K9/);
  assert.match(acceptedWithCoupon, /Gratis 1 Stel Seragam/);
  assert.match(acceptedWithCoupon, /25\/03\/2027/);

  const acceptedNoCoupon = formatPpdbStatusUpdateWa({
    schoolName: 'SMA Islam Diponegoro Wagir',
    fullName: 'Budi Santoso',
    registrationNumber: 'PPDB-2027-ABC123',
    status: 'SELECTED',
    statusCheckUrl: 'https://dipowagir.sch.id/ppdb?reg=PPDB-2027-ABC123',
  });
  assert.match(acceptedNoCoupon, /DITERIMA/);
  assert.doesNotMatch(acceptedNoCoupon, /KODE KUPON/i);
});
