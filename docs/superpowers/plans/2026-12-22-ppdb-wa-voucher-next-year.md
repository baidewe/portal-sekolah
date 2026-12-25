# PPDB WA Notifications, Acceptance Voucher & Next Academic Year Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Deliver end-to-end PPDB WhatsApp notifications (student & personal committee WA with `wa.me` fallback), revision re-upload, 1-per-student acceptance benefit coupon with QR & TU redemption tracking, and automatic next-academic-year PPDB calculation (`2027/2028`).

**Architecture:** Build pure, unit-tested PPDB domain utilities (`src/domains/admission/ppdbUtils.ts`) shared across backend and frontend, add server-side non-blocking Fonnte dispatch + revision/notify endpoints (`server/aiGateway.ts`, `server/ppdbApi.ts`), extend Admission services (`AdmissionVerificationService`, `AdmissionSelectionService`, `PpdbSettingsService`), and wire the Panitia Admin UI and Public PPDB UI.

**Tech Stack:** TypeScript, React 19, Express 4, MySQL (`app_documents`), `qrcode.react`, Node `node:test` + `tsx --test`, Vite + esbuild.

**Spec:** `docs/superpowers/specs/2026-12-22-ppdb-wa-voucher-next-year-design.md`

## Global Constraints

- Zero new npm dependencies; tests run via `.\node_modules\.bin\tsx.cmd --test`.
- Non-blocking WA delivery: missing/invalid Fonnte token or provider outage must NEVER fail registration, revision, or status transitions.
- Strict `tenantId` isolation and RBAC enforcement on all admin endpoints; public endpoints never expose PII (`kkUrl`, `ktpUrl`, `nationalId`, `address`).
- Zero dummy data: voucher/coupon card only renders when acceptance message or voucher code exists.
- Full verification (`tsx --test`, `npm.cmd run lint`, `npm.cmd run build`) and `graphify update .` required before completion.

## Review Focus

1. **Academic year boundary edge cases:** `computeNextPpdbAcademicYear` must return `2027/2028` for both `2026-12-22` (semester ganjil TA 2026/2027) and `2027-02-15` (semester genap TA 2026/2027), roll over to `2028/2029` on `2027-07-01`, and prefer `activeAcademicYear` (+1) over system clock when provided (pinned in Task 1).
2. **Double voucher issuance & double redemption:** Re-saving `SELECTED` for an already-accepted student must preserve their existing `voucherCode` (never generate a 2nd code), and calling `redeemAcceptanceVoucher` on an already-redeemed voucher must fail cleanly without overwriting `voucherRedeemedAt`/`voucherRedeemedBy` (pinned in Task 3).
3. **Unauthorized revision upload / path traversal:** `POST /api/ppdb/revise-documents` must reject requests when `status !== 'DOCUMENT_REVISION'`, when `registrationNumber + phone` does not match, or when `kkUrl`/`ktpUrl` escapes `/uploads/ppdb/<tenantId>/` (pinned in Task 2).
4. **Public applicant verification/selection deadlock:** A `PUBLIC_DIRECT_FORM` applicant with `kkUrl` & `ktpUrl` must pass `verifyApplicant` even when `admission_documents` is empty, and pass `manuallySelectApplicant` even when `waveId` has no row in `admission_waves` (pinned in Task 3).
5. **Cross-tenant & RBAC protection on `/api/ppdb/notify-status`:** Unauthenticated users, students/parents, or admins from another tenant must receive `401`/`403` and never trigger another school's Fonnte WA gateway (pinned in Task 2).

---

### Task 1: Pure PPDB Next-Year, Voucher & WhatsApp Formatting Utilities

**Files:**
- Create: `src/domains/admission/ppdbUtils.ts`
- Test: `src/domains/admission/ppdbUtils.test.ts`

