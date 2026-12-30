export interface TeacherBadgeColor {
  name: string;
  bgHex: string;
  borderHex: string;
  textHex: string;
}

/**
 * Deterministic high-contrast color palette keyed strictly by Curriculum Teacher Code index:
 * Guru A = Merah, Guru B = Biru, Guru C = Biru Muda, Guru D = Hijau, Guru E = Oranye, dst.
 * Ensures all LJK sheets belonging to the same teacher share one unmistakable circle color.
 */
export const TEACHER_BADGE_COLOR_PALETTE: TeacherBadgeColor[] = [
  { name: 'Merah', bgHex: '#DC2626', borderHex: '#991B1B', textHex: '#FFFFFF' }, // A
  { name: 'Biru', bgHex: '#2563EB', borderHex: '#1E3A8A', textHex: '#FFFFFF' }, // B
  { name: 'Biru Muda', bgHex: '#38BDF8', borderHex: '#0369A1', textHex: '#0C4A6E' }, // C
  { name: 'Hijau', bgHex: '#16A34A', borderHex: '#166534', textHex: '#FFFFFF' }, // D
  { name: 'Oranye', bgHex: '#EA580C', borderHex: '#9A3412', textHex: '#FFFFFF' }, // E
  { name: 'Ungu', bgHex: '#7C3AED', borderHex: '#4C1D95', textHex: '#FFFFFF' }, // F
  { name: 'Kuning Emas', bgHex: '#FACC15', borderHex: '#A16207', textHex: '#1E293B' }, // G
  { name: 'Pink Magenta', bgHex: '#DB2777', borderHex: '#831843', textHex: '#FFFFFF' }, // H
  { name: 'Toska', bgHex: '#0D9488', borderHex: '#115E59', textHex: '#FFFFFF' }, // I
  { name: 'Cokelat', bgHex: '#B45309', borderHex: '#78350F', textHex: '#FFFFFF' }, // J
  { name: 'Hijau Limau', bgHex: '#84CC16', borderHex: '#3F6212', textHex: '#1E293B' }, // K
  { name: 'Indigo', bgHex: '#4338CA', borderHex: '#312E81', textHex: '#FFFFFF' }, // L
  { name: 'Merah Muda', bgHex: '#F472B6', borderHex: '#9D174D', textHex: '#1E293B' }, // M
  { name: 'Biru Laut', bgHex: '#0284C7', borderHex: '#075985', textHex: '#FFFFFF' }, // N
  { name: 'Hijau Mint', bgHex: '#34D399', borderHex: '#065F46', textHex: '#064E3B' }, // O
  { name: 'Oranye Muda', bgHex: '#FB923C', borderHex: '#9A3412', textHex: '#1E293B' }, // P
  { name: 'Violet Muda', bgHex: '#A78BFA', borderHex: '#5B21B6', textHex: '#1E293B' }, // Q
  { name: 'Abu Gelap', bgHex: '#475569', borderHex: '#1E293B', textHex: '#FFFFFF' }, // R
  { name: 'Marun', bgHex: '#9F1239', borderHex: '#4C0519', textHex: '#FFFFFF' }, // S
  { name: 'Cyan', bgHex: '#06B6D4', borderHex: '#155E75', textHex: '#FFFFFF' }, // T
  { name: 'Zaitun', bgHex: '#65A30D', borderHex: '#365314', textHex: '#FFFFFF' }, // U
  { name: 'Fuchsia', bgHex: '#C026D3', borderHex: '#701A75', textHex: '#FFFFFF' }, // V
  { name: 'Krem Amber', bgHex: '#FBBF24', borderHex: '#92400E', textHex: '#1E293B' }, // W
  { name: 'Biru Slate', bgHex: '#334155', borderHex: '#0F172A', textHex: '#FFFFFF' }, // X
];

/**
 * Converts 0-based index into spreadsheet-style teacher code: 0 -> "A", 1 -> "B", ..., 25 -> "Z", 26 -> "AA".
 * Matches `CurriculumDashboard.tsx` exactly.
 */
export function indexToTeacherCode(index: number): string {
  let c = '';
  let num = Math.max(0, Math.floor(index));
  while (num >= 0) {
    c = String.fromCharCode(65 + (num % 26)) + c;
    num = Math.floor(num / 26) - 1;
  }
  return c;
}

/**
 * Converts teacher code ("A", "B", "AA") back to 0-based index for deterministic color lookup.
 */
export function teacherCodeToIndex(code?: string | null): number {
  const clean = String(code || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z]/g, '');
  if (!clean) return 0;
  let value = 0;
  for (let i = 0; i < clean.length; i++) {
    value = value * 26 + (clean.charCodeAt(i) - 64);
  }
  return Math.max(0, value - 1);
}

/**
 * Returns the deterministic badge color for a teacher based strictly on their Curriculum Teacher Code.
 */
export function getTeacherBadgeColor(teacherCode?: string | null): TeacherBadgeColor {
  const idx = teacherCodeToIndex(teacherCode);
  return TEACHER_BADGE_COLOR_PALETTE[idx % TEACHER_BADGE_COLOR_PALETTE.length];
}

export interface CurriculumCodeMaps {
  teacherCodes: Record<string, string>;
  subjectCodes: Record<string, number>;
  teacherColors: Record<string, TeacherBadgeColor>;
}

/**
 * Computes exact Curriculum Teacher Codes (A, B, C...) & Subject Codes (1, 2, 3...)
 * identically to `CurriculumDashboard.tsx` so LJK codes match the school timetable 100%.
 */
