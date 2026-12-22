# Android OAuth Account Switch & Anti-Trap Setup Profile Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Eliminate the Setup Profile login trap and stale Chrome session auto-handoff for Android APK Google OAuth so users can cleanly switch Google accounts in one tap.

**Architecture:** Extract pure cookie-option and handoff/routing helpers into `server/auth.ts` and `src/lib/mobileBridge.ts` so every failure mode is pinned by fast `tsx --test` unit tests, then wire `src/pages/Login.tsx` (explicit Opsi A account choice on `?mobileHandoff=1`) and `src/pages/SetupProfile.tsx` (switch-account logout button + mobile header wrap) onto those helpers.

**Tech Stack:** TypeScript, React 19, Express 4, Node `node:test` + `tsx --test`, Vite + esbuild.

**Spec:** `docs/superpowers/specs/2026-12-22-android-auth-account-switch-design.md`

## Global Constraints

- Zero new npm dependencies; run unit tests via `.\node_modules\.bin\tsx.cmd --test`.
- Keep Chrome's existing session intact unless the user explicitly clicks "Ganti Akun Google Lain" (Approach A).
- Preserve multi-tenant login routes (`/s/<subdomain>/login` in SaaS mode, `/login` on custom domain) and `linkParent` invite codes across account switches.
- Reject open redirects (`//...`, external URLs, CRLF) in mobile handoff `nextPath` targets.
- Keep `npm.cmd run lint` (`tsc --noEmit`) and `npm.cmd run build` green before completion, and run `graphify update .` after code changes.

## Review Focus

1. **HTTPS cookie clearing mismatch:** `POST /api/auth/logout` in production (`NODE_ENV=production`, `COOKIE_SECURE` unset) must clear `portal_session` with `secure: true`, `httpOnly: true`, `sameSite: 'lax'`, `path: '/'`, and must NOT pass `maxAge` to `res.clearCookie` (pinned in Task 1).
2. **Stale Chrome session during `?mobileHandoff=1`:** When Chrome already has a logged-in user and no `mobileHandoffUrl` yet, `resolveMobileHandoffUiState` must return `'existing_session_choice'` — never auto-handoff silently — and when `runningInAndroidApk` is true it must return `'inactive'` (pinned in Task 2).
3. **Switch-account cancellation recovery:** If the user taps "Ganti Akun Google Lain" in `Login.tsx`, `logout()` runs first; if the Google popup is subsequently cancelled or fails, the UI must stay in `'fresh_google_login'` with `isLoggingIn=false` and not trigger handoff for the old session (pinned in Task 2 & verified in Task 3).
4. **Parent invite & SaaS subdomain preservation on SetupProfile logout:** Switching account from `/setup-profile?tenant=X&linkParent=ABC123` in SaaS mode (`tenantRoutingMode='saas'`, `lastTenantSubdomain='dipowagir'`) must redirect to `/s/dipowagir/login?linkParent=ABC123`, while custom-domain mode redirects to `/login?linkParent=ABC123` and rejects malformed subdomains (pinned in Task 2 & wired in Task 4).
5. **Handoff loop / open redirect sanitization:** `buildMobileHandoffTargetNext` must strip `mobileHandoff`, `mobileNext`, and `handoffError` query parameters and fall back to `/login` for protocol-relative (`//evil.com`) or non-leading-slash paths (pinned in Task 2 & wired in Task 3).

---

### Task 1: Standardize Session Cookie Options & Logout Clearing in `server/auth.ts`

**Files:**
- Modify: `server/auth.ts`
- Test: `server/auth.cookie.test.ts`

**Interfaces:**
- Consumes: Express `Response` (`res.cookie`, `res.clearCookie`), `process.env.NODE_ENV`, `process.env.COOKIE_SECURE`.
- Produces:
  - `getSessionCookieBaseOptions(env?: NodeJS.ProcessEnv): { httpOnly: true; sameSite: 'lax'; secure: boolean; path: '/' }` in `server/auth.ts`
  - `clearSessionCookie(res: Response, env?: NodeJS.ProcessEnv): void` in `server/auth.ts`

