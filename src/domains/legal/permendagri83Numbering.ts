import { toRomanMonth } from './legalDocumentTypes';

export interface Permendagri83ClassificationItem {
  code: string;
  title: string;
  example: string;
  group: 'jenjang' | 'umum' | 'kustom';
}

export interface DocTypeInfixOption {
  code: string;
  label: string;
  description: string;
}

export const DOC_TYPE_INFIX_OPTIONS: readonly DocTypeInfixOption[] = [
  { code: 'SK', label: 'SK — Surat Keputusan', description: 'SK Kepala Sekolah, SK Wali Kelas, SK Panitia' },
  { code: 'SK-KBM', label: 'SK-KBM — SK Pembagian Tugas Mengajar', description: 'SK beban mengajar, wali kelas, dan piket guru' },
  { code: 'ST', label: 'ST — Surat Tugas', description: 'Surat tugas lomba, pelatihan, bimtek, pengawas, MGMP' },
  { code: 'SU', label: 'SU — Surat Umum / Keluar', description: 'Surat dinas umum, balasan, pengantar' },
  { code: 'SKET', label: 'SKET — Surat Keterangan', description: 'Keterangan siswa aktif, PIP, berkelakuan baik' },
  { code: 'UND', label: 'UND — Surat Undangan', description: 'Undangan rapat, sosialisasi, wali murid, kegiatan' },
  { code: 'SE', label: 'SE — Surat Edaran', description: 'Edaran libur, jadwal ujian, tata tertib, pengumuman' },
  { code: 'SP', label: 'SP — Surat Permohonan / Pengantar', description: 'Permohonan bantuan, izin kegiatan, rekomendasi' },
  { code: 'MOU', label: 'MOU — Kerja Sama / MoU', description: 'Nota kesepahaman dengan lembaga mitra / DU-DI' },
] as const;

export type SchoolJenjangBand = 'SD' | 'SMP' | 'SMA' | 'SMK';

export function resolveJenjangBand(jenjang?: string | null, schoolName?: string | null): SchoolJenjangBand {
  const combined = `${String(jenjang || '')} ${String(schoolName || '')}`.toUpperCase();
  if (/\bSMK\b|\bMAK\b/.test(combined)) return 'SMK';
  if (/\bSMP\b|\bMTS\b/.test(combined)) return 'SMP';
  if (/\bSD\b|\bMI\b|\bSDN\b|\bSDI\b/.test(combined)) return 'SD';
  return 'SMA';
}

const JENJANG_BASE_META: Record<SchoolJenjangBand, { baseCode: string; label: string; short: string }> = {
  SD: { baseCode: '400.3.5', label: 'Sekolah Dasar (Umum)', short: 'SD/MI' },
  SMP: { baseCode: '400.3.6', label: 'Sekolah Menengah Pertama (Umum)', short: 'SMP/MTs' },
  SMA: { baseCode: '400.3.8', label: 'Sekolah Menengah Atas (Umum)', short: 'SMA/MA' },
  SMK: { baseCode: '400.3.9', label: 'Sekolah Menengah Kejuruan (Umum)', short: 'SMK' },
};

/**
 * Returns the official Permendagri No. 83 Tahun 2022 archive classification table
 * calibrated to the school's education level (defaulting to SMA 400.3.8.x as reference).
 */
