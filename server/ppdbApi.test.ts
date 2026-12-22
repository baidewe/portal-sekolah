import test from 'node:test';
import assert from 'node:assert/strict';
import { validatePpdbRevisionInput, resolvePpdbPublicOrigin } from './ppdbApi';

test('validatePpdbRevisionInput rejects empty docs, path traversal, and cross-tenant uploads', () => {
  assert.equal(validatePpdbRevisionInput({ tenantId: 'school-a' }).ok, false);
  assert.equal(
    validatePpdbRevisionInput({
      tenantId: 'school-a',
      kkUrl: '/uploads/ppdb/school-a/../school-b/kk.jpg',
    }).ok,
    false
  );
  assert.equal(
    validatePpdbRevisionInput({
      tenantId: 'school-a',
      kkUrl: '/uploads/ppdb/school-b/kk.jpg',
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
