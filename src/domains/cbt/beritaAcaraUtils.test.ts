import test from 'node:test';
import assert from 'node:assert/strict';
import {
  extractRoomClassesLabel,
  formatAcademicYearWords,
  formatClockDot,
  formatIndonesianDateParts,
  numberToIndonesianWords,
} from './beritaAcaraUtils';

test('numberToIndonesianWords spells Indonesian numbers accurately for Berita Acara', () => {
  assert.equal(numberToIndonesianWords(0), 'nol');
  assert.equal(numberToIndonesianWords(11), 'sebelas');
  assert.equal(numberToIndonesianWords(17), 'tujuh belas');
  assert.equal(numberToIndonesianWords(20), 'dua puluh');
  assert.equal(numberToIndonesianWords(36), 'tiga puluh enam');
  assert.equal(numberToIndonesianWords(100), 'seratus');
  assert.equal(numberToIndonesianWords(150), 'seratus lima puluh');
  assert.equal(numberToIndonesianWords(2026), 'dua ribu dua puluh enam');
  assert.equal(numberToIndonesianWords(2027), 'dua ribu dua puluh tujuh');
});

test('formatAcademicYearWords spells out academic year range cleanly', () => {
  assert.equal(
    formatAcademicYearWords('2026/2027'),
    'dua ribu dua puluh enam / dua ribu dua puluh tujuh'
  );
  assert.equal(formatAcademicYearWords('TA 2025/2026'), 'dua ribu dua puluh lima / dua ribu dua puluh enam');
});

test('formatIndonesianDateParts parses ISO dates without UTC day shift', () => {
  const parts = formatIndonesianDateParts('2026-12-27');
  assert.equal(parts.isValid, true);
  assert.equal(parts.weekdayName, 'Minggu');
  assert.equal(parts.dayNumber, '27');
  assert.equal(parts.monthName, 'Desember');
  assert.equal(parts.yearNumber, '2026');
  assert.equal(parts.yearWords, 'dua ribu dua puluh enam');
  assert.equal(parts.fullDateText, '27 Desember 2026');

  const invalid = formatIndonesianDateParts('');
  assert.equal(invalid.isValid, false);
});

test('formatClockDot and extractRoomClassesLabel format schedule metadata cleanly', () => {
  assert.equal(formatClockDot('07:30'), '07.30');
  assert.equal(formatClockDot(''), '..........');

  const label = extractRoomClassesLabel(
    {
      name: 'Ruang 1',
      capacity: 20,
      students: [
        { uid: '1', name: 'A', nisn: '1', className: 'XI-IPA' },
        { uid: '2', name: 'B', nisn: '2', className: 'X' },
        { uid: '3', name: 'C', nisn: '3', className: 'X' },
      ],
    },
    null
  );
  assert.equal(label, 'X, XI-IPA');
});
