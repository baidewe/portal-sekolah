export interface CpCoverageChapterInput {
  title?: string;
  cpElement?: string;
  tps?: Array<{ description?: string }>;
}

export interface CpElementCoverageResult {
  totalElements: number;
  coveredElements: string[];
  missingElements: string[];
  coveragePercent: number;
}

const ELEMENT_SYNONYM_HINTS: Record<string, string[]> = {
  'analisis data dan peluang': ['statistika', 'box plot', 'kuartil', 'diagram pencar', 'histogram', 'peluang', 'data'],
  'aljabar dan fungsi': ['aljabar', 'pertidaksamaan linear', 'persamaan kuadrat', 'fungsi kuadrat', 'eksponensial', 'fungsi'],
  bilangan: ['bilangan', 'eksponen', 'pangkat', 'logaritma', 'akar'],
  geometri: ['geometri', 'trigonometri', 'sinus', 'cosinus', 'tangen', 'segitiga', 'lingkaran'],
};

function normText(s: string): string {
  return String(s || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function containsWholePhrase(haystack: string, needle: string): boolean {
  if (!haystack || !needle) return false;
  return new RegExp(`(?:^|\\s)${escapeRegex(needle)}(?:\\s|$)`).test(haystack);
}

/**
 * Evaluates which official CP elements (e.g. from BSKAP 046/H/KR/2025) are covered
 * by a Prota's chapters across Semester Ganjil + Semester Genap.
 */
export function evaluateCpElementCoverage(
  officialElements: string[],
  chapters: CpCoverageChapterInput[],
): CpElementCoverageResult {
  const cleanElements = (officialElements || []).map((e) => String(e || '').trim()).filter(Boolean);
  if (cleanElements.length === 0) {
    return {
      totalElements: 0,
      coveredElements: [],
      missingElements: [],
      coveragePercent: 100,
    };
  }

  const normalizedChapters = (chapters || []).map((chap) => ({
    cpEl: normText(chap.cpElement || ''),
    fullText: normText(
      [
        chap.cpElement || '',
        chap.title || '',
        ...(Array.isArray(chap.tps) ? chap.tps.map((t) => t?.description || '') : []),
      ].join(' '),
    ),
  }));

  const coveredElements: string[] = [];
  const missingElements: string[] = [];

  for (const el of cleanElements) {
    const normEl = normText(el);
    // Split compound names like "Aljabar dan Fungsi" or "Analisis Data dan Peluang" into meaningful parts
    const subParts = normEl
      .split(/\s+(?:dan|atau|serta)\s+/)
      .map((p) => p.trim())
      .filter((p) => p.length >= 4);
    const hints = ELEMENT_SYNONYM_HINTS[normEl] || [];

    const isCovered = normalizedChapters.some((ch) => {
      if (!ch.cpEl && !ch.fullText) return false;
      // 1. Direct match on cpElement field
      if (ch.cpEl && (ch.cpEl === normEl || containsWholePhrase(ch.cpEl, normEl))) {
        return true;
      }
      // 2. Sub-part match on cpElement field (e.g. cpElement "Aljabar" matches "Aljabar dan Fungsi")
      if (ch.cpEl && subParts.some((part) => containsWholePhrase(ch.cpEl, part))) {
        return true;
      }
      // 3. Direct phrase match in chapter title / TP descriptions
      if (containsWholePhrase(ch.fullText, normEl)) {
        return true;
      }
      // 4. For multi-part elements like "Analisis Data dan Peluang", match if any domain hint appears in chapter text
      if (hints.length > 0 && hints.some((hint) => containsWholePhrase(ch.fullText, hint))) {
        return true;
      }
      return false;
    });

    if (isCovered) {
      coveredElements.push(el);
    } else {
      missingElements.push(el);
    }
  }

  const coveragePercent = Math.round((coveredElements.length / cleanElements.length) * 100);
  return {
    totalElements: cleanElements.length,
    coveredElements,
    missingElements,
    coveragePercent,
  };
}
