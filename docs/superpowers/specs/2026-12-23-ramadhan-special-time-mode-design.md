# Design Spec: Mode Waktu Khusus (Ramadhan / Pengurangan Jam Belajar)

- **Date:** 2026-12-23
- **Branch:** `2026-12-23-ramadhan-special-time-mode`
- **Status:** Approved & In Implementation

## Problem Statement
During Ramadhan (or other special operational periods), Indonesian schools keep the same number of lesson periods (`JP`) per day and per week so the core master schedule and teacher SOP evaluation remain intact, while shortening each period's duration in minutes (e.g., 45 min → 30 min regular, 35 min → 25 min Friday) and adjusting school start time, break count, break duration, and break placement.

## Architecture & Single Source of Truth (`src/lib/bellScheduleUtils.ts`)
- Extend `AcademicConfig` (`src/domains/academic/types.ts`) with optional, backward-compatible `specialTimeMode?: SpecialTimeModeConfig`:
  - `mode: 'off' | 'manual' | 'date_range'`
  - `label: string` (default `'Mode Ramadhan'`)
  - `startDate?: string` (`YYYY-MM-DD`, inclusive)
  - `endDate?: string` (`YYYY-MM-DD`, inclusive)
  - Regular & Friday overrides: `startTime`, `periodDuration`, `breakCount`, `breakDuration`, `break1AfterPeriod`, `break2AfterPeriod`, `fridayStartTime`, `fridayPeriodDuration`, `fridayBreakCount`, `fridayBreakDuration`, `fridayBreak1AfterPeriod`, `fridayBreak2AfterPeriod`.
- Pure utilities in `src/lib/bellScheduleUtils.ts` (TDD-tested in `src/lib/bellScheduleUtils.test.ts`):
  - `createRamadhanPreset(baseConfig)`: generates a sensible Ramadhan preset (Reguler 30m, Jumat 25m, istirahat 10m, 1x istirahat setelah JP ke-4).
  - `isSpecialTimeModeActive(special, dateIso)`: deterministic evaluation for `'off'`, `'manual'`, and `'date_range'` (handles swapped/missing dates safely).
  - `resolveEffectiveBellConfig(config, options)`: returns the active bell parameters (normal or special, with optional `forceMode?: 'normal' | 'special'` for pre-printing Ramadhan PDFs before the start date) + `isSpecialActive` + `activeLabel`.
  - `buildDayBellTimeline(bellConfig, { isFriday, periodsPerDay })`: computes exact clock start/end for every period (1..N), break rows (`IST`), and dismissal time (`endTime`).
  - `getPeriodClockRange(bellConfig, { isFriday, startPeriodIndex, endPeriodIndex })`: formats exact wall-clock range (e.g. `07:30 - 08:30`) across consecutive JP sessions (accounting for any break inside/before).

## Cross-Role Flow ("Input Sekali, Mengalir ke Semua Peran")
1. **Kurikulum → Struktur Waktu (`CurriculumDashboard.tsx`):**
   - Third card **"Mode Waktu Khusus (Ramadhan / Pengurangan Jam)"** with activation mode selector (`Nonaktif` / `Otomatis Rentang Tanggal` / `Aktif Manual`), 1-click **"Isi Preset Ramadhan"**, Reguler & Jumat inputs, and live dismissal time comparison preview (Jam Normal vs Jam Khusus).
2. **Kurikulum → Otomatisasi Jadwal / Cetak PDF (`CurriculumDashboard.tsx`):**
   - Optional quick selector next to `Cetak PDF` (**Jam Normal** vs **Jam Ramadhan/Khusus**) defaulting to active mode; both `WAKTU (SENIN-KAMIS)` and `WAKTU (JUM'AT)` tables and PDF subtitle use `buildDayBellTimeline`.
3. **Kurikulum & Guru → Ketersediaan (`CurriculumDashboard.tsx`, `KetersediaanPanel.tsx`):**
   - Uses `resolveEffectiveBellConfig` + `getPeriodClockRange` (removes duplicated time math).
4. **Dashboard Guru (`TeacherTodaySummary.tsx`) & Dashboard Siswa (`StudentDashboard.tsx`):**
   - Displays concise active badge/banner when `specialTimeMode` is active on the displayed date, plus accurate effective clock time ranges on sessions/schedule cards.
5. **Backward Compatibility & Sandbox Parity:**
   - Stored inside `curriculum_data` (`master`/year config); works identically in Live MySQL and Virtual Sandbox Mode (`vMaster`), with zero changes to `schedules`, `attendance_logs`, or `teacherComplianceUtils`.