**Interfaces:**
- Consumes: none (pure TypeScript).
- Produces (exported from `src/domains/admission/ppdbUtils.ts`):
  - `export interface PpdbTenantSettings { id?: string; tenantId: string; committeeWaPhone: string; committeeName?: string; defaultVoucherTitle?: string; defaultAcceptanceMessage?: string; defaultVoucherValidityDays?: number | null; updatedAt?: number; updatedBy?: string; }`
  - `export function computeNextPpdbAcademicYear(activeAcademicYear?: string | null, now?: Date): string`
  - `export function getPpdbTargetStartYear(academicYear: string, now?: Date): number`
  - `export function generatePpdbVoucherCode(targetAcademicYear?: string, randomToken?: string): string`
  - `export function normalizeWaPhoneToIntl(raw: string): string`
  - `export function buildWhatsAppFallbackUrl(phone: string, message: string): string`
  - `export function buildPpdbStatusCheckUrl(origin: string, basePath: string, registrationNumber: string): string`
  - `export function formatPpdbStudentRegistrationWa(input: { schoolName: string; fullName: string; registrationNumber: string; academicYear: string; statusCheckUrl: string }): string`
  - `export function formatPpdbCommitteeNewApplicantWa(input: { schoolName: string; fullName: string; schoolOrigin: string; applicantType: string; phone: string; registrationNumber: string; academicYear: string }): string`
  - `export function formatPpdbCommitteeRevisionWa(input: { schoolName: string; fullName: string; registrationNumber: string; updatedDocs: string[] }): string`
  - `export function formatPpdbStatusUpdateWa(input: { schoolName: string; fullName: string; registrationNumber: string; status: string; statusCheckUrl: string; adminNotes?: string; acceptanceMessage?: string; voucherCode?: string; voucherTitle?: string; voucherExpiresAt?: number | null }): string`

- [ ] **Step 1: Write the failing tests in `src/domains/admission/ppdbUtils.test.ts`**

Test:
1. `computeNextPpdbAcademicYear` with `activeAcademicYear='2026/2027'` → `'2027/2028'`.
2. `computeNextPpdbAcademicYear` with calendar fallback: `2026-12-22` → `'2027/2028'`, `2027-02-15` → `'2027/2028'`, `2027-06-30` → `'2027/2028'`, `2027-07-01` → `'2028/2029'`.
3. `generatePpdbVoucherCode('2027/2028', 'A7F3K9')` → `'KPN-27-A7F3K9'` (and random fallback matches `/^KPN-\d{2}-[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{6}$/`).
4. `normalizeWaPhoneToIntl('0812-3456-7890')` → `'6281234567890'`, `buildWhatsAppFallbackUrl` produces valid `https://wa.me/6281234567890?text=...`, and returns `''` for invalid short phone.
5. `buildPpdbStatusCheckUrl('https://dipowagir.sch.id', '', 'PPDB-2027-ABC123')` → `'https://dipowagir.sch.id/ppdb?reg=PPDB-2027-ABC123'` and SaaS `basePath='/s/dipowagir'` → `'https://eduos.id/s/dipowagir/ppdb?reg=PPDB-2027-ABC123'`.
6. `formatPpdbStudentRegistrationWa`, `formatPpdbCommitteeNewApplicantWa`, and `formatPpdbStatusUpdateWa` (verified, revision with notes, selected with custom message + coupon code + expiry date `DD/MM/YYYY`, selected without coupon omits coupon lines).

- [ ] **Step 2: Run test to verify it fails**

Run: `.\node_modules\.bin\tsx.cmd --test src/domains/admission/ppdbUtils.test.ts`
Expected: FAIL (module `./ppdbUtils` not found).

- [ ] **Step 3: Implement `src/domains/admission/ppdbUtils.ts`**

Implement all exported functions cleanly with strict Indonesian date formatting (`DD/MM/YYYY`) and zero external dependencies.

- [ ] **Step 4: Run test to verify it passes**

Run: `.\node_modules\.bin\tsx.cmd --test src/domains/admission/ppdbUtils.test.ts`
Expected: PASS (all tests green).

- [ ] **Step 5: Commit**

```bash
git add src/domains/admission/ppdbUtils.ts src/domains/admission/ppdbUtils.test.ts
git commit -m "feat(ppdb): add next-academic-year, voucher code, and WA message helpers"
```

---

### Task 2: Server Non-Blocking WA System Helper & PPDB Revision/Notify Endpoints

**Files:**
- Modify: `server/aiGateway.ts`
- Modify: `server/ppdbApi.ts`
- Test: `server/ppdbApi.test.ts`

