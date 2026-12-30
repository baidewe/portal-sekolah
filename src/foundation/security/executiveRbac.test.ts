import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isExplicitPrincipalOrPlatform,
  hasPrincipalRole,
  canSwitchToRole,
  canImpersonateSandboxPersona,
  validatePrincipalRoleMutation,
  PRINCIPAL_SENSITIVE_COLLECTION_SET,
} from './executiveRbac';

test('Zero-Trust Principal check blocks pure super_admin AND platform staff without explicit admin/principal', () => {
  assert.equal(hasPrincipalRole(['super_admin']), false);
  assert.equal(hasPrincipalRole(['super_admin', 'tu', 'teacher']), false);
  assert.equal(hasPrincipalRole(['platform_admin']), false);
  assert.equal(hasPrincipalRole(['platform_engineer', 'super_admin']), false);
  assert.equal(isExplicitPrincipalOrPlatform(['platform_admin']), false);
  assert.equal(isExplicitPrincipalOrPlatform(['platform_engineer']), false);

  assert.equal(hasPrincipalRole(['admin']), true);
  assert.equal(hasPrincipalRole(['principal']), true);
  assert.equal(hasPrincipalRole(['super_admin', 'admin']), true);
  assert.equal(isExplicitPrincipalOrPlatform(['admin']), true);
});

test('canSwitchToRole blocks pure super_admin and platform staff from switching to Kepala Sekolah (admin/principal)', () => {
  assert.equal(canSwitchToRole(['super_admin'], 'admin'), false);
  assert.equal(canSwitchToRole(['super_admin'], 'principal'), false);
  assert.equal(canSwitchToRole(['super_admin'], 'platform_admin'), false);
  assert.equal(canSwitchToRole(['platform_admin', 'super_admin'], 'admin'), false);
  assert.equal(canSwitchToRole(['platform_engineer', 'super_admin'], 'admin'), false);

  // Pure Platform staff WITHOUT explicit school role get ZERO automatic school role switching
  assert.equal(canSwitchToRole(['platform_admin'], 'admin'), false);
  assert.equal(canSwitchToRole(['platform_admin'], 'super_admin'), false);
  assert.equal(canSwitchToRole(['platform_admin'], 'teacher'), false);
  assert.equal(canSwitchToRole(['platform_admin'], 'curriculum'), false);
  assert.equal(canSwitchToRole(['platform_engineer'], 'tu'), false);

  // Operational school roles remain accessible for explicit School Admin (super_admin) troubleshooting
  assert.equal(canSwitchToRole(['super_admin'], 'super_admin'), true);
  assert.equal(canSwitchToRole(['super_admin'], 'curriculum'), true);
  assert.equal(canSwitchToRole(['super_admin'], 'tu'), true);
  assert.equal(canSwitchToRole(['super_admin'], 'teacher'), true);
  assert.equal(canSwitchToRole(['super_admin'], 'student'), true);

  // Principal who explicitly also holds super_admin CAN switch to both
  assert.equal(canSwitchToRole(['admin', 'super_admin'], 'admin'), true);
  assert.equal(canSwitchToRole(['admin', 'super_admin'], 'super_admin'), true);

  // Teacher with only teacher role cannot switch to admin or curriculum
  assert.equal(canSwitchToRole(['teacher'], 'admin'), false);
  assert.equal(canSwitchToRole(['teacher'], 'curriculum'), false);
  assert.equal(canSwitchToRole(['teacher'], 'teacher'), true);
});

test('canImpersonateSandboxPersona blocks non-Principal operators (including platform staff) from impersonating Principal', () => {
  assert.equal(canImpersonateSandboxPersona(['super_admin'], ['admin']), false);
  assert.equal(canImpersonateSandboxPersona(['super_admin'], ['teacher', 'admin']), false);
  assert.equal(canImpersonateSandboxPersona(['super_admin'], ['platform_admin']), false);
  assert.equal(canImpersonateSandboxPersona(['platform_engineer', 'super_admin'], ['admin']), false);
  assert.equal(canImpersonateSandboxPersona(['platform_admin'], ['admin']), false);
  assert.equal(canImpersonateSandboxPersona(['platform_admin'], ['teacher']), false);
  assert.equal(canImpersonateSandboxPersona(['platform_engineer'], ['student']), false);

  // Operational personas remain allowed in Sandbox
  assert.equal(canImpersonateSandboxPersona(['super_admin'], ['teacher']), true);
  assert.equal(canImpersonateSandboxPersona(['super_admin'], ['student']), true);
  assert.equal(canImpersonateSandboxPersona(['super_admin'], ['parent']), true);
  assert.equal(canImpersonateSandboxPersona(['super_admin'], ['curriculum']), true);

  // Explicit Principal + super_admin may test admin accounts
  assert.equal(canImpersonateSandboxPersona(['super_admin', 'admin'], ['admin']), true);
});

test('validatePrincipalRoleMutation blocks self-promotion of pure super_admin to Kepala Sekolah', () => {
  const selfPromo = validatePrincipalRoleMutation({
    actorUid: 'u_admin_it',
    actorRoles: ['super_admin'],
    targetUid: 'u_admin_it',
    prevTargetRoles: ['super_admin'],
    nextTargetRoles: ['super_admin', 'admin'],
  });
  assert.equal(selfPromo.allowed, false);
  assert.match(selfPromo.error || '', /Pemisahan Wewenang/i);

  // Assigning Kepala Sekolah to ANOTHER user (e.g., onboarding/rotation) is allowed and flagged for audit+alert
  const assignOther = validatePrincipalRoleMutation({
    actorUid: 'u_admin_it',
    actorRoles: ['super_admin'],
    targetUid: 'u_kepsek',
    prevTargetRoles: ['teacher'],
    nextTargetRoles: ['admin', 'teacher'],
  });
  assert.equal(assignOther.allowed, true);
  assert.equal(assignOther.principalGranted, true);
  assert.equal(assignOther.principalRevoked, false);

  // Revoking Kepala Sekolah from another user is flagged for audit+alert
  const revokeOther = validatePrincipalRoleMutation({
    actorUid: 'u_admin_it',
    actorRoles: ['super_admin'],
    targetUid: 'u_kepsek',
    prevTargetRoles: ['admin'],
    nextTargetRoles: ['teacher'],
  });
  assert.equal(revokeOther.allowed, true);
  assert.equal(revokeOther.principalGranted, false);
  assert.equal(revokeOther.principalRevoked, true);
});

test('PRINCIPAL_SENSITIVE_COLLECTION_SET covers all confidential executive collections', () => {
  for (const col of [
    'lesson_reflections',
    'supervisions',
    'supervision_sessions',
    'supervision_evidences',
    'supervision_follow_ups',
    'principal_ai_reports',
    'teacher_legal_docs',
    'school_legal_vault',
  ]) {
    assert.equal(PRINCIPAL_SENSITIVE_COLLECTION_SET.has(col), true, `Missing ${col}`);
  }
});
