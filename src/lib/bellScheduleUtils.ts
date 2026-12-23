export type SpecialTimeActivationMode = 'off' | 'manual' | 'date_range';

export interface BellScheduleConfig {
  startTime: string;
  periodDuration: number;
  breakCount: number;
  breakDuration: number;
  break1AfterPeriod: number;
  break2AfterPeriod: number;
  fridayStartTime: string;
  fridayPeriodDuration: number;
  fridayBreakCount: number;
  fridayBreakDuration: number;
  fridayBreak1AfterPeriod: number;
  fridayBreak2AfterPeriod: number;
}

export interface SpecialTimeModeConfig extends Partial<BellScheduleConfig> {
  mode: SpecialTimeActivationMode;
  label: string;
  startDate?: string; // YYYY-MM-DD (inclusive)
  endDate?: string; // YYYY-MM-DD (inclusive)
}

export interface MasterBellConfigInput extends Partial<BellScheduleConfig> {
  specialTimeMode?: SpecialTimeModeConfig | null;
}

export interface ResolvedBellSchedule {
  bell: BellScheduleConfig;
  normalBell: BellScheduleConfig;
  isSpecialActive: boolean;
  activeLabel: string;
  specialConfig: SpecialTimeModeConfig | null;
}

export interface DayBellTimelineRow {
  type: 'period' | 'break';
  periodNumber?: number; // 1-based
  periodIndex?: number; // 0-based
  afterPeriod?: number;
  startTime: string;
  endTime: string;
}

export interface DayBellTimeline {
  rows: DayBellTimelineRow[];
  startTime: string;
  endTime: string;
  periodDuration: number;
  breakCount: number;
  breakDuration: number;
}

const DEFAULT_BELL_CONFIG: BellScheduleConfig = {
  startTime: '07:00',
  periodDuration: 45,
  breakCount: 2,
  breakDuration: 15,
  break1AfterPeriod: 4,
  break2AfterPeriod: 6,
  fridayStartTime: '07:00',
  fridayPeriodDuration: 35,
  fridayBreakCount: 2,
  fridayBreakDuration: 15,
  fridayBreak1AfterPeriod: 4,
  fridayBreak2AfterPeriod: 6,
};

function clampInt(raw: unknown, fallback: number, min: number, max: number): number {
  if (raw === null || raw === undefined || (typeof raw === 'string' && raw.trim() === '')) {
    return fallback;
  }
  const num = Number(raw);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, Math.round(num)));
}

function cleanTimeString(raw: unknown, fallback: string): string {
  const text = String(raw || '').trim();
  if (/^\d{1,2}:\d{2}$/.test(text)) {
    const [h, m] = text.split(':').map(Number);
    if (h >= 0 && h <= 23 && m >= 0 && m <= 59) {
      return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
    }
  }
  return fallback;
}

