import test from 'node:test';
import assert from 'node:assert/strict';
import {
  resolveMobileHandoffUiState,
  buildMobileHandoffTargetNext,
  resolvePostLogoutLoginPath,
} from './mobileBridge';

test('resolveMobileHandoffUiState returns inactive outside handoff mode or inside APK', () => {
  assert.equal(
    resolveMobileHandoffUiState({
      isMobileHandoffMode: false,
      runningInAndroidApk: false,
      hasUser: true,
      hasHandoffUrl: false,
    }),
    'inactive'
  );
  assert.equal(
    resolveMobileHandoffUiState({
      isMobileHandoffMode: true,
      runningInAndroidApk: true,
      hasUser: false,
      hasHandoffUrl: false,
    }),
    'inactive'
  );
});

test('resolveMobileHandoffUiState returns existing_session_choice when Chrome already has a logged-in user', () => {
  assert.equal(
    resolveMobileHandoffUiState({
      isMobileHandoffMode: true,
      runningInAndroidApk: false,
      hasUser: true,
      hasHandoffUrl: false,
    }),
    'existing_session_choice'
  );
});

test('resolveMobileHandoffUiState returns handoff_ready when deep link URL is ready, and fresh_google_login when logged out', () => {
  assert.equal(
    resolveMobileHandoffUiState({
      isMobileHandoffMode: true,
      runningInAndroidApk: false,
      hasUser: true,
      hasHandoffUrl: true,
    }),
    'handoff_ready'
  );
  assert.equal(
    resolveMobileHandoffUiState({
      isMobileHandoffMode: true,
      runningInAndroidApk: false,
      hasUser: false,
      hasHandoffUrl: false,
    }),
    'fresh_google_login'
  );
});

test('buildMobileHandoffTargetNext strips handoff params and blocks open redirects', () => {
  assert.equal(
    buildMobileHandoffTargetNext({
      mobileNextPath: '/s/dipowagir/login',
      fallbackPath: '/login',
      locationSearch: '?mobileHandoff=1&mobileNext=%2Fs%2Fdipowagir%2Flogin&handoffError=expired&linkParent=AB12CD',
    }),
    '/s/dipowagir/login?linkParent=AB12CD'
  );
  assert.equal(
    buildMobileHandoffTargetNext({
      mobileNextPath: '//evil.com/phish',
      fallbackPath: '/login',
      locationSearch: '?mobileHandoff=1',
    }),
    '/login'
  );
});

test('resolvePostLogoutLoginPath preserves SaaS subdomain and linkParent code safely', () => {
  assert.equal(
    resolvePostLogoutLoginPath({
      routingMode: 'saas',
      lastSubdomain: 'dipowagir',
      linkParentCode: 'AB12CD',
    }),
    '/s/dipowagir/login?linkParent=AB12CD'
  );
  assert.equal(
    resolvePostLogoutLoginPath({
      routingMode: 'custom',
      lastSubdomain: 'dipowagir',
      linkParentCode: 'AB12CD',
    }),
    '/login?linkParent=AB12CD'
  );
  assert.equal(
    resolvePostLogoutLoginPath({
      routingMode: 'saas',
      lastSubdomain: '../bad',
      linkParentCode: '',
    }),
    '/login'
  );
});

test('buildMobileHandoffTargetNext blocks backslash/control-char open redirects and preserves query/hash without handoff loops', () => {
  assert.equal(
    buildMobileHandoffTargetNext({
      mobileNextPath: '/\\evil.com',
      fallbackPath: '/login',
      locationSearch: '?mobileHandoff=1',
    }),
    '/login'
  );
  assert.equal(
    buildMobileHandoffTargetNext({
      mobileNextPath: '/\t/evil.com',
      fallbackPath: '/login',
      locationSearch: '?mobileHandoff=1',
    }),
    '/login'
  );
  assert.equal(
    buildMobileHandoffTargetNext({
      mobileNextPath: '/s/dipowagir/login?mobileHandoff=1&tab=sso#top',
      fallbackPath: '/login',
      locationSearch: '?mobileHandoff=1&linkParent=AB12CD',
    }),
    '/s/dipowagir/login?tab=sso&linkParent=AB12CD#top'
  );
});
