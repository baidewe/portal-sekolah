import test from 'node:test';
import assert from 'node:assert/strict';
import { parseOfficialLetterBody } from './letterBodyLayout';

test('parseOfficialLetterBody groups invitation detail lines into an aligned kv_block with bold support', () => {
  const sample = [
    "Assalamu'alaikum Wr. Wb.",
    '',
    'Dengan hormat, kami mengundang Bapak/Ibu pada kegiatan sebagai berikut:',
    '',
    'Hari, tanggal : Rabu, 23 Oktober 2024',
    'Pukul : 14.30 WIB',
    'Tempat : SMA Islam Diponegoro Wagir',
    'Acara : **Bertemu dengan Wali Kelas dan Kepala Sekolah**',
    '',
    'Demikian undangan ini kami sampaikan. Terima kasih.',
  ].join('\n');

  const blocks = parseOfficialLetterBody(sample);
  const kvBlocks = blocks.filter((b) => b.type === 'kv_block');

  assert.equal(kvBlocks.length, 1);
  if (kvBlocks[0].type === 'kv_block') {
    assert.equal(kvBlocks[0].rows.length, 4);
    assert.equal(kvBlocks[0].rows[0].label, 'Hari, tanggal');
    assert.equal(kvBlocks[0].rows[0].value, 'Rabu, 23 Oktober 2024');
    assert.equal(kvBlocks[0].rows[1].label, 'Pukul');
    assert.equal(kvBlocks[0].rows[1].value, '14.30 WIB');
    assert.equal(kvBlocks[0].rows[3].label, 'Acara');
    assert.equal(kvBlocks[0].rows[3].value, 'Bertemu dengan Wali Kelas dan Kepala Sekolah');
    assert.equal(kvBlocks[0].rows[3].boldValue, true);
  }

  // Lead-in sentence ending in "sebagai berikut:" must remain a paragraph, NOT a kv_block!
  const leadIn = blocks.find(
    (b) => b.type === 'paragraph' && b.text.includes('sebagai berikut:')
  );
  assert.ok(leadIn);
});

test('parseOfficialLetterBody supports student biodata blocks and ignores URLs or standalone notes', () => {
  const sample = [
    'Yang bertanda tangan di bawah ini menerangkan bahwa:',
    'Nama : Ahmad Fauzi',
    'NISN : 0091234567',
    'Kelas : XII IPA 1',
    'No. HP : 08123456789',
    '',
    'Info lengkap dapat dilihat di https://dipowagir.sch.id',
    'Catatan: Harap membawa fotokopi Kartu Keluarga saat hadir.',
  ].join('\n');

  const blocks = parseOfficialLetterBody(sample);
  const kvBlocks = blocks.filter((b) => b.type === 'kv_block');

  assert.equal(kvBlocks.length, 1);
  if (kvBlocks[0].type === 'kv_block') {
    assert.equal(kvBlocks[0].rows.length, 4);
    assert.equal(kvBlocks[0].rows[3].label, 'No. HP');
  }

  const urlPara = blocks.find((b) => b.type === 'paragraph' && b.text.includes('https://'));
  const notePara = blocks.find((b) => b.type === 'paragraph' && b.text.startsWith('Catatan:'));
  assert.ok(urlPara);
  assert.ok(notePara);
});
