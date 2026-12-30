/**
 * Corporate School Legal Documents & Teacher Certificate Vault Domain Types
 *
 * Stored in `teacher_legal_docs` (via `app_documents` — works seamlessly in Live MySQL,
 * Virtual Sandbox Mode, and Full Backup JSON v3.0).
 *
 * RBAC Segregation of Duties:
 * - TU (`tu`): Drafts SK/Surat Tugas, generates bulk SK Tugas Mengajar drafts from Curriculum data,
 *   uploads external SK Yayasan / SK Dinas scans, and verifies teacher certificates. CANNOT e-sign as Principal.
 * - Kepala Sekolah (`admin`) / Admin Sekolah (`super_admin`): Drafts, reviews, digitally E-Signs (SHA-256 + QR),
 *   revokes (`REVOKED`), and verifies teacher certificates.
 * - Guru (`teacher`): Read-only access to own official SK/Surat Tugas/SK Yayasan (`recipientUid === uid`),
 *   and self-upload for external training certificates (`SERTIFIKAT_PELATIHAN`).
 */

export type LegalDocKind =
  | 'SK_TUGAS_MENGAJAR'
  | 'SURAT_TUGAS'
  | 'SK_WALI_KELAS'
  | 'SK_YAYASAN'
  | 'SK_DINAS'
  | 'SERTIFIKAT_PELATIHAN'
  | 'LAINNYA';

export type LegalDocOrigin = 'APP_GENERATED' | 'TU_UPLOAD' | 'TEACHER_UPLOAD';

export type LegalDocStatus =
  | 'DRAFT'
  | 'PENDING_SIGN'
  | 'SIGNED'
  | 'REVOKED'
  | 'PENDING_VERIFY'
  | 'VERIFIED'
  | 'REJECTED';

export type LegalIssuerInstitution = 'SEKOLAH' | 'YAYASAN' | 'DINAS' | 'EKSTERNAL';

export interface TeachingAssignmentRow {
  subject: string;
  className: string;
  hours: number;
}

export type ExtraTaskCategory = 'utama_12' | 'lain_2' | 'guru_wali';

export interface ExtraTaskEquivalencyRow {
  taskName: string;
  detail?: string;
  hours: number;
  /** Permendikdasmen No. 11/2025 category: Utama (12 JTM), Tambahan Lain (2 JTM, max 6 JTM), or Guru Wali (2 JTM in 37h30m workload) */
  category?: ExtraTaskCategory;
}

export interface TeacherLegalDocument {
  id: string;
  tenantId: string;
  academicYear: string;
  semester: string;
  kind: LegalDocKind;
  origin: LegalDocOrigin;
  status: LegalDocStatus;

  docNumber: string;
  /** Permendagri No. 83 Tahun 2022 archive classification code (e.g. "400.3.8.1") */
  classificationCode?: string;
  /** Document type infix (e.g. "SK", "SK-KBM", "ST", "SU", "SKET") */
  docTypeInfix?: string;
  /** Unified continuous sequence number for the calendar year */
  sequenceNumber?: number;
  title: string;
  issuedDate: string; // ISO YYYY-MM-DD

  recipientUid: string;
  recipientName: string;
  recipientEmail?: string;
  recipientNip?: string;

  issuerInstitution: LegalIssuerInstitution;
  issuerLabel: string;

  // For APP_GENERATED documents (Zero storage overhead — rendered cleanly to PDF with QR on demand)
  contentText?: string;
  legalBasis?: string;
  teachingAssignments?: TeachingAssignmentRow[];
  extraTaskEquivalencies?: ExtraTaskEquivalencyRow[];
  homeroomClass?: string;
  piketDays?: string[];
  totalJp?: number;
  taskPeriod?: string;
  taskLocation?: string;

  // For TU_UPLOAD (SK Yayasan / SK Dinas) & TEACHER_UPLOAD (Sertifikat Pelatihan)
  fileUrl?: string;
  fileName?: string;
  trainingOrganizer?: string;
  trainingHours?: number;
  trainingYear?: string;

  // Digital Signature & Cryptographic Integrity (Internal Corporate E-Sign + QR SHA-256)
  signatureProvider?: 'INTERNAL_QR_SHA256' | 'EXTERNAL_PHYSICAL_SCAN';
  signerUid?: string;
  signerName?: string;
  signerTitle?: string;
  signerNip?: string;
  signedAt?: number;
  signatureImageUrl?: string;
  signatureHash?: string; // 64-char SHA-256 hex digest

  // Revocation / Verification Audit
  revokedAt?: number;
  revokedByUid?: string;
  revokedByName?: string;
  revokeReason?: string;

  verifiedByUid?: string;
  verifiedByName?: string;
  verifiedAt?: number;
  verificationNote?: string;

  createdByUid: string;
  createdByName: string;
  createdAt: number;
  updatedAt: number;
}

export type LetterheadMode = 'structured' | 'custom_image';