- [ ] **Step 1: Write the failing test in `server/auth.cookie.test.ts`**

```ts
import test from 'node:test';
import assert from 'node:assert/strict';
import { getSessionCookieBaseOptions, clearSessionCookie } from './auth';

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
```

- [ ] **Step 2: Run test to verify it fails**

Run: `.\node_modules\.bin\tsx.cmd --test server/auth.cookie.test.ts`
Expected: FAIL because `getSessionCookieBaseOptions` and `clearSessionCookie` are not exported from `server/auth.ts`.

- [ ] **Step 3: Implement `getSessionCookieBaseOptions` and `clearSessionCookie` in `server/auth.ts`**

Export `getSessionCookieBaseOptions(env: NodeJS.ProcessEnv = process.env)` returning `{ httpOnly: true, sameSite: 'lax' as const, secure: env.NODE_ENV === 'production' && env.COOKIE_SECURE !== 'false', path: '/' }`. Export `clearSessionCookie(res: Response, env: NodeJS.ProcessEnv = process.env)` calling `res.clearCookie(SESSION_COOKIE_NAME, getSessionCookieBaseOptions(env))`. Update `setSessionCookie` to spread `getSessionCookieBaseOptions()` plus `maxAge: SESSION_TTL_SECONDS * 1000`, and update `router.post('/logout', ...)` to call `clearSessionCookie(res)`.

- [ ] **Step 4: Run test to verify it passes**

Run: `.\node_modules\.bin\tsx.cmd --test server/auth.cookie.test.ts`
Expected: PASS (2/2 tests passing).

- [ ] **Step 5: Commit**

```bash
git add server/auth.ts server/auth.cookie.test.ts
git commit -m "fix(auth): match session cookie attributes when clearing portal_session on logout"
```

---

### Task 2: Add Pure Handoff UI State & Post-Logout Routing Helpers in `src/lib/mobileBridge.ts`

**Files:**
- Modify: `src/lib/mobileBridge.ts`
- Test: `src/lib/mobileBridge.test.ts`

**Interfaces:**
- Consumes: none (pure TypeScript functions, zero DOM/window dependency).
- Produces (exported from `src/lib/mobileBridge.ts`):
  - `export type MobileHandoffUiState = 'inactive' | 'fresh_google_login' | 'existing_session_choice' | 'handoff_ready';`
  - `export function resolveMobileHandoffUiState(params: { isMobileHandoffMode: boolean; runningInAndroidApk: boolean; hasUser: boolean; hasHandoffUrl: boolean }): MobileHandoffUiState`
  - `export function buildMobileHandoffTargetNext(params: { mobileNextPath?: string | null; fallbackPath: string; locationSearch: string }): string`
  - `export function resolvePostLogoutLoginPath(params: { routingMode?: string | null; lastSubdomain?: string | null; linkParentCode?: string | null }): string`

- [ ] **Step 1: Write the failing test in `src/lib/mobileBridge.test.ts`**

