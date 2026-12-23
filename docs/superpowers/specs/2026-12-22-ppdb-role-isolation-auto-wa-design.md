# Design Spec: PPDB Role Isolation (`admission_staff`) & Auto-Resolved Committee WhatsApp

- **Date:** 2026-12-22
- **Branch:** `2026-12-22-ppdb-role-isolation-auto-wa`
- **Status:** Approved & In Implementation

## Problem Statement
1. **Role Leak (`admission_staff` -> Kepala Sekolah Dashboard):**
   In `src/pages/DashboardRouter.tsx`, `case 'admission_staff'` renders `<AdminDashboard />` (Dashboard Kepala Sekolah). `AdminDashboard` hardcodes the title *"Dashboard Kepala Sekolah"*, displays Overview and Supervisi tabs to `admission_staff`, and eagerly fetches Principal-only collections (`payments`, `attendance_logs`, `teacher_documents`, `piket_logs`, `schedules`).
2. **Duplicate Manual Input for PPDB Committee WhatsApp:**
   Schools already appoint teachers/staff as `admission_staff` (*Panitia PPDB*) via *Kelola Peran*, and those users already maintain `waNumber` in their `users` profile. Requiring manual re-entry of a single WA number in `ppdb_settings.committeeWaPhone` violates *"Input Sekali, Mengalir ke Semua Peran"* and delays document-check response times.

## Design Decisions
### 1. Strict `admission_staff` Role Isolation
- Introduce a dedicated `src/pages/admin/admission/AdmissionStaffDashboard.tsx` with a dedicated *"Dashboard Panitia PPDB"* header wrapping `<AdmissionAdminPanel />`.
- Route `case 'admission_staff'` in `src/pages/DashboardRouter.tsx` exclusively to `<AdmissionStaffDashboard />` (guarded by `PermissionGuard("dashboard:access")` and `ModuleGuard("admission")`).
- Add a defensive guard in `src/pages/admin/AdminDashboard.tsx`: skip Principal overview data fetching in `useEffect` and return `<AdmissionStaffDashboard />` if `activeRole === 'admission_staff'`.
- Preserve Kepala Sekolah (`activeRole === 'admin'`) access to the `Dashboard PPDB` tab when `hasPermission('admission:read') && hasModule('admission')`.

### 2. Auto-Resolved Multi-Committee WhatsApp (All Active `admission_staff` + Optional Hotline)
- Add pure, shared helpers in `src/domains/admission/ppdbUtils.ts`:
  - `collectAdmissionStaffWaRecipients({ targetTenantId, users, memberships })`:
    - Resolves all active users in `targetTenantId` holding role `'admission_staff'` via an `ACTIVE` `tenant_memberships` record for `targetTenantId`, or (when no tenant membership record with explicit roles exists for that user) via `users.role` / `users.additionalRoles`. When an `ACTIVE` membership explicitly lists roles for `targetTenantId`, it is authoritative over stale `users` role fields.
    - Strictly excludes cross-tenant users, users with non-active status (`SUSPENDED`/`BLOCKED`/`REVOKED`/`GRADUATED`/`DISABLED`/`INACTIVE`/`PENDING`/`REMOVED`/`ARCHIVED`/`DELETED`), and users whose membership for `targetTenantId` has any non-`ACTIVE` status.
    - Reads `waNumber` (fallback `phone`), normalizes via `normalizeWaPhoneToIntl`, validates 10–16 digits, deduplicates by `uid`/email, and returns structured metadata for both server dispatch and UI display.
  - `buildPpdbCommitteeWaTargets({ recipients, hotlineWaPhone, defaultGroupId, maxRecipients = 10 })`:
    - Builds a deduplicated list of all valid `admission_staff` WA numbers plus optional `hotlineWaPhone` (capped at 10, reserving a slot so a configured valid `hotlineWaPhone` is never silently dropped when 10+ staff exist).
    - Falls back to `defaultGroupId` **only** when zero personal/hotline WA numbers exist.
    - Resolves `primaryFallbackPhone` as valid `hotlineWaPhone` if present, otherwise the first valid `admission_staff` WA number, for public `wa.me` fallback buttons on `PPDBLanding.tsx`.
- Update `server/ppdbApi.ts`:
  - `loadPpdbTenantContext(tenantId)` loads tenant-scoped `users` & `tenant_memberships`, computes `committeeWaTargets` and `primaryFallbackPhone`.
  - `POST /api/ppdb/register` and `POST /api/ppdb/revise-documents` fan out non-blocking WA notifications via `Promise.allSettled` to **all** `committeeWaTargets` and return `committeeWaSent`, `committeeWaSentCount`, and `committeeWaPhone`.
- Update `src/pages/admin/admission/SelectionConfigTab.tsx`:
  - Display an automatic read-only panel **"Panitia PPDB Aktif (Otomatis dari Kelola Peran)"** (supporting both Live MySQL and Virtual Sandbox Mode) showing each appointed staff member and their WA readiness (or an honest warning if missing WA / no staff appointed — zero dummy data).
  - Relabel `ppdb_settings.committeeWaPhone` as **"Nomor WA Hotline Tambahan (Opsional)"**.

## Verification Plan
- TDD (RED -> GREEN) unit tests in `src/domains/admission/ppdbUtils.test.ts` and `server/ppdbApi.test.ts`.
- Run full unit test suite (`tsx --test`), `npm.cmd run lint`, `npm.cmd run build`, and `graphify update .`.
- Final whole-branch review by `research` subagent (`Model: "pro"`) against this spec.
