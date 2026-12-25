/**
 * Pure National Curriculum / BSKAP Regulation Parser & Validator
 *
 * Shared between Platform Admin UI (client-side PDF/JSON processing) and server API
 * (`server/curriculumKbApi.ts` & `server/curriculumKnowledgeBase.ts`).
 */

export type RegulationPhase = 'A' | 'B' | 'C' | 'D' | 'E' | 'F';

export interface RegulationElementDetail {
  element: string;
  text: string;
}

export interface RegulationPhaseSpec {
  elements: string[];
  coreScope: string[];
  cpSummary: string;
  elementDetails?: RegulationElementDetail[];
}

export interface RegulationSubjectEntry {
  code?: string;
  subjectKey: string;
  subjectName: string;
  aliases: string[];
  phases: Partial<Record<RegulationPhase, RegulationPhaseSpec>>;
}

export interface PlatformRegulationBundle {
  versionId?: string;
  regulationCode: string;
  regulationTitle: string;
  effectiveYear: string;
  notes?: string;
  graduateProfileDimensions: string[];
  deepLearningPrinciples: string[];
  mandatoryModulAjarRules: string[];
  mandatoryRaportRules: string[];
  catalog: RegulationSubjectEntry[];
  isBuiltin?: boolean;
  updatedAt?: number;
  updatedBy?: string;
}

const VALID_PHASES: RegulationPhase[] = ['A', 'B', 'C', 'D', 'E', 'F'];

function slugifySubjectKey(name: string, fallbackCode: string): string {
  const slug = String(name || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 60);
  if (slug) return slug;
  return `mapel_${String(fallbackCode || 'x').toLowerCase().replace(/[^a-z0-9]+/g, '_')}`;
}

