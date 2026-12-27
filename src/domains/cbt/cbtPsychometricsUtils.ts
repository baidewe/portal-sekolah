import type {
  CbtAnswerKey,
  CbtCognitiveLevel,
  CbtCurationStatus,
  CbtDifficultyLevel,
  CbtQuestionContent,
  CbtQuestionType,
  CbtStudentAnswerValue,
} from './cbtTypes';
import { normalizeDifficultyLevel } from './cbtQuestionBankUtils';

export interface PsychometricAttemptInput {
  attemptId: string;
  studentUid: string;
  studentName: string;
  className: string;
  participantNumber: string;
  packageId: string;
  packageCode: string;
  finalScore: number;
  answeredCount: number;
  totalQuestions: number;
  status: string;
  submittedAt: number | null;
  tabViolations: number;
}

export interface PsychometricAnswerInput {
  attemptId: string;
  questionId: string;
  answer: CbtStudentAnswerValue;
  isCorrect: boolean | null;
  pointsEarned: number | null;
  weight: number;
}

export interface PsychometricQuestionInput {
  id: string;
  itemCode: string;
  version: number;
  subject: string;
  classLevel: string;
  phase: string;
  questionType: CbtQuestionType;
  cognitiveLevel: CbtCognitiveLevel;
  difficultyLevel: CbtDifficultyLevel;
  defaultWeight: number;
  tpId?: string | null;
  tpText?: string | null;
  curationStatus: CbtCurationStatus;
  content: CbtQuestionContent;
  answerKey: CbtAnswerKey;
}

export interface CbtDistractorStat {
  optionId: string;
  textPreview: string;
  isKey: boolean;
  count: number;
  percentage: number;
  upperCount: number;
  lowerCount: number;
  flag: 'KEY' | 'OK' | 'DEAD_DISTRACTOR' | 'SUSPICIOUS_UPPER';
}

export interface CbtItemPsychometricRow {
  questionId: string;
  itemCode: string;
  version: number;
  questionType: CbtQuestionType;
  cognitiveLevel: CbtCognitiveLevel;
  teacherDifficulty: CbtDifficultyLevel;
  tpId: string | null;
  tpText: string | null;
  questionPreview: string;
  currentCurationStatus: CbtCurationStatus;
  attemptCount: number;
  difficultyP: number | null;
  empiricalDifficulty: CbtDifficultyLevel | null;
  calibrationVsTeacher:
    | 'MATCH'
    | 'EASIER_THAN_ESTIMATE'
    | 'HARDER_THAN_ESTIMATE'
    | 'INSUFFICIENT_DATA';
  discriminationD: number | null;
  discriminationClass: 'GOOD' | 'FAIR' | 'WEAK' | 'ANOMALY' | 'INSUFFICIENT_DATA';
  distractorStats: CbtDistractorStat[];
  deadDistractorCount: number;
  suspiciousDistractorCount: number;
  recommendedBadge: CbtCurationStatus;
  recommendationNote: string;
}

export interface CbtPackageFairnessRow {
  packageId: string;
  packageCode: string;
  participantCount: number;
  avgScore: number;
  minScore: number;
  maxScore: number;
  stdDev: number;
}

export interface CbtStudentTpMasteryItem {
  tpId: string | null;
  tpText: string;
  earnedPoints: number;
  maxPoints: number;
  percentage: number;
}

export interface CbtUnifiedScoreboardRow {
  attemptId: string;
  studentUid: string;
  studentName: string;
  className: string;
  participantNumber: string;
  packageCode: string;
  answeredCount: number;
  totalQuestions: number;
  pendingEssayCount: number;
  finalScore: number;
  passedKktp: boolean;
  tabViolations: number;
  status: string;
  submittedAt: number | null;
  highestTp: CbtStudentTpMasteryItem | null;
  lowestTp: CbtStudentTpMasteryItem | null;
  tpBreakdown: CbtStudentTpMasteryItem[];
}

export interface CbtSessionPsychometricsReport {
  kktp: number;
  overallStats: {
    submittedCount: number;
    avgScore: number;
    medianScore: number;
    minScore: number;
    maxScore: number;
    stdDev: number;
    passCount: number;
    passRate: number;
    pendingEssayCount: number;
  };
  packageFairness: {
    status: 'FAIR' | 'UNBALANCED_WARNING' | 'SINGLE_PACKAGE';
    maxMeanGap: number;
    note: string;
    packages: CbtPackageFairnessRow[];
  };
  itemAnalytics: CbtItemPsychometricRow[];
  unifiedScoreboard: CbtUnifiedScoreboardRow[];
}

