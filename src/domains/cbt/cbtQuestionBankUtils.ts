import type {
  CbtAnswerKey,
  CbtCognitiveLevel,
  CbtPackageEquivalenceReport,
  CbtQuestionBankItem,
  CbtQuestionContent,
  CbtQuestionType,
} from './cbtTypes';

export interface ParsedDraftQuestion {
  questionType: CbtQuestionType;
  cognitiveLevel: CbtCognitiveLevel;
  defaultWeight: number;
  content: CbtQuestionContent;
  answerKey: CbtAnswerKey;
}

/**
 * Generates a permanent human-readable item code, e.g. "MAT-E-0012".
 */
export function generateItemCode(params: {
  subject: string;
  phase?: string | null;
  sequence: number;
}): string {
  const subjLetters = String(params.subject || 'UMM')
    .toUpperCase()
    .replace(/[^A-Z]/g, '')
    .slice(0, 3)
    .padEnd(3, 'X');
  const phaseLetter = String(params.phase || 'E')
    .toUpperCase()
    .replace(/[^A-F]/g, '')
    .slice(0, 1) || 'E';
  const seq = String(Math.max(1, Math.floor(params.sequence || 1))).padStart(4, '0');
  return `${subjLetters}-${phaseLetter}-${seq}`;
}

/**
 * Checks whether a bank item should show a Cooldown warning (used recently within 180 days or marked COOLDOWN).
 */
export function isItemInCooldown(
  item: Pick<CbtQuestionBankItem, 'curationStatus' | 'usageCount' | 'lastUsedAt'>,
  nowMs = Date.now(),
  cooldownDays = 180
): boolean {
  if (item.curationStatus === 'COOLDOWN') return true;
  if ((item.usageCount || 0) > 0 && item.lastUsedAt) {
    const elapsedDays = (nowMs - Number(item.lastUsedAt)) / (24 * 60 * 60 * 1000);
    return elapsedDays <= cooldownDays;
  }
  return false;
}

/**
 * Parses fast tagged bulk text into 6 AKM question types:
 * [PG], [PGK], [BS], [JODOH], [ISIAN], [ESAI]
 *
 * Example:
 * [PG] [LEVEL: MOTS] [BOBOT: 2]
 * Berapakah hasil dari $\frac{1}{2} + \frac{1}{4}$?
 * A. $\frac{1}{2}$
 * B. $\frac{3}{4}$ *
 * C. 1
 * D. $\frac{5}{4}$
 * KUNCI: B
 * PEMBAHASAN: Samakan penyebut menjadi 4.
 */
