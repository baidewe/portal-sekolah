import bskap046Raw from './data/bskap046OfficialCp.json';
import { RowDataPacket } from 'mysql2';
import { getDbPool } from './db';
import {
  normalizeRawCatalogArray,
  PlatformRegulationBundle,
} from '../src/domains/curriculum/regulationParserUtils';

/**
 * Tier-1 National Curriculum Knowledge Base (Indonesia — Official 2025/2026)
 *
 * Grounded directly in official primary regulations:
 * - Keputusan Kepala BSKAP Kemendikdasmen No. 046/H/KR/2025 (46 official subjects verbatim Lampiran II)
 * - Permendikdasmen No. 10 Tahun 2025 (Standar Kompetensi Lulusan — 8 Dimensi Profil Lulusan)
 * - Permendikdasmen No. 12 Tahun 2025 (Standar Isi)
 * - Permendikdasmen No. 13 Tahun 2025 (Perubahan Permendikbudristek 12/2024 — Pembelajaran Mendalam / Deep Learning & KKA)
 * - Panduan Pembelajaran dan Asesmen (PPA) BSKAP Edisi Revisi Ke-3, Juli 2025
 * - Permendikbudristek No. 16 Tahun 2022 (Standar Proses) & No. 21 Tahun 2022 (Standar Penilaian)
 */

export type CurriculumPhase = 'A' | 'B' | 'C' | 'D' | 'E' | 'F';
export type CurriculumFramework = 'KURIKULUM_MERDEKA' | 'K13' | 'MADRASAH_KMA';
export type SchoolLevel = 'SD' | 'MI' | 'SMP' | 'MTs' | 'SMA' | 'MA' | 'SMK';

export const EIGHT_GRADUATE_PROFILE_DIMENSIONS = [
  'Keimanan dan Ketakwaan terhadap Tuhan YME',
  'Kewargaan',
  'Penalaran Kritis',
  'Kreativitas',
  'Kolaborasi',
  'Kemandirian',
  'Kesehatan',
  'Komunikasi',
];

export const DEEP_LEARNING_PRINCIPLES = [
  'Berkesadaran (Mindful)',
  'Bermakna (Meaningful)',
  'Menggembirakan (Joyful)',
];

export const DEEP_LEARNING_EXPERIENCE_STAGES = [
  'Memahami (konstruksi pengetahuan esensial, aplikatif, serta nilai dan karakter)',
  'Mengaplikasi (penerapan kontekstual pada kehidupan nyata, pemecahan masalah, atau karya)',
  'Merefleksi (evaluasi proses & hasil, regulasi diri, metakognisi, serta transfer pengetahuan ke konteks baru)',
];

/**
 * Official SOLO Taxonomy levels from PPA Revisi Ke-3 Juli 2025 (Lampiran 1, hal. 75–77)
 */
export const SOLO_TAXONOMY_LEVELS = [
  {
    level: 'Prastruktural',
    summary: 'Belum memahami materi atau informasi masih terpisah tanpa struktur.',
    verbs: ['Belum menangkap inti permasalahan'],
  },
  {
    level: 'Unistruktural',
    summary: 'Memahami satu aspek dari suatu topik namun belum menghubungkan antar ide.',
    verbs: ['Mengidentifikasi', 'Menyebutkan', 'Mengikuti prosedur sederhana'],
  },
  {
    level: 'Multistruktural',
    summary: 'Memahami beberapa aspek secara terpisah tanpa melihat keterkaitan utuhnya.',
    verbs: ['Mendeskripsikan', 'Membuat daftar', 'Melakukan keterampilan berurutan', 'Menggabungkan'],
  },
  {
    level: 'Relasional',
    summary: 'Menghubungkan berbagai aspek secara kohesif menjadi pemahaman yang utuh (inti Pembelajaran Mendalam).',
    verbs: ['Menganalisis', 'Menerapkan', 'Membandingkan/Membedakan', 'Menjelaskan sebab-akibat', 'Berargumen', 'Mengaitkan'],
  },
  {
    level: 'Abstrak yang Diperluas',
    summary: 'Melampaui materi yang dipelajari, menggeneralisasi dan mentransfer ke konteks baru.',
    verbs: ['Menciptakan', 'Merumuskan', 'Membuat hipotesis', 'Merefleksikan', 'Menyimpulkan secara kritis'],
  },
];