```ts
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  resolveMobileHandoffUiState,
  buildMobileHandoffTargetNext,
  resolvePostLogoutLoginPath,
} from './mobileBridge';

test('resolveMobileHandoffUiState returns inactive outside handoff mode or inside APK', () => {
  assert.equal(
    resolveMobileHandoffUiState({ isMobileHandoffMode: false, runningInAndroidApk: false, hasUser: true, hasHandoffUrl: false }),
    'inactive'
  );
  assert.equal(
    resolveMobileHandoffUiState({ isMobileHandoffMode: true, runningInAndroidApk: true, hasUser: false, hasHandoffUrl: false }),
    'inactive'
  );
});

test('resolveMobileHandoffUiState returns existing_session_choice when Chrome already has a logged-in user', () => {
  assert.equal(
    resolveMobileHandoffUiState({ isMobileHandoffMode: true, runningInAndroidApk: false, hasUser: true, hasHandoffUrl: false }),
    'existing_session_choice'
  );
});

test('resolveMobileHandoffUiState returns handoff_ready when deep link URL is ready, and fresh_google_login when logged out', () => {
  assert.equal(
    resolveMobileHandoffUiState({ isMobileHandoffMode: true, runningInAndroidApk: false, hasUser: true, hasHandoffUrl: true }),
    'handoff_ready'
  );
  assert.equal(
    resolveMobileHandoffUiState({ isMobileHandoffMode: true, runningInAndroidApk: false, hasUser: false, hasHandoffUrl: false }),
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
    resolvePostLogoutLoginPath({ routingMode: 'saas', lastSubdomain: 'dipowagir', linkParentCode: 'AB12CD' }),
    '/s/dipowagir/login?linkParent=AB12CD'
  );
  assert.equal(
    resolvePostLogoutLoginPath({ routingMode: 'custom', lastSubdomain: 'dipowagir', linkParentCode: 'AB12CD' }),
    '/login?linkParent=AB12CD'
  );
  assert.equal(
    resolvePostLogoutLoginPath({ routingMode: 'saas', lastSubdomain: '../bad', linkParentCode: '' }),
    '/login'
  );
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `.\node_modules\.bin\tsx.cmd --test src/lib/mobileBridge.test.ts`
Expected: FAIL because the three helper functions are not exported from `src/lib/mobileBridge.ts`.

- [ ] **Step 3: Implement the three pure helpers in `src/lib/mobileBridge.ts`**

- `resolveMobileHandoffUiState`: return `'inactive'` if `!isMobileHandoffMode || runningInAndroidApk`; `'handoff_ready'` if `hasHandoffUrl`; `'existing_session_choice'` if `hasUser`; else `'fresh_google_login'`.
- `buildMobileHandoffTargetNext`: pick `mobileNextPath` only if it starts with `'/'` and not `'//'`, otherwise use `fallbackPath` (or `'/login'` if fallback is also invalid); strip `mobileHandoff`, `mobileNext`, `handoffError` from `locationSearch` via `URLSearchParams`, preserving remaining params (such as `linkParent`).
- `resolvePostLogoutLoginPath`: validate `lastSubdomain` against `/^[a-z0-9-]+$/i` when `routingMode === 'saas'` to form `/s/${cleanSubdomain}/login` (otherwise `/login`), and append `?linkParent=${encodeURIComponent(cleanCode)}` when a valid alphanumeric code (>= 6 chars) is provided.

- [ ] **Step 4: Run test to verify it passes**

Run: `.\node_modules\.bin\tsx.cmd --test src/lib/mobileBridge.test.ts`
Expected: PASS (5/5 tests passing).

- [ ] **Step 5: Commit**

```bash
git add src/lib/mobileBridge.ts src/lib/mobileBridge.test.ts
git commit -m "feat(android): add pure mobile handoff UI state and post-logout redirect helpers"
```

---

### Task 3: Wire Explicit Account Choice (Opsi A) in `src/pages/Login.tsx`

**Files:**
- Modify: `src/pages/Login.tsx`

**Interfaces:**
- Consumes: `resolveMobileHandoffUiState`, `buildMobileHandoffTargetNext` from `../lib/mobileBridge`, and `logout`, `loginWithGoogle` from `../lib/firebase`.
- Produces: Explicit mobile handoff UI in `Login.tsx` with no silent auto-handoff of stale Chrome sessions.

- [ ] **Step 1: Remove silent auto-handoff `useEffect` and use `resolveMobileHandoffUiState` + `buildMobileHandoffTargetNext` in `src/pages/Login.tsx`**

1. Compute `handoffUiState = resolveMobileHandoffUiState({ isMobileHandoffMode, runningInAndroidApk, hasUser: Boolean(user), hasHandoffUrl: Boolean(mobileHandoffUrl) })`.
2. Delete the `useEffect` at lines 106–110 that auto-invoked `completeMobileAppHandoff()`.
3. Update `completeMobileAppHandoff` to build `targetNext` using `buildMobileHandoffTargetNext({ mobileNextPath, fallbackPath: location.pathname, locationSearch: location.search })`.
4. Add `handleSwitchGoogleAccountInHandoff`: sets `error('')`, `mobileHandoffUrl('')`, `isLoggingIn(true)`, awaits `logout()`, then awaits `loginWithGoogle()`, then awaits `completeMobileAppHandoff()`. In `catch`, sets `error(err?.message || 'Gagal mengganti akun Google')` and resets `isLoggingIn(false)` (leaving the user cleanly in `fresh_google_login` if popup is cancelled).
5. Update the mobile handoff card in JSX:
   - `handoff_ready`: show **"Login Google Berhasil — Kembali ke Aplikasi EduOS"**, primary `<a href={mobileHandoffUrl}>Buka Kembali Aplikasi EduOS</a>`, and secondary button **"Ganti Akun Google Lain"** (`handleSwitchGoogleAccountInHandoff`).
   - `existing_session_choice`: show active email (`user?.email`) with primary button **"Lanjutkan sebagai {user?.email} ke Aplikasi EduOS"** (`completeMobileAppHandoff`, disabled when `handoffBusy || isLoggingIn`) and secondary button **"Ganti Akun Google Lain"** (`handleSwitchGoogleAccountInHandoff`, disabled when `handoffBusy || isLoggingIn`).
   - `fresh_google_login`: show instruction banner + the single bottom **"Masuk / Daftar dengan Google"** button.
   - Hide the bottom **"Masuk / Daftar dengan Google"** button whenever `handoffUiState === 'existing_session_choice' || handoffUiState === 'handoff_ready'` so controls are never duplicated.

- [ ] **Step 2: Run typecheck and unit tests**

Run: `npm.cmd run lint; .\node_modules\.bin\tsx.cmd --test server/auth.cookie.test.ts src/lib/mobileBridge.test.ts`
Expected: `tsc --noEmit` exits 0 and all tests PASS.

- [ ] **Step 3: Commit**

```bash
git add src/pages/Login.tsx
git commit -m "fix(auth): require explicit account confirmation or switch during Android OAuth handoff"
```

---

### Task 4: Add Switch-Account Logout Action & Mobile Header Wrap in `src/pages/SetupProfile.tsx`

**Files:**
- Modify: `src/pages/SetupProfile.tsx`

**Interfaces:**
- Consumes: `logout` from `../lib/firebase`, `resolvePostLogoutLoginPath` from `../lib/mobileBridge`.
- Produces: One-tap **"Keluar & Ganti Akun Google"** action on `/setup-profile` + responsive header wrapping.

- [ ] **Step 1: Add `handleSwitchAccount` and header button in `src/pages/SetupProfile.tsx`**

1. Import `logout` from `../lib/firebase`, `LogOut` from `lucide-react`, and `resolvePostLogoutLoginPath` from `../lib/mobileBridge`.
2. Add `const [isLoggingOut, setIsLoggingOut] = useState(false);`.
3. Update the `!user` redirect block to use `resolvePostLogoutLoginPath({ routingMode, lastSubdomain, linkParentCode })`.
4. Add `handleSwitchAccount`: sets `isLoggingOut(true)`, `setError('')`, awaits `logout()`, and navigates (`{ replace: true }`) to `resolvePostLogoutLoginPath(...)`. On error, displays the error and resets `isLoggingOut(false)`.
5. Update the header container (`sm:mx-auto sm:w-full sm:max-w-md px-4`):
   - Make subtitle wrap cleanly (`break-words`) so long email + school name never clip off mobile screens.
   - Render a concise button right below the subtitle: **"Keluar & Ganti Akun Google"** (with `LogOut` icon, disabled while `isLoggingOut || isSubmitting`).

- [ ] **Step 2: Run full verification (lint + all unit tests + production build) & update Graphify**

Run:
1. `.\node_modules\.bin\tsx.cmd --test server/auth.cookie.test.ts src/lib/mobileBridge.test.ts` — Expected: 7/7 PASS.
2. `npm.cmd run lint` — Expected: exit 0 (0 TypeScript errors).
3. `npm.cmd run build` — Expected: exit 0 (`dist/` + `dist/server.cjs` built cleanly).
4. `graphify update .` — Expected: graph updated cleanly to reflect modified files.

- [ ] **Step 3: Commit**

```bash
git add src/pages/SetupProfile.tsx
git commit -m "fix(auth): add switch-account logout button and mobile header wrap on SetupProfile"
```
