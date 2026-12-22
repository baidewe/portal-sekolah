import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildAcceptanceBenefitPatch,
  buildVoucherRedemptionPatch,
} from './services/AdmissionSelectionService';
import { ApplicantStatus } from './entities/Applicant';

test('buildAcceptanceBenefitPatch issues 1 unique voucher code when SELECTED and issueVoucher=true', () => {
  const now = new Date('2026-12-22T10:00:00+07:00').getTime();
  const patch = buildAcceptanceBenefitPatch({
    status: ApplicantStatus.SELECTED,
    academicYear: '2027/2028',
    acceptanceMessage: 'Selamat! Gratis 1 Stel Seragam. Tunjukkan ke TU.',
    issueVoucher: true,
    voucherTitle: 'Gratis 1 Stel Seragam',
    voucherValidityDays: 14,
    now,
  });

  assert.equal(patch.acceptanceMessage, 'Selamat! Gratis 1 Stel Seragam. Tunjukkan ke TU.');
  assert.equal(patch.voucherTitle, 'Gratis 1 Stel Seragam');
  assert.match(String(patch.voucherCode), /^KPN-27-[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{6}$/);
  assert.equal(patch.voucherExpiresAt, now + 14 * 24 * 60 * 60 * 1000);
});

test('buildAcceptanceBenefitPatch preserves existingVoucherCode (idempotent 1 coupon per student)', () => {
  const patch = buildAcceptanceBenefitPatch({
    status: ApplicantStatus.SELECTED,
    academicYear: '2027/2028',
    acceptanceMessage: 'Pesan diperbarui',
    issueVoucher: true,
    voucherTitle: 'Gratis Seragam',
    existingVoucherCode: 'KPN-27-KEEP99',
    existingVoucherExpiresAt: 1900000000000,
    now: 1800000000000,
  });

  assert.equal(patch.voucherCode, 'KPN-27-KEEP99');
  assert.equal(patch.voucherExpiresAt, 1900000000000);
});

test('buildAcceptanceBenefitPatch omits voucher fields when issueVoucher=false and message empty (Zero Dummy Data)', () => {
  const patch = buildAcceptanceBenefitPatch({
    status: ApplicantStatus.SELECTED,
    academicYear: '2027/2028',
    issueVoucher: false,
    acceptanceMessage: '   ',
  });

  assert.equal(patch.voucherCode, undefined);
  assert.equal(patch.voucherTitle, undefined);
  assert.equal(patch.acceptanceMessage, undefined);
});

test('buildVoucherRedemptionPatch enforces single-use redemption and rejects missing or already-redeemed vouchers', () => {
  const missing = buildVoucherRedemptionPatch({
    voucherCode: '',
    voucherRedeemedAt: null,
    actorName: 'TU Sekolah',
    now: 1800000000000,
  });
  assert.equal(missing.ok, false);

  const first = buildVoucherRedemptionPatch({
    voucherCode: 'KPN-27-ABC123',
    voucherRedeemedAt: null,
    actorName: 'Bu Ani (TU)',
    now: 1800000000000,
  });
  assert.equal(first.ok, true);
  assert.equal(first.patch?.voucherRedeemedAt, 1800000000000);
  assert.equal(first.patch?.voucherRedeemedBy, 'Bu Ani (TU)');

  const duplicate = buildVoucherRedemptionPatch({
    voucherCode: 'KPN-27-ABC123',
    voucherRedeemedAt: 1800000000000,
    actorName: 'Petugas Lain',
    now: 1800000050000,
  });
  assert.equal(duplicate.ok, false);
});

test('buildVoucherRedemptionPatch rejects expired vouchers', () => {
  const expired = buildVoucherRedemptionPatch({
    voucherCode: 'KPN-27-EXP001',
    voucherRedeemedAt: null,
    voucherExpiresAt: 1700000000000,
    actorName: 'Bu Ani (TU)',
    now: 1800000000000,
  });
  assert.equal(expired.ok, false);
  assert.match(String(expired.error), /kedaluwarsa/i);
});