**Interfaces:**
- Consumes: `computeNextPpdbAcademicYear`, `getPpdbTargetStartYear`, `normalizeWaPhoneToIntl`, `buildWhatsAppFallbackUrl`, `buildPpdbStatusCheckUrl`, `formatPpdbStudentRegistrationWa`, `formatPpdbCommitteeNewApplicantWa`, `formatPpdbCommitteeRevisionWa`, `formatPpdbStatusUpdateWa` from `../src/domains/admission/ppdbUtils`; `getSessionUser` from `./auth`.
- Produces:
  - `export async function sendTenantWhatsAppSystem(tenantId: string, target: string, message: string): Promise<{ ok: boolean; code?: string; error?: string }>` in `server/aiGateway.ts`
  - `export function validatePpdbRevisionInput(input: { tenantId: string; kkUrl?: string; ktpUrl?: string }): { ok: boolean; kkUrl?: string; ktpUrl?: string; error?: string }` in `server/ppdbApi.ts`
  - `export function resolvePpdbPublicOrigin(req: Request, configuredBaseUrl?: string | null): string` in `server/ppdbApi.ts`
  - Endpoints in `server/ppdbApi.ts`:
    - Updated `POST /api/ppdb/register` (next academic year default, non-blocking WA to student & personal committee WA, returns `committeeWaPhone`, `studentWaSent`, `committeeWaSent`, `statusCheckUrl`, `academicYear`)
    - Updated `POST /api/ppdb/check-status` (returns `academicYear`, `acceptanceMessage`, `voucherCode`, `voucherTitle`, `voucherExpiresAt`, `voucherRedeemedAt`, `voucherRedeemedBy`, `canReviseDocuments`, `committeeWaPhone`; zero PII)
    - New `POST /api/ppdb/revise-documents` (validates `tenantId + registrationNumber + phone`, requires `status === 'DOCUMENT_REVISION'`, updates KK/KTP, resets status to `'SUBMITTED'`, writes audit, fires non-blocking WA to committee)
    - New `POST /api/ppdb/notify-status` (authenticated + tenant RBAC check, sends non-blocking Fonnte WA to applicant, always returns `{ success: true, waSent, waError, waFallbackUrl }`)

- [ ] **Step 1: Write the failing tests in `server/ppdbApi.test.ts`**

Test:
1. `validatePpdbRevisionInput` rejects empty docs, rejects path traversal (`../secret.pdf`), rejects cross-tenant prefix (`/uploads/ppdb/other-school/kk.jpg`), and accepts valid KK-only or KK+KTP paths under `/uploads/ppdb/<tenantId>/`.
2. `resolvePpdbPublicOrigin` prefers configured `portal_base_url`, falls back to `x-forwarded-proto` + `host`, strips trailing slash.

- [ ] **Step 2: Run test to verify it fails**

Run: `.\node_modules\.bin\tsx.cmd --test server/ppdbApi.test.ts`
Expected: FAIL (`validatePpdbRevisionInput` / `resolvePpdbPublicOrigin` not exported).

- [ ] **Step 3: Implement `sendTenantWhatsAppSystem` in `server/aiGateway.ts` and enhance `server/ppdbApi.ts`**

1. In `server/aiGateway.ts`, export `sendTenantWhatsAppSystem(tenantId, target, message)` using `tenant_integrations.fonnte_token_enc` + `fonnte_group_id` fallback, calling Fonnte API with a safe 10s AbortSignal timeout and never throwing.
2. In `server/ppdbApi.ts`:
   - Export `validatePpdbRevisionInput` and `resolvePpdbPublicOrigin`.
   - Add helper `loadPpdbTenantContext(tenantId)` loading `ppdb_settings/<tenantId>`, `tenant_integrations.portal_base_url` & `fonnte_group_id`, and active `academic_years` (to compute next academic year accurately).
   - Update `generateRegNumber(targetStartYear)` to use target academic year start (e.g., `PPDB-2027-XXXXXX`).
   - Wire `POST /register` to fire non-blocking `Promise.allSettled` WA to student phone + personal committee WA (`ppdb_settings.committeeWaPhone || fonnte_group_id`).
   - Wire `POST /check-status` to include voucher/acceptance/revision-eligibility fields (no PII).
   - Add `POST /revise-documents` (rate-limited, verifies `regNo + phoneNormalized`, requires `DOCUMENT_REVISION`, updates `kkUrl`/`ktpUrl`, resets status to `SUBMITTED`, appends audit entry, fires non-blocking WA to committee).
   - Add `POST /notify-status` (checks `getSessionUser(req)` + verifies caller belongs to `tenantId` with admin/admission/tu/super_admin/platform_admin role via `app_documents` users/memberships, formats status WA via `formatPpdbStatusUpdateWa`, calls `sendTenantWhatsAppSystem`, always returns `{ success: true, waSent, waError, waFallbackUrl }`).

