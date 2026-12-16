/**
 * Academic Calendar Shared Domain Utilities
 *
 * Standardizes Indonesian School Academic Calendar events across:
 * - Kurikulum -> Kalender Akademik (4 official event types + grade scope)
 * - Kurikulum -> Manajemen Ujian (holiday conflict guard, period shortcuts, auto-sync on publish)
 * - Guru -> Absensi & Jurnal (auto-switch to Exam Mode per affected grade, clean non-KBM banners)
 * - Guru -> TeacherTodaySummary (H-14 Exam Pacing Countdown Alert)
 * - Guru -> Prota & Promes + Server Rule Engine (grade-aware JP effective deduction)
 *
 * 100% backward-compatible with legacy `{ date, description, isHoliday }` records.
 */

export type CalendarEventType = 'HOLIDAY' | 'EXAM' | 'ACTIVITY' | 'INFO';

export interface AcademicCalendarEvent {
  date: string; // canonical ISO "YYYY-MM-DD" or "YYYY-MM-DD to YYYY-MM-DD"
  description: string;
  isHoliday?: boolean;
  eventType?: CalendarEventType;
  suspendKbm?: boolean;
  affectedGrades?: string[]; // empty or ['ALL'] = all classes; e.g. ['XII'] = only grade XII
  source?: 'manual' | 'ai' | 'exam_sync';
}

export interface NormalizedCalendarEvent extends AcademicCalendarEvent {
  date: string;
  description: string;
  eventType: CalendarEventType;
  suspendKbm: boolean;
  isHoliday: boolean;
  affectedGrades: string[];
}

export const CALENDAR_EVENT_TYPE_META: Record<
  CalendarEventType,
  {
    label: string;
    shortLabel: string;
    defaultSuspendKbm: boolean;
    badgeClass: string;
    bannerClass: string;
  }
> = {
  HOLIDAY: {
    label: 'Libur Resmi / Cuti',
    shortLabel: 'Libur',
    defaultSuspendKbm: true,
    badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
    bannerClass: 'bg-rose-50 border-rose-200 text-rose-900',
  },
  EXAM: {
    label: 'Pekan Ujian / Asesmen',
    shortLabel: 'Ujian',
    defaultSuspendKbm: true,
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    bannerClass: 'bg-amber-50 border-amber-200 text-amber-950',
  },
  ACTIVITY: {
    label: 'Kegiatan Sekolah (Non-KBM)',
    shortLabel: 'Kegiatan',
    defaultSuspendKbm: true,
    badgeClass: 'bg-indigo-50 text-indigo-700 border-indigo-200',
    bannerClass: 'bg-indigo-50 border-indigo-200 text-indigo-900',
  },
  INFO: {
    label: 'Agenda Info (KBM Normal)',
    shortLabel: 'Info',
    defaultSuspendKbm: false,
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
    bannerClass: 'bg-slate-50 border-slate-200 text-slate-800',
  },
};

export const GRADE_SCOPE_OPTIONS: { value: string; label: string }[] = [
  { value: 'ALL', label: 'Semua Kelas' },
  { value: 'X', label: 'Khusus Kelas X / 10' },
  { value: 'XI', label: 'Khusus Kelas XI / 11' },
  { value: 'XII', label: 'Khusus Kelas XII / 12' },
  { value: 'VII', label: 'Khusus Kelas VII / 7' },
  { value: 'VIII', label: 'Khusus Kelas VIII / 8' },
  { value: 'IX', label: 'Khusus Kelas IX / 9' },
  { value: 'VI', label: 'Khusus Kelas VI / 6' },
];

const EXAM_KEYWORD_REGEX =
  /\b(pts|sts|pas|sas|asat|uas|uts|kts|ujian|asesmen\s+sumatif|asesmen\s+akhir|tka|penilaian\s+tengah|penilaian\s+akhir)\b/i;
const ACTIVITY_KEYWORD_REGEX =
  /\b(mpls|kpp|classmeeting|class\s+meeting|rapor|raport|kokurikuler|pesantren|ldks|permulaan\s+puasa|pondok\s+ramadhan)\b/i;