function toTitleCaseSubject(raw: string): string {
  const clean = String(raw || '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!clean) return '';
  // If mostly uppercase (common in BSKAP PDF headings), normalize to readable Title Case
  const letters = clean.replace(/[^A-Za-z]/g, '');
  const upperRatio = letters.length > 0 ? clean.replace(/[^A-Z]/g, '').length / letters.length : 0;
  if (upperRatio < 0.75) return clean;

  const lowerWords = new Set(['dan', 'atau', 'di', 'ke', 'dari', 'untuk', 'pada', 'dalam', 'yang', 'serta']);
  const keepUpper = new Set(['IPA', 'IPS', 'IPAS', 'PJOK', 'PKWU', 'PAI', 'PKN', 'PPKN', 'TIK', 'KKA', 'AI', 'SMA', 'SMK', 'MA', 'SMP', 'SD', 'SLB']);

  return clean
    .split(' ')
    .map((word, idx) => {
      const upper = word.toUpperCase();
      if (keepUpper.has(upper)) return upper;
      const lower = word.toLowerCase();
      if (idx > 0 && lowerWords.has(lower)) return lower;
      return lower.charAt(0).toUpperCase() + lower.slice(1);
    })
    .join(' ');
}

/**
 * Normalizes a raw catalog array (either full RegulationSubjectEntry[] or compact
 * bskap046OfficialCp.json format) into strictly validated RegulationSubjectEntry[].
 */
export function normalizeRawCatalogArray(rawList: unknown): RegulationSubjectEntry[] {
  if (!Array.isArray(rawList)) return [];
  const out: RegulationSubjectEntry[] = [];
  const seenKeys = new Set<string>();

  for (let idx = 0; idx < rawList.length; idx++) {
    const item = rawList[idx];
    if (!item || typeof item !== 'object') continue;
    const rawName = String((item as any).subjectName || (item as any).name || '').trim().slice(0, 140);
    if (!rawName) continue;

    const code = String((item as any).code || `${idx + 1}`).trim().slice(0, 24);
    let subjectKey = String((item as any).subjectKey || '').trim().slice(0, 80) || slugifySubjectKey(rawName, code);
    if (seenKeys.has(subjectKey)) {
      subjectKey = `${subjectKey}_${idx + 1}`;
    }
    seenKeys.add(subjectKey);

    const rawPhases = (item as any).phases;
    const phases: Partial<Record<RegulationPhase, RegulationPhaseSpec>> = {};
    if (rawPhases && typeof rawPhases === 'object') {
      for (const ph of VALID_PHASES) {
        const phObj = rawPhases[ph];
        if (!phObj || typeof phObj !== 'object') continue;

        const rawDetails = Array.isArray(phObj.elementDetails) ? phObj.elementDetails : [];
        const elementDetails: RegulationElementDetail[] = rawDetails
          .filter((d: any) => d && (String(d.element || '').trim() || String(d.text || '').trim()))
          .map((d: any) => ({
            element: String(d.element || 'Capaian Umum').trim().slice(0, 140),
            text: String(d.text || '').trim().slice(0, 4000),
          }))
          .filter((d: RegulationElementDetail) => d.text.length > 0);

        const rawElements: string[] = Array.isArray(phObj.elements)
          ? phObj.elements.map((e: any) => String(e || '').trim()).filter((s: string) => s.length > 0)
          : [];
        const elements: string[] =
          rawElements.length > 0
            ? Array.from(new Set<string>(rawElements))
            : Array.from(new Set<string>(elementDetails.map((d) => d.element)));

        const rawSummary = String(phObj.cpSummary || '').trim();
        const cpSummary =
          rawSummary ||
          elementDetails
            .map((d) => `${d.element}: ${d.text}`)
            .join(' ')
            .trim();

        if (elements.length === 0 && !cpSummary) continue;

        const cleanCoreScope: string[] =
          Array.isArray(phObj.coreScope) && phObj.coreScope.length > 0
            ? phObj.coreScope.map((c: any) => String(c || '').trim()).filter((s: string) => s.length > 0)
            : elements.length > 0
              ? elements
              : ['Capaian Pembelajaran'];

        phases[ph] = {
          elements: elements.length > 0 ? elements : ['Capaian Pembelajaran'],
          coreScope: cleanCoreScope,
          cpSummary: cpSummary.slice(0, 12000),
          elementDetails:
            elementDetails.length > 0
              ? elementDetails
              : [{ element: elements[0] || 'Capaian Pembelajaran', text: cpSummary.slice(0, 4000) }],
        };
      }
    }

    if (Object.keys(phases).length === 0) continue;

    const rawAliases = Array.isArray((item as any).aliases)
      ? (item as any).aliases.map((a: any) => String(a || '').trim().toLowerCase()).filter(Boolean)
      : [];
    const aliases = Array.from(new Set([rawName.toLowerCase(), ...rawAliases]));

    out.push({
      code,
      subjectKey,
      subjectName: rawName,
      aliases,
      phases,
    });
  }

  return out;
}

/**
 * Validates and normalizes an uploaded or edited Platform Regulation Bundle before publishing.
 */
export function validateAndNormalizeRegulationBundle(
  input: Record<string, any> | null | undefined,
  defaults?: Partial<PlatformRegulationBundle>
): { ok: boolean; error?: string; bundle?: PlatformRegulationBundle } {
  if (!input || typeof input !== 'object') {
    return { ok: false, error: 'Data paket regulasi tidak valid.' };
  }

  const regulationCode = String(input.regulationCode || '').trim().slice(0, 120);
  const regulationTitle = String(input.regulationTitle || '').trim().slice(0, 220);
  const effectiveYear = String(input.effectiveYear || defaults?.effectiveYear || '').trim().slice(0, 40);
  const notes = String(input.notes || '').trim().slice(0, 1000);

  if (!regulationCode) {
    return { ok: false, error: 'Nomor / Kode Regulasi wajib diisi (mis. BSKAP No. 046/H/KR/2025).' };
  }
  if (!regulationTitle) {
    return { ok: false, error: 'Judul Regulasi Kurikulum wajib diisi.' };
  }

  const catalog = normalizeRawCatalogArray(input.catalog);
  if (catalog.length === 0) {
    return {
      ok: false,
      error: 'Katalog CP minimal harus memiliki 1 mata pelajaran valid yang berisi minimal 1 Fase (A–F).',
    };
  }
  if (catalog.length > 200) {
    return { ok: false, error: 'Maksimal 200 mata pelajaran per paket regulasi.' };
  }

  const cleanStrArray = (arr: unknown, fallback: string[], maxItems = 20, maxLen = 600): string[] => {
    if (!Array.isArray(arr)) return fallback;
    const cleaned = arr
      .map((s) => String(s || '').trim().slice(0, maxLen))
      .filter(Boolean)
      .slice(0, maxItems);
    return cleaned.length > 0 ? cleaned : fallback;
  };

  return {
    ok: true,
    bundle: {
      regulationCode,
      regulationTitle,
      effectiveYear: effectiveYear || `${new Date().getFullYear()}/${new Date().getFullYear() + 1}`,
      ...(notes ? { notes } : {}),
      graduateProfileDimensions: cleanStrArray(
        input.graduateProfileDimensions,
        defaults?.graduateProfileDimensions || []
      ),
      deepLearningPrinciples: cleanStrArray(
        input.deepLearningPrinciples,
        defaults?.deepLearningPrinciples || []
      ),
      mandatoryModulAjarRules: cleanStrArray(
        input.mandatoryModulAjarRules,
        defaults?.mandatoryModulAjarRules || []
      ),
      mandatoryRaportRules: cleanStrArray(
        input.mandatoryRaportRules,
        defaults?.mandatoryRaportRules || []
      ),
      catalog,
    },
  };
}

/**
 * Deterministic parser for official Indonesian BSKAP Capaian Pembelajaran PDF text
 * extracted client-side via pdfjs-dist.
 *
 * Recognizes:
 * - Regulation number (e.g. NOMOR 046/H/KR/2025)
 * - Subject headings: `<ROMAN/NUM>. CAPAIAN PEMBELAJARAN <SUBJECT>`
 * - Phase sections: `Fase A` .. `Fase F`
 * - Numbered elements (`1.1. Al-Qur'an dan Hadis ...`) or general phase descriptions
 */
export function parseBskapPdfTextToCatalog(rawText: string): {
  detectedRegulationCode: string;
  catalog: RegulationSubjectEntry[];
  warnings: string[];
} {
  const warnings: string[] = [];
  const normalized = String(rawText || '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n');

  // Detect SK / Regulation Number if present in preamble
  const regNumMatch = normalized.match(/NOMOR\s+([0-9A-Z./-]{4,40})/i);
  const detectedRegulationCode = regNumMatch ? `BSKAP No. ${regNumMatch[1].trim()}` : '';

  // Match subject headers like "I.1. CAPAIAN PEMBELAJARAN PENDIDIKAN AGAMA ISLAM..." or "IV.1 CAPAIAN PEMBELAJARAN MATEMATIKA"
  const subjectHeaderRegex = /(?:^|\n)\s*([IVX]{1,5}(?:\.\d{1,2})?|\d{1,2}(?:\.\d{1,2})?)\.?\s+CAPAIAN\s+PEMBELAJARAN\s+(?:MATA\s+PELAJARAN\s+)?([^\n]{3,140})/gi;
  const matches: Array<{ index: number; endIndex: number; code: string; rawName: string }> = [];

  let m: RegExpExecArray | null;
  while ((m = subjectHeaderRegex.exec(normalized)) !== null) {
    const code = m[1].trim().toUpperCase();
    const rawName = m[2].replace(/\s+/g, ' ').trim();
    // Skip table-of-contents lines ending with page numbers like "...... 12"
    if (/\.{3,}\s*\d+\s*$/.test(rawName)) continue;
    matches.push({
      index: m.index,
      endIndex: m.index + m[0].length,
      code,
      rawName,
    });
  }

  if (matches.length === 0) {
    warnings.push(
      'Pola judul standar "CAPAIAN PEMBELAJARAN <MAPEL>" tidak terdeteksi otomatis. Anda dapat menggunakan Import JSON atau menambahkan mapel secara manual di editor.'
    );
    return { detectedRegulationCode, catalog: [], warnings };
  }

  const rawEntries: any[] = [];

  for (let i = 0; i < matches.length; i++) {
    const cur = matches[i];
    const nextStart = i + 1 < matches.length ? matches[i + 1].index : normalized.length;
    const sectionBody = normalized.slice(cur.endIndex, nextStart);

    // Locate phase blocks inside this subject section
    const phaseRegex = /(?:^|\n)\s*(?:\d+\.?\s*)?Fase\s+([A-F])\b([^\n]*)/gi;
    const phaseMatches: Array<{ phase: RegulationPhase; start: number; end: number }> = [];
    let pm: RegExpExecArray | null;
    while ((pm = phaseRegex.exec(sectionBody)) !== null) {
      const ph = pm[1].toUpperCase() as RegulationPhase;
      const tail = pm[2] || '';
      // Avoid inline sentence mentions like "Fase E adalah kelanjutan dari..." by preferring header lines
      if (tail.length > 90 && !/kelas|umumnya|smp|sma|sd|smk|ma|mts|mi/i.test(tail)) {
        continue;
      }
      phaseMatches.push({
        phase: ph,
        start: pm.index,
        end: pm.index + pm[0].length,
      });
    }

    const phases: Partial<Record<RegulationPhase, any>> = {};

    for (let j = 0; j < phaseMatches.length; j++) {
      const pCur = phaseMatches[j];
      const pNext = j + 1 < phaseMatches.length ? phaseMatches[j + 1].start : sectionBody.length;
      const phaseBody = sectionBody.slice(pCur.end, pNext).trim();
      if (!phaseBody || phaseBody.length < 20) continue;

      // Parse numbered element items like "1.1. Bilangan\nMenggeneralisasi..." or "a. Elemen\n..."
      const elemRegex = /(?:^|\n)\s*(\d+\.\d+\.?)\s+([^\n]{2,110})\n([\s\S]*?)(?=(?:\n\s*\d+\.\d+\.?\s+)|\s*$)/g;
      const elementDetails: RegulationElementDetail[] = [];
      let em: RegExpExecArray | null;
      while ((em = elemRegex.exec(phaseBody)) !== null) {
        const elName = em[2].replace(/\s+/g, ' ').trim();
        const elText = em[3].replace(/\s+/g, ' ').trim();
        if (elName && elText.length >= 10) {
          elementDetails.push({
            element: elName.slice(0, 120),
            text: elText.slice(0, 3500),
          });
        }
      }

      if (elementDetails.length > 0) {
        phases[pCur.phase] = {
          elements: elementDetails.map((d) => d.element),
          elementDetails,
        };
      } else {
        const cleanSummary = phaseBody.replace(/\s+/g, ' ').trim().slice(0, 4000);
        if (cleanSummary.length >= 25) {
          phases[pCur.phase] = {
            elements: ['Capaian Pembelajaran Umum'],
            elementDetails: [{ element: 'Capaian Pembelajaran Umum', text: cleanSummary }],
          };
        }
      }
    }

    if (Object.keys(phases).length > 0) {
      const cleanSubjectName = toTitleCaseSubject(cur.rawName);
      rawEntries.push({
        code: cur.code,
        subjectKey: slugifySubjectKey(cleanSubjectName, cur.code),
        subjectName: cleanSubjectName,
        phases,
      });
    }
  }

  const catalog = normalizeRawCatalogArray(rawEntries);
  if (catalog.length === 0) {
    warnings.push('Judul mapel terdeteksi, tetapi struktur Fase A–F tidak dapat diparsing otomatis. Coba periksa format PDF atau gunakan Import JSON.');
  }

  return { detectedRegulationCode, catalog, warnings };
}
