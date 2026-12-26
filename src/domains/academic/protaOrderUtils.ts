import type { ProtaChapterItem, ProtaChapterOption, ProtaChapterTpRange } from './protaPromesTypes';

const BAB_PREFIX_RE = /^(Bab\s+)\d+(\s*[:.\-–—]\s*)/i;
const STANDARD_TP_CODE_RE = /^TP\s*\d+(?:\.\d+)?$/i;

/**
 * Normalizes chapter ordering (Ganjil first, then Genap) and automatically
 * renumbers standard "Bab N: ..." prefixes and "TP N.M" codes so annual
 * chapter/TP numbering always stays aligned with meeting sequence & PROMES dates.
 */
export function renumberProtaChapters(chapters: ProtaChapterItem[]): ProtaChapterItem[] {
  const ganjil = chapters.filter((c) => c.semester === 'ganjil');
  const genap = chapters.filter((c) => c.semester === 'genap');
  const ordered = [...ganjil, ...genap];

  return ordered.map((chap, idx) => {
    const babNum = idx + 1;
    const rawTitle = String(chap.title || '').trim();
    const updatedTitle = BAB_PREFIX_RE.test(rawTitle)
      ? rawTitle.replace(BAB_PREFIX_RE, `$1${babNum}$2`)
      : chap.title;

    const updatedTps = (chap.tps || []).map((tp, tpIdx) => {
      const rawCode = String(tp.code || '').trim();
      const shouldRenumber = !rawCode || STANDARD_TP_CODE_RE.test(rawCode);
      return {
        ...tp,
        code: shouldRenumber ? `TP ${babNum}.${tpIdx + 1}` : tp.code,
      };
    });

    return {
      ...chap,
      title: updatedTitle,
      tps: updatedTps,
    };
  });
}

/**
 * Moves a chapter one slot up or down within its own semester and renumbers
 * chapters/TPs sequentially. Calendar meeting numbers & PROMES matrix dates
 * derived from `buildPromesAllocation` automatically follow the new order.
 */
export function reorderProtaChapterWithinSemester(
  chapters: ProtaChapterItem[],
  chapterId: string,
  direction: 'up' | 'down'
): ProtaChapterItem[] {
  const target = chapters.find((c) => c.id === chapterId);
  if (!target) return chapters;

  const ganjil = chapters.filter((c) => c.semester === 'ganjil');
  const genap = chapters.filter((c) => c.semester === 'genap');
  const bucket = target.semester === 'ganjil' ? [...ganjil] : [...genap];

  const currentIdx = bucket.findIndex((c) => c.id === chapterId);
  if (currentIdx === -1) return chapters;

  const swapIdx = direction === 'up' ? currentIdx - 1 : currentIdx + 1;
  if (swapIdx < 0 || swapIdx >= bucket.length) return chapters;

  [bucket[currentIdx], bucket[swapIdx]] = [bucket[swapIdx], bucket[currentIdx]];

  const merged = target.semester === 'ganjil' ? [...bucket, ...genap] : [...ganjil, ...bucket];
  return renumberProtaChapters(merged);
}

/**
 * Moves a chapter across semesters (Ganjil <-> Genap), appending it cleanly
 * to the end of the destination semester and renumbering all Bab & TP codes.
 */
export function moveProtaChapterToOtherSemester(
  chapters: ProtaChapterItem[],
  chapterId: string
): ProtaChapterItem[] {
  const target = chapters.find((c) => c.id === chapterId);
  if (!target) return chapters;

  const nextSemester = target.semester === 'ganjil' ? 'genap' : 'ganjil';
  const remainingGanjil = chapters.filter((c) => c.semester === 'ganjil' && c.id !== chapterId);
  const remainingGenap = chapters.filter((c) => c.semester === 'genap' && c.id !== chapterId);
  const moved: ProtaChapterItem = { ...target, semester: nextSemester };

  const merged =
    nextSemester === 'ganjil'
      ? [...remainingGanjil, moved, ...remainingGenap]
      : [...remainingGanjil, ...remainingGenap, moved];

  return renumberProtaChapters(merged);
}