/**
 * Official 4-tier KKTP Rubric Scale from PPA Revisi Ke-3 Juli 2025
 */
export const KKTP_RUBRIC_CRITERIA = [
  'Baru Memulai',
  'Berkembang',
  'Cakap',
  'Mahir',
] as const;

export interface OfficialCpElementDetail {
  element: string;
  text: string;
}

export interface NationalCpPhaseSpec {
  elements: string[];
  coreScope: string[];
  cpSummary: string;
  elementDetails?: OfficialCpElementDetail[];
}

export interface NationalCpEntry {
  code?: string;
  subjectKey: string;
  subjectName: string;
  aliases: string[];
  phases: Partial<Record<CurriculumPhase, NationalCpPhaseSpec>>;
}

export const PHASE_DESCRIPTIONS: Record<
  CurriculumPhase,
  { grades: string; levelHint: string; jpMinutes: number; p5RatioHint: string }
> = {
  A: { grades: 'Kelas 1–2 SD/MI', levelHint: 'SD/MI', jpMinutes: 35, p5RatioHint: '~20% JP untuk Kokurikuler' },
  B: { grades: 'Kelas 3–4 SD/MI', levelHint: 'SD/MI', jpMinutes: 35, p5RatioHint: '~20% JP untuk Kokurikuler' },
  C: { grades: 'Kelas 5–6 SD/MI', levelHint: 'SD/MI', jpMinutes: 35, p5RatioHint: '~20% JP untuk Kokurikuler' },
  D: { grades: 'Kelas 7–9 SMP/MTs', levelHint: 'SMP/MTs', jpMinutes: 40, p5RatioHint: '~25% JP untuk Kokurikuler' },
  E: { grades: 'Kelas 10 SMA/MA/SMK', levelHint: 'SMA/MA/SMK', jpMinutes: 45, p5RatioHint: '~30% JP untuk Kokurikuler' },
  F: { grades: 'Kelas 11–12 SMA/MA/SMK', levelHint: 'SMA/MA/SMK', jpMinutes: 45, p5RatioHint: '~20–30% JP untuk Kokurikuler' },
};

/**
 * Deterministically maps registered SchoolLevel to its valid Kurikulum Merdeka Phases.
 * Example: SMA/MA/SMK -> ['E', 'F']; SMP/MTs -> ['D']; SD/MI -> ['A', 'B', 'C'].
 */
export function getAllowedPhasesForSchoolLevel(level?: SchoolLevel | string): CurriculumPhase[] {
  const norm = String(level || 'SMA').toUpperCase();
  if (norm === 'SD' || norm === 'MI') return ['A', 'B', 'C'];
  if (norm === 'SMP' || norm === 'MTS') return ['D'];
  return ['E', 'F'];
}

export const MANDATORY_MODUL_AJAR_RULES = [
  'Blok 1 — Identifikasi (PPA Revisi 2025 hal. 30): Asesmen Awal + skenario tindak lanjut kesiapan murid, karakteristik materi, serta pilihan Dimensi Profil Lulusan (DPL1–DPL8, Permendikdasmen 10 & 13/2025)',
  'Blok 2 — Desain Pembelajaran (Backward Design): Tujuan Pembelajaran operasional (Kompetensi + Konten) dari CP verbatim BSKAP No. 046/H/KR/2025, Praktik Pedagogis, Kemitraan Pembelajaran, Lingkungan Pembelajaran saling memuliakan, dan Pemanfaatan Digital',
  'Blok 3 — Pengalaman Belajar (PPA Revisi 2025 hal. 31): Langkah terstruktur Memahami → Mengaplikasi → Merefleksi dengan penandaan eksplisit prinsip Berkesadaran, Bermakna, dan/atau Menggembirakan serta kedalaman Taksonomi SOLO (Relasional–Abstrak yang Diperluas)',
  'Blok 4 — Asesmen Pembelajaran: Assessment as Learning (diri/sejawat), Assessment for Learning (formatif proses & tindak lanjut), dan Assessment of Learning (sumatif autentik + Rubrik KKTP 4 kriteria: Baru Memulai, Berkembang, Cakap, Mahir)',
  'Rencana Diferensiasi Kesiapan Murid, Pengayaan & Remedial yang selaras dengan hasil asesmen awal',
];

