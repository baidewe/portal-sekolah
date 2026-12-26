export type InteractiveObjectType =
  | 'text'
  | 'formula'
  | 'image'
  | 'video'
  | 'audio'
  | 'button'
  | 'canvas'
  | 'simulation_iframe';

export interface InteractiveObject {
  id: string;
  type: InteractiveObjectType;
  /** Normalized percentages (0-100) relative to page bounds */
  x: number;
  y: number;
  width: number;
  height: number;
  zIndex: number;
  visible: boolean;
  rotation?: number;
  locked?: boolean;
  /** Used by type === 'canvas' ('physics.newton' | 'physics.wave') */
  component?: string;
  config?: Record<string, any>;
  data?: {
    text?: string;
    latex?: string;
    caption?: string;
    formulaTheme?: 'academic' | 'amber' | 'transparent' | 'dark';
    bgColor?: string;
    bgTransparent?: boolean;
    borderStyle?: 'subtle' | 'solid' | 'accent-left' | 'none';
    textColor?: string;
    fontSize?: number;
    fontWeight?: 'normal' | 'medium' | 'semibold' | 'bold';
    fontFamily?: 'sans' | 'serif' | 'mono' | 'arabic';
    textAlign?: 'left' | 'center' | 'right' | 'justify';
    lineHeight?: 'tight' | 'normal' | 'relaxed';
    textDir?: 'ltr' | 'rtl';
    url?: string;
    alt?: string;
    label?: string;
    color?: string;
    actionType?: 'popup' | 'link' | 'jump_page';
    popupTitle?: string;
    popupContent?: string;
    targetUrl?: string;
    targetPage?: number;
    title?: string;
    src?: string;
    autoplay?: boolean;
    loop?: boolean;
  };
}

export interface BookPageData {
  id: string;
  pageNumber: number;
  width: number;
  height: number;
  objects: InteractiveObject[];
}

export interface BookAsset {
  id: string;
  type: 'pdf' | 'image' | 'video' | 'audio';
  name: string;
  url: string;
  mimeType: string;
  size: number;
  createdAt?: number;
}

export interface BookSummary {
  id: string;
  roomId: string;
  className?: string;
  subject?: string;
  teacherId: string;
  title: string;
  description: string;
  pdfUrl: string;
  pageCount: number;
  objectCount: number;
  status: 'draft' | 'published';
  visibility?: 'room_only' | 'school_catalog' | 'marketplace';
  priceIdr?: number;
  grantAlumniAccess?: boolean;
  version: number;
  myProgressPercent?: number;
  createdAt: number;
  updatedAt: number;
}

export interface BookDetail {
  id: string;
  roomId: string;
  className: string;
  subject: string;
  teacherName: string;
  title: string;
  description: string;
  pdfUrl: string;
  pageCount: number;
  status: 'draft' | 'published';
  visibility?: 'room_only' | 'school_catalog' | 'marketplace';
  priceIdr?: number;
  grantAlumniAccess?: boolean;
  version: number;
  updatedAt: number;
}

export function generateObjectId(): string {
  return `obj_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function createDefaultObject(
  type: InteractiveObjectType,
  overrides?: Partial<InteractiveObject>
): InteractiveObject {
  const base: InteractiveObject = {
    id: generateObjectId(),
    type,
    x: 12,
    y: 14,
    width: 34,
    height: 18,
    zIndex: 10,
    visible: true,
    rotation: 0,
    locked: false,
    data: {},
  };

  if (type === 'text') {
    base.width = 40;
    base.height = 16;
    base.data = {
      text: 'Catatan Penting: Tulis rangkuman atau rumus inline seperti $E = mc^2$ di sini.',
      bgColor: '#eef2ff',
      textColor: '#1e1b4b',
      fontSize: 13,
    };
  } else if (type === 'formula') {
    base.width = 48;
    base.height = 16;
    base.data = {
      latex: '\\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}',
      caption: 'Rumus Persamaan Kuadrat',
      formulaTheme: 'academic',
      fontSize: 17,
    };
  } else if (type === 'button') {
    base.width = 28;
    base.height = 8;
    base.data = {
      label: 'Lihat Penjelasan',
      color: '#4f46e5',
      actionType: 'popup',
      popupTitle: 'Penjelasan Konsep',
      popupContent: 'Tuliskan penjelasan mendalam, contoh soal, atau pembahasan di sini.',
    };
  } else if (type === 'image') {
    base.width = 36;
    base.height = 24;
    base.data = { url: '', alt: 'Ilustrasi Materi' };
  } else if (type === 'video') {
    base.width = 46;
    base.height = 28;
    base.data = { url: '', title: 'Video Pembelajaran' };
  } else if (type === 'audio') {
    base.width = 42;
    base.height = 11;
    base.data = { url: '', title: 'Audio Penjelasan Guru' };
  } else if (type === 'canvas') {
    base.width = 56;
    base.height = 34;
    base.component = 'physics.newton';
    base.config = { numCircles: 5, gravity: 0.45, bounce: 0.82 };
    base.data = { title: 'Simulasi Gravitasi & Tumbukan' };
  } else if (type === 'simulation_iframe') {
    base.width = 68;
    base.height = 44;
    base.data = {
      title: 'Simulasi Alat Ukur Presisi (Jangka Sorong & Mikrometer)',
      src: '/simulations/precision-measurement.html',
    };
  }

  return {
    ...base,
    ...overrides,
    data: { ...(base.data || {}), ...(overrides?.data || {}) },
  };
}
