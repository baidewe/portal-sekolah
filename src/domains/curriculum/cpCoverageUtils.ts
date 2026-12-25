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

export type SemesterWeightBalanceMode = 'ganjil_heavier' | 'genap_heavier' | 'balanced';

export interface ProportionalProtaGuidance {
  ganjilSharePercent: number;
  genapSharePercent: number;
  balanceMode: SemesterWeightBalanceMode;
  ganjilBabMin: number;
  ganjilBabMax: number;
  genapBabMin: number;
  genapBabMax: number;
  promptDirective: string;
}

/**
 * Computes proportional Prota chapter/CP distribution guidance from real
 * calendar-intersected Semester Ganjil vs Semester Genap JP & meetings.
 * Threshold: triggers heavier-semester preference when one semester holds >= 55% of annual JP (>= 10% gap).
 */
export function computeProportionalProtaGuidance(params: {
  ganjilJP: number;
  genapJP: number;
  ganjilMeetings: number;
  genapMeetings: number;
  officialElementsCount?: number;
}): ProportionalProtaGuidance {
  const gJP = Math.max(1, Math.round(Number(params.ganjilJP || 0)));
  const eJP = Math.max(1, Math.round(Number(params.genapJP || 0)));
  const gM = Math.max(1, Math.round(Number(params.ganjilMeetings || 0)));
  const eM = Math.max(1, Math.round(Number(params.genapMeetings || 0)));
  const elCount = Math.max(0, Math.round(Number(params.officialElementsCount || 0)));

  const totalJP = gJP + eJP;
  const ganjilSharePercent = Math.round((gJP / totalJP) * 100);
  const genapSharePercent = 100 - ganjilSharePercent;

  const balanceMode: SemesterWeightBalanceMode =
    ganjilSharePercent >= 55
      ? 'ganjil_heavier'
      : genapSharePercent >= 55
        ? 'genap_heavier'
        : 'balanced';

  const totalTargetBabs = Math.max(
    4,
    Math.min(8, Math.max(elCount, Math.round((gM + eM) / 5.5))),
  );

  const ganjilCap = Math.max(1, Math.min(5, Math.floor(gM / 3) || 1));
  const genapCap = Math.max(1, Math.min(5, Math.floor(eM / 3) || 1));

  let idealGanjil = Math.round((totalTargetBabs * ganjilSharePercent) / 100);
  let idealGenap = totalTargetBabs - idealGanjil;

  if (balanceMode === 'ganjil_heavier' && idealGanjil <= idealGenap && ganjilCap > idealGenap) {
    idealGanjil = Math.min(ganjilCap, idealGenap + 1);
    idealGenap = Math.max(1, totalTargetBabs - idealGanjil);
  } else if (balanceMode === 'genap_heavier' && idealGenap <= idealGanjil && genapCap > idealGanjil) {
    idealGenap = Math.min(genapCap, idealGanjil + 1);
    idealGanjil = Math.max(1, totalTargetBabs - idealGenap);
  }

  idealGanjil = Math.max(1, Math.min(ganjilCap, idealGanjil));
  idealGenap = Math.max(1, Math.min(genapCap, idealGenap));

  const ganjilBabMin = Math.max(1, idealGanjil - (idealGanjil >= 3 ? 1 : 0));
  const ganjilBabMax = Math.min(5, Math.max(idealGanjil, Math.min(ganjilCap, idealGanjil + 1)));
  const genapBabMin = Math.max(1, idealGenap - (idealGenap >= 3 ? 1 : 0));
  const genapBabMax = Math.min(5, Math.max(idealGenap, Math.min(genapCap, idealGenap + 1)));

  let promptDirective: string;
  if (balanceMode === 'ganjil_heavier') {
    promptDirective = `PROPORSIONALITAS BEBAN MATERI TERHADAP JP RIIL: Semester Ganjil memiliki porsi waktu LEBIH BESAR (${ganjilSharePercent}% = ${gJP} JP / ${gM} Pertemuan) dibandingkan Semester Genap (${genapSharePercent}% = ${eJP} JP / ${eM} Pertemuan). Oleh karena itu, selesaikan porsi materi/elemen CP yang LEBIH BANYAK di Semester Ganjil (${ganjilBabMin}–${ganjilBabMax} Bab) dengan tetap menjaga urutan prasyarat pedagogis dari konsep dasar ke lanjutan, dan tempatkan sisa materi yang lebih ringkas di Semester Genap (${genapBabMin}–${genapBabMax} Bab) agar ritme pembelajaran merata dan tidak kejar tayang saat Genap terpotong libur/ujian.`;
  } else if (balanceMode === 'genap_heavier') {
    promptDirective = `PROPORSIONALITAS BEBAN MATERI TERHADAP JP RIIL: Semester Genap memiliki porsi waktu LEBIH BESAR (${genapSharePercent}% = ${eJP} JP / ${eM} Pertemuan) dibandingkan Semester Ganjil (${ganjilSharePercent}% = ${gJP} JP / ${gM} Pertemuan). Oleh karena itu, tempatkan materi fondasi yang ringkas di Semester Ganjil (${ganjilBabMin}–${ganjilBabMax} Bab) dan selesaikan porsi materi/elemen CP yang LEBIH BANYAK di Semester Genap (${genapBabMin}–${genapBabMax} Bab) sambil tetap menjaga urutan prasyarat pedagogis agar kepadatan pertemuan per Bab seimbang.`;
  } else {
    promptDirective = `PROPORSIONALITAS BEBAN MATERI TERHADAP JP RIIL: Porsi waktu Semester Ganjil (${ganjilSharePercent}% = ${gJP} JP / ${gM} Pertemuan) dan Semester Genap (${genapSharePercent}% = ${eJP} JP / ${eM} Pertemuan) relatif berimbang. Bagi cakupan materi/elemen CP secara proporsional seimbang (Ganjil ${ganjilBabMin}–${ganjilBabMax} Bab, Genap ${genapBabMin}–${genapBabMax} Bab) mengikuti urutan prasyarat pedagogis dari konsep dasar ke lanjutan.`;
  }

  return {
    ganjilSharePercent,
    genapSharePercent,
    balanceMode,
    ganjilBabMin,
    ganjilBabMax,
    genapBabMin,
    genapBabMax,
    promptDirective,
  };
}

