import test from 'node:test';
import assert from 'node:assert/strict';
import {
  findNationalCpReference,
  normalizeSubjectNameForMatch,
} from './curriculumKnowledgeBase';
import { evaluateCpElementCoverage } from '../src/domains/curriculum/cpCoverageUtils';

test('normalizeSubjectNameForMatch normalizes dots, slashes, and extra spaces', () => {
  assert.equal(normalizeSubjectNameForMatch('MAT. WAJIB'), 'mat wajib');
  assert.equal(normalizeSubjectNameForMatch('BHS.INGGRIS'), 'bhs inggris');
  assert.equal(normalizeSubjectNameForMatch('MAT. LANJUT'), 'mat lanjut');
  assert.equal(normalizeSubjectNameForMatch('PAI & BP'), 'pai bp');
});

test('findNationalCpReference matches MAT WAJIB and MAT. WAJIB to Matematika Fase E with all 4 official elements', () => {
  for (const label of ['MAT WAJIB', 'MAT. WAJIB', 'MTK WAJIB', 'Matematika']) {
    const ref = findNationalCpReference(label, 'E');
    assert.equal(ref.matched, true, `Expected ${label} to match Matematika`);
    assert.equal(ref.code, 'IV.1');
    assert.ok(ref.elements.includes('Bilangan'));
    assert.ok(ref.elements.includes('Aljabar dan Fungsi'));
    assert.ok(ref.elements.includes('Geometri'));
    assert.ok(ref.elements.includes('Analisis Data dan Peluang'));
    assert.ok(ref.elementDetails.length >= 4, 'Expected verbatim elementDetails for Matematika Fase E');
  }
});

test('findNationalCpReference matches MAT. LANJUT to IV.2 and never collides MAT with INFORMATIKA', () => {
  const matLanjut = findNationalCpReference('MAT. LANJUT', 'F');
  assert.equal(matLanjut.matched, true);
  assert.equal(matLanjut.code, 'IV.2');

  const inf = findNationalCpReference('INFORMATIKA', 'E');
  assert.equal(inf.matched, true);
  assert.equal(inf.code, 'XI');
});

test('findNationalCpReference matches BHS.INGGRIS, BHS. INDONESIA, SENBUD, PKN, PAI', () => {
  assert.equal(findNationalCpReference('BHS.INGGRIS', 'E').code, 'V.1');
  assert.equal(findNationalCpReference('BHS. INDONESIA', 'E').code, 'III.1');
  assert.equal(findNationalCpReference('SENBUD', 'E').matched, true);
  assert.equal(findNationalCpReference('PKN', 'E').code, 'II');
  assert.equal(findNationalCpReference('PAI', 'E').code, 'I.1');
});

test('evaluateCpElementCoverage detects missing Analisis Data dan Peluang and confirms 100% when covered', () => {
  const officialElements = ['Bilangan', 'Aljabar dan Fungsi', 'Geometri', 'Analisis Data dan Peluang'];

  const incomplete = evaluateCpElementCoverage(officialElements, [
    { title: 'Bab 1: Eksponen', cpElement: 'Bilangan' },
    { title: 'Bab 2: Trigonometri', cpElement: 'Geometri' },
    { title: 'Bab 3: Sistem Pertidaksamaan Linear', cpElement: 'Aljabar' },
  ]);
  assert.equal(incomplete.coveredElements.length, 3);
  assert.deepEqual(incomplete.missingElements, ['Analisis Data dan Peluang']);
  assert.equal(incomplete.coveragePercent, 75);

  const complete = evaluateCpElementCoverage(officialElements, [
    { title: 'Bab 1: Bilangan Berpangkat', cpElement: 'Bilangan' },
    { title: 'Bab 2: Persamaan & Fungsi Kuadrat', cpElement: 'Aljabar dan Fungsi' },
    { title: 'Bab 3: Perbandingan Trigonometri', cpElement: 'Geometri' },
    { title: 'Bab 4: Statistika & Diagram Box Plot', cpElement: 'Analisis Data dan Peluang' },
  ]);
  assert.equal(complete.coveredElements.length, 4);
  assert.deepEqual(complete.missingElements, []);
  assert.equal(complete.coveragePercent, 100);
});