export function parseTaggedBulkQuestions(rawText: string): ParsedDraftQuestion[] {
  const normalized = String(rawText || '').replace(/\r\n/g, '\n').trim();
  if (!normalized) return [];

  const tagStartRe = /^(?:\d+[\.\)]\s*)?\[(PG|PGK|BS|JODOH|MATCHING|ISIAN|SHORT|ESAI|ESSAY)\]/i;
  const lines = normalized.split('\n');
  const blocks: string[][] = [];
  let current: string[] = [];

  for (const line of lines) {
    if (tagStartRe.test(line.trim())) {
      if (current.length > 0) blocks.push(current);
      current = [line];
    } else {
      if (current.length === 0 && line.trim()) {
        current = [line];
      } else if (current.length > 0) {
        current.push(line);
      }
    }
  }
  if (current.length > 0) blocks.push(current);

  const results: ParsedDraftQuestion[] = [];

  for (const block of blocks) {
    const headerLine = block[0].trim();
    const typeMatch = headerLine.match(
      /\[(PG|PGK|BS|JODOH|MATCHING|ISIAN|SHORT|ESAI|ESSAY)\]/i
    );
    const rawTag = (typeMatch?.[1] || 'PG').toUpperCase();
    const questionType: CbtQuestionType =
      rawTag === 'PGK'
        ? 'pgk'
        : rawTag === 'BS'
          ? 'bs'
          : rawTag === 'JODOH' || rawTag === 'MATCHING'
            ? 'matching'
            : rawTag === 'ISIAN' || rawTag === 'SHORT'
              ? 'short'
              : rawTag === 'ESAI' || rawTag === 'ESSAY'
                ? 'essay'
                : 'pg';

    const levelMatch = headerLine.match(/\[LEVEL\s*:\s*(LOTS|MOTS|HOTS)\]/i);
    const cognitiveLevel: CbtCognitiveLevel = (levelMatch?.[1]?.toUpperCase() ||
      'MOTS') as CbtCognitiveLevel;

    const weightMatch = headerLine.match(/\[BOBOT\s*:\s*(\d+(?:[.,]\d+)?)\]/i);
    const defaultWeight = weightMatch
      ? Math.max(0.5, Number(weightMatch[1].replace(',', '.')))
      : questionType === 'essay'
        ? 10
        : 2;

    const restHeader = headerLine
      .replace(/^(?:\d+[\.\)]\s*)?/i, '')
      .replace(/\[(PG|PGK|BS|JODOH|MATCHING|ISIAN|SHORT|ESAI|ESSAY)\]/gi, '')
      .replace(/\[LEVEL\s*:\s*(LOTS|MOTS|HOTS)\]/gi, '')
      .replace(/\[BOBOT\s*:\s*\d+(?:[.,]\d+)?\]/gi, '')
      .trim();

    const bodyLines = [...(restHeader ? [restHeader] : []), ...block.slice(1)];

    let stimulusText = '';
    const promptLines: string[] = [];
    const options: Array<{ id: string; text: string }> = [];
    const starredOptions: string[] = [];
    const statements: Array<{ id: string; statement: string }> = [];
    const statementAnswers: Record<string, 'Benar' | 'Salah'> = {};
    const premises: Array<{ id: string; text: string }> = [];
    const responses: Array<{ id: string; text: string }> = [];
    const correctPairs: Record<string, string> = {};
    let explicitKunci = '';
    let explanation = '';
    let rubric = '';
    let inStimulus = false;

    for (const rawLine of bodyLines) {
      const line = rawLine.trim();
      if (!line) {
        if (inStimulus && stimulusText) stimulusText += '\n';
        continue;
      }

      if (/^\[STIMULUS\]/i.test(line)) {
        inStimulus = true;
        const after = line.replace(/^\[STIMULUS\]/i, '').trim();
        if (after) stimulusText += (stimulusText ? '\n' : '') + after;
        continue;
      }
      if (/^\[\/STIMULUS\]/i.test(line)) {
        inStimulus = false;
        continue;
      }
      if (inStimulus) {
        stimulusText += (stimulusText ? '\n' : '') + line;
        continue;
      }

      const kunciM = line.match(/^(?:KUNCI|JAWABAN)\s*[:=]\s*(.+)$/i);
      if (kunciM) {
        explicitKunci = kunciM[1].trim();
        continue;
      }
      const pembM = line.match(/^(?:PEMBAHASAN|PENJELASAN)\s*[:=]\s*(.+)$/i);
      if (pembM) {
        explanation = pembM[1].trim();
        continue;
      }
      const rubrikM = line.match(/^(?:RUBRIK|PEDOMAN)\s*[:=]\s*(.+)$/i);
      if (rubrikM) {
        rubric = rubrikM[1].trim();
        continue;
      }

      if (questionType === 'pg' || questionType === 'pgk') {
        const optM = line.match(/^([A-E])[\.\)]\s+(.+)$/i);
        if (optM) {
          const id = optM[1].toUpperCase();
          let text = optM[2].trim();
          if (/\s*(\*|\[BENAR\]|\(BENAR\))$/i.test(text)) {
            starredOptions.push(id);
            text = text.replace(/\s*(\*|\[BENAR\]|\(BENAR\))$/i, '').trim();
          }
          options.push({ id, text });
          continue;
        }
      }

      if (questionType === 'bs') {
        const bsM = line.match(/^(?:[-•*]|\d+[\.\)])\s*(.+?)\s*(?:\||->|=>|\[)\s*(BENAR|SALAH|SESUAI|TIDAK SESUAI)\]?$/i);
        if (bsM) {
          const stId = `S${statements.length + 1}`;
          statements.push({ id: stId, statement: bsM[1].trim() });
          const valRaw = bsM[2].toUpperCase();
          statementAnswers[stId] = valRaw === 'BENAR' || valRaw === 'SESUAI' ? 'Benar' : 'Salah';
          continue;
        }
      }

      if (questionType === 'matching') {
        const pairM = line.match(/^(?:[-•*]|\d+[\.\)])\s*(.+?)\s*(?:<->|->|=>|=|\|)\s*(.+)$/);
        if (pairM) {
          const pId = `P${premises.length + 1}`;
          const rId = `R${responses.length + 1}`;
          premises.push({ id: pId, text: pairM[1].trim() });
          responses.push({ id: rId, text: pairM[2].trim() });
          correctPairs[pId] = rId;
          continue;
        }
      }

      promptLines.push(line);
    }

    const questionText = promptLines.join('\n').trim();
    if (!questionText && options.length === 0 && statements.length === 0 && premises.length === 0) {
      continue;
    }

    const content: CbtQuestionContent = {
      ...(stimulusText ? { stimulusText: stimulusText.trim() } : {}),
      questionText: questionText || 'Perhatikan pernyataan berikut:',
      ...(explanation ? { explanation } : {}),
    };
    const answerKey: CbtAnswerKey = {};

    if (questionType === 'pg') {
      content.options = options;
      const keyLetter = (
        explicitKunci.match(/[A-E]/i)?.[0] ||
        starredOptions[0] ||
        options[0]?.id ||
        'A'
      ).toUpperCase();
      answerKey.correctOptionId = keyLetter;
    } else if (questionType === 'pgk') {
      content.options = options;
      const fromExplicit = explicitKunci
        .toUpperCase()
        .split(/[\s,;]+/)
        .map((s) => s.replace(/[^A-E]/g, ''))
        .filter((s) => s.length === 1);
      const merged = Array.from(
        new Set(fromExplicit.length > 0 ? fromExplicit : starredOptions)
      ).sort();
      answerKey.correctOptionIds = merged.length > 0 ? merged : ['A', 'B'];
    } else if (questionType === 'bs') {
      content.statements = statements;
      content.trueLabel = 'Benar';
      content.falseLabel = 'Salah';
      answerKey.statementAnswers = statementAnswers;
    } else if (questionType === 'matching') {
      content.premises = premises;
      content.responses = responses;
      answerKey.correctPairs = correctPairs;
    } else if (questionType === 'short') {
      const accepted = explicitKunci
        .split(/[|;,]/)
        .map((s) => s.trim())
        .filter(Boolean);
      answerKey.acceptedShortAnswers = accepted;
    } else if (questionType === 'essay') {
      answerKey.essaySampleAnswer = explicitKunci || explanation;
      answerKey.essayRubric = rubric || 'Nilai penuh jika langkah logis, konsep tepat, dan kesimpulan sesuai.';
    }

    results.push({
      questionType,
      cognitiveLevel,
      defaultWeight,
      content,
      answerKey,
    });
  }

  return results;
}

