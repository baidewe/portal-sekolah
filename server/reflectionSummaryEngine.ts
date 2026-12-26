import crypto from 'crypto';
import {
  isMeaningfulReflectionNote,
  groupAnonymousNotes,
  REFLECTION_METHOD_OPTIONS,
  REFLECTION_BARRIER_OPTIONS,
  type LessonReflection,
} from '../src/domains/student/reflectionTypesAndUtils';

/**
 * EduOS AI Qualitative Reflection Summarization Engine (6-Rule Architecture)
 *
 * Rule 1 — Zero-Identity Input: strips studentId, studentName, timestamps, and individual scores;
 *          redacts accidental self-mentions and shuffles note order deterministically.
 * Rule 2 — Constructive Coaching Tone: neutralizes harsh/emotional wording into polite,
 *          solution-oriented pedagogical feedback (never judgmental toward teachers).
 * Rule 3 — Anti-Hallucination & Frequency Grounding: summarizes ONLY written student evidence
 *          with real frequency labels (dominan / sedang / minoritas).
 * Rule 4 — Structured 3+1 Output (EYD V): Kekuatan Hari Ini, Peta Kendala Utama,
 *          Aksi Praktis Pertemuan Berikutnya (+ Sorotan Pembinaan Bulanan for Principals).
 * Rule 5 — Smart MySQL Caching (contentHash) + Flash-Lite standard tier (0ms/Rp0 on cache hit).
 * Rule 6 — Graceful Deterministic Fallback whenever < 2 meaningful notes or AI quota unavailable.
 */

export interface QualitativeReflectionAiSummary {
  kekuatanHariIni: Array<{ tema: string; frekuensiLabel: string }>;
  kendalaUtama: Array<{
    tema: string;
    frekuensiLabel: string;
    tingkat: 'dominan' | 'sedang' | 'minoritas';
  }>;
  aksiPertemuanBerikutnya: string[];
  sorotanPembinaan?: string | null;
  noteCount: number;
  generatedAt: number;
  source: 'ai' | 'deterministic_fallback';
  model?: string;
  contentHash: string;
}

export interface SanitizedQualitativePool {
  easiestNotes: string[];
  confusionNotes: string[];
  suggestions: string[];
  topMethods: Array<{ label: string; count: number }>;
  topBarriers: Array<{ label: string; count: number }>;
  responseCount: number;
  totalMeaningfulNotes: number;
  contentHash: string;
}

function scrubSelfIdentifiers(text: string): string {
  return String(text || '')
    .replace(/\s+/g, ' ')
    .replace(/\b(nama\s+saya|saya\s+bernama|aku\s+bernama)\s+[a-zA-ZÀ-ÿ.\s]{2,32}(?=[,.;!?]|$)/gi, 'saya')
    .replace(/\b(nisn|nis)\s*[:=]?\s*\d{4,15}\b/gi, '')
    .trim()
    .slice(0, 260);
}

function deterministicShuffle(items: string[], salt: string): string[] {
  return [...items]
    .map((text) => ({
      text,
      key: crypto.createHash('sha256').update(`${salt}::${text}`).digest('hex'),
    }))
    .sort((a, b) => a.key.localeCompare(b.key))
    .map((x) => x.text);
}

/**
 * Rule 1: Builds a zero-identity, noise-filtered, deterministically shuffled pool
 * + SHA-256 contentHash for smart caching.
 */