export const MANDATORY_RAPORT_ASSESSMENT_RULES = [
  'Gunakan bahasa Indonesia yang santun, objektif, empatik, dan memotivasi (Panduan Pembelajaran & Asesmen BSKAP Revisi 2025).',
  'Wajib menyebutkan apresiasi capaian tertinggi/keunggulan nyata siswa berdasarkan data nilai & kehadiran.',
  'Wajib menyebutkan area yang masih perlu pendampingan secara konstruktif (fokus pada langkah perbaikan di sekolah & rumah).',
  'DILARANG melabeli siswa dengan kata negatif/menghakimi (seperti: bodoh, malas, nakal, gagal, tidak mampu).',
  'Wajib selaras dengan bukti riil nilai, kehadiran (H/T/S/I/A), dan catatan guru yang tersedia — dilarang mengarang angka atau prestasi fiktif.',
];

export const FORBIDDEN_LABELING_WORDS = [
  'bodoh',
  'tolol',
  'malas',
  'nakal',
  'bebal',
  'gagal total',
  'tidak mampu belajar',
  'pemalas',
];

const EXTRA_ALIASES_BY_CODE: Record<string, string[]> = {
  'I.1': ['pai', 'pai bp', 'pai dan bp', 'agama', 'pendidikan agama islam', 'agama islam', 'pabp', 'paibp', 'alquran hadits', 'fiqih', 'akidah akhlak', 'ski'],
  'I.2': ['pak', 'agama kristen', 'pendidikan agama kristen'],
  'I.3': ['agama katolik', 'pendidikan agama katolik'],
  'I.4': ['agama hindu', 'pendidikan agama hindu'],
  'I.5': ['agama buddha', 'pendidikan agama buddha'],
  'I.6': ['agama khonghucu', 'pendidikan agama khonghucu'],
  II: ['pendidikan pancasila', 'ppkn', 'pkn', 'pancasila'],
  'III.1': ['bahasa indonesia', 'b indonesia', 'bhs indonesia', 'bhs indo', 'bahasa indo', 'bindo', 'b indo'],
  'III.2': ['bahasa indonesia tingkat lanjut', 'bhs indonesia lanjut', 'bhs indo lanjut', 'bindo lanjut', 'sastra indonesia'],
  'IV.1': ['matematika', 'mtk', 'mat', 'mat wajib', 'mat umum', 'mtk wajib', 'mtk umum', 'matematika wajib', 'matematika umum'],
  'IV.2': ['matematika tingkat lanjut', 'matematika peminatan', 'matematika tl', 'mat lanjut', 'mat tl', 'mat minat', 'mat peminatan', 'mtk lanjut', 'mtk tl', 'mtk minat', 'mtk peminatan'],
  'V.1': ['bahasa inggris', 'b inggris', 'bhs inggris', 'bhs ing', 'b ing', 'bing', 'english', 'bahasa inggris umum'],
  'V.2': ['bahasa inggris tingkat lanjut', 'bhs inggris lanjut', 'b inggris lanjut', 'bing lanjut', 'bing tl', 'english advanced'],
  VI: ['ipas', 'ilmu pengetahuan alam dan sosial'],
  VII: ['ipa', 'ilmu pengetahuan alam'],
  VIII: ['fisika', 'ipa fisika'],
  IX: ['kimia', 'ipa kimia'],
  X: ['biologi', 'ipa biologi'],
  XI: ['informatika', 'tik', 'komputer'],
  XII: ['ips', 'ilmu pengetahuan sosial'],
  'XIII.1': ['sejarah', 'sejarah indonesia', 'sejarah wajib', 'sejarah ind', 'sej ind'],
  'XIII.2': ['sejarah tingkat lanjut', 'sejarah peminatan', 'sejarah minat'],
  XIV: ['geografi'],
  XV: ['ekonomi', 'akuntansi'],
  XVI: ['sosiologi'],
  XVII: ['antropologi'],
  'XVIII.1': ['seni musik', 'seni budaya', 'senbud', 'sbk', 'sbdp', 'seni'],
  'XVIII.2': ['seni rupa', 'seni budaya', 'senbud'],
  'XVIII.3': ['seni tari', 'seni budaya', 'senbud'],
  'XVIII.4': ['seni teater', 'seni budaya', 'senbud'],
  'XIX.1': ['prakarya budi daya', 'prakarya', 'pkwu'],
  'XIX.2': ['prakarya kerajinan', 'prakarya', 'pkwu'],
  'XIX.3': ['prakarya pengolahan', 'prakarya', 'pkwu'],
  'XIX.4': ['prakarya rekayasa', 'prakarya', 'pkwu'],
  'XX.1': ['pkwu budi daya', 'pkwu', 'prakarya dan kewirausahaan'],
  'XX.2': ['pkwu kerajinan', 'pkwu', 'prakarya dan kewirausahaan'],
  'XX.3': ['pkwu pengolahan', 'pkwu', 'prakarya dan kewirausahaan'],
  'XX.4': ['pkwu rekayasa', 'pkwu', 'prakarya dan kewirausahaan'],
  XXI: ['pjok', 'penjas', 'penjaskes', 'penjasorkes', 'pjkr', 'olahraga'],
  XXII: ['bahasa arab', 'b arab', 'bhs arab'],
  XXIII: ['bahasa jepang', 'b jepang', 'bhs jepang'],
  XXIV: ['bahasa jerman', 'b jerman', 'bhs jerman'],
  XXV: ['bahasa korea', 'b korea', 'bhs korea'],
  XXVI: ['bahasa mandarin', 'b mandarin', 'bhs mandarin'],
  XXVII: ['bahasa prancis', 'b prancis', 'bhs prancis'],
  XXVIII: [
    'koding dan kecerdasan artifisial',
    'koding & kecerdasan artifisial',
    'koding',
    'kecerdasan artifisial',
    'kka',
    'basic ai engineer',
    'basic ai engginer',
    'ai engineer',
    'artificial intelligence',
    'coding',
  ],
};

