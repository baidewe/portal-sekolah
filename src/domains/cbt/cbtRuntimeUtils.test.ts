import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildLockedQuestionOrder,
  gradeCbtAnswer,
  computeAttemptFinalScore,
  evaluateViolationAction,
  computeRemainingTimeState,
  formatCountdownClock,
  parseExamScheduleEndMs,
} from './cbtRuntimeUtils';
import {
  buildCognitiveDifficultyCalibrationRule,
  parseTaggedBulkQuestions,
  evaluatePackageEquivalence,
} from './cbtQuestionBankUtils';

test('buildLockedQuestionOrder is deterministic per seed, keeps stimulus groups together, and pins essays last', () => {
  const items = [
    { questionId: 'q1', questionType: 'pg' as const, weight: 2, stimulusGroupId: 'stim-A', content: { questionText: 'Q1', options: [{ id: 'A', text: '1' }, { id: 'B', text: '2' }, { id: 'C', text: '3' }, { id: 'D', text: '4' }] } },
    { questionId: 'q2', questionType: 'pg' as const, weight: 2, stimulusGroupId: 'stim-A', content: { questionText: 'Q2', options: [{ id: 'A', text: '1' }, { id: 'B', text: '2' }] } },
    { questionId: 'q3', questionType: 'essay' as const, weight: 10, stimulusGroupId: null, content: { questionText: 'Essay 1' } },
    { questionId: 'q4', questionType: 'short' as const, weight: 2, stimulusGroupId: null, content: { questionText: 'Short 1' } },
    { questionId: 'q5', questionType: 'pg' as const, weight: 2, stimulusGroupId: null, content: { questionText: 'Q5', options: [{ id: 'A', text: '1' }, { id: 'B', text: '2' }] } },
  ];

  const order1 = buildLockedQuestionOrder(items, {
    seed: 'sess1:student42',
    shuffleQuestions: true,
    shuffleOptions: true,
    pinEssayLast: true,
  });
  const order2 = buildLockedQuestionOrder(items, {
    seed: 'sess1:student42',
    shuffleQuestions: true,
    shuffleOptions: true,
    pinEssayLast: true,
  });

  // Deterministic across page refresh
  assert.deepEqual(order1, order2);
  // Essay pinned last
  assert.equal(order1[order1.length - 1].questionId, 'q3');
  // Stimulus group stim-A (q1 and q2) must remain adjacent
  const idx1 = order1.findIndex((x) => x.questionId === 'q1');
  const idx2 = order1.findIndex((x) => x.questionId === 'q2');
  assert.equal(idx2, idx1 + 1);
});

test('gradeCbtAnswer enforces PGK All-or-Nothing, BS/Matching proportional, decimal Short, and Essay manual queue', () => {
  // PG
  assert.equal(
    gradeCbtAnswer({ questionType: 'pg', weight: 2, answerKey: { correctOptionId: 'B' }, studentAnswer: { selectedOptionId: 'B' } }).pointsEarned,
    2
  );
  // PGK All-or-Nothing: partial or extra wrong answer MUST earn 0
  assert.equal(
    gradeCbtAnswer({ questionType: 'pgk', weight: 4, answerKey: { correctOptionIds: ['A', 'C'] }, studentAnswer: { selectedOptionIds: ['C', 'A'] } }).pointsEarned,
    4
  );
  assert.equal(
    gradeCbtAnswer({ questionType: 'pgk', weight: 4, answerKey: { correctOptionIds: ['A', 'C'] }, studentAnswer: { selectedOptionIds: ['A'] } }).pointsEarned,
    0
  );
  assert.equal(
    gradeCbtAnswer({ questionType: 'pgk', weight: 4, answerKey: { correctOptionIds: ['A', 'C'] }, studentAnswer: { selectedOptionIds: ['A', 'B', 'C'] } }).pointsEarned,
    0
  );
  // BS proportional (2 of 4 statements correct -> half weight)
  assert.equal(
    gradeCbtAnswer({
      questionType: 'bs',
      weight: 4,
      answerKey: { statementAnswers: { S1: 'Benar', S2: 'Salah', S3: 'Benar', S4: 'Salah' } },
      studentAnswer: { statementAnswers: { S1: 'Benar', S2: 'Benar', S3: 'Benar', S4: 'Benar' } },
    }).pointsEarned,
    2
  );
  // Matching proportional (2 of 3 pairs)
  assert.equal(
    gradeCbtAnswer({
      questionType: 'matching',
      weight: 6,
      answerKey: { correctPairs: { P1: 'R1', P2: 'R2', P3: 'R3' } },
      studentAnswer: { matchedPairs: { P1: 'R1', P2: 'R2', P3: 'R1' } },
    }).pointsEarned,
    4
  );
  // Short answer decimal comma/dot equivalence & case-insensitivity
  assert.equal(
    gradeCbtAnswer({
      questionType: 'short',
      weight: 2,
      answerKey: { acceptedShortAnswers: ['3.5', '3,5'] },
      studentAnswer: { shortAnswer: '  3,5  ' },
    }).pointsEarned,
    2
  );
  // Essay stays pending manual grading
  const essayRes = gradeCbtAnswer({
    questionType: 'essay',
    weight: 10,
    answerKey: { essayRubric: 'Rubrik 10 poin' },
    studentAnswer: { essayAnswer: 'Jawaban uraian siswa.' },
  });
  assert.equal(essayRes.requiresManualGrading, true);
  assert.equal(essayRes.pointsEarned, null);
});

