import test from 'node:test';
import assert from 'node:assert/strict';
import {
  generateItemCode,
  isItemInCooldown,
  parseTaggedBulkQuestions,
  evaluatePackageEquivalence,
  groupQuestionsIntoTpModules,
} from './cbtQuestionBankUtils';

test('generateItemCode formats clean permanent subject-phase-sequence codes', () => {
  assert.equal(generateItemCode({ subject: 'Matematika', phase: 'E', sequence: 1 }), 'MAT-E-0001');
  assert.equal(generateItemCode({ subject: 'Fisika', phase: 'F', sequence: 42 }), 'FIS-F-0042');
});

test('parseTaggedBulkQuestions parses all 6 AKM types including PG, PGK, BS, JODOH, ISIAN, ESAI', () => {
  const sample = `
[PG] [LEVEL: MOTS] [BOBOT: 2]
[STIMULUS]
Sebuah benda bermassa $2\\text{ kg}$ bergerak dengan percepatan $3\\text{ m/s}^2$.
[/STIMULUS]
Berapakah gaya total yang bekerja pada benda tersebut?
A. 4 N
B. 6 N *
C. 8 N
D. 10 N
PEMBAHASAN: Gunakan Hukum II Newton $F = m \\cdot a = 2 \\times 3 = 6\\text{ N}$.

[PGK] [LEVEL: HOTS] [BOBOT: 4]
Pilih semua bilangan prima di bawah ini:
A. 2
B. 4
C. 5
D. 9
KUNCI: A, C

[BS] [LEVEL: MOTS] [BOBOT: 3]
Tentukan Benar atau Salah untuk pernyataan berikut:
1. Air mendidih pada 100°C pada tekanan 1 atm | Benar
2. Besi adalah isolator listrik | Salah

[JODOH] [LEVEL: LOTS] [BOBOT: 4]
Pasangkan besaran dengan satuannya:
1. Massa -> Kilogram
2. Waktu -> Sekon

[ISIAN] [LEVEL: LOTS] [BOBOT: 2]
Ibu kota Provinsi Jawa Timur adalah ...
KUNCI: Surabaya | Kota Surabaya

[ESAI] [LEVEL: HOTS] [BOBOT: 10]
Jelaskan perbedaan respirasi aerob dan anaerob!
KUNCI: Aerob membutuhkan oksigen dan menghasilkan 36-38 ATP, anaerob tanpa oksigen menghasilkan 2 ATP.
RUBRIK: 5 poin perbedaan oksigen, 5 poin perbedaan ATP.
`;

  const parsed = parseTaggedBulkQuestions(sample);
  assert.equal(parsed.length, 6);

  assert.equal(parsed[0].questionType, 'pg');
  assert.equal(parsed[0].answerKey.correctOptionId, 'B');
  assert.match(parsed[0].content.stimulusText || '', /2\\text\{ kg\}/);
  assert.equal(parsed[0].content.options?.length, 4);

  assert.equal(parsed[1].questionType, 'pgk');
  assert.deepEqual(parsed[1].answerKey.correctOptionIds, ['A', 'C']);

  assert.equal(parsed[2].questionType, 'bs');
  assert.equal(parsed[2].content.statements?.length, 2);
  assert.deepEqual(parsed[2].answerKey.statementAnswers, { S1: 'Benar', S2: 'Salah' });

  assert.equal(parsed[3].questionType, 'matching');
  assert.equal(parsed[3].content.premises?.length, 2);
  assert.deepEqual(parsed[3].answerKey.correctPairs, { P1: 'R1', P2: 'R2' });

  assert.equal(parsed[4].questionType, 'short');
  assert.deepEqual(parsed[4].answerKey.acceptedShortAnswers, ['Surabaya', 'Kota Surabaya']);

  assert.equal(parsed[5].questionType, 'essay');
  assert.equal(parsed[5].defaultWeight, 10);
  assert.match(parsed[5].answerKey.essayRubric || '', /ATP/);
});

