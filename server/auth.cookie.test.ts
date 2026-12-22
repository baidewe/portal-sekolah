import test from 'node:test';
import assert from 'node:assert/strict';
import { getSessionCookieBaseOptions, clearSessionCookie, sanitizeMobileNextPath } from './auth';

test('getSessionCookieBaseOptions returns secure=true in production unless COOKIE_SECURE=false', () => {
  assert.deepEqual(
    getSessionCookieBaseOptions({ NODE_ENV: 'production' }),
    { httpOnly: true, sameSite: 'lax', secure: true, path: '/' }
  );
  assert.deepEqual(
    getSessionCookieBaseOptions({ NODE_ENV: 'production', COOKIE_SECURE: 'false' }),
    { httpOnly: true, sameSite: 'lax', secure: false, path: '/' }
  );
  assert.deepEqual(
    getSessionCookieBaseOptions({ NODE_ENV: 'development' }),
    { httpOnly: true, sameSite: 'lax', secure: false, path: '/' }
  );
});

test('clearSessionCookie passes matching cookie attributes without maxAge', () => {
  const calls: Array<{ name: string; options: Record<string, unknown> }> = [];
  const fakeRes = {
    clearCookie(name: string, options: Record<string, unknown>) {
      calls.push({ name, options });
      return this;
    },
  } as any;

  clearSessionCookie(fakeRes, { NODE_ENV: 'production' });

  assert.equal(calls.length, 1);
  assert.equal(calls[0].name, 'portal_session');
  assert.deepEqual(calls[0].options, {
    httpOnly: true,
    sameSite: 'lax',
    secure: true,
    path: '/',
  });
  assert.equal('maxAge' in calls[0].options, false);
});

test('sanitizeMobileNextPath blocks backslash and ASCII control-char open redirects', () => {
  assert.equal(sanitizeMobileNextPath('/s/dipowagir/login', '/login'), '/s/dipowagir/login');
  assert.equal(sanitizeMobileNextPath('/\\evil.com', '/login'), '/login');
  assert.equal(sanitizeMobileNextPath('/\t/evil.com', '/login'), '/login');
  assert.equal(sanitizeMobileNextPath('//evil.com', '/login'), '/login');
});
