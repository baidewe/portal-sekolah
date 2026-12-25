# Combined Class & Manual Schedule Template Implementation Plan

> **For agentic workers:** Executing natively task-by-task with TDD and full verification.

**Goal:** Enable Curriculum admins to mark combined classes (with optional notes) for shared subjects, allow valid combined-class overlaps in both manual drag-and-drop and automated schedule generation while preserving strict conflict detection, and render an immediately usable empty schedule matrix + full Rest Area (Manual Mode) alongside the AI Auto-Generate button.

**Architecture:** Preserve 1-record-per-class storage in `curriculum_data.teachingLoads` and `schedules` with optional `combinedGroupId` and `combinedNote` metadata for 100% backward compatibility across RBAC, LMS, Student, Teacher, Exam, and Legal SK modules. Pure helper functions in `scheduleBatchUtils.ts` enforce conflict sharing rules and orphan group cleanup; `scheduleGenerator.ts` schedules grouped loads synchronously; `scheduleSessionUtils.ts` groups consecutive periods per `(dayIndex, className, subject)` without splitting parallel sessions.

**Tech Stack:** React 19, TypeScript, Tailwind CSS, Node built-in test runner (`npx tsx --test`), MySQL-backed local-firebase adapter.

**Spec:** `docs/superpowers/specs/2026-12-23-combined-class-and-manual-schedule-design.md`

## Global Constraints
- JP counting (teacher load capacity & SK Mengajar) and teacher attendance remain normal per class/rombel.
- Drag-and-drop stays free single-block movement; conflict blocking (`BENTROK DICEGAH`) remains strict for all non-grouped teacher overlaps.
- No database schema breaking changes; all new fields (`combinedGroupId`, `combinedNote`) are optional.
- Atomic single-batch save for `schedules` + `curriculum_data.scheduleRestArea` (cPanel HTTP 508 safe).

## Review Focus
1. Marking two classes as combined after a schedule was already saved — `attachCombinedMetadataToSchedules` must propagate `combinedGroupId`/`combinedNote` onto loaded grid items so drag-drop immediately recognizes them.
2. Deleting one class from a 2-class combined group (via Beban Mengajar or Parameter Kelas) — `cleanupOrphanCombinedGroups` must clear `combinedGroupId` on the lone remaining load.
3. Dropping a combined-class block onto a slot where the same teacher already teaches a *different* subject or non-grouped class — `canShareTeacherSlot` must still reject it.
4. Generating a schedule when combined classes have unequal `hours` (e.g. 2 JP vs 3 JP) — `generateSchedule` schedules `Math.min` hours together and remaining hours as regular slots without losing any JP.
5. Teacher teaching 2 combined classes consecutively (Jam 1–2) — `groupConsecutiveScheduleSessions` must keep each class as a single `Jam ke-1–2 (2 JP)` session instead of 4 split 1-JP sessions.

---

### Task 1: Types & Pure Combined-Class Helpers
**Files:** `src/domains/academic/types.ts`, `src/domains/academic/scheduleBatchUtils.ts`, `src/domains/academic/scheduleBatchUtils.test.ts`
- [ ] Write failing unit tests for `canShareTeacherSlot`, `cleanupOrphanCombinedGroups`, `attachCombinedMetadataToSchedules`, and `combinedGroupId`/`combinedNote` preservation in `sanitizeRestAreaItems`, `reconcileRestAreaItems`, `buildReplaceSchedulesPlan`.
- [ ] Run `npx tsx --test src/domains/academic/scheduleBatchUtils.test.ts` (verify FAIL).
- [ ] Implement types and helpers.
- [ ] Re-run tests (verify PASS).

### Task 2: Combined-Class Scheduling in `scheduleGenerator.ts`
**Files:** `src/lib/scheduleGenerator.ts`, `src/lib/scheduleGenerator.test.ts`
- [ ] Write failing tests verifying synchronous placement of combined groups, unequal-hour splitting, time-off respect, and non-grouped double-booking prevention.
- [ ] Run `npx tsx --test src/lib/scheduleGenerator.test.ts` (verify FAIL).
- [ ] Implement combined-block grouping, placement, backtracking, and greedy fallback in `generateSchedule`.
- [ ] Re-run tests (verify PASS).

### Task 3: Parallel-Session Consecutive Grouping in `scheduleSessionUtils.ts`
**Files:** `src/lib/scheduleSessionUtils.ts`, `src/lib/scheduleSessionUtils.test.ts`
- [ ] Write failing test for parallel combined-class consecutive slots (Jam 1–2 for `XI-IPA` & `XI-IPS` same teacher).
- [ ] Run `npx tsx --test src/lib/scheduleSessionUtils.test.ts` (verify FAIL).
- [ ] Update `groupConsecutiveScheduleSessions` to merge consecutive periods per `(dayIndex, className, subject)` bucket before chronological sort.
- [ ] Re-run tests (verify PASS).

### Task 4: Curriculum Dashboard UI (Beban Mengajar, Parameter Kelas, Otomatisasi Jadwal)
**Files:** `src/pages/curriculum/CurriculumDashboard.tsx`
- [ ] Add `combinedGroupId` & `combinedNote` to `TeachingLoad` interface.
- [ ] Run `cleanupOrphanCombinedGroups` when deleting a class in `ParameterMasterPanel`.
- [ ] Update `BebanMengajarPanel` with "Kelas Gabungan" multi-class add mode, optional `combinedNote`, group badges, and quick combine/ungroup/edit-note actions for existing loads.
- [ ] Update `OtomatisasiPanel`: show empty Manual Mode template matrix + full Rest Area immediately when DB is empty and `isReady`; add top "Generate Otomatis (AI)" button (with overwrite confirmation when grid non-empty), "Kosongkan Grid ke Rest Area (Tanpa Simpan)", `canShareTeacherSlot` conflict validation + combined-class info banner + visual badges/tooltips + CSV `Keterangan` column.

### Task 5: Full Verification & Graphify Update
- [ ] Run all unit tests (`npx tsx --test src/domains/academic/scheduleBatchUtils.test.ts src/lib/scheduleGenerator.test.ts src/lib/scheduleSessionUtils.test.ts`).
- [ ] Run `npm run lint` (`tsc --noEmit`).
- [ ] Run `npm run build`.
- [ ] Run `graphify update .`.
