import { Router, Request, Response } from 'express';
import { RowDataPacket } from 'mysql2';
import { getDbPool } from './db';
import { callTenantAI, resolveAuthenticatedTenant } from './aiGateway';
import {
  ensureActiveRegulationLoaded,
  findNationalCpReference,
} from './curriculumKnowledgeBase';
import {
  evaluateCpElementCoverage,
  computeProportionalProtaGuidance,
} from '../src/domains/curriculum/cpCoverageUtils';
import {
  buildCurriculumGroundingBlock,
  aggregateRealStudentEvidence,
  getSchoolCurriculumKB,
  sanitizePedagogicalTone,
} from './curriculumRuleEngine';
import {
  RppFormatMode,
  PedagogicalStyleId,
  PedagogicalModelId,
  ClassroomFacilityMode,
  DifferentiationMode,
  StructuredRppDocument,
  INDONESIAN_EYD_GRAMMAR_RULE,
  buildScienceNotationRule,
  buildRppSkillPrompt,
  selectRelevantVerbatimCpText,
  validateAndNormalizeStructuredRpp,
} from './rppSkillEngine';
import {
  buildSyncedLkpdPrompt,
  validateAndNormalizeStructuredLkpd,
} from './lkpdSkillEngine';
import { validateRppInnovation } from '../src/domains/academic/rppInnovationUtils';
import { buildPpa2025ProtaPromesRuleBlock } from './ppa2025RuleBase';
import {
  sanitizeAndShuffleQualitativePool,
  buildQualitativeReflectionSummaryPrompt,
  buildDeterministicFallbackSummary,
  validateAndNormalizeReflectionAiSummary,
  type QualitativeReflectionAiSummary,
} from './reflectionSummaryEngine';
import {
  computeSingleReflectionSatisfactionPercent,
  understandingToPercent,
} from '../src/domains/student/reflectionTypesAndUtils';
import {
  deepSanitizeScienceObject,
  sanitizeScienceText,
} from './scienceTextSanitizer';

/**
 * Structured Pure-BYOK Teacher AI Endpoints (/api/ai/teacher/*)
 *
 * Grounded in 3-Layer Curriculum Architecture (Updated 2025/2026):
 * - Layer 1: Deterministic Rule Engine (Fase A–F, Precision Calendar JP, 3-Source MySQL Evidence, Tone Guard)
 * - Layer 2: Tier-1 National CP Knowledge Base (BSKAP 046/H/KR/2025, Permendikdasmen 13/2025, Permendikbudristek 16/2022)
 *            + Tier-2 School KOSP & MGMP ATP (`curriculum_kb`)
 * - Layer 3: Grounded Pure-BYOK Gemini Generation via `callTenantAI()` (Rp 0 central cost)
 */

const HYBRID_LATEX_CMD_RE =
  /(?<!\\)\\(?=(?:dfrac|frac|theta|times|tan|text|beta|cdot|circ|cos|sin|sqrt|approx|leq|geq|neq|pm|alpha|gamma|delta|omega|pi|mu|sigma|lambda|rightarrow|leftarrow|leftrightarrow|ce|underline|hspace|mathbf|mathrm|left|right|vec|hat|bar|overline|sum|int|lim|log|ln|deg)\b)/g;

/**
 * Safely extracts and parses a JSON object from raw text pasted from Gemini Web Chat
 * (e.g., akun belajar.id), tolerating markdown fences, conversational wrapper text,
 * and accidental single-backslash LaTeX commands inside JSON strings.
 */
export function extractJsonObjectFromRawText(
  rawText: string
): { ok: true; data: Record<string, any> } | { ok: false; error: string } {
  const trimmed = String(rawText || '').trim();
  if (!trimmed) {
    return {
      ok: false,
      error: 'Teks JSON masih kosong. Tempel seluruh hasil jawaban dari Gemini terlebih dahulu.',
    };
  }

  const candidateStrings: string[] = [];

  // 1. Prefer explicit ```json ... ``` or ``` ... ``` fenced code blocks
  const fenceMatches = Array.from(trimmed.matchAll(/```(?:json)?\s*([\s\S]*?)```/gi));
  for (const m of fenceMatches) {
    if (m[1]?.trim()) candidateStrings.push(m[1].trim());
  }

  // 2. Whole trimmed string
  candidateStrings.push(trimmed);

  // 3. Outermost { ... } slice
  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    candidateStrings.push(trimmed.slice(firstBrace, lastBrace + 1));
  }

  const tryParse = (src: string): Record<string, any> | null => {
    // First repair single-backslash LaTeX commands so \frac, \theta, \times, \text, \beta
    // aren't silently corrupted into \f, \t, \b control chars or rejected by JSON.parse.
    const repairedLatex = src.replace(HYBRID_LATEX_CMD_RE, '\\\\');
    const attempts = [repairedLatex, src];
    for (const candidate of attempts) {
      try {
        const parsed = JSON.parse(candidate);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          return parsed;
        }
      } catch {
        // Also try removing trailing commas before } or ]
        try {
          const noTrailingComma = candidate.replace(/,\s*([}\]])/g, '$1');
          const parsed = JSON.parse(noTrailingComma);
          if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
            return parsed;
          }
        } catch {
          // continue
        }
      }
    }
    return null;
  };

  for (const cand of candidateStrings) {
    const parsed = tryParse(cand);
    if (parsed) {
      return { ok: true, data: parsed };
    }
  }

  return {
    ok: false,
    error:
      'Format JSON dari Gemini belum valid atau terpotong. Pastikan Anda menyalin seluruh blok ```json { ... } ``` dari awal hingga tanda kurung kurawal penutup `}` terakhir.',
  };
}

export function wrapPromptForExternalGeminiChat(corePrompt: string, docTypeLabel: string): string {
  return [
    '[INSTRUKSI FORMAT KELUARAN — WAJIB DIPATUHI]',
    `Anda sedang menyusun ${docTypeLabel} resmi yang akan langsung diimpor ke Portal Sekolah.`,
    '1. Keluarkan HANYA 1 blok kode JSON valid yang diawali ```json dan diakhiri ``` (tanpa teks pembuka maupun penutup di luar blok JSON).',
    '2. Pastikan seluruh string JSON valid: tulis backslash LaTeX sebagai double-backslash (contoh: \\\\dfrac{3}{5}, \\\\sin \\\\theta, \\\\sqrt{2}, \\\\times) dan hindari tanda kutip ganda mentah di dalam teks.',
    '3. Patuhi 100% aturan pedagogik, EYD V, notasi MIPA, tabel observasi, kotak analisis kesalahan, dan diagram SVG (jika diminta) di bawah ini secara lengkap dan mendalam.',
    '',
    '---',
    corePrompt,
  ].join('\n');
}

