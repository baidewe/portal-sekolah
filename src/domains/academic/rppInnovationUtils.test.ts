import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildRppInnovationPromptBlock,
  formatRppModelWithInnovationLabel,
  validateRppInnovation,
} from './rppInnovationUtils';

test('validateRppInnovation allows none/empty innovation cleanly', () => {
  assert.equal(validateRppInnovation(undefined).valid, true);
  assert.equal(validateRppInnovation({ mode: 'none', name: '', designSteps: '' }).valid, true);
  assert.equal(validateRppInnovation({ mode: 'none' }).normalized, undefined);
});

test('validateRppInnovation strictly requires name AND concrete designSteps when innovating', () => {
  // Missing name
  const noName = validateRppInnovation({
    mode: 'inject',
    name: '',
    designSteps: '1. Siswa membuat poster konsep. 2. Kelompok berkeliling memberi catatan umpan balik.',
  });
  assert.equal(noName.valid, false);
  assert.match(noName.error || '', /Nama model/i);

  // Missing or too-short designSteps (procedural requirement!)
  const noSteps = validateRppInnovation({
    mode: 'inject',
    name: 'Gallery Walk',
    designSteps: '',
  });
  assert.equal(noSteps.valid, false);
  assert.match(noSteps.error || '', /wajib menuliskan langkah/i);

  const shortSteps = validateRppInnovation({
    mode: 'standalone',
    name: 'Design Thinking',
    designSteps: 'Diskusi saja',
  });
  assert.equal(shortSteps.valid, false);
  assert.match(shortSteps.error || '', /wajib menuliskan langkah/i);

  // Valid inject
  const okInject = validateRppInnovation({
    mode: 'inject',
    name: 'Gallery Walk',
    targetStage: 'STAGE_5_TRANSFER',
    designSteps: '1. Tiap kelompok menempel hasil solusi di dinding. 2. 2 anggota berkunjung & memberi sticky note kritik membangun. 3. Kembali ke kelompok untuk revisi.',
    mediaOrOutput: 'Kertas plano dan sticky notes 2 warna',
  });
  assert.equal(okInject.valid, true);
  assert.equal(okInject.normalized?.mode, 'inject');
  assert.equal(okInject.normalized?.targetStage, 'STAGE_5_TRANSFER');

  // Valid standalone
  const okStandalone = validateRppInnovation({
    mode: 'standalone',
    name: 'Model 4M Budaya Lokal',
    designSteps: '1. Mengamati fenomena lokal desa. 2. Menanya pola matematisnya. 3. Merancang solusi kontekstual. 4. Mengomunikasikan karya di depan kelas.',
  });
  assert.equal(okStandalone.valid, true);
  assert.equal(okStandalone.normalized?.mode, 'standalone');
  assert.equal(okStandalone.normalized?.targetStage, 'ALL');
});

test('formatRppModelWithInnovationLabel and buildRppInnovationPromptBlock format both modes accurately', () => {
  const inject = validateRppInnovation({
    mode: 'inject',
    name: 'Gallery Walk',
    targetStage: 'STAGE_2_CONCRETE',
    designSteps: '1. Kelompok memajang hasil observasi awal. 2. Siswa berotasi 5 menit tiap pos mencatat pola berbeda.',
  }).normalized!;

  assert.equal(
    formatRppModelWithInnovationLabel('Problem-Based Learning (PBL)', inject),
    'Problem-Based Learning (PBL) + Injeksi: Gallery Walk'
  );
  const injectPrompt = buildRppInnovationPromptBlock(inject, 'Problem-Based Learning (PBL)', 'rpp');
  assert.match(injectPrompt, /MODE INJEKSI KE MODEL UTAMA/);
  assert.match(injectPrompt, /Gallery Walk/);
  assert.match(injectPrompt, /Bagian B/);

  const standalone = validateRppInnovation({
    mode: 'standalone',
    name: 'Design Thinking',
    designSteps: '1. Empathize wawancara masalah. 2. Define rumusan inti. 3. Ideate gagasan. 4. Prototype purwarupa. 5. Test umpan balik.',
  }).normalized!;

  assert.equal(
    formatRppModelWithInnovationLabel('Problem-Based Learning (PBL)', standalone),
    'Design Thinking (Model Inovasi Mandiri)'
  );
  const standaloneLkpdPrompt = buildRppInnovationPromptBlock(standalone, 'Problem-Based Learning (PBL)', 'lkpd');
  assert.match(standaloneLkpdPrompt, /MODE BERDIRI SENDIRI/);
  assert.match(standaloneLkpdPrompt, /LKPD TERSINKRON/);
  assert.match(standaloneLkpdPrompt, /Empathize wawancara masalah/);
});