export function sanitizeAndShuffleQualitativePool(
  reflections: Partial<LessonReflection>[],
  scopeSalt: string
): SanitizedQualitativePool {
  const rawEasiest: string[] = [];
  const rawConfusion: string[] = [];
  const rawSuggestions: string[] = [];
  const methodCounts = new Map<string, number>();
  const barrierCounts = new Map<string, number>();

  for (const r of reflections || []) {
    if (!r || typeof r !== 'object') continue;
    if (isMeaningfulReflectionNote(r.easiestPartNote)) {
      rawEasiest.push(scrubSelfIdentifiers(String(r.easiestPartNote)));
    }
    if (isMeaningfulReflectionNote(r.confusionNote)) {
      rawConfusion.push(scrubSelfIdentifiers(String(r.confusionNote)));
    }
    if (isMeaningfulReflectionNote(r.questionToTeacher)) {
      rawConfusion.push(scrubSelfIdentifiers(String(r.questionToTeacher)));
    }
    if (isMeaningfulReflectionNote(r.nextMeetingSuggestion)) {
      rawSuggestions.push(scrubSelfIdentifiers(String(r.nextMeetingSuggestion)));
    }
    if (Array.isArray(r.helpfulMethodTags)) {
      for (const tag of new Set(r.helpfulMethodTags)) {
        methodCounts.set(tag, (methodCounts.get(tag) || 0) + 1);
      }
    }
    if (Array.isArray(r.barrierTags)) {
      for (const tag of new Set(r.barrierTags)) {
        if (tag !== 'tidak_ada') {
          barrierCounts.set(tag, (barrierCounts.get(tag) || 0) + 1);
        }
      }
    }
  }

  const easiestNotes = deterministicShuffle(rawEasiest.filter(Boolean), `${scopeSalt}:easiest`);
  const confusionNotes = deterministicShuffle(rawConfusion.filter(Boolean), `${scopeSalt}:confusion`);
  const suggestions = deterministicShuffle(rawSuggestions.filter(Boolean), `${scopeSalt}:sugg`);

  const topMethods = REFLECTION_METHOD_OPTIONS.map((o) => ({
    label: o.label,
    count: methodCounts.get(o.id) || 0,
  }))
    .filter((x) => x.count > 0)
    .sort((a, b) => b.count - a.count);

  const topBarriers = REFLECTION_BARRIER_OPTIONS.map((o) => ({
    label: o.label,
    count: barrierCounts.get(o.id) || 0,
  }))
    .filter((x) => x.count > 0)
    .sort((a, b) => b.count - a.count);

  const totalMeaningfulNotes = easiestNotes.length + confusionNotes.length + suggestions.length;
  const contentHash = crypto
    .createHash('sha256')
    .update(
      JSON.stringify({
        easiestNotes,
        confusionNotes,
        suggestions,
        topMethods,
        topBarriers,
        responseCount: reflections.length,
      })
    )
    .digest('hex')
    .slice(0, 24);

  return {
    easiestNotes,
    confusionNotes,
    suggestions,
    topMethods,
    topBarriers,
    responseCount: reflections.length,
    totalMeaningfulNotes,
    contentHash,
  };
}

/**
 * Rule 2, 3, 4: Builds strict coaching-tone, evidence-grounded, zero-hallucination EYD V prompt.
 */