export function createTeacherAiRouter(): Router {
  const router = Router();

  /**
   * 1. Suggest Prota (Full Year: Ganjil + Genap) & Promes Chapter/TP Distribution
   *    grounded in CP BSKAP 046/H/KR/2025 + School KOSP/ATP.
   *    Deterministically constrains integer meeting counts per TP so total meetings
   *    match exact Calendar × Schedule slots (zero fractional-meeting JP bugs).
   */
  router.post('/suggest-promes', async (req: Request, res: Response) => {
    try {
      const {
        tenantId,
        subject,
        className,
        scope,
        availableJP,
        effectiveWeeks,
        effectiveMeetings,
        semesterName,
        ganjilMeetings,
        ganjilJP,
        genapMeetings,
        genapJP,
        schedulePatternLabel,
        academicYearName,
        notes,
      } = req.body || {};

      const isAnnualMode =
        scope === 'annual' || (Number(ganjilMeetings || 0) > 0 && Number(genapMeetings || 0) > 0);
      const totalJP = Number(availableJP || 0);
      if (!subject || (!isAnnualMode && totalJP <= 0)) {
        return res.status(400).json({ success: false, error: 'Mata pelajaran dan kuota pertemuan/JP wajib diisi.' });
      }

      const tenantCtx = await resolveAuthenticatedTenant(req, tenantId);
      if (!tenantCtx.ok || !tenantCtx.tenantId) {
        return res.status(tenantCtx.status || 401).json({
          success: false,
          code: tenantCtx.code,
          error: tenantCtx.error,
        });
      }

      const grounding = await buildCurriculumGroundingBlock({
        tenantId: tenantCtx.tenantId,
        subject: String(subject),
        className: String(className || ''),
      });

      const isK13 = grounding.schoolKb.curriculumFramework === 'K13';
      const standardTerm = isK13 ? 'Kompetensi Dasar (KD)' : 'Elemen Capaian Pembelajaran (CP)';
      const protaPpaRulesBlock = buildPpa2025ProtaPromesRuleBlock(
        String(subject),
        grounding.phaseInfo.phase
      );

      // Helper to normalize & deterministically balance chapters+TPs to exact integer targetMeetings
      const normalizeSemesterChapters = (
        rawChapters: any[],
        targetMeetings: number,
        semPrefix: 'ganjil' | 'genap',
        startBabIndex: number
      ) => {
        const safeTarget = Math.max(1, Math.round(targetMeetings));
        const chapters = (Array.isArray(rawChapters) ? rawChapters : [])
          .filter((c: any) => c && String(c.title || '').trim())
          .map((c: any, cIdx: number) => {
            const rawTps = Array.isArray(c.tps) && c.tps.length > 0
              ? c.tps
              : [
                  {
                    code: `TP ${startBabIndex + cIdx}.1`,
                    description: String(c.tp || `Peserta didik mampu memahami dan mengaplikasikan konsep ${c.title}.`),
                    meetings: Math.max(1, Math.round(Number(c.meetings || 2))),
                  },
                ];
            const tps = rawTps
              .filter((t: any) => t && String(t.description || t.tp || '').trim())
              .map((t: any, tIdx: number) => ({
                id: `tp_${semPrefix}_${Date.now()}_${cIdx}_${tIdx}`,
                code: String(t.code || `TP ${startBabIndex + cIdx}.${tIdx + 1}`).trim().slice(0, 24),
                description: String(t.description || t.tp || '').trim().slice(0, 420),
                meetings: Math.max(1, Math.round(Number(t.meetings || 1))),
              }));
            return {
              id: `bab_${semPrefix}_${Date.now()}_${cIdx}`,
              semester: semPrefix as 'ganjil' | 'genap',
              title: String(c.title).trim().slice(0, 180),
              cpElement: c.cpElement ? String(c.cpElement).trim().slice(0, 140) : '',
              tps,
            };
          })
          .filter((c) => c.tps.length > 0);

        if (chapters.length === 0) return [];

        // Deterministic balancing so total meetings across all TPs === exact safeTarget
        const allTps = chapters.flatMap((c) => c.tps);
        let sum = allTps.reduce((acc, t) => acc + t.meetings, 0);
        let safety = 0;
        while (sum !== safeTarget && safety < 200) {
          if (sum < safeTarget) {
            // Add +1 meeting to the TP with smallest meetings (keeps distribution balanced)
            const targetTp = [...allTps].sort((a, b) => a.meetings - b.meetings)[0];
            targetTp.meetings += 1;
            sum += 1;
          } else {
            // Subtract -1 meeting from the TP with largest meetings (>1)
            const candidates = allTps.filter((t) => t.meetings > 1).sort((a, b) => b.meetings - a.meetings);
            if (candidates.length === 0) break;
            candidates[0].meetings -= 1;
            sum -= 1;
          }
          safety++;
        }
        return chapters;
      };

      if (isAnnualMode) {
        const ganjilTargetM = Math.max(2, Math.round(Number(ganjilMeetings || 18)));
        const genapTargetM = Math.max(2, Math.round(Number(genapMeetings || 16)));
        const ganjilTargetJp = Math.max(ganjilTargetM, Math.round(Number(ganjilJP || ganjilTargetM * 2)));
        const genapTargetJp = Math.max(genapTargetM, Math.round(Number(genapJP || genapTargetM * 2)));

        const officialElements = grounding.nationalCp.matched ? grounding.nationalCp.elements : [];
        const proportionalPlan = computeProportionalProtaGuidance({
          ganjilJP: ganjilTargetJp,
          genapJP: genapTargetJp,
          ganjilMeetings: ganjilTargetM,
          genapMeetings: genapTargetM,
          officialElementsCount: officialElements.length,
        });
        const mandatoryElementsRule =
          officialElements.length > 0
            ? `2. WAJIB CAKUPAN 100% ELEMEN CP RESMI: Gabungan Bab Semester Ganjil + Semester Genap HARUS mencakup SEMUA ${officialElements.length} elemen resmi berikut tanpa terkecuali (${officialElements.map((el, i) => `${i + 1}. "${el}"`).join(', ')}). Setiap elemen WAJIB terwakili minimal 1 Bab dan field "cpElement" WAJIB menggunakan nama persis dari daftar tersebut.
3. KEPATUHAN KETAT TEKS VERBATIM CP: Seluruh judul Bab dan Tujuan Pembelajaran (TP) HARUS diturunkan langsung dari Teks Verbatim CP Resmi di atas (dan/atau ATP Sekolah). DILARANG KERAS menyelipkan materi dari kurikulum lama (BSKAP 033/2022 atau K13) yang TIDAK tertulis pada Teks Verbatim CP Fase ${grounding.phaseInfo.phase} di atas, kecuali diminta secara eksplisit pada ATP Sekolah atau Catatan Guru.`
            : `2. Seluruh judul Bab dan Tujuan Pembelajaran (TP) WAJIB selaras dengan CP Fase ${grounding.phaseInfo.phase} & ATP Sekolah.
3. Hindari materi di luar lingkup Fase ${grounding.phaseInfo.phase} kecuali diminta pada ATP Sekolah atau Catatan Guru.`;

        const prompt = `Anda adalah ahli perancangan kurikulum pendidikan Indonesia yang ketat mengikuti regulasi resmi.

${grounding.groundingPromptText}

TUGAS:
Buatkan ROADMAP PROTA (Program Tahunan — 1 Tahun Ajaran Penuh: Semester Ganjil + Semester Genap) yang otomatis diturunkan ke PROMES berbasis JUMLAH PERTEMUAN RIIL untuk:
- Mata Pelajaran: ${String(subject).slice(0, 100)}
- Kelas: ${String(className || '-').slice(0, 50)} (Fase ${grounding.phaseInfo.phase})
- Tahun Ajaran: ${String(academicYearName || 'Aktif').slice(0, 40)}
- Pola Jadwal Riil di Sekolah: ${String(schedulePatternLabel || 'Sesuai jadwal').slice(0, 100)}
- KUOTA PERTEMUAN RIIL SEMESTER GANJIL (setelah dipotong libur & ujian kalender): TEPAT ${ganjilTargetM} Pertemuan (total ${ganjilTargetJp} JP — ${proportionalPlan.ganjilSharePercent}% dari beban tahunan)
- KUOTA PERTEMUAN RIIL SEMESTER GENAP (setelah dipotong libur & ujian kalender): TEPAT ${genapTargetM} Pertemuan (total ${genapTargetJp} JP — ${proportionalPlan.genapSharePercent}% dari beban tahunan)
${notes ? `- Catatan/Fokus Tambahan Guru: ${String(notes).slice(0, 300)}` : ''}

ATURAN KETAT (WAJIB DIPATUHI):
1. ${proportionalPlan.promptDirective} DILARANG mengulang Bab yang sama antara Ganjil dan Genap!
${mandatoryElementsRule}
4. Setiap Bab WAJIB dipecah menjadi 1 sampai 3 Tujuan Pembelajaran (TP) operasional yang mendukung Pembelajaran Mendalam (Memahami, Mengaplikasi, Merefleksi).
5. Setiap TP WAJIB memiliki alokasi "meetings" berupa BILANGAN BULAT jumlah pertemuan tatap muka (minimal 1 pertemuan, misal 2 atau 3 pertemuan) — BUKAN angka JP pecahan.
6. Sertakan ruang/TP untuk Asesmen Sumatif Lingkup Materi atau Proyek Kokurikuler bila relevan.
7. JUMLAH total seluruh "meetings" pada array "ganjil" HARUS TEPAT ${ganjilTargetM}, dan total seluruh "meetings" pada array "genap" HARUS TEPAT ${genapTargetM}.

${protaPpaRulesBlock}

8. Kembalikan HANYA JSON object murni tanpa teks pembuka/penutup dan tanpa markdown \`\`\`json.
Format wajib:
{
  "ganjil": [
    {
      "title": "Bab 1: ...",
      "cpElement": "${officialElements[0] || `${standardTerm} terkait`}",
      "tps": [
        { "code": "TP 1.1", "description": "Peserta didik mampu ...", "meetings": 2 },
        { "code": "TP 1.2", "description": "Peserta didik mampu ...", "meetings": 3 }
      ]
    }
  ],
  "genap": [
    {
      "title": "Bab 4: ...",
      "cpElement": "${officialElements[officialElements.length - 1] || `${standardTerm} terkait`}",
      "tps": [
        { "code": "TP 4.1", "description": "Peserta didik mampu ...", "meetings": 3 }
      ]
    }
  ]
}`;

        const aiRes = await callTenantAI(req, {
          tenantId: tenantCtx.tenantId,
          feature: 'teacher_suggest_promes',
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
          config: {
            responseMimeType: 'application/json',
            temperature: 0.25,
          },
          fallbackErrorMessage: 'Gagal menyusun roadmap Prota 1 Tahun dengan AI.',
        });

        if (!aiRes.ok) {
          return res.status(aiRes.status || 500).json({ success: false, code: aiRes.code, error: aiRes.error });
        }

        const raw = String(aiRes.response?.text || '{}').replace(/```json/gi, '').replace(/```/g, '').trim();
        let parsed: any;
        try {
          parsed = JSON.parse(raw);
        } catch {
          return res.status(500).json({ success: false, error: 'Format jawaban AI tidak valid. Silakan coba lagi.' });
        }

        const ganjilChapters = deepSanitizeScienceObject(
          normalizeSemesterChapters(parsed?.ganjil || [], ganjilTargetM, 'ganjil', 1)
        );
        const genapChapters = deepSanitizeScienceObject(
          normalizeSemesterChapters(
            parsed?.genap || [],
            genapTargetM,
            'genap',
            ganjilChapters.length + 1
          )
        );

        if (ganjilChapters.length === 0 && genapChapters.length === 0) {
          return res.status(500).json({ success: false, error: 'AI tidak menghasilkan daftar Bab & TP. Coba ulangi.' });
        }

        const cpCoverage = evaluateCpElementCoverage(
          grounding.nationalCp.matched ? grounding.nationalCp.elements : [],
          [...ganjilChapters, ...genapChapters]
        );

        return res.json({
          success: true,
          scope: 'annual',
          ganjil: ganjilChapters,
          genap: genapChapters,
          model: aiRes.model,
          keySource: aiRes.keySource,
          grounding: grounding.groundingMeta,
          cpElements: grounding.nationalCp.elements,
          cpCoverage,
          proportionalPlan: {
            ganjilSharePercent: proportionalPlan.ganjilSharePercent,
            genapSharePercent: proportionalPlan.genapSharePercent,
            balanceMode: proportionalPlan.balanceMode,
            ganjilBabRange: `${proportionalPlan.ganjilBabMin}-${proportionalPlan.ganjilBabMax}`,
            genapBabRange: `${proportionalPlan.genapBabMin}-${proportionalPlan.genapBabMax}`,
          },
        });
      }

      // Legacy single-semester mode (kept 100% backward-compatible)
      const targetMeetings = Math.max(1, Math.round(Number(effectiveMeetings || effectiveWeeks || 18)));
      const prompt = `Anda adalah ahli perancangan kurikulum pendidikan Indonesia yang ketat mengikuti regulasi resmi.

${grounding.groundingPromptText}

TUGAS:
Buatkan rancangan distribusi Bab / Materi Pembelajaran (Program Semester / Promes) yang terstruktur untuk:
- Mata Pelajaran: ${String(subject).slice(0, 100)}
- Kelas: ${String(className || '-').slice(0, 50)} (Fase ${grounding.phaseInfo.phase})
- Semester: ${String(semesterName || 'Aktif').slice(0, 40)}
- Minggu Efektif Aktual: ${Number(effectiveWeeks || 18)} minggu (${targetMeetings} Pertemuan)
- TOTAL ALOKASI JP WAJIB TEPAT: ${totalJP} JP
${notes ? `- Catatan/Fokus Tambahan Guru: ${String(notes).slice(0, 300)}` : ''}

ATURAN KETAT:
1. Buat 4 sampai 6 bab/materi sesuai CP BSKAP 046/H/KR/2025 / ATP Sekolah.
2. JUMLAH total seluruh "targetJP" HARUS SAMA PERSIS dengan ${totalJP}.
3. Sertakan field "cpElement" dan "tp" (Tujuan Pembelajaran operasional).

${protaPpaRulesBlock}

4. Kembalikan HANYA JSON array murni tanpa markdown.
Format:
[{"title": "Bab 1: ...", "targetJP": 8, "cpElement": "...", "tp": "Peserta didik mampu ..."}]`;

      const aiRes = await callTenantAI(req, {
        tenantId: tenantCtx.tenantId,
        feature: 'teacher_suggest_promes',
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        config: {
          responseMimeType: 'application/json',
          temperature: 0.25,
        },
        fallbackErrorMessage: 'Gagal menyusun rekomendasi Prota/Promes dengan AI.',
      });

      if (!aiRes.ok) {
        return res.status(aiRes.status || 500).json({ success: false, code: aiRes.code, error: aiRes.error });
      }

      const raw = String(aiRes.response?.text || '[]').replace(/```json/gi, '').replace(/```/g, '').trim();
      let parsed: any;
      try {
        parsed = JSON.parse(raw);
      } catch {
        return res.status(500).json({ success: false, error: 'Format jawaban AI tidak valid. Silakan coba lagi.' });
      }

      const list = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.materials) ? parsed.materials : [];
      const cleaned = deepSanitizeScienceObject(
        list
          .filter((m: any) => m && m.title && Number(m.targetJP) > 0)
          .map((m: any, idx: number) => ({
            id: `ai_mat_${Date.now()}_${idx}`,
            title: String(m.title).trim().slice(0, 180),
            targetJP: Math.max(1, Math.round(Number(m.targetJP))),
            cpElement: m.cpElement ? String(m.cpElement).trim().slice(0, 120) : undefined,
            tp: m.tp ? String(m.tp).trim().slice(0, 420) : undefined,
          }))
      );

      if (cleaned.length === 0) {
        return res.status(500).json({ success: false, error: 'AI tidak menghasilkan daftar materi. Coba ulangi.' });
      }

      const currentSum = cleaned.reduce((s: number, m: any) => s + m.targetJP, 0);
      const diff = totalJP - currentSum;
      if (diff !== 0) {
        const last = cleaned[cleaned.length - 1];
        if (last.targetJP + diff >= 1) {
          last.targetJP += diff;
        } else {
          const largest = [...cleaned].sort((a, b) => b.targetJP - a.targetJP)[0];
          largest.targetJP = Math.max(1, largest.targetJP + diff);
        }
      }

      return res.json({
        success: true,
        scope: 'semester',
        materials: cleaned,
        model: aiRes.model,
        keySource: aiRes.keySource,
        grounding: grounding.groundingMeta,
        cpElements: grounding.nationalCp.elements,
      });
    } catch (err) {
      console.error('[ai/teacher/suggest-promes] Error:', err);
      return res.status(500).json({ success: false, error: 'Terjadi kesalahan saat menyusun rekomendasi Promes.' });
    }
  });

  /**
   * 2. Draft Teaching Document (RPP / Modul Ajar, LKPD, or Materi Ringkas)
   *    Grounded in Permendikbudristek 16/2022 + CP BSKAP 2024 + School KOSP/ATP + optional linked Promes chapter.
   */
  router.post('/draft-document', async (req: Request, res: Response) => {
    try {
      const {
        tenantId,
        jenis,
        subject,
        className,
        topic,
        pertemuan,
        durationMinutes,
        linkedPromesTitle,
        linkedPromesJP,
      } = req.body || {};
      if (!subject || !topic) {
        return res.status(400).json({ success: false, error: 'Mata pelajaran dan topik/judul wajib diisi.' });
      }

      const tenantCtx = await resolveAuthenticatedTenant(req, tenantId);
      if (!tenantCtx.ok || !tenantCtx.tenantId) {
        return res.status(tenantCtx.status || 401).json({
          success: false,
          code: tenantCtx.code,
          error: tenantCtx.error,
        });
      }

      const grounding = await buildCurriculumGroundingBlock({
        tenantId: tenantCtx.tenantId,
        subject: String(subject),
        className: String(className || ''),
      });

      const docType = String(jenis || 'RPP');
      const isK13 = grounding.schoolKb.curriculumFramework === 'K13';
      const defaultDuration = Number(durationMinutes) || grounding.phaseInfo.jpMinutes * 2;
      const promesContext = linkedPromesTitle
        ? `- Terhubung dengan Bab Prota/Promes Guru: "${String(linkedPromesTitle).slice(0, 180)}" (Total alokasi bab: ${Number(linkedPromesJP || 0)} JP)`
        : '';

      let specificInstructions = '';
      if (docType === 'LKPD') {
        specificInstructions = `Susun Lembar Kerja Peserta Didik (LKPD) siap cetak yang memuat:
1. Identitas LKPD (Satuan Pendidikan, Mapel, Kelas/Fase ${grounding.phaseInfo.phase}, Topik, Pertemuan ke-${pertemuan || 1})
2. Tujuan Pembelajaran (diturunkan dari ${isK13 ? 'KD' : 'CP Fase ' + grounding.phaseInfo.phase})
3. Petunjuk Pengerjaan Siswa
4. Ringkasan Konsep Inti & Konteks Nyata (selaras karakter sekolah jika ada pada KOSP)
5. Aktivitas Eksplorasi / 5 Soal Latihan Bertingkat (LOTS ke HOTS: pilihan ganda & uraian singkat)
6. Rubrik Penilaian Singkat & Acuan ${isK13 ? 'KKM' : 'KKTP'} (${grounding.groundingMeta.kktp}) khusus untuk guru.`;
      } else if (docType === 'Materi') {
        specificInstructions = `Susun Bahan Ajar / Ringkasan Materi Pembelajaran siap bagikan ke siswa yang memuat:
1. Judul, Kelas/Fase ${grounding.phaseInfo.phase}, dan Tujuan Belajar
2. Peta Konsep & Penjelasan Inti (poin-poin sistematis, akurat secara ilmiah, mudah dipahami siswa sesuai jenjang ${grounding.schoolKb.schoolLevel})
3. Contoh Penerapan Nyata di Kehidupan Sehari-hari
4. 3 Pertanyaan Pemantik Diskusi Kelas & Latihan Refleksi Singkat.`;
      } else {
        const activeRegForModul = await ensureActiveRegulationLoaded();
        const wajibRules = activeRegForModul.mandatoryModulAjarRules.map((r, i) => `${i + 1}. ${r}`).join('\n');
        specificInstructions = isK13
          ? `Susun RPP (Rencana Pelaksanaan Pembelajaran) Kurikulum 2013 yang lengkap dan praktis, memuat:
1. Identitas RPP (Mapel, Kelas ${className || '-'}, Pertemuan ke-${pertemuan || 1}, Alokasi ${defaultDuration} menit)
2. Kompetensi Inti (KI), Kompetensi Dasar (KD), dan Indikator Pencapaian Kompetensi (IPK)
3. Tujuan Pembelajaran & Penguatan Pendidikan Karakter (PPK)
4. Langkah Pembelajaran (Pendahuluan, Kegiatan Inti Saintifik 5M, Penutup)
5. Penilaian (Sikap, Pengetahuan, Keterampilan), KKM (${grounding.groundingMeta.kktp}), serta Remedial & Pengayaan.`
          : `Susun Perencanaan Pembelajaran Mendalam (Deep Learning) / Modul Ajar Kurikulum Merdeka (Permendikdasmen No. 13 Tahun 2025, BSKAP No. 046/H/KR/2025, & Permendikbudristek No. 16 Tahun 2022) yang WAJIB memuat seluruh komponen berikut secara lengkap dan siap pakai:
${wajibRules}
Detail tambahan: Pertemuan ke-${pertemuan || 1}, Alokasi Waktu ${defaultDuration} menit (${Math.max(1, Math.round(defaultDuration / grounding.phaseInfo.jpMinutes))} JP × ${grounding.phaseInfo.jpMinutes} menit), KKTP acuan ${grounding.groundingMeta.kktp}. Pastikan kegiatan inti menerapkan prinsip Berkesadaran, Bermakna, dan Menggembirakan melalui tahapan Memahami → Mengaplikasi → Merefleksi serta menautkan 2–3 Dimensi Profil Lulusan yang paling relevan.`;
      }

      const prompt = `Anda adalah asisten perancang perangkat ajar profesional di Indonesia.

${grounding.groundingPromptText}

PERMINTAAN DOKUMEN GURU:
- Jenis Dokumen: ${docType}
- Mata Pelajaran: ${String(subject).slice(0, 100)}
- Kelas: ${String(className || '-').slice(0, 40)} (Fase ${grounding.phaseInfo.phase})
- Topik / Judul: ${String(topic).slice(0, 180)}
${promesContext}

INSTRUKSI STRUKTUR WAJIB:
${specificInstructions}

${INDONESIAN_EYD_GRAMMAR_RULE}${buildScienceNotationRule(String(subject))}

Gunakan Bahasa Indonesia baku sesuai EYD V yang rapi, terstruktur, akurat secara ilmiah sesuai jenjang ${grounding.schoolKb.schoolLevel}, dan langsung siap dipakai guru di kelas.`;

      const aiRes = await callTenantAI(req, {
        tenantId: tenantCtx.tenantId,
        feature: 'teacher_draft_document',
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        config: { temperature: 0.35 },
        fallbackErrorMessage: 'Gagal membuat draft perangkat pembelajaran dengan AI.',
      });

      if (!aiRes.ok) {
        return res.status(aiRes.status || 500).json({ success: false, code: aiRes.code, error: aiRes.error });
      }

      return res.json({
        success: true,
        draft: sanitizeScienceText(String(aiRes.response?.text || '').trim()),
        model: aiRes.model,
        keySource: aiRes.keySource,
        grounding: grounding.groundingMeta,
      });
    } catch (err) {
      console.error('[ai/teacher/draft-document] Error:', err);
      return res.status(500).json({ success: false, error: 'Terjadi kesalahan saat menyusun draft dokumen.' });
    }
  });

  const buildRppContextFromBody = async (req: Request, body: any) => {
    const {
      tenantId,
      subject,
      className,
      topic,
      pertemuan,
      pertemuanAkhir,
      jpCount,
      semester,
      academicYear,
      format,
      pedagogicalStyle,
      pedagogicalModel,
      classroomMode,
      differentiationMode,
      selectedTp,
      selectedTps,
      linkedPromesTitle,
      linkedPromesJP,
      linkedPromesCpElement,
      teacherNotes,
      teacherNameOverride,
      pedagogicalInnovation,
    } = body || {};

    if (!subject || !topic) {
      return {
        ok: false as const,
        status: 400,
        error: 'Mata pelajaran dan topik/materi pokok wajib diisi.',
      };
    }

    // Procedural Guardrail: when teacher chooses to innovate (inject or standalone),
    // concrete learning steps / instructional design MUST be provided!
    const innovationCheck = validateRppInnovation(pedagogicalInnovation);
    if (!innovationCheck.valid) {
      return {
        ok: false as const,
        status: 400,
        code: 'INNOVATION_DESIGN_REQUIRED',
        error:
          innovationCheck.error ||
          'Langkah / desain pembelajaran inovasi guru wajib diisi sebelum menyusun RPP.',
      };
    }

    const tenantCtx = await resolveAuthenticatedTenant(req, tenantId);
    if (!tenantCtx.ok || !tenantCtx.tenantId) {
      return {
        ok: false as const,
        status: tenantCtx.status || 401,
        code: tenantCtx.code,
        error: tenantCtx.error,
      };
    }

    const grounding = await buildCurriculumGroundingBlock({
      tenantId: tenantCtx.tenantId,
      subject: String(subject),
      className: String(className || ''),
    });

    const verbatimCp = findNationalCpReference(String(subject), grounding.phaseInfo.phase);
    const verbatimCpText = selectRelevantVerbatimCpText(
      verbatimCp,
      linkedPromesCpElement ? String(linkedPromesCpElement).trim().slice(0, 120) : undefined,
      String(topic || '').trim().slice(0, 200)
    );

    let schoolName = 'Satuan Pendidikan';
    let principalName = 'Kepala Sekolah';
    let teacherName = String(teacherNameOverride || tenantCtx.user?.displayName || 'Guru Mata Pelajaran');

    try {
      const pool = getDbPool();
      const [profRows] = await pool.query<RowDataPacket[]>(
        `SELECT data FROM app_documents WHERE collection_path = 'school_profiles' AND doc_id = ? LIMIT 1`,
        [tenantCtx.tenantId]
      );
      const [tenantRows] = await pool.query<RowDataPacket[]>(
        `SELECT data FROM app_documents WHERE collection_path = 'tenants' AND doc_id = ? LIMIT 1`,
        [tenantCtx.tenantId]
      );
      const prof = profRows.length > 0 ? JSON.parse(profRows[0].data) : {};
      const ten = tenantRows.length > 0 ? JSON.parse(tenantRows[0].data) : {};
      schoolName = String(prof.schoolName || prof.name || ten.name || schoolName);
      principalName = String(prof.principalName || prof.headmasterName || principalName);

      if (!teacherNameOverride && tenantCtx.user?.uid) {
        const [uRows] = await pool.query<RowDataPacket[]>(
          `SELECT data FROM app_documents WHERE collection_path = 'users' AND doc_id = ? LIMIT 1`,
          [tenantCtx.user.uid]
        );
        if (uRows.length > 0) {
          const u = JSON.parse(uRows[0].data);
          teacherName = String(u.name || u.displayName || teacherName);
        }
      }
    } catch {
      // fallback defaults
    }

    const safeFormat: RppFormatMode = format === 'rpp_ringkas' ? 'rpp_ringkas' : 'rpm_deep_learning';
    const safeStyle: PedagogicalStyleId =
      pedagogicalStyle === 'ppa_standard' ? 'ppa_standard' : 'gasing_bbl_dl';
    const validModels: PedagogicalModelId[] = [
      'pbl',
      'pjbl',
      'discovery',
      'praktikum',
      'kolaboratif',
      'ctl_stem',
      'game_based',
      'genre_based',
    ];
    const safeModel: PedagogicalModelId = validModels.includes(pedagogicalModel) ? pedagogicalModel : 'pbl';
    const validFacilities: ClassroomFacilityMode[] = ['offline_papan', 'proyektor_digital', 'lab_praktik'];
    const safeFacility: ClassroomFacilityMode = validFacilities.includes(classroomMode)
      ? classroomMode
      : 'proyektor_digital';
    const safeDiff: DifferentiationMode =
      differentiationMode === 'reguler' ? 'reguler' : 'heterogen_3_level';

    const safeJpCount = Math.max(1, Math.min(8, Math.round(Number(jpCount) || 2)));
    const safePertemuan = Math.max(1, Math.round(Number(pertemuan) || 1));
    const safePertemuanAkhir = Math.min(
      safePertemuan + 5,
      Math.max(safePertemuan, Math.round(Number(pertemuanAkhir) || safePertemuan))
    );

    const promptInput = {
      groundingPromptText: grounding.groundingPromptText,
      verbatimCpText,
      schoolName,
      teacherName,
      principalName,
      subject: String(subject).trim().slice(0, 100),
      className: String(className || '-').trim().slice(0, 40),
      phase: grounding.phaseInfo.phase,
      semester: String(semester || 'Ganjil').trim().slice(0, 30),
      academicYear: String(academicYear || '2026/2027').trim().slice(0, 30),
      topic: String(topic).trim().slice(0, 200),
      pertemuan: safePertemuan,
      pertemuanAkhir: safePertemuanAkhir,
      jpCount: safeJpCount,
      jpMinutes: grounding.phaseInfo.jpMinutes,
      kktp: grounding.groundingMeta.kktp,
      format: safeFormat,
      pedagogicalStyle: safeStyle,
      pedagogicalModel: safeModel,
      classroomMode: safeFacility,
      differentiationMode: safeDiff,
      selectedTp: selectedTp ? String(selectedTp).trim().slice(0, 1500) : undefined,
      selectedTps: Array.isArray(selectedTps)
        ? selectedTps
            .map((t: any) => String(t || '').trim().slice(0, 450))
            .filter(Boolean)
            .slice(0, 8)
        : undefined,
      linkedPromesTitle: linkedPromesTitle ? String(linkedPromesTitle).trim().slice(0, 180) : undefined,
      linkedPromesJP: linkedPromesJP ? Number(linkedPromesJP) : undefined,
      linkedPromesCpElement: linkedPromesCpElement ? String(linkedPromesCpElement).trim().slice(0, 120) : undefined,
      teacherNotes: teacherNotes ? String(teacherNotes).trim().slice(0, 500) : undefined,
      pedagogicalInnovation: innovationCheck.normalized,
    };

    return {
      ok: true as const,
      tenantId: tenantCtx.tenantId,
      promptInput,
      groundingMeta: {
        ...grounding.groundingMeta,
        verbatimCpMatched: verbatimCp.matched,
        verbatimCpCode: verbatimCp.code || null,
      },
    };
  };

  /**
   * 2b. Structured RPP Specialist Skill Engine (PPA Edisi Revisi Ke-3 Juli 2025 + Verbatim BSKAP 046/2025 + SOLO)
   *     Uses selective 1-subject 1-phase verbatim CP injection and deterministic minute-budget validation.
   */
  router.post('/generate-rpp-structured', async (req: Request, res: Response) => {
    try {
      const ctx = await buildRppContextFromBody(req, req.body);
      if (!ctx.ok) {
        return res.status(ctx.status).json({
          success: false,
          code: ctx.code,
          error: ctx.error,
        });
      }

      const prompt = buildRppSkillPrompt(ctx.promptInput);

      const aiRes = await callTenantAI(req, {
        tenantId: ctx.tenantId,
        feature: 'teacher_rpp_skill',
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        config: {
          responseMimeType: 'application/json',
          temperature: 0.32,
        },
        fallbackErrorMessage: 'Gagal menyusun RPP Pembelajaran Mendalam dengan AI.',
      });

      if (!aiRes.ok) {
        return res.status(aiRes.status || 500).json({ success: false, code: aiRes.code, error: aiRes.error });
      }

      const rawText = String(aiRes.response?.text || '').trim();
      const extracted = extractJsonObjectFromRawText(rawText);
      const parsed = extracted.ok ? extracted.data : {};

      const rpp = validateAndNormalizeStructuredRpp(parsed, ctx.promptInput);

      return res.json({
        success: true,
        rpp,
        model: aiRes.model,
        keySource: aiRes.keySource,
        grounding: ctx.groundingMeta,
      });
    } catch (err) {
      console.error('[ai/teacher/generate-rpp-structured] Error:', err);
      return res.status(500).json({
        success: false,
        error: 'Terjadi kesalahan saat menyusun Perencanaan Pembelajaran Mendalam.',
      });
    }
  });

  /**
   * 2b-hybrid. Mode Hybrid Gemini belajar.id — Prepare Grounded RPP Prompt (Rp 0 API quota)
   */
  router.post('/prepare-rpp-prompt', async (req: Request, res: Response) => {
    try {
      const ctx = await buildRppContextFromBody(req, req.body);
      if (!ctx.ok) {
        return res.status(ctx.status).json({
          success: false,
          code: ctx.code,
          error: ctx.error,
        });
      }
      const corePrompt = buildRppSkillPrompt(ctx.promptInput);
      const prompt = wrapPromptForExternalGeminiChat(corePrompt, 'RPP / Modul Ajar Pembelajaran Mendalam');
      return res.json({
        success: true,
        prompt,
        grounding: ctx.groundingMeta,
      });
    } catch (err) {
      console.error('[ai/teacher/prepare-rpp-prompt] Error:', err);
      return res.status(500).json({
        success: false,
        error: 'Gagal menyiapkan prompt RPP untuk Gemini belajar.id.',
      });
    }
  });

  /**
   * 2b-hybrid. Mode Hybrid Gemini belajar.id — Validate, Sanitize & Import RPP JSON
   */
  router.post('/import-rpp-json', async (req: Request, res: Response) => {
    try {
      const ctx = await buildRppContextFromBody(req, req.body);
      if (!ctx.ok) {
        return res.status(ctx.status).json({
          success: false,
          code: ctx.code,
          error: ctx.error,
        });
      }
      const extracted = extractJsonObjectFromRawText(String(req.body?.rawJsonText || ''));
      if (!extracted.ok) {
        return res.status(400).json({
          success: false,
          error: 'error' in extracted ? extracted.error : 'Format JSON RPP tidak valid.',
        });
      }
      const rpp = validateAndNormalizeStructuredRpp(extracted.data, ctx.promptInput);
      return res.json({
        success: true,
        rpp,
        model: 'Hybrid Gemini belajar.id',
        grounding: ctx.groundingMeta,
      });
    } catch (err) {
      console.error('[ai/teacher/import-rpp-json] Error:', err);
      return res.status(500).json({
        success: false,
        error: 'Gagal memproses JSON RPP dari Gemini belajar.id.',
      });
    }
  });

  /**
   * 2c. Synced LKPD Specialist Skill Engine (1-to-1 Paired with Structured RPP via STAGE_1..STAGE_5)
   *     Generates student-ready LKPD (without answer key) + Teacher Answer Key & 4-Level Rubric,
   *     enforcing EYD V Indonesian grammar and zero-error Math/Physics/Chemistry/Biology equations.
   */
  router.post('/generate-lkpd-synced', async (req: Request, res: Response) => {
    try {
      const { tenantId, rpp, teacherNotes } = req.body || {};

      if (!rpp || typeof rpp !== 'object' || !rpp.identitas?.mataPelajaran) {
        return res.status(400).json({
          success: false,
          error: 'Data RPP terstruktur wajib tersedia untuk menyusun LKPD tersinkron.',
        });
      }

      const tenantCtx = await resolveAuthenticatedTenant(req, tenantId);
      if (!tenantCtx.ok || !tenantCtx.tenantId) {
        return res.status(tenantCtx.status || 401).json({
          success: false,
          code: tenantCtx.code,
          error: tenantCtx.error,
        });
      }

      const typedRpp = rpp as StructuredRppDocument;
      const prompt = buildSyncedLkpdPrompt(
        typedRpp,
        teacherNotes ? String(teacherNotes).trim().slice(0, 500) : undefined
      );

      const aiRes = await callTenantAI(req, {
        tenantId: tenantCtx.tenantId,
        feature: 'teacher_lkpd_synced',
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        config: {
          responseMimeType: 'application/json',
          temperature: 0.3,
        },
        fallbackErrorMessage: 'Gagal menyusun LKPD tersinkron dengan AI.',
      });

      if (!aiRes.ok) {
        return res.status(aiRes.status || 500).json({
          success: false,
          code: aiRes.code,
          error: aiRes.error,
        });
      }

      const rawText = String(aiRes.response?.text || '').trim();
      const extracted = extractJsonObjectFromRawText(rawText);
      const parsed = extracted.ok ? extracted.data : {};

      const lkpd = validateAndNormalizeStructuredLkpd(parsed, typedRpp);

      return res.json({
        success: true,
        lkpd,
        model: aiRes.model,
        keySource: aiRes.keySource,
      });
    } catch (err) {
      console.error('[ai/teacher/generate-lkpd-synced] Error:', err);
      return res.status(500).json({
        success: false,
        error: 'Terjadi kesalahan saat menyusun LKPD tersinkron.',
      });
    }
  });

  /**
   * 2c-hybrid. Mode Hybrid Gemini belajar.id — Prepare Grounded Synced LKPD Prompt (Rp 0 API quota)
   */
  router.post('/prepare-lkpd-prompt', async (req: Request, res: Response) => {
    try {
      const { tenantId, rpp, teacherNotes } = req.body || {};
      if (!rpp || typeof rpp !== 'object' || !rpp.identitas?.mataPelajaran) {
        return res.status(400).json({
          success: false,
          error: 'Data RPP terstruktur wajib tersedia untuk menyiapkan prompt LKPD tersinkron.',
        });
      }
      const tenantCtx = await resolveAuthenticatedTenant(req, tenantId);
      if (!tenantCtx.ok || !tenantCtx.tenantId) {
        return res.status(tenantCtx.status || 401).json({
          success: false,
          code: tenantCtx.code,
          error: tenantCtx.error,
        });
      }
      const typedRpp = rpp as StructuredRppDocument;
      const corePrompt = buildSyncedLkpdPrompt(
        typedRpp,
        teacherNotes ? String(teacherNotes).trim().slice(0, 500) : undefined
      );
      const prompt = wrapPromptForExternalGeminiChat(corePrompt, 'LKPD Tersinkron (Standar Penerbit + SVG)');
      return res.json({
        success: true,
        prompt,
      });
    } catch (err) {
      console.error('[ai/teacher/prepare-lkpd-prompt] Error:', err);
      return res.status(500).json({
        success: false,
        error: 'Gagal menyiapkan prompt LKPD untuk Gemini belajar.id.',
      });
    }
  });

  /**
   * 2c-hybrid. Mode Hybrid Gemini belajar.id — Validate, Sanitize & Import Synced LKPD JSON
   */
  router.post('/import-lkpd-json', async (req: Request, res: Response) => {
    try {
      const { tenantId, rpp, rawJsonText } = req.body || {};
      if (!rpp || typeof rpp !== 'object' || !rpp.identitas?.mataPelajaran) {
        return res.status(400).json({
          success: false,
          error: 'Data RPP terstruktur wajib tersedia untuk mengimpor LKPD tersinkron.',
        });
      }
      const tenantCtx = await resolveAuthenticatedTenant(req, tenantId);
      if (!tenantCtx.ok || !tenantCtx.tenantId) {
        return res.status(tenantCtx.status || 401).json({
          success: false,
          code: tenantCtx.code,
          error: tenantCtx.error,
        });
      }
      const extracted = extractJsonObjectFromRawText(String(req.body?.rawJsonText || ''));
      if (!extracted.ok) {
        return res.status(400).json({
          success: false,
          error: 'error' in extracted ? extracted.error : 'Format JSON LKPD tidak valid.',
        });
      }
      const typedRpp = rpp as StructuredRppDocument;
      const lkpd = validateAndNormalizeStructuredLkpd(extracted.data, typedRpp);
      return res.json({
        success: true,
        lkpd,
        model: 'Hybrid Gemini belajar.id',
      });
    } catch (err) {
      console.error('[ai/teacher/import-lkpd-json] Error:', err);
      return res.status(500).json({
        success: false,
        error: 'Gagal memproses JSON LKPD dari Gemini belajar.id.',
      });
    }
  });

  /**
   * 3. Draft Polite, Evidence-Backed Student Note or Homeroom E-Raport Description
   *    Pulls 3 real MySQL sources (academic_grades + attendance_logs + student_cases)
   *    and enforces Panduan Asesmen BSKAP 2024 + deterministic anti-labeling Tone Guard.
   */
  router.post('/draft-student-note', async (req: Request, res: Response) => {
    try {
      const {
        tenantId,
        mode,
        studentId,
        studentName,
        className,
        category,
        bulletPoints,
        overallAvg,
        subjectBreakdown,
      } = req.body || {};
      if (!studentName) {
        return res.status(400).json({ success: false, error: 'Nama siswa wajib diisi.' });
      }

      const tenantCtx = await resolveAuthenticatedTenant(req, tenantId);
      if (!tenantCtx.ok || !tenantCtx.tenantId) {
        return res.status(tenantCtx.status || 401).json({
          success: false,
          code: tenantCtx.code,
          error: tenantCtx.error,
        });
      }

      const [schoolKb, evidence] = await Promise.all([
        getSchoolCurriculumKB(tenantCtx.tenantId),
        aggregateRealStudentEvidence({
          tenantId: tenantCtx.tenantId,
          studentId: studentId ? String(studentId) : undefined,
          studentName: String(studentName),
          className: className ? String(className) : undefined,
        }),
      ]);

      // Merge DB grades with client fallback breakdown if DB hasn't been synced yet
      const effectiveSubjects =
        evidence.grades.subjects.length > 0
          ? evidence.grades.subjects
          : Array.isArray(subjectBreakdown)
            ? subjectBreakdown.map((s: any) => ({
                subject: String(s.subject || 'Mapel'),
                avg: Number(s.avg || 0),
                count: Number(s.count || 1),
              }))
            : [];

      const effectiveOverallAvg =
        evidence.grades.overallAvg !== null
          ? evidence.grades.overallAvg
          : overallAvg !== undefined && overallAvg !== null && overallAvg !== ''
            ? Number(overallAvg)
            : null;

      const sortedSubjects = [...effectiveSubjects].sort((a, b) => b.avg - a.avg);
      const highestSubject =
        evidence.grades.highestSubject ||
        (sortedSubjects[0] ? `${sortedSubjects[0].subject} (${sortedSubjects[0].avg})` : undefined);
      const lowestSubject =
        evidence.grades.lowestSubject ||
        (sortedSubjects.length > 1
          ? `${sortedSubjects[sortedSubjects.length - 1].subject} (${sortedSubjects[sortedSubjects.length - 1].avg})`
          : undefined);

      const att = evidence.attendance;
      const attendanceLine =
        att.totalSessions > 0
          ? `Kehadiran ${att.attendancePercent}% dari ${att.totalSessions} sesi (Hadir: ${att.hadir}, Terlambat: ${att.terlambat}, Sakit: ${att.sakit}, Izin: ${att.izin}, Alfa: ${att.alfa})`
          : 'Belum ada log absensi tercatat pada periode ini';

      const gradesLine =
        effectiveSubjects.length > 0
          ? `Rata-rata keseluruhan: ${effectiveOverallAvg ?? '-'} (KKTP sekolah: ${schoolKb.defaultKktp}). Tertinggi: ${highestSubject || '-'}. Perlu penguatan: ${lowestSubject || '-'}. Rincian: ${effectiveSubjects
              .slice(0, 10)
              .map((s) => `${s.subject}=${s.avg}`)
              .join(', ')}`
          : 'Belum ada data nilai mapel yang tercatat';

      const notesLine =
        evidence.recentNotes.length > 0
          ? evidence.recentNotes
              .slice(0, 4)
              .map((n) => `[${n.category}] ${n.notes}`)
              .join(' | ')
          : 'Tidak ada catatan kasus sebelumnya';

      const activeRegForRaport = await ensureActiveRegulationLoaded();
      const assessmentRulesBlock = activeRegForRaport.mandatoryRaportRules.map((r, i) => `${i + 1}. ${r}`).join('\n');
      const isRaportMode = mode === 'raport';

      const prompt = isRaportMode
        ? `Anda adalah Wali Kelas yang santun, objektif, dan profesional di sekolah Indonesia (${schoolKb.schoolLevel}).
${schoolKb.visionMissionValues ? `Nilai/Visi Sekolah: ${schoolKb.visionMissionValues}\n` : ''}
ATURAN PEDAGOGIS WAJIB (Panduan Pembelajaran & Asesmen BSKAP 2024):
${assessmentRulesBlock}

DATA BUKTI NYATA SISWA DARI DATABASE SEKOLAH:
- Nama Siswa: ${String(studentName).slice(0, 100)}
- Kelas: ${String(className || '-').slice(0, 40)}
- Rekap Kehadiran Nyata: ${attendanceLine}
- Rekap Nilai Nyata: ${gradesLine}
- Catatan Guru / Wali Kelas Sebelumnya: ${notesLine}

TUGAS:
Susun 1 paragraf Catatan Wali Kelas untuk E-Raport Orang Tua (3–4 kalimat padat, hangat, dan spesifik merujuk data nyata di atas: apresiasi kelebihan/kehadiran/mapel unggul, lalu saran pendampingan belajar yang konstruktif untuk orang tua).
Kembalikan langsung teks paragrafnya saja tanpa pembuka atau tanda kutip.`
        : `Anda adalah Guru yang komunikatif, empatik, dan profesional di sekolah Indonesia (${schoolKb.schoolLevel}).
${schoolKb.visionMissionValues ? `Nilai/Visi Sekolah: ${schoolKb.visionMissionValues}\n` : ''}
ATURAN PEDAGOGIS WAJIB:
${assessmentRulesBlock}

KONTEKS BUKTI NYATA SISWA (DATABASE SEKOLAH):
- Nama Siswa: ${String(studentName).slice(0, 100)}
- Kelas: ${String(className || '-').slice(0, 40)}
- Kategori Catatan: ${String(category || 'Perkembangan Belajar').slice(0, 60)}
- Rekap Kehadiran: ${attendanceLine}
- Rekap Nilai: ${gradesLine}
- Poin Inti Guru Saat Ini: ${String(bulletPoints || 'Perkembangan belajar baik dan perlu terus didampingi di rumah.').slice(0, 500)}

TUGAS:
Rangkai poin guru di atas bersama konteks nyata siswa menjadi catatan khusus (2–3 kalimat jelas, santun, objektif, dan solutif untuk dibaca Orang Tua di Portal Wali Murid).
Kembalikan langsung teks catatannya saja tanpa pembuka atau tanda kutip.`;

      const aiRes = await callTenantAI(req, {
        tenantId: tenantCtx.tenantId,
        feature: 'teacher_draft_student_note',
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        config: { temperature: 0.4 },
        fallbackErrorMessage: 'Gagal merangkai catatan siswa dengan AI.',
      });

      if (!aiRes.ok) {
        return res.status(aiRes.status || 500).json({ success: false, code: aiRes.code, error: aiRes.error });
      }

      // Deterministic Post-AI Pedagogical Tone Guard
      const cleanText = sanitizePedagogicalTone(String(aiRes.response?.text || '').trim());

      return res.json({
        success: true,
        text: cleanText,
        model: aiRes.model,
        keySource: aiRes.keySource,
        evidenceSummary: {
          attendancePercent: att.attendancePercent,
          totalSessions: att.totalSessions,
          hadir: att.hadir,
          terlambat: att.terlambat,
          sakit: att.sakit,
          izin: att.izin,
          alfa: att.alfa,
          subjectCount: effectiveSubjects.length,
          overallAvg: effectiveOverallAvg,
          highestSubject,
          lowestSubject,
          notesCount: evidence.recentNotes.length,
          kktp: schoolKb.defaultKktp,
        },
      });
    } catch (err) {
      console.error('[ai/teacher/draft-student-note] Error:', err);
      return res.status(500).json({ success: false, error: 'Terjadi kesalahan saat merangkai catatan.' });
    }
  });

  // Helper: check caller's effective roles for reflection summary RBAC
  const loadCallerRoles = async (uid: string) => {
    const roles = new Set<string>();
    const pool = getDbPool();
    const [uRows] = await pool.query<RowDataPacket[]>(
      `SELECT data FROM app_documents WHERE collection_path = 'users' AND doc_id = ? LIMIT 1`,
      [uid]
    );
    if (uRows.length > 0) {
      try {
        const u = JSON.parse(uRows[0].data);
        if (u.role) roles.add(String(u.role));
        if (Array.isArray(u.additionalRoles)) {
          u.additionalRoles.forEach((r: any) => r && roles.add(String(r)));
        }
      } catch {
        // ignore
      }
    }
    // Enterprise Zero-Trust Separation of Duties:
    // ONLY explicit Kepala Sekolah (`admin` / `principal`) gets executive reflection access.
    const isPrincipalOrPlatform = roles.has('admin') || roles.has('principal');
    const isCurriculum = roles.has('curriculum');
    const isTeacher = roles.has('teacher') || isCurriculum || isPrincipalOrPlatform;
    return { roles, isPrincipalOrPlatform, isCurriculum, isTeacher };
  };

  /**
   * 4a. AI Qualitative Reflection Summarizer (Per Session — Default Active with Smart MySQL Cache)
   *     Follows all 6 Rules: Zero-Identity Input, Coaching Tone, Anti-Hallucination with Frequencies,
   *     Structured 3-Block EYD V Output, Flash-Lite + contentHash Cache, Graceful Deterministic Fallback.
   */
  router.post('/summarize-session-reflections', async (req: Request, res: Response) => {
    try {
      const { tenantId, attendanceLogId, forceRefresh } = req.body || {};
      const cleanLogId = String(attendanceLogId || '').trim();
      if (!cleanLogId) {
        return res.status(400).json({ success: false, error: 'ID sesi pertemuan wajib disertakan.' });
      }

      const tenantCtx = await resolveAuthenticatedTenant(req, tenantId);
      if (!tenantCtx.ok || !tenantCtx.tenantId || !tenantCtx.user) {
        return res.status(tenantCtx.status || 401).json({
          success: false,
          code: tenantCtx.code,
          error: tenantCtx.error,
        });
      }

      const callerRoles = await loadCallerRoles(tenantCtx.user.uid);
      if (!callerRoles.isTeacher) {
        return res.status(403).json({
          success: false,
          error: 'Akses ditolak (RBAC): Hanya Guru, Waka Kurikulum, atau Kepala Sekolah yang dapat membaca rangkuman kelas.',
        });
      }

      const pool = getDbPool();
      const [rows] = await pool.query<RowDataPacket[]>(
        `SELECT data FROM app_documents WHERE collection_path = 'lesson_reflections'`
      );
      const sessionRefs = rows
        .map((r) => {
          try {
            return JSON.parse(r.data);
          } catch {
            return null;
          }
        })
        .filter(
          (r) =>
            r &&
            String(r.attendanceLogId || '') === cleanLogId &&
            (!r.tenantId || r.tenantId === tenantCtx.tenantId)
        );

      if (sessionRefs.length === 0) {
        return res.json({ success: true, summary: null, cached: false });
      }

      // Strict ownership check for non-principal/non-curriculum teachers
      const ownerTeacherId = String(sessionRefs[0].teacherId || '');
      if (
        !callerRoles.isPrincipalOrPlatform &&
        !callerRoles.isCurriculum &&
        ownerTeacherId &&
        ownerTeacherId !== tenantCtx.user.uid
      ) {
        return res.status(403).json({
          success: false,
          error: 'Akses ditolak (RBAC): Anda hanya dapat merangkum refleksi pertemuan kelas yang Anda ampu.',
        });
      }

      const poolData = sanitizeAndShuffleQualitativePool(sessionRefs, `${tenantCtx.tenantId}:${cleanLogId}`);
      const cacheDocId = `${tenantCtx.tenantId}_sess_${cleanLogId}`.slice(0, 120);

      // Rule 5: Check smart MySQL cache by contentHash
      if (!forceRefresh) {
        const [cacheRows] = await pool.query<RowDataPacket[]>(
          `SELECT data FROM app_documents WHERE collection_path = 'reflection_ai_summaries' AND doc_id = ? LIMIT 1`,
          [cacheDocId]
        );
        if (cacheRows.length > 0) {
          try {
            const cached: QualitativeReflectionAiSummary = JSON.parse(cacheRows[0].data);
            if (cached?.contentHash === poolData.contentHash) {
              return res.json({ success: true, summary: cached, cached: true });
            }
          } catch {
            // ignore corrupted cache
          }
        }
      }

      // Rule 5/6: If < 2 meaningful notes, use deterministic summary directly (0 AI quota)
      if (poolData.totalMeaningfulNotes < 2) {
        const det = buildDeterministicFallbackSummary(poolData, 'session');
        return res.json({ success: true, summary: det, cached: false });
      }

      const avgSat = Math.round(
        sessionRefs.reduce((s, r) => s + computeSingleReflectionSatisfactionPercent(r), 0) /
          sessionRefs.length
      );
      const avgUnd = Math.round(
        sessionRefs.reduce((s, r) => s + understandingToPercent(Number(r.understanding || 3)), 0) /
          sessionRefs.length
      );
      const first = sessionRefs[0];
      const prompt = buildQualitativeReflectionSummaryPrompt(poolData, {
        scope: 'session',
        subjectLabel: String(first.subject || 'Mata Pelajaran'),
        classLabel: String(first.className || '-'),
        periodLabel: String(first.date || '-'),
        avgSatisfactionPercent: avgSat,
        avgUnderstandingPercent: avgUnd,
      });

      const aiRes = await callTenantAI(req, {
        tenantId: tenantCtx.tenantId,
        feature: 'teacher_reflection_summary',
        taskTier: 'standard',
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        config: {
          responseMimeType: 'application/json',
          temperature: 0.25,
        },
        fallbackErrorMessage: 'Gagal merangkum feedback kualitatif dengan AI.',
      });

      let summary: QualitativeReflectionAiSummary;
      if (aiRes.ok && aiRes.response?.text) {
        const extracted = extractJsonObjectFromRawText(String(aiRes.response.text));
        summary = extracted.ok
          ? validateAndNormalizeReflectionAiSummary(extracted.data, poolData, 'session', aiRes.model)
          : buildDeterministicFallbackSummary(poolData, 'session');
      } else {
        // Rule 6: Graceful deterministic fallback if API key missing or quota full
        summary = buildDeterministicFallbackSummary(poolData, 'session');
      }

      if (summary.source === 'ai') {
        const now = Date.now();
        await pool.query(
          `INSERT INTO app_documents (collection_path, doc_id, tenant_id, data, created_at, updated_at)
           VALUES ('reflection_ai_summaries', ?, ?, ?, ?, ?)
           ON DUPLICATE KEY UPDATE data = VALUES(data), updated_at = VALUES(updated_at)`,
          [cacheDocId, tenantCtx.tenantId, JSON.stringify({ ...summary, tenantId: tenantCtx.tenantId }), now, now]
        );
      }

      return res.json({ success: true, summary, cached: false });
    } catch (err) {
      console.error('[ai/teacher/summarize-session-reflections] Error:', err);
      return res.status(500).json({
        success: false,
        error: 'Terjadi kesalahan saat merangkum feedback refleksi sesi.',
      });
    }
  });

  /**
   * 4b. AI Monthly Qualitative Coaching Summary per Teacher (Principal / Curriculum / Own Teacher)
   */
  router.post('/summarize-monthly-teacher-reflections', async (req: Request, res: Response) => {
    try {
      const { tenantId, teacherId, teacherName, monthYm, forceRefresh } = req.body || {};
      const cleanTeacherId = String(teacherId || '').trim();
      const cleanTeacherName = String(teacherName || '').trim();
      const cleanMonth = String(monthYm || '').trim();
      if ((!cleanTeacherId && !cleanTeacherName) || !cleanMonth) {
        return res.status(400).json({ success: false, error: 'Identitas guru dan bulan (YYYY-MM) wajib diisi.' });
      }

      const tenantCtx = await resolveAuthenticatedTenant(req, tenantId);
      if (!tenantCtx.ok || !tenantCtx.tenantId || !tenantCtx.user) {
        return res.status(tenantCtx.status || 401).json({
          success: false,
          code: tenantCtx.code,
          error: tenantCtx.error,
        });
      }

      const callerRoles = await loadCallerRoles(tenantCtx.user.uid);
      const isOwnTeacher = cleanTeacherId && cleanTeacherId === tenantCtx.user.uid;
      if (!callerRoles.isPrincipalOrPlatform && !callerRoles.isCurriculum && !isOwnTeacher) {
        return res.status(403).json({
          success: false,
          error: 'Akses ditolak (RBAC): Rekap bulanan guru hanya dapat diakses Kepala Sekolah, Waka Kurikulum, atau guru yang bersangkutan.',
        });
      }

      const pool = getDbPool();
      const [rows] = await pool.query<RowDataPacket[]>(
        `SELECT data FROM app_documents WHERE collection_path = 'lesson_reflections'`
      );
      const monthRefs = rows
        .map((r) => {
          try {
            return JSON.parse(r.data);
          } catch {
            return null;
          }
        })
        .filter((r) => {
          if (!r) return false;
          if (r.tenantId && r.tenantId !== tenantCtx.tenantId) return false;
          if (!String(r.date || '').startsWith(cleanMonth)) return false;
          if (cleanTeacherId && String(r.teacherId || '') === cleanTeacherId) return true;
          if (
            cleanTeacherName &&
            String(r.teacherName || '').trim().toLowerCase() === cleanTeacherName.toLowerCase()
          ) {
            return true;
          }
          return false;
        });

      if (monthRefs.length === 0) {
        return res.json({ success: true, summary: null, cached: false });
      }

      const teacherSlug = (cleanTeacherId || cleanTeacherName).replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 48);
      const cacheDocId = `${tenantCtx.tenantId}_month_${teacherSlug}_${cleanMonth}`.slice(0, 120);
      const poolData = sanitizeAndShuffleQualitativePool(monthRefs, `${tenantCtx.tenantId}:${teacherSlug}:${cleanMonth}`);

      if (!forceRefresh) {
        const [cacheRows] = await pool.query<RowDataPacket[]>(
          `SELECT data FROM app_documents WHERE collection_path = 'reflection_ai_summaries' AND doc_id = ? LIMIT 1`,
          [cacheDocId]
        );
        if (cacheRows.length > 0) {
          try {
            const cached: QualitativeReflectionAiSummary = JSON.parse(cacheRows[0].data);
            if (cached?.contentHash === poolData.contentHash) {
              return res.json({ success: true, summary: cached, cached: true });
            }
          } catch {
            // ignore
          }
        }
      }

      if (poolData.totalMeaningfulNotes < 2) {
        const det = buildDeterministicFallbackSummary(poolData, 'monthly_principal');
        return res.json({ success: true, summary: det, cached: false });
      }

      const avgSat = Math.round(
        monthRefs.reduce((s, r) => s + computeSingleReflectionSatisfactionPercent(r), 0) / monthRefs.length
      );
      const avgUnd = Math.round(
        monthRefs.reduce((s, r) => s + understandingToPercent(Number(r.understanding || 3)), 0) / monthRefs.length
      );
      const subjects = Array.from(new Set(monthRefs.map((r) => String(r.subject || '')).filter(Boolean))).join(', ');
      const classes = Array.from(new Set(monthRefs.map((r) => String(r.className || '')).filter(Boolean))).join(', ');

      const prompt = buildQualitativeReflectionSummaryPrompt(poolData, {
        scope: 'monthly_principal',
        subjectLabel: subjects || 'Lintas Mapel',
        classLabel: classes || 'Lintas Kelas',
        periodLabel: `Bulan ${cleanMonth}`,
        avgSatisfactionPercent: avgSat,
        avgUnderstandingPercent: avgUnd,
      });

      const aiRes = await callTenantAI(req, {
        tenantId: tenantCtx.tenantId,
        feature: 'principal_reflection_monthly_summary',
        taskTier: 'standard',
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        config: {
          responseMimeType: 'application/json',
          temperature: 0.25,
        },
        fallbackErrorMessage: 'Gagal merangkum rekap bulanan feedback siswa dengan AI.',
      });

      let summary: QualitativeReflectionAiSummary;
      if (aiRes.ok && aiRes.response?.text) {
        const extracted = extractJsonObjectFromRawText(String(aiRes.response.text));
        summary = extracted.ok
          ? validateAndNormalizeReflectionAiSummary(extracted.data, poolData, 'monthly_principal', aiRes.model)
          : buildDeterministicFallbackSummary(poolData, 'monthly_principal');
      } else {
        summary = buildDeterministicFallbackSummary(poolData, 'monthly_principal');
      }

      if (summary.source === 'ai') {
        const now = Date.now();
        await pool.query(
          `INSERT INTO app_documents (collection_path, doc_id, tenant_id, data, created_at, updated_at)
           VALUES ('reflection_ai_summaries', ?, ?, ?, ?, ?)
           ON DUPLICATE KEY UPDATE data = VALUES(data), updated_at = VALUES(updated_at)`,
          [cacheDocId, tenantCtx.tenantId, JSON.stringify({ ...summary, tenantId: tenantCtx.tenantId }), now, now]
        );
      }

      return res.json({ success: true, summary, cached: false });
    } catch (err) {
      console.error('[ai/teacher/summarize-monthly-teacher-reflections] Error:', err);
      return res.status(500).json({
        success: false,
        error: 'Terjadi kesalahan saat merangkum feedback bulanan guru.',
      });
    }
  });

  return router;
}