interface RawBskapSubject {
  code: string;
  subjectKey: string;
  subjectName: string;
  phases: Partial<
    Record<
      CurriculumPhase,
      {
        elements: string[];
        elementDetails: OfficialCpElementDetail[];
      }
    >
  >;
}

function buildOfficialCatalog(): NationalCpEntry[] {
  const rawList = (bskap046Raw as unknown as RawBskapSubject[]) || [];
  return rawList.map((item) => {
    const phases: Partial<Record<CurriculumPhase, NationalCpPhaseSpec>> = {};
    for (const [phKey, phVal] of Object.entries(item.phases || {})) {
      if (!phVal) continue;
      const ph = phKey as CurriculumPhase;
      const details = Array.isArray(phVal.elementDetails) ? phVal.elementDetails : [];
      const cpSummary = details
        .map((d) => `${d.element}: ${d.text}`)
        .join(' ')
        .trim();
      phases[ph] = {
        elements: Array.isArray(phVal.elements) ? phVal.elements : details.map((d) => d.element),
        coreScope: Array.isArray(phVal.elements) ? phVal.elements : [],
        cpSummary,
        elementDetails: details,
      };
    }

    const baseAlias = item.subjectName.toLowerCase();
    const extra = EXTRA_ALIASES_BY_CODE[item.code] || [];
    const aliases = Array.from(new Set([baseAlias, ...extra]));

    return {
      code: item.code,
      subjectKey: item.subjectKey,
      subjectName: item.subjectName,
      aliases,
      phases,
    };
  });
}

