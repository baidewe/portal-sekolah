import test from 'node:test';
import assert from 'node:assert/strict';
import {
  sanitizeScienceText,
  deepSanitizeScienceObject,
  detectBrokenFormulaIssues,
} from './scienceTextSanitizer';
import {
  parseScienceSegments,
  renderLatexToHtml,
} from '../src/components/shared/scienceMathParser';
import {
  isScienceFormulaSubject,
  resolvePhaseCalibration,
  resolveSubjectDiscipline,
  PPA2025_PEDAGOGICAL_MODELS,
  buildMultiMeetingProgressionPlan,
  buildRppSkillPrompt,
  selectRelevantVerbatimCpText,
  parseLockedProtaTps,
  reconcileProtaTujuanPembelajaran,
  validateAndNormalizeStructuredRpp,
  CANONICAL_SYNC_STAGES,
  BuildRppPromptInput,
} from './rppSkillEngine';
import { buildPpa2025ProtaPromesRuleBlock } from './ppa2025RuleBase';
import {
  buildSyncedLkpdPrompt,
  resolveLkpdStageMeetingLabel,
  validateAndNormalizeStructuredLkpd,
} from './lkpdSkillEngine';
import { extractProtaChapterOptions } from '../src/domains/academic/protaPromesTypes';
import { extractProtaTpOptions } from '../src/domains/academic/raportUtils';
import { sanitizeSafeDiagramSvg } from '../src/components/shared/svgDiagramSanitizer';
import {
  SUPPORTED_GEMINI_MODELS,
  resolveAiTaskTier,
  buildCandidateModelsForTier,
  rankModelsForTier,
} from './aiGateway';
import {
  extractJsonObjectFromRawText,
  wrapPromptForExternalGeminiChat,
} from './teacherAiApi';
import {
  isStudentPresentInAttendanceRecord,
  isWithinReflectionWindow,
  anonymizeLessonReflectionForReader,
} from './firestoreApi';
import {
  summarizeReflectionsBySession,
  summarizeMonthlyTeacherSatisfaction,
  isMeaningfulReflectionNote,
  groupAnonymousNotes,
  type LessonReflection,
} from '../src/domains/student/studentEngagementService';
import {
  sanitizeAndShuffleQualitativePool,
  buildQualitativeReflectionSummaryPrompt,
  buildDeterministicFallbackSummary,
} from './reflectionSummaryEngine';
import {
  isUploadExtensionAllowed,
  canUserDeleteStoragePath,
  sanitizeRelativeStoragePath,
} from './storageApi';
import { sanitizeRichHtml } from '../src/components/shared/htmlSanitizer';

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

test('resolvePhaseCalibration distinguishes Fase A-C, Fase D, and Fase E-F (SMA)', () => {
  const sd = resolvePhaseCalibration('B');
  assert.equal(sd.band, 'fase_A_to_C');
  assert.equal(sd.mencongakMode, 'Aritmetika Dasar');

  const smp = resolvePhaseCalibration('D');
  assert.equal(smp.band, 'fase_D');
  assert.equal(smp.mencongakMode, 'Transisi Aljabar dan Pola');

  const sma = resolvePhaseCalibration('E');
  assert.equal(sma.band, 'fase_E_to_F');
  assert.equal(sma.mencongakMode, 'Rapid Intuition dan Estimasi');
  assert.equal(sma.concreteType.includes('finansial'), true);
});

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
  const brokenMath = 'Rumus: $\x0crac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}$ dan $2 \times 3 = 6$, sudut $\x08eta$, arah $\rightarrow$ serta $a \neq 0$.';
  const fixed = sanitizeScienceText(brokenMath);
  assert.equal(fixed.includes('\\frac'), true);
  assert.equal(fixed.includes('\\times'), true);
  assert.equal(fixed.includes('\\beta'), true);
  assert.equal(fixed.includes('\\rightarrow'), true);
  assert.equal(fixed.includes('\\neq'), true);
  assert.deepEqual(detectBrokenFormulaIssues(fixed), []);

  const bioChem = sanitizeScienceText('Fotosintesis: \\\\ce{6CO2 + 6H2O -> C6H12O6 + 6O2} dan \\ce H2O.');
  assert.equal(bioChem.includes('\\ce{6CO2 + 6H2O -> C6H12O6 + 6O2}'), true);
  assert.equal(bioChem.includes('\\ce{H2O}'), true);
  assert.deepEqual(detectBrokenFormulaIssues(bioChem), []);
});

