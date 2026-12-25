import test from 'node:test';
import assert from 'node:assert/strict';
import {
  sanitizeScienceText,
  deepSanitizeScienceObject,
  detectBrokenFormulaIssues,
} from './scienceTextSanitizer';
import {
  isScienceFormulaSubject,
  buildRppSkillPrompt,
  validateAndNormalizeStructuredRpp,
  CANONICAL_SYNC_STAGES,
  BuildRppPromptInput,
} from './rppSkillEngine';
import {
  buildSyncedLkpdPrompt,
  validateAndNormalizeStructuredLkpd,
} from './lkpdSkillEngine';

const sampleMeta: BuildRppPromptInput = {
  groundingPromptText: 'Sekolah SMA Islam Diponegoro Wagir.',
  verbatimCpText: 'Menyelesaikan masalah yang berkaitan dengan persamaan kuadrat.',
  schoolName: 'SMA Islam Diponegoro Wagir',
  teacherName: 'Bapak Romeo',
  principalName: 'Kepala Sekolah',
  subject: 'MAT WAJIB',
  className: 'X',
  phase: 'E',
  semester: 'Genap',
  academicYear: '2026/2027',
  topic: 'Persamaan Kuadrat',
  pertemuan: 1,
  jpCount: 2,
  jpMinutes: 45,
  kktp: 75,
  format: 'rpm_deep_learning',
  pedagogicalModel: 'pbl',
  classroomMode: 'proyektor_digital',
  differentiationMode: 'heterogen_3_level',
};

test('isScienceFormulaSubject recognizes abbreviated Math, Physics, Chemistry, and Biology', () => {
  assert.equal(isScienceFormulaSubject('MAT WAJIB'), true);
  assert.equal(isScienceFormulaSubject('MAT. LANJUT'), true);
  assert.equal(isScienceFormulaSubject('Matematika'), true);
  assert.equal(isScienceFormulaSubject('Fisika'), true);
  assert.equal(isScienceFormulaSubject('Kimia'), true);
  assert.equal(isScienceFormulaSubject('Biologi'), true);
  assert.equal(isScienceFormulaSubject('IPA Terpadu'), true);
  assert.equal(isScienceFormulaSubject('Bahasa Indonesia'), false);
  assert.equal(isScienceFormulaSubject('Sejarah'), false);
});

test('sanitizeScienceText repairs JSON-eaten LaTeX control characters and over-escaped commands', () => {
  // Simulate JSON.parse having eaten single backslashes: \frac, \times, \beta, \rightarrow, \neq
  const brokenMath = 'Rumus: $\x0crac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}$ dan $2 \times 3 = 6$, sudut $\x08eta$, arah $\rightarrow$ serta $a \neq 0$.';
  const fixed = sanitizeScienceText(brokenMath);
  assert.equal(fixed.includes('\\frac'), true);
  assert.equal(fixed.includes('\\times'), true);
  assert.equal(fixed.includes('\\beta'), true);
  assert.equal(fixed.includes('\\rightarrow'), true);
  assert.equal(fixed.includes('\\neq'), true);
  assert.deepEqual(detectBrokenFormulaIssues(fixed), []);

  // Chemistry & Biology equations
  const bioChem = sanitizeScienceText('Fotosintesis: \\\\ce{6CO2 + 6H2O -> C6H12O6 + 6O2} dan \\ce H2O.');
  assert.equal(bioChem.includes('\\ce{6CO2 + 6H2O -> C6H12O6 + 6O2}'), true);
  assert.equal(bioChem.includes('\\ce{H2O}'), true);
  assert.deepEqual(detectBrokenFormulaIssues(bioChem), []);
});

test('detectBrokenFormulaIssues flags unbalanced delimiters and braces', () => {
  const badDollar = detectBrokenFormulaIssues('Nilai $x + 2 = 5 tanpa tutup');
  assert.equal(badDollar.length > 0, true);

  const badBrace = detectBrokenFormulaIssues('Pecahan $\\frac{1}{2$ rusak');
  assert.equal(badBrace.length > 0, true);

  const cleanCurrency = detectBrokenFormulaIssues('Harga buku Rp 50.000 atau $10 untuk impor.');
  assert.deepEqual(cleanCurrency, []);
});

