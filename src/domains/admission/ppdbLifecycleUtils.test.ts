import test from 'node:test';
import assert from 'node:assert/strict';
import {
  detectPpdbFileTypeFromMagicBytes,
  evaluateConversionEligibility,
  buildConvertedStudentRecords,
  buildWithdrawalPlan,
  canSafelyDeleteUserAccount,
} from './ppdbLifecycleUtils';

test('detectPpdbFileTypeFromMagicBytes recognizes JPEG, PNG, WEBP, and PDF even with mobile non-standard MIME types and rejects disguised files', () => {
  const jpegBuf = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01]);
  const pngBuf = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]);
  const webpBuf = Buffer.concat([Buffer.from('RIFF'), Buffer.from([0, 0, 0, 0]), Buffer.from('WEBP'), Buffer.from([0, 0])]);
  const pdfBuf = Buffer.from('%PDF-1.7\n1 0 obj\n');
  const htmlSpoof = Buffer.from('<html><script>alert(1)</script></html>');

  // Non-standard Android MIME (image/jpg, application/octet-stream, empty)
  assert.deepEqual(detectPpdbFileTypeFromMagicBytes(jpegBuf, 'image/jpg'), { mimeType: 'image/jpeg', ext: 'jpg' });
  assert.deepEqual(detectPpdbFileTypeFromMagicBytes(jpegBuf, 'application/octet-stream'), { mimeType: 'image/jpeg', ext: 'jpg' });
  assert.deepEqual(detectPpdbFileTypeFromMagicBytes(jpegBuf, ''), { mimeType: 'image/jpeg', ext: 'jpg' });
  assert.deepEqual(detectPpdbFileTypeFromMagicBytes(pngBuf, 'image/png'), { mimeType: 'image/png', ext: 'png' });
  assert.deepEqual(detectPpdbFileTypeFromMagicBytes(webpBuf, 'image/webp'), { mimeType: 'image/webp', ext: 'webp' });
  assert.deepEqual(detectPpdbFileTypeFromMagicBytes(pdfBuf, 'application/pdf'), { mimeType: 'application/pdf', ext: 'pdf' });

  // Disguised HTML claiming to be JPEG must be rejected
  assert.equal(detectPpdbFileTypeFromMagicBytes(htmlSpoof, 'image/jpeg'), null);
  assert.equal(detectPpdbFileTypeFromMagicBytes(Buffer.from('short'), 'image/jpeg'), null);
});

test('buildConvertedStudentRecords creates a new tenant-scoped student account for PUBLIC_DIRECT_FORM applicants (createdBy=public_ppdb)', () => {
  const applicant = {
    id: 'app-pub-1',
    tenantId: 'dipowagir',
    registrationNumber: 'PPDB-2026-0001',
    academicYear: '2026/2027',
    status: 'ENROLLED',
    reRegistrationStatus: 'COMPLETED',
    fullName: 'Siti Aminah',
    nationalId: '3507011234560001',
    nisn: '0091234567',
    birthPlace: 'Malang',
    birthDate: '2010-05-12',
    gender: 'P',
    address: 'Desa Wagir RT 02 RW 01',
    phone: '081234567890',
    parentName: 'Budi Santoso',
    email: 'siti@example.com',
    schoolOrigin: 'SMPN 1 Wagir',
    source: 'PUBLIC_DIRECT_FORM',
    createdBy: 'public_ppdb',
  };

  const eligibility = evaluateConversionEligibility(applicant, null, { autoCompleteReRegistration: false });
  assert.equal(eligibility.ok, true);

  const built = buildConvertedStudentRecords({
    applicant,
    tenantId: 'dipowagir',
    existingUser: null,
    assignedClassName: 'X',
    actorUid: 'admin-1',
    now: 1700000000000,
  });

  assert.equal(built.studentUid, 'ppdb_stu_app-pub-1');
  assert.equal(built.userDoc.role, 'student');
  assert.equal(built.userDoc.tenantId, 'dipowagir');
  assert.equal(built.userDoc.className, 'X');
  assert.equal(built.userDoc.nisn, '0091234567');
  assert.equal(built.userDoc.conversionCompleted, true);
  assert.equal(built.userDoc.ppdbApplicantId, 'app-pub-1');
  assert.equal(built.membershipDoc.role, 'student');
  assert.equal(built.membershipDoc.tenantId, 'dipowagir');
  assert.equal(built.academicProfileDoc.status, 'active');
  assert.equal(built.applicantPatch.convertedStudentUid, 'ppdb_stu_app-pub-1');
});

