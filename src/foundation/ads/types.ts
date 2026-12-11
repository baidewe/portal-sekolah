export type AdCategory =
  | 'UNIVERSITAS'
  | 'PENERBIT_BUKU'
  | 'ATK'
  | 'BOOTCAMP_BIMBEL'
  | 'BEASISWA_EDUTECH'
  | 'MAKANAN_SEHAT'
  | 'KESEHATAN_ANAK'
  | 'PSIKOLOGI_ANAK';

export type AdPlacementSlot = 'LOGIN_CARD' | 'DASHBOARD_BANNER' | 'PUBLIC_WEBSITE';

export type AdTargetRole = 'ALL' | 'student' | 'parent' | 'teacher' | 'admin' | 'public';

export type AdTargetLevel =
  | 'ALL'
  | 'SD'
  | 'SMP'
  | 'SMA'
  | 'SMK'
  | 'KELAS_X'
  | 'KELAS_XI'
  | 'KELAS_XII';

export type AdCampaignStatus = 'DRAFT' | 'ACTIVE' | 'PAUSED' | 'ENDED';

export type AdInquiryStatus = 'NEW' | 'CONTACTED' | 'APPROVED' | 'REJECTED';

export interface AdCampaign {
  id: string;
  sponsorName: string;
  category: AdCategory;
  headline: string;
  description: string;
  imageUrl?: string;
  ctaText: string;
  targetUrl: string;
  slots: AdPlacementSlot[];
  targetRoles: AdTargetRole[];
  targetLevels: AdTargetLevel[];
  targetRegions: string[]; // Empty = Nasional
  startDate?: number;
  endDate?: number;
  priority: number; // 1 - 10
  status: AdCampaignStatus;
  impressions: number;
  clicks: number;
  createdAt: number;
  updatedAt: number;
}

export interface AdInquiry {
  id: string;
  organizationName: string;
  contactName: string;
  email: string;
  phone: string;
  category: AdCategory;
  targetAudience: string;
  notes: string;
  status: AdInquiryStatus;
  createdAt: number;
  updatedAt?: number;
}

export interface AdMatchContext {
  slot: AdPlacementSlot;
  role?: string | null;
  className?: string | null;
  schoolName?: string | null;
  schoolAddress?: string | null;
  adExempt?: boolean;
}

export const AD_CATEGORY_LABELS: Record<AdCategory, string> = {
  UNIVERSITAS: 'Universitas & PMB',
  PENERBIT_BUKU: 'Penerbit Buku & Modul',
  ATK: 'Peralatan Tulis & Sekolah',
  BOOTCAMP_BIMBEL: 'Bootcamp, Bimbel & Kursus',
  BEASISWA_EDUTECH: 'Beasiswa & Edutech',
  MAKANAN_SEHAT: 'Makanan & Nutrisi Sehat Anak',
  KESEHATAN_ANAK: 'Layanan Kesehatan Anak',
  PSIKOLOGI_ANAK: 'Psikologi & Tumbuh Kembang Anak',
};

export const AD_SLOT_LABELS: Record<AdPlacementSlot, string> = {
  LOGIN_CARD: 'Halaman Login Sekolah',
  DASHBOARD_BANNER: 'Banner Dashboard Portal',
  PUBLIC_WEBSITE: 'Website Publik & PPDB',
};

export const AD_ROLE_LABELS: Record<AdTargetRole, string> = {
  ALL: 'Semua Peran',
  student: 'Siswa',
  parent: 'Orang Tua / Wali',
  teacher: 'Guru',
  admin: 'Admin / Kurikulum / TU / Kepsek',
  public: 'Pengunjung Publik / PPDB',
};

export const AD_LEVEL_LABELS: Record<AdTargetLevel, string> = {
  ALL: 'Semua Jenjang & Kelas',
  SD: 'Jenjang SD / MI',
  SMP: 'Jenjang SMP / MTs',
  SMA: 'Jenjang SMA / MA',
  SMK: 'Jenjang SMK',
  KELAS_X: 'Khusus Kelas X (10)',
  KELAS_XI: 'Khusus Kelas XI (11)',
  KELAS_XII: 'Khusus Kelas XII (12)',
};