/**
 * Converts legacy `cbt-smadip` Word/PDF parsed Question objects into EduOS 6-type CBT draft items.
 */
export function convertSmadipParsedQuestions(rawQuestions: any[]): ParsedDraftQuestion[] {
  if (!Array.isArray(rawQuestions)) return [];
  return rawQuestions.map((q) => {
    const rawType = String(q?.type || 'pilihan_ganda');
    const questionType: CbtQuestionType =
      rawType === 'pilihan_ganda_kompleks'
        ? 'pgk'
        : rawType === 'benar_salah'
          ? 'bs'
          : rawType === 'menjodohkan'
            ? 'matching'
            : rawType === 'isian_singkat'
              ? 'short'
              : rawType === 'esai' || rawType === 'uraian'
                ? 'essay'
                : 'pg';

    const content: CbtQuestionContent = {
      stimulusTitle: q.stimulusTitle || undefined,
      stimulusText: q.stimulusText || undefined,
      stimulusImages: Array.isArray(q.stimulusImages) ? q.stimulusImages : undefined,
      stimulusSource: q.stimulusSource || undefined,
      stimulusTable: q.stimulusTable || undefined,
      stimulusHighlightBox: q.stimulusHighlightBox || undefined,
      questionText: String(q.questionText || '').trim(),
      questionImages: Array.isArray(q.questionImages) ? q.questionImages : undefined,
      instructionText: q.instructionText || undefined,
      explanation: q.explanation || undefined,
    };

    const answerKey: CbtAnswerKey = {};

    if (questionType === 'pg') {
      content.options = Array.isArray(q.options) ? q.options : [];
      answerKey.correctOptionId = String(q.correctOptionId || 'A').toUpperCase();
    } else if (questionType === 'pgk') {
      content.options = Array.isArray(q.options) ? q.options : [];
      answerKey.correctOptionIds = Array.isArray(q.correctOptionIds)
        ? q.correctOptionIds.map((x: any) => String(x).toUpperCase())
        : [];
    } else if (questionType === 'bs') {
      const stList = Array.isArray(q.statements) ? q.statements : [];
      content.statements = stList.map((s: any, idx: number) => ({
        id: String(s.id || `S${idx + 1}`),
        statement: String(s.statement || ''),
        images: Array.isArray(s.images) ? s.images : undefined,
      }));
      content.trueLabel = q.trueLabel || 'Benar';
      content.falseLabel = q.falseLabel || 'Salah';
      const ans: Record<string, 'Benar' | 'Salah'> = {};
      stList.forEach((s: any, idx: number) => {
        const id = String(s.id || `S${idx + 1}`);
        ans[id] = String(s.correctValue || 'Benar') === 'Salah' ? 'Salah' : 'Benar';
      });
      answerKey.statementAnswers = ans;
    } else if (questionType === 'matching') {
      content.premises = Array.isArray(q.premises) ? q.premises : [];
      content.responses = Array.isArray(q.responses) ? q.responses : [];
      answerKey.correctPairs = q.correctPairs && typeof q.correctPairs === 'object' ? q.correctPairs : {};
    } else if (questionType === 'short') {
      content.placeholder = q.placeholder || undefined;
      answerKey.acceptedShortAnswers = Array.isArray(q.correctShortAnswers)
        ? q.correctShortAnswers.map(String)
        : [];
    } else if (questionType === 'essay') {
      answerKey.essaySampleAnswer = String(q.explanation || '');
      answerKey.essayRubric = 'Penilaian berdasarkan ketepatan konsep dan langkah penyelesaian.';
    }

    return {
      questionType,
      cognitiveLevel: 'MOTS',
      defaultWeight: Number(q.points) > 0 ? Number(q.points) : questionType === 'essay' ? 10 : 2,
      content,
      answerKey,
    };
  });
}

