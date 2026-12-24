/**
 * Consecutive JP Schedule Session Grouping Utility
 *
 * Raw `schedules` documents store 1 document per 1 JP slot (`periodIndex`: 0 = Jam ke-1, 1 = Jam ke-2, ...)
 * so Curriculum timetable conflict detection and Prota/Promes JP/week calculations remain exact.
 *
 * For daily teaching attendance (`AbsensiPanel`), `TeacherTodaySummary`, and `TeacherJournalHistoryPanel`,
 * consecutive JP slots on the same day with the SAME class & SAME subject (e.g. Jam ke-1 & Jam ke-2 XI-IPA Prakarya)
 * represent ONE KBM session (1 Pertemuan) of N JP — so teachers only submit attendance ONCE per session
 * while accurately recording `jpCount` and `periodRange`.
 */

export interface GroupedTeachingSession {
  id: string;
  sessionKey: string;
  slotIds: string[];
  dayIndex: number;
  periodIndex: number; // start periodIndex (0-based)
  startPeriodIndex: number;
  endPeriodIndex: number;
  jpCount: number;
  periodRangeLabel: string; // e.g. "Jam ke-1" or "Jam ke-1–2"
  className: string;
  subject: string;
  teacherId?: string;
  teacherName?: string;
  startTime?: string;
  endTime?: string;
  displayTime: string;
  isExam: false;
}

function norm(v: unknown): string {
  return String(v || '').trim().toLowerCase();
}

export function formatPeriodRange(startPeriodIndex: number, endPeriodIndex: number): string {
  const startHuman = startPeriodIndex + 1;
  const endHuman = endPeriodIndex + 1;
  if (endHuman <= startHuman) {
    return `Jam ke-${startHuman}`;
  }
  return `Jam ke-${startHuman}–${endHuman}`;
}

export function formatSessionOptionLabel(session: {
  isExam?: boolean;
  roomName?: string;
  className?: string;
  subject?: string;
  periodRangeLabel?: string;
  periodIndex?: number;
  jpCount?: number;
}): string {
  if (session.isExam) {
    return `[UJIAN] ${session.roomName || session.className || '-'} — ${session.subject || '-'}`;
  }
  const range = session.periodRangeLabel || `Jam ke-${Number(session.periodIndex ?? 0) + 1}`;
  const jpSuffix = session.jpCount && session.jpCount > 1 ? ` (${session.jpCount} JP)` : ' (1 JP)';
  return `${range}${jpSuffix}: ${session.className || '-'} — ${session.subject || '-'}`;
}

/**
 * Merges consecutive JP slots belonging to the same day, class, and subject into single teaching sessions.
 * Non-consecutive sessions of the same class+subject on the same day (e.g. Jam 1–2 and Jam 7–8) remain separate sessions.
 */