export function getPermendagri83Catalog(
  jenjang?: string | null,
  schoolName?: string | null,
  customItems: Permendagri83ClassificationItem[] = []
): Permendagri83ClassificationItem[] {
  const band = resolveJenjangBand(jenjang, schoolName);
  const { baseCode, label, short } = JENJANG_BASE_META[band];

  const jenjangItems: Permendagri83ClassificationItem[] = [
    {
      code: baseCode,
      title: label,
      example: `Surat umum jenjang ${short} yang tidak memiliki sub-kode khusus.`,
      group: 'jenjang',
    },
    {
      code: `${baseCode}.1`,
      title: 'Kurikulum',
      example: 'Penyusunan KOSP/Kurikulum Merdeka, jadwal pelajaran, pembagian jam mengajar, kalender pendidikan.',
      group: 'jenjang',
    },
    {
      code: `${baseCode}.2`,
      title: 'Bahan Ajar',
      example: 'Pengadaan/distribusi buku teks pelajaran, modul ajar, LKS.',
      group: 'jenjang',
    },
    {
      code: `${baseCode}.3`,
      title: 'Pelatihan',
      example: `Pelatihan/diklat khusus tingkat ${short}.`,
      group: 'jenjang',
    },
    {
      code: `${baseCode}.4`,
      title: 'Block Grant',
      example: `Bantuan hibah/dana block grant khusus jenjang ${short}.`,
      group: 'jenjang',
    },
    {
      code: `${baseCode}.5`,
      title: 'Bimbingan Teknis / Sosialisasi',
      example: `Undangan atau penyelenggaraan bimtek/sosialisasi program ${short}.`,
      group: 'jenjang',
    },
    {
      code: `${baseCode}.6`,
      title: 'Lomba, Sayembara, Festival',
      example: 'Pengiriman siswa/guru lomba (OSN, O2SN, FLS2N), penyelenggaraan lomba antar-sekolah.',
      group: 'jenjang',
    },
    {
      code: `${baseCode}.7`,
      title: 'Bantuan Operasional Sekolah (BOS)',
      example: `Surat menyurat terkait pengelolaan/pelaporan dana BOS atau BPOPP ${short}.`,
      group: 'jenjang',
    },
    {
      code: `${baseCode}.8`,
      title: 'Bantuan Siswa Miskin',
      example: 'Pengajuan/verifikasi Program Indonesia Pintar (PIP) atau beasiswa siswa kurang mampu.',
      group: 'jenjang',
    },
  ];

  const generalItems: Permendagri83ClassificationItem[] = [
    {
      code: '400.3.10',
      title: 'Pendidik & Tenaga Kependidikan (PTK)',
      example: 'Pembinaan guru, MGMP, mutasi/penugasan internal PTK, sertifikasi.',
      group: 'umum',
    },
    {
      code: '400.3.11',
      title: 'Evaluasi & Penilaian Pendidikan',
      example: 'Penyelenggaraan ujian sekolah/CBT/ANBK, SK panitia ujian, pengumuman kelulusan.',
      group: 'umum',
    },
    {
      code: '000.1.5',
      title: 'Ketatausahaan & Kearsipan Umum',
      example: 'Undangan rapat komite/orang tua, surat keterangan umum, pengumuman operasional.',
      group: 'umum',
    },
    {
      code: '800.1',
      title: 'Kepegawaian',
      example: 'Surat tugas kedinasan pegawai, izin/cuti, surat pernyataan melaksanakan tugas.',
      group: 'umum',
    },
  ];

  const seen = new Set<string>();
  const out: Permendagri83ClassificationItem[] = [];
  for (const item of [...jenjangItems, ...generalItems, ...(customItems || [])]) {
    const cleanCode = String(item?.code || '').trim();
    if (!cleanCode || seen.has(cleanCode)) continue;
    seen.add(cleanCode);
    out.push({
      code: cleanCode,
      title: String(item.title || cleanCode).trim(),
      example: String(item.example || '').trim(),
      group: item.group || 'kustom',
    });
  }
  return out;
}

export function getDefaultClassificationForLegalKind(
  kind: string,
  jenjang?: string | null,
  schoolName?: string | null
): { classificationCode: string; infix: string } {
  const band = resolveJenjangBand(jenjang, schoolName);
  const { baseCode } = JENJANG_BASE_META[band];

  switch (kind) {
    case 'SK_TUGAS_MENGAJAR':
      return { classificationCode: `${baseCode}.1`, infix: 'SK-KBM' };
    case 'SK_WALI_KELAS':
      return { classificationCode: `${baseCode}.1`, infix: 'SK' };
    case 'SURAT_TUGAS':
      return { classificationCode: '400.3.10', infix: 'ST' };
    case 'SK_YAYASAN':
    case 'SK_DINAS':
      return { classificationCode: baseCode, infix: 'SK' };
    default:
      return { classificationCode: baseCode, infix: 'SU' };
  }
}

