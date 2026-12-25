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
  const brandColor = tenantProfile?.primaryColor || '#047857';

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
    return <div className="min-h-screen flex items-center justify-center bg-[#F8FAF9]"><div className="animate-spin h-8 w-8 border-4 border-emerald-700 rounded-full border-t-transparent"></div></div>;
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
    <div className="min-h-screen bg-[#F8FAF9] flex flex-col justify-center py-8 sm:py-12 px-4 sm:px-6 lg:px-8">
      <div className="mx-auto w-full max-w-md">
        {/* School Identity Header (Cleanly separated from "Login") */}
        <div className="flex flex-col items-center text-center">
          {tenantProfile?.logoUrl ? (
            <div className="h-18 w-18 sm:h-20 sm:w-20 rounded-xl bg-white p-2.5 border border-slate-200 flex items-center justify-center">
              <img
                src={tenantProfile.logoUrl}
                alt={schoolDisplayName}
                className="h-full w-full object-contain"
              />
            </div>
          ) : (
            <div
              className="h-18 w-18 sm:h-20 sm:w-20 rounded-xl flex items-center justify-center"
              style={{ backgroundColor: brandColor }}
            >
              <span className="text-white font-bold text-3xl">
                {schoolDisplayName.substring(0, 1).toUpperCase()}
              </span>
            </div>
          )}

          <span
            className="mt-4 inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold uppercase tracking-[0.14em] bg-white border border-slate-200"
            style={{ color: brandColor }}
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            {tenantProfile ? 'Portal Login Sekolah' : 'Portal Platform Admin'}
          </span>

          <h1 className="mt-3 text-xl sm:text-2xl font-bold tracking-tight text-slate-800 leading-snug text-balance max-w-sm">
            {schoolDisplayName}
          </h1>
        </div>

        {/* Elevated Login Card */}
        <div className="mt-6 bg-white rounded-xl shadow-none sm:shadow-sm border border-slate-200 overflow-hidden">
          <div className="h-1 w-full" style={{ backgroundColor: brandColor }} />

          <div className="p-6 sm:p-8 space-y-5">
            {handoffUiState !== 'inactive' && (
              <div className="rounded-xl bg-blue-50 border border-blue-200 p-4 text-center space-y-3">
                <p className="text-xs font-bold text-blue-900">
                  {handoffUiState === 'handoff_ready'
                    ? 'Login Google Berhasil — Kembali ke Aplikasi EduOS'
                    : handoffUiState === 'existing_session_choice'
                      ? 'Sesi Google Aktif di Chrome'
                      : 'Login Google untuk Aplikasi EduOS Android'}
                </p>

                {handoffUiState === 'handoff_ready' && (
                  <div className="space-y-2">
                    <a
                      href={mobileHandoffUrl}
                      className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-blue-600 text-white text-xs font-bold hover:bg-blue-700 shadow-sm"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>Buka Kembali Aplikasi EduOS</span>
                    </a>
                    <button
                      type="button"
                      onClick={handleSwitchGoogleAccountInHandoff}
                      disabled={isLoggingIn || handoffBusy}
                      className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-white border border-blue-200 text-blue-700 text-xs font-semibold hover:bg-blue-100/60 disabled:opacity-50 cursor-pointer"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      <span>{isLoggingIn ? 'Memproses...' : 'Ganti Akun Google Lain'}</span>
                    </button>
                  </div>
                )}

                {handoffUiState === 'existing_session_choice' && (
                  <div className="space-y-2.5">
                    <p className="text-[11px] text-blue-800 leading-relaxed break-words">
                      Saat ini Chrome masuk sebagai <strong>{user?.email}</strong>. Lanjutkan ke Aplikasi EduOS atau pilih akun Google lain.
                    </p>
                    <button
                      type="button"
                      onClick={completeMobileAppHandoff}
                      disabled={handoffBusy || isLoggingIn}
                      className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-blue-600 text-white text-xs font-bold hover:bg-blue-700 shadow-sm disabled:opacity-50 cursor-pointer"
                    >
                      <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">
                        {handoffBusy ? 'Menyiapkan sesi...' : `Lanjutkan sebagai ${user?.email || 'akun ini'}`}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={handleSwitchGoogleAccountInHandoff}
                      disabled={handoffBusy || isLoggingIn}
                      className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-white border border-blue-200 text-blue-700 text-xs font-semibold hover:bg-blue-100/60 disabled:opacity-50 cursor-pointer"
                    >
                      <LogOut className="w-3.5 h-3.5 shrink-0" />
                      <span>{isLoggingIn ? 'Memproses...' : 'Ganti Akun Google Lain'}</span>
                    </button>
                  </div>
                )}

                {handoffUiState === 'fresh_google_login' && (
                  <p className="text-[11px] text-blue-700 leading-relaxed">
                    Tekan tombol <strong>Masuk / Daftar dengan Google</strong> di bawah ini di browser Chrome Anda. Setelah memilih akun Google, Anda akan otomatis kembali ke aplikasi EduOS.
                  </p>
                )}
              </div>
            )}

            {isParentInviteMode ? (
              <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-4 text-center space-y-1.5">
                <p className="text-xs font-extrabold uppercase tracking-wider text-emerald-700">
                  Undangan Portal Orang Tua
                </p>
                <h2 className="text-base font-bold text-slate-900">
                  Hubungkan Akun Orang Tua Anda
                </h2>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Klik tombol <strong>Masuk dengan Google</strong> di bawah ini (1 klik). Setelah masuk, akun Anda otomatis terhubung dengan putra/putri Anda.
                </p>
              </div>
            ) : (
              <div className="text-center space-y-1">
                <h2 className="text-base font-bold text-slate-900">
                  {tenantProfile ? 'Masuk ke Akun Anda' : 'Masuk Administrator Platform'}
                </h2>
                <p className="text-xs text-slate-500 leading-relaxed">
                  Gunakan Email / NISN &amp; Password atau masuk 1-klik dengan Google.
                </p>
              </div>
            )}

            {error && (
              <div
                className={`px-4 py-3 rounded-xl text-xs sm:text-sm leading-relaxed border ${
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
                  className="w-full flex items-center justify-center gap-3 py-3 px-4 rounded-xl text-sm font-bold text-white shadow-md hover:opacity-95 active:scale-[0.99] disabled:opacity-50 transition-all cursor-pointer"
                >
                  <svg className="w-4 h-4 shrink-0 bg-white rounded-full p-0.5" viewBox="0 0 24 24" aria-hidden="true">
                    <path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z" />
                    <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z" />
                    <path fill="#FBBC05" d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z" />
                    <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z" />
                  </svg>
                  <span>{isLoggingIn ? 'Memproses...' : 'Masuk dengan Google (1 Klik)'}</span>
                </button>
                <div className="text-center">
                  <button
                    type="button"
                    onClick={() => setShowPasswordFormInInvite((v) => !v)}
                    className="text-xs font-medium text-slate-500 hover:text-slate-800 underline"
                  >
                    {showPasswordFormInInvite ? 'Sembunyikan login password' : 'Sudah punya akun Email & Password?'}
                  </button>
                </div>
              </div>
            )}

            {(!isParentInviteMode || showPasswordFormInInvite) && !(isMobileHandoffMode && !runningInAndroidApk) && (
            <form onSubmit={handlePasswordLogin} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Email / NISN / Username
                </label>
                <div className="relative">
                  <UserIcon className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    autoComplete="username"
                    required
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    placeholder="nama@email.com atau NISN"
                    className="w-full min-h-[42px] pl-10 pr-3.5 py-2.5 text-sm rounded-lg border border-slate-200 bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Password
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Masukkan password Anda"
                    className="w-full min-h-[42px] pl-10 pr-10 py-2.5 text-sm rounded-lg border border-slate-200 bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-1"
                    aria-label={showPassword ? 'Sembunyikan password' : 'Tampilkan password'}
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={isLoggingIn || !identifier.trim() || !password}
                style={{ backgroundColor: brandColor }}
                className="w-full min-h-[42px] py-2.5 px-4 rounded-lg text-sm font-semibold text-white hover:opacity-95 active:scale-[0.99] disabled:opacity-50 disabled:cursor-not-allowed transition-all cursor-pointer"
              >
                {isLoggingIn ? 'Memproses...' : 'Masuk'}
              </button>
            </form>
            )}

            {!isParentInviteMode && handoffUiState !== 'existing_session_choice' && handoffUiState !== 'handoff_ready' && (
            <>
            {!(isMobileHandoffMode && !runningInAndroidApk) && (
            <div className="relative flex items-center py-1">
              <div className="flex-grow border-t border-slate-200" />
              <span className="shrink mx-3 text-[11px] font-medium text-slate-400 uppercase tracking-wider">
                atau
              </span>
              <div className="flex-grow border-t border-slate-200" />
            </div>
            )}

            <button
              type="button"
              onClick={handleLogin}
              disabled={isLoggingIn}
              className={`w-full min-h-[42px] flex items-center justify-center gap-3 py-2.5 px-4 rounded-lg text-sm font-semibold text-slate-700 bg-white border hover:bg-slate-50 active:scale-[0.99] focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-emerald-600 disabled:opacity-50 disabled:cursor-not-allowed transition-all cursor-pointer ${
                errorCode === 'ALUMNI_GOOGLE_ONLY'
                  ? 'border-amber-500 ring-2 ring-amber-400/50 shadow-sm'
                  : 'border-slate-200'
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
              <p className="text-[11px] text-center text-slate-400">
                Akun <strong>Alumni</strong> wajib menggunakan tombol <em>Masuk / Daftar dengan Google</em>.
              </p>
            )}

            <div className="pt-3 border-t border-slate-100 flex flex-col items-center gap-2 text-center">
              <Link
                to={location.pathname.startsWith('/s/') ? location.pathname.replace(/\/login.*$/, '') : '/'}
                className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-medium text-slate-500 hover:text-slate-900 transition-colors"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Kembali ke Beranda
              </Link>
              {runningInAndroidApk && (
                <button
                  type="button"
                  onClick={() => openNativeSchoolSwitcher()}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-600 hover:text-blue-800 transition-colors cursor-pointer"
                >
                  <Building2 className="w-3.5 h-3.5" />
                  Ganti Alamat Portal Sekolah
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