export function formatLocalDateIso(date: Date = new Date()): string {
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export function parseTimeToMinutes(timeStr: string | undefined, fallbackMinutes = 7 * 60): number {
  const cleaned = cleanTimeString(timeStr, '');
  if (!cleaned) return fallbackMinutes;
  const [h, m] = cleaned.split(':').map(Number);
  return h * 60 + m;
}

export function formatMinutesToClock(totalMinutes: number, separator: ':' | '.' = ':'): string {
  const safe = ((Math.round(totalMinutes) % 1440) + 1440) % 1440;
  const hh = String(Math.floor(safe / 60)).padStart(2, '0');
  const mm = String(safe % 60).padStart(2, '0');
  return `${hh}${separator}${mm}`;
}

export function normalizeBellConfig(input?: Partial<BellScheduleConfig> | null): BellScheduleConfig {
  const src = input || {};
  const startTime = cleanTimeString(src.startTime, DEFAULT_BELL_CONFIG.startTime);
  const periodDuration = clampInt(src.periodDuration, DEFAULT_BELL_CONFIG.periodDuration, 10, 120);
  const breakCount = clampInt(src.breakCount, DEFAULT_BELL_CONFIG.breakCount, 0, 2);
  const breakDuration = clampInt(src.breakDuration, DEFAULT_BELL_CONFIG.breakDuration, 0, 60);
  const break1AfterPeriod = clampInt(src.break1AfterPeriod, DEFAULT_BELL_CONFIG.break1AfterPeriod, 1, 15);
  const break2AfterPeriod = clampInt(src.break2AfterPeriod, DEFAULT_BELL_CONFIG.break2AfterPeriod, 1, 15);

  const fridayStartTime = cleanTimeString(src.fridayStartTime, startTime);
  const fridayPeriodDuration = clampInt(
    src.fridayPeriodDuration,
    DEFAULT_BELL_CONFIG.fridayPeriodDuration,
    10,
    120
  );
  const fridayBreakCount = clampInt(
    src.fridayBreakCount !== undefined ? src.fridayBreakCount : breakCount,
    DEFAULT_BELL_CONFIG.fridayBreakCount,
    0,
    2
  );
  const fridayBreakDuration = clampInt(
    src.fridayBreakDuration !== undefined ? src.fridayBreakDuration : breakDuration,
    DEFAULT_BELL_CONFIG.fridayBreakDuration,
    0,
    60
  );
  const fridayBreak1AfterPeriod = clampInt(
    src.fridayBreak1AfterPeriod !== undefined ? src.fridayBreak1AfterPeriod : break1AfterPeriod,
    DEFAULT_BELL_CONFIG.fridayBreak1AfterPeriod,
    1,
    15
  );
  const fridayBreak2AfterPeriod = clampInt(
    src.fridayBreak2AfterPeriod !== undefined ? src.fridayBreak2AfterPeriod : break2AfterPeriod,
    DEFAULT_BELL_CONFIG.fridayBreak2AfterPeriod,
    1,
    15
  );

  return {
    startTime,
    periodDuration,
    breakCount,
    breakDuration,
    break1AfterPeriod,
    break2AfterPeriod,
    fridayStartTime,
    fridayPeriodDuration,
    fridayBreakCount,
    fridayBreakDuration,
    fridayBreak1AfterPeriod,
    fridayBreak2AfterPeriod,
  };
}

export function createRamadhanPreset(baseConfig?: Partial<BellScheduleConfig> | null): SpecialTimeModeConfig {
  const base = normalizeBellConfig(baseConfig);
  return {
    mode: 'date_range',
    label: 'Mode Ramadhan',
    startDate: '',
    endDate: '',
    startTime: base.startTime,
    periodDuration: 30,
    breakCount: 1,
    breakDuration: 10,
    break1AfterPeriod: base.break1AfterPeriod,
    break2AfterPeriod: base.break2AfterPeriod,
    fridayStartTime: base.fridayStartTime,
    fridayPeriodDuration: 25,
    fridayBreakCount: 1,
    fridayBreakDuration: 10,
    fridayBreak1AfterPeriod: base.fridayBreak1AfterPeriod,
    fridayBreak2AfterPeriod: base.fridayBreak2AfterPeriod,
  };
}

export function isSpecialTimeModeActive(
  special?: SpecialTimeModeConfig | null,
  dateIso: string = formatLocalDateIso()
): boolean {
  if (!special || typeof special !== 'object') return false;
  if (special.mode === 'manual') return true;
  if (special.mode !== 'date_range') return false;

  const start = String(special.startDate || '').trim();
  const end = String(special.endDate || '').trim();
  const target = String(dateIso || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(start) || !/^\d{4}-\d{2}-\d{2}$/.test(end) || !/^\d{4}-\d{2}-\d{2}$/.test(target)) {
    return false;
  }
  if (start > end) return false;
  return target >= start && target <= end;
}

export function resolveEffectiveBellConfig(
  config?: MasterBellConfigInput | null,
  options?: { dateIso?: string; forceMode?: 'normal' | 'special' }
): ResolvedBellSchedule {
  const normalBell = normalizeBellConfig(config);
  const special = config?.specialTimeMode || null;
  const activeLabel = String(special?.label || 'Mode Ramadhan').trim() || 'Mode Ramadhan';

  let isSpecialActive = false;
  if (options?.forceMode === 'normal') {
    isSpecialActive = false;
  } else if (options?.forceMode === 'special') {
    isSpecialActive = Boolean(special);
  } else {
    isSpecialActive = isSpecialTimeModeActive(special, options?.dateIso);
  }

  if (!isSpecialActive || !special) {
    return {
      bell: normalBell,
      normalBell,
      isSpecialActive: false,
      activeLabel: '',
      specialConfig: special,
    };
  }

  const mergedBell = normalizeBellConfig({
    startTime: cleanTimeString(special.startTime, normalBell.startTime),
    periodDuration: special.periodDuration ?? normalBell.periodDuration,
    breakCount: special.breakCount ?? normalBell.breakCount,
    breakDuration: special.breakDuration ?? normalBell.breakDuration,
    break1AfterPeriod: special.break1AfterPeriod ?? normalBell.break1AfterPeriod,
    break2AfterPeriod: special.break2AfterPeriod ?? normalBell.break2AfterPeriod,
    fridayStartTime: cleanTimeString(special.fridayStartTime, normalBell.fridayStartTime),
    fridayPeriodDuration: special.fridayPeriodDuration ?? normalBell.fridayPeriodDuration,
    fridayBreakCount: special.fridayBreakCount ?? normalBell.fridayBreakCount,
    fridayBreakDuration: special.fridayBreakDuration ?? normalBell.fridayBreakDuration,
    fridayBreak1AfterPeriod: special.fridayBreak1AfterPeriod ?? normalBell.fridayBreak1AfterPeriod,
    fridayBreak2AfterPeriod: special.fridayBreak2AfterPeriod ?? normalBell.fridayBreak2AfterPeriod,
  });

  return {
    bell: mergedBell,
    normalBell,
    isSpecialActive: true,
    activeLabel,
    specialConfig: special,
  };
}

export function shouldInsertBreakAfterPeriod(
  bellConfig: Partial<BellScheduleConfig>,
  options: { isFriday: boolean; periodNumber: number; periodsPerDay: number }
): boolean {
  const bell = normalizeBellConfig(bellConfig);
  const periods = clampInt(options.periodsPerDay, 8, 1, 16);
  const p = Math.floor(Number(options.periodNumber) || 0);
  if (p < 1 || p >= periods) return false;

  const bCount = options.isFriday ? bell.fridayBreakCount : bell.breakCount;
  const bDuration = options.isFriday ? bell.fridayBreakDuration : bell.breakDuration;
  if (bDuration <= 0 || bCount <= 0) return false;

  const b1 = options.isFriday ? bell.fridayBreak1AfterPeriod : bell.break1AfterPeriod;
  const b2 = options.isFriday ? bell.fridayBreak2AfterPeriod : bell.break2AfterPeriod;
  return (bCount >= 1 && p === b1) || (bCount >= 2 && p === b2 && b2 !== b1);
}

export function buildDayBellTimeline(
  bellConfig: Partial<BellScheduleConfig>,
  options: { isFriday: boolean; periodsPerDay: number; separator?: ':' | '.' }
): DayBellTimeline {
  const bell = normalizeBellConfig(bellConfig);
  const sep = options.separator || ':';
  const periods = clampInt(options.periodsPerDay, 8, 1, 16);

  const startStr = options.isFriday ? bell.fridayStartTime : bell.startTime;
  const pDuration = options.isFriday ? bell.fridayPeriodDuration : bell.periodDuration;
  const bCount = options.isFriday ? bell.fridayBreakCount : bell.breakCount;
  const bDuration = options.isFriday ? bell.fridayBreakDuration : bell.breakDuration;

  let current = parseTimeToMinutes(startStr);
  const startClock = formatMinutesToClock(current, sep);
  const rows: DayBellTimelineRow[] = [];

  for (let p = 1; p <= periods; p++) {
    const pStart = formatMinutesToClock(current, sep);
    current += pDuration;
    const pEnd = formatMinutesToClock(current, sep);
    rows.push({
      type: 'period',
      periodNumber: p,
      periodIndex: p - 1,
      startTime: pStart,
      endTime: pEnd,
    });

    if (shouldInsertBreakAfterPeriod(bell, { isFriday: options.isFriday, periodNumber: p, periodsPerDay: periods })) {
      const bStart = formatMinutesToClock(current, sep);
      current += bDuration;
      const bEnd = formatMinutesToClock(current, sep);
      rows.push({
        type: 'break',
        afterPeriod: p,
        startTime: bStart,
        endTime: bEnd,
      });
    }
  }

  return {
    rows,
    startTime: startClock,
    endTime: formatMinutesToClock(current, sep),
    periodDuration: pDuration,
    breakCount: bCount,
    breakDuration: bDuration,
  };
}

export function getPeriodClockRange(
  bellConfig: Partial<BellScheduleConfig>,
  options: { isFriday: boolean; startPeriodIndex: number; endPeriodIndex?: number; separator?: ':' | '.' }
): string {
  const startIdx = Math.max(0, Math.floor(Number(options.startPeriodIndex) || 0));
  const endIdx = Math.max(startIdx, Math.floor(Number(options.endPeriodIndex ?? startIdx) || startIdx));
  const timeline = buildDayBellTimeline(bellConfig, {
    isFriday: options.isFriday,
    periodsPerDay: endIdx + 1,
    separator: options.separator || ':',
  });
  const periodRows = timeline.rows.filter((r) => r.type === 'period');
  const first = periodRows[startIdx];
  const last = periodRows[endIdx] || first;
  if (!first || !last) return '';
  return `${first.startTime} - ${last.endTime}`;
}
