import test from 'node:test';
import assert from 'node:assert/strict';
import { isDelegationEffective, resolveCbtCapabilities } from './cbtAccessUtils';

test('Waka Kurikulum gets full CBT & delegation authority', () => {
  const caps = resolveCbtCapabilities({ schoolRoles: ['curriculum'] });
  assert.equal(caps.canManageDelegations, true);
  assert.equal(caps.canManageRoomsAndSchedules, true);
  assert.equal(caps.canSyncAndPrintCredentials, true);
  assert.equal(caps.canConfigureSessions, true);
  assert.equal(caps.canControlTokensAndStatus, true);
  assert.equal(caps.canProctorAllRooms, true);
  assert.equal(caps.canReviewAllQuestionBanks, true);
});

test('Delegated Panitia Ujian (COMMITTEE) gets full exam ops EXCEPT re-delegation', () => {
  const now = 1_700_000_000_000;
  const caps = resolveCbtCapabilities({
    schoolRoles: ['teacher'],
    delegation: { delegationLevel: 'COMMITTEE', isActive: true, expiresAt: now + 86_400_000 },
    nowMs: now,
  });
  assert.equal(caps.canManageDelegations, false);
  assert.equal(caps.canManageRoomsAndSchedules, true);
  assert.equal(caps.canSyncAndPrintCredentials, true);
  assert.equal(caps.canConfigureSessions, true);
  assert.equal(caps.canControlTokensAndStatus, true);
  assert.equal(caps.canProctorAllRooms, true);
  assert.equal(caps.canReviewAllQuestionBanks, true);
  assert.equal(caps.delegationLevel, 'COMMITTEE');
});

test('Delegated Operator CBT (OPERATOR) can sync/print cards, rotate tokens & proctor, NOT alter rooms/schedules/sessions/banks', () => {
  const now = 1_700_000_000_000;
  const caps = resolveCbtCapabilities({
    schoolRoles: ['tu'],
    delegation: { delegationLevel: 'OPERATOR', isActive: true, expiresAt: null },
    nowMs: now,
  });
  assert.equal(caps.canManageDelegations, false);
  assert.equal(caps.canManageRoomsAndSchedules, false);
  assert.equal(caps.canConfigureSessions, false);
  assert.equal(caps.canReviewAllQuestionBanks, false);

  assert.equal(caps.canSyncAndPrintCredentials, true);
  assert.equal(caps.canControlTokensAndStatus, true);
  assert.equal(caps.canProctorAllRooms, true);
  assert.equal(caps.delegationLevel, 'OPERATOR');
});

test('Expired or revoked delegation automatically strips all elevated CBT privileges', () => {
  const now = 1_700_000_000_000;
  assert.equal(
    isDelegationEffective({ delegationLevel: 'COMMITTEE', isActive: true, expiresAt: now - 1000 }, now),
    false
  );
  assert.equal(
    isDelegationEffective({ delegationLevel: 'OPERATOR', isActive: false, expiresAt: now + 99999 }, now),
    false
  );

  const expiredCaps = resolveCbtCapabilities({
    schoolRoles: ['teacher'],
    delegation: { delegationLevel: 'COMMITTEE', isActive: true, expiresAt: now - 5000 },
    nowMs: now,
  });
  assert.equal(expiredCaps.canControlTokensAndStatus, false);
  assert.equal(expiredCaps.canSyncAndPrintCredentials, false);
  assert.equal(expiredCaps.hasActiveDelegation, false);
  assert.equal(expiredCaps.delegationLevel, null);
});

test('Permanent exam_committee role grants COMMITTEE capabilities even without a delegation row', () => {
  const caps = resolveCbtCapabilities({ schoolRoles: ['teacher', 'exam_committee'] });
  assert.equal(caps.canManageRoomsAndSchedules, true);
  assert.equal(caps.canConfigureSessions, true);
  assert.equal(caps.canControlTokensAndStatus, true);
  assert.equal(caps.canManageDelegations, false);
  assert.equal(caps.delegationLevel, 'COMMITTEE');
});