test('evaluatePackageEquivalence detects weight parity, mismatches, and cooldown warnings', () => {
  const now = 1_700_000_000_000;
  const freshItem = {
    cognitiveLevel: 'MOTS' as const,
    tpId: 'tp1',
    curationStatus: 'SIAP_UJI' as const,
    usageCount: 0,
    lastUsedAt: null,
  };
  const recentItem = {
    cognitiveLevel: 'HOTS' as const,
    tpId: 'tp2',
    curationStatus: 'SIAP_UJI' as const,
    usageCount: 1,
    lastUsedAt: now - 10 * 24 * 60 * 60 * 1000, // 10 days ago -> cooldown!
  };

  assert.equal(isItemInCooldown(freshItem, now), false);
  assert.equal(isItemInCooldown(recentItem, now), true);

  // Equal weight -> VALID (with cooldown notice)
  const validRep = evaluatePackageEquivalence(
    [
      {
        packageId: 'pA',
        packageCode: 'A',
        title: 'Paket A',
        items: [
          { effectiveWeight: 50, question: freshItem },
          { effectiveWeight: 50, question: recentItem },
        ],
      },
      {
        packageId: 'pB',
        packageCode: 'B',
        title: 'Paket B',
        items: [
          { effectiveWeight: 50, question: freshItem },
          { effectiveWeight: 50, question: { ...recentItem, usageCount: 0, lastUsedAt: null } },
        ],
      },
    ],
    now
  );
  assert.equal(validRep.overallStatus, 'VALID');
  assert.equal(validRep.referenceWeight, 100);
  assert.equal(validRep.packages[0].cooldownItemCount, 1);

  // Unequal weight -> MISMATCH
  const mismatchRep = evaluatePackageEquivalence(
    [
      {
        packageId: 'pA',
        packageCode: 'A',
        title: 'Paket A',
        items: [{ effectiveWeight: 100, question: freshItem }],
      },
      {
        packageId: 'pB',
        packageCode: 'B',
        title: 'Paket B',
        items: [{ effectiveWeight: 95, question: freshItem }],
      },
    ],
    now
  );
  assert.equal(mismatchRep.overallStatus, 'MISMATCH');
  assert.equal(mismatchRep.packages[1].weightMatchesReference, false);
});

test('groupQuestionsIntoTpModules organizes bank items into Subject-Class-TP library shelves with unlinked shelf last', () => {
  const mk = (id: string, overrides: any) => ({
    id,
    tenantId: 't1',
    itemCode: `MAT-E-${id}`,
    version: 1,
    subject: 'Matematika',
    phase: 'E',
    classLevel: 'X',
    tpId: 'tp-trig-1',
    tpText: 'Bab 4: Perbandingan Trigonometri Sudut Lancip',
    questionType: 'pg' as const,
    cognitiveLevel: 'MOTS' as const,
    difficultyLevel: 'MEDIUM' as const,
    content: { questionText: `Soal ${id}` },
    answerKey: { correctOptionId: 'A' },
    defaultWeight: 2,
    curationStatus: 'SIAP_UJI' as const,
    usageCount: 0,
    lastUsedAt: null,
    createdBy: 'u1',
    createdAt: 1000,
    updatedAt: 2000,
    ...overrides,
  });

  const shelves = groupQuestionsIntoTpModules([
    mk('1', { cognitiveLevel: 'LOTS', difficultyLevel: 'EASY' }),
    mk('2', { cognitiveLevel: 'HOTS', difficultyLevel: 'HARD', curationStatus: 'SOAL_EMAS' }),
    mk('3', { tpId: null, tpText: null, cognitiveLevel: 'MOTS' }),
  ]);

  assert.equal(shelves.length, 2);
  assert.equal(shelves[0].isUnlinkedTp, false);
  assert.equal(shelves[0].questionCount, 2);
  assert.equal(shelves[0].lotsCount, 1);
  assert.equal(shelves[0].hotsCount, 1);
  assert.equal(shelves[0].easyCount, 1);
  assert.equal(shelves[0].hardCount, 1);
  assert.equal(shelves[0].goldCount, 1);

  assert.equal(shelves[1].isUnlinkedTp, true);
  assert.equal(shelves[1].questionCount, 1);
});