test('evaluateViolationAction triggers LOCK on threshold and FORCE_SUBMIT on max ceiling', () => {
  const first = evaluateViolationAction({ currentViolations: 0, lockAfterViolations: 1, maxTotalViolations: 3 });
  assert.equal(first.decision, 'LOCK');
  assert.equal(first.nextViolations, 1);

  const third = evaluateViolationAction({ currentViolations: 2, lockAfterViolations: 1, maxTotalViolations: 3 });
  assert.equal(third.decision, 'FORCE_SUBMIT');
  assert.equal(third.nextViolations, 3);
});

test('computeAttemptFinalScore and computeRemainingTimeState compute accurate 0-100 score and clock', () => {
  const score = computeAttemptFinalScore([
    { weight: 2, pointsEarned: 2 },
    { weight: 4, pointsEarned: 4 },
    { weight: 4, pointsEarned: 2 },
  ]);
  assert.equal(score.finalScore, 80);

  const t = computeRemainingTimeState({
    startedAt: 1_000_000,
    durationMinutes: 60,
    extraMinutes: 15,
    minMinutesBeforeFinish: 10,
    nowMs: 1_000_000 + 20 * 60_000,
  });
  assert.equal(t.remainingSeconds, 55 * 60);
  assert.equal(t.canSubmitEarly, true);
  assert.equal(formatCountdownClock(t.remainingSeconds), '55:00');

  // Regression: Exam scheduled 19:20-20:20 WIB (60 min), student enters late at 19:37 WIB -> MUST get 43:00, NOT 60:00!
  const schedEnd = parseExamScheduleEndMs('2026-12-27', '20:20', 420)!;
  const lateStart = parseExamScheduleEndMs('2026-12-27', '19:37', 420)!;
  const lateState = computeRemainingTimeState({
    startedAt: lateStart,
    durationMinutes: 60,
    extraMinutes: 0,
    minMinutesBeforeFinish: 15,
    scheduleEndAt: schedEnd,
    nowMs: lateStart,
  });
  assert.equal(lateState.remainingSeconds, 43 * 60);
  assert.equal(formatCountdownClock(lateState.remainingSeconds), '43:00');

  // When Proctor grants +15 minutes on top of capped deadline -> 58:00
  const withExtra = computeRemainingTimeState({
    startedAt: lateStart,
    durationMinutes: 60,
    extraMinutes: 15,
    minMinutesBeforeFinish: 15,
    scheduleEndAt: schedEnd,
    nowMs: lateStart,
  });
  assert.equal(withExtra.remainingSeconds, 58 * 60);
});

test('3x3 Cognitive x Difficulty matrix tags, AI calibration rule, and equivalence check work cleanly', () => {
  const parsed = parseTaggedBulkQuestions(`[PG] [LEVEL: LOTS] [KESULITAN: SUKAR] [BOBOT: 2]
Manakah pasangan senyawa penyangga yang paling tepat?
A. HCl dan NaCl
B. CH3COOH dan CH3COONa *
KUNCI: B`);
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].cognitiveLevel, 'LOTS');
  assert.equal(parsed[0].difficultyLevel, 'HARD');

  const rule = buildCognitiveDifficultyCalibrationRule('LOTS', 'HARD');
  assert.ok(rule.includes('LOTS × SUKAR'));
  assert.ok(rule.includes('"difficultyLevel": "HARD"'));

  const mixedRule = buildCognitiveDifficultyCalibrationRule('HOTS', 'MIXED');
  assert.ok(mixedRule.includes('30% EASY'));

  const eq = evaluatePackageEquivalence([
    {
      packageId: 'pA',
      packageCode: 'A',
      title: 'Paket A',
      items: [
        { effectiveWeight: 2, question: { cognitiveLevel: 'HOTS', difficultyLevel: 'HARD', tpId: 'tp1', curationStatus: 'SIAP_UJI', usageCount: 0 } },
        { effectiveWeight: 2, question: { cognitiveLevel: 'HOTS', difficultyLevel: 'HARD', tpId: 'tp1', curationStatus: 'SIAP_UJI', usageCount: 0 } },
      ],
    },
    {
      packageId: 'pB',
      packageCode: 'B',
      title: 'Paket B',
      items: [
        { effectiveWeight: 2, question: { cognitiveLevel: 'HOTS', difficultyLevel: 'EASY', tpId: 'tp1', curationStatus: 'SIAP_UJI', usageCount: 0 } },
        { effectiveWeight: 2, question: { cognitiveLevel: 'HOTS', difficultyLevel: 'EASY', tpId: 'tp1', curationStatus: 'SIAP_UJI', usageCount: 0 } },
      ],
    },
  ]);
  assert.equal(eq.overallStatus, 'VALID');
  assert.ok(eq.warnings.some((w) => w.includes('Sukar')));
});
