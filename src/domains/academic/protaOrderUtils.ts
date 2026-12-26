import type { ProtaChapterItem } from './protaPromesTypes';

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