export function groupConsecutiveScheduleSessions(rawSchedules: any[]): GroupedTeachingSession[] {
  if (!Array.isArray(rawSchedules) || rawSchedules.length === 0) return [];

  // 1. Sort chronologically by dayIndex, then periodIndex (fallback startTime)
  const sorted = [...rawSchedules]
    .filter((s) => s && (s.className || s.subject))
    .sort((a, b) => {
      const dayDiff = Number(a.dayIndex ?? 0) - Number(b.dayIndex ?? 0);
      if (dayDiff !== 0) return dayDiff;
      const pA = Number(a.periodIndex ?? -1);
      const pB = Number(b.periodIndex ?? -1);
      if (pA !== pB) return pA - pB;
      return String(a.startTime || '').localeCompare(String(b.startTime || ''));
    });

  // 2. Deduplicate exact duplicate (dayIndex, periodIndex, className, subject) slots if any
  const deduped: any[] = [];
  const seenSlots = new Set<string>();
  for (const s of sorted) {
    const slotKey = `${Number(s.dayIndex ?? 0)}::${Number(s.periodIndex ?? 0)}::${norm(s.className)}::${norm(s.subject)}`;
    if (seenSlots.has(slotKey)) continue;
    seenSlots.add(slotKey);
    deduped.push(s);
  }

  // 3. Merge consecutive periods for the same (dayIndex, className, subject)
  // Using a bucket map ensures parallel combined-class slots at the same periodIndex do not break merging.
  const sessions: GroupedTeachingSession[] = [];
  const lastSessionByBucket = new Map<string, GroupedTeachingSession>();

  for (const s of deduped) {
    const dayIdx = Number(s.dayIndex ?? 0);
    const pIdx = Number(s.periodIndex ?? 0);
    const cls = String(s.className || '').trim();
    const subj = String(s.subject || '').trim();
    const slotId = String(s.id || `slot_${dayIdx}_${pIdx}_${norm(cls)}_${norm(subj)}`);
    const bucketKey = `${dayIdx}::${norm(cls)}::${norm(subj)}`;

    const prev = lastSessionByBucket.get(bucketKey);
    const canMergeWithPrev = prev && pIdx === prev.endPeriodIndex + 1;

    if (canMergeWithPrev) {
      prev.endPeriodIndex = pIdx;
      prev.jpCount += 1;
      prev.slotIds.push(slotId);
      prev.periodRangeLabel = formatPeriodRange(prev.startPeriodIndex, prev.endPeriodIndex);
      if (s.endTime) prev.endTime = s.endTime;
      prev.sessionKey = `d${dayIdx}_p${prev.startPeriodIndex}-${prev.endPeriodIndex}_${norm(cls)}_${norm(subj)}`;
      prev.displayTime = prev.startTime || prev.periodRangeLabel;
    } else {
      const rangeLabel = formatPeriodRange(pIdx, pIdx);
      const nextSession: GroupedTeachingSession = {
        id: slotId,
        sessionKey: `d${dayIdx}_p${pIdx}-${pIdx}_${norm(cls)}_${norm(subj)}`,
        slotIds: [slotId],
        dayIndex: dayIdx,
        periodIndex: pIdx,
        startPeriodIndex: pIdx,
        endPeriodIndex: pIdx,
        jpCount: 1,
        periodRangeLabel: rangeLabel,
        className: cls,
        subject: subj,
        teacherId: s.teacherId,
        teacherName: s.teacherName,
        startTime: s.startTime,
        endTime: s.endTime,
        displayTime: s.startTime || rangeLabel,
        isExam: false,
      };
      sessions.push(nextSession);
      lastSessionByBucket.set(bucketKey, nextSession);
    }
  }

  sessions.sort((a, b) => {
    if (a.dayIndex !== b.dayIndex) return a.dayIndex - b.dayIndex;
    if (a.startPeriodIndex !== b.startPeriodIndex) return a.startPeriodIndex - b.startPeriodIndex;
    const clsCmp = a.className.localeCompare(b.className);
    if (clsCmp !== 0) return clsCmp;
    return a.subject.localeCompare(b.subject);
  });

  return sessions;
}

/**
 * Checks whether a grouped session has already been logged in `attendance_logs` for a given ISO date.
 * Matches exact `sessionKey` first; falls back to (className + subject) only when the teacher has
 * a single session for that class+subject on that day (so split morning/afternoon sessions work cleanly).
 */
export function isSessionAlreadyLogged(
  session: { sessionKey?: string; className?: string; subject?: string },
  sameDaySessionsCountForClassSubject: number,
  todayLogs: any[]
): any | null {
  if (!Array.isArray(todayLogs) || todayLogs.length === 0) return null;

  if (session.sessionKey) {
    const exact = todayLogs.find((l) => l && l.sessionKey === session.sessionKey);
    if (exact) return exact;
  }

  // Fallback for legacy logs without `sessionKey` when there's only 1 session for that class+subject today
  if (sameDaySessionsCountForClassSubject <= 1) {
    const byClassSubj = todayLogs.find(
      (l) => l && norm(l.className) === norm(session.className) && norm(l.subject) === norm(session.subject)
    );
    if (byClassSubj) return byClassSubj;
  }

  return null;
}