- [ ] **Step 4: Run tests to verify pass**

Run: `.\node_modules\.bin\tsx.cmd --test server/ppdbApi.test.ts src/domains/admission/ppdbUtils.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add server/aiGateway.ts server/ppdbApi.ts server/ppdbApi.test.ts
git commit -m "feat(ppdb): add WA notifications on submit/status/revision and public revision upload API"
```

---

### Task 3: Extend Admission Entities, Settings Service, Verification & Voucher Selection Logic

**Files:**
- Modify: `src/domains/admission/entities/Applicant.ts`
- Modify: `src/domains/admission/dto/index.ts`
- Create: `src/domains/admission/services/PpdbSettingsService.ts`
- Modify: `src/domains/admission/services/AdmissionVerificationService.ts`
- Modify: `src/domains/admission/services/AdmissionSelectionService.ts`
- Test: `src/domains/admission/voucherLogic.test.ts`

**Interfaces:**
- Consumes: `PpdbTenantSettings`, `generatePpdbVoucherCode` from `../ppdbUtils`.
- Produces:
  - Extended `Applicant` & `SelectApplicantDTO` with `acceptanceMessage`, `voucherCode`, `voucherTitle`, `voucherExpiresAt`, `voucherRedeemedAt`, `voucherRedeemedBy`.
  - `ppdbSettingsService` (`getByTenant(tenantId)`, `saveForTenant(tenantId, settings)`).
  - Pure exported helpers `buildAcceptanceBenefitPatch(...)` and `buildVoucherRedemptionPatch(...)` in `AdmissionSelectionService.ts` (unit-tested for idempotency & anti-double-redeem!).
  - `admissionSelectionService.redeemAcceptanceVoucher(applicantId, actorId, actorName)` and updated `manuallySelectApplicant(...)`.
  - Public-form-aware `admissionVerificationService.verifyApplicant(...)`.

- [ ] **Step 1: Write the failing tests in `src/domains/admission/voucherLogic.test.ts`**

Test:
1. `buildAcceptanceBenefitPatch` generates 1 unique `voucherCode` + `voucherExpiresAt` when `status === 'SELECTED'` and `issueVoucher === true`.
2. `buildAcceptanceBenefitPatch` preserves an existing `existingVoucherCode` when re-selecting (never creates a 2nd coupon).
3. `buildAcceptanceBenefitPatch` omits voucher fields when `issueVoucher === false` and `acceptanceMessage` is empty (Zero Dummy Data).
4. `buildVoucherRedemptionPatch` stamps `voucherRedeemedAt` & `voucherRedeemedBy` on an active voucher, rejects when `voucherCode` is missing, and rejects when `voucherRedeemedAt` is already set (anti-double-redeem).

- [ ] **Step 2: Run test to verify it fails**

Run: `.\node_modules\.bin\tsx.cmd --test src/domains/admission/voucherLogic.test.ts`
Expected: FAIL (`buildAcceptanceBenefitPatch` not exported).

- [ ] **Step 3: Implement entity/DTO updates, `PpdbSettingsService.ts`, and `AdmissionVerificationService` / `AdmissionSelectionService` updates**

1. Add voucher & acceptance message fields to `Applicant` and `SelectApplicantDTO` (and allow `applicantService.selectApplicant` to persist them).
2. Create `PpdbSettingsService.ts` storing `ppdb_settings/<tenantId>` via `FirestoreRepository` (compatible with Live MySQL & Virtual Sandbox).
3. In `AdmissionVerificationService.ts`: skip `admission_documents` requirement blocking when `appRes.source === 'PUBLIC_DIRECT_FORM' && Boolean(appRes.kkUrl && appRes.ktpUrl)`.
4. In `AdmissionSelectionService.ts`: export `buildAcceptanceBenefitPatch` and `buildVoucherRedemptionPatch`; accept optional `acceptanceOptions` in `manuallySelectApplicant` (also allow `WAITLISTED` and handle missing `admission_waves` gracefully for public applicants); implement `redeemAcceptanceVoucher(applicantId, actorId, actorName)` with RBAC check & audit logging.