/**
 * Zero-Token Equivalence Guard across Multi-Package Exam Sets (Paket A, Paket B, Paket C).
 * Verifies exact total weight parity, checks cognitive (LOTS/MOTS/HOTS) & TP balance,
 * and flags items currently in Cooldown.
 */
export function evaluatePackageEquivalence(
  packagesInput: Array<{
    packageId: string;
    packageCode: string;
    title: string;
    items: Array<{
      effectiveWeight: number;
      question: Pick<
        CbtQuestionBankItem,
        'cognitiveLevel' | 'tpId' | 'curationStatus' | 'usageCount' | 'lastUsedAt'
      >;
    }>;
  }>,
  nowMs = Date.now()
): CbtPackageEquivalenceReport {
  if (packagesInput.length === 0) {
    return { overallStatus: 'VALID', referenceWeight: 0, warnings: [], packages: [] };
  }

  const summaries = packagesInput.map((pkg) => {
    let totalWeight = 0;
    let lotsCount = 0;
    let motsCount = 0;
    let hotsCount = 0;
    let cooldownItemCount = 0;
    const tpSet = new Set<string>();

    for (const item of pkg.items) {
      totalWeight += Number(item.effectiveWeight || 0);
      if (item.question.cognitiveLevel === 'LOTS') lotsCount += 1;
      else if (item.question.cognitiveLevel === 'HOTS') hotsCount += 1;
      else motsCount += 1;
      if (item.question.tpId) tpSet.add(String(item.question.tpId));
      if (isItemInCooldown(item.question, nowMs)) cooldownItemCount += 1;
    }

    return {
      packageId: pkg.packageId,
      packageCode: pkg.packageCode,
      title: pkg.title,
      questionCount: pkg.items.length,
      totalWeight: Math.round(totalWeight * 100) / 100,
      weightMatchesReference: true,
      lotsCount,
      motsCount,
      hotsCount,
      tpCount: tpSet.size,
      cooldownItemCount,
    };
  });

  const referenceWeight = summaries[0].totalWeight;
  const warnings: string[] = [];
  let hasMismatch = false;

  for (const s of summaries) {
    const matches = Math.abs(s.totalWeight - referenceWeight) < 0.001;
    s.weightMatchesReference = matches;
    if (!matches) {
      hasMismatch = true;
      warnings.push(
        `${s.title} memiliki total bobot ${s.totalWeight} (berbeda dari acuan ${summaries[0].title}: ${referenceWeight}).`
      );
    }
    if (s.questionCount === 0) {
      hasMismatch = true;
      warnings.push(`${s.title} belum memiliki butir soal.`);
    }
    if (s.cooldownItemCount > 0) {
      warnings.push(
        `${s.title} memuat ${s.cooldownItemCount} soal berstatus Cooldown / pernah diujikan baru-baru ini.`
      );
    }
  }

  // Soft cognitive balance warning if HOTS spread differs by >= 2 across multi-packages
  if (summaries.length > 1) {
    const hotsCounts = summaries.map((s) => s.hotsCount);
    if (Math.max(...hotsCounts) - Math.min(...hotsCounts) >= 2) {
      warnings.push(
        `Komposisi soal HOTS antar-paket belum seimbang (${summaries.map((s) => `${s.packageCode}:${s.hotsCount}`).join(', ')}).`
      );
    }
  }

  return {
    overallStatus: hasMismatch ? 'MISMATCH' : 'VALID',
    referenceWeight,
    warnings,
    packages: summaries,
  };
}
