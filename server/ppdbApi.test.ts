import test from 'node:test';
import assert from 'node:assert/strict';
import {
  validatePpdbRevisionInput,
  resolvePpdbPublicOrigin,
  evaluatePpdbCallerAccess,
  resolveTenantPpdbBasePath,
  dispatchCommitteeWaNotifications,
} from './ppdbApi';

test('validatePpdbRevisionInput rejects empty docs, path traversal, URL-encoded traversal, and cross-tenant uploads', () => {
  assert.equal(validatePpdbRevisionInput({ tenantId: 'school-a' }).ok, false);
  assert.equal(
    validatePpdbRevisionInput({
      tenantId: 'school-a',
      kkUrl: '/uploads/ppdb/school-a/../school-b/kk_123.jpg',
    }).ok,
    false
  );
  assert.equal(
    validatePpdbRevisionInput({
      tenantId: 'school-a',
      kkUrl: '/uploads/ppdb/school-a/%2e%2e/school-b/kk_123.jpg',
    }).ok,
    false
  );
  assert.equal(
    validatePpdbRevisionInput({
      tenantId: 'school-a',
      kkUrl: '/uploads/ppdb/school-b/kk_123.jpg',
    }).ok,
    false
  );
});

test('validatePpdbRevisionInput accepts valid single or dual KK/KTP uploads for same tenant', () => {
  const kkOnly = validatePpdbRevisionInput({
    tenantId: 'school-a',
    kkUrl: '/uploads/ppdb/school-a/kk_123.jpg',
  });
  assert.equal(kkOnly.ok, true);
  assert.equal(kkOnly.kkUrl, '/uploads/ppdb/school-a/kk_123.jpg');
  assert.equal(kkOnly.ktpUrl, undefined);

  const both = validatePpdbRevisionInput({
    tenantId: 'school-a',
    kkUrl: '/uploads/ppdb/school-a/kk_123.pdf',
    ktpUrl: '/uploads/ppdb/school-a/ktp_456.png',
  });
  assert.equal(both.ok, true);
  assert.equal(both.kkUrl, '/uploads/ppdb/school-a/kk_123.pdf');
  assert.equal(both.ktpUrl, '/uploads/ppdb/school-a/ktp_456.png');
});

test('resolvePpdbPublicOrigin prefers configured portal base URL and falls back cleanly to request headers', () => {
  const fakeReq = {
    protocol: 'http',
    headers: { 'x-forwarded-proto': 'https', host: 'dipowagir.sch.id' },
    get(name: string) {
      return name.toLowerCase() === 'host' ? 'dipowagir.sch.id' : '';
    },
  } as any;

  assert.equal(
    resolvePpdbPublicOrigin(fakeReq, 'https://custom.dipowagir.sch.id/'),
    'https://custom.dipowagir.sch.id'
  );
  assert.equal(resolvePpdbPublicOrigin(fakeReq, ''), 'https://dipowagir.sch.id');
});

test('evaluatePpdbCallerAccess blocks cross-tenant mixed roles, students, and SUSPENDED/REVOKED memberships', () => {
  // Student in school-a who is admin in school-b MUST be denied on school-a
  const crossTenantMixed = evaluatePpdbCallerAccess({
    targetTenantId: 'school-a',
    userUid: 'u1',
    userEmail: 'u1@example.com',
    userDoc: { role: 'student', tenantId: 'school-a' },
    memberships: [
      { userId: 'u1', tenantId: 'school-a', roles: ['student'], status: 'ACTIVE' },
      { userId: 'u1', tenantId: 'school-b', roles: ['admin'], status: 'ACTIVE' },
    ],
  });
  assert.equal(crossTenantMixed.ok, false);

  // Suspended / Revoked staff in school-a MUST be denied
  const suspendedStaff = evaluatePpdbCallerAccess({
    targetTenantId: 'school-a',
    userUid: 'u2',
    userEmail: 'u2@example.com',
    userDoc: { role: 'tu', tenantId: 'school-a', status: 'SUSPENDED' },
    memberships: [
      { userId: 'u2', tenantId: 'school-a', roles: ['tu'], status: 'SUSPENDED' },
    ],
  });
  assert.equal(suspendedStaff.ok, false);

  const revokedStaff = evaluatePpdbCallerAccess({
    targetTenantId: 'school-a',
    userUid: 'u3',
    userEmail: 'u3@example.com',
    userDoc: { role: 'student', tenantId: 'school-b' },
    memberships: [
      { userId: 'u3', tenantId: 'school-a', roles: ['admin'], status: 'REVOKED' },
    ],
  });
  assert.equal(revokedStaff.ok, false);

  // Active TU / admission_staff in target tenant ALLOWED
  const activeTu = evaluatePpdbCallerAccess({
    targetTenantId: 'school-a',
    userUid: 'u4',
    userEmail: 'u4@example.com',
    userDoc: { role: 'tu', tenantId: 'school-a' },
    memberships: [
      { userId: 'u4', tenantId: 'school-a', roles: ['tu'], status: 'ACTIVE' },
    ],
  });
  assert.equal(activeTu.ok, true);

  // Platform admin ALLOWED across tenants
  const platformAdmin = evaluatePpdbCallerAccess({
    targetTenantId: 'school-a',
    userUid: 'u5',
    userEmail: 'root@eduos.id',
    userDoc: { role: 'platform_admin' },
    memberships: [],
  });
  assert.equal(platformAdmin.ok, true);
});

test('resolveTenantPpdbBasePath uses tenant subdomain or custom domain and ignores stale cross-tenant basePath', () => {
  assert.equal(
    resolveTenantPpdbBasePath({
      origin: 'https://dipowagir.sch.id',
      configuredBaseUrl: 'https://dipowagir.sch.id',
      subdomain: 'dipowagir',
      customDomain: 'dipowagir.sch.id',
      requestedBasePath: '/s/other-school',
    }),
    ''
  );
  assert.equal(
    resolveTenantPpdbBasePath({
      origin: 'https://eduos.id',
      configuredBaseUrl: '',
      subdomain: 'school-b',
      customDomain: '',
      requestedBasePath: '/s/school-a',
    }),
    '/s/school-b'
  );
});

test('dispatchCommitteeWaNotifications sends to all committee WA targets in parallel and stays non-blocking on partial failures', async () => {
  const called: string[] = [];
  const res = await dispatchCommitteeWaNotifications(
    ['6281234567890', '6281399998888', '6285500001111'],
    async (target) => {
      called.push(target);
      if (target === '6281399998888') {
        throw new Error('Transient network error');
      }
      if (target === '6285500001111') {
        return { ok: false, error: 'Invalid target' };
      }
      return { ok: true };
    }
  );

  assert.deepEqual(called, ['6281234567890', '6281399998888', '6285500001111']);
  assert.equal(res.attemptedCount, 3);
  assert.equal(res.sentCount, 1);
  assert.equal(res.anySent, true);

  const emptyRes = await dispatchCommitteeWaNotifications([], async () => ({ ok: true }));
  assert.equal(emptyRes.attemptedCount, 0);
  assert.equal(emptyRes.sentCount, 0);
  assert.equal(emptyRes.anySent, false);

  const dupCalled: string[] = [];
  const dupRes = await dispatchCommitteeWaNotifications(
    ['6281234567890', '6281234567890', ' 6281234567890 '],
    async (target) => {
      dupCalled.push(target);
      return { ok: true };
    }
  );
  assert.deepEqual(dupCalled, ['6281234567890']);
  assert.equal(dupRes.attemptedCount, 1);
  assert.equal(dupRes.sentCount, 1);
});
