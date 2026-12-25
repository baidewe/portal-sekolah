import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isDocInActiveAcademicYear,
  isDocArchivedFromOtherYear,
  filterTeacherDocsByArchiveScope,
  extractArchivedYearOptions,
  prepareStructuredRppForNewYear,
  buildClonedDocForActiveYear,
  type TeacherDocRecord,
} from './teacherDocArchiveUtils';

const sampleDocs: TeacherDocRecord[] = [
  {
    id: 'doc_legacy',
    className: 'X',
    subject: 'MAT WAJIB',
    jenis: 'RPP',
    judul: 'Eksponen (Legacy)',
    link: '/uploads/old.pdf',
  },
  {
    id: 'doc_2025',
    className: 'X',
    subject: 'MAT WAJIB',
    jenis: 'RPP',
    judul: 'Trigonometri 2025',
    link: '/uploads/trig2025.html',
    academicYearId: 'ay_2025',
    academicYearName: '2025/2026',
    semesterKey: 'genap',
    semesterName: 'Genap',
    sourceType: 'ai_structured',
    aiSetup: {
      format: 'rpm_deep_learning',
      pedagogicalModel: 'pbl',
      classroomMode: 'proyektor_digital',
      differentiationMode: 'heterogen_3_level',
      jpCount: 2,
      teacherNotes: 'Pakai contoh lapangan bola',
    },
    structuredRpp: {
      judulRpp: 'Trigonometri',
      identitas: { tahunAjaran: '2025/2026', semester: 'Ganjil', kelas: 'X', mataPelajaran: 'MAT WAJIB' },
    },
    updatedAt: 1000,
  },
  {
    id: 'doc_2026',
    className: 'XI-IPA',
    subject: 'MAT. LANJUT',
    jenis: 'LKPD',
    judul: 'Matriks 2026',
    link: '/uploads/matriks2026.pdf',
    academicYearId: 'ay_2026',
    academicYearName: '2026/2027',
    semesterKey: 'ganjil',
    semesterName: 'Ganjil',
    sourceType: 'upload',
    updatedAt: 2000,
  },
];

test('isDocInActiveAcademicYear keeps active year docs and legacy unstamped docs, excludes previous years', () => {
  assert.equal(isDocInActiveAcademicYear(sampleDocs[0], 'ay_2026'), true); // legacy
  assert.equal(isDocInActiveAcademicYear(sampleDocs[1], 'ay_2026'), false); // 2025/2026 archived
  assert.equal(isDocInActiveAcademicYear(sampleDocs[2], 'ay_2026'), true); // 2026/2027 active
  assert.equal(isDocArchivedFromOtherYear(sampleDocs[1], 'ay_2026'), true);
  assert.equal(isDocArchivedFromOtherYear(sampleDocs[0], 'ay_2026'), false);
});

test('filterTeacherDocsByArchiveScope separates active vs archive vs all cleanly', () => {
  const active = filterTeacherDocsByArchiveScope(sampleDocs, {
    scope: 'active',
    activeYearId: 'ay_2026',
  });
  assert.deepEqual(active.map((d) => d.id), ['doc_legacy', 'doc_2026']);

  const archive = filterTeacherDocsByArchiveScope(sampleDocs, {
    scope: 'archive',
    activeYearId: 'ay_2026',
  });
  assert.deepEqual(archive.map((d) => d.id), ['doc_2025']);

  const all = filterTeacherDocsByArchiveScope(sampleDocs, {
    scope: 'all',
    activeYearId: 'ay_2026',
  });
  assert.equal(all.length, 3);
});

test('extractArchivedYearOptions lists previous years with counts', () => {
  const opts = extractArchivedYearOptions(sampleDocs, 'ay_2026');
  assert.deepEqual(opts, [{ yearId: 'ay_2025', yearName: '2025/2026', count: 1 }]);
});

test('prepareStructuredRppForNewYear deep-clones and updates year/semester without mutating archive', () => {
  const orig = sampleDocs[1].structuredRpp!;
  const updated = prepareStructuredRppForNewYear(orig, {
    academicYearName: '2026/2027',
    semesterName: 'Genap',
    className: 'X-1',
  });
  assert.equal(updated.identitas.tahunAjaran, '2026/2027');
  assert.equal(updated.identitas.semester, 'Genap');
  assert.equal(updated.identitas.kelas, 'X-1');
  // Original archived object untouched
  assert.equal(orig.identitas.tahunAjaran, '2025/2026');
  assert.equal(orig.identitas.kelas, 'X');
});

test('buildClonedDocForActiveYear reuses fileUrl (zero disk duplication) and stamps new year + lineage', () => {
  const cloned = buildClonedDocForActiveYear(sampleDocs[1], {
    newId: 'tdoc_new_2026',
    targetYearId: 'ay_2026',
    targetYearName: '2026/2027',
    targetSemesterId: 'sem_2026_genap',
    targetSemesterKey: 'genap',
    targetSemesterName: 'Genap',
    nowMs: 9999,
  });
  assert.equal(cloned.id, 'tdoc_new_2026');
  assert.equal(cloned.link, '/uploads/trig2025.html');
  assert.equal(cloned.academicYearId, 'ay_2026');
  assert.equal(cloned.academicYearName, '2026/2027');
  assert.equal(cloned.semesterName, 'Genap');
  assert.equal(cloned.clonedFromDocId, 'doc_2025');
  assert.equal(cloned.clonedFromAcademicYearName, '2025/2026');
  assert.equal(cloned.structuredRpp?.identitas?.tahunAjaran, '2026/2027');
  assert.equal(cloned.aiSetup?.teacherNotes, 'Pakai contoh lapangan bola');
});
