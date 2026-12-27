import React, { useState, useEffect } from 'react';
import { Navigate, useNavigate, useLocation, Link } from 'react-router-dom';
import { ArrowLeft, ShieldCheck, Eye, EyeOff, Lock, User as UserIcon, Building2, ExternalLink, LogOut } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { loginWithGoogle, loginWithPassword, logout } from '../lib/firebase';
import {
  isEduOSAndroidApp,
  launchMobileGoogleAuth,
  openNativeSchoolSwitcher,
  resolveMobileHandoffUiState,
  buildMobileHandoffTargetNext,
} from '../lib/mobileBridge';

import { TenantPublicProfile } from '../domains/website/types';
import SponsoredAdSlot from '../components/ads/SponsoredAdSlot';

export default function Login({ tenantProfile }: { tenantProfile?: TenantPublicProfile }) {
  const { user, profile, loading } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [error, setError] = useState('');
  const [errorCode, setErrorCode] = useState('');
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showPasswordFormInInvite, setShowPasswordFormInInvite] = useState(false);
  const [mobileHandoffUrl, setMobileHandoffUrl] = useState('');
  const [handoffBusy, setHandoffBusy] = useState(false);

  const searchParams = new URLSearchParams(location.search);
  const isMobileHandoffMode = searchParams.get('mobileHandoff') === '1';
  const mobileNextPath = searchParams.get('mobileNext') || location.pathname;
  const handoffErrorParam = searchParams.get('handoffError');
  const runningInAndroidApk = isEduOSAndroidApp();
  const handoffUiState = resolveMobileHandoffUiState({
    isMobileHandoffMode,
    runningInAndroidApk,
    hasUser: Boolean(user),
    hasHandoffUrl: Boolean(mobileHandoffUrl),
  });

  const pendingParentLinkCode = (() => {
    try {
      const fromUrl = new URLSearchParams(location.search).get('linkParent');
      if (fromUrl) {
        const cleaned = fromUrl.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
        if (cleaned.length >= 6) return cleaned;
      }
      const fromStorage = sessionStorage.getItem('pendingParentLinkCode') || '';
      return fromStorage.length >= 6 ? fromStorage : '';
    } catch {
      return '';
    }
  })();
  const isParentInviteMode = Boolean(tenantProfile && pendingParentLinkCode);

  const schoolDisplayName = tenantProfile
    ? (tenantProfile.shortName?.trim() || tenantProfile.schoolName || 'Portal Sekolah')
    : 'EduOS Platform';
  const brandColor = tenantProfile?.primaryColor || '#2563eb';

  useEffect(() => {
    document.title = `Login — ${schoolDisplayName}`;
    if (tenantProfile?.tenantId) {
      localStorage.setItem('pendingLoginTenantId', tenantProfile.tenantId);
      localStorage.setItem('pendingLoginSchoolName', schoolDisplayName);
    }
    if (pendingParentLinkCode) {
      try {
        sessionStorage.setItem('pendingParentLinkCode', pendingParentLinkCode);
      } catch {
        // ignore
      }
    }
    if (handoffErrorParam === 'expired') {
      setError('Sesi perpindahan login Google telah kedaluwarsa. Silakan klik tombol Masuk dengan Google sekali lagi.');
    }
  }, [schoolDisplayName, tenantProfile?.tenantId, pendingParentLinkCode, handoffErrorParam]);

  // Complete Chrome -> Android APK handoff once user explicitly confirms or finishes Google sign-in
  const completeMobileAppHandoff = async () => {
    setHandoffBusy(true);
    setError('');
    try {
      const targetNext = buildMobileHandoffTargetNext({
        mobileNextPath,
        fallbackPath: location.pathname,
        locationSearch: location.search,
      });

      const res = await fetch('/api/auth/mobile-handoff/create', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ nextPath: targetNext }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success || !json?.code) {
        throw new Error(json?.error || 'Gagal menyiapkan sesi untuk aplikasi Android.');
      }

      const deepLink = `eduos://auth-callback?code=${encodeURIComponent(json.code)}&origin=${encodeURIComponent(window.location.origin)}&next=${encodeURIComponent(json.nextPath || targetNext)}`;
      setMobileHandoffUrl(deepLink);
      window.location.href = deepLink;
    } catch (err: any) {
      setError(err?.message || 'Gagal menghubungkan sesi ke aplikasi Android.');
    } finally {
      setHandoffBusy(false);
    }
  };

  const handleSwitchGoogleAccountInHandoff = async () => {
    setError('');
    setErrorCode('');
    setMobileHandoffUrl('');
    setIsLoggingIn(true);
    try {
      await logout();
      await loginWithGoogle();
      await completeMobileAppHandoff();
    } catch (err: any) {
      setError(err?.message || 'Gagal mengganti akun Google.');
    } finally {
      setIsLoggingIn(false);
    }
  };

  // If user is logged in to global SaaS login but is not a platform admin, sign them out.
  useEffect(() => {
    if (user && !loading && !tenantProfile) {
      const allRoles = profile ? [profile.role, ...(profile.additionalRoles || [])] : [];
      const isPlatformUser = allRoles.some((r) => ['platform_admin', 'platform_support', 'platform_engineer'].includes(r || ''));
      
      if (!isPlatformUser) {
        logout().then(() => {
          setError('Akses Ditolak: Halaman ini khusus untuk Platform Administrator. Silakan akses URL khusus sekolah Anda (misal: /s/dipowagir/login) untuk masuk atau mendaftar.');
          setIsLoggingIn(false);
        }).catch(err => {
          console.error("Logout error", err);
          setIsLoggingIn(false);
        });
      }
    }
  }, [user, profile, loading, tenantProfile]);

  if (loading) {
    return <div className="min-h-screen flex items-center justify-center bg-gray-50"><div className="animate-spin h-8 w-8 border-4 border-blue-500 rounded-full border-t-transparent"></div></div>;
  }

  if (user && profile && !isMobileHandoffMode) {
    const allRoles = [profile.role, ...(profile.additionalRoles || [])];
    const isPlatformUser = allRoles.some((r) => ['platform_admin', 'platform_support', 'platform_engineer'].includes(r || ''));
    const hasSchoolRole = allRoles.some((r) =>
      ['super_admin', 'admin', 'teacher', 'curriculum', 'student', 'tu', 'bendahara', 'parent', 'admission_staff'].includes(r || '')
    );

    // If it's a global SaaS login (!tenantProfile)
    if (!tenantProfile) {
      if (isPlatformUser) {
        return <Navigate to="/platform" replace />;
      }
      // If not platform admin, useEffect will log them out and we show the error message.
    } else {
      // If it's a tenant login (tenantProfile exists)
      if (profile.role === 'applicant' && !hasSchoolRole) {
        return <Navigate to="/ppdb/dashboard" replace />;
      }
      if (isPlatformUser && !hasSchoolRole) {
        return <Navigate to="/platform" replace />;
      }
      return <Navigate to="/app" replace />;
    }
  }

  // Handle users who haven't set up profile yet
  if (user && !profile && !error && !isMobileHandoffMode) {
    if (!tenantProfile) {
      // It's a SaaS login. We don't redirect to setup-profile because they shouldn't be here.
      // The useEffect will log them out and show the error.
    } else {
      const sp = new URLSearchParams(location.search);
      if (tenantProfile.tenantId && !sp.get('tenant')) {
        sp.set('tenant', tenantProfile.tenantId);
      }
      if (pendingParentLinkCode && !sp.get('role')) {
        sp.set('role', 'parent');
      }
      const qs = sp.toString();
      return <Navigate to={`/setup-profile${qs ? `?${qs}` : ''}`} replace />;
    }
  }

  const handleLogin = async () => {
    setError('');
    setErrorCode('');
    // Inside Android APK WebView, Google blocks OAuth web popups (403 disallowed_useragent).
    // Hand off seamlessly to Chrome Custom Tabs, then bounce back to the APK with a 90s one-time code.
    if (runningInAndroidApk && !isMobileHandoffMode) {
      const launched = launchMobileGoogleAuth(location.pathname);
      if (launched) return;
    }

    setIsLoggingIn(true);
    try {
      await loginWithGoogle();
      if (isMobileHandoffMode && !runningInAndroidApk) {
        await completeMobileAppHandoff();
        setIsLoggingIn(false);
      }
      // On normal web, auth context will update and redirect
    } catch (err: any) {
      setError(err.message || 'Gagal login dengan Google');
      setIsLoggingIn(false);
    }
  };

  const handlePasswordLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!identifier.trim() || !password) return;
    setIsLoggingIn(true);
    setError('');
    setErrorCode('');
    try {
      await loginWithPassword(identifier.trim(), password, tenantProfile?.tenantId);
      // AuthContext listener handles redirect seamlessly
    } catch (err: any) {
      setError(err?.message || 'Email / NISN atau password salah.');
      setErrorCode(err?.code || '');
      setIsLoggingIn(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#fafafa] text-neutral-900 flex flex-col justify-center py-12 px-4 sm:px-6 lg:px-8">
      <div className="mx-auto w-full max-w-md">
        {/* School Identity Header */}
        <div className="flex flex-col items-center text-center">
          {tenantProfile?.logoUrl ? (
            <div className="h-16 w-16 rounded-2xl bg-white p-2 border border-neutral-900/[0.08] shadow-[0_1px_2px_rgba(0,0,0,0.05)] flex items-center justify-center">
              <img
                src={tenantProfile.logoUrl}
                alt={schoolDisplayName}
                className="h-full w-full object-contain"
              />
            </div>
          ) : (
            <div
              className="h-16 w-16 rounded-2xl flex items-center justify-center"
              style={{ backgroundColor: brandColor }}
            >
              <span className="text-white font-semibold text-2xl">
                {schoolDisplayName.substring(0, 1).toUpperCase()}
              </span>
            </div>
          )}

          <div className="mt-4 inline-flex items-center gap-1.5 text-xs font-medium text-neutral-500">
            <ShieldCheck className="w-4 h-4 shrink-0" style={{ color: brandColor }} strokeWidth={1.5} />
            <span>{tenantProfile ? 'Portal login sekolah' : 'Portal administrator platform'}</span>
          </div>

          <h1 className="mt-1.5 text-xl sm:text-2xl font-semibold tracking-[-0.01em] text-neutral-900 leading-snug text-balance max-w-sm">
            {schoolDisplayName}
          </h1>
        </div>

        {/* Login Card */}
        <div className="mt-6 bg-white rounded-2xl shadow-[0_8px_24px_rgba(0,0,0,0.06)] border border-neutral-900/[0.08] overflow-hidden">
          <div className="h-1 w-full" style={{ backgroundColor: brandColor }} />

          <div className="p-6 sm:p-8 space-y-5">
            {handoffUiState !== 'inactive' && (
              <div className="rounded-xl bg-blue-50/80 border border-blue-200/80 p-4 text-center space-y-3">
                <p className="text-xs font-semibold text-blue-950">
                  {handoffUiState === 'handoff_ready'
                    ? 'Login Google berhasil — kembali ke aplikasi EduOS'
                    : handoffUiState === 'existing_session_choice'
                      ? 'Sesi Google aktif di Chrome'
                      : 'Login Google untuk aplikasi EduOS Android'}
                </p>

                {handoffUiState === 'handoff_ready' && (
                  <div className="space-y-2">
                    <a
                      href={mobileHandoffUrl}
                      className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-blue-700 text-white text-xs font-medium hover:bg-blue-800 transition-colors duration-150"
                    >
                      <ExternalLink className="w-4 h-4" strokeWidth={1.5} />
                      <span>Buka kembali aplikasi EduOS</span>
                    </a>
                    <button
                      type="button"
                      onClick={handleSwitchGoogleAccountInHandoff}
                      disabled={isLoggingIn || handoffBusy}
                      className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-white border border-blue-200 text-blue-800 text-xs font-medium hover:bg-blue-50 disabled:opacity-50 transition-colors duration-150 cursor-pointer"
                    >
                      <LogOut className="w-4 h-4" strokeWidth={1.5} />
                      <span>{isLoggingIn ? 'Memproses...' : 'Ganti akun Google lain'}</span>
                    </button>
                  </div>
                )}

                {handoffUiState === 'existing_session_choice' && (
                  <div className="space-y-2.5">
                    <p className="text-xs text-blue-900 leading-relaxed break-words">
                      Saat ini Chrome masuk sebagai <strong className="font-semibold">{user?.email}</strong>. Lanjutkan ke aplikasi EduOS atau pilih akun Google lain.
                    </p>
                    <button
                      type="button"
                      onClick={completeMobileAppHandoff}
                      disabled={handoffBusy || isLoggingIn}
                      className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-blue-700 text-white text-xs font-medium hover:bg-blue-800 disabled:opacity-50 transition-colors duration-150 cursor-pointer"
                    >
                      <ExternalLink className="w-4 h-4 shrink-0" strokeWidth={1.5} />
                      <span className="truncate">
                        {handoffBusy ? 'Menyiapkan sesi...' : `Lanjutkan sebagai ${user?.email || 'akun ini'}`}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={handleSwitchGoogleAccountInHandoff}
                      disabled={handoffBusy || isLoggingIn}
                      className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-white border border-blue-200 text-blue-800 text-xs font-medium hover:bg-blue-50 disabled:opacity-50 transition-colors duration-150 cursor-pointer"
                    >
                      <LogOut className="w-4 h-4 shrink-0" strokeWidth={1.5} />
                      <span>{isLoggingIn ? 'Memproses...' : 'Ganti akun Google lain'}</span>
                    </button>
                  </div>
                )}

                {handoffUiState === 'fresh_google_login' && (
                  <p className="text-xs text-blue-800 leading-relaxed">
                    Tekan tombol <strong className="font-semibold">Masuk / Daftar dengan Google</strong> di bawah ini di browser Chrome Anda. Setelah memilih akun Google, Anda akan otomatis kembali ke aplikasi EduOS.
                  </p>
                )}
              </div>
            )}

            {isParentInviteMode ? (
              <div className="rounded-xl bg-emerald-50/70 border border-emerald-200/80 p-4 text-center space-y-1.5">
                <p className="text-xs font-medium text-emerald-700">
                  Undangan portal orang tua
                </p>
                <h2 className="text-base font-semibold text-neutral-900">
                  Hubungkan akun orang tua Anda
                </h2>
                <p className="text-xs text-neutral-600 leading-relaxed">
                  Klik tombol <strong className="font-medium text-neutral-800">Masuk dengan Google</strong> di bawah ini. Setelah masuk, akun Anda otomatis terhubung dengan putra/putri Anda.
                </p>
              </div>
            ) : (
              <div className="text-center space-y-1">
                <h2 className="text-base font-semibold text-neutral-900">
                  {tenantProfile ? 'Masuk ke akun Anda' : 'Masuk administrator platform'}
                </h2>
                <p className="text-xs text-neutral-500 leading-relaxed">
                  Gunakan email atau NISN dan password, atau masuk dengan Google
                </p>
              </div>
            )}

            {error && (
              <div
                className={`px-3.5 py-3 rounded-lg text-xs sm:text-sm leading-relaxed border ${
                  errorCode === 'ALUMNI_GOOGLE_ONLY'
                    ? 'bg-amber-50 border-amber-300 text-amber-900'
                    : 'bg-red-50 border-red-200 text-red-700'
                }`}
              >
                {error}
              </div>
            )}

            {isParentInviteMode && handoffUiState !== 'existing_session_choice' && handoffUiState !== 'handoff_ready' && (
              <div className="space-y-3">
                <button
                  type="button"
                  onClick={handleLogin}
                  disabled={isLoggingIn}
                  style={{ backgroundColor: brandColor }}
                  className="w-full flex items-center justify-center gap-2.5 py-2.5 px-4 rounded-lg text-sm font-medium text-white hover:opacity-95 active:scale-[0.98] disabled:opacity-50 transition-[opacity,transform] duration-150 cursor-pointer"
                >
                  <svg className="w-4 h-4 shrink-0 bg-white rounded-full p-0.5" viewBox="0 0 24 24" aria-hidden="true">
                    <path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z" />
                    <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z" />
                    <path fill="#FBBC05" d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z" />
                    <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z" />
                  </svg>
                  <span>{isLoggingIn ? 'Memproses...' : 'Masuk dengan Google'}</span>
                </button>
                <div className="text-center">
                  <button
                    type="button"
                    onClick={() => setShowPasswordFormInInvite((v) => !v)}
                    className="text-xs font-medium text-neutral-500 hover:text-neutral-900 underline underline-offset-2 transition-colors duration-150"
                  >
                    {showPasswordFormInInvite ? 'Sembunyikan login password' : 'Sudah punya akun email dan password?'}
                  </button>
                </div>
              </div>
            )}

            {(!isParentInviteMode || showPasswordFormInInvite) && !(isMobileHandoffMode && !runningInAndroidApk) && (
            <form onSubmit={handlePasswordLogin} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-neutral-700 mb-1.5">
                  Email, NISN, atau username
                </label>
                <div className="relative">
                  <UserIcon className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" strokeWidth={1.5} />
                  <input
                    type="text"
                    autoComplete="username"
                    required
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    placeholder="nama@email.com atau NISN"
                    className="w-full pl-9 pr-3.5 py-2.5 text-sm rounded-lg border border-neutral-300 bg-white text-neutral-900 placeholder:text-neutral-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 transition-[border-color,box-shadow] duration-150"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-neutral-700 mb-1.5">
                  Password
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" strokeWidth={1.5} />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Password"
                    className="w-full pl-9 pr-10 py-2.5 text-sm rounded-lg border border-neutral-300 bg-white text-neutral-900 placeholder:text-neutral-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 transition-[border-color,box-shadow] duration-150"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-neutral-700 p-1 rounded-md transition-colors duration-150"
                    aria-label={showPassword ? 'Sembunyikan password' : 'Tampilkan password'}
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" strokeWidth={1.5} /> : <Eye className="w-4 h-4" strokeWidth={1.5} />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={isLoggingIn || !identifier.trim() || !password}
                style={{ backgroundColor: brandColor }}
                className="w-full py-2.5 px-4 rounded-lg text-sm font-medium text-white hover:opacity-95 active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed transition-[opacity,transform] duration-150 cursor-pointer"
              >
                {isLoggingIn ? 'Memproses...' : 'Masuk'}
              </button>
            </form>
            )}

            {!isParentInviteMode && handoffUiState !== 'existing_session_choice' && handoffUiState !== 'handoff_ready' && (
            <>
            {!(isMobileHandoffMode && !runningInAndroidApk) && (
            <div className="relative flex items-center py-0.5">
              <div className="flex-grow border-t border-neutral-900/[0.08]" />
              <span className="shrink mx-3 text-xs text-neutral-400">
                atau
              </span>
              <div className="flex-grow border-t border-neutral-900/[0.08]" />
            </div>
            )}

            <button
              type="button"
              onClick={handleLogin}
              disabled={isLoggingIn}
              className={`w-full flex items-center justify-center gap-2.5 py-2.5 px-4 rounded-lg text-sm font-medium text-neutral-800 bg-white border hover:bg-neutral-50 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600/25 disabled:opacity-50 disabled:cursor-not-allowed transition-[background-color,border-color,transform] duration-150 cursor-pointer ${
                errorCode === 'ALUMNI_GOOGLE_ONLY'
                  ? 'border-amber-500 ring-2 ring-amber-400/40'
                  : 'border-neutral-900/[0.12]'
              }`}
            >
              <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="#4285F4"
                  d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
                />
                <path
                  fill="#34A853"
                  d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"
                />
                <path
                  fill="#EA4335"
                  d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
                />
              </svg>
              <span>{tenantProfile ? 'Masuk / Daftar dengan Google' : 'Masuk dengan Google'}</span>
            </button>
            </>
            )}

            {tenantProfile && (
              <p className="text-xs text-center text-neutral-500">
                Akun <strong className="font-medium text-neutral-700">Alumni</strong> wajib menggunakan tombol Masuk / Daftar dengan Google.
              </p>
            )}

            <div className="pt-3 border-t border-neutral-900/[0.06] flex flex-col items-center gap-2 text-center">
              <Link
                to={location.pathname.startsWith('/s/') ? location.pathname.replace(/\/login.*$/, '') : '/'}
                className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-medium text-neutral-500 hover:text-neutral-900 transition-colors duration-150"
              >
                <ArrowLeft className="w-4 h-4" strokeWidth={1.5} />
                Kembali ke beranda
              </Link>
              {runningInAndroidApk && (
                <button
                  type="button"
                  onClick={() => openNativeSchoolSwitcher()}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-700 hover:text-blue-900 transition-colors duration-150 cursor-pointer"
                >
                  <Building2 className="w-4 h-4" strokeWidth={1.5} />
                  Ganti alamat portal sekolah
                </button>
              )}
            </div>
          </div>
        </div>

        {tenantProfile && (
          <SponsoredAdSlot
            slot="LOGIN_CARD"
            role="public"
            schoolName={tenantProfile.schoolName}
            schoolAddress={tenantProfile.address}
            wrapperClassName="mt-5"
          />
        )}
      </div>
    </div>
  );
}