export function buildQualitativeReflectionSummaryPrompt(
  pool: SanitizedQualitativePool,
  context: {
    scope: 'session' | 'monthly_principal';
    subjectLabel: string;
    classLabel: string;
    periodLabel: string;
    avgSatisfactionPercent?: number;
    avgUnderstandingPercent?: number;
  }
): string {
  const cap = (arr: string[], max = 45) => arr.slice(0, max);
  const easiestBlock =
    pool.easiestNotes.length > 0
      ? cap(pool.easiestNotes).map((n, i) => `  ${i + 1}. ${n}`).join('\n')
      : '  (tidak ada catatan)';
  const confusionBlock =
    pool.confusionNotes.length > 0
      ? cap(pool.confusionNotes).map((n, i) => `  ${i + 1}. ${n}`).join('\n')
      : '  (tidak ada catatan)';
  const suggestionBlock =
    pool.suggestions.length > 0
      ? cap(pool.suggestions).map((n, i) => `  ${i + 1}. ${n}`).join('\n')
      : '  (tidak ada catatan)';

  const methodLine =
    pool.topMethods.length > 0
      ? pool.topMethods.map((m) => `${m.label} (${m.count} siswa)`).join(', ')
      : 'belum ada data metode';
  const barrierLine =
    pool.topBarriers.length > 0
      ? pool.topBarriers.map((b) => `${b.label} (${b.count} siswa)`).join(', ')
      : 'mayoritas tidak melaporkan kendala';

  const principalInstruction =
    context.scope === 'monthly_principal'
      ? `- Isi field "sorotanPembinaan" dengan 1 paragraf ringkas (2–3 kalimat) bernada coaching suportif bagi Kepala Sekolah untuk dialog pembinaan bulanan guru (tanpa nada menghakimi).`
      : `- Isi field "sorotanPembinaan" dengan null.`;

  return `Anda adalah Analis Pembelajaran & Coach Pedagogik Sekolah Indonesia yang merangkum umpan balik ANONIM peserta didik sesuai standar Panduan Pembelajaran & Asesmen (PPA) 2025.

KONTEKS ${context.scope === 'monthly_principal' ? 'REKAP BULANAN KEPALA SEKOLAH' : 'PERTEMUAN KELAS'}:
- Mapel / Kelas: ${context.subjectLabel} / ${context.classLabel}
- Periode / Tanggal: ${context.periodLabel}
- Total Responden Siswa Hadir: ${pool.responseCount} siswa (${pool.totalMeaningfulNotes} catatan kualitatif anonim)
- Rata-rata Kepuasan: ${context.avgSatisfactionPercent ?? '-'}% | Rata-rata Pemahaman: ${context.avgUnderstandingPercent ?? '-'}%
- Metode Paling Membantu (Pilihan Siswa): ${methodLine}
- Kendala Belajar Terbanyak (Pilihan Siswa): ${barrierLine}

DATA MASUKAN ANONIM SISWA (SUDAH DIACAK TANPA IDENTITAS):
[A. Bagian yang Paling Mudah Dipahami]
${easiestBlock}

[B. Bagian yang Masih Membingungkan / Terlalu Cepat]
${confusionBlock}

[C. Saran Siswa untuk Pertemuan Berikutnya]
${suggestionBlock}

ATURAN WAJIB (6 RULE KERJA):
1. ANONIMITAS MUTLAK: DILARANG menebak atau menyebut nama siswa, dan dilarang menyalin mentah kalimat unik 1 siswa yang bisa mengungkap identitasnya — sintesis menjadi tema pola kelas.
2. NADA COACHING KONSTRUKTIF & FILTER KATA KASAR: Jika ada kalimat emosional/kasar dari siswa, WAJIB netralkan menjadi masukan pedagogis yang santun, objektif, dan berorientasi perbaikan. DILARANG menghakimi atau menyalahkan guru.
3. ANTI-HALUSINASI & BERBASIS FREKUENSI: Rangkum HANYA tema yang benar-benar ada di data di atas. Cantumkan frekuensi nyata pada setiap tema (contoh: "Disebut 5 masukan" atau "Mayoritas kelas"). Jika suatu kategori kosong, kembalikan array kosong [].
4. BAHASA INDONESIA BAKU (EYD V): Gunakan bahasa resmi, ringkas, hangat, dan langsung bisa dieksekusi di kelas.
5. AKSI PRAKTIS: Berikan maksimal 2 langkah mikro konkret untuk pertemuan berikutnya berdasarkan kendala & saran siswa.
${principalInstruction}

KEMBALIKAN JSON MURNI (tanpa markdown fence) dengan skema PERSIS berikut:
{
  "kekuatanHariIni": [
    { "tema": "Penjelasan contoh kontekstual mudah diikuti siswa", "frekuensiLabel": "Disebut 4 masukan" }
  ],
  "kendalaUtama": [
    { "tema": "Ritme pembahasan latihan soal bagian akhir terasa cepat", "frekuensiLabel": "Disebut 5 masukan", "tingkat": "dominan" }
  ],
  "aksiPertemuanBerikutnya": [
    "Awali 3 menit pertemuan berikutnya dengan ulasan 1 contoh bertahap pada bagian yang paling banyak ditanyakan.",
    "Berikan jeda diskusi berpasangan singkat sebelum masuk latihan mandiri."
  ],
  "sorotanPembinaan": ${context.scope === 'monthly_principal' ? '"Ringkasan coaching suportif 2-3 kalimat untuk dialog bulanan KS..."' : 'null'}
}`;
}

/**
 * Rule 6: Deterministic zero-AI fallback when < 2 meaningful notes or AI quota unavailable.
 */