export function computeCurriculumTeacherSubjectCodes(
  loads: Array<{ teacherId?: string; subject?: string }>,
  teachers: Array<{ uid?: string; id?: string; name?: string }>
): CurriculumCodeMaps {
  const safeLoads = Array.isArray(loads) ? loads : [];
  const safeTeachers = Array.isArray(teachers) ? teachers : [];

  const uniqueSubjects = Array.from(
    new Set(safeLoads.map((l) => String(l.subject || '').trim()).filter(Boolean))
  ).sort();

  const subjectCodes: Record<string, number> = {};
  uniqueSubjects.forEach((sub, idx) => {
    subjectCodes[sub] = idx + 1;
  });

  const activeTeachers = safeTeachers
    .map((t) => ({
      uid: String(t.uid || t.id || ''),
      name: String(t.name || '').trim(),
    }))
    .filter((t) => t.uid && safeLoads.some((l) => String(l.teacherId || '') === t.uid))
    .sort((a, b) => a.name.localeCompare(b.name));

  const teacherCodes: Record<string, string> = {};
  const teacherColors: Record<string, TeacherBadgeColor> = {};
  activeTeachers.forEach((t, idx) => {
    const code = indexToTeacherCode(idx);
    teacherCodes[t.uid] = code;
    teacherColors[t.uid] = getTeacherBadgeColor(code);
  });

  return { teacherCodes, subjectCodes, teacherColors };
}

export function buildLjkCombinedCode(teacherCode?: string, subjectCode?: number | string): string {
  const tc = String(teacherCode || '?').trim().toUpperCase();
  const sc = subjectCode !== undefined && subjectCode !== null && String(subjectCode).trim() !== ''
    ? String(subjectCode).trim()
    : '';
  return sc ? `${tc}${sc}` : tc;
}

export type LjkPaperSize = 'a4' | 'f4';
export type LjkIdentityMode = 'personalized' | 'blank';
export type LjkTargetScope = 'by_class' | 'selected_students';
export type LjkPgOptions = 'A-D' | 'A-E';
export type LjkEssayLayoutStyle = 'two_col_blank' | 'full_blank' | 'lined';
export type LjkRequestStatus = 'QUEUED_FOR_TU' | 'PRINTED';

export interface LjkStudentIdentity {
  uid: string;
  name: string;
  className?: string;
  nisn?: string;
  nis?: string;
  examNumber?: string;
  photoUrl?: string;
}

export interface LjkSheetConfig {
  examTitle: string;
  subject: string;
  examDate: string;
  teacherUid: string;
  teacherName: string;
  teacherCode: string;
  subjectCode: string;
  combinedCode: string;
  badgeColor: TeacherBadgeColor;
  paperSize: LjkPaperSize;
  identityMode: LjkIdentityMode;
  includePhoto: boolean;
  pgCount: number;
  pgOptions: LjkPgOptions;
  bsCount: number;
  pgKompleksCount: number;
  menjodohkanCount: number;
  isianCount: number;
  essayCount: number;
  essayLayoutStyle?: LjkEssayLayoutStyle;
  essayExtraFullPage?: boolean;
  essayLinesPerQuestion: number;
  extraBlankCopies: number;
}

export interface LjkPrintRequestRecord {
  id?: string;
  tenantId: string;
  academicYear?: string;
  semester?: string;
  config: LjkSheetConfig;
  targetScope: LjkTargetScope;
  targetClasses: string[];
  selectedStudentUids: string[];
  studentCountSnapshot: number;
  notesForTu?: string;
  status: LjkRequestStatus;
  createdByUid: string;
  createdByName: string;
  createdAt: number;
  updatedAt: number;
  printedAt?: number;
  printedByUid?: string;
  printedByName?: string;
}

export function countActiveLjkQuestions(cfg: Pick<
  LjkSheetConfig,
  'pgCount' | 'bsCount' | 'pgKompleksCount' | 'menjodohkanCount' | 'isianCount' | 'essayCount'
>): number {
  return (
    Math.max(0, Number(cfg.pgCount) || 0) +
    Math.max(0, Number(cfg.bsCount) || 0) +
    Math.max(0, Number(cfg.pgKompleksCount) || 0) +
    Math.max(0, Number(cfg.menjodohkanCount) || 0) +
    Math.max(0, Number(cfg.isianCount) || 0) +
    Math.max(0, Number(cfg.essayCount) || 0)
  );
}

export function summarizeLjkSections(cfg: Pick<
  LjkSheetConfig,
  'pgCount' | 'pgOptions' | 'bsCount' | 'pgKompleksCount' | 'menjodohkanCount' | 'isianCount' | 'essayCount'
>): string {
  const parts: string[] = [];
  if (cfg.pgCount > 0) parts.push(`${cfg.pgCount} PG (${cfg.pgOptions})`);
  if (cfg.bsCount > 0) parts.push(`${cfg.bsCount} B/S`);
  if (cfg.pgKompleksCount > 0) parts.push(`${cfg.pgKompleksCount} PGK`);
  if (cfg.menjodohkanCount > 0) parts.push(`${cfg.menjodohkanCount} Jodoh`);
  if (cfg.isianCount > 0) parts.push(`${cfg.isianCount} Isian`);
  if (cfg.essayCount > 0) parts.push(`${cfg.essayCount} Uraian`);
  return parts.length > 0 ? parts.join(' • ') : 'Belum ada tipe soal dipilih';
}