test('evaluateConversionEligibility allows SELECTED with autoCompleteReRegistration and blocks WITHDRAWN or already converted', () => {
  const selectedApp = { id: 'a1', status: 'SELECTED', reRegistrationStatus: 'PENDING' };
  assert.equal(evaluateConversionEligibility(selectedApp, null, { autoCompleteReRegistration: false }).ok, false);
  assert.equal(evaluateConversionEligibility(selectedApp, null, { autoCompleteReRegistration: true }).ok, true);

  const withdrawnApp = { id: 'a2', status: 'WITHDRAWN', reRegistrationStatus: 'EXPIRED' };
  assert.equal(evaluateConversionEligibility(withdrawnApp, null, { autoCompleteReRegistration: true }).ok, false);

  const alreadyConverted = { id: 'a3', status: 'ENROLLED', reRegistrationStatus: 'COMPLETED', convertedStudentUid: 'ppdb_stu_a3' };
  assert.equal(evaluateConversionEligibility(alreadyConverted, null, { autoCompleteReRegistration: true }).ok, false);
});

test('buildWithdrawalPlan voids unredeemed voucher, marks WITHDRAWN, and safely deletes or deactivates student data without touching staff accounts', () => {
  const applicant = {
    id: 'app-1',
    tenantId: 'dipowagir',
    status: 'ENROLLED',
    reRegistrationStatus: 'COMPLETED',
    fullName: 'Ahmad Fauzi',
    convertedStudentUid: 'ppdb_stu_app-1',
    voucherCode: 'VCH-1234',
    voucherRedeemedAt: null,
  };
  const pureStudentUser = {
    uid: 'ppdb_stu_app-1',
    role: 'student',
    roles: ['student'],
    ppdbApplicantId: 'app-1',
    className: 'X',
    conversionCompleted: true,
  };

  assert.equal(canSafelyDeleteUserAccount(pureStudentUser), true);
  assert.equal(canSafelyDeleteUserAccount({ uid: 'u1', role: 'teacher', roles: ['teacher', 'student'] }), false);

  const deletePlan = buildWithdrawalPlan({
    applicant,
    existingUser: pureStudentUser,
    reason: 'Pindah domisili ikut orang tua ke luar kota',
    actorUid: 'tu-1',
    actorName: 'Panitia TU',
    studentDataAction: 'delete',
    now: 1700000100000,
  });

  assert.equal(deletePlan.applicantPatch.status, 'WITHDRAWN');
  assert.equal(deletePlan.applicantPatch.reRegistrationStatus, 'EXPIRED');
  assert.equal(deletePlan.applicantPatch.voucherVoidedAt, 1700000100000);
  assert.equal(deletePlan.applicantPatch.withdrawnReason, 'Pindah domisili ikut orang tua ke luar kota');
  assert.equal(deletePlan.studentAction, 'delete');
  assert.equal(deletePlan.targetStudentUid, 'ppdb_stu_app-1');

  const deactivatePlan = buildWithdrawalPlan({
    applicant,
    existingUser: pureStudentUser,
    reason: 'Mengundurkan diri setelah daftar ulang',
    actorUid: 'tu-1',
    actorName: 'Panitia TU',
    studentDataAction: 'deactivate',
    now: 1700000200000,
  });
  assert.equal(deactivatePlan.studentAction, 'deactivate');
  assert.equal(deactivatePlan.deactivatedUserPatch?.role, 'withdrawn_student');
  assert.equal(deactivatePlan.deactivatedUserPatch?.conversionCompleted, false);
  assert.equal('className' in (deactivatePlan.deactivatedUserPatch || {}), false);
});
