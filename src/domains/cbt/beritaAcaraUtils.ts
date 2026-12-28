import type { ExamRoom, ExamSchedule } from '../academic/types';

const BASIC_WORDS = [
  '',
  'satu',
  'dua',
  'tiga',
  'empat',
  'lima',
  'enam',
  'tujuh',
  'delapan',
  'sembilan',
  'sepuluh',
  'sebelas',
];

const INDONESIAN_WEEKDAYS = [
  'Minggu',
  'Senin',
  'Selasa',
  'Rabu',
  'Kamis',
  'Jumat',
  'Sabtu',
];

const INDONESIAN_MONTHS = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

/**
 * Converts a non-negative integer (0..999999) into official Indonesian words (terbilang).
 * Example: 20 -> "dua puluh", 2026 -> "dua ribu dua puluh enam".
 */
export function numberToIndonesianWords(input: number): string {
  const n = Math.floor(Math.abs(Number(input) || 0));
  if (n === 0) return 'nol';
  return convertPositive(n).replace(/\s+/g, ' ').trim();
}

function convertPositive(n: number): string {
  if (n < 12) return BASIC_WORDS[n];
  if (n < 20) return `${BASIC_WORDS[n - 10]} belas`;
  if (n < 100) {
    const tens = Math.floor(n / 10);
    const rem = n % 10;
    return rem > 0 ? `${BASIC_WORDS[tens]} puluh ${convertPositive(rem)}` : `${BASIC_WORDS[tens]} puluh`;
  }
  if (n < 200) {
    const rem = n - 100;
    return rem > 0 ? `seratus ${convertPositive(rem)}` : 'seratus';
  }
  if (n < 1000) {
    const hundreds = Math.floor(n / 100);
    const rem = n % 100;
    return rem > 0
      ? `${BASIC_WORDS[hundreds]} ratus ${convertPositive(rem)}`
      : `${BASIC_WORDS[hundreds]} ratus`;
  }
  if (n < 2000) {
    const rem = n - 1000;
    return rem > 0 ? `seribu ${convertPositive(rem)}` : 'seribu';
  }
  if (n < 1_000_000) {
    const thousands = Math.floor(n / 1000);
    const rem = n % 1000;
    return rem > 0
      ? `${convertPositive(thousands)} ribu ${convertPositive(rem)}`
      : `${convertPositive(thousands)} ribu`;
  }
  return String(n);
}

/**
 * Converts an academic year string such as "2026/2027" into official spelled-out words:
 * "dua ribu dua puluh enam / dua ribu dua puluh tujuh".
 */
export function formatAcademicYearWords(academicYear?: string | null): string {
  const raw = String(academicYear || '').trim();
  if (!raw) return '.........................................';
  const match = raw.match(/(\d{4})\s*[/\-]\s*(\d{4})/);
  if (match) {
    const y1 = Number(match[1]);
    const y2 = Number(match[2]);
    return `${numberToIndonesianWords(y1)} / ${numberToIndonesianWords(y2)}`;
  }
  const single = raw.match(/\d{4}/);
  if (single) {
    return numberToIndonesianWords(Number(single[0]));
  }
  return raw;
}

export interface IndonesianBeritaAcaraDateParts {
  isValid: boolean;
  weekdayName: string;
  dayNumber: string;
  monthName: string;
  yearNumber: string;
  yearWords: string;
  fullDateText: string;
}

/**
 * Parses an ISO date ("YYYY-MM-DD") safely in local calendar terms without UTC day-shift bugs.
 */
export function formatIndonesianDateParts(isoDate?: string | null): IndonesianBeritaAcaraDateParts {
  const raw = String(isoDate || '').trim();
  const match = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) {
    return {
      isValid: false,
      weekdayName: '..................',
      dayNumber: '........',
      monthName: '..................',
      yearNumber: '........',
      yearWords: '....................................',
      fullDateText: '...... .................. 20....',
    };
  }
  const year = Number(match[1]);
  const monthIdx = Number(match[2]) - 1;
  const day = Number(match[3]);
  const dt = new Date(year, monthIdx, day);
  if (Number.isNaN(dt.getTime()) || dt.getMonth() !== monthIdx || dt.getDate() !== day) {
    return {
      isValid: false,
      weekdayName: '..................',
      dayNumber: '........',
      monthName: '..................',
      yearNumber: '........',
      yearWords: '....................................',
      fullDateText: '...... .................. 20....',
    };
  }

  const weekdayName = INDONESIAN_WEEKDAYS[dt.getDay()];
  const monthName = INDONESIAN_MONTHS[monthIdx];
  const dayNumber = String(day);
  const yearNumber = String(year);
  const yearWords = numberToIndonesianWords(year);

  return {
    isValid: true,
    weekdayName,
    dayNumber,
    monthName,
    yearNumber,
    yearWords,
    fullDateText: `${dayNumber} ${monthName} ${yearNumber}`,
  };
}

/**
 * Normalizes a time string like "07:30" into Indonesian formal clock format "07.30".
 */
export function formatClockDot(timeStr?: string | null): string {
  const clean = String(timeStr || '').trim();
  if (!clean) return '..........';
  return clean.replace(':', '.');
}

/**
 * Extracts unique sorted class names sitting in an exam room (fallback to subjectsMapping keys).
 */
export function extractRoomClassesLabel(
  room?: ExamRoom | null,
  schedule?: ExamSchedule | null
): string {
  const fromStudents = Array.from(
    new Set(
      (room?.students || [])
        .map((s) => String(s?.className || '').trim())
        .filter(Boolean)
    )
  ).sort((a, b) => a.localeCompare(b, 'id'));
  if (fromStudents.length > 0) return fromStudents.join(', ');

  if (schedule?.subjectsMapping && typeof schedule.subjectsMapping === 'object') {
    const keys = Object.keys(schedule.subjectsMapping)
      .map((k) => k.trim())
      .filter(Boolean)
      .sort((a, b) => a.localeCompare(b, 'id'));
    if (keys.length > 0) return keys.join(', ');
  }

  return '..................';
}
