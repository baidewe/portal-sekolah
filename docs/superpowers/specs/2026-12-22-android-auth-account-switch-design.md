# Android OAuth Account Switch & Anti-Trap Setup Profile — Short Design

**Date:** 2026-12-22
**Status:** Approved (Opsi A)

## Intent & Why

When an Android APK user signs in with Google via Chrome (`?mobileHandoff=1`) and picks an unregistered Google account (or later switches accounts after logging out inside the APK WebView), two traps occur:

1. `SetupProfile.tsx` has no logout / switch-account button, while `Login.tsx` unconditionally redirects any signed-in user without a profile back to `/setup-profile`. Users are permanently trapped until they manually wipe browser cookies.
2. Logging out inside the Android APK WebView does not clear Chrome's `portal_session` cookie. `Login.tsx` currently auto-runs `completeMobileAppHandoff()` whenever Chrome already has a session (`user != null`), silently handing the stale account back to the APK without letting the user choose another Google account.
3. `POST /api/auth/logout` clears `portal_session` without matching the `httpOnly`, `sameSite`, and `secure` cookie attributes used by `setSessionCookie()`, risking incomplete cookie deletion on HTTPS mobile browsers.

## Goals, Non-Goals & Anti-Goals

- **Goals:**
  - Allow any user on `/setup-profile` to sign out and switch Google accounts in one tap, returning cleanly to their school's login page.
  - Eliminate silent auto-handoff of stale Chrome sessions during `?mobileHandoff=1`; instead show explicit choice: continue with the active Chrome account or switch to another Google account.
  - Guarantee `POST /api/auth/logout` clears `portal_session` with identical cookie attributes (`httpOnly`, `sameSite`, `secure`, `path`) to `setSessionCookie()`.
  - Prevent long school names in `SetupProfile` mobile headers from clipping off-screen.
- **Non-Goals:**
  - Rebuilding or modifying native Android Kotlin code (`MainActivity.kt` already handles `eduos://auth-callback` and full Chrome launch as of commit `14941b5`).
  - Modifying database records for `tenant_public_profiles.shortName` (admin updates that directly in CMS Profile tab).
- **Anti-Goals:**
  - Never silently log out a user's regular Chrome session unless they explicitly tap "Ganti Akun Google Lain".
  - Never allow open redirects via `mobileNext` or post-logout navigation.

## Constraints

- Multi-tenant isolation: returning from `/setup-profile` must preserve tenant login route (`/s/<subdomain>/login` in SaaS mode or `/login` on custom domain) and any active `linkParent` invite code.
- Zero new npm dependencies; unit tests run via existing `tsx` + Node's built-in `node:test`.
- UI anti-clutter: no redundant buttons or decorative banners; keep controls concise and functional.
- All changes must keep `npm run lint` (`tsc --noEmit`) and `npm run build` green.

## Approaches Considered

- **Approach A (Selected — Opsi A):** Keep Chrome's existing session intact by default, remove silent auto-handoff on `?mobileHandoff=1`, and present an explicit 2-button choice when Chrome already has a session ("Lanjutkan sebagai `<email>` ke Aplikasi EduOS" vs "Ganti Akun Google Lain"). *Trade-off:* 1 extra tap when reusing the same Chrome account, but preserves independent Chrome sessions and prevents accidental wrong-account login.
- **Approach B (Rejected):** Automatically clear Chrome's `portal_session` inside `/api/auth/mobile-handoff/create`. *Trade-off:* Forces Google picker every time, but unexpectedly logs out users who also use the portal directly in Chrome.

## Decided Design

1. **Server (`server/auth.ts`)**: Export `getSessionCookieBaseOptions(env?)` returning `{ httpOnly: true, sameSite: 'lax', secure, path: '/' }`. Use it in both `setSessionCookie` (with `maxAge`) and `POST /logout` (`res.clearCookie`).
2. **Mobile Handoff State & Helpers (`src/lib/mobileBridge.ts`)**: Add pure helpers `resolveMobileHandoffUiState(...)` (`'inactive' | 'fresh_google_login' | 'existing_session_choice' | 'handoff_ready'`) and `resolvePostLogoutLoginPath(...)` so routing and handoff state transitions are unit-tested cleanly.
3. **Login (`src/pages/Login.tsx`)**: Remove the auto-handoff `useEffect`. In `?mobileHandoff=1` mode (outside APK), render UI according to `resolveMobileHandoffUiState`:
   - `existing_session_choice`: display active `user.email` with **"Lanjutkan sebagai `{user.email}` ke Aplikasi EduOS"** and **"Ganti Akun Google Lain"** (`logout()` → `loginWithGoogle()` → `completeMobileAppHandoff()`), hiding the redundant bottom Google button.
   - `handoff_ready`: show **"Buka Kembali Aplikasi EduOS"** deep link + **"Ganti Akun Google Lain"**.
   - `fresh_google_login`: show the single **"Masuk / Daftar dengan Google"** button, which triggers `completeMobileAppHandoff()` right after Google sign-in succeeds.
4. **Setup Profile (`src/pages/SetupProfile.tsx`)**: Add a **"Keluar & Ganti Akun Google"** button in the header right below `user.email` (calling `logout()` and navigating to `resolvePostLogoutLoginPath`), and add horizontal padding + `break-words` to the header so school names never overflow mobile screens.

## Left to the Builder

- Exact Tailwind utility classes for spacing and button contrast consistent with existing `Login.tsx` and `SetupProfile.tsx` styling.
- Unit test file locations (`server/auth.cookie.test.ts`, `src/lib/mobileBridge.test.ts`).
