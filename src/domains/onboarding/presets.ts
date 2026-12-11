import { SchoolLevel } from './types';

export interface SchoolLevelPreset {
  level: SchoolLevel;
  label: string;
  subtitle: string;
  defaultClasses: string[];
  daysPerWeek: number;
  periodsPerDay: number;
  startTime: string;
  periodDuration: number;
  breakDuration: number;
  break1AfterPeriod: number;
  break2AfterPeriod: number;
  sampleSubjects: string[];
}

export const SCHOOL_LEVEL_PRESETS: Record<SchoolLevel, SchoolLevelPreset> = {
  SD: {
    level: 'SD',
    label: 'SD / MI',
    subtitle: 'Sekolah Dasar / Madrasah Ibtidaiyah (Kelas 1–6)',
    defaultClasses: ['1A', '2A', '3A', '4A', '5A', '6A'],
    daysPerWeek: 6,
    periodsPerDay: 6,
    startTime: '07:00',
    periodDuration: 35,
    breakDuration: 15,
    break1AfterPeriod: 3,
    break2AfterPeriod: 5,
    sampleSubjects: [
      'Pendidikan Agama',
      'Pendidikan Pancasila',
      'Bahasa Indonesia',
      'Matematika',
      'IPAS',
      'PJOK',
      'Seni Budaya',
      'Bahasa Inggris',
    ],
  },
  SMP: {
    level: 'SMP',
    label: 'SMP / MTs',
    subtitle: 'Sekolah Menengah Pertama (Kelas VII–IX)',
    defaultClasses: ['VII-A', 'VII-B', 'VIII-A', 'VIII-B', 'IX-A', 'IX-B'],
    daysPerWeek: 5,
    periodsPerDay: 8,
    startTime: '07:00',
    periodDuration: 40,
    breakDuration: 15,
    break1AfterPeriod: 4,
    break2AfterPeriod: 6,
    sampleSubjects: [
      'Pendidikan Agama',
      'Pendidikan Pancasila',
      'Bahasa Indonesia',
      'Matematika',
      'IPA',
      'IPS',
      'Bahasa Inggris',
      'Informatika',
      'PJOK',
      'Seni Budaya',
    ],
  },
  SMA: {
    level: 'SMA',
    label: 'SMA / MA',
    subtitle: 'Sekolah Menengah Atas / Madrasah Aliyah (Kelas X–XII)',
    defaultClasses: ['X-1', 'X-2', 'XI-1', 'XI-2', 'XII-1', 'XII-2'],
    daysPerWeek: 5,
    periodsPerDay: 9,
    startTime: '07:00',
    periodDuration: 45,
    breakDuration: 15,
    break1AfterPeriod: 4,
    break2AfterPeriod: 7,
    sampleSubjects: [
      'Pendidikan Agama',
      'Pendidikan Pancasila',
      'Bahasa Indonesia',
      'Matematika',
      'Bahasa Inggris',
      'Fisika',
      'Kimia',
      'Biologi',
      'Sejarah',
      'Ekonomi',
      'Geografi',
      'Sosiologi',
      'Informatika',
      'PJOK',
    ],
  },
  SMK: {
    level: 'SMK',
    label: 'SMK / MAK',
    subtitle: 'Sekolah Menengah Kejuruan (Kelas X–XII Kejuruan)',
    defaultClasses: ['X-TKJ-1', 'X-AKL-1', 'XI-TKJ-1', 'XI-AKL-1', 'XII-TKJ-1', 'XII-AKL-1'],
    daysPerWeek: 5,
    periodsPerDay: 10,
    startTime: '07:00',
    periodDuration: 45,
    breakDuration: 15,
    break1AfterPeriod: 4,
    break2AfterPeriod: 7,
    sampleSubjects: [
      'Pendidikan Agama',
      'Pendidikan Pancasila',
      'Bahasa Indonesia',
      'Matematika',
      'Bahasa Inggris',
      'Sejarah',
      'Informatika',
      'Dasar Program Keahlian',
      'Konsentrasi Keahlian',
      'Projek Kreatif & Kewirausahaan',
    ],
  },
};

export function getSuggestedAcademicPeriod(now = new Date()) {
  const month = now.getMonth() + 1; // 1-12
  const year = now.getFullYear();

  // Indonesian school year runs July - June
  const startYear = month >= 7 ? year : year - 1;
  const endYear = startYear + 1;
  const semesterType: 'GANJIL' | 'GENAP' = month >= 7 ? 'GANJIL' : 'GENAP';

  return {
    academicYearName: `${startYear}/${endYear}`,
    academicYearStart: `${startYear}-07-01`,
    academicYearEnd: `${endYear}-06-30`,
    semesterType,
    semesterStart: semesterType === 'GANJIL' ? `${startYear}-07-01` : `${endYear}-01-01`,
    semesterEnd: semesterType === 'GANJIL' ? `${startYear}-12-31` : `${endYear}-06-30`,
  };
}