test('detectBrokenFormulaIssues flags unbalanced delimiters and braces', () => {
  assert.equal(detectBrokenFormulaIssues('Nilai $x + 2 = 5 tanpa tutup').length > 0, true);
  assert.equal(detectBrokenFormulaIssues('Pecahan $\\frac{1}{2$ rusak').length > 0, true);
  assert.deepEqual(detectBrokenFormulaIssues('Harga buku Rp 50.000 atau $10 untuk impor.'), []);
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

test('RPP Engine v1.2-complete embeds Phase Calibration, Guardrails, 15/25/20/15/25% timing, friendly Bagian A-E labels, EYD V + STEM', () => {
  const prompt = buildRppSkillPrompt(sampleMeta);
  assert.equal(prompt.includes('Rapid Intuition dan Estimasi'), true);
  assert.equal(prompt.includes('GASING_01_NO_JARGON_FIRST'), true);
  assert.equal(prompt.includes('SYNC_01_STRICT_MAPPING'), true);
  assert.equal(prompt.includes('SYNC_ID_RENDERING'), true);
  assert.equal(prompt.includes('EYD Edisi V'), true);
  assert.equal(prompt.includes('MATEMATIKA, FISIKA, KIMIA, BIOLOGI'), true);

  // Default timing when AI omits stages should follow 15/25/20/15/25 on 100 minutes = 15,25,20,15,25
  const rpp100 = validateAndNormalizeStructuredRpp({}, { ...sampleMeta, jpCount: 2, jpMinutes: 50 });
  assert.deepEqual(
    rpp100.pengalamanBelajar.map((s) => s.durasiMenit),
    [15, 25, 20, 15, 25]
  );

  const rpp = validateAndNormalizeStructuredRpp(
    {
      judulRpp: 'Persamaan Kuadrat Kontekstual',
      desainPembelajaran: {
        tujuanPembelajaran: ['Peserta didik mampu memodelkan persamaan kuadrat $ax^2 + bx + c = 0$.'],
      },
      pengalamanBelajar: [
        { tahap: 'Pendahuluan', syncId: 'STAGE_1_GATE', durasiMenit: 14, aktivitasGuru: ['Cek prasyarat'], aktivitasMurid: ['Merespons'] },
        { tahap: 'Memahami', syncId: 'STAGE_2_CONCRETE', durasiMenit: 22, aktivitasGuru: ['Eksplorasi pola'], aktivitasMurid: ['Mengamati pola'] },
        { tahap: 'Mengaplikasi', syncId: 'STAGE_3_ABSTRACT', durasiMenit: 18, aktivitasGuru: ['Kenalkan rumus $\x0crac{-b}{2a}$'], aktivitasMurid: ['Berlatih'] },
        { tahap: 'Merefleksi', syncId: 'STAGE_4_REFLEX', durasiMenit: 14, aktivitasGuru: ['Mencongak'], aktivitasMurid: ['Cek Mandiri'] },
        { tahap: 'Penutup', syncId: 'STAGE_5_TRANSFER', durasiMenit: 22, aktivitasGuru: ['Misi Dunia Nyata'], aktivitasMurid: ['Menyelesaikan misi'] },
      ],
    },
    sampleMeta
  );

  assert.equal(rpp.pedagogicalStyle, 'gasing_bbl_dl');
  assert.equal(rpp.phaseCalibration?.band, 'fase_E_to_F');
  assert.equal(rpp.pengalamanBelajar.length, 5);
  assert.deepEqual(
    rpp.pengalamanBelajar.map((s) => s.syncId),
    CANONICAL_SYNC_STAGES.map((c) => c.syncId)
  );
  assert.deepEqual(
    rpp.pengalamanBelajar.map((s) => s.syncLabel),
    [
      'Sinkron LKPD: Bagian A',
      'Sinkron LKPD: Bagian B',
      'Sinkron LKPD: Bagian C',
      'Sinkron LKPD: Bagian D',
      'Sinkron LKPD: Bagian E',
    ]
  );
  assert.equal(rpp.pengalamanBelajar.reduce((acc, s) => acc + s.durasiMenit, 0), 90);
  assert.equal(rpp.pengalamanBelajar[2].aktivitasGuru[0].includes('\\frac{-b}{2a}'), true);
  assert.equal(rpp.observasiFormatif?.length, 4);
  assert.equal(rpp.observasiFormatif?.[0].bagianLabel?.startsWith('Bagian A'), true);
  assert.equal(rpp.asesmen.rubrikKktp.length, 3);
  assert.equal(rpp.asesmen.rubrikKktp[0].aspek, 'Ketepatan Konsep & Pola');
  assert.equal(rpp.identitas.modelPembelajaranLabel, 'Problem-Based Learning (PBL)');
  assert.equal(rpp.validationChecklist?.every((v) => v.passed), true);
});

test('Synced LKPD Engine v1.2-complete renders Bagian A-E formal labels, Pemanasan max 3, Tantangan 60 Detik, Refleksi 1 Kalimat, and clean audit', () => {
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
  assert.equal(lkpdPrompt.includes('SYNC_01_STRICT_MAPPING'), true);
  assert.equal(lkpdPrompt.includes('Bagian A: Pemanasan Cepat'), true);
  assert.equal(lkpdPrompt.includes('Bagian C: Temukan Polanya'), true);
  assert.equal(lkpdPrompt.includes('Bagian D: Tantangan 60 Detik'), true);
  assert.equal(lkpdPrompt.includes('Bagian E: Misi Dunia Nyata'), true);
  assert.equal(lkpdPrompt.includes('EYD Edisi V'), true);

  const lkpd = validateAndNormalizeStructuredLkpd(
    {
      judulLkpd: 'LKPD Persamaan Kuadrat Kontekstual',
      tahapanLkpd: [
        {
          syncId: 'STAGE_1_GATE',
          judulTahap: 'STAGE_1_GATE: Pemanasan Cepat',
          aktivitasAtauSoal: ['Soal 1', 'Soal 2', 'Soal 3', 'Soal 4 berlebih harus dipotong'],
        },
        { syncId: 'STAGE_2_CONCRETE', aktivitasAtauSoal: ['Amati pola pertambahan luas taman pada tabel.'] },
        { syncId: 'STAGE_3_ABSTRACT', aktivitasAtauSoal: ['Lengkapi: rumus akar adalah $x_{1,2} = \x0crac{-b \\pm \\sqrt{b^2-4ac}}{2a}$.'] },
        { syncId: 'STAGE_4_REFLEX', aktivitasAtauSoal: ['Tentukan akar dari $x^2 - 9 = 0$ secara cepat!'] },
        { syncId: 'STAGE_5_TRANSFER', aktivitasAtauSoal: ['Selesaikan kasus lintasan bola basket setinggi $h(t) = -5t^2 + 10t + 2$.'] },
      ],
    },
    rpp
  );

  assert.deepEqual(lkpd.tujuanPembelajaran, rpp.desainPembelajaran.tujuanPembelajaran);
  // Raw STAGE_1_GATE stripped & converted to friendly Bagian A..E
  assert.equal(lkpd.tahapanLkpd[0].judulTahap.includes('STAGE_1_GATE'), false);
  assert.equal(lkpd.tahapanLkpd[0].judulTahap.startsWith('Bagian A:'), true);
  assert.equal(lkpd.tahapanLkpd[0].aktivitasAtauSoal.length, 3);
  assert.equal(lkpd.tahapanLkpd[0].statusPemanasanChecklist, true);
  assert.equal(lkpd.tahapanLkpd[3].compactQuickAnswerMode, true);
  assert.ok(lkpd.tahapanLkpd[4].refleksiSatuKalimatPrompt);
  assert.equal(lkpd.tahapanLkpd[2].aktivitasAtauSoal[0].includes('\\frac{-b'), true);
  // All v1.2 syncAudit flags green
  assert.equal(lkpd.syncAudit.allFiveSyncIdsPaired, true);
  assert.equal(lkpd.syncAudit.timeAllocationMatchesRpp, true);
  assert.equal(lkpd.syncAudit.formalFormulaDeferredToStage3, true);
  assert.equal(lkpd.syncAudit.formativeSummativeSeparated, true);
  assert.equal(lkpd.syncAudit.differentiationBoxesSynced, true);
  assert.equal(lkpd.syncAudit.notOnlyMultipleChoice, true);
  assert.equal(lkpd.syncAudit.phaseCalibrationApplied, true);
  assert.equal(lkpd.syncAudit.formulaTextClean, true);
});

test('Regression Screenshot 1, 2, 3: pure numbers $3$, $20$, $1$ never swallow Indonesian prose & \\text{_____} renders cleanly in KaTeX', () => {
  // Screenshot 1 — Kotak Bantuan
  const ss1Hint =
    'Segitiga 1: Sisi depan = $3$ cm, sisi samping = $4$ cm, sisi miring = $5$ cm. Perbandingan sisi depan terhadap sisi miring adalah $\\dfrac{3}{5} = 0{,}6$.';
  const segs1 = parseScienceSegments(ss1Hint);
  const mathSegs1 = segs1.filter((s) => s.type === 'math').map((s) => s.value);
  assert.deepEqual(mathSegs1, ['3', '4', '5', '\\dfrac{3}{5} = 0{,}6']);
  for (const m of mathSegs1) {
    assert.equal(renderLatexToHtml(m, false).error, null);
  }
  assert.deepEqual(detectBrokenFormulaIssues(ss1Hint), []);

  // Screenshot 1 — Bagian C (\text{_____} fill-in-the-blank inside fraction)
  const ss1BlankRaw =
    'Ditulis sebagai $\\sin \\theta = \\dfrac{\\text{sisi depan}}{\\text{_____}}$ dan $\\cos \\theta = \\dfrac{\\text{sisi samping}}{\\text{_____}}$.';
  const ss1BlankClean = sanitizeScienceText(ss1BlankRaw);
  assert.equal(ss1BlankClean.includes('\\underline{\\hspace{1.4cm}}'), true);
  assert.deepEqual(detectBrokenFormulaIssues(ss1BlankClean), []);
  for (const seg of parseScienceSegments(ss1BlankClean)) {
    if (seg.type === 'math') {
      const rendered = renderLatexToHtml(seg.value, seg.displayMode);
      assert.equal(rendered.error, null);
      assert.equal(rendered.html.includes('katex-error'), false);
    }
  }

  // Screenshot 2 — Bagian E Misi Dunia Nyata ($20$ meter ... $30^\circ$)
  const ss2 =
    'Seorang arsitek ingin mengukur tinggi sebuah menara dari jarak mendatar sejauh $20$ meter dari pangkal menara. Jika sudut elevasi dari titik pengamat ke puncak menara tercatat sebesar $30^\\circ$ (diketahui $\\tan 30^\\circ \\approx 0{,}577$), berapakah perkiraan tinggi menara tersebut?';
  const segs2 = parseScienceSegments(ss2);
  const mathSegs2 = segs2.filter((s) => s.type === 'math').map((s) => s.value);
  assert.deepEqual(mathSegs2, ['20', '30^\\circ', '\\tan 30^\\circ \\approx 0{,}577']);
  assert.equal(
    segs2.some((s) => s.type === 'text' && s.value.includes('meter dari pangkal menara')),
    true
  );
  assert.deepEqual(detectBrokenFormulaIssues(ss2), []);

  // Screenshot 3 — Bagian D no. 4 ($1$ inline)
  const ss3 = 'Estimasi cepat: Apakah mungkin nilai $\\sin \\theta$ bernilai lebih besar dari $1$ dalam segitiga siku-siku?';
  const mathSegs3 = parseScienceSegments(ss3).filter((s) => s.type === 'math').map((s) => s.value);
  assert.deepEqual(mathSegs3, ['\\sin \\theta', '1']);
  assert.deepEqual(detectBrokenFormulaIssues(ss3), []);

  // Currency safety preserved
  const currency1 = parseScienceSegments('Harga buku naik dari $100 menjadi $200 tahun ini.');
  assert.equal(currency1.every((s) => s.type === 'text'), true);
  const currency2 = parseScienceSegments('Diskon menarik $100-$150 khusus hari ini.');
  assert.equal(currency2.every((s) => s.type === 'text'), true);

  // Real KaTeX error is actually caught by detectBrokenFormulaIssues
  const realBadLatex = detectBrokenFormulaIssues('Rumus salah $\\notarealcommand{123}$');
  assert.equal(realBadLatex.length > 0, true);
});

test('Regression New Screenshots: bare \\dfrac, stray \\text{}, bare \\theta, glued $3$, and duplicate 1. 1. numbering', () => {
  // Glued inline $ in RPP Asesmen Awal
  const glued = sanitizeScienceText(
    'Sebutkan sisi di depan sudut $\\alpha$pada segitiga! Jika sisi tegak adalah$3$dan alas adalah$4$?'
  );
  assert.equal(glued.includes('$\\alpha$ pada'), true);
  assert.equal(glued.includes('adalah $3$ dan'), true);
  assert.equal(glued.includes('adalah $4$?'), true);

  // Bare \dfrac{3}{5} = 0{,}6 outside $...$ in LKPD Kotak Bantuan
  const bareFrac = 'Perbandingan depan dan miring adalah \\dfrac{3}{5} = 0{,}6.';
  const segsFrac = parseScienceSegments(bareFrac);
  assert.equal(
    segsFrac.some((s) => s.type === 'math' && s.value === '\\dfrac{3}{5}'),
    true
  );
  assert.equal(
    segsFrac.some((s) => s.type === 'text' && s.value.includes('= 0,6.')),
    true
  );
  const cleanFrac = sanitizeScienceText(bareFrac);
  assert.equal(cleanFrac.includes('$\\dfrac{3}{5}$'), true);
  assert.equal(cleanFrac.includes('0{,}6'), false);

  // Stray \text{...} and bare \theta in LKPD Bagian C prose
  const strayText =
    'Berdasarkan tabel di Bagian B, perbandingan antara \\text{sisi depan} dan \\text{sisi miring} dinamakan \\text{sinus sudut } \\theta, yang dituliskan sebagai $\\sin \\theta = \\dfrac{\\text{sisi depan}}{\\dots}$.';
  const cleanStray = sanitizeScienceText(strayText);
  assert.equal(cleanStray.includes('perbandingan antara sisi depan dan sisi miring'), true);
  assert.equal(cleanStray.includes('dinamakan sinus sudut  $\\theta$'), true);
  assert.deepEqual(detectBrokenFormulaIssues(cleanStray), []);

  // Leading "1. " stripped from LKPD aktivitasAtauSoal to prevent "1. 1."
  const rpp = validateAndNormalizeStructuredRpp({}, sampleMeta);
  const lkpd = validateAndNormalizeStructuredLkpd(
    {
      tahapanLkpd: [
        { syncId: 'STAGE_3_ABSTRACT', aktivitasAtauSoal: ['1. Kalimat rumpang pertama', '2. Kalimat rumpang kedua'] },
      ],
    },
    rpp
  );
  assert.equal(lkpd.tahapanLkpd[2].aktivitasAtauSoal[0], 'Kalimat rumpang pertama');
  assert.equal(lkpd.tahapanLkpd[2].aktivitasAtauSoal[1], 'Kalimat rumpang kedua');
});

test('PPA 2025 Rule Base: 8 official pedagogical models & Subject Discipline Adapters (Kimia Johnstone, Biologi Struktur-Fungsi, Fisika SI, Bahasa)', () => {
  // All 8 official PPA 2025 models exist with Bagian A-E mappings
  const modelKeys = Object.keys(PPA2025_PEDAGOGICAL_MODELS);
  assert.deepEqual(modelKeys.sort(), [
    'ctl_stem',
    'discovery',
    'game_based',
    'genre_based',
    'kolaboratif',
    'pbl',
    'pjbl',
    'praktikum',
  ]);

  // Kimia: Segitiga Johnstone + IUPAC + K3
  const chem = resolveSubjectDiscipline('Kimia');
  assert.equal(chem.id, 'kimia');
  assert.equal(chem.disciplinePromptRules.includes('Segitiga Johnstone'), true);
  assert.equal(chem.disciplinePromptRules.includes('K3'), true);

  // Biologi: Struktur-Fungsi + Rapid Association (no rigid hitung) + Binomial + Punnett + DNA monospace
  const bio = resolveSubjectDiscipline('Biologi');
  assert.equal(bio.id, 'biologi');
  assert.equal(bio.stage4NameOverride.includes('Rapid Association'), true);
  assert.equal(bio.disciplinePromptRules.includes('Punnett Square'), true);
  assert.equal(bio.disciplinePromptRules.includes('*Homo sapiens*'), true);

  // Fisika: Satuan SI, analisis dimensi, FBD, analisis galat
  const phys = resolveSubjectDiscipline('Fisika');
  assert.equal(phys.id, 'fisika');
  assert.equal(phys.disciplinePromptRules.includes('analisis dimensi'), true);
  assert.equal(phys.disciplinePromptRules.includes('Diagram Benda Bebas'), true);

  // Bahasa: Genre-Based non-formula adapter
  const lang = resolveSubjectDiscipline('BHS. INDONESIA');
  assert.equal(lang.id, 'bahasa');
  assert.equal(lang.isStemFormula, false);

  // RPP prompt for Biologi + Praktikum embeds PPA 2025 core rules + Biologi adapter + Praktikum Bagian A-E mapping
  const bioPrompt = buildRppSkillPrompt({
    ...sampleMeta,
    subject: 'Biologi',
    topic: 'Fotosintesis',
    pedagogicalModel: 'praktikum',
  });
  assert.equal(bioPrompt.includes('PPA 2025 Hal. 6'), true);
  assert.equal(bioPrompt.includes('Rapid Association'), true);
  assert.equal(bioPrompt.includes('Praktikum / Percobaan Ilmiah'), true);
  assert.equal(bioPrompt.includes('[VISUAL_SPEC]'), true);
});

test('STEM Formatting v2.0-mipa: auto-fixes Unicode in LaTeX, Indonesian decimals 0,5 -> 0{,}5, and IUPAC ion order Fe^{+3} -> Fe^{3+}', () => {
  const dirtyMipa =
    'Kecepatan cahaya $3,0 × 10²\\ \\mathrm{m/s}$, suhu $25°\\mathrm{C}$, ion $\\mathrm{Fe^{+3}}$ dan $\\mathrm{SO_4^{-2}}$, kesetimbangan $\\mathrm{N_2(g)} + 3\\mathrm{H_2(g)} ⇌ 2\\mathrm{NH_3(g)}$, spesies *Oryza sativa*, sekuens `5\'-AUG-CGA-UAA-3\'`.';
  const cleaned = sanitizeScienceText(dirtyMipa);
  assert.equal(cleaned.includes('3{,}0 \\times 10^2'), true);
  assert.equal(cleaned.includes('25^\\circ\\mathrm{C}'), true);
  assert.equal(cleaned.includes('\\mathrm{Fe^{3+}}'), true);
  assert.equal(cleaned.includes('\\mathrm{SO_4^{2-}}'), true);
  assert.equal(cleaned.includes('\\rightleftharpoons'), true);
  // Biology binomial italic & DNA monospace preserved intact outside math
  assert.equal(cleaned.includes('*Oryza sativa*'), true);
  assert.equal(cleaned.includes("`5'-AUG-CGA-UAA-3'`"), true);
  // Compiles with 0 KaTeX errors!
  assert.deepEqual(detectBrokenFormulaIssues(cleaned), []);
});

test('Prota/Promes PPA 2025 Hal. 21-24 rule block embeds TP components, Table 3.3 ATP sequencing, Phase Calibration, Discipline hint, and EYD V', () => {
  const matBlock = buildPpa2025ProtaPromesRuleBlock('MAT WAJIB', 'E');
  assert.equal(matBlock.includes('PPA 2025 Hal. 21'), true);
  assert.equal(matBlock.includes('Tabel 3.3 PPA 2025 Hal. 23'), true);
  assert.equal(matBlock.includes('Konkret ke Abstrak'), true);
  assert.equal(matBlock.includes('Hierarki'), true);
  assert.equal(matBlock.includes('Fase E (SMA/MA/SMK)'), true);
  assert.equal(matBlock.includes('Khusus Matematika'), true);
  assert.equal(matBlock.includes('EYD V'), true);
  // Macro Prota/Promes block must NOT bloat with micro RPP/LKPD stages
  assert.equal(matBlock.includes('Tantangan 60 Detik'), false);

  const bioBlock = buildPpa2025ProtaPromesRuleBlock('Biologi', 'F');
  assert.equal(bioBlock.includes('struktur–fungsi'), true);
  assert.equal(bioBlock.includes('*Genus spesies*'), true);

  const langBlock = buildPpa2025ProtaPromesRuleBlock('BHS. INDONESIA', 'E');
  assert.equal(langBlock.includes('tanpa memaksakan istilah rumus'), true);
});

test('Multi-meeting Modul Ajar (Pertemuan 1 s.d. 3) builds 3 SOLO-progressive sessions summing to 270 min & syncs LKPD meeting badges', () => {
  const plan3 = buildMultiMeetingProgressionPlan(1, 3);
  assert.equal(plan3.length, 3);
  assert.equal(plan3[0].bagianSinkronLkpd, 'Bagian A & Bagian B');
  assert.equal(plan3[1].bagianSinkronLkpd, 'Bagian C & Bagian D');
  assert.equal(plan3[2].bagianSinkronLkpd, 'Bagian E (Sumatif)');

  const multiMeta: BuildRppPromptInput = {
    ...sampleMeta,
    pertemuan: 1,
    pertemuanAkhir: 3,
    jpCount: 2,
    jpMinutes: 45,
  };
  const prompt = buildRppSkillPrompt(multiMeta);
  assert.equal(prompt.includes('3 Pertemuan berjenjang'), true);
  assert.equal(prompt.includes('270 menit total'), true);
  assert.equal(prompt.includes('"pertemuanSesi"'), true);

  const rppMulti = validateAndNormalizeStructuredRpp({}, multiMeta);
  assert.equal(rppMulti.identitas.pertemuanKe, 1);
  assert.equal(rppMulti.identitas.pertemuanAkhir, 3);
  assert.equal(rppMulti.identitas.jumlahPertemuan, 3);
  assert.equal(rppMulti.identitas.jpCount, 6);
  assert.equal(rppMulti.identitas.totalMenit, 270);
  assert.equal(rppMulti.pertemuanSesi?.length, 3);
  for (const s of rppMulti.pertemuanSesi || []) {
    const sumSteps = s.langkahPembelajaran.reduce((acc, st) => acc + st.durasiMenit, 0);
    assert.equal(sumSteps, 90);
  }

  // Synced LKPD inherits multi-meeting range & stamps Bagian A-E meeting badges
  const lkpdMulti = validateAndNormalizeStructuredLkpd({}, rppMulti);
  assert.equal(lkpdMulti.identitas.pertemuanKe, 1);
  assert.equal(lkpdMulti.identitas.pertemuanAkhir, 3);
  assert.equal(lkpdMulti.identitas.jumlahPertemuan, 3);
  assert.equal(lkpdMulti.tahapanLkpd[0].pertemuanLabel, 'Pertemuan Ke-1');
  assert.equal(lkpdMulti.tahapanLkpd[1].pertemuanLabel, 'Pertemuan Ke-1');
  assert.equal(lkpdMulti.tahapanLkpd[2].pertemuanLabel, 'Pertemuan Ke-2');
  assert.equal(lkpdMulti.tahapanLkpd[3].pertemuanLabel, 'Pertemuan Ke-2');
  assert.equal(lkpdMulti.tahapanLkpd[4].pertemuanLabel, 'Pertemuan Ke-3');
  assert.equal(resolveLkpdStageMeetingLabel('STAGE_1_GATE', 1, 1), undefined);

  // Prota chapter options compute exact startMeeting..endMeeting per chapter
  const opts = extractProtaChapterOptions(
    [
      {
        id: 'prota1',
        jpPerWeek: 2,
        ganjilAvailableMeetings: 10,
        ganjilAvailableJP: 20,
        chapters: [
          { id: 'c1', semester: 'ganjil', title: 'Bab 1', tps: [{ meetings: 2 }, { meetings: 1 }] },
          { id: 'c2', semester: 'ganjil', title: 'Bab 2', tps: [{ meetings: 3 }] },
        ],
      },
    ],
    'ganjil'
  );
  assert.equal(opts[0].startMeeting, 1);
  assert.equal(opts[0].endMeeting, 3);
  assert.equal(opts[1].startMeeting, 4);
  assert.equal(opts[1].endMeeting, 6);
  assert.equal(opts[1].jpPerMeeting, 2);
});

test('Publisher-grade LKPD: SVG anti-XSS sanitizer, observationTable, errorAnalysisBox, and showCalculationBox', () => {
  // 1. Valid geometric SVG passes and becomes print-responsive
  const cleanSvg = sanitizeSafeDiagramSvg(
    '<svg viewBox="0 0 560 200"><polygon points="40,160 200,160 200,70" fill="#f0f9ff" stroke="#1e3a5f"/><text x="70" y="150">30°</text></svg>'
  );
  assert.ok(cleanSvg);
  assert.equal(cleanSvg!.includes('<polygon'), true);
  assert.equal(cleanSvg!.includes('max-height:260px'), true);

  // 2. Malicious SVG with script / onload / foreignObject is neutralized or rejected
  const xssSvg = sanitizeSafeDiagramSvg(
    '<svg onload="alert(1)" viewBox="0 0 200 100"><script>alert(2)</script><line x1="0" y1="0" x2="100" y2="100" onclick="evil()"/></svg>'
  );
  assert.ok(xssSvg);
  assert.equal(xssSvg!.includes('script'), false);
  assert.equal(xssSvg!.includes('onload'), false);
  assert.equal(xssSvg!.includes('onclick'), false);

  const badHtmlSvg = sanitizeSafeDiagramSvg('<svg><img src="x" onerror="alert(1)"/></svg>');
  assert.equal(badHtmlSvg, null);

  // 3. LKPD engine normalizes observationTable, diagramSvg, errorAnalysisBox, and showCalculationBox
  const rpp = validateAndNormalizeStructuredRpp({}, sampleMeta);
  const lkpdPrompt = buildSyncedLkpdPrompt(rpp);
  assert.equal(lkpdPrompt.includes('observationTable'), true);
  assert.equal(lkpdPrompt.includes('diagramSvg'), true);
  assert.equal(lkpdPrompt.includes('errorAnalysisBox'), true);

  const lkpd = validateAndNormalizeStructuredLkpd(
    {
      tahapanLkpd: [
        { syncId: 'STAGE_1_GATE', aktivitasAtauSoal: ['Cek sudut siku-siku'] },
        {
          syncId: 'STAGE_2_CONCRETE',
          diagramSvg:
            '<svg viewBox="0 0 400 180"><polygon points="20,150 180,150 180,50" stroke="#1e3a5f" fill="none"/></svg>',
          diagramCaption: 'Gambar 1. Segitiga siku-siku untuk diukur.',
          observationTable: {
            caption: 'Tabel 1. Pengukuran Segitiga',
            headers: ['Segitiga', 'x (cm)', 'y (cm)', 'r (cm)'],
            rows: [
              ['A (Kecil)', '', '', ''],
              ['B (Sedang)', '', '', ''],
            ],
          },
          aktivitasAtauSoal: ['Ukur sisi segitiga dan lengkapi Tabel 1.'],
        },
        {
          syncId: 'STAGE_3_ABSTRACT',
          errorAnalysisBox: {
            judul: 'Analisis Kesalahan Dimas',
            kutipanSiswa: 'Dimas menulis $\\sin \\theta = \\frac{8}{10}$ padahal sisi depan adalah $6$ cm.',
            pertanyaanAnalisis: 'Di mana letak kekeliruan Dimas?',
          },
          showCalculationBox: true,
          aktivitasAtauSoal: ['Lengkapi rumus perbandingan sisi.'],
        },
        { syncId: 'STAGE_4_REFLEX', aktivitasAtauSoal: ['Tebak cepat nilai $\\sin 30^\\circ$.'] },
        { syncId: 'STAGE_5_TRANSFER', aktivitasAtauSoal: ['Selesaikan pengukuran lapangan.'] },
      ],
    },
    rpp
  );

  assert.ok(lkpd.tahapanLkpd[1].diagramSvg?.includes('<polygon'));
  assert.equal(lkpd.tahapanLkpd[1].diagramCaption, 'Gambar 1. Segitiga siku-siku untuk diukur.');
  assert.equal(lkpd.tahapanLkpd[1].observationTable?.headers.length, 4);
  assert.equal(lkpd.tahapanLkpd[1].observationTable?.rows.length, 2);
  assert.equal(lkpd.tahapanLkpd[2].errorAnalysisBox?.judul, 'Analisis Kesalahan Dimas');
  assert.equal(lkpd.tahapanLkpd[2].showCalculationBox, true);
  assert.equal(lkpd.tahapanLkpd[4].showCalculationBox, true);
  assert.equal(lkpd.syncAudit.formulaTextClean, true);
});

test('Option A Smart Tier Routing: prioritizes Pro/Flash for reasoning tasks (RPP/LKPD) and Flash-Lite for standard tasks', () => {
  // 1. Supported models list includes Gemini Pro options
  assert.ok(SUPPORTED_GEMINI_MODELS.some((m) => m.id === 'gemini-2.5-pro'));
  assert.ok(SUPPORTED_GEMINI_MODELS.some((m) => m.id === 'gemini-pro-latest'));

  // 2. Task tier resolver distinguishes heavy precision vs standard tasks
  assert.equal(resolveAiTaskTier('teacher_rpp_skill'), 'reasoning');
  assert.equal(resolveAiTaskTier('teacher_lkpd_synced'), 'reasoning');
  assert.equal(resolveAiTaskTier('teacher_suggest_promes'), 'reasoning');
  assert.equal(resolveAiTaskTier('teacher_draft_student_note'), 'standard');
  assert.equal(resolveAiTaskTier('analyze_calendar'), 'standard');

  // 3. Discovered live models ranked per tier
  const discovered = [
    'gemini-2.5-flash-lite',
    'gemini-2.5-flash',
    'gemini-2.5-pro',
    'gemini-flash-lite-latest',
    'gemini-flash-latest',
  ];
  const reasoningOrder = rankModelsForTier(discovered, 'reasoning');
  const standardOrder = rankModelsForTier(discovered, 'standard');

  // Reasoning puts Flash-latest & 2.5-Pro & 2.5-Flash ABOVE Flash-Lite!
  assert.ok(reasoningOrder.indexOf('gemini-2.5-pro') < reasoningOrder.indexOf('gemini-flash-lite-latest'));
  assert.ok(reasoningOrder.indexOf('gemini-2.5-flash') < reasoningOrder.indexOf('gemini-2.5-flash-lite'));

  // Standard keeps Flash-Lite first to save school API quota
  assert.equal(standardOrder[0], 'gemini-flash-lite-latest');

  // 4. Explicit preferred model always stays at index 0
  const explicit = buildCandidateModelsForTier('gemini-2.5-pro', discovered, 'standard');
  assert.equal(explicit[0], 'gemini-2.5-pro');
});

test('Option B Hybrid Gemini belajar.id: extracts fenced JSON and repairs single-backslash LaTeX commands safely', () => {
  const pastedGeminiReply = [
    'Tentu Bapak/Ibu Guru, berikut hasil JSON LKPD sesuai standar sekolah:',
    '```json',
    '{',
    '  "judulLkpd": "LKPD Trigonometri Segitiga Siku-Siku",',
    '  "rumusContoh": "Nilai $\\sin \\theta = \\dfrac{3}{5} = 0{,}6$ dan $\\frac{4}{5} \\times 10 = 8$ untuk $\\text{sisi depan}$.",',
    '  "catatan": "Koma berlebih aman",',
    '}',
    '```',
    'Semoga bermanfaat untuk pembelajaran besok!',
  ].join('\n');

  // Simulate Gemini web chat emitting single backslashes (\sin, \theta, \dfrac, \frac, \times, \text)
  const rawWithSingleBackslashes = pastedGeminiReply.replace(/\\\\/g, '\\');
  const res = extractJsonObjectFromRawText(rawWithSingleBackslashes);
  assert.equal(res.ok, true);
  if (res.ok) {
    assert.equal(res.data.judulLkpd, 'LKPD Trigonometri Segitiga Siku-Siku');
    assert.ok(String(res.data.rumusContoh).includes('\\dfrac{3}{5}'));
    assert.ok(String(res.data.rumusContoh).includes('\\theta'));
    assert.ok(String(res.data.rumusContoh).includes('\\frac{4}{5}'));
    assert.ok(String(res.data.rumusContoh).includes('\\times'));
    assert.ok(String(res.data.rumusContoh).includes('\\text{sisi depan}'));
  }

  // Wrapper prompt clearly instructs Gemini web chat to output pure ```json block
  const wrapped = wrapPromptForExternalGeminiChat('CORE_PROMPT', 'LKPD Tersinkron');
  assert.ok(wrapped.includes('```json'));
  assert.ok(wrapped.includes('CORE_PROMPT'));

  // Empty or non-JSON input yields friendly error
  const emptyRes = extractJsonObjectFromRawText('   ');
  assert.equal(emptyRes.ok, false);
});

test('extractProtaTpOptions extracts TPs from modern chapters[].tps[], legacy materials[], and doc arrays', () => {
  const modernProta = {
    id: 'prota_1',
    subject: 'MATEMATIKA',
    className: 'X',
    jpPerWeek: 4,
    chapters: [
      {
        id: 'ch_1',
        title: 'Bab 1: Eksponen dan Logaritma',
        semester: 'ganjil',
        tps: [
          { id: 'tp_1a', description: 'Menggeneralisasi sifat bilangan berpangkat', meetings: 2 },
          { id: 'tp_1b', description: 'Menyelesaikan masalah kontekstual logaritma', meetings: 2 },
        ],
      },
      {
        id: 'ch_2',
        title: 'Bab 5: Perbandingan Trigonometri',
        semester: 'genap',
        tps: [
          { id: 'tp_2a', description: 'Menentukan perbandingan trigonometri pada segitiga siku-siku', meetings: 3 },
        ],
      },
    ],
  };

  const allTps = extractProtaTpOptions([modernProta]);
  assert.equal(allTps.length, 3);
  assert.equal(allTps[0].semester, 'Ganjil');
  assert.equal(allTps[2].semester, 'Genap');
  assert.equal(allTps[2].bab, 'Bab 5: Perbandingan Trigonometri');
  assert.ok(allTps[2].label.includes('segitiga siku-siku'));

  const genapOnly = extractProtaTpOptions(modernProta, 'Genap');
  assert.equal(genapOnly.length, 1);
  assert.equal(genapOnly[0].id, 'tp_2a');
});

test('Non-MIPA BSKAP 046/2025 Discipline Adapters (PJOK, Seni Budaya, Bahasa, PAI/PPKn, IPS, Informatika) have zero Math/Calculator bias', () => {
  const pjok = resolveSubjectDiscipline('PJOK');
  assert.equal(pjok.id, 'pjok');
  assert.equal(pjok.isStemFormula, false);
  assert.ok(pjok.disciplinePromptRules.includes('Terampil Bergerak'));
  assert.equal(pjok.workspaceBoxLabel, 'Ruang Sketsa Formasi / Catatan Teknik Gerak');

  const seni = resolveSubjectDiscipline('SENBUD');
  assert.equal(seni.id, 'seni_prakarya');
  assert.equal(seni.isStemFormula, false);
  assert.ok(seni.disciplinePromptRules.includes('Mengalami (Experiencing)'));
  assert.equal(seni.workspaceBoxLabel, 'Ruang Sketsa / Komposisi & Rancangan Karya');

  const pai = resolveSubjectDiscipline('PAI');
  assert.equal(pai.id, 'agama_pancasila');
  assert.ok(pai.disciplinePromptRules.includes('Fikih'));

  const inf = resolveSubjectDiscipline('Informatika');
  assert.equal(inf.id, 'informatika');
  assert.ok(inf.disciplinePromptRules.includes('Berpikir Komputasional'));

  // Validate PJOK RPP + LKPD visible content contains zero "kalkulator" or "mencongak"
  const pjokMeta = { ...sampleMeta, subject: 'PJOK', topic: 'Permainan Bola Basket: Passing & Strategi Tim' };
  const pjokRpp = validateAndNormalizeStructuredRpp({}, pjokMeta);
  const pjokLkpd = validateAndNormalizeStructuredLkpd({}, pjokRpp);
  const pjokVisible = JSON.stringify({
    rppStages: pjokRpp.pengalamanBelajar,
    rppObs: pjokRpp.observasiFormatif,
    rppRubrik: pjokRpp.asesmen.rubrikKktp,
    lkpdStages: pjokLkpd.tahapanLkpd,
  }).toLowerCase();
  assert.equal(pjokVisible.includes('kalkulator'), false);
  assert.equal(pjokVisible.includes('mencongak'), false);
  assert.equal(pjokLkpd.tahapanLkpd[4].workspaceBoxLabel, 'Ruang Sketsa Formasi / Catatan Teknik Gerak');

  // Validate Seni Budaya LKPD workspace label & zero calculator bias
  const seniMeta = { ...sampleMeta, subject: 'Seni Budaya', topic: 'Komposisi Lukisan Ekspresionis' };
  const seniRpp = validateAndNormalizeStructuredRpp({}, seniMeta);
  const seniLkpd = validateAndNormalizeStructuredLkpd({}, seniRpp);
  const seniVisible = JSON.stringify({
    rppStages: seniRpp.pengalamanBelajar,
    rppObs: seniRpp.observasiFormatif,
    rppRubrik: seniRpp.asesmen.rubrikKktp,
    lkpdStages: seniLkpd.tahapanLkpd,
  }).toLowerCase();
  assert.equal(seniVisible.includes('kalkulator'), false);
  assert.equal(seniVisible.includes('mencongak'), false);
  assert.equal(seniLkpd.tahapanLkpd[4].workspaceBoxLabel, 'Ruang Sketsa / Komposisi & Rancangan Karya');

  // Validate Bahasa Indonesia RPP + LKPD zero calculator/mencongak bias
  const bhsMeta = { ...sampleMeta, subject: 'BHS. INDONESIA', topic: 'Teks Negosiasi Kontekstual' };
  const bhsRpp = validateAndNormalizeStructuredRpp({}, bhsMeta);
  const bhsLkpd = validateAndNormalizeStructuredLkpd({}, bhsRpp);
  const bhsVisible = JSON.stringify({
    rppStages: bhsRpp.pengalamanBelajar,
    rppObs: bhsRpp.observasiFormatif,
    rppRubrik: bhsRpp.asesmen.rubrikKktp,
    lkpdStages: bhsLkpd.tahapanLkpd,
  }).toLowerCase();
  assert.equal(bhsVisible.includes('kalkulator'), false);
  assert.equal(bhsVisible.includes('mencongak'), false);
});

test('Student Reflection Security & Anonymity: blocks Sakit/Izin/Alpa, enforces 7-day window, redacts names, and computes monthly Principal recap', () => {
  const sampleAttLog = {
    date: '2026-12-26',
    students: [
      { uid: 'stu_hadir', name: 'Budi', status: 'H' },
      { uid: 'stu_telat', name: 'Siti', status: 'T' },
      { uid: 'stu_sakit', name: 'Andi', status: 'S' },
      { uid: 'stu_izin', name: 'Dewi', status: 'I' },
      { uid: 'stu_alpa', name: 'Riko', status: 'A' },
    ],
  };

  // Only Hadir (H) & Terlambat (T) may submit reflections
  assert.equal(isStudentPresentInAttendanceRecord(sampleAttLog, 'stu_hadir'), true);
  assert.equal(isStudentPresentInAttendanceRecord(sampleAttLog, 'stu_telat'), true);
  assert.equal(isStudentPresentInAttendanceRecord(sampleAttLog, 'stu_sakit'), false);
  assert.equal(isStudentPresentInAttendanceRecord(sampleAttLog, 'stu_izin'), false);
  assert.equal(isStudentPresentInAttendanceRecord(sampleAttLog, 'stu_alpa'), false);
  assert.equal(isStudentPresentInAttendanceRecord(sampleAttLog, 'stu_outsider'), false);

  // 7-day reflection window check
  const nowDec26 = Date.parse('2026-12-26T12:00:00Z');
  assert.equal(isWithinReflectionWindow('2026-12-26', nowDec26, 7), true);
  assert.equal(isWithinReflectionWindow('2026-12-20', nowDec26, 7), true);
  assert.equal(isWithinReflectionWindow('2026-12-10', nowDec26, 7), false);

  // Strict server-side anonymization strips studentId, studentName, and hashes docId
  const redacted = anonymizeLessonReflectionForReader('att_01_stu_hadir', {
    attendanceLogId: 'att_01',
    studentId: 'stu_hadir',
    studentName: 'Budi Santoso',
    isAnonymous: false,
    understanding: 4,
    satisfactionClarity: 4,
  });
  assert.equal(redacted.data.studentId, '');
  assert.equal(redacted.data.studentName, 'Siswa (Anonim)');
  assert.equal(redacted.data.isAnonymous, true);
  assert.equal(redacted.id.includes('stu_hadir'), false);
  assert.ok(redacted.id.startsWith('anon_'));

  // Session & Monthly Principal summary with Minimum Sample Guard (>= 3 responses)
  const makeRef = (
    id: string,
    teacherId: string,
    teacherName: string,
    clarity: 1 | 2 | 3 | 4,
    atmo: 1 | 2 | 3 | 4,
    rel: 1 | 2 | 3 | 4,
    und: 1 | 2 | 3 | 4
  ): LessonReflection => ({
    id,
    tenantId: 't1',
    attendanceLogId: `att_${teacherId}`,
    date: '2026-12-26',
    className: 'X',
    subject: 'MATEMATIKA',
    teacherId,
    teacherName,
    studentId: '',
    studentName: 'Siswa (Anonim)',
    isAnonymous: true,
    understanding: und,
    satisfactionClarity: clarity,
    satisfactionAtmosphere: atmo,
    satisfactionRelevance: rel,
    pace: 'menyenangkan',
    createdAt: 1,
    updatedAt: 1,
  });

  const refs: LessonReflection[] = [
    makeRef('a1', 't_a', 'Bu Ririn', 4, 4, 4, 4), // 100%
    makeRef('a2', 't_a', 'Bu Ririn', 4, 3, 4, 3), // 92%
    makeRef('a3', 't_a', 'Bu Ririn', 3, 4, 3, 4), // 83%
    makeRef('b1', 't_b', 'Pak Budi', 2, 2, 2, 2), // 50%, only 1 response -> insufficient_sample
  ];

  const bySession = summarizeReflectionsBySession(refs);
  assert.equal(bySession.length, 2);
  const ririnSess = bySession.find((s) => s.attendanceLogId === 'att_t_a')!;
  assert.equal(ririnSess.responseCount, 3);
  assert.equal(ririnSess.avgSatisfactionPercent, 92);

  const monthly = summarizeMonthlyTeacherSatisfaction(refs, '2026-12');
  assert.equal(monthly.totalResponses, 4);
  const ririnRow = monthly.rows.find((r) => r.teacherId === 't_a')!;
  const budiRow = monthly.rows.find((r) => r.teacherId === 't_b')!;
  assert.equal(ririnRow.hasEnoughSample, true);
  assert.equal(ririnRow.status, 'sangat_baik');
  assert.equal(budiRow.hasEnoughSample, false);
  assert.equal(budiRow.status, 'insufficient_sample');
});

test('6-Rule AI Qualitative Reflection Summary Engine: noise filter, self-name scrubbing, duplicate grouping, deterministic fallback & coaching prompt', () => {
  // Noise filter drops '-', 'tidak ada', 'aman', 'ok'
  assert.equal(isMeaningfulReflectionNote('-'), false);
  assert.equal(isMeaningfulReflectionNote('Tidak ada'), false);
  assert.equal(isMeaningfulReflectionNote('aman kok'), false);
  assert.equal(isMeaningfulReflectionNote('Perbanyak contoh soal latihan'), true);

  // Duplicate grouping collapses identical suggestions case-insensitively
  const grouped = groupAnonymousNotes([
    'Perbanyak contoh soal',
    'perbanyak contoh soal!',
    'tidak ada',
    'Suara sedikit diperjelas di belakang',
  ]);
  assert.equal(grouped.length, 2);
  assert.equal(grouped[0].count, 2);

  // Zero-identity sanitizer scrubs accidental self-names & NISN and computes stable contentHash
  const refs: Partial<LessonReflection>[] = [
    {
      studentId: 'stu_1',
      studentName: 'Budi',
      easiestPartNote: 'Contoh gambar segitiga sangat mudah dipahami',
      confusionNote: 'Nama saya Budi, NISN 0012345678, agak cepat di bagian soal cerita',
      nextMeetingSuggestion: 'Perbanyak contoh soal bertahap',
      helpfulMethodTags: ['diskusi_kelompok', 'latihan_lkpd'],
      barrierTags: ['terlalu_cepat'],
    },
    {
      studentId: 'stu_2',
      studentName: 'Siti',
      easiestPartNote: 'Diskusi kelompok membuat lebih paham',
      confusionNote: 'Agak cepat di bagian soal cerita',
      nextMeetingSuggestion: 'perbanyak contoh soal bertahap',
      helpfulMethodTags: ['diskusi_kelompok'],
      barrierTags: ['terlalu_cepat', 'kurang_contoh'],
    },
  ];

  const pool = sanitizeAndShuffleQualitativePool(refs, 't1:att_1');
  assert.equal(pool.totalMeaningfulNotes, 6);
  assert.ok(pool.contentHash.length === 24);
  assert.equal(pool.confusionNotes.some((n) => /Budi|0012345678/i.test(n)), false);
  assert.equal(pool.topMethods[0].label, 'Diskusi Kelompok');
  assert.equal(pool.topMethods[0].count, 2);

  // Coaching prompt includes all 6 mandatory rules and zero student names
  const prompt = buildQualitativeReflectionSummaryPrompt(pool, {
    scope: 'monthly_principal',
    subjectLabel: 'MATEMATIKA',
    classLabel: 'X',
    periodLabel: 'Bulan 2026-12',
    avgSatisfactionPercent: 86,
    avgUnderstandingPercent: 82,
  });
  assert.equal(prompt.includes('Budi'), false);
  assert.equal(prompt.includes('Siti'), false);
  assert.ok(prompt.includes('ANONIMITAS MUTLAK'));
  assert.ok(prompt.includes('NADA COACHING KONSTRUKTIF'));
  assert.ok(prompt.includes('ANTI-HALUSINASI'));

  // Graceful deterministic fallback produces valid structured output
  const fallback = buildDeterministicFallbackSummary(pool, 'monthly_principal');
  assert.equal(fallback.source, 'deterministic_fallback');
  assert.ok(fallback.kekuatanHariIni.length >= 1);
  assert.ok(fallback.kendalaUtama.length >= 1);
  assert.ok(fallback.aksiPertemuanBerikutnya.length >= 1);
  assert.ok(Boolean(fallback.sorotanPembinaan));
});

test('Security Hardening: upload allowlist, delete IDOR guard, path sanitization, and rich HTML XSS sanitizer', () => {
  // Upload extension allowlist
  assert.equal(isUploadExtensionAllowed('kk_siswa.jpg', false, 'students/u1/kk.jpg').ok, true);
  assert.equal(isUploadExtensionAllowed('tugas.pdf', false, 'lms/u1/tugas.pdf').ok, true);
  assert.equal(isUploadExtensionAllowed('shell.php', true, 'teacher-docs/t1/shell.php').ok, false);
  assert.equal(isUploadExtensionAllowed('evil.js', true, 'teacher-docs/t1/evil.js').ok, false);
  assert.equal(isUploadExtensionAllowed('xss.svg', false, 'students/u1/xss.svg').ok, false);
  // HTML allowed ONLY for teachers/staff inside teacher-docs/ or legal-docs/, NEVER for students
  assert.equal(
    isUploadExtensionAllowed('RPP_Bab1.html', true, 'teacher-docs/t1/uid_guru/RPP_Bab1.html').ok,
    true
  );
  assert.equal(
    isUploadExtensionAllowed('phish.html', false, 'teacher-docs/t1/uid_siswa/phish.html').ok,
    false
  );
  assert.equal(
    isUploadExtensionAllowed('phish.html', true, 'public-uploads/phish.html').ok,
    false
  );

  // Path traversal sanitization
  assert.equal(sanitizeRelativeStoragePath('../../etc/passwd'), 'etc/passwd');

  // Delete IDOR protection
  assert.equal(canUserDeleteStoragePath('teacher-docs/t1/guru_1/rpp.html', 'siswa_9', false), false);
  assert.equal(canUserDeleteStoragePath('school-logos/logo.png', 'siswa_9', false), false);
  assert.equal(canUserDeleteStoragePath('teacher-docs/t1/guru_1/rpp.html', 'guru_1', false), true);
  assert.equal(canUserDeleteStoragePath('school-logos/logo.png', 'admin_1', true), true);

  // Rich HTML XSS sanitizer
  const dirty =
    '<p>Halo <strong>SMA</strong></p><script>alert(1)</script><img src="/uploads/a.jpg" onerror="alert(2)"><a href="javascript:alert(3)">Klik</a><iframe src="https://evil.test"></iframe>';
  const clean = sanitizeRichHtml(dirty);
  assert.equal(clean.includes('<script'), false);
  assert.equal(clean.includes('onerror'), false);
  assert.equal(clean.includes('javascript:'), false);
  assert.equal(clean.includes('<iframe'), false);
  assert.ok(clean.includes('<strong>SMA</strong>'));
});

test('Prota-to-RPP verbatim TP locking & CP element filtering guarantee 100% alignment', () => {
  // 1. CP element filtering removes unrelated elements (e.g. Statistika/Matriks) on a Trigonometri RPP
  const mockVerbatimCp = {
    cpSummary: 'Ringkasan seluruh fase',
    elementDetails: [
      { element: 'Bilangan', text: 'Peserta didik dapat menggeneralisasi sifat-sifat bilangan berpangkat.' },
      { element: 'Trigonometri', text: 'Peserta didik dapat menyelesaikan permasalahan segitiga siku-siku yang melibatkan perbandingan trigonometri dan aplikasinya.' },
      { element: 'Analisis Data dan Peluang', text: 'Peserta didik dapat merepresentasikan data statistika, termasuk yang disajikan dalam bentuk matriks.' },
    ],
  };

  const filteredByCpElement = selectRelevantVerbatimCpText(mockVerbatimCp, 'Trigonometri', 'Bab 4: Trigonometri');
  assert.ok(filteredByCpElement.includes('perbandingan trigonometri'));
  assert.equal(filteredByCpElement.includes('statistika'), false);
  assert.equal(filteredByCpElement.includes('matriks'), false);

  // Even when linkedPromesCpElement is omitted, topic keyword still focuses on Trigonometri
  const filteredByTopic = selectRelevantVerbatimCpText(mockVerbatimCp, undefined, 'Bab 4: Trigonometri');
  assert.ok(filteredByTopic.includes('perbandingan trigonometri'));
  assert.equal(filteredByTopic.includes('matriks'), false);

  // 2. Prompt & Normalizer lock verbatim Prota TP even if AI tries to rewrite or drop "sudut istimewa"
  const protaTp41 =
    'TP 4.1: Peserta didik mampu memahami perbandingan trigonometri pada segitiga siku-siku dan sudut istimewa.';
  const locked = parseLockedProtaTps(protaTp41);
  assert.deepEqual(locked, [protaTp41]);

  const rppMetaWithProta: BuildRppPromptInput = {
    ...sampleMeta,
    subject: 'MAT WAJIB',
    topic: 'Bab 4: Trigonometri',
    pertemuan: 1,
    pertemuanAkhir: 1,
    verbatimCpText: filteredByCpElement,
    selectedTp: protaTp41,
    selectedTps: [protaTp41],
    linkedPromesTitle: 'Bab 4: Trigonometri',
    linkedPromesJP: 16,
    linkedPromesCpElement: 'Trigonometri',
  };

  const prompt = buildRppSkillPrompt(rppMetaWithProta);
  assert.ok(prompt.includes('WAJIB VERBATIM & TERKUNCI'));
  assert.ok(prompt.includes(protaTp41));

  // Simulate AI drifting and dropping "sudut istimewa"
  const driftedAiOutput = {
    desainPembelajaran: {
      tujuanPembelajaran: [
        'Melalui pengamatan segitiga siku-siku sebangun, peserta didik mampu menganalisis rasio sisi depan, samping, dan miring.',
      ],
    },
  };
  const normalized = validateAndNormalizeStructuredRpp(driftedAiOutput, rppMetaWithProta);
  assert.deepEqual(normalized.desainPembelajaran.tujuanPembelajaran, [protaTp41]);
  assert.ok(normalized.desainPembelajaran.capaianPembelajaran.includes('perbandingan trigonometri'));
  assert.equal(normalized.desainPembelajaran.capaianPembelajaran.includes('matriks'), false);

  // When no Prota TP is linked, AI-generated TPs still work normally
  const freeTps = reconcileProtaTujuanPembelajaran(['TP AI 1', 'TP AI 2'], [], 'Topik Bebas');
  assert.deepEqual(freeTps, ['TP AI 1', 'TP AI 2']);
});