export function buildDeterministicFallbackSummary(
  pool: SanitizedQualitativePool,
  scope: 'session' | 'monthly_principal' = 'session'
): QualitativeReflectionAiSummary {
  const groupedEasiest = groupAnonymousNotes(pool.easiestNotes).slice(0, 3);
  const groupedConfusion = groupAnonymousNotes(pool.confusionNotes).slice(0, 3);
  const groupedSuggestions = groupAnonymousNotes(pool.suggestions).slice(0, 2);

  const kekuatanHariIni = groupedEasiest.map((g) => ({
    tema: g.text,
    frekuensiLabel: g.count > 1 ? `Disebut ${g.count} masukan` : '1 masukan siswa',
  }));
  if (kekuatanHariIni.length === 0 && pool.topMethods.length > 0) {
    kekuatanHariIni.push({
      tema: `Aktivitas "${pool.topMethods[0].label}" paling membantu siswa belajar`,
      frekuensiLabel: `Dipilih ${pool.topMethods[0].count} siswa`,
    });
  }

  const kendalaUtama = groupedConfusion.map((g) => {
    const ratio = g.count / Math.max(1, pool.responseCount);
    const tingkat: 'dominan' | 'sedang' | 'minoritas' =
      ratio >= 0.35 || g.count >= 4 ? 'dominan' : ratio >= 0.15 || g.count >= 2 ? 'sedang' : 'minoritas';
    return {
      tema: g.text,
      frekuensiLabel: g.count > 1 ? `Disebut ${g.count} masukan` : '1 masukan siswa',
      tingkat,
    };
  });
  if (kendalaUtama.length === 0 && pool.topBarriers.length > 0) {
    const topB = pool.topBarriers[0];
    kendalaUtama.push({
      tema: topB.label,
      frekuensiLabel: `Dipilih ${topB.count} siswa`,
      tingkat: topB.count >= 3 ? 'dominan' : 'sedang',
    });
  }

  const aksiPertemuanBerikutnya = groupedSuggestions.map((g) =>
    g.count > 1 ? `${g.text} (saran ${g.count} siswa)` : g.text
  );
  if (aksiPertemuanBerikutnya.length === 0 && kendalaUtama.length > 0) {
    aksiPertemuanBerikutnya.push(
      `Luangkan 3–5 menit di awal pertemuan berikutnya untuk mengulas kendala "${kendalaUtama[0].tema}".`
    );
  }

  const sorotanPembinaan =
    scope === 'monthly_principal'
      ? pool.topMethods.length > 0
        ? `Metode "${pool.topMethods[0].label}" mendapat respons paling positif bulan ini.${
            pool.topBarriers.length > 0
              ? ` Fokus coaching dapat diarahkan pada penguatan strategi untuk mengatasi "${pool.topBarriers[0].label}".`
              : ' Pertahankan suasana belajar yang sudah kondusif.'
          }`
        : 'Data catatan kualitatif bulan ini masih terbatas; lanjutkan pengumpulan refleksi siswa untuk bahan coaching berikutnya.'
      : null;

  return {
    kekuatanHariIni,
    kendalaUtama,
    aksiPertemuanBerikutnya,
    sorotanPembinaan,
    noteCount: pool.totalMeaningfulNotes,
    generatedAt: Date.now(),
    source: 'deterministic_fallback',
    contentHash: pool.contentHash,
  };
}

export function validateAndNormalizeReflectionAiSummary(
  raw: any,
  pool: SanitizedQualitativePool,
  scope: 'session' | 'monthly_principal',
  modelUsed?: string
): QualitativeReflectionAiSummary {
  const fallback = buildDeterministicFallbackSummary(pool, scope);
  if (!raw || typeof raw !== 'object') return fallback;

  const kekuatanHariIni = Array.isArray(raw.kekuatanHariIni)
    ? raw.kekuatanHariIni
        .filter((x: any) => x && String(x.tema || '').trim())
        .slice(0, 3)
        .map((x: any) => ({
          tema: String(x.tema).trim(),
          frekuensiLabel: String(x.frekuensiLabel || 'Pola kelas').trim(),
        }))
    : fallback.kekuatanHariIni;

  const kendalaUtama = Array.isArray(raw.kendalaUtama)
    ? raw.kendalaUtama
        .filter((x: any) => x && String(x.tema || '').trim())
        .slice(0, 3)
        .map((x: any) => {
          const rawTier = String(x.tingkat || '').toLowerCase();
          const tingkat: 'dominan' | 'sedang' | 'minoritas' =
            rawTier === 'dominan' ? 'dominan' : rawTier === 'minoritas' ? 'minoritas' : 'sedang';
          return {
            tema: String(x.tema).trim(),
            frekuensiLabel: String(x.frekuensiLabel || 'Pola kelas').trim(),
            tingkat,
          };
        })
    : fallback.kendalaUtama;

  const aksiPertemuanBerikutnya = Array.isArray(raw.aksiPertemuanBerikutnya)
    ? raw.aksiPertemuanBerikutnya
        .map((s: any) => String(s || '').trim())
        .filter(Boolean)
        .slice(0, 3)
    : fallback.aksiPertemuanBerikutnya;

  const sorotanPembinaan =
    scope === 'monthly_principal'
      ? String(raw.sorotanPembinaan || fallback.sorotanPembinaan || '').trim() || null
      : null;

  return {
    kekuatanHariIni,
    kendalaUtama,
    aksiPertemuanBerikutnya,
    sorotanPembinaan,
    noteCount: pool.totalMeaningfulNotes,
    generatedAt: Date.now(),
    source: 'ai',
    model: modelUsed,
    contentHash: pool.contentHash,
  };
}