export interface SchoolLetterheadInfo {
  schoolName: string;
  foundationName?: string;
  accreditationStatus?: string; // e.g. "TERAKREDITASI 'B'" or "STATUS : TERAKREDITASI 'B'"
  nss?: string; // e.g. "302051824001"
  npsn?: string; // e.g. "20517834"
  address?: string;
  phone?: string;
  email?: string;
  website?: string;
  logoUrl?: string;
  secondaryLogoUrl?: string;
  letterheadMode?: LetterheadMode;
  customLetterheadImageUrl?: string;
  principalName?: string;
  principalNip?: string;
  principalSignatureUrl?: string;
  schoolStampUrl?: string;
  jenjang?: string; // SD | MI | SMP | MTs | SMA | MA | SMK
  postalCode?: string;
  village?: string; // Desa / Kelurahan
  district?: string; // Kecamatan
  city?: string; // Kabupaten / Kota
  province?: string;
}

/**
 * Formats official Indonesian Kop Surat lines consistently across HTML print & jsPDF exports.
 */
export function formatLetterheadLines(letterhead: SchoolLetterheadInfo): {
  foundationLine: string;
  schoolLine: string;
  accreditationLine: string;
  idsLine: string;
  addressLine: string;
  contactLine: string;
} {
  const foundationLine = (letterhead.foundationName || '').trim().toUpperCase();
  const schoolLine = (letterhead.schoolName || 'SEKOLAH').trim().toUpperCase();

  const rawAcc = (letterhead.accreditationStatus || '').trim();
  const accreditationLine = rawAcc
    ? /^status\s*:/i.test(rawAcc)
      ? rawAcc.toUpperCase()
      : `STATUS : ${rawAcc.toUpperCase()}`
    : '';

  const idParts: string[] = [];
  if (letterhead.nss?.trim()) idParts.push(`NSS : ${letterhead.nss.trim()}`);
  if (letterhead.npsn?.trim()) idParts.push(`NPSN : ${letterhead.npsn.trim()}`);
  const idsLine = idParts.join('   ');

  const rawAddr = (letterhead.address || '').trim();
  const rawPhone = (letterhead.phone || '').trim();
  const hasPhoneInAddr = rawAddr && /telp\.?|tlp\.?|phone/i.test(rawAddr);
  const addressLine = [
    rawAddr,
    rawPhone && !hasPhoneInAddr ? `Telp. ${rawPhone}` : '',
  ]
    .filter(Boolean)
    .join(' ');

  const contactParts: string[] = [];
  if (letterhead.email?.trim()) contactParts.push(`E-mail : ${letterhead.email.trim()}`);
  if (letterhead.website?.trim()) contactParts.push(`Website : ${letterhead.website.trim()}`);
  const contactLine = contactParts.join('  |  ');

  return {
    foundationLine,
    schoolLine,
    accreditationLine,
    idsLine,
    addressLine,
    contactLine,
  };
}

export const LEGAL_DOC_KIND_META: Record<
  LegalDocKind,
  { label: string; shortLabel: string; badgeClass: string }
> = {
  SK_TUGAS_MENGAJAR: {
    label: 'SK Pembagian Tugas Mengajar',
    shortLabel: 'SK Mengajar',
    badgeClass: 'bg-blue-50 text-blue-700 border-blue-200',
  },
  SURAT_TUGAS: {
    label: 'Surat Tugas Khusus / Insidental',
    shortLabel: 'Surat Tugas',
    badgeClass: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  },
  SK_WALI_KELAS: {
    label: 'SK Penugasan Wali Kelas',
    shortLabel: 'SK Wali Kelas',
    badgeClass: 'bg-sky-50 text-sky-700 border-sky-200',
  },
  SK_YAYASAN: {
    label: 'SK Yayasan (GTY / GTT / Pengangkatan)',
    shortLabel: 'SK Yayasan',
    badgeClass: 'bg-purple-50 text-purple-700 border-purple-200',
  },
  SK_DINAS: {
    label: 'SK Dinas / Pemerintah (PNS / PPPK / Inpassing)',
    shortLabel: 'SK Dinas',
    badgeClass: 'bg-teal-50 text-teal-700 border-teal-200',
  },
  SERTIFIKAT_PELATIHAN: {
    label: 'Sertifikat Pelatihan / Diklat / Workshop',
    shortLabel: 'Sertifikat',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  LAINNYA: {
    label: 'Dokumen Legal Lainnya',
    shortLabel: 'Lainnya',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
  },
};

export const LEGAL_DOC_STATUS_META: Record<
  LegalDocStatus,
  { label: string; badgeClass: string }
> = {
  DRAFT: {
    label: 'Draft',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
  },
  PENDING_SIGN: {
    label: 'Menunggu E-Sign KS',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  SIGNED: {
    label: 'Sah • E-Signed',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  REVOKED: {
    label: 'Dicabut / Tidak Berlaku',
    badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
  },
  PENDING_VERIFY: {
    label: 'Menunggu Verifikasi',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  VERIFIED: {
    label: 'Terverifikasi Resmi',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  REJECTED: {
    label: 'Ditolak / Perlu Perbaikan',
    badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
  },
};

export function toRomanMonth(monthOneBased: number): string {
  const romans = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];
  return romans[Math.max(0, Math.min(11, monthOneBased - 1))] || 'I';
}

export function buildVerifyDocumentUrl(docId: string, signatureHash?: string): string {
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const base = `${origin}/verify-doc/${encodeURIComponent(docId)}`;
  return signatureHash ? `${base}?hash=${encodeURIComponent(signatureHash.slice(0, 24))}` : base;
}