export const NATIONAL_CP_CATALOG: NationalCpEntry[] = buildOfficialCatalog();

export interface ActiveCurriculumRegulationBundle extends PlatformRegulationBundle {
  versionId: string;
  isBuiltin: boolean;
  updatedAt: number;
  updatedBy: string;
}

export function getBuiltinRegulationBundle(): ActiveCurriculumRegulationBundle {
  return {
    versionId: 'builtin-bskap-046-2025',
    regulationCode: 'BSKAP No. 046/H/KR/2025',
    regulationTitle: 'Kurikulum Merdeka — Pembelajaran Mendalam (BSKAP 046/H/KR/2025 & Permendikdasmen 13/2025)',
    effectiveYear: '2025/2026',
    notes: 'Paket regulasi nasional bawaan sistem (46 mata pelajaran verbatim KepKa BSKAP 046/H/KR/2025 & PPA Revisi 2025).',
    graduateProfileDimensions: [...EIGHT_GRADUATE_PROFILE_DIMENSIONS],
    deepLearningPrinciples: [...DEEP_LEARNING_PRINCIPLES],
    mandatoryModulAjarRules: [...MANDATORY_MODUL_AJAR_RULES],
    mandatoryRaportRules: [...MANDATORY_RAPORT_ASSESSMENT_RULES],
    catalog: NATIONAL_CP_CATALOG,
    isBuiltin: true,
    updatedAt: 0,
    updatedBy: 'Sistem Bawaan EduOS',
  };
}

let cachedActiveRegulation: ActiveCurriculumRegulationBundle | null = null;
let cachedRegulationLoadedAt = 0;
const REGULATION_CACHE_TTL_MS = 60_000;

function hydrateStoredRegulation(raw: Record<string, any>): ActiveCurriculumRegulationBundle {
  const builtin = getBuiltinRegulationBundle();
  const normalizedCatalog = normalizeRawCatalogArray(raw.catalog).map((entry) => {
    const extra = entry.code ? EXTRA_ALIASES_BY_CODE[entry.code] || [] : [];
    return {
      ...entry,
      aliases: Array.from(new Set([...entry.aliases, ...extra])),
    };
  });

  return {
    versionId: String(raw.versionId || 'custom-active'),
    regulationCode: String(raw.regulationCode || builtin.regulationCode),
    regulationTitle: String(raw.regulationTitle || builtin.regulationTitle),
    effectiveYear: String(raw.effectiveYear || builtin.effectiveYear),
    notes: raw.notes ? String(raw.notes) : undefined,
    graduateProfileDimensions:
      Array.isArray(raw.graduateProfileDimensions) && raw.graduateProfileDimensions.length > 0
        ? raw.graduateProfileDimensions.map(String)
        : builtin.graduateProfileDimensions,
    deepLearningPrinciples:
      Array.isArray(raw.deepLearningPrinciples) && raw.deepLearningPrinciples.length > 0
        ? raw.deepLearningPrinciples.map(String)
        : builtin.deepLearningPrinciples,
    mandatoryModulAjarRules:
      Array.isArray(raw.mandatoryModulAjarRules) && raw.mandatoryModulAjarRules.length > 0
        ? raw.mandatoryModulAjarRules.map(String)
        : builtin.mandatoryModulAjarRules,
    mandatoryRaportRules:
      Array.isArray(raw.mandatoryRaportRules) && raw.mandatoryRaportRules.length > 0
        ? raw.mandatoryRaportRules.map(String)
        : builtin.mandatoryRaportRules,
    catalog: normalizedCatalog.length > 0 ? normalizedCatalog : builtin.catalog,
    isBuiltin: Boolean(raw.isBuiltin),
    updatedAt: Number(raw.updatedAt) || Date.now(),
    updatedBy: String(raw.updatedBy || 'Platform Admin'),
  };
}