export function deriveSchoolShortCode(schoolName?: string | null): string {
  const clean = String(schoolName || '').trim();
  if (!clean) return 'SEKOLAH';
  const words = clean
    .replace(/[^a-zA-Z0-9\s]+/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 1) {
    return words[0].toUpperCase().slice(0, 12);
  }
  // Build crisp acronym (e.g. "SMAS Islam Diponegoro Wagir" -> "SMASIDW" or "SMAIDIPWA" customizable)
  const acronym = words.map((w) => w[0]).join('').toUpperCase().slice(0, 10);
  return acronym || 'SEKOLAH';
}

export function formatPermendagri83DocNumber(params: {
  classificationCode: string;
  sequenceNumber: number;
  infix: string;
  schoolShortCode: string;
  issuedDate?: string; // YYYY-MM-DD
}): string {
  const code = String(params.classificationCode || '400.3.8').trim();
  const seq = Math.max(1, Math.floor(Number(params.sequenceNumber) || 1));
  const seqStr = String(seq).padStart(3, '0');
  const infix = String(params.infix || 'SU')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9\-]+/g, '')
    .slice(0, 12) || 'SU';
  const school = String(params.schoolShortCode || 'SEKOLAH')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9\-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 16) || 'SEKOLAH';

  const now = new Date();
  let year = String(now.getFullYear());
  let month = now.getMonth() + 1;
  const dateMatch = String(params.issuedDate || '').trim().match(/^(\d{4})-(\d{2})/);
  if (dateMatch) {
    year = dateMatch[1];
    month = Math.max(1, Math.min(12, Number(dateMatch[2]) || month));
  }

  return `${code}/${seqStr}/${infix}/${school}/${toRomanMonth(month)}/${year}`;
}

/**
 * Extracts the continuous sequence number from an existing formatted document number
 * belonging to the specified calendar year (supports both Permendagri 83 and legacy 421.x formats).
 */
export function extractSequenceFromDocNumber(docNumber: string, targetYear: string): number {
  const raw = String(docNumber || '').trim();
  if (!raw) return 0;
  const parts = raw.split('/').map((p) => p.trim());
  if (parts.length < 2) return 0;

  // Verify year matches if a 4-digit year segment exists at the end
  const lastPart = parts[parts.length - 1];
  if (/^\d{4}$/.test(lastPart) && lastPart !== String(targetYear)) {
    return 0;
  }

  // Standard pattern: <classification>/<seq>/<infix>/...
  const seqCandidate = parts[1];
  if (/^\d{1,5}$/.test(seqCandidate)) {
    return Number(seqCandidate);
  }
  return 0;
}

export interface SchoolLetterNumberingConfig {
  id: string;
  tenantId: string;
  schoolShortCode: string;
  /** Last issued continuous sequence number per calendar year (e.g. { "2026": 14 }) */
  yearCounters: Record<string, number>;
  customClassifications?: Permendagri83ClassificationItem[];
  updatedAt: number;
  updatedByName?: string;
}

/**
 * Computes the next guaranteed continuous sequence number for `year`, taking the maximum of:
 * 1) persisted unified counter (`config.yearCounters[year]`)
 * 2) all existing outgoing letters (`letters`) in `year`
 * 3) all existing school legal documents (`teacher_legal_docs`) in `year`
 */
export function computeNextContinuousSequence(params: {
  year: string;
  configLastSeq?: number;
  existingDocNumbers?: Array<{ docNumber?: string; sequenceNumber?: number; year?: string }>;
}): number {
  const yr = String(params.year || new Date().getFullYear());
  let maxSeq = Math.max(0, Math.floor(Number(params.configLastSeq) || 0));

  for (const item of params.existingDocNumbers || []) {
    if (item.sequenceNumber && (!item.year || String(item.year) === yr)) {
      maxSeq = Math.max(maxSeq, Math.floor(Number(item.sequenceNumber) || 0));
    }
    if (item.docNumber) {
      const parsed = extractSequenceFromDocNumber(item.docNumber, yr);
      if (parsed > maxSeq) maxSeq = parsed;
    }
  }

  return maxSeq + 1;
}
