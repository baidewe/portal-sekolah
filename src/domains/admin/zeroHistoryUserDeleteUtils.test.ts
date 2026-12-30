import test from 'node:test';
import assert from 'node:assert/strict';
import {
  evaluateZeroHistoryDeleteEligibility,
  detectDocumentOperationalTraces,
} from './zeroHistoryUserDeleteUtils';

test('allows Admin Sekolah to hard-delete a clean duplicate teacher/student with zero traces', () => {
  const res = evaluateZeroHistoryDeleteEligibility({
    actorUid: 'admin-1',
    actorRoles: ['super_admin'],
    actorTenantIds: ['school-a'],
    targetTenantId: 'school-a',
    targetUid: 'dup-user-1',
    targetUser: { uid: 'dup-user-1', role: 'teacher', tenantId: 'school-a', status: 'active' },
    targetMembershipTenantIds: ['school-a'],
    otherActiveSchoolAdminsCount: 1,
    operationalTraces: [],
  });
  assert.equal(res.eligible, true);
  assert.equal(res.code, 'ELIGIBLE');
  assert.equal(res.totalBlockingRecords, 0);
});

test('strictly blocks deleting any account that has operational history (zero force-delete bypass)', () => {
  const traces = detectDocumentOperationalTraces('u-guru', {
    schedules: [{ teacherId: 'u-guru', className: 'X', subject: 'Kimia' }],
    payments: [{ studentId: 'other' }],
    teacher_legal_docs: [{ recipientUid: 'u-guru', kind: 'SK_KBM' }],
  });
  assert.equal(traces.length, 2);

  const res = evaluateZeroHistoryDeleteEligibility({
    actorUid: 'admin-1',
    actorRoles: ['super_admin'],
    actorTenantIds: ['school-a'],
    targetTenantId: 'school-a',
    targetUid: 'u-guru',
    targetUser: { uid: 'u-guru', role: 'teacher', tenantId: 'school-a', status: 'active' },
    targetMembershipTenantIds: ['school-a'],
    otherActiveSchoolAdminsCount: 1,
    operationalTraces: traces,
  });
  assert.equal(res.eligible, false);
  assert.equal(res.code, 'HAS_OPERATIONAL_HISTORY');
  assert.equal(res.totalBlockingRecords, 2);
});

test('blocks self-delete, active Principal, Platform staff, last Admin Sekolah, cross-tenant, and multi-tenant users', () => {
  // 1. Self delete
  const selfRes = evaluateZeroHistoryDeleteEligibility({
    actorUid: 'admin-1',
    actorRoles: ['super_admin'],
    actorTenantIds: ['school-a'],
    targetTenantId: 'school-a',
    targetUid: 'admin-1',
    targetUser: { uid: 'admin-1', role: 'super_admin', tenantId: 'school-a' },
    targetMembershipTenantIds: ['school-a'],
    otherActiveSchoolAdminsCount: 2,
    operationalTraces: [],
  });
  assert.equal(selfRes.code, 'SELF_DELETE_FORBIDDEN');

  // 2. Active Principal protected by Separation of Duties
  const ksRes = evaluateZeroHistoryDeleteEligibility({
    actorUid: 'admin-1',
    actorRoles: ['super_admin'],
    actorTenantIds: ['school-a'],
    targetTenantId: 'school-a',
    targetUid: 'ks-1',
    targetUser: { uid: 'ks-1', role: 'admin', tenantId: 'school-a', status: 'active' },
    targetMembershipTenantIds: ['school-a'],
    otherActiveSchoolAdminsCount: 1,
    operationalTraces: [],
  });
  assert.equal(ksRes.code, 'PRINCIPAL_ACCOUNT_PROTECTED');

  // 3. Platform staff protected
  const platRes = evaluateZeroHistoryDeleteEligibility({
    actorUid: 'admin-1',
    actorRoles: ['super_admin'],
    actorTenantIds: ['school-a'],
    targetTenantId: 'school-a',
    targetUid: 'plat-1',
    targetUser: { uid: 'plat-1', role: 'platform_admin', isPlatformAdmin: true, tenantId: 'school-a' },
    targetMembershipTenantIds: ['school-a'],
    otherActiveSchoolAdminsCount: 1,
    operationalTraces: [],
  });
  assert.equal(platRes.code, 'PLATFORM_ACCOUNT_PROTECTED');

  // 4. Last active Admin Sekolah protected
  const lastAdminRes = evaluateZeroHistoryDeleteEligibility({
    actorUid: 'plat-ops',
    actorRoles: ['platform_admin'],
    actorTenantIds: [],
    targetTenantId: 'school-a',
    targetUid: 'admin-last',
    targetUser: { uid: 'admin-last', role: 'super_admin', tenantId: 'school-a', status: 'active' },
    targetMembershipTenantIds: ['school-a'],
    otherActiveSchoolAdminsCount: 0,
    operationalTraces: [],
  });
  assert.equal(lastAdminRes.code, 'LAST_SCHOOL_ADMIN_PROTECTED');

  // 5. Cross-tenant isolation
  const crossRes = evaluateZeroHistoryDeleteEligibility({
    actorUid: 'admin-a',
    actorRoles: ['super_admin'],
    actorTenantIds: ['school-a'],
    targetTenantId: 'school-a',
    targetUid: 'user-b',
    targetUser: { uid: 'user-b', role: 'student', tenantId: 'school-b' },
    targetMembershipTenantIds: ['school-b'],
    otherActiveSchoolAdminsCount: 1,
    operationalTraces: [],
  });
  assert.equal(crossRes.code, 'CROSS_TENANT_FORBIDDEN');

  // 6. Multi-tenant user protected (active in another school too)
  const multiRes = evaluateZeroHistoryDeleteEligibility({
    actorUid: 'admin-a',
    actorRoles: ['super_admin'],
    actorTenantIds: ['school-a'],
    targetTenantId: 'school-a',
    targetUid: 'multi-u',
    targetUser: { uid: 'multi-u', role: 'teacher', tenantId: 'school-a' },
    targetMembershipTenantIds: ['school-a', 'school-b'],
    otherActiveSchoolAdminsCount: 1,
    operationalTraces: [],
  });
  assert.equal(multiRes.code, 'MULTI_TENANT_USER_PROTECTED');

  // 7. Non-admin caller forbidden (e.g., TU or Guru)
  const tuRes = evaluateZeroHistoryDeleteEligibility({
    actorUid: 'tu-1',
    actorRoles: ['tu'],
    actorTenantIds: ['school-a'],
    targetTenantId: 'school-a',
    targetUid: 'dup-1',
    targetUser: { uid: 'dup-1', role: 'student', tenantId: 'school-a' },
    targetMembershipTenantIds: ['school-a'],
    otherActiveSchoolAdminsCount: 1,
    operationalTraces: [],
  });
  assert.equal(tuRes.code, 'CALLER_FORBIDDEN');
});

test('detectDocumentOperationalTraces catches student attendance inside records map and parent links', () => {
  const traces = detectDocumentOperationalTraces('stu-99', {
    attendance_logs: [{ teacherId: 'g1', records: { 'stu-99': 'H' } }],
    parent_student_links: [{ parentUid: 'p1', studentUid: 'stu-99' }],
  });
  assert.equal(traces.length, 2);
  assert.equal(traces.find((t) => t.key === 'attendance_logs')?.count, 1);
  assert.equal(traces.find((t) => t.key === 'parent_links')?.count, 1);
});
