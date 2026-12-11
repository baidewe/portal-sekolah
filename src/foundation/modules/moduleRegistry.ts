export interface ModuleDefinition {
  id: string;
  name: string;
  desc: string;
  category: 'core' | 'academic' | 'operations' | 'growth';
  dependencies: string[];
  defaultEnabled: boolean;
}

/**
 * Single Source of Truth (SSOT) for all EduOS SaaS Modules.
 * Used consistently across Platform HUB toggles, ModuleCatalogService,
 * EntitlementService, ModuleGuard, and tenant seeding.
 */
export const PLATFORM_MODULE_CATALOG: ModuleDefinition[] = [
  {
    id: 'academic',
    name: 'Akademik & Kurikulum',
    desc: 'Manajemen kurikulum, struktur jam, kalender AI, jadwal, dan ujian',
    category: 'academic',
    dependencies: [],
    defaultEnabled: true,
  },
  {
    id: 'student',
    name: 'Kesiswaan',
    desc: 'Portal siswa, jadwal kelas, poin, dan kartu pelajar',
    category: 'academic',
    dependencies: ['academic'],
    defaultEnabled: true,
  },
  {
    id: 'teacher',
    name: 'Kepegawaian & Guru',
    desc: 'Absensi mengajar, nilai, Prota/Promes, wali kelas, dan guru piket',
    category: 'academic',
    dependencies: ['academic'],
    defaultEnabled: true,
  },
  {
    id: 'parent',
    name: 'Portal Orang Tua',
    desc: 'Pemantauan kehadiran, nilai, tagihan, dan persetujuan wali murid',
    category: 'academic',
    dependencies: ['student'],
    defaultEnabled: true,
  },
  {
    id: 'admin',
    name: 'Manajemen Kepala Sekolah',
    desc: 'Dashboard overview kepala sekolah dan pengawasan eksekutif',
    category: 'core',
    dependencies: [],
    defaultEnabled: true,
  },
  {
    id: 'tu',
    name: 'Tata Usaha (TU)',
    desc: 'Persuratan resmi, template surat AI, cetak ujian, dan data siswa/wali',
    category: 'operations',
    dependencies: [],
    defaultEnabled: true,
  },
  {
    id: 'finance',
    name: 'Keuangan & SPP',
    desc: 'Master tagihan, persetujuan pembayaran, riwayat, dan laporan tunggakan',
    category: 'operations',
    dependencies: ['student'],
    defaultEnabled: true,
  },
  {
    id: 'admission',
    name: 'PPDB Online',
    desc: 'Pendaftaran peserta didik baru, verifikasi berkas, seleksi, dan daftar ulang',
    category: 'growth',
    dependencies: [],
    defaultEnabled: true,
  },
  {
    id: 'supervision',
    name: 'Supervisi Administrasi',
    desc: 'Evaluasi dan supervisi perangkat ajar guru oleh kepala sekolah/supervisor',
    category: 'operations',
    dependencies: ['teacher'],
    defaultEnabled: true,
  },
  {
    id: 'document',
    name: 'Manajemen Dokumen',
    desc: 'Penyimpanan arsip surat dan dokumen digital sekolah',
    category: 'operations',
    dependencies: [],
    defaultEnabled: true,
  },
  {
    id: 'website',
    name: 'Website Sekolah & CMS',
    desc: 'Halaman profil publik sekolah, berita, pengumuman, dan custom domain',
    category: 'growth',
    dependencies: [],
    defaultEnabled: true,
  },
  {
    id: 'ai',
    name: 'AI Features',
    desc: 'Ekstraksi kalender akademik AI, generator template surat AI, dan asisten AI',
    category: 'growth',
    dependencies: [],
    defaultEnabled: true,
  },
  {
    id: 'reporting',
    name: 'Reporting & Analitik',
    desc: 'Laporan lanjutan, ekspor data, dan analitik performa sekolah',
    category: 'operations',
    dependencies: [],
    defaultEnabled: true,
  },
];

export const ALL_MODULE_IDS: string[] = PLATFORM_MODULE_CATALOG.map((m) => m.id);

/**
 * EduOS is 100% Free for all schools (monetized via curated Education & Child Wellness Sponsors).
 * Every newly registered school receives all 13 canonical modules by default.
 */
export const PLAN_DEFAULT_MODULES: Record<string, string[]> = {
  free: [...ALL_MODULE_IDS],
  basic: [...ALL_MODULE_IDS],
  standard: [...ALL_MODULE_IDS],
  premium: [...ALL_MODULE_IDS],
  professional: [...ALL_MODULE_IDS],
  enterprise: [...ALL_MODULE_IDS],
};

/**
 * Canonical module resolution precedence (SSOT):
 * 1. Explicit `tenant.entitlements` array (Platform HUB toggle override — even if empty `[]`)
 * 2. Legacy `tenant.features` array (backward compatibility for seeded/migrated tenants)
 * 3. Subscription plan `includedModules` array
 * 4. Plan-based fallback or full legacy module set
 */
export function resolveTenantActiveModules(
  tenantData?: { entitlements?: unknown; features?: unknown } | null,
  planIncludedModules?: unknown,
  fallbackPlanId?: string,
): string[] {
  if (Array.isArray(tenantData?.entitlements)) {
    return Array.from(new Set(tenantData.entitlements.filter((m): m is string => typeof m === 'string')));
  }
  if (Array.isArray(tenantData?.features)) {
    return Array.from(new Set(tenantData.features.filter((m): m is string => typeof m === 'string')));
  }
  if (Array.isArray(planIncludedModules) && planIncludedModules.length > 0) {
    return Array.from(new Set(planIncludedModules.filter((m): m is string => typeof m === 'string')));
  }
  if (fallbackPlanId && PLAN_DEFAULT_MODULES[fallbackPlanId.toLowerCase()]) {
    return [...PLAN_DEFAULT_MODULES[fallbackPlanId.toLowerCase()]];
  }
  return [...ALL_MODULE_IDS];
}