export function formatSingleIsoToId(d: string): string {
  const m = String(d || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return String(d || '').trim();
  return `${m[3]}-${m[2]}-${m[1]}`;
}

export function formatCalendarDateToIndonesian(raw: string): string {
  const text = String(raw || '').trim();
  if (!text) return '';
  const rangeMatch = text.match(/^(\d{4}-\d{2}-\d{2})\s+(?:to|s\/d|-)\s+(\d{4}-\d{2}-\d{2})$/i);
  if (rangeMatch) {
    return `${formatSingleIsoToId(rangeMatch[1])} s/d ${formatSingleIsoToId(rangeMatch[2])}`;
  }
  return formatSingleIsoToId(text);
}

export function parseSingleIdToIso(d: string): string {
  const trimmed = String(d || '').trim();
  const idMatch = trimmed.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
  if (idMatch) {
    const dd = idMatch[1].padStart(2, '0');
    const mm = idMatch[2].padStart(2, '0');
    return `${idMatch[3]}-${mm}-${dd}`;
  }
  return trimmed;
}

export function normalizeCalendarDateToIso(raw: string): string {
  const text = String(raw || '').trim();
  if (!text) return '';
  const rangeMatch = text.match(
    /^(\d{1,2}[-/]\d{1,2}[-/]\d{4}|\d{4}-\d{2}-\d{2})\s+(?:s\/d|sd|to|sampai|-)\s+(\d{1,2}[-/]\d{1,2}[-/]\d{4}|\d{4}-\d{2}-\d{2})$/i
  );
  if (rangeMatch) {
    return `${parseSingleIdToIso(rangeMatch[1])} to ${parseSingleIdToIso(rangeMatch[2])}`;
  }
  return parseSingleIdToIso(text);
}

export function parseIsoDateRange(rawDate: string): { start: string; end: string } | null {
  const iso = normalizeCalendarDateToIso(rawDate);
  if (!iso) return null;
  if (iso.includes(' to ')) {
    const [start, end] = iso.split(' to ').map((s) => s.trim());
    if (/^\d{4}-\d{2}-\d{2}$/.test(start) && /^\d{4}-\d{2}-\d{2}$/.test(end)) {
      return start <= end ? { start, end } : { start: end, end: start };
    }
    return null;
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) {
    return { start: iso, end: iso };
  }
  return null;
}

export function expandIsoDateRange(startIso: string, endIso: string, maxDays = 45): string[] {
  const s = new Date(`${startIso}T00:00:00`);
  const e = new Date(`${endIso}T00:00:00`);
  if (Number.isNaN(s.getTime()) || Number.isNaN(e.getTime()) || s > e) return [];
  const out: string[] = [];
  const cur = new Date(s.getTime());
  let guard = 0;
  while (cur <= e && guard < maxDays) {
    out.push(
      `${cur.getFullYear()}-${String(cur.getMonth() + 1).padStart(2, '0')}-${String(cur.getDate()).padStart(2, '0')}`
    );
    cur.setDate(cur.getDate() + 1);
    guard++;
  }
  return out;
}

/**
 * Extracts normalized Roman grade level ('X', 'XI', 'XII', 'VII', 'VIII', 'IX', etc.) from className.
 */
export function extractGradeLevel(className: string): string {
  const clean = String(className || '')
    .toUpperCase()
    .replace(/^KELAS\s+/i, '')
    .trim();
  if (!clean) return '';
  if (/^(XII|12)\b/.test(clean) || /^12[-_\s]/.test(clean) || /^XII[-_\s]/.test(clean)) return 'XII';
  if (/^(XI|11)\b/.test(clean) || /^11[-_\s]/.test(clean) || /^XI[-_\s]/.test(clean)) return 'XI';
  if (/^(X|10)\b/.test(clean) || /^10[-_\s]/.test(clean) || /^X[-_\s]/.test(clean)) return 'X';
  if (/^(IX|9)\b/.test(clean) || /^9[-_\s]/.test(clean) || /^IX[-_\s]/.test(clean)) return 'IX';
  if (/^(VIII|8)\b/.test(clean) || /^8[-_\s]/.test(clean) || /^VIII[-_\s]/.test(clean)) return 'VIII';
  if (/^(VII|7)\b/.test(clean) || /^7[-_\s]/.test(clean) || /^VII[-_\s]/.test(clean)) return 'VII';
  if (/^(VI|6)\b/.test(clean) || /^6[-_\s]/.test(clean)) return 'VI';
  if (/^(V|5)\b/.test(clean) || /^5[-_\s]/.test(clean)) return 'V';
  if (/^(IV|4)\b/.test(clean) || /^4[-_\s]/.test(clean)) return 'IV';
  if (/^(III|3)\b/.test(clean) || /^3[-_\s]/.test(clean)) return 'III';
  if (/^(II|2)\b/.test(clean) || /^2[-_\s]/.test(clean)) return 'II';
  if (/^(I|1)\b/.test(clean) || /^1[-_\s]/.test(clean)) return 'I';
  return '';
}

export function inferGradesFromClassList(classNames: string[]): string[] {
  const set = new Set<string>();
  for (const c of classNames || []) {
    const g = extractGradeLevel(c);
    if (g) set.add(g);
  }
  return Array.from(set).sort();
}

export function normalizeCalendarEvent(raw: any): NormalizedCalendarEvent {
  const description = String(raw?.description || '').trim();
  const date = normalizeCalendarDateToIso(String(raw?.date || ''));

  let eventType: CalendarEventType;
  if (
    raw?.eventType === 'HOLIDAY' ||
    raw?.eventType === 'EXAM' ||
    raw?.eventType === 'ACTIVITY' ||
    raw?.eventType === 'INFO'
  ) {
    eventType = raw.eventType;
  } else if (EXAM_KEYWORD_REGEX.test(description)) {
    eventType = 'EXAM';
  } else if (raw?.isHoliday === true) {
    eventType = 'HOLIDAY';
  } else if (ACTIVITY_KEYWORD_REGEX.test(description)) {
    eventType = 'ACTIVITY';
  } else {
    eventType = 'INFO';
  }

  let suspendKbm: boolean;
  if (typeof raw?.suspendKbm === 'boolean') {
    suspendKbm = raw.suspendKbm;
  } else if (eventType === 'HOLIDAY' || eventType === 'EXAM') {
    suspendKbm = true;
  } else if (eventType === 'ACTIVITY') {
    suspendKbm = Boolean(raw?.isHoliday);
  } else {
    suspendKbm = false;
  }

  const rawGrades = Array.isArray(raw?.affectedGrades)
    ? raw.affectedGrades.map((g: any) => String(g || '').trim().toUpperCase()).filter(Boolean)
    : [];
  const affectedGrades = rawGrades.length === 0 || rawGrades.includes('ALL') ? ['ALL'] : Array.from(new Set(rawGrades));

  return {
    ...raw,
    date,
    description,
    eventType,
    suspendKbm,
    isHoliday: eventType === 'HOLIDAY',
    affectedGrades,
  };
}

export function doesEventAffectClass(ev: NormalizedCalendarEvent, className?: string): boolean {
  if (!className) return true;
  if (!ev.affectedGrades || ev.affectedGrades.length === 0 || ev.affectedGrades.includes('ALL')) {
    return true;
  }
  const cleanClass = String(className).trim().toUpperCase();
  const grade = extractGradeLevel(cleanClass);
  return ev.affectedGrades.some((g) => g === 'ALL' || g === grade || g === cleanClass);
}

export function formatAffectedGradesLabel(affectedGrades?: string[]): string {
  if (!affectedGrades || affectedGrades.length === 0 || affectedGrades.includes('ALL')) {
    return 'Semua Kelas';
  }
  return `Kelas ${affectedGrades.join(', ')}`;
}

export function getEventsOnDate(rawEvents: any[], isoDate: string): NormalizedCalendarEvent[] {
  if (!Array.isArray(rawEvents) || !isoDate) return [];
  const out: NormalizedCalendarEvent[] = [];
  for (const raw of rawEvents) {
    const ev = normalizeCalendarEvent(raw);
    const range = parseIsoDateRange(ev.date);
    if (!range) continue;
    if (isoDate >= range.start && isoDate <= range.end) {
      out.push(ev);
    }
  }
  return out;
}

export interface CalendarExamPeriod {
  description: string;
  startIso: string;
  endIso: string;
  displayRangeId: string;
  dates: string[];
  affectedGrades: string[];
}

export function getCalendarExamPeriods(rawEvents: any[]): CalendarExamPeriod[] {
  if (!Array.isArray(rawEvents)) return [];
  const periods: CalendarExamPeriod[] = [];
  for (const raw of rawEvents) {
    const ev = normalizeCalendarEvent(raw);
    if (ev.eventType !== 'EXAM') continue;
    const range = parseIsoDateRange(ev.date);
    if (!range) continue;
    periods.push({
      description: ev.description || 'Pekan Ujian',
      startIso: range.start,
      endIso: range.end,
      displayRangeId: formatCalendarDateToIndonesian(ev.date),
      dates: expandIsoDateRange(range.start, range.end, 30),
      affectedGrades: ev.affectedGrades,
    });
  }
  return periods.sort((a, b) => a.startIso.localeCompare(b.startIso));
}

export interface UpcomingExamAlert {
  description: string;
  startIso: string;
  endIso: string;
  displayStartId: string;
  displayRangeId: string;
  daysUntil: number; // 0 = ongoing / starts today, >0 = upcoming
  isOngoing: boolean;
  affectedGrades: string[];
}

export function getUpcomingExamAlerts(
  rawEvents: any[],
  fromIsoDate: string,
  maxDaysAhead = 14,
  teacherClasses?: string[]
): UpcomingExamAlert[] {
  if (!Array.isArray(rawEvents) || !fromIsoDate) return [];
  const fromMs = Date.parse(`${fromIsoDate}T00:00:00Z`);
  if (Number.isNaN(fromMs)) return [];
  const dayMs = 24 * 60 * 60 * 1000;

  const alerts: UpcomingExamAlert[] = [];
  for (const raw of rawEvents) {
    const ev = normalizeCalendarEvent(raw);
    if (ev.eventType !== 'EXAM') continue;
    if (teacherClasses && teacherClasses.length > 0) {
      const relevant = teacherClasses.some((cls) => doesEventAffectClass(ev, cls));
      if (!relevant) continue;
    }
    const range = parseIsoDateRange(ev.date);
    if (!range) continue;
    const startMs = Date.parse(`${range.start}T00:00:00Z`);
    const endMs = Date.parse(`${range.end}T00:00:00Z`);
    if (Number.isNaN(startMs) || Number.isNaN(endMs)) continue;

    // Ongoing exam today
    if (fromMs >= startMs && fromMs <= endMs) {
      alerts.push({
        description: ev.description || 'Pekan Ujian',
        startIso: range.start,
        endIso: range.end,
        displayStartId: formatSingleIsoToId(range.start),
        displayRangeId: formatCalendarDateToIndonesian(ev.date),
        daysUntil: 0,
        isOngoing: true,
        affectedGrades: ev.affectedGrades,
      });
      continue;
    }

    const daysUntil = Math.round((startMs - fromMs) / dayMs);
    if (daysUntil > 0 && daysUntil <= maxDaysAhead) {
      alerts.push({
        description: ev.description || 'Pekan Ujian',
        startIso: range.start,
        endIso: range.end,
        displayStartId: formatSingleIsoToId(range.start),
        displayRangeId: formatCalendarDateToIndonesian(ev.date),
        daysUntil,
        isOngoing: false,
        affectedGrades: ev.affectedGrades,
      });
    }
  }

  return alerts.sort((a, b) => a.daysUntil - b.daysUntil);
}

/**
 * Idempotently syncs a published exam date into academic_calendar events without creating duplicates
 * if an existing EXAM event already covers that date and grade scope.
 */
export function upsertExamDateIntoCalendar(
  existingRawEvents: any[],
  params: {
    isoDate: string;
    examTitle: string;
    affectedGrades?: string[];
  }
): { events: AcademicCalendarEvent[]; added: boolean } {
  const list: AcademicCalendarEvent[] = Array.isArray(existingRawEvents)
    ? existingRawEvents.map((e) => ({ ...e }))
    : [];

  const targetGrades =
    params.affectedGrades && params.affectedGrades.length > 0 && !params.affectedGrades.includes('ALL')
      ? Array.from(new Set(params.affectedGrades.map((g) => g.toUpperCase())))
      : ['ALL'];

  // Check if an existing EXAM event already covers this date & target grades
  const alreadyCovered = list.some((raw) => {
    const ev = normalizeCalendarEvent(raw);
    if (ev.eventType !== 'EXAM') return false;
    const range = parseIsoDateRange(ev.date);
    if (!range || params.isoDate < range.start || params.isoDate > range.end) return false;
    if (ev.affectedGrades.includes('ALL')) return true;
    return targetGrades.every((g) => ev.affectedGrades.includes(g));
  });

  if (alreadyCovered) {
    return { events: list, added: false };
  }

  list.push({
    date: params.isoDate,
    description: params.examTitle || 'Pelaksanaan Ujian Sekolah / Asesmen',
    eventType: 'EXAM',
    suspendKbm: true,
    isHoliday: false,
    affectedGrades: targetGrades,
    source: 'exam_sync',
  });

  // Sort chronologically by start date
  list.sort((a, b) => {
    const ra = parseIsoDateRange(a.date)?.start || a.date || '';
    const rb = parseIsoDateRange(b.date)?.start || b.date || '';
    return ra.localeCompare(rb);
  });

  return { events: list, added: true };
}
