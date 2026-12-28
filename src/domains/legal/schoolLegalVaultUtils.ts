import { hasPrincipalRole } from '../../foundation/security/executiveRbac';

export type SchoolLegalCategory =
  | 'KEMENKUMHAM'
  | 'NPSN_NSS'
  | 'IOS'
  | 'AKREDITASI'
  | 'TANAH_BANGUNAN'
  | 'SK_KEPALA_SEKOLAH'
  | 'NPWP_KEUANGAN'
  | 'MOU_KEMITRAAN'
  | 'LAINNYA';

export interface SchoolLegalCategoryMeta {
  code: SchoolLegalCategory;
  label: string;
  shortLabel: string;
  description: string;
  isCore: boolean;
  defaultPermanent: boolean;
}

export const SCHOOL_LEGAL_CATEGORIES: readonly SchoolLegalCategoryMeta[] = [
  {
    code: 'KEMENKUMHAM',
    label: 'Akta Yayasan & SK Kemenkumham (AHU)',
    shortLabel: 'Kemenkumham / Akta',
    description: 'Akta pendirian badan hukum yayasan & pengesahan SK Kemenkumham RI.',
    isCore: true,
    defaultPermanent: true,
  },
  {
    code: 'NPSN_NSS',
    label: 'Sertifikat NPSN / NSS',
    shortLabel: 'NPSN / NSS',
    description: 'Sertifikat Nomor Pokok Sekolah Nasional & Nomor Statistik Sekolah.',
    isCore: true,
    defaultPermanent: true,
  },
  {
    code: 'IOS',
    label: 'Izin Operasional Sekolah (IOS / SK Pendirian)',
    shortLabel: 'Izin Operasional (IOS)',
    description: 'SK izin pendirian dan izin operasional resmi dari Dinas Pendidikan / Pemprov.',
    isCore: true,
    defaultPermanent: false,
  },
  {
    code: 'AKREDITASI',
    label: 'Sertifikat Akreditasi (BAN-S/M)',
    shortLabel: 'Akreditasi',
    description: 'Sertifikat & SK penetapan peringkat akreditasi sekolah (masa berlaku 5 tahun).',
    isCore: true,
    defaultPermanent: false,
  },
  {
    code: 'TANAH_BANGUNAN',
    label: 'Status Tanah & Bangunan (SHM / Wakaf / IMB-PBG)',
    shortLabel: 'Status Tanah',
    description: 'Sertifikat hak milik (SHM), HGB, akta ikrar wakaf, perjanjian sewa, atau IMB/PBG.',
    isCore: true,
    defaultPermanent: true,
  },
  {
    code: 'SK_KEPALA_SEKOLAH',
    label: 'SK Pengangkatan Kepala Sekolah',
    shortLabel: 'SK Kepala Sekolah',
    description: 'Surat Keputusan pengangkatan Kepala Sekolah aktif dari Yayasan / Dinas.',
    isCore: true,
    defaultPermanent: false,
  },
  {
    code: 'NPWP_KEUANGAN',
    label: 'NPWP Lembaga & Rekening Resmi',
    shortLabel: 'NPWP / Rekening',
    description: 'Kartu NPWP sekolah/yayasan dan dokumen legal rekening resmi (BOS/Yayasan).',
    isCore: true,
    defaultPermanent: true,
  },
  {
    code: 'MOU_KEMITRAAN',
    label: 'MoU / Perjanjian Kerja Sama',
    shortLabel: 'MoU / Kerja Sama',
    description: 'Nota kesepahaman dengan DU/DI, universitas, puskesmas, atau lembaga mitra.',
    isCore: false,
    defaultPermanent: false,
  },
  {
    code: 'LAINNYA',
    label: 'Dokumen Legal Sekolah Lainnya',
    shortLabel: 'Legal Lainnya',
    description: 'Arsip legal institusi lainnya (surat keputusan yayasan, izin khusus, dll.).',
    isCore: false,
    defaultPermanent: true,
  },
] as const;

export const SCHOOL_LEGAL_CATEGORY_MAP: Record<SchoolLegalCategory, SchoolLegalCategoryMeta> =
  SCHOOL_LEGAL_CATEGORIES.reduce(
    (acc, item) => {
      acc[item.code] = item;
      return acc;
    },
    {} as Record<SchoolLegalCategory, SchoolLegalCategoryMeta>
  );

export const VALID_SCHOOL_LEGAL_CATEGORIES = new Set<string>(
  SCHOOL_LEGAL_CATEGORIES.map((c) => c.code)
);

export interface SchoolLegalVaultDoc {
  id: string;
  tenantId: string;
  category: SchoolLegalCategory;
  title: string;
  docNumber: string;
  issuer: string;
  issuedDate: string; // YYYY-MM-DD or ''
  isPermanent: boolean;
  expiresAt: string; // YYYY-MM-DD or ''
  notes: string;
  allowTuRead: boolean;
  fileName: string;
  fileMime: string;
  fileSize: number;
  uploadedByUid: string;
  uploadedByName: string;
  createdAt: number;
  updatedAt: number;
}

export type VaultExpiryStatus = 'PERMANENT' | 'ACTIVE' | 'EXPIRING_SOON' | 'EXPIRED' | 'NO_EXPIRY';

