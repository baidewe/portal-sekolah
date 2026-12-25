# PPDB WhatsApp Notifications, Acceptance Benefit Voucher & Next Academic Year Intelligence — Design Spec

**Date:** 2026-12-22
**Status:** Approved (Approach A + Next Academic Year Rule)

## Intent & Why

Currently, submitting the public PPDB form (`/ppdb`) only shows an in-memory receipt card without sending WhatsApp notifications to either the student or the PPDB committee, and when the committee verifies, requests document revision, or accepts an applicant, no notification reaches the student. Furthermore:
1. Public applicants asked to revise documents (`DOCUMENT_REVISION`) have no way to re-upload corrected KK/KTP files.
2. Private schools frequently offer enrollment incentives (e.g., *Gratis 1 Stel Seragam*) upon acceptance; having a custom acceptance message + unique digital coupon with single-use redemption tracking prevents duplicate claims at TU.
3. PPDB registration always targets the **next** academic year (e.g., opening in December 2026 during active TA `2026/2027` is for incoming TA `2027/2028`), whereas current defaults mistakenly use `currentYear/currentYear+1` (`2026/2027`).

## Goals, Non-Goals & Anti-Goals

- **Goals:**
  - Automatically compute the target PPDB academic year (`computeNextPpdbAcademicYear`) from the school's active academic year (+1) or the Indonesian academic calendar (July–December → `(Y+1)/(Y+2)`, January–June → `Y/(Y+1)`), and let admins fix existing waves in 1 click.
  - On public PPDB submit (`POST /api/ppdb/register`), send non-blocking Fonnte WhatsApp messages to:
    1. **Applicant's WA**: unique registration number (`PPDB-YYYY-XXXXXX`) + direct status-check link (`/ppdb?reg=...`).
    2. **Personal PPDB Committee WA** (`ppdb_settings.committeeWaPhone`, fallback to `tenant_integrations.fonnte_group_id`).
  - Provide clean `wa.me` fallback buttons (student receipt → WA Panitia; admin panel → WA Siswa) for schools without a Fonnte token configured.
  - Notify the applicant via WA (auto Fonnte + `wa.me` fallback) whenever committee updates status (`VERIFIED`, `DOCUMENT_REVISION`, `SELECTED`, `NOT_SELECTED`, `WAITLISTED`).
  - Allow `DOCUMENT_REVISION` public applicants to re-upload corrected KK/KTP directly from the Status Check view (authenticated by matching `tenantId + registrationNumber + phone`), resetting status to `SUBMITTED` and alerting the committee via WA.
  - Support **1 unique benefit voucher per accepted student**: optional school-level default template (`ppdb_settings`) + per-student editable custom acceptance message & voucher title/validity in the Selection panel; renders as a printable digital coupon with QR code on `/ppdb` Status Check, with 1-click single-use redemption tracking ("Tandai Kupon Sudah Diambil") in the Admin/TU modal.
  - Unblock verification & selection for `PUBLIC_DIRECT_FORM` applicants when `admission_documents` or `admission_waves` records are empty.
- **Non-Goals:**
  - Multiple stacked vouchers per student (explicitly capped at 1 unique coupon per accepted student).
  - Android FCM push notifications (parked for a future iteration).
  - Changing MySQL table schemas (all settings and applicant fields live cleanly in existing `app_documents`).
- **Anti-Goals:**
  - Never block PPDB registration or admin status updates if Fonnte WA token is missing, invalid, or times out.
  - Never leak sensitive PII (KK/KTP URLs, NIK, address) on public `/api/ppdb/check-status`.
  - Never display empty/dummy voucher banners when a school or committee leaves the acceptance benefit blank (Zero Dummy Data & Anti-Clutter).
  - Never allow a voucher to be redeemed twice or mutated from unauthenticated endpoints.

## Constraints

- Strict multi-tenant isolation (`tenantId`) and RBAC enforcement (`admission:verify`, `admission:select`, `admin`, `super_admin`, `tu`) on all admin endpoints and UI actions.
- Parity across **Live MySQL** and **Virtual Sandbox Mode (Zero-Leak)** for client-side PPDB settings (`app_documents` collection `ppdb_settings`).
- Indonesian date display format (`DD/MM/YYYY` or Indonesian long date) and Indonesian UI copy.
- Zero new npm dependencies (`qrcode.react` is already installed in `package.json`; unit tests run via `tsx --test`).

## Approaches Considered

- **Approach A (Selected):** School-level `ppdb_settings` document (`doc_id = tenantId`) storing personal committee WA phone + optional default acceptance message/voucher template, paired with server-side non-blocking WA dispatch in `server/ppdbApi.ts` + `server/aiGateway.ts`. *Trade-off:* Adds 1 settings doc per tenant and 2 endpoints (`POST /api/ppdb/revise-documents`, `POST /api/ppdb/notify-status`), but guarantees committee WA works immediately regardless of wave creation and keeps Fonnte tokens server-side.
- **Approach B (Rejected):** Store committee WA & voucher template inside each `AdmissionWave` doc. *Trade-off:* Risks missing committee WA alerts whenever a new wave is created without re-entering settings or before a wave exists.

## Decided Design

1. **Pure Domain Helpers (`src/domains/admission/ppdbUtils.ts`)**
   - `computeNextPpdbAcademicYear(activeAcademicYear?: string | null, now?: Date): string`
   - `generatePpdbVoucherCode(targetAcademicYear?: string, randomHex?: string): string`
   - `buildPpdbStatusCheckUrl(origin: string, basePath: string, registrationNumber: string): string`
   - `buildWhatsAppFallbackUrl(phone: string, message: string): string`
   - `formatPpdbStudentRegistrationWa(...)`, `formatPpdbCommitteeNewApplicantWa(...)`, `formatPpdbCommitteeRevisionWa(...)`, `formatPpdbStatusUpdateWa(...)`
   - `PpdbTenantSettings` type (`committeeWaPhone`, `committeeName`, `defaultVoucherTitle`, `defaultAcceptanceMessage`, `defaultVoucherValidityDays`).