function roundTo(n: number, decimals = 2): number {
  const f = Math.pow(10, decimals);
  return Math.round(n * f) / f;
}

function computeStdDev(values: number[]): number {
  if (values.length <= 1) return 0;
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  const variance = values.reduce((sum, v) => sum + (v - mean) ** 2, 0) / values.length;
  return roundTo(Math.sqrt(variance), 2);
}

function classifyDifficultyP(p: number): CbtDifficultyLevel {
  if (p > 0.7) return 'EASY';
  if (p < 0.3) return 'HARD';
  return 'MEDIUM';
}

function compareDifficultyCalibration(
  teacher: CbtDifficultyLevel,
  empirical: CbtDifficultyLevel | null
): 'MATCH' | 'EASIER_THAN_ESTIMATE' | 'HARDER_THAN_ESTIMATE' | 'INSUFFICIENT_DATA' {
  if (!empirical) return 'INSUFFICIENT_DATA';
  const rank: Record<CbtDifficultyLevel, number> = { EASY: 1, MEDIUM: 2, HARD: 3 };
  if (rank[empirical] === rank[teacher]) return 'MATCH';
  return rank[empirical] < rank[teacher] ? 'EASIER_THAN_ESTIMATE' : 'HARDER_THAN_ESTIMATE';
}

/**
 * Computes full Layer 1 Classical Test Theory (CTT) Psychometrics, Multi-Package Fairness,
 * and Unified Scoreboard with Per-TP Student Mastery (0 AI tokens, 100% deterministic).
 */