export interface VaultExpiryState {
  status: VaultExpiryStatus;
  daysRemaining: number | null;
  label: string;
}

export const EXPIRING_SOON_THRESHOLD_DAYS = 180; // 6 months lead time for IOS / Akreditasi renewal

/**
 * Evaluates the validity status of an institutional legal document.
 */
export function computeVaultExpiryState(
  doc: Pick<SchoolLegalVaultDoc, 'isPermanent' | 'expiresAt'>,
  nowMs: number = Date.now()
): VaultExpiryState {
  if (doc.isPermanent) {
    return {
      status: 'PERMANENT',
      daysRemaining: null,
      label: 'Berlaku Permanen',
    };
  }
  const cleanExp = String(doc.expiresAt || '').trim();
  const match = cleanExp.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) {
    return {
      status: 'NO_EXPIRY',
      daysRemaining: null,
      label: 'Masa Berlaku Belum Diisi',
    };
  }
  const expDate = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 23, 59, 59);
  const diffMs = expDate.getTime() - nowMs;
  const daysRemaining = Math.floor(diffMs / 86_400_000);

  if (daysRemaining < 0) {
    return {
      status: 'EXPIRED',
      daysRemaining,
      label: `Kedaluwarsa (${Math.abs(daysRemaining)} hari lalu)`,
    };
  }
  if (daysRemaining <= EXPIRING_SOON_THRESHOLD_DAYS) {
    return {
      status: 'EXPIRING_SOON',
      daysRemaining,
      label: daysRemaining === 0 ? 'Berakhir Hari Ini' : `Habis ${daysRemaining} hari lagi`,
    };
  }
  return {
    status: 'ACTIVE',
    daysRemaining,
    label: 'Masih Berlaku',
  };
}

export interface CoreLegalChecklistItem {
  category: SchoolLegalCategory;
  shortLabel: string;
  label: string;
  count: number;
  hasDocument: boolean;
  hasExpiringOrExpired: boolean;
}

export interface CoreLegalChecklistSummary {
  items: CoreLegalChecklistItem[];
  completedCount: number;
  totalCoreCount: number;
  expiringCount: number;
  expiredCount: number;
  tuSharedCount: number;
}

export function computeCoreLegalChecklist(
  docs: SchoolLegalVaultDoc[],
  nowMs: number = Date.now()
): CoreLegalChecklistSummary {
  let expiringCount = 0;
  let expiredCount = 0;
  let tuSharedCount = 0;

  for (const d of docs) {
    if (d.allowTuRead) tuSharedCount += 1;
    const exp = computeVaultExpiryState(d, nowMs);
    if (exp.status === 'EXPIRING_SOON') expiringCount += 1;
    if (exp.status === 'EXPIRED') expiredCount += 1;
  }

  const coreCategories = SCHOOL_LEGAL_CATEGORIES.filter((c) => c.isCore);
  const items: CoreLegalChecklistItem[] = coreCategories.map((cat) => {
    const matching = docs.filter((d) => d.category === cat.code);
    const hasExpiringOrExpired = matching.some((d) => {
      const s = computeVaultExpiryState(d, nowMs).status;
      return s === 'EXPIRING_SOON' || s === 'EXPIRED';
    });
    return {
      category: cat.code,
      shortLabel: cat.shortLabel,
      label: cat.label,
      count: matching.length,
      hasDocument: matching.length > 0,
      hasExpiringOrExpired,
    };
  });

  const completedCount = items.filter((i) => i.hasDocument).length;

  return {
    items,
    completedCount,
    totalCoreCount: items.length,
    expiringCount,
    expiredCount,
    tuSharedCount,
  };
}

export interface SchoolLegalVaultAccess {
  isPrincipal: boolean;
  isTu: boolean;
  canManage: boolean;
  canViewAny: boolean;
}

/**
 * Zero-Trust RBAC policy for Institutional School Legal Vault:
 * - Principal (`admin` / `principal`): Full management (upload, edit, delete, grant/revoke TU access, view, print).
 * - TU (`tu`): Read & Print ONLY for documents explicitly marked `allowTuRead === true` by Principal.
 * - Pure School Admin (`super_admin`), Teachers, Students, Curriculum, etc.: DENIED.
 */
export function resolveSchoolLegalVaultAccess(roles: Iterable<string>): SchoolLegalVaultAccess {
  const roleSet = new Set(Array.from(roles, (r) => String(r || '').trim()).filter(Boolean));
  const isPrincipal = hasPrincipalRole(roleSet);
  const isTu = roleSet.has('tu');
  return {
    isPrincipal,
    isTu,
    canManage: isPrincipal,
    canViewAny: isPrincipal || isTu,
  };
}

export function canRoleReadVaultDocument(
  roles: Iterable<string>,
  doc: Pick<SchoolLegalVaultDoc, 'allowTuRead'>
): boolean {
  const access = resolveSchoolLegalVaultAccess(roles);
  if (access.isPrincipal) return true;
  if (access.isTu && doc.allowTuRead) return true;
  return false;
}

export function formatFileSizeCompact(bytes: number): string {
  const n = Number(bytes || 0);
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}