test('deepSanitizeScienceObject recursively repairs nested objects and arrays', () => {
  const input = {
    a: 'Gaya $F = m \times a$',
    nested: ['Pecahan $\x0crac{1}{2}$', { formula: '\\\\ce{2H2 + O2 -> 2H2O}' }],
  };
  const out = deepSanitizeScienceObject(input);
  assert.equal(out.a, 'Gaya $F = m \\times a$');
  assert.equal(out.nested[0], 'Pecahan $\\frac{1}{2}$');
  assert.equal((out.nested[1] as any).formula, '\\ce{2H2 + O2 -> 2H2O}');
});

test('RPP Engine defaults to GASING x BBL x Deep Learning with EYD V + STEM rules and 5 Sync IDs', () => {
  const prompt = buildRppSkillPrompt(sampleMeta);
  assert.equal(prompt.includes('STAGE_1_GATE'), true);
  assert.equal(prompt.includes('STAGE_5_TRANSFER'), true);
  assert.equal(prompt.includes('DIFF_SUPPORT'), true);
  assert.equal(prompt.includes('DIFF_ENRICHMENT'), true);
  assert.equal(prompt.includes('EYD Edisi V'), true);
  assert.equal(prompt.includes('MATEMATIKA, FISIKA, KIMIA, BIOLOGI'), true);

  const rpp = validateAndNormalizeStructuredRpp(
    {
      judulRpp: 'Persamaan Kuadrat Kontekstual',
      desainPembelajaran: {
        tujuanPembelajaran: ['Peserta didik mampu memodelkan persamaan kuadrat $ax^2 + bx + c = 0$.'],
      },
      pengalamanBelajar: [
        { tahap: 'Pendahuluan', syncId: 'STAGE_1_GATE', durasiMenit: 10, aktivitasGuru: ['Cek prasyarat'], aktivitasMurid: ['Merespons'] },
        { tahap: 'Memahami', syncId: 'STAGE_2_CONCRETE', durasiMenit: 20, aktivitasGuru: ['Eksplorasi pola'], aktivitasMurid: ['Mengamati pola'] },
        { tahap: 'Mengaplikasi', syncId: 'STAGE_3_ABSTRACT', durasiMenit: 25, aktivitasGuru: ['Kenalkan rumus $\x0crac{-b}{2a}$'], aktivitasMurid: ['Berlatih'] },
        { tahap: 'Merefleksi', syncId: 'STAGE_4_REFLEX', durasiMenit: 15, aktivitasGuru: ['Mencongak'], aktivitasMurid: ['Cek Mandiri'] },
        { tahap: 'Penutup', syncId: 'STAGE_5_TRANSFER', durasiMenit: 20, aktivitasGuru: ['Misi Dunia Nyata'], aktivitasMurid: ['Menyelesaikan misi'] },
      ],
    },
    sampleMeta
  );

  assert.equal(rpp.pedagogicalStyle, 'gasing_bbl_dl');
  assert.equal(rpp.pengalamanBelajar.length, 5);
  assert.deepEqual(
    rpp.pengalamanBelajar.map((s) => s.syncId),
    CANONICAL_SYNC_STAGES.map((c) => c.syncId)
  );
  assert.equal(
    rpp.pengalamanBelajar.reduce((acc, s) => acc + s.durasiMenit, 0),
    90
  );
  // Repaired JSON-eaten \frac in Stage 3
  assert.equal(rpp.pengalamanBelajar[2].aktivitasGuru[0].includes('\\frac{-b}{2a}'), true);
  // 4-stage formative non-grading checklist & 3 mandatory summative criteria
  assert.equal(rpp.observasiFormatif?.length, 4);
  assert.equal(rpp.asesmen.rubrikKktp.length, 3);
  assert.equal(rpp.asesmen.rubrikKktp[0].aspek.includes('GASING'), true);
  assert.equal(rpp.validationChecklist?.every((v) => v.passed), true);
});

