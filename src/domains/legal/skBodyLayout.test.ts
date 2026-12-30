import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSkPrincipalTitles,
  formatSkAboutTitle,
  parseSkLegalBasis,
} from './skBodyLayout';

test('parseSkLegalBasis extracts MENIMBANG & MENGINGAT headings with hanging-indent list items and suppresses redundant wrapper', () => {
  const sample = `Menimbang:
a. bahwa untuk kelancaran pembelajaran semester genap perlu ditetapkan pembagian tugas mengajar dan tugas tambahan guru;
b. bahwa pembagian tugas disusun dengan memperhatikan kebutuhan murid, kompetensi guru, dan pemenuhan beban kerja;
c. bahwa berdasarkan huruf a dan huruf b, perlu menetapkan Keputusan Kepala Sekolah.

Mengingat:
1. Undang-Undang Nomor 20 Tahun 2003 tentang Sistem Pendidikan Nasional;
2. Undang-Undang Nomor 14 Tahun 2005 tentang Guru dan Dosen;
3. Peraturan Menteri Pendidikan Dasar dan Menengah Nomor 11 Tahun 2025 tentang Pemenuhan Beban Kerja Guru.`;

  const parsed = parseSkLegalBasis(sample);
  assert.equal(parsed.hasExplicitSections, true);
  assert.equal(parsed.blocks.length, 8);
  assert.deepEqual(parsed.blocks[0], { type: 'section_heading', label: 'MENIMBANG' });
  assert.equal(parsed.blocks[1].type, 'list_item');
  if (parsed.blocks[1].type === 'list_item') {
    assert.equal(parsed.blocks[1].marker, 'a.');
    assert.equal(parsed.blocks[1].boldMarker, true);
    assert.ok(parsed.blocks[1].text.startsWith('bahwa untuk kelancaran'));
  }
  assert.deepEqual(parsed.blocks[4], { type: 'section_heading', label: 'MENGINGAT' });
  assert.equal(parsed.blocks[5].type, 'list_item');
  if (parsed.blocks[5].type === 'list_item') {
    assert.equal(parsed.blocks[5].marker, '1.');
    assert.equal(parsed.blocks[5].boldMarker, false);
  }
});

test('parseSkLegalBasis merges lowercase wrapped continuation lines into the preceding list item', () => {
  const wrapped = `Mengingat:
1. Undang-Undang Nomor 20 Tahun 2003 tentang Sistem Pendidikan
nasional yang berlaku.`;
  const parsed = parseSkLegalBasis(wrapped);
  assert.equal(parsed.blocks.length, 2);
  assert.equal(parsed.blocks[1].type, 'list_item');
  if (parsed.blocks[1].type === 'list_item') {
    assert.equal(
      parsed.blocks[1].text,
      'Undang-Undang Nomor 20 Tahun 2003 tentang Sistem Pendidikan nasional yang berlaku.'
    );
  }
});

test('parseSkLegalBasis flags legacy numbered legalBasis without explicit Menimbang/Mengingat headers', () => {
  const legacy = `1. Permendikdasmen No. 13 Tahun 2025 tentang Perubahan Kurikulum.
2. Hasil Rapat Dewan Guru.`;
  const parsed = parseSkLegalBasis(legacy);
  assert.equal(parsed.hasExplicitSections, false);
  assert.equal(parsed.blocks.length, 2);
  assert.equal(parsed.blocks[0].type, 'list_item');
});

test('parseSkLegalBasis parses MEMUTUSKAN and PERTAMA/KEDUA diktum rows cleanly', () => {
  const text = `MEMUTUSKAN
MENETAPKAN :
PERTAMA : Menugaskan guru tersebut sesuai lampiran beban ajar.
KEDUA : Keputusan ini berlaku sejak tanggal ditetapkan.`;
  const parsed = parseSkLegalBasis(text);
  assert.deepEqual(parsed.blocks[0], { type: 'centered_heading', text: 'MEMUTUSKAN' });
  assert.deepEqual(parsed.blocks[1], { type: 'section_heading', label: 'MENETAPKAN' });
  assert.deepEqual(parsed.blocks[2], {
    type: 'diktum_row',
    label: 'PERTAMA',
    text: 'Menugaskan guru tersebut sesuai lampiran beban ajar.',
  });
  assert.deepEqual(parsed.blocks[3], {
    type: 'diktum_row',
    label: 'KEDUA',
    text: 'Keputusan ini berlaku sejak tanggal ditetapkan.',
  });
});

test('formatSkAboutTitle strips redundant leading SK prefix for Surat Keputusan and keeps Surat Tugas intact', () => {
  assert.equal(
    formatSkAboutTitle('SK Pembagian Tugas Mengajar Semester Genap TA 2025/2026', 'SK_TUGAS_MENGAJAR'),
    'PEMBAGIAN TUGAS MENGAJAR SEMESTER GENAP TA 2025/2026'
  );
  assert.equal(
    formatSkAboutTitle('Surat Tugas Pengawas Ujian', 'SURAT_TUGAS'),
    'SURAT TUGAS PENGAWAS UJIAN'
  );
});

test('buildSkPrincipalTitles generates crisp institutional SK title and preamble', () => {
  const res = buildSkPrincipalTitles('SMA Islam Diponegoro Wagir', 'Jawa Timur');
  assert.equal(res.upperTitle, 'KEPALA SMA ISLAM DIPONEGORO WAGIR');
  assert.equal(res.preambleLine, 'Kepala SMA Islam Diponegoro Wagir, Provinsi Jawa Timur :');
});
