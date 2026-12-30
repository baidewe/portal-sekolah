import {
  TenantPublicProfile,
  WebsiteFontStyle,
  WebsiteSectionConfig,
  WebsiteTemplateId,
} from '../types';

export interface WebsiteTemplateMeta {
  id: WebsiteTemplateId;
  name: string;
  badge?: string;
  tagline: string;
  idealFor: string;
  recommendedFont: WebsiteFontStyle;
  recommendedColors: {
    primary: string;
    secondary: string;
    accent: string;
  };
}

export const WEBSITE_TEMPLATES: WebsiteTemplateMeta[] = [
  {
    id: 'prestige-academy',
    name: 'Prestige Editorial',
    badge: 'Unggulan • Gaya The Walker School',
    tagline: 'Editorial sekolah unggulan dengan top-bar resmi, hero sinematik navy-emas, 4 pilar navigasi, berita & agenda terpisah, dan banner PPDB berwibawa.',
    idealFor: 'SMA, SMK, Sekolah Swasta Unggulan, Boarding School',
    recommendedFont: 'editorial-serif',
    recommendedColors: {
      primary: '#0f2744',
      secondary: '#16355c',
      accent: '#d99b26',
    },
  },
  {
    id: 'classic-academic',
    name: 'Classic Academic',
    badge: 'Formal & Terstruktur',
    tagline: 'Tata letak resmi 2-kolom terang (teks kiri & foto kampus kanan), rapi, informatif, dan mudah dibaca wali murid.',
    idealFor: 'SMP, SMA, Yayasan Pendidikan Formal',
    recommendedFont: 'editorial-serif',
    recommendedColors: {
      primary: '#1e3a8a',
      secondary: '#0f172a',
      accent: '#2563eb',
    },
  },
  {
    id: 'madrasah-emerald',
    name: 'Madrasah & Sekolah Islam',
    badge: 'Elegan Islami',
    tagline: 'Nuansa hijau zamrud & aksen emas lembut dengan motif geometris halus serta bingkai sambutan yang teduh.',
    idealFor: 'MA, MTs, MI, SMA/SMP Islam, Pesantren Modern',
    recommendedFont: 'editorial-serif',
    recommendedColors: {
      primary: '#065f46',
      secondary: '#064e3b',
      accent: '#d97706',
    },
  },
  {
    id: 'bright-elementary',
    name: 'Bright Elementary',
    badge: 'Ceria Ramah Anak',
    tagline: 'Sudut membulat lembut, warna cerah bersahabat, dan kartu informasi besar yang menyenangkan untuk orang tua & siswa dasar.',
    idealFor: 'SD, MI, Sekolah Dasar Terpadu',
    recommendedFont: 'friendly-rounded',
    recommendedColors: {
      primary: '#0284c7',
      secondary: '#0369a1',
      accent: '#f59e0b',
    },
  },
  {
    id: 'modern-dark',
    name: 'Modern Dark',
    badge: 'Bawaan Klasik',
    tagline: 'Hero gelap penuh berfokus tipografi tebal modern dengan gradien tegas dan grid kartu minimalis.',
    idealFor: 'SMK Teknologi, SMA Modern, Umum',
    recommendedFont: 'modern-sans',
    recommendedColors: {
      primary: '#1d4ed8',
      secondary: '#0f172a',
      accent: '#10b981',
    },
  },
];

export const FONT_STYLE_OPTIONS: {
  id: WebsiteFontStyle;
  label: string;
  desc: string;
  headingClass: string;
  bodyClass: string;
}[] = [
  {
    id: 'editorial-serif',
    label: 'Editorial Serif (Berwibawa)',
    desc: 'Judul serif klasik ala sekolah internasional dipadukan isi sans-serif bersih.',
    headingClass: 'font-serif',
    bodyClass: 'font-sans',
  },
  {
    id: 'modern-sans',
    label: 'Modern Sans (Kontemporer)',
    desc: 'Tipografi modern bersih, tajam, dan profesional untuk tampilan masa kini.',
    headingClass: 'font-sans',
    bodyClass: 'font-sans',
  },
  {
    id: 'friendly-rounded',
    label: 'Ramah & Hangat (SD/MI)',
    desc: 'Gaya tipografi ringan dengan spasi lega yang nyaman dibaca orang tua & anak.',
    headingClass: 'font-sans tracking-normal',
    bodyClass: 'font-sans',
  },
];

export function resolveTemplateId(profile?: Partial<TenantPublicProfile> | null): WebsiteTemplateId {
  const id = profile?.themeTemplate;
  if (id && WEBSITE_TEMPLATES.some((t) => t.id === id)) {
    return id;
  }
  return 'modern-dark';
}

export function resolveFontStyle(profile?: Partial<TenantPublicProfile> | null): WebsiteFontStyle {
  if (profile?.fontStyle) return profile.fontStyle;
  const tpl = WEBSITE_TEMPLATES.find((t) => t.id === resolveTemplateId(profile));
  return tpl?.recommendedFont || 'modern-sans';
}

export function getHeadingFontClass(fontStyle: WebsiteFontStyle): string {
  return FONT_STYLE_OPTIONS.find((f) => f.id === fontStyle)?.headingClass || 'font-sans';
}

export function resolveSectionConfig(profile?: Partial<TenantPublicProfile> | null): Required<WebsiteSectionConfig> {
  const sc = profile?.sectionConfig || {};
  return {
    showWelcome: sc.showWelcome ?? true,
    showPrograms: sc.showPrograms ?? true,
    showFacilities: sc.showFacilities ?? true,
    showTeachers: sc.showTeachers ?? true,
    showNewsAndEvents: sc.showNewsAndEvents ?? true,
    showAdmissionsCta: sc.showAdmissionsCta ?? true,
  };
}