export function invalidateActiveRegulationCache(): void {
  cachedActiveRegulation = null;
  cachedRegulationLoadedAt = 0;
}

export function getActiveRegulationBundle(): ActiveCurriculumRegulationBundle {
  return cachedActiveRegulation || getBuiltinRegulationBundle();
}

/**
 * Loads the active Platform-managed Tier-1 Curriculum Regulation from MySQL (with 60s in-memory cache).
 * Falls back cleanly to built-in BSKAP 046/H/KR/2025 if none has been published yet.
 */
export async function ensureActiveRegulationLoaded(forceRefresh = false): Promise<ActiveCurriculumRegulationBundle> {
  const now = Date.now();
  if (!forceRefresh && cachedActiveRegulation && now - cachedRegulationLoadedAt < REGULATION_CACHE_TTL_MS) {
    return cachedActiveRegulation;
  }

  try {
    const pool = getDbPool();
    const [rows] = await pool.query<RowDataPacket[]>(
      `SELECT data FROM app_documents WHERE collection_path = 'platform_curriculum_regulations' AND doc_id = 'active' LIMIT 1`
    );
    if (rows.length > 0) {
      const parsed = JSON.parse(rows[0].data);
      if (parsed && !parsed.isBuiltin && Array.isArray(parsed.catalog) && parsed.catalog.length > 0) {
        cachedActiveRegulation = hydrateStoredRegulation(parsed);
        cachedRegulationLoadedAt = now;
        return cachedActiveRegulation;
      }
    }
  } catch (err) {
    console.warn('[curriculumKnowledgeBase] Falling back to builtin BSKAP catalog:', (err as any)?.message || err);
  }

  cachedActiveRegulation = getBuiltinRegulationBundle();
  cachedRegulationLoadedAt = now;
  return cachedActiveRegulation;
}

/**
 * Returns the Tier-1 National CP Catalog filtered strictly to phases valid for the tenant's school level.
 * Automatically reads from the active Platform regulation bundle.
 */
export function getNationalCpCatalogForLevel(level?: SchoolLevel | string): NationalCpEntry[] {
  const activeCatalog = getActiveRegulationBundle().catalog;
  if (!level) return activeCatalog;
  const allowed = new Set<CurriculumPhase>(getAllowedPhasesForSchoolLevel(level));
  const filtered: NationalCpEntry[] = [];

  for (const entry of activeCatalog) {
    const scopedPhases: Partial<Record<CurriculumPhase, NationalCpPhaseSpec>> = {};
    for (const ph of Object.keys(entry.phases) as CurriculumPhase[]) {
      if (allowed.has(ph) && entry.phases[ph]) {
        scopedPhases[ph] = entry.phases[ph];
      }
    }
    if (Object.keys(scopedPhases).length > 0) {
      filtered.push({
        ...entry,
        phases: scopedPhases,
      });
    }
  }
  return filtered;
}

const FASE_E_IPA_SUBJECTS = new Set(['fisika', 'kimia', 'biologi', 'ipa fisika', 'ipa kimia', 'ipa biologi']);
const FASE_E_IPS_SUBJECTS = new Set(['sejarah', 'geografi', 'ekonomi', 'sosiologi', 'sejarah indonesia', 'sejarah wajib', 'sejarah ind']);

