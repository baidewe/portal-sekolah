import test from 'node:test';
import assert from 'node:assert/strict';
import type { ProtaChapterItem } from './protaPromesTypes';
import {
  moveProtaChapterToOtherSemester,
  renumberProtaChapters,
  reorderProtaChapterWithinSemester,
  reorderProtaTpWithinChapter,
  resolveMatchingTpsForMeetingRange,
} from './protaOrderUtils';

function sampleChapters(): ProtaChapterItem[] {
  return [
    {
      id: 'c1',
      semester: 'ganjil',
      title: 'Bab 1: Eksponen dan Logaritma',
      cpElement: 'Bilangan',
      tps: [
        { id: 't1', code: 'TP 1.1', description: 'Eksponen', meetings: 3 },
        { id: 't2', code: 'TP 1.2', description: 'Logaritma', meetings: 3 },
      ],
    },
    {
      id: 'c2',
      semester: 'ganjil',
      title: 'Bab 2: Barisan dan Deret',
      cpElement: 'Aljabar',
      tps: [{ id: 't3', code: 'TP 2.1', description: 'Aritmetika', meetings: 4 }],
    },
    {
      id: 'c3',
      semester: 'genap',
      title: 'Bab 3: Kalkulus',
      cpElement: 'Analisis',
      tps: [
        { id: 't4', code: 'TP 3.1', description: 'Turunan', meetings: 3 },
        { id: 't5', code: 'TP 3.2', description: 'Integral', meetings: 3 },
      ],
    },
    {
      id: 'c4',
      semester: 'genap',
      title: 'Bab 4: Analisis Data dan Peluang',
      cpElement: 'Analisis Data dan Peluang',
      tps: [
        { id: 't6', code: 'TP 4.1', description: 'Distribusi Binomial', meetings: 2 },
        { id: 't7', code: 'TP 4.2', description: 'Distribusi Normal', meetings: 3 },
      ],
    },
  ];
}

test('reorderProtaChapterWithinSemester swaps Genap chapters and renumbers Bab & TP codes', () => {
  const result = reorderProtaChapterWithinSemester(sampleChapters(), 'c4', 'up');
  const genap = result.filter((c) => c.semester === 'genap');

  assert.deepEqual(
    genap.map((c) => c.id),
    ['c4', 'c3']
  );
  assert.equal(genap[0].title, 'Bab 3: Analisis Data dan Peluang');
  assert.deepEqual(
    genap[0].tps.map((t) => t.code),
    ['TP 3.1', 'TP 3.2']
  );
  assert.equal(genap[1].title, 'Bab 4: Kalkulus');
  assert.deepEqual(
    genap[1].tps.map((t) => t.code),
    ['TP 4.1', 'TP 4.2']
  );
});

test('reorderProtaChapterWithinSemester is a no-op at semester boundaries', () => {
  const initial = sampleChapters();
  const topAttempt = reorderProtaChapterWithinSemester(initial, 'c3', 'up');
  assert.deepEqual(
    topAttempt.filter((c) => c.semester === 'genap').map((c) => c.id),
    ['c3', 'c4']
  );

  const bottomAttempt = reorderProtaChapterWithinSemester(initial, 'c4', 'down');
  assert.deepEqual(
    bottomAttempt.filter((c) => c.semester === 'genap').map((c) => c.id),
    ['c3', 'c4']
  );
});

test('moveProtaChapterToOtherSemester appends to target semester and renumbers globally', () => {
  const movedToGanjil = moveProtaChapterToOtherSemester(sampleChapters(), 'c4');
  assert.deepEqual(
    movedToGanjil.filter((c) => c.semester === 'ganjil').map((c) => `${c.id}|${c.title}`),
    [
      'c1|Bab 1: Eksponen dan Logaritma',
      'c2|Bab 2: Barisan dan Deret',
      'c4|Bab 3: Analisis Data dan Peluang',
    ]
  );
  assert.deepEqual(
    movedToGanjil.filter((c) => c.semester === 'genap').map((c) => `${c.id}|${c.title}`),
    ['c3|Bab 4: Kalkulus']
  );
  assert.deepEqual(
    movedToGanjil.find((c) => c.id === 'c3')?.tps.map((t) => t.code),
    ['TP 4.1', 'TP 4.2']
  );
});

test('reorderProtaTpWithinChapter swaps TPs and updates TP codes cleanly', () => {
  const result = reorderProtaTpWithinChapter(sampleChapters(), 'c4', 't7', 'up');
  const chap = result.find((c) => c.id === 'c4')!;
  assert.deepEqual(
    chap.tps.map((t) => `${t.id}|${t.code}|${t.description}`),
    ['t7|TP 4.1|Distribusi Normal', 't6|TP 4.2|Distribusi Binomial']
  );
});

test('renumberProtaChapters preserves custom chapter titles without Bab prefix and custom TP codes', () => {
  const custom: ProtaChapterItem[] = [
    {
      id: 'x1',
      semester: 'ganjil',
      title: 'Proyek Eksplorasi Data Sekolah',
      tps: [{ id: 'tx1', code: 'P5-1', description: 'Observasi', meetings: 2 }],
    },
  ];
  const res = renumberProtaChapters(custom);
  assert.equal(res[0].title, 'Proyek Eksplorasi Data Sekolah');
  assert.equal(res[0].tps[0].code, 'P5-1');
});

test('resolveMatchingTpsForMeetingRange maps Bab 4 Trigonometri meeting ranges to exact Prota TPs', () => {
  const bab4 = {
    tps: [
      {
        id: 'tp41',
        code: 'TP 4.1',
        description: 'Peserta didik mampu memahami perbandingan trigonometri pada segitiga siku-siku dan sudut istimewa.',
        meetings: 3,
        startMeeting: 1,
        endMeeting: 3,
      },
      {
        id: 'tp42',
        code: 'TP 4.2',
        description: 'Peserta didik mampu mengaplikasikan aturan sinus dan cosinus dalam pemecahan masalah segitiga sembarang secara kolaboratif.',
        meetings: 3,
        startMeeting: 4,
        endMeeting: 6,
      },
      {
        id: 'tp43',
        code: 'TP 4.3',
        description: 'Peserta didik mampu merefleksi grafik fungsi trigonometri dan menyelesaikan asesmen sumatif lingkup materi.',
        meetings: 2,
        startMeeting: 7,
        endMeeting: 8,
      },
    ],
  };

  const singleMeeting1 = resolveMatchingTpsForMeetingRange(bab4, 1, 1);
  assert.equal(singleMeeting1.codesSummary, 'TP 4.1');
  assert.deepEqual(singleMeeting1.formattedTps, [
    'TP 4.1: Peserta didik mampu memahami perbandingan trigonometri pada segitiga siku-siku dan sudut istimewa.',
  ]);

  const meeting4To6 = resolveMatchingTpsForMeetingRange(bab4, 4, 6);
  assert.equal(meeting4To6.codesSummary, 'TP 4.2');
  assert.equal(meeting4To6.formattedTps.length, 1);
  assert.ok(meeting4To6.combinedTp.includes('aturan sinus dan cosinus'));

  const fullChapter = resolveMatchingTpsForMeetingRange(bab4, 1, 8);
  assert.equal(fullChapter.codesSummary, 'TP 4.1–TP 4.3');
  assert.equal(fullChapter.formattedTps.length, 3);
});
