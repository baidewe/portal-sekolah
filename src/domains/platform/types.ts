import { Result } from '../../foundation/core/Result';

export interface TenantSummary {
  id: string;
  name: string;
  code: string;
  status: 'ACTIVE' | 'SUSPENDED' | 'EXPIRED' | 'ARCHIVED' | 'PROVISIONING';
  subscriptionPlan: string;
  subscriptionStatus: 'ACTIVE' | 'PAST_DUE' | 'CANCELED' | 'TRIAL';
  expiryDate: number;
  activeModules: string[];
  currentVersion: string;
  releaseChannel: string;
  createdAt: number;
  lastActivity?: number;
}

export interface SaasHeroConfig {
  headline: string;
  subheadline: string;
  ctaText: string;
  ctaLink: string;
  secondaryCtaText: string;
  secondaryCtaLink: string;
}

export interface SaasFeature {
  id: string;
  title: string;
  desc: string;
  icon: string;
}

export interface SaasPricingPlan {
  id: string;
  name: string;
  price: string;
  period: string;
  desc: string;
  features: string[];
  popular: boolean;
}

export interface SaasWebsiteConfig {
  hero: SaasHeroConfig;
  features: SaasFeature[];
  pricing: SaasPricingPlan[];
  updatedAt: number;
}

/**
 * Single Source of Truth default SaaS Landing Page config (100% Free Forever + Curated Education Sponsors).
 * Shared by both public `SaasLanding.tsx` (/) and Platform HUB CMS `SaasWebsitePanel.tsx` (/platform).
 */
export const DEFAULT_SAAS_WEBSITE_CONFIG: SaasWebsiteConfig = {
  hero: {
    headline: 'Portal Sekolah Digital <span class="text-blue-600">100% Gratis</span> untuk Seluruh Sekolah Indonesia',
    subheadline:
      'Semua 13+ modul manajemen sekolah — PPDB, Akademik & Jadwal AI, Prota/Promes & RPP AI, LMS Buku Interaktif, E-Sign Digital QR, Keuangan SPP, Tata Usaha, hingga Portal Orang Tua — gratis selamanya tanpa biaya langganan.',
    ctaText: 'Daftarkan Sekolah Gratis',
    ctaLink: '/subscribe',
    secondaryCtaText: 'Pelajari Fitur',
    secondaryCtaLink: '#fitur',
  },
  features: [
    {
      id: 'f1',
      title: '100% Gratis Penuh Seluruh Modul',
      desc: 'Tanpa paywall dan tanpa batas jumlah siswa. Sekolah langsung mendapat akses penuh ke seluruh 13+ modul inti, termasuk AI BYOK, LMS Buku Interaktif, dan E-Sign Digital QR.',
      icon: '🎓',
    },
    {
      id: 'f2',
      title: 'Data Terisolasi & Aman (Multi-Tenant)',
      desc: 'Setiap sekolah memiliki ruang data, kop surat resmi, dan admin sendiri yang terisolasi penuh dengan kontrol akses RBAC yang ketat serta Mode Virtual Sandbox untuk uji coba aman.',
      icon: '🔒',
    },
    {
      id: 'f3',
      title: 'Didukung Sponsor Edukasi Terkurasi',
      desc: 'Biaya server disubsidi oleh mitra pendidikan, penerbit buku, kampus, nutrisi sehat, dan kesehatan anak yang ramah lingkungan sekolah.',
      icon: '🤝',
    },
  ],
  pricing: [],
  updatedAt: Date.now(),
};

export interface IPlatformHubService {
  getAllTenants(): Promise<Result<TenantSummary[]>>;
  getTenantDetails(tenantId: string): Promise<Result<TenantSummary>>;
  suspendTenant(tenantId: string, reason: string): Promise<Result<void>>;
  restoreTenant(tenantId: string): Promise<Result<void>>;
  createTenant(data: { name: string; domainPrefix: string; email: string; subscriptionPlan: string }): Promise<Result<string>>;
  updateTenantModules(tenantId: string, modules: string[]): Promise<Result<void>>;
  updateTenantSubscription(tenantId: string, planId: string): Promise<Result<void>>;
  getSaasWebsiteConfig(): Promise<Result<SaasWebsiteConfig>>;
  updateSaasWebsiteConfig(config: Partial<SaasWebsiteConfig>): Promise<Result<void>>;
}
