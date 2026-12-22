/**
 * Bridge between EduOS Web Application and EduOS Universal Android APK.
 * Safe no-op on normal desktop/mobile web browsers.
 */

export interface EduOSNativeInterface {
  isNativeApp?: () => boolean;
  getAppVersion?: () => string;
  getPlatform?: () => string;
  openCustomTabForAuth?: (authUrl: string) => void;
  openSchoolSwitcher?: () => void;
  openExternalUrl?: (url: string) => void;
  enableExambroMode?: (sessionToken: string) => boolean;
  disableExambroMode?: () => boolean;
  getExambroStatusJson?: () => string;
}

export interface ExambroNativeStatus {
  isNativeApp: boolean;
  exambroActive: boolean;
  isInMultiWindow: boolean;
  isLockTaskActive: boolean;
  appVersion: string;
}

declare global {
  interface Window {
    EduOSNative?: EduOSNativeInterface;
  }
}

export function isEduOSAndroidApp(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    if (window.EduOSNative && typeof window.EduOSNative.isNativeApp === 'function') {
      return Boolean(window.EduOSNative.isNativeApp());
    }
    return /EduOSApp\/Android/i.test(navigator.userAgent || '');
  } catch {
    return false;
  }
}

export function getEduOSAppVersion(): string {
  if (!isEduOSAndroidApp()) return '';
  try {
    return String(window.EduOSNative?.getAppVersion?.() || '1.0.0');
  } catch {
    return '1.0.0';
  }
}

/**
 * Opens Chrome Custom Tab on Android APK so Google OAuth never triggers
 * WebView's `403 disallowed_useragent` restriction.
 */
export function launchMobileGoogleAuth(nextPath?: string): boolean {
  if (!isEduOSAndroidApp() || typeof window.EduOSNative?.openCustomTabForAuth !== 'function') {
    return false;
  }
  try {
    const url = new URL(window.location.href);
    url.searchParams.set('mobileHandoff', '1');
    if (nextPath && nextPath.startsWith('/') && !nextPath.startsWith('//')) {
      url.searchParams.set('mobileNext', nextPath);
    }
    window.EduOSNative.openCustomTabForAuth(url.toString());
    return true;
  } catch (err) {
    console.error('[mobileBridge] Failed to open Custom Tab auth:', err);
    return false;
  }
}

export function openNativeSchoolSwitcher(): boolean {
  if (!isEduOSAndroidApp() || typeof window.EduOSNative?.openSchoolSwitcher !== 'function') {
    return false;
  }
  try {
    window.EduOSNative.openSchoolSwitcher();
    return true;
  } catch {
    return false;
  }
}

export function openNativeExternalUrl(url: string): boolean {
  if (!isEduOSAndroidApp() || typeof window.EduOSNative?.openExternalUrl !== 'function') {
    return false;
  }
  try {
    window.EduOSNative.openExternalUrl(url);
    return true;
  } catch {
    return false;
  }
}

export function enableNativeExambro(sessionToken = ''): boolean {
  if (!isEduOSAndroidApp() || typeof window.EduOSNative?.enableExambroMode !== 'function') {
    return false;
  }
  try {
    return Boolean(window.EduOSNative.enableExambroMode(sessionToken));
  } catch {
    return false;
  }
}

export function disableNativeExambro(): boolean {
  if (!isEduOSAndroidApp() || typeof window.EduOSNative?.disableExambroMode !== 'function') {
    return false;
  }
  try {
    return Boolean(window.EduOSNative.disableExambroMode());
  } catch {
    return false;
  }
}

export function getNativeExambroStatus(): ExambroNativeStatus {
  if (!isEduOSAndroidApp()) {
    return {
      isNativeApp: false,
      exambroActive: false,
      isInMultiWindow: false,
      isLockTaskActive: false,
      appVersion: '',
    };
  }
  try {
    const raw = window.EduOSNative?.getExambroStatusJson?.();
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        isNativeApp: true,
        exambroActive: Boolean(parsed.exambroActive),
        isInMultiWindow: Boolean(parsed.isInMultiWindow),
        isLockTaskActive: Boolean(parsed.isLockTaskActive),
        appVersion: String(parsed.appVersion || getEduOSAppVersion()),
      };
    }
  } catch {
    // fallback
  }
  return {
    isNativeApp: true,
    exambroActive: false,
    isInMultiWindow: false,
    isLockTaskActive: false,
    appVersion: getEduOSAppVersion(),
  };
}

export type MobileHandoffUiState =
  | 'inactive'
  | 'fresh_google_login'
  | 'existing_session_choice'
  | 'handoff_ready';

export function resolveMobileHandoffUiState(params: {
  isMobileHandoffMode: boolean;
  runningInAndroidApk: boolean;
  hasUser: boolean;
  hasHandoffUrl: boolean;
}): MobileHandoffUiState {
  if (!params.isMobileHandoffMode || params.runningInAndroidApk) {
    return 'inactive';
  }
  if (params.hasHandoffUrl) {
    return 'handoff_ready';
  }
  if (params.hasUser) {
    return 'existing_session_choice';
  }
  return 'fresh_google_login';
}

function isSafeRelativePath(path: string | null | undefined): path is string {
  if (!path) return false;
  const trimmed = path.trim();
  if (
    !trimmed.startsWith('/') ||
    trimmed.startsWith('//') ||
    trimmed.includes('\\') ||
    /[\u0000-\u001f\u007f]/.test(trimmed)
  ) {
    return false;
  }
  try {
    const parsed = new URL(trimmed, 'https://placeholder.local');
    return parsed.origin === 'https://placeholder.local' && !parsed.pathname.startsWith('//');
  } catch {
    return false;
  }
}

export function buildMobileHandoffTargetNext(params: {
  mobileNextPath?: string | null;
  fallbackPath: string;
  locationSearch: string;
}): string {
  const safeBase = isSafeRelativePath(params.mobileNextPath)
    ? params.mobileNextPath.trim()
    : isSafeRelativePath(params.fallbackPath)
      ? params.fallbackPath.trim()
      : '/login';

  const parsed = new URL(safeBase, 'https://placeholder.local');
  const handoffKeys = ['mobileHandoff', 'mobileNext', 'handoffError'];
  for (const key of handoffKeys) {
    parsed.searchParams.delete(key);
  }

  const incomingParams = new URLSearchParams(params.locationSearch || '');
  for (const key of handoffKeys) {
    incomingParams.delete(key);
  }
  incomingParams.forEach((value, key) => {
    if (!parsed.searchParams.has(key)) {
      parsed.searchParams.set(key, value);
    }
  });

  return `${parsed.pathname}${parsed.search}${parsed.hash}`;
}

export function resolvePostLogoutLoginPath(params: {
  routingMode?: string | null;
  lastSubdomain?: string | null;
  linkParentCode?: string | null;
}): string {
  const cleanSubdomain = String(params.lastSubdomain || '').trim();
  const isValidSubdomain = /^[a-z0-9-]+$/i.test(cleanSubdomain);
  const basePath =
    params.routingMode === 'saas' && isValidSubdomain
      ? `/s/${cleanSubdomain}/login`
      : '/login';

  const cleanParentCode = String(params.linkParentCode || '')
    .replace(/[^a-zA-Z0-9]/g, '')
    .toUpperCase();
  if (cleanParentCode.length >= 6) {
    return `${basePath}?linkParent=${encodeURIComponent(cleanParentCode)}`;
  }
  return basePath;
}