export function computeSessionPsychometrics(params: {
  attempts: PsychometricAttemptInput[];
  answers: PsychometricAnswerInput[];
  questions: PsychometricQuestionInput[];
  kktp?: number;
}): CbtSessionPsychometricsReport {
  const kktp = Number(params.kktp ?? 75);
  const attempts = [...(params.attempts || [])];
  const answers = params.answers || [];
  const questions = params.questions || [];

  const attemptById = new Map(attempts.map((a) => [a.attemptId, a]));
  const questionById = new Map(questions.map((q) => [q.id, q]));

  // Index answers by attempt and by question
  const answersByAttempt = new Map<string, PsychometricAnswerInput[]>();
  const answersByQuestion = new Map<string, PsychometricAnswerInput[]>();

  let pendingEssayCount = 0;

  for (const ans of answers) {
    if (!attemptById.has(ans.attemptId)) continue;
    const q = questionById.get(ans.questionId);
    if (q?.questionType === 'essay' && ans.pointsEarned === null) {
      pendingEssayCount += 1;
    }
    const listA = answersByAttempt.get(ans.attemptId) || [];
    listA.push(ans);
    answersByAttempt.set(ans.attemptId, listA);

    const listQ = answersByQuestion.get(ans.questionId) || [];
    listQ.push(ans);
    answersByQuestion.set(ans.questionId, listQ);
  }

  // 1. Overall Session Stats
  const scores = attempts.map((a) => Number(a.finalScore || 0)).sort((a, b) => a - b);
  const submittedCount = attempts.length;
  const avgScore =
    submittedCount > 0 ? roundTo(scores.reduce((s, v) => s + v, 0) / submittedCount, 2) : 0;
  const medianScore =
    submittedCount === 0
      ? 0
      : submittedCount % 2 === 1
        ? scores[Math.floor(submittedCount / 2)]
        : roundTo((scores[submittedCount / 2 - 1] + scores[submittedCount / 2]) / 2, 2);
  const minScore = submittedCount > 0 ? scores[0] : 0;
  const maxScore = submittedCount > 0 ? scores[submittedCount - 1] : 0;
  const stdDev = computeStdDev(scores);
  const passCount = attempts.filter((a) => Number(a.finalScore || 0) >= kktp).length;
  const passRate = submittedCount > 0 ? roundTo((passCount / submittedCount) * 100, 1) : 0;

  // 2. Multi-Package Fairness (Paket A vs Paket B vs Paket C)
  const pkgBuckets = new Map<string, { packageId: string; packageCode: string; scores: number[] }>();
  for (const a of attempts) {
    const code = String(a.packageCode || 'A');
    const bucket = pkgBuckets.get(code) || {
      packageId: a.packageId,
      packageCode: code,
      scores: [],
    };
    bucket.scores.push(Number(a.finalScore || 0));
    pkgBuckets.set(code, bucket);
  }

  const pkgRows: CbtPackageFairnessRow[] = Array.from(pkgBuckets.values())
    .sort((a, b) => a.packageCode.localeCompare(b.packageCode))
    .map((b) => {
      const sorted = [...b.scores].sort((x, y) => x - y);
      const mean = roundTo(sorted.reduce((s, v) => s + v, 0) / sorted.length, 2);
      return {
        packageId: b.packageId,
        packageCode: b.packageCode,
        participantCount: sorted.length,
        avgScore: mean,
        minScore: sorted[0],
        maxScore: sorted[sorted.length - 1],
        stdDev: computeStdDev(sorted),
      };
    });

  let fairnessStatus: 'FAIR' | 'UNBALANCED_WARNING' | 'SINGLE_PACKAGE' = 'SINGLE_PACKAGE';
  let maxMeanGap = 0;
  let fairnessNote = 'Ujian ini menggunakan 1 paket soal tunggal.';
  if (pkgRows.length > 1) {
    const means = pkgRows.map((p) => p.avgScore);
    maxMeanGap = roundTo(Math.max(...means) - Math.min(...means), 2);
    const hasEnoughSample = pkgRows.every((p) => p.participantCount >= 2);
    if (hasEnoughSample && maxMeanGap >= 8) {
      fairnessStatus = 'UNBALANCED_WARNING';
      fairnessNote = `Selisih rata-rata antar paket mencapai ${maxMeanGap} poin (>= 8 poin). Tinjau kesetaraan kesulitan butir soal antar paket.`;
    } else {
      fairnessStatus = 'FAIR';
      fairnessNote = `Sebaran rata-rata antar ${pkgRows.length} paket setara & adil (selisih maks ${maxMeanGap} poin).`;
    }
  }

  // 3. Per-Item CTT Psychometrics (P, D, Distractor Analysis, Auto Quality Badge)
  const itemAnalytics: CbtItemPsychometricRow[] = questions.map((q) => {
    const qAnswers = (answersByQuestion.get(q.id) || []).filter(
      (a) => a.pointsEarned !== null || q.questionType !== 'essay'
    );
    const n = qAnswers.length;
    const teacherDiff = normalizeDifficultyLevel(q.difficultyLevel);

    if (n === 0) {
      return {
        questionId: q.id,
        itemCode: q.itemCode,
        version: q.version,
        questionType: q.questionType,
        cognitiveLevel: q.cognitiveLevel,
        teacherDifficulty: teacherDiff,
        tpId: q.tpId || null,
        tpText: q.tpText || null,
        questionPreview: String(q.content?.questionText || '').slice(0, 140),
        currentCurationStatus: q.curationStatus,
        attemptCount: 0,
        difficultyP: null,
        empiricalDifficulty: null,
        calibrationVsTeacher: 'INSUFFICIENT_DATA',
        discriminationD: null,
        discriminationClass: 'INSUFFICIENT_DATA',
        distractorStats: [],
        deadDistractorCount: 0,
        suspiciousDistractorCount: 0,
        recommendedBadge: q.curationStatus,
        recommendationNote: 'Belum ada jawaban dinilai untuk butir ini.',
      };
    }

    // Score ratios per attempt (0..1)
    const scoredEntries = qAnswers.map((ans) => {
      const att = attemptById.get(ans.attemptId)!;
      const w = Math.max(0.0001, Number(ans.weight || q.defaultWeight || 1));
      const earned = Math.max(0, Number(ans.pointsEarned ?? 0));
      const ratio = Math.min(1, earned / w);
      return {
        attemptId: ans.attemptId,
        totalExamScore: Number(att?.finalScore || 0),
        ratio,
        answer: ans.answer,
      };
    });

    // Difficulty Index P (0.0000 - 1.0000)
    const difficultyP = roundTo(
      scoredEntries.reduce((sum, e) => sum + e.ratio, 0) / n,
      4
    );
    const empiricalDifficulty = classifyDifficultyP(difficultyP);
    const calibrationVsTeacher =
      n >= 3 ? compareDifficultyCalibration(teacherDiff, empiricalDifficulty) : 'INSUFFICIENT_DATA';

    // Upper 27% vs Lower 27% groups (sorted descending by overall exam score)
    const ranked = [...scoredEntries].sort((a, b) => b.totalExamScore - a.totalExamScore);
    let discriminationD: number | null = null;
    let upperGroup: typeof scoredEntries = [];
    let lowerGroup: typeof scoredEntries = [];

    if (n >= 2) {
      const groupSize = n >= 4 ? Math.max(1, Math.round(n * 0.27)) : Math.floor(n / 2);
      upperGroup = ranked.slice(0, groupSize);
      lowerGroup = ranked.slice(n - groupSize);
      const pUpper = upperGroup.reduce((s, e) => s + e.ratio, 0) / upperGroup.length;
      const pLower = lowerGroup.reduce((s, e) => s + e.ratio, 0) / lowerGroup.length;
      discriminationD = roundTo(pUpper - pLower, 4);
    }

    const discriminationClass: CbtItemPsychometricRow['discriminationClass'] =
      discriminationD === null
        ? 'INSUFFICIENT_DATA'
        : discriminationD < 0
          ? 'ANOMALY'
          : discriminationD >= 0.3
            ? 'GOOD'
            : discriminationD >= 0.15
              ? 'FAIR'
              : 'WEAK';

    // Distractor Effectiveness (for PG and PGK)
    const distractorStats: CbtDistractorStat[] = [];
    let deadDistractorCount = 0;
    let suspiciousDistractorCount = 0;

    if ((q.questionType === 'pg' || q.questionType === 'pgk') && Array.isArray(q.content?.options)) {
      const upperIds = new Set(upperGroup.map((e) => e.attemptId));
      const lowerIds = new Set(lowerGroup.map((e) => e.attemptId));
      const keySet = new Set(
        q.questionType === 'pg'
          ? [String(q.answerKey?.correctOptionId || '').toUpperCase()]
          : (q.answerKey?.correctOptionIds || []).map((x) => String(x).toUpperCase())
      );

      const countOption = (optId: string) => {
        let count = 0;
        let upperCount = 0;
        let lowerCount = 0;
        for (const e of scoredEntries) {
          const picked =
            q.questionType === 'pg'
              ? String(e.answer?.selectedOptionId || '').toUpperCase() === optId
              : (e.answer?.selectedOptionIds || []).map((x) => String(x).toUpperCase()).includes(optId);
          if (picked) {
            count += 1;
            if (upperIds.has(e.attemptId)) upperCount += 1;
            if (lowerIds.has(e.attemptId)) lowerCount += 1;
          }
        }
        return { count, upperCount, lowerCount };
      };

      const rawStats = q.content.options.map((opt) => {
        const oid = String(opt.id || '').toUpperCase();
        const isKey = keySet.has(oid);
        const c = countOption(oid);
        return {
          optionId: oid,
          textPreview: String(opt.text || '').slice(0, 60),
          isKey,
          count: c.count,
          percentage: roundTo((c.count / n) * 100, 1),
          upperCount: c.upperCount,
          lowerCount: c.lowerCount,
        };
      });

      const minKeyUpper = rawStats
        .filter((s) => s.isKey)
        .reduce((min, s) => Math.min(min, s.upperCount), Infinity);

      for (const st of rawStats) {
        let flag: CbtDistractorStat['flag'] = st.isKey ? 'KEY' : 'OK';
        if (!st.isKey) {
          if (st.upperCount > minKeyUpper && st.upperCount >= 2) {
            flag = 'SUSPICIOUS_UPPER';
            suspiciousDistractorCount += 1;
          } else if (st.count === 0 && n >= 5) {
            flag = 'DEAD_DISTRACTOR';
            deadDistractorCount += 1;
          }
        }
        distractorStats.push({ ...st, flag });
      }
    }

    // Auto Quality Badge Classification (Blueprint Section 5 Lapis 1)
    let recommendedBadge: CbtCurationStatus = 'SIAP_UJI';
    let recommendationNote = 'Kinerja butir cukup baik dan layak dipertahankan di Bank Soal.';

    if (discriminationD !== null && discriminationD < 0) {
      recommendedBadge = 'GUGUR';
      recommendationNote = `Anomali: Daya pembeda negatif (D = ${discriminationD}). Kelompok bawah lebih banyak menjawab benar daripada kelompok atas — segera cek kunci jawaban atau redaksi soal dengan Kurator AI.`;
    } else if (suspiciousDistractorCount > 0) {
      recommendedBadge = 'PERLU_REVISI';
      recommendationNote = `Terdapat ${suspiciousDistractorCount} pengecoh yang lebih diminati kelompok atas dibanding kunci benar. Periksa potensi ambiguitas redaksi.`;
    } else if (n >= 4 && difficultyP >= 0.3 && difficultyP <= 0.7 && (discriminationD ?? 0) >= 0.3 && deadDistractorCount === 0) {
      recommendedBadge = 'SOAL_EMAS';
      recommendationNote = `Soal Emas! Kesukaran ideal (P = ${difficultyP}) dan daya pembeda kuat (D = ${discriminationD}). Layak disimpan sebagai aset unggulan.`;
    } else if (
      difficultyP < 0.15 ||
      difficultyP > 0.9 ||
      (discriminationD !== null && discriminationD < 0.15) ||
      (deadDistractorCount > 0 && n >= 10)
    ) {
      recommendedBadge = 'PERLU_REVISI';
      const reasons: string[] = [];
      if (difficultyP < 0.15) reasons.push(`terlalu sukar (P=${difficultyP})`);
      if (difficultyP > 0.9) reasons.push(`terlalu mudah (P=${difficultyP})`);
      if (discriminationD !== null && discriminationD < 0.15) reasons.push(`daya pembeda lemah (D=${discriminationD})`);
      if (deadDistractorCount > 0) reasons.push(`${deadDistractorCount} pengecoh mati (0%)`);
      recommendationNote = `Perlu revisi: ${reasons.join(', ')}.`;
    } else if (n < 4) {
      recommendedBadge = 'SIAP_UJI';
      recommendationNote = `Sampel peserta masih kecil (${n} siswa) — statistik indikatif sementara.`;
    }

    return {
      questionId: q.id,
      itemCode: q.itemCode,
      version: q.version,
      questionType: q.questionType,
      cognitiveLevel: q.cognitiveLevel,
      teacherDifficulty: teacherDiff,
      tpId: q.tpId || null,
      tpText: q.tpText || null,
      questionPreview: String(q.content?.questionText || '').slice(0, 140),
      currentCurationStatus: q.curationStatus,
      attemptCount: n,
      difficultyP,
      empiricalDifficulty,
      calibrationVsTeacher,
      discriminationD,
      discriminationClass,
      distractorStats,
      deadDistractorCount,
      suspiciousDistractorCount,
      recommendedBadge,
      recommendationNote,
    };
  });

  // 4. Unified Scoreboard with Per-Student TP Mastery
  const unifiedScoreboard: CbtUnifiedScoreboardRow[] = attempts
    .map((att) => {
      const stuAnswers = answersByAttempt.get(att.attemptId) || [];
      let stuPendingEssay = 0;
      const tpBuckets = new Map<string, { tpId: string | null; tpText: string; earned: number; max: number }>();

      for (const ans of stuAnswers) {
        const q = questionById.get(ans.questionId);
        if (!q) continue;
        if (q.questionType === 'essay' && ans.pointsEarned === null) {
          stuPendingEssay += 1;
          continue;
        }
        const tpText = String(q.tpText || '').trim();
        if (tpText) {
          const key = q.tpId || tpText.toLowerCase();
          const b = tpBuckets.get(key) || {
            tpId: q.tpId || null,
            tpText,
            earned: 0,
            max: 0,
          };
          b.earned += Math.max(0, Number(ans.pointsEarned ?? 0));
          b.max += Math.max(0, Number(ans.weight || q.defaultWeight || 1));
          tpBuckets.set(key, b);
        }
      }

      const tpBreakdown: CbtStudentTpMasteryItem[] = Array.from(tpBuckets.values())
        .filter((b) => b.max > 0)
        .map((b) => ({
          tpId: b.tpId,
          tpText: b.tpText,
          earnedPoints: roundTo(b.earned, 2),
          maxPoints: roundTo(b.max, 2),
          percentage: roundTo((b.earned / b.max) * 100, 1),
        }))
        .sort((a, b) => b.percentage - a.percentage);

      const highestTp = tpBreakdown.length > 0 ? tpBreakdown[0] : null;
      const lowestTp = tpBreakdown.length > 1 ? tpBreakdown[tpBreakdown.length - 1] : tpBreakdown[0] || null;

      return {
        attemptId: att.attemptId,
        studentUid: att.studentUid,
        studentName: att.studentName,
        className: att.className,
        participantNumber: att.participantNumber,
        packageCode: att.packageCode,
        answeredCount: att.answeredCount,
        totalQuestions: att.totalQuestions,
        pendingEssayCount: stuPendingEssay,
        finalScore: Number(att.finalScore || 0),
        passedKktp: Number(att.finalScore || 0) >= kktp,
        tabViolations: att.tabViolations,
        status: att.status,
        submittedAt: att.submittedAt,
        highestTp,
        lowestTp,
        tpBreakdown,
      };
    })
    .sort((a, b) => b.finalScore - a.finalScore || a.studentName.localeCompare(b.studentName, 'id'));

  return {
    kktp,
    overallStats: {
      submittedCount,
      avgScore,
      medianScore,
      minScore,
      maxScore,
      stdDev,
      passCount,
      passRate,
      pendingEssayCount,
    },
    packageFairness: {
      status: fairnessStatus,
      maxMeanGap,
      note: fairnessNote,
      packages: pkgRows,
    },
    itemAnalytics,
    unifiedScoreboard,
  };
}