/**
 * Moves a TP one slot up or down within its chapter and renumbers TP codes.
 */
export function reorderProtaTpWithinChapter(
  chapters: ProtaChapterItem[],
  chapterId: string,
  tpId: string,
  direction: 'up' | 'down'
): ProtaChapterItem[] {
  let changed = false;
  const next = chapters.map((chap) => {
    if (chap.id !== chapterId) return chap;
    const tps = [...(chap.tps || [])];
    const currentIdx = tps.findIndex((t) => t.id === tpId);
    if (currentIdx === -1) return chap;
    const swapIdx = direction === 'up' ? currentIdx - 1 : currentIdx + 1;
    if (swapIdx < 0 || swapIdx >= tps.length) return chap;
    [tps[currentIdx], tps[swapIdx]] = [tps[swapIdx], tps[currentIdx]];
    changed = true;
    return { ...chap, tps };
  });

  return changed ? renumberProtaChapters(next) : chapters;
}

export function formatProtaTpLabel(tp: Pick<ProtaChapterTpRange, 'code' | 'description'>): string {
  const code = String(tp.code || '').trim();
  const desc = String(tp.description || '').trim();
  if (!desc) return code;
  if (!code) return desc;
  const escaped = code.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  if (new RegExp(`^${escaped}\\b`, 'i').test(desc)) return desc;
  return `${code}: ${desc}`;
}

/**
 * Resolves the exact Prota TP(s) belonging to a selected chapter for a given
 * meeting range `[startMeeting, endMeeting]`.
 * Example: Bab 4 Trigonometri has TP 4.1 (Pert. 1-3), TP 4.2 (Pert. 4-6), TP 4.3 (Pert. 7-8).
 * - Range 1..1 -> matches TP 4.1
 * - Range 4..6 -> matches TP 4.2
 * - Range 1..8 -> matches TP 4.1, TP 4.2, TP 4.3
 */
export function resolveMatchingTpsForMeetingRange(
  chapter: Pick<ProtaChapterOption, 'tps' | 'tpSummaries'> | null | undefined,
  startMeeting: number,
  endMeeting?: number
): {
  matchedTps: ProtaChapterTpRange[];
  formattedTps: string[];
  combinedTp: string;
  codesSummary: string;
} {
  if (!chapter) {
    return { matchedTps: [], formattedTps: [], combinedTp: '', codesSummary: '' };
  }
  const safeStart = Math.max(1, Math.round(Number(startMeeting) || 1));
  const safeEnd = Math.max(safeStart, Math.round(Number(endMeeting) || safeStart));
  const allTps = Array.isArray(chapter.tps) ? chapter.tps : [];

  if (allTps.length > 0) {
    const overlapping = allTps.filter(
      (tp) => tp.startMeeting <= safeEnd && tp.endMeeting >= safeStart
    );
    const chosen = overlapping.length > 0 ? overlapping : [allTps[0]];
    const formattedTps = chosen.map((tp) => formatProtaTpLabel(tp)).filter(Boolean);
    const codes = chosen.map((tp) => tp.code).filter(Boolean);
    const codesSummary =
      codes.length === 0
        ? `${chosen.length} TP`
        : codes.length === 1
          ? codes[0]
          : `${codes[0]}–${codes[codes.length - 1]}`;
    return {
      matchedTps: chosen,
      formattedTps,
      combinedTp: formattedTps.join('\n'),
      codesSummary,
    };
  }

  const summaries = (chapter.tpSummaries || []).map((s) => String(s || '').trim()).filter(Boolean);
  if (summaries.length > 0) {
    return {
      matchedTps: [],
      formattedTps: [summaries[0]],
      combinedTp: summaries[0],
      codesSummary: 'TP Bab',
    };
  }

  return { matchedTps: [], formattedTps: [], combinedTp: '', codesSummary: '' };
}
