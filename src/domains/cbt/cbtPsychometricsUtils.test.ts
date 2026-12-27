import test from 'node:test';
import assert from 'node:assert/strict';
import { computeSessionPsychometrics } from './cbtPsychometricsUtils';

test('computeSessionPsychometrics classifies SOAL_EMAS, GUGUR (D < 0), dead distractors, package fairness, and TP mastery', () => {
  // 8 students across Paket A (4 students) & Paket B (4 students)
  const attempts = [
    { attemptId: 'a1', studentUid: 's1', studentName: 'Ani', className: 'X', participantNumber: '26-R01-001', packageId: 'pA', packageCode: 'A', finalScore: 95, answeredCount: 2, totalQuestions: 2, status: 'SUBMITTED', submittedAt: 1000, tabViolations: 0 },
    { attemptId: 'a2', studentUid: 's2', studentName: 'Budi', className: 'X', participantNumber: '26-R01-002', packageId: 'pB', packageCode: 'B', finalScore: 90, answeredCount: 2, totalQuestions: 2, status: 'SUBMITTED', submittedAt: 1000, tabViolations: 0 },
    { attemptId: 'a3', studentUid: 's3', studentName: 'Citra', className: 'X', participantNumber: '26-R01-003', packageId: 'pA', packageCode: 'A', finalScore: 80, answeredCount: 2, totalQuestions: 2, status: 'SUBMITTED', submittedAt: 1000, tabViolations: 0 },
    { attemptId: 'a4', studentUid: 's4', studentName: 'Dedi', className: 'X', participantNumber: '26-R01-004', packageId: 'pB', packageCode: 'B', finalScore: 75, answeredCount: 2, totalQuestions: 2, status: 'SUBMITTED', submittedAt: 1000, tabViolations: 0 },
    { attemptId: 'a5', studentUid: 's5', studentName: 'Eka', className: 'X', participantNumber: '26-R01-005', packageId: 'pA', packageCode: 'A', finalScore: 55, answeredCount: 2, totalQuestions: 2, status: 'SUBMITTED', submittedAt: 1000, tabViolations: 0 },
    { attemptId: 'a6', studentUid: 's6', studentName: 'Fajar', className: 'X', participantNumber: '26-R01-006', packageId: 'pB', packageCode: 'B', finalScore: 50, answeredCount: 2, totalQuestions: 2, status: 'SUBMITTED', submittedAt: 1000, tabViolations: 0 },
    { attemptId: 'a7', studentUid: 's7', studentName: 'Gita', className: 'X', participantNumber: '26-R01-007', packageId: 'pA', packageCode: 'A', finalScore: 35, answeredCount: 2, totalQuestions: 2, status: 'SUBMITTED', submittedAt: 1000, tabViolations: 1 },
    { attemptId: 'a8', studentUid: 's8', studentName: 'Hadi', className: 'X', participantNumber: '26-R01-008', packageId: 'pB', packageCode: 'B', finalScore: 30, answeredCount: 2, totalQuestions: 2, status: 'SUBMITTED', submittedAt: 1000, tabViolations: 0 },
  ];

  const questions = [
    // qGold: upper students answer B (correct), lower students spread across A/C/D (no dead distractor!) -> P=0.5, D=1.0 -> SOAL_EMAS!
    {
      id: 'qGold',
      itemCode: 'MAT-E-0001',
      version: 1,
      subject: 'MATEMATIKA',
      classLevel: 'X',
      phase: 'E',
      questionType: 'pg' as const,
      cognitiveLevel: 'HOTS' as const,
      difficultyLevel: 'MEDIUM' as const,
      defaultWeight: 50,
      tpId: 'tp1',
      tpText: 'TP 1: Trigonometri Dasar',
      curationStatus: 'SIAP_UJI' as const,
      content: {
        questionText: 'Soal Emas Trigonometri',
        options: [
          { id: 'A', text: '1' },
          { id: 'B', text: '2' },
          { id: 'C', text: '3' },
          { id: 'D', text: '4' },
        ],
      },
      answerKey: { correctOptionId: 'B' },
    },
    // qAnomaly: upper students choose wrong (A), lower students choose key (B) -> D < 0 -> GUGUR!
    {
      id: 'qAnomaly',
      itemCode: 'MAT-E-0002',
      version: 1,
      subject: 'MATEMATIKA',
      classLevel: 'X',
      phase: 'E',
      questionType: 'pg' as const,
      cognitiveLevel: 'MOTS' as const,
      difficultyLevel: 'EASY' as const,
      defaultWeight: 50,
      tpId: 'tp2',
      tpText: 'TP 2: Barisan Aritmetika',
      curationStatus: 'SIAP_UJI' as const,
      content: {
        questionText: 'Soal Kunci Salah / Ambigu',
        options: [
          { id: 'A', text: 'Opsi A' },
          { id: 'B', text: 'Opsi B' },
          { id: 'C', text: 'Opsi C' },
        ],
      },
      answerKey: { correctOptionId: 'B' },
    },
  ];

  const answers = [
    // qGold: top 4 right (B), bottom 4 spread across A, C, D, A
    { attemptId: 'a1', questionId: 'qGold', answer: { selectedOptionId: 'B' }, isCorrect: true, pointsEarned: 50, weight: 50 },
    { attemptId: 'a2', questionId: 'qGold', answer: { selectedOptionId: 'B' }, isCorrect: true, pointsEarned: 50, weight: 50 },
    { attemptId: 'a3', questionId: 'qGold', answer: { selectedOptionId: 'B' }, isCorrect: true, pointsEarned: 50, weight: 50 },
    { attemptId: 'a4', questionId: 'qGold', answer: { selectedOptionId: 'B' }, isCorrect: true, pointsEarned: 50, weight: 50 },
    { attemptId: 'a5', questionId: 'qGold', answer: { selectedOptionId: 'A' }, isCorrect: false, pointsEarned: 0, weight: 50 },
    { attemptId: 'a6', questionId: 'qGold', answer: { selectedOptionId: 'C' }, isCorrect: false, pointsEarned: 0, weight: 50 },
    { attemptId: 'a7', questionId: 'qGold', answer: { selectedOptionId: 'D' }, isCorrect: false, pointsEarned: 0, weight: 50 },
    { attemptId: 'a8', questionId: 'qGold', answer: { selectedOptionId: 'A' }, isCorrect: false, pointsEarned: 0, weight: 50 },

    // qAnomaly: top 2 pick A (wrong), bottom 2 pick B (key) -> negative D! C is never picked (DEAD_DISTRACTOR)!
    { attemptId: 'a1', questionId: 'qAnomaly', answer: { selectedOptionId: 'A' }, isCorrect: false, pointsEarned: 0, weight: 50 },
    { attemptId: 'a2', questionId: 'qAnomaly', answer: { selectedOptionId: 'A' }, isCorrect: false, pointsEarned: 0, weight: 50 },
    { attemptId: 'a3', questionId: 'qAnomaly', answer: { selectedOptionId: 'A' }, isCorrect: false, pointsEarned: 0, weight: 50 },
    { attemptId: 'a4', questionId: 'qAnomaly', answer: { selectedOptionId: 'A' }, isCorrect: false, pointsEarned: 0, weight: 50 },
    { attemptId: 'a5', questionId: 'qAnomaly', answer: { selectedOptionId: 'A' }, isCorrect: false, pointsEarned: 0, weight: 50 },
    { attemptId: 'a6', questionId: 'qAnomaly', answer: { selectedOptionId: 'A' }, isCorrect: false, pointsEarned: 0, weight: 50 },
    { attemptId: 'a7', questionId: 'qAnomaly', answer: { selectedOptionId: 'B' }, isCorrect: true, pointsEarned: 50, weight: 50 },
    { attemptId: 'a8', questionId: 'qAnomaly', answer: { selectedOptionId: 'B' }, isCorrect: true, pointsEarned: 50, weight: 50 },
  ];

  const report = computeSessionPsychometrics({ attempts, answers, questions, kktp: 75 });

  assert.equal(report.overallStats.submittedCount, 8);
  assert.equal(report.overallStats.passCount, 4);
  assert.equal(report.overallStats.passRate, 50);

  // Paket A avg = 66.25, Paket B avg = 61.25 -> gap = 5.0 (< 8) -> FAIR!
  assert.equal(report.packageFairness.status, 'FAIR');
  assert.equal(report.packageFairness.maxMeanGap, 5);

  const gold = report.itemAnalytics.find((i) => i.questionId === 'qGold')!;
  assert.equal(gold.difficultyP, 0.5);
  assert.equal(gold.empiricalDifficulty, 'MEDIUM');
  assert.equal(gold.calibrationVsTeacher, 'MATCH');
  assert.equal(gold.discriminationD, 1);
  assert.equal(gold.recommendedBadge, 'SOAL_EMAS');

  const anom = report.itemAnalytics.find((i) => i.questionId === 'qAnomaly')!;
  assert.equal(anom.difficultyP, 0.25);
  assert.equal(anom.calibrationVsTeacher, 'HARDER_THAN_ESTIMATE');
  assert.ok((anom.discriminationD ?? 0) < 0);
  assert.equal(anom.recommendedBadge, 'GUGUR');
  assert.equal(anom.deadDistractorCount, 1); // option C was 0%
  assert.equal(anom.suspiciousDistractorCount, 1); // option A picked by upper group > key

  // Student Ani (a1) got 100% on TP 1 and 0% on TP 2
  const aniRow = report.unifiedScoreboard.find((r) => r.studentUid === 's1')!;
  assert.equal(aniRow.highestTp?.tpId, 'tp1');
  assert.equal(aniRow.lowestTp?.tpId, 'tp2');
});