- [ ] **Step 4: Run tests to verify pass**

Run: `.\node_modules\.bin\tsx.cmd --test src/domains/admission/voucherLogic.test.ts src/domains/admission/ppdbUtils.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/domains/admission/entities/Applicant.ts src/domains/admission/dto/index.ts src/domains/admission/services/PpdbSettingsService.ts src/domains/admission/services/AdmissionVerificationService.ts src/domains/admission/services/AdmissionSelectionService.ts src/domains/admission/services/ApplicantService.ts src/domains/admission/voucherLogic.test.ts
git commit -m "feat(ppdb): add tenant PPDB settings, single-use acceptance voucher logic, and public applicant verification fix"
```

---

### Task 4: Wire Admin PPDB Configuration, Status WA Feedback & Voucher Redemption UI

**Files:**
- Modify: `src/pages/admin/admission/SelectionConfigTab.tsx`
- Modify: `src/pages/admin/admission/ApplicantDetailModal.tsx`

**Interfaces:**
- Consumes: `ppdbSettingsService`, `computeNextPpdbAcademicYear`, `admissionSelectionService.redeemAcceptanceVoucher`, `POST /api/ppdb/notify-status`.
- Produces:
  - Committee WA Phone & default Acceptance Message / Voucher template form + next-academic-year wave creator/updater in `SelectionConfigTab.tsx`.
  - Per-student custom acceptance message + 1-coupon toggle, WA delivery feedback with 1-click `wa.me` fallback, and "Tandai Kupon Sudah Diambil" TU button in `ApplicantDetailModal.tsx`.

- [ ] **Step 1: Update `src/pages/admin/admission/SelectionConfigTab.tsx`**

1. Read `activePeriod` from `usePeriod()` (when available) to compute `nextPpdbAcademicYear = computeNextPpdbAcademicYear(activePeriod?.academicYear)`.
2. Update `handleCreateDefaultWave` to use `nextPpdbAcademicYear` (`Gelombang 1 PPDB 2027/2028`, `academicYear: '2027/2028'`).
3. Allow editing selected wave's `name` & `academicYear` cleanly, with a 1-click **"Sesuaikan ke TA Berikutnya (`2027/2028`)"** button shown only when the selected wave's `academicYear` differs from `nextPpdbAcademicYear`.
4. Add **"Pengaturan WA Panitia & Kupon Diterima"** card bound to `ppdbSettingsService` (`committeeWaPhone`, `committeeName`, `defaultVoucherTitle`, `defaultAcceptanceMessage`, `defaultVoucherValidityDays`).

- [ ] **Step 2: Update `src/pages/admin/admission/ApplicantDetailModal.tsx`**

1. Load tenant's `ppdbSettings` on mount to prefill default acceptance message, voucher title, and validity days in the Selection tab (unless the applicant already has saved values).
2. Add helper `notifyApplicantStatusViaApi(status, extra?)` calling `POST /api/ppdb/notify-status` after Verify, Request Revision, Select (Accepted), Waitlist, and Reject; display a crisp status notice showing whether Fonnte WA succeeded automatically, and always show a 1-click **"Kirim via WA (`wa.me`)"** fallback button if Fonnte isn't configured or failed.
3. In Selection tab: add **Pesan Khusus Diterima (tampil di WA & Kartu Status Siswa)** textarea + checkbox **"Terbitkan Kupon Manfaat (1 kupon unik)"** with Judul Kupon & Masa Berlaku (hari).
4. When `applicant.voucherCode` exists, show a **Kupon Manfaat Siswa** card with code, title, expiry, redemption status, and 1-click **"Tandai Kupon Sudah Diambil"** button (calling `admissionSelectionService.redeemAcceptanceVoucher`).

- [ ] **Step 3: Run typecheck & tests**

Run: `npm.cmd run lint; .\node_modules\.bin\tsx.cmd --test server/auth.cookie.test.ts server/ppdbApi.test.ts src/lib/mobileBridge.test.ts src/domains/admission/ppdbUtils.test.ts src/domains/admission/voucherLogic.test.ts`
Expected: `tsc --noEmit` exits 0 and all tests PASS.

