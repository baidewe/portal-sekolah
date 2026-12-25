import test from 'node:test';
import assert from 'node:assert/strict';
import {
  resolveSemesterKeyFromMaster,
  formatSemesterDisplayName,
  extractProtaChapterOptions,
} from './protaPromesTypes';

test('resolveSemesterKeyFromMaster reads .type from AcademicSemesterMaster (Mesin Waktu) and falls back to .name', () => {
  assert.equal(resolveSemesterKeyFromMaster({ type: 'GENAP' }), 'genap');
  assert.equal(resolveSemesterKeyFromMaster({ type: 'genap' }), 'genap');
  assert.equal(resolveSemesterKeyFromMaster({ type: 'GANJIL' }), 'ganjil');
  assert.equal(resolveSemesterKeyFromMaster({ name: 'Semester Genap' }), 'genap');
  assert.equal(resolveSemesterKeyFromMaster(null), 'ganjil');

  assert.equal(formatSemesterDisplayName({ type: 'GENAP' }), 'Genap');
  assert.equal(formatSemesterDisplayName({ type: 'GANJIL' }), 'Ganjil');
});

test('extractProtaChapterOptions returns both Ganjil and Genap chapters from chapters[] with active Mesin Waktu semester ordered first', () => {
  const protaDoc = {
    id: 'prota_1',
    ganjilAvailableMeetings: 18,
    ganjilAvailableJP: 36,
    genapAvailableMeetings: 16,
    genapAvailableJP: 32,
    jpPerWeek: 2,
    // Simulate legacy bug where materials[] only had Ganjil chapters
    materials: [
      { id: 'c1', title: 'Bab 1: Eksponen dan Logaritma', targetJP: 14, cpElement: 'Bilangan' },
    ],
    chapters: [
      {
        id: 'c1',
        semester: 'ganjil',
        title: 'Bab 1: Eksponen dan Logaritma',
        cpElement: 'Bilangan',
        tps: [{ id: 't1', code: 'TP 1.1', description: 'Eksponen', meetings: 7 }],
      },
      {
        id: 'c4',
        semester: 'genap',
        title: 'Bab 4: Trigonometri',
        cpElement: 'Geometri',
        tps: [
          { id: 't4a', code: 'TP 4.1', description: 'Perbandingan Trigonometri', meetings: 4 },
          { id: 't4b', code: 'TP 4.2', description: 'Aplikasi Trigonometri', meetings: 3 },
        ],
      },
      {
        id: 'c5',
        semester: 'genap',
        title: 'Bab 5: Statistika dan Peluang',
        cpElement: 'Analisis Data',
        tps: [{ id: 't5', code: 'TP 5.1', description: 'Ukuran Pemusatan', meetings: 6 }],
      },
    ],
  };

  // Active Mesin Waktu = GENAP -> Genap chapters appear first, Ganjil chapters remain accessible below
  const genapFirst = extractProtaChapterOptions([protaDoc], 'genap');
  assert.equal(genapFirst.length, 3);
  assert.equal(genapFirst[0].semester, 'genap');
  assert.equal(genapFirst[0].title, 'Bab 4: Trigonometri');
  assert.equal(genapFirst[0].targetJP, 14);
  assert.equal(genapFirst[1].semester, 'genap');
  assert.equal(genapFirst[1].targetJP, 12);
  assert.equal(genapFirst[2].semester, 'ganjil');
  assert.equal(genapFirst[2].title, 'Bab 1: Eksponen dan Logaritma');
  assert.equal(genapFirst[2].targetJP, 14);

  // Active Mesin Waktu = GANJIL -> Ganjil appears first
  const ganjilFirst = extractProtaChapterOptions([protaDoc], 'ganjil');
  assert.equal(ganjilFirst[0].semester, 'ganjil');
  assert.equal(ganjilFirst[1].semester, 'genap');
});

test('extractProtaChapterOptions falls back cleanly to legacy materials[] when chapters[] is absent', () => {
  const legacyDoc = {
    id: 'legacy_1',
    semesterName: 'Genap',
    materials: [{ id: 'm1', title: 'Bab Lama', targetJP: 10, cpElement: 'Aljabar' }],
  };
  const opts = extractProtaChapterOptions([legacyDoc], 'genap');
  assert.equal(opts.length, 1);
  assert.equal(opts[0].title, 'Bab Lama');
  assert.equal(opts[0].semester, 'genap');
});