2. **Server WhatsApp & PPDB APIs (`server/aiGateway.ts`, `server/ppdbApi.ts`)**
   - `sendTenantWhatsAppSystem(tenantId, target, message)` in `server/aiGateway.ts` (reads encrypted tenant Fonnte token from `tenant_integrations`, sends non-blocking POST to Fonnte API without requiring an authenticated user session; falls back cleanly with `{ ok: false, code: 'WA_TOKEN_NOT_CONFIGURED' }`).
   - `POST /api/ppdb/register`: resolves `academicYear` using `computeNextPpdbAcademicYear` (checking active school `academic_years` first, then calendar fallback), generates `PPDB-<targetStartYear>-<6chars>`, fires non-blocking WA to applicant phone AND `ppdb_settings.committeeWaPhone` (fallback `fonnte_group_id`), returns `committeeWaPhone`, `studentWaSent`, `committeeWaSent`, `statusCheckUrl`, `academicYear`.
   - `POST /api/ppdb/check-status`: returns non-sensitive status + `acceptanceMessage`, `voucherCode`, `voucherTitle`, `voucherExpiresAt`, `voucherRedeemedAt`, `voucherRedeemedBy`, `canReviseDocuments` (`status === 'DOCUMENT_REVISION'`), `committeeWaPhone`, `academicYear`.
   - `POST /api/ppdb/revise-documents`: verifies `tenantId + registrationNumber + phoneNormalized`, requires current status === `'DOCUMENT_REVISION'`, validates uploaded `/uploads/ppdb/<tenantId>/` paths for KK/KTP (at least one provided), updates `kkUrl`/`ktpUrl`, sets status back to `'SUBMITTED'`, clears stale `adminNotes` into audit trail, and sends non-blocking WA to committee.
   - `POST /api/ppdb/notify-status`: requires authenticated session + tenant RBAC (`admission:verify` / `admission:select` / `super_admin` / `admin` / `tu` / `admission_staff`), formats message for the applicant's status (including custom `acceptanceMessage` + `voucherCode` + `voucherExpiresAt` when `SELECTED`), dispatches non-blocking Fonnte WA, and always returns `{ success: true, waSent, waError, waFallbackUrl }`.
3. **Domain Entities & Services (`Applicant.ts`, `dto/index.ts`, `AdmissionVerificationService.ts`, `AdmissionSelectionService.ts`, `PpdbSettingsService.ts`)**
   - Extend `Applicant` with `acceptanceMessage?: string`, `voucherCode?: string`, `voucherTitle?: string`, `voucherExpiresAt?: number | null`, `voucherRedeemedAt?: number | null`, `voucherRedeemedBy?: string`.
   - Add `ppdbSettingsService` reading/writing `ppdb_settings/<tenantId>` via standard repository (works in Live MySQL & Virtual Sandbox).
   - `AdmissionVerificationService.verifyApplicant`: if `applicant.source === 'PUBLIC_DIRECT_FORM'` and both `kkUrl` & `ktpUrl` exist, do not fail when `admission_documents` rows are empty.
   - `AdmissionSelectionService.manuallySelectApplicant`: support optional acceptance payload (`acceptanceMessage`, `issueVoucher`, `voucherTitle`, `voucherValidityDays`), generate 1 idempotent `voucherCode` if `SELECTED` & `issueVoucher` (reusing existing `voucherCode` if already issued), handle missing `admission_waves` gracefully for public form applicants, and add `redeemAcceptanceVoucher(applicantId, actorId, actorName)` with single-use guard.
4. **Admin UI (`SelectionConfigTab.tsx`, `ApplicantDetailModal.tsx`)**
   - `SelectionConfigTab.tsx`: add "Pengaturan WA Panitia & Kupon Diterima" section; compute next PPDB year automatically when creating waves; allow editing existing wave `name` & `academicYear` with 1-click "Sesuaikan ke TA Berikutnya (YYYY/YYYY)" helper when outdated.
   - `ApplicantDetailModal.tsx`: trigger `POST /api/ppdb/notify-status` after Verify, Request Revision, Select (Accepted), Waitlist, and Reject, showing WA status toast/banner + 1-click `wa.me` fallback link; in Selection tab show editable **Pesan Khusus Diterima** + **Terbitkan Kupon Manfaat (1 Kupon)** prefilled from `ppdb_settings`; display **Kupon Manfaat Siswa** card with 1-click **"Tandai Kupon Sudah Diambil"** button.
5. **Public PPDB UI (`PPDBLanding.tsx`, `RegistrationForm.tsx`)**
   - `PPDBLanding.tsx`: read `?reg=...` on mount to auto-open Status Check tab with prefilled registration number; show WA delivery badge + "Salin Nomor Pendaftaran" + "Kirim Bukti ke WA Panitia" fallback on Receipt; show inline KK/KTP revision uploader when `status === 'DOCUMENT_REVISION'`; show printable **Kartu Bukti Diterima & Kupon Digital** (`QRCodeSVG`) when `SELECTED`/`ENROLLED` with benefit/message.
   - `RegistrationForm.tsx`: default `academicYear` via `computeNextPpdbAcademicYear()`.

## Left to the Builder

- Exact Tailwind spacing/card styling matching existing `PPDBLanding.tsx`, `SelectionConfigTab.tsx`, and `ApplicantDetailModal.tsx`.
- Unit test file placement (`src/domains/admission/ppdbUtils.test.ts`, `server/ppdbApi.test.ts`).
