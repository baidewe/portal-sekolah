import type {
  CbtAnswerKey,
  CbtQuestionContent,
  CbtQuestionType,
  CbtStudentAnswerValue,
} from './cbtTypes';

export interface CbtLockedQuestionOrderEntry {
  questionId: string;
  weight: number;
  optionOrder?: string[];
  statementOrder?: string[];
  responseOrder?: string[];
}

export interface CbtOrderBuildInputItem {
  questionId: string;
  questionType: CbtQuestionType;
  weight: number;
  stimulusGroupId?: string | null;
  content: CbtQuestionContent;
}

// ============================================================================
// 1. Deterministic Seeded Shuffler (Locked per Session + Student)
// ============================================================================

function fnv1aHash(str: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function seededShuffle<T>(items: T[], seedStr: string): T[] {
  const arr = [...items];
  const rand = mulberry32(fnv1aHash(seedStr));
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/**
 * Builds a deterministic, stimulus-preserving, locked question & option order for a student attempt.
 * - Keeps items sharing the same `stimulusGroupId` contiguous as a single block.
 * - If `pinEssayLast` is enabled, pins all `[ESAI]` items at the end of the exam.
 * - Shuffles options/statements/responses deterministically when `shuffleOptions` is enabled.
 */
export function buildLockedQuestionOrder(
  items: CbtOrderBuildInputItem[],
  options: {
    seed: string;
    shuffleQuestions: boolean;
    shuffleOptions: boolean;
    pinEssayLast: boolean;
  }
): CbtLockedQuestionOrderEntry[] {
  if (!Array.isArray(items) || items.length === 0) return [];

  const nonEssay = options.pinEssayLast
    ? items.filter((i) => i.questionType !== 'essay')
    : [...items];
  const essays = options.pinEssayLast
    ? items.filter((i) => i.questionType === 'essay')
    : [];

  const groupAndOrder = (list: CbtOrderBuildInputItem[], salt: string): CbtOrderBuildInputItem[] => {
    if (!options.shuffleQuestions || list.length <= 1) return list;
    const blocks: CbtOrderBuildInputItem[][] = [];
    const groupIndex = new Map<string, number>();

    for (const item of list) {
      const gid = item.stimulusGroupId ? String(item.stimulusGroupId).trim() : '';
      if (gid) {
        const existingIdx = groupIndex.get(gid);
        if (existingIdx !== undefined) {
          blocks[existingIdx].push(item);
        } else {
          groupIndex.set(gid, blocks.length);
          blocks.push([item]);
        }
      } else {
        blocks.push([item]);
      }
    }

    return seededShuffle(blocks, `${options.seed}:${salt}`).flat();
  };

  const ordered = [
    ...groupAndOrder(nonEssay, 'main'),
    ...groupAndOrder(essays, 'essay'),
  ];

  return ordered.map((item) => {
    const entry: CbtLockedQuestionOrderEntry = {
      questionId: item.questionId,
      weight: Number(item.weight || 1),
    };

    if ((item.questionType === 'pg' || item.questionType === 'pgk') && Array.isArray(item.content.options)) {
      const optIds = item.content.options.map((o) => o.id);
      entry.optionOrder = options.shuffleOptions
        ? seededShuffle(optIds, `${options.seed}:opt:${item.questionId}`)
        : optIds;
    } else if (item.questionType === 'bs' && Array.isArray(item.content.statements)) {
      const stIds = item.content.statements.map((s) => s.id);
      entry.statementOrder = options.shuffleOptions
        ? seededShuffle(stIds, `${options.seed}:bs:${item.questionId}`)
        : stIds;
    } else if (item.questionType === 'matching' && Array.isArray(item.content.responses)) {
      const respIds = item.content.responses.map((r) => r.id);
      entry.responseOrder = options.shuffleOptions
        ? seededShuffle(respIds, `${options.seed}:match:${item.questionId}`)
        : respIds;
    }

    return entry;
  });
}

// ============================================================================
// 2. Deterministic Server-Side Auto-Grader (6 AKM Question Types)
// ============================================================================

export interface CbtGradeResult {
  isAnswered: boolean;
  isCorrect: boolean | null;
  pointsEarned: number | null;
  requiresManualGrading: boolean;
}

function normalizeShortText(raw: string): string {
  const cleaned = String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
  // Normalize pure Indonesian decimal numbers ("3,5" -> "3.5")
  if (/^-?\d+,\d+$/.test(cleaned)) {
    return cleaned.replace(',', '.');
  }
  return cleaned;
}

export function isStudentAnswerNonEmpty(
  questionType: CbtQuestionType,
  answer?: CbtStudentAnswerValue | null
): boolean {
  if (!answer) return false;
  switch (questionType) {
    case 'pg':
      return Boolean(String(answer.selectedOptionId || '').trim());
    case 'pgk':
      return Array.isArray(answer.selectedOptionIds) && answer.selectedOptionIds.length > 0;
    case 'bs':
      return Boolean(
        answer.statementAnswers &&
          Object.values(answer.statementAnswers).some((v) => v === 'Benar' || v === 'Salah')
      );
    case 'matching':
      return Boolean(
        answer.matchedPairs &&
          Object.values(answer.matchedPairs).some((v) => Boolean(String(v || '').trim()))
      );
    case 'short':
      return Boolean(String(answer.shortAnswer || '').trim());
    case 'essay':
      return Boolean(String(answer.essayAnswer || '').trim());
    default:
      return false;
  }
}

export function gradeCbtAnswer(params: {
  questionType: CbtQuestionType;
  weight: number;
  answerKey: CbtAnswerKey;
  studentAnswer?: CbtStudentAnswerValue | null;
}): CbtGradeResult {
  const weight = Math.max(0, Number(params.weight || 0));
  const ans = params.studentAnswer || null;
  const isAnswered = isStudentAnswerNonEmpty(params.questionType, ans);

  if (params.questionType === 'essay') {
    return {
      isAnswered,
      isCorrect: null,
      pointsEarned: null,
      requiresManualGrading: true,
    };
  }

  if (!isAnswered) {
    return {
      isAnswered: false,
      isCorrect: false,
      pointsEarned: 0,
      requiresManualGrading: false,
    };
  }

  switch (params.questionType) {
    case 'pg': {
      const selected = String(ans?.selectedOptionId || '').trim().toUpperCase();
      const expected = String(params.answerKey.correctOptionId || '').trim().toUpperCase();
      const ok = Boolean(expected) && selected === expected;
      return {
        isAnswered: true,
        isCorrect: ok,
        pointsEarned: ok ? weight : 0,
        requiresManualGrading: false,
      };
    }

    case 'pgk': {
      // Finalized rule: ALL-OR-NOTHING (exact set equality, zero wrong selections allowed)
      const selectedSet = Array.from(
        new Set((ans?.selectedOptionIds || []).map((x) => String(x).trim().toUpperCase()).filter(Boolean))
      ).sort();
      const expectedSet = Array.from(
        new Set((params.answerKey.correctOptionIds || []).map((x) => String(x).trim().toUpperCase()).filter(Boolean))
      ).sort();
      const ok =
        expectedSet.length > 0 &&
        selectedSet.length === expectedSet.length &&
        selectedSet.every((v, idx) => v === expectedSet[idx]);
      return {
        isAnswered: true,
        isCorrect: ok,
        pointsEarned: ok ? weight : 0,
        requiresManualGrading: false,
      };
    }

    case 'bs': {
      const expectedMap = params.answerKey.statementAnswers || {};
      const keys = Object.keys(expectedMap);
      if (keys.length === 0) {
        return { isAnswered: true, isCorrect: false, pointsEarned: 0, requiresManualGrading: false };
      }
      let correctCount = 0;
      for (const k of keys) {
        if (ans?.statementAnswers?.[k] === expectedMap[k]) {
          correctCount += 1;
        }
      }
      const pointsEarned = Math.round(((correctCount / keys.length) * weight) * 100) / 100;
      return {
        isAnswered: true,
        isCorrect: correctCount === keys.length,
        pointsEarned,
        requiresManualGrading: false,
      };
    }

    case 'matching': {
      const expectedPairs = params.answerKey.correctPairs || {};
      const premiseIds = Object.keys(expectedPairs);
      if (premiseIds.length === 0) {
        return { isAnswered: true, isCorrect: false, pointsEarned: 0, requiresManualGrading: false };
      }
      let correctCount = 0;
      for (const pid of premiseIds) {
        if (String(ans?.matchedPairs?.[pid] || '').trim() === String(expectedPairs[pid]).trim()) {
          correctCount += 1;
        }
      }
      const pointsEarned = Math.round(((correctCount / premiseIds.length) * weight) * 100) / 100;
      return {
        isAnswered: true,
        isCorrect: correctCount === premiseIds.length,
        pointsEarned,
        requiresManualGrading: false,
      };
    }

    case 'short': {
      const studentNorm = normalizeShortText(ans?.shortAnswer || '');
      const accepted = (params.answerKey.acceptedShortAnswers || [])
        .map(normalizeShortText)
        .filter(Boolean);
      const ok = Boolean(studentNorm) && accepted.includes(studentNorm);
      return {
        isAnswered: true,
        isCorrect: ok,
        pointsEarned: ok ? weight : 0,
        requiresManualGrading: false,
      };
    }

    default:
      return { isAnswered: false, isCorrect: false, pointsEarned: 0, requiresManualGrading: false };
  }
}

export function computeAttemptFinalScore(
  items: Array<{ weight: number; pointsEarned: number | null; requiresManualGrading?: boolean }>
): {
  finalScore: number;
  earnedPoints: number;
  totalWeight: number;
  hasPendingEssay: boolean;
} {
  let earnedPoints = 0;
  let totalWeight = 0;
  let hasPendingEssay = false;

  for (const item of items) {
    const w = Math.max(0, Number(item.weight || 0));
    totalWeight += w;
    if (item.pointsEarned === null || item.pointsEarned === undefined) {
      if (item.requiresManualGrading) hasPendingEssay = true;
    } else {
      earnedPoints += Number(item.pointsEarned);
    }
  }

  const finalScore =
    totalWeight > 0 ? Math.round(((earnedPoints / totalWeight) * 100) * 100) / 100 : 0;

  return {
    finalScore: Math.max(0, Math.min(100, finalScore)),
    earnedPoints: Math.round(earnedPoints * 100) / 100,
    totalWeight: Math.round(totalWeight * 100) / 100,
    hasPendingEssay,
  };
}

// ============================================================================
// 3. Hard Proctoring Auto-Lock & Time Helpers
// ============================================================================

export type CbtViolationDecision = 'WARN' | 'LOCK' | 'FORCE_SUBMIT';

export function evaluateViolationAction(params: {
  currentViolations: number;
  lockAfterViolations: number;
  maxTotalViolations: number;
}): {
  nextViolations: number;
  decision: CbtViolationDecision;
} {
  const nextViolations = Math.max(0, Math.floor(params.currentViolations || 0)) + 1;
  const maxTotal = Math.max(1, Math.floor(params.maxTotalViolations || 3));
  const lockAfter = Math.max(1, Math.floor(params.lockAfterViolations || 1));

  if (nextViolations >= maxTotal) {
    return { nextViolations, decision: 'FORCE_SUBMIT' };
  }
  if (nextViolations >= lockAfter) {
    return { nextViolations, decision: 'LOCK' };
  }
  return { nextViolations, decision: 'WARN' };
}

/**
 * Parses an exam session's `examDate` ("YYYY-MM-DD") and `endTime` ("HH:MM") into a UTC epoch timestamp,
 * using explicit school timezone offset (default WIB = UTC+7 = +420 min) so servers running in UTC
 * and browsers in WIB always agree on the exact closing minute!
 */
export function parseExamScheduleEndMs(
  examDate?: string | null,
  endTime?: string | null,
  tzOffsetMinutes = 420
): number | null {
  const dMatch = String(examDate || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const tMatch = String(endTime || '').trim().match(/^(\d{1,2}):(\d{2})/);
  if (!dMatch || !tMatch) return null;
  const year = Number(dMatch[1]);
  const month = Number(dMatch[2]);
  const day = Number(dMatch[3]);
  const hour = Number(tMatch[1]);
  const minute = Number(tMatch[2]);
  if (month < 1 || month > 12 || day < 1 || day > 31 || hour < 0 || hour > 23 || minute < 0 || minute > 59) {
    return null;
  }
  const utcMs = Date.UTC(year, month - 1, day, hour, minute, 0, 0);
  return utcMs - tzOffsetMinutes * 60 * 1000;
}

export function computeRemainingTimeState(params: {
  startedAt: number;
  durationMinutes: number;
  extraMinutes: number;
  minMinutesBeforeFinish: number;
  scheduleEndAt?: number | null;
  nowMs?: number;
}): {
  remainingSeconds: number;
  elapsedMinutes: number;
  isExpired: boolean;
  canSubmitEarly: boolean;
  effectiveDeadlineMs: number;
} {
  const now = params.nowMs ?? Date.now();
  const baseDurMin = Math.max(1, Number(params.durationMinutes || 60));
  const extraMin = Math.max(0, Number(params.extraMinutes || 0));
  const personalDeadlineMs = params.startedAt + baseDurMin * 60 * 1000;
  // Cap deadline to official schedule endTime if student started before schedule ended
  // (so a student arriving 17 minutes late gets remaining time until schedule end, NOT full 60 min!).
  // Extra minutes granted by Proctor are always added ON TOP of the capped deadline.
  const baseDeadlineMs =
    params.scheduleEndAt && params.scheduleEndAt > params.startedAt
      ? Math.min(personalDeadlineMs, params.scheduleEndAt)
      : personalDeadlineMs;
  const effectiveDeadlineMs = baseDeadlineMs + extraMin * 60 * 1000;
  const remainingSeconds = Math.max(0, Math.floor((effectiveDeadlineMs - now) / 1000));
  const elapsedMinutes = Math.max(0, (now - params.startedAt) / 60000);
  const minMin = Math.max(0, Number(params.minMinutesBeforeFinish || 0));
  const isExpired = remainingSeconds <= 0;
  const canSubmitEarly = isExpired || elapsedMinutes >= minMin;
  return { remainingSeconds, elapsedMinutes, isExpired, canSubmitEarly, effectiveDeadlineMs };
}

export function formatCountdownClock(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return hrs > 0 ? `${pad(hrs)}:${pad(mins)}:${pad(secs)}` : `${pad(mins)}:${pad(secs)}`;
}

// ============================================================================
// 4. Offline-Resilient LocalStorage Draft Cache (0ms Save per Click)
// ============================================================================

export interface CbtOfflineAnswerEntry {
  answer: CbtStudentAnswerValue;
  isDoubtful: boolean;
  updatedAt: number;
  dirty: boolean;
}

const OFFLINE_CACHE_PREFIX = 'eduos_cbt_attempt_draft_v1_';

export function readOfflineAttemptAnswers(attemptId: string): Record<string, CbtOfflineAnswerEntry> {
  if (typeof window === 'undefined' || !attemptId) return {};
  try {
    const raw = window.localStorage.getItem(`${OFFLINE_CACHE_PREFIX}${attemptId}`);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function writeOfflineAttemptAnswers(
  attemptId: string,
  map: Record<string, CbtOfflineAnswerEntry>
): void {
  if (typeof window === 'undefined' || !attemptId) return;
  try {
    window.localStorage.setItem(`${OFFLINE_CACHE_PREFIX}${attemptId}`, JSON.stringify(map));
  } catch {
    // storage quota ignored gracefully
  }
}

export function clearOfflineAttemptAnswers(attemptId: string): void {
  if (typeof window === 'undefined' || !attemptId) return;
  try {
    window.localStorage.removeItem(`${OFFLINE_CACHE_PREFIX}${attemptId}`);
  } catch {
    // ignore
  }
}