test('Synced LKPD Engine locks TP, pairs all 5 Sync IDs, enforces Hint Box + Cek Mandiri + Level Bos + clean audit', () => {
  const rpp = validateAndNormalizeStructuredRpp(
    {
      judulRpp: 'Persamaan Kuadrat Kontekstual',
      desainPembelajaran: {
        tujuanPembelajaran: ['Peserta didik mampu memodelkan dan menyelesaikan persamaan kuadrat pada lintasan parabola.'],
      },
    },
    sampleMeta
  );

  const lkpdPrompt = buildSyncedLkpdPrompt(rpp, 'Gunakan konteks olahraga basket');
  assert.equal(lkpdPrompt.includes('STAGE_1_GATE'), true);
  assert.equal(lkpdPrompt.includes('DIFF_SUPPORT'), true);
  assert.equal(lkpdPrompt.includes('Tantangan Level Bos'), true);
  assert.equal(lkpdPrompt.includes('EYD Edisi V'), true);
  assert.equal(lkpdPrompt.includes('Gunakan konteks olahraga basket'), true);

  const lkpd = validateAndNormalizeStructuredLkpd(
    {
      judulLkpd: 'LKPD Persamaan Kuadrat Kontekstual',
      tahapanLkpd: [
        { syncId: 'STAGE_1_GATE', aktivitasAtauSoal: ['Hitung luas persegi panjang 4 m x 3 m tanpa rumus kuadrat.'] },
        { syncId: 'STAGE_2_CONCRETE', aktivitasAtauSoal: ['Amati pola pertambahan luas taman pada tabel.'] },
        { syncId: 'STAGE_3_ABSTRACT', aktivitasAtauSoal: ['Gunakan rumus $x_{1,2} = \x0crac{-b \\pm \\sqrt{b^2-4ac}}{2a}$.'] },
        { syncId: 'STAGE_4_REFLEX', aktivitasAtauSoal: ['Tentukan akar dari $x^2 - 9 = 0$ secara cepat!'] },
        { syncId: 'STAGE_5_TRANSFER', aktivitasAtauSoal: ['Selesaikan kasus lintasan bola basket setinggi $h(t) = -5t^2 + 10t + 2$.'] },
      ],
    },
    rpp
  );

  assert.deepEqual(lkpd.tujuanPembelajaran, rpp.desainPembelajaran.tujuanPembelajaran);
  assert.equal(lkpd.tahapanLkpd.length, 5);
  assert.deepEqual(
    lkpd.tahapanLkpd.map((s) => s.syncId),
    CANONICAL_SYNC_STAGES.map((c) => c.syncId)
  );
  // Check exact minute sync
  assert.deepEqual(
    lkpd.tahapanLkpd.map((s) => s.estimasiMenit),
    rpp.pengalamanBelajar.map((s) => s.durasiMenit)
  );
  // Check repaired formula in stage 3
  assert.equal(lkpd.tahapanLkpd[2].aktivitasAtauSoal[0].includes('\\frac{-b'), true);
  // Check Hint Boxes (STAGE_2 & STAGE_3), Cek Mandiri (STAGE_4), Kriteria Sukses & Tantangan Level Bos (STAGE_5)
  assert.ok(lkpd.tahapanLkpd[1].hintBox);
  assert.ok(lkpd.tahapanLkpd[2].hintBox);
  assert.ok(lkpd.tahapanLkpd[3].cekMandiri);
  assert.ok(lkpd.tahapanLkpd[4].kriteriaSukses && lkpd.tahapanLkpd[4].kriteriaSukses.length >= 3);
  assert.ok(lkpd.tahapanLkpd[4].tantanganLevelBos);
  // Check full syncAudit green
  assert.equal(lkpd.syncAudit.allFiveSyncIdsPaired, true);
  assert.equal(lkpd.syncAudit.timeAllocationMatchesRpp, true);
  assert.equal(lkpd.syncAudit.formalFormulaDeferredToStage3, true);
  assert.equal(lkpd.syncAudit.formativeSummativeSeparated, true);
  assert.equal(lkpd.syncAudit.differentiationBoxesSynced, true);
  assert.equal(lkpd.syncAudit.formulaTextClean, true);
});
