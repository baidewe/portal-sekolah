import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseBskapPdfTextToCatalog,
  validateAndNormalizeRegulationBundle,
  normalizeRawCatalogArray,
} from './regulationParserUtils';

test('parseBskapPdfTextToCatalog extracts subjects, phases, and elements from official BSKAP-style PDF text', () => {
  const sampleText = `
    LAMPIRAN II
    KEPUTUSAN KEPALA BADAN STANDAR, KURIKULUM, DAN ASESMEN PENDIDIKAN
    NOMOR 099/H/KR/2027

    I.1. CAPAIAN PEMBELAJARAN PENDIDIKAN AGAMA ISLAM DAN BUDI PEKERTI
    A. Rasional
    Mata pelajaran ini membentuk karakter mulia.
    D. Capaian Pembelajaran
    1. Fase E (Umumnya untuk Kelas X SMA/MA/SMK)
    Pada akhir Fase E, murid memiliki kemampuan sebagai berikut.
    1.1. Al-Qur'an dan Hadis
    Menganalisis ayat Al-Qur'an dan hadis tentang perintah berkompetisi dalam kebaikan.
    1.2. Akidah
    Menganalisis makna syu'abul iman dan penerapannya dalam kehidupan sehari-hari.
    2. Fase F (Umumnya untuk Kelas XI dan XII SMA/MA/SMK)
    Pada akhir Fase F, murid memiliki kemampuan sebagai berikut.
    2.1. Al-Qur'an dan Hadis
    Menganalisis ayat Al-Qur'an tentang berpikir kritis dan ilmu pengetahuan.

    IV.1. CAPAIAN PEMBELAJARAN MATEMATIKA
    1. Fase E (Umumnya untuk Kelas X SMA/MA/SMK)
    Pada akhir Fase E, murid memiliki kemampuan sebagai berikut.
    1.1. Bilangan
    Menggeneralisasi sifat-sifat bilangan berpangkat dan logaritma.
    1.2. Aljabar dan Fungsi
    Menyelesaikan masalah yang berkaitan dengan sistem persamaan linear.
  `;

  const parsed = parseBskapPdfTextToCatalog(sampleText);
  assert.equal(parsed.catalog.length, 2);

  assert.equal(parsed.catalog[0].code, 'I.1');
  assert.match(parsed.catalog[0].subjectName, /Pendidikan Agama Islam/i);
  assert.ok(parsed.catalog[0].phases.E);
  assert.ok(parsed.catalog[0].phases.F);
  assert.equal(parsed.catalog[0].phases.E!.elements.length, 2);
  assert.match(parsed.catalog[0].phases.E!.elementDetails![0].element, /Al-Qur'an/i);

  assert.equal(parsed.catalog[1].code, 'IV.1');
  assert.match(parsed.catalog[1].subjectName, /Matematika/i);
  assert.ok(parsed.catalog[1].phases.E);
  assert.equal(parsed.catalog[1].phases.E!.elements.length, 2);
});

test('validateAndNormalizeRegulationBundle accepts both full regulation bundle JSON and raw bskap046 array JSON', () => {
  const rawArray = [
    {
      code: 'VIII',
      subjectKey: 'fisika',
      subjectName: 'Fisika',
      phases: {
        F: {
          elements: ['Pemahaman Fisika', 'Keterampilan Proses'],
          elementDetails: [
            { element: 'Pemahaman Fisika', text: 'Menerapkan konsep vektor, kinematika, dan dinamika.' },
            { element: 'Keterampilan Proses', text: 'Mengamati, mempertanyakan, dan melakukan penyelidikan.' },
          ],
        },
      },
    },
  ];

  const fromArray = validateAndNormalizeRegulationBundle({
    regulationCode: 'BSKAP No. 099/H/KR/2027',
    regulationTitle: 'Kurikulum Nasional 2027',
    effectiveYear: '2027/2028',
    catalog: rawArray,
  });

  assert.equal(fromArray.ok, true);
  assert.equal(fromArray.bundle!.regulationCode, 'BSKAP No. 099/H/KR/2027');
  assert.equal(fromArray.bundle!.catalog.length, 1);
  assert.equal(fromArray.bundle!.catalog[0].subjectName, 'Fisika');
  assert.ok(fromArray.bundle!.catalog[0].phases.F!.cpSummary.includes('Pemahaman Fisika'));

  const directArray = normalizeRawCatalogArray(rawArray);
  assert.equal(directArray.length, 1);
  assert.equal(directArray[0].subjectKey, 'fisika');
});

test('validateAndNormalizeRegulationBundle rejects empty catalog or missing regulationCode', () => {
  const missingCode = validateAndNormalizeRegulationBundle({
    regulationCode: '',
    regulationTitle: 'Test',
    catalog: [],
  });
  assert.equal(missingCode.ok, false);

  const emptyCatalog = validateAndNormalizeRegulationBundle({
    regulationCode: 'BSKAP 2027',
    regulationTitle: 'Test 2027',
    catalog: [],
  });
  assert.equal(emptyCatalog.ok, false);
});
