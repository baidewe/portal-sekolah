import type { CbtAuthMode, CbtDistributionMode } from './cbtTypes';

// Unambiguous uppercase alphanumeric characters (excludes 0/O, 1/I/L to prevent exam-room typos)
const UNAMBIGUOUS_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';

/**
 * Deterministic 32-bit FNV-1a hash for reproducible seeds (e.g. balanced package assignment).
 */
export function hashStringDeterministic(input: string): number {
  let hash = 2166136261;
  const s = String(input || '');
  for (let i = 0; i < s.length; i++) {
    hash ^= s.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

/**
 * Generates an unambiguous 6-character uppercase dynamic exam token (e.g. "K7M4P9").
 */
export function generateExamToken(length = 6, randomBytesFn?: (n: number) => Uint8Array): string {
  const safeLen = Math.max(4, Math.min(12, Math.floor(length)));
  let bytes: Uint8Array;
  if (randomBytesFn) {
    bytes = randomBytesFn(safeLen);
  } else if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.getRandomValues === 'function') {
    bytes = new Uint8Array(safeLen);
    globalThis.crypto.getRandomValues(bytes);
  } else {
    bytes = new Uint8Array(safeLen);
    for (let i = 0; i < safeLen; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  let out = '';
  for (let i = 0; i < safeLen; i++) {
    out += UNAMBIGUOUS_ALPHABET[bytes[i] % UNAMBIGUOUS_ALPHABET.length];
  }
  return out;
}

/**
 * Extracts a clean 2-digit academic year prefix (e.g., "2026/2027" -> "26", fallback current year).
 */
export function extractYearShortCode(academicYear?: string | null, fallbackYear = 2026): string {
  const match = String(academicYear || '').match(/20(\d{2})/);
  if (match) return match[1];
  return String(fallbackYear).slice(-2);
}

/**
 * Generates an ANBK-style participant number bound to period, room index, and seat number:
 * Format: "<YY>-R<RR>-<SSS>" e.g. "26-R01-004".
 */
export function generateParticipantNumber(params: {
  academicYear?: string | null;
  roomIndex: number; // 1-based
  seatNumber: number; // 1-based
}): string {
  const yy = extractYearShortCode(params.academicYear);
  const rr = String(Math.max(1, Math.floor(params.roomIndex || 1))).padStart(2, '0');
  const sss = String(Math.max(1, Math.floor(params.seatNumber || 1))).padStart(3, '0');
  return `${yy}-R${rr}-${sss}`;
}

/**
 * Generates a readable 6-character exam card password (unambiguous uppercase alphanumeric).
 */
export function generateExamPassword(length = 6, randomBytesFn?: (n: number) => Uint8Array): string {
  return generateExamToken(length, randomBytesFn);
}

/**
 * Normalizes user-entered participant numbers or tokens (trims, uppercases, collapses spaces).
 */
export function normalizeExamCode(raw?: string | null): string {
  return String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '');
}

/**
 * Validates whether a student's authentication method is permitted for a CBT session's `authMode`.
 */
export function isAuthMethodAllowedForSession(
  authMode: CbtAuthMode,
  method: 'EXAM_CARD' | 'SSO_TOKEN'
): boolean {
  if (authMode === 'HYBRID') return true;
  return authMode === method;
}

/**
 * Verifies a 6-character exam token against the active session token & optional expiry timestamp.
 */
export function verifyExamToken(params: {
  activeToken?: string | null;
  inputToken?: string | null;
  tokenExpiresAt?: number | null;
  nowMs?: number;
}): { valid: boolean; reason?: 'EMPTY' | 'EXPIRED' | 'MISMATCH' } {
  const active = normalizeExamCode(params.activeToken);
  const input = normalizeExamCode(params.inputToken);
  if (!active || !input) {
    return { valid: false, reason: 'EMPTY' };
  }
  const now = typeof params.nowMs === 'number' ? params.nowMs : Date.now();
  if (params.tokenExpiresAt && params.tokenExpiresAt > 0 && now > params.tokenExpiresAt) {
    return { valid: false, reason: 'EXPIRED' };
  }
  if (active !== input) {
    return { valid: false, reason: 'MISMATCH' };
  }
  return { valid: true };
}

/**
 * Assigns an equivalent exam package code (e.g., 'A', 'B', 'C') to a student.
 * - `seat_alternate`: mathematically guarantees adjacent seats get different packages
 *   (Seat 1 -> A, Seat 2 -> B, Seat 3 -> C, Seat 4 -> A).
 * - `balanced_random`: deterministic hash distribution across packages per (session + student).
 */
export function assignPackageCodeForStudent(params: {
  packageCodes: string[];
  mode: CbtDistributionMode;
  seatNumber?: number | null;
  sessionId: string;
  studentUid: string;
}): string {
  const codes = params.packageCodes.filter(Boolean);
  if (codes.length === 0) return 'A';
  if (codes.length === 1) return codes[0];

  const seat = Number(params.seatNumber || 0);
  if (params.mode === 'seat_alternate' && Number.isFinite(seat) && seat >= 1) {
    return codes[(Math.floor(seat) - 1) % codes.length];
  }

  const h = hashStringDeterministic(`${params.sessionId}::${params.studentUid}`);
  return codes[h % codes.length];
}

/**
 * Resolves which subject a student takes in a multi-subject ExamSchedule (`subjectsMapping`).
 * Matches exact className first, then grade prefix (e.g., "X IPA 1" -> "X" or "Kelas X").
 */
export function resolveStudentExamSubject(params: {
  defaultSubject?: string | null;
  subjectsMapping?: Record<string, string> | null;
  studentClassName?: string | null;
}): string {
  const fallback = String(params.defaultSubject || '').trim();
  const mapping = params.subjectsMapping;
  const cls = String(params.studentClassName || '').trim();
  if (!mapping || typeof mapping !== 'object' || !cls) {
    return fallback;
  }

  // 1. Exact case-insensitive class match
  const clsLower = cls.toLowerCase();
  for (const [k, v] of Object.entries(mapping)) {
    if (k.trim().toLowerCase() === clsLower && String(v || '').trim()) {
      return String(v).trim();
    }
  }

  // 2. Grade-level prefix match (e.g. student "X-1" or "X IPA 1" matches key "X" or "Kelas X")
  const gradeMatch = cls.match(/^(?:KELAS\s+)?(XII|XI|X|\d{1,2})\b/i);
  if (gradeMatch) {
    const grade = gradeMatch[1].toUpperCase();
    for (const [k, v] of Object.entries(mapping)) {
      const kClean = k.trim().replace(/^KELAS\s+/i, '').toUpperCase();
      if (kClean === grade && String(v || '').trim()) {
        return String(v).trim();
      }
    }
  }

  return fallback;
}

/**
 * Parses start/end HH:MM clock strings (e.g. "07:30", "09:00") into duration in minutes.
 */
export function computeExamDurationMinutes(
  startTime?: string | null,
  endTime?: string | null,
  fallbackMinutes = 90
): number {
  const parseClock = (val?: string | null): number | null => {
    const m = String(val || '').trim().match(/^(\d{1,2}):(\d{2})/);
    if (!m) return null;
    return Number(m[1]) * 60 + Number(m[2]);
  };
  const s = parseClock(startTime);
  const e = parseClock(endTime);
  if (s !== null && e !== null && e > s) {
    return Math.min(360, Math.max(10, e - s));
  }
  return fallbackMinutes;
}