- [ ] **Step 4: Commit**

```bash
git add src/pages/admin/admission/SelectionConfigTab.tsx src/pages/admin/admission/ApplicantDetailModal.tsx
git commit -m "feat(ppdb): add committee WA settings, next-year wave helper, custom acceptance coupon, and TU redemption UI"
```

---

### Task 5: Wire Public PPDB Receipt WA Fallback, Status Deep-Link, Revision Re-Upload & Digital Coupon Card

**Files:**
- Modify: `src/pages/public/PPDBLanding.tsx`
- Modify: `src/pages/admission/RegistrationForm.tsx`

**Interfaces:**
- Consumes: `computeNextPpdbAcademicYear`, `buildWhatsAppFallbackUrl`, `formatPpdbCommitteeNewApplicantWa` from `../../domains/admission/ppdbUtils`; `QRCodeSVG` from `qrcode.react`; `POST /api/ppdb/revise-documents`.
- Produces:
  - `?reg=...` auto-prefill on Status Check tab.
  - Student receipt WA delivery badge, "Salin Nomor Pendaftaran" button, and "Kirim Bukti ke WA Panitia" (`wa.me`) button when `committeeWaPhone` is set.
  - Inline KK/KTP revision re-upload panel when `statusResult.canReviseDocuments` is true.
  - Printable **Kartu Bukti Diterima & Kupon Digital** with `QRCodeSVG` when `SELECTED`/`ENROLLED` and `acceptanceMessage`/`voucherCode` is present.
  - Dynamic `computeNextPpdbAcademicYear()` default in `RegistrationForm.tsx`.

- [ ] **Step 1: Update `src/pages/public/PPDBLanding.tsx` and `src/pages/admission/RegistrationForm.tsx`**

1. In `PPDBLanding.tsx`:
   - Parse `?reg=` from `window.location.search` on mount: if present, switch `activeTab` to `'status'` and prefill `checkRegNo`.
   - Use `computeNextPpdbAcademicYear()` instead of `${year}/${year + 1}` when submitting without an explicit wave.
   - Store `studentWaSent`, `committeeWaSent`, `committeeWaPhone` on `receipt` state; render WA confirmation note, **"Salin Nomor Pendaftaran"** button, and **"Kirim Bukti ke WA Panitia"** (`wa.me`) button (prominent when `!receipt.committeeWaSent && receipt.committeeWaPhone`).
   - In Status Check result card:
     - When `statusResult.status === 'DOCUMENT_REVISION'`, render compact **Unggah Ulang Berkas Revisi (KK / KTP)** upload controls + submit button calling `POST /api/ppdb/revise-documents`, then auto-refresh status on success.
     - When `(statusResult.status === 'SELECTED' || statusResult.status === 'ENROLLED') && (statusResult.acceptanceMessage || statusResult.voucherCode)`, render a printable **Kartu Bukti Diterima & Kupon Manfaat** featuring `QRCodeSVG` (encoding `${registrationNumber}|${voucherCode}`), coupon code, custom message, expiry date (`DD/MM/YYYY`), redemption badge (*Aktif — Tunjukkan ke TU* vs *Sudah Diambil pada DD/MM/YYYY*), and **Cetak / Simpan PDF** button.
2. In `RegistrationForm.tsx`, replace hardcoded `'2026/2027'` with `computeNextPpdbAcademicYear()`.

- [ ] **Step 2: Run full verification (all unit tests + lint + production build) & update Graphify**

Run:
1. `.\node_modules\.bin\tsx.cmd --test server/auth.cookie.test.ts server/ppdbApi.test.ts src/lib/mobileBridge.test.ts src/domains/admission/ppdbUtils.test.ts src/domains/admission/voucherLogic.test.ts` — Expected: all tests PASS.
2. `npm.cmd run lint` — Expected: exit 0.
3. `npm.cmd run build` — Expected: exit 0 (`dist/` + `dist/server.cjs` built cleanly).
4. `graphify update .` — Expected: graph updated cleanly.

- [ ] **Step 3: Commit**

```bash
git add src/pages/public/PPDBLanding.tsx src/pages/admission/RegistrationForm.tsx
git commit -m "feat(ppdb): add WA receipt fallback, status deep-link, revision re-upload, and printable acceptance coupon QR"
```