export function normalizeSubjectNameForMatch(raw: string): string {
  return String(raw || '')
    .toLowerCase()
    .replace(/[./\-_&()]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function hasWholeWordAliasMatch(haystack: string, alias: string): boolean {
  if (!haystack || !alias) return false;
  return new RegExp(`(?:^|\\s)${escapeRegExp(alias)}(?:\\s|$)`).test(haystack);
}

export function findNationalCpReference(
  subject: string,
  phase: CurriculumPhase
): {
  matched: boolean;
  code?: string;
  subjectName: string;
  phase: CurriculumPhase;
  elements: string[];
  coreScope: string[];
  cpSummary: string;
  elementDetails: OfficialCpElementDetail[];
} {
  const activeReg = getActiveRegulationBundle();
  const activeCatalog = activeReg.catalog;
  const norm = normalizeSubjectNameForMatch(subject);

  // Official BSKAP Kelas X (Fase E) mapping:
  // Fisika/Kimia/Biologi in Fase E are formally under IPA (code VII) Fase E;
  // Sejarah/Geografi/Ekonomi/Sosiologi in Fase E are formally under IPS (code XII) Fase E.
  if (phase === 'E') {
    if (FASE_E_IPA_SUBJECTS.has(norm)) {
      const ipaEntry = activeCatalog.find((e) => e.code === 'VII');
      const phaseData = ipaEntry?.phases.E;
      if (ipaEntry && phaseData) {
        return {
          matched: true,
          code: ipaEntry.code,
          subjectName: `${subject} (Rumpun ${ipaEntry.subjectName} — Fase E ${activeReg.regulationCode})`,
          phase,
          elements: phaseData.elements,
          coreScope: phaseData.coreScope,
          cpSummary: phaseData.cpSummary,
          elementDetails: phaseData.elementDetails || [],
        };
      }
    }
    if (FASE_E_IPS_SUBJECTS.has(norm)) {
      const ipsEntry = activeCatalog.find((e) => e.code === 'XII');
      const phaseData = ipsEntry?.phases.E;
      if (ipsEntry && phaseData) {
        return {
          matched: true,
          code: ipsEntry.code,
          subjectName: `${subject} (Rumpun ${ipsEntry.subjectName} — Fase E ${activeReg.regulationCode})`,
          phase,
          elements: phaseData.elements,
          coreScope: phaseData.coreScope,
          cpSummary: phaseData.cpSummary,
          elementDetails: phaseData.elementDetails || [],
        };
      }
    }
  }

  // 1. Prefer exact normalized alias match first (so "MAT. LANJUT" hits IV.2 and "MAT. WAJIB" hits IV.1)
  const exactMatch = activeCatalog.find((entry) =>
    entry.aliases.some((alias) => normalizeSubjectNameForMatch(alias) === norm)
  );

  // 2. Otherwise find the most specific word-boundary alias match (longest alias wins; prevents "mat" matching "informatika")
  let fuzzyMatch: NationalCpEntry | undefined = exactMatch;
  if (!fuzzyMatch && norm) {
    let bestScore = 0;
    for (const entry of activeCatalog) {
      for (const rawAlias of entry.aliases) {
        const alias = normalizeSubjectNameForMatch(rawAlias);
        if (!alias) continue;
        const matched =
          hasWholeWordAliasMatch(norm, alias) ||
          (norm.length >= 5 && hasWholeWordAliasMatch(alias, norm));
        if (matched && alias.length > bestScore) {
          bestScore = alias.length;
          fuzzyMatch = entry;
        }
      }
    }
  }

  if (fuzzyMatch) {
    const phaseData =
      fuzzyMatch.phases[phase] ||
      fuzzyMatch.phases.F ||
      fuzzyMatch.phases.E ||
      fuzzyMatch.phases.D ||
      Object.values(fuzzyMatch.phases)[0];
    if (phaseData) {
      return {
        matched: true,
        code: fuzzyMatch.code,
        subjectName: fuzzyMatch.subjectName,
        phase,
        elements: phaseData.elements,
        coreScope: phaseData.coreScope,
        cpSummary: phaseData.cpSummary,
        elementDetails: phaseData.elementDetails || [],
      };
    }
  }

  return {
    matched: false,
    subjectName: subject || 'Mata Pelajaran',
    phase,
    elements: ['Pemahaman Konsep', 'Keterampilan Proses / Penerapan'],
    coreScope: [],
    cpSummary: `Capaian Pembelajaran Fase ${phase} (${PHASE_DESCRIPTIONS[phase].grades}) mengacu pada ${activeReg.regulationTitle} (${activeReg.regulationCode}).`,
    elementDetails: [],
  };
}
