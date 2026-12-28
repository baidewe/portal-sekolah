import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canRoleReadVaultDocument,
  computeCoreLegalChecklist,
  computeVaultExpiryState,
  resolveSchoolLegalVaultAccess,
  type SchoolLegalVaultDoc,
} from './schoolLegalVaultUtils';

function makeDoc(overrides: Partial<SchoolLegalVaultDoc> = {}): SchoolLegalVaultDoc {
  return {
    id: 'slv_1',
    tenantId: 'tenant_1',
    category: 'KEMENKUMHAM',
    title: 'SK Kemenkumham Yayasan',
    docNumber: 'AHU-001',
    issuer: 'Kemenkumham RI',
    issuedDate: '2022-01-10',
    isPermanent: true,
    expiresAt: '',
    notes: '',
    allowTuRead: false,
    fileName: 'kemenkumham.pdf',
    fileMime: 'application/pdf',
    fileSize: 120000,
    uploadedByUid: 'ks_1',
    uploadedByName: 'Kepala Sekolah',
    createdAt: 1000,
    updatedAt: 1000,
    ...overrides,
  };
}

test('resolveSchoolLegalVaultAccess enforces Zero-Trust Principal vs TU vs School Admin', () => {
  const principal = resolveSchoolLegalVaultAccess(['admin']);
  assert.equal(principal.isPrincipal, true);
  assert.equal(principal.canManage, true);
  assert.equal(principal.canViewAny, true);

  const tu = resolveSchoolLegalVaultAccess(['tu']);
  assert.equal(tu.isPrincipal, false);
  assert.equal(tu.isTu, true);
  assert.equal(tu.canManage, false);
  assert.equal(tu.canViewAny, true);

  // Pure School Admin (super_admin) and Teacher must NOT have access
  const pureAdmin = resolveSchoolLegalVaultAccess(['super_admin']);
  assert.equal(pureAdmin.canManage, false);
  assert.equal(pureAdmin.canViewAny, false);

  const teacher = resolveSchoolLegalVaultAccess(['teacher', 'curriculum']);
  assert.equal(teacher.canManage, false);
  assert.equal(teacher.canViewAny, false);
});

test('canRoleReadVaultDocument blocks TU unless KS explicitly enabled allowTuRead', () => {
  const secretDoc = makeDoc({ allowTuRead: false });
  const sharedDoc = makeDoc({ allowTuRead: true });

  assert.equal(canRoleReadVaultDocument(['admin'], secretDoc), true);
  assert.equal(canRoleReadVaultDocument(['tu'], secretDoc), false);
  assert.equal(canRoleReadVaultDocument(['tu'], sharedDoc), true);
  assert.equal(canRoleReadVaultDocument(['super_admin'], sharedDoc), false);
});

test('computeVaultExpiryState classifies permanent, active, expiring soon (<=180d), and expired accurately', () => {
  const now = new Date(2026, 11, 28, 12, 0, 0).getTime(); // 2026-12-28

  assert.equal(computeVaultExpiryState({ isPermanent: true, expiresAt: '' }, now).status, 'PERMANENT');
  assert.equal(computeVaultExpiryState({ isPermanent: false, expiresAt: '2028-06-01' }, now).status, 'ACTIVE');
  assert.equal(computeVaultExpiryState({ isPermanent: false, expiresAt: '2027-03-01' }, now).status, 'EXPIRING_SOON');
  assert.equal(computeVaultExpiryState({ isPermanent: false, expiresAt: '2026-10-01' }, now).status, 'EXPIRED');
  assert.equal(computeVaultExpiryState({ isPermanent: false, expiresAt: '' }, now).status, 'NO_EXPIRY');
});

test('computeCoreLegalChecklist tracks core completion and alerts', () => {
  const now = new Date(2026, 11, 28, 12, 0, 0).getTime();
  const docs: SchoolLegalVaultDoc[] = [
    makeDoc({ id: '1', category: 'KEMENKUMHAM', isPermanent: true, allowTuRead: false }),
    makeDoc({ id: '2', category: 'NPSN_NSS', isPermanent: true, allowTuRead: true }),
    makeDoc({ id: '3', category: 'IOS', isPermanent: false, expiresAt: '2027-02-15', allowTuRead: true }),
    makeDoc({ id: '4', category: 'AKREDITASI', isPermanent: false, expiresAt: '2026-01-01', allowTuRead: false }),
  ];

  const summary = computeCoreLegalChecklist(docs, now);
  assert.equal(summary.totalCoreCount, 7);
  assert.equal(summary.completedCount, 4);
  assert.equal(summary.expiringCount, 1);
  assert.equal(summary.expiredCount, 1);
  assert.equal(summary.tuSharedCount, 2);
});
