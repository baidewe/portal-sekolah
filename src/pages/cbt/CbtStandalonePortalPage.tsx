import React, { useEffect, useState } from 'react';
import {
  ShieldCheck,
  KeyRound,
  UserCheck,
  Eye,
  EyeOff,
  LogOut,
  Clock,
  CheckCircle2,
  AlertCircle,
  Lock,
  ArrowLeft,
  Layers,
  RefreshCw,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import type { TenantPublicProfile } from '../../domains/website/types';
import {
  CBT_AUTH_MODE_META,
  type CbtCandidateMe,
  type CbtStudentVisibleSession,
} from '../../domains/cbt/cbtTypes';

interface CbtStandalonePortalPageProps {
  tenantProfile?: TenantPublicProfile | null;
  domainSlug?: string;
}

interface PortalInfo {
  tenantId: string;
  schoolName: string;
  schoolLogoUrl: string;
  activeSessionCount: number;
  readySessionCount: number;
  allowsExamCard: boolean;
  allowsSso: boolean;
}

interface VerifiedSessionPayload {
  sessionId: string;
  title: string;
  assignedPackageCode: string;
  durationMinutes: number;
  requireExambro: boolean;
  lockAfterViolations: number;
  maxTotalViolations: number;
  totalQuestionsInPackage: number;
  message: string;
}

export default function CbtStandalonePortalPage({
  tenantProfile,
  domainSlug,
}: CbtStandalonePortalPageProps) {
  const { user: portalUser, profile: portalProfile } = useAuth();
  const [portalInfo, setPortalInfo] = useState<PortalInfo | null>(null);
  const [candidate, setCandidate] = useState<CbtCandidateMe | null>(null);
  const [loading, setLoading] = useState(true);

  // Login tab: EXAM_CARD (default for official exams) or SSO_TOKEN (for daily quiz / hybrid)
  const [loginTab, setLoginTab] = useState<'EXAM_CARD' | 'SSO_TOKEN'>('EXAM_CARD');
  const [participantNumber, setParticipantNumber] = useState('');
  const [examPassword, setExamPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Selected session & token verification
  const [selectedSessionId, setSelectedSessionId] = useState<string>('');
  const [tokenInput, setTokenInput] = useState('');
  const [verifyingToken, setVerifyingToken] = useState(false);
  const [verifiedSession, setVerifiedSession] = useState<VerifiedSessionPayload | null>(null);

  const resolvedTenantId = tenantProfile?.tenantId || '';
  const resolvedDomain =
    domainSlug ||
    String((tenantProfile as any)?.subdomain || (tenantProfile as any)?.slug || '') ||
    (typeof window !== 'undefined' ? localStorage.getItem('lastTenantSubdomain') || '' : '');

  const loadPortalAndSession = async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (resolvedTenantId) qs.set('tenantId', resolvedTenantId);
      if (resolvedDomain) qs.set('domain', resolvedDomain);

      const [infoRes, meRes] = await Promise.all([
        fetch(`/api/cbt/public/portal-info?${qs.toString()}`, { credentials: 'include' }),
        fetch('/api/cbt/auth/me', { credentials: 'include' }),
      ]);

      const infoJson = await infoRes.json().catch(() => null);
      if (infoRes.ok && infoJson?.success) {
        setPortalInfo(infoJson);
      }

      const meJson = await meRes.json().catch(() => null);
      if (meRes.ok && meJson?.success && meJson.authenticated && meJson.candidate) {
        const cand = meJson.candidate as CbtCandidateMe;
        setCandidate(cand);
        const firstActive =
          cand.availableSessions.find((s) => s.status === 'ACTIVE' && s.authMethodAllowed) ||
          cand.availableSessions[0];
        if (firstActive) {
          setSelectedSessionId(firstActive.id);
        }
      } else {
        setCandidate(null);
      }
    } catch {
      setErrorMsg('Gagal terhubung ke server Portal Ujian.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadPortalAndSession();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resolvedTenantId, resolvedDomain]);

  const handleExamCardLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);
    try {
      const res = await fetch('/api/cbt/auth/exam-card-login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          tenantId: portalInfo?.tenantId || resolvedTenantId,
          domain: resolvedDomain,
          participantNumber: participantNumber.trim(),
          examPassword: examPassword.trim(),
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        throw new Error(json?.error || 'Login peserta ujian gagal.');
      }
      setExamPassword('');
      await loadPortalAndSession();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Gagal login dengan Kartu Peserta.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSsoEnter = async () => {
    setErrorMsg(null);
    setSubmitting(true);
    try {
      const res = await fetch('/api/cbt/auth/sso-enter', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          tenantId: portalInfo?.tenantId || resolvedTenantId,
          domain: resolvedDomain,
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        throw new Error(json?.error || 'Gagal masuk sesi ujian SSO.');
      }
      await loadPortalAndSession();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Gagal masuk dengan akun Portal Siswa.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleLogoutCbt = async () => {
    await fetch('/api/cbt/auth/logout', { method: 'POST', credentials: 'include' }).catch(() => {});
    setCandidate(null);
    setVerifiedSession(null);
    setTokenInput('');
    setErrorMsg(null);
  };

  const handleVerifyToken = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSessionId) return;
    setErrorMsg(null);
    setVerifyingToken(true);
    try {
      const res = await fetch('/api/cbt/auth/verify-token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          sessionId: selectedSessionId,
          token: tokenInput.trim().toUpperCase(),
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        throw new Error(json?.error || 'Verifikasi token gagal.');
      }
      setVerifiedSession(json as VerifiedSessionPayload);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Token ujian tidak valid.');
    } finally {
      setVerifyingToken(false);
    }
  };

  const selectedSession: CbtStudentVisibleSession | undefined = candidate?.availableSessions.find(
    (s) => s.id === selectedSessionId
  );

  const schoolName = candidate?.schoolName || portalInfo?.schoolName || 'Portal Ujian Sekolah';
  const schoolLogo = candidate?.schoolLogoUrl || portalInfo?.schoolLogoUrl || '/logo.png';

  return (
    <div className="min-h-screen bg-slate-100 flex flex-col">
      {/* Focused ANBK-style Top Header (Zero Dashboard Clutter) */}
      <header className="bg-gradient-to-r from-[#0b3b75] via-[#0e4da4] to-[#135cc5] text-white shadow-md">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-white p-1 flex items-center justify-center shrink-0 shadow-xs">
              <img
                src={schoolLogo}
                alt={schoolName}
                className="w-full h-full object-contain"
                onError={(e) => {
                  e.currentTarget.src = '/logo.png';
                }}
              />
            </div>
            <div className="min-w-0">
              <div className="text-sm sm:text-base font-extrabold tracking-tight truncate">
                {schoolName}
              </div>
              <div className="text-[11px] text-blue-100 font-semibold flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-300" />
                <span>PORTAL UJIAN ONLINE (CBT) • SESI TERISOLASI</span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {candidate ? (
              <button
                type="button"
                onClick={handleLogoutCbt}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-white text-xs font-bold transition-colors"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Keluar Ujian</span>
              </button>
            ) : (
              <a
                href="/app"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-white text-xs font-bold transition-colors"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Portal Sekolah</span>
              </a>
            )}
          </div>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center p-4 sm:p-6">
        {loading ? (
          <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-10 text-center space-y-3 max-w-md w-full">
            <div className="w-8 h-8 border-4 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto" />
            <p className="text-sm font-medium text-slate-600">Menyiapkan ruang autentikasi CBT...</p>
          </div>
        ) : !candidate ? (
          /* =============================================================
             SCREEN 1: ISOLATED HYBRID LOGIN (EXAM CARD + OPTIONAL SSO)
             ============================================================= */
          <div className="bg-white rounded-2xl shadow-lg border border-slate-200 max-w-md w-full overflow-hidden">
            <div className="px-6 pt-6 pb-4 border-b border-slate-100">
              <h1 className="text-xl font-extrabold text-slate-900">Masuk Ruang Ujian CBT</h1>
              <p className="text-xs text-slate-500 mt-1">
                Sesi ujian terpisah dari portal harian agar aman digunakan pada komputer lab maupun perangkat sekolah.
              </p>
              {portalInfo && (
                <div className="mt-3 flex flex-wrap items-center gap-2 text-[11px] font-semibold">
                  <span className="px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                    {portalInfo.activeSessionCount} Sesi Aktif
                  </span>
                  {portalInfo.readySessionCount > 0 && (
                    <span className="px-2.5 py-1 rounded-full bg-amber-50 text-amber-800 border border-amber-200">
                      {portalInfo.readySessionCount} Menunggu Dibuka
                    </span>
                  )}
                </div>
              )}
            </div>

            {/* Auth Mode Tabs */}
            <div className="grid grid-cols-2 bg-slate-100 p-1.5 mx-6 mt-5 rounded-xl gap-1">
              <button
                type="button"
                onClick={() => {
                  setLoginTab('EXAM_CARD');
                  setErrorMsg(null);
                }}
                className={`py-2 px-3 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 ${
                  loginTab === 'EXAM_CARD'
                    ? 'bg-white text-blue-700 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <KeyRound className="w-3.5 h-3.5" />
                Kartu Ujian
              </button>
              <button
                type="button"
                onClick={() => {
                  setLoginTab('SSO_TOKEN');
                  setErrorMsg(null);
                }}
                className={`py-2 px-3 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 ${
                  loginTab === 'SSO_TOKEN'
                    ? 'bg-white text-emerald-700 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <UserCheck className="w-3.5 h-3.5" />
                Akun Portal (SSO)
              </button>
            </div>

            <div className="p-6 space-y-4">
              {errorMsg && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-medium flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
                  <span>{errorMsg}</span>
                </div>
              )}

              {loginTab === 'EXAM_CARD' ? (
                <form onSubmit={handleExamCardLogin} className="space-y-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1.5">
                      Nomor Peserta Ujian
                    </label>
                    <input
                      type="text"
                      required
                      autoComplete="off"
                      value={participantNumber}
                      onChange={(e) => setParticipantNumber(e.target.value.toUpperCase())}
                      placeholder="Contoh: 26-R01-001"
                      className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm font-mono font-bold uppercase tracking-wider focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1.5">
                      Password Ujian (Sesuai Kartu Peserta)
                    </label>
                    <div className="relative">
                      <input
                        type={showPassword ? 'text' : 'password'}
                        required
                        autoComplete="off"
                        value={examPassword}
                        onChange={(e) => setExamPassword(e.target.value.toUpperCase())}
                        placeholder="Masukkan password kartu ujian"
                        className="w-full border border-slate-300 rounded-xl pl-3.5 pr-10 py-2.5 text-sm font-mono font-bold uppercase tracking-wider focus:outline-none focus:ring-2 focus:ring-blue-500"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((p) => !p)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                        aria-label={showPassword ? 'Sembunyikan password' : 'Tampilkan password'}
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full py-3 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-sm font-bold shadow-sm transition-colors"
                  >
                    {submitting ? 'Memeriksa Kartu Peserta...' : 'Masuk dengan Kartu Ujian'}
                  </button>
                </form>
              ) : (
                <div className="space-y-4">
                  <div className="p-3.5 rounded-xl bg-emerald-50/70 border border-emerald-200 text-xs text-emerald-900 leading-relaxed">
                    <strong>Mode SSO Portal Siswa:</strong> Digunakan untuk Ulangan Harian, Remidi, atau sesi bertipe{' '}
                    <strong>Hybrid / SSO + Token</strong> tanpa perlu mencetak Kartu Peserta.
                  </div>

                  {portalUser && portalProfile ? (
                    <div className="space-y-3">
                      <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center gap-3">
                        <div className="w-10 h-10 rounded-full bg-blue-100 text-blue-700 font-bold flex items-center justify-center uppercase shrink-0 overflow-hidden">
                          {portalProfile.photoUrl ? (
                            <img
                              src={portalProfile.photoUrl}
                              alt={portalProfile.name}
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            portalProfile.name?.charAt(0) || 'S'
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="text-sm font-bold text-slate-900 truncate">{portalProfile.name}</div>
                          <div className="text-xs text-slate-500 truncate">
                            {portalProfile.className ? `Kelas ${portalProfile.className} • ` : ''}
                            {portalProfile.email}
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={handleSsoEnter}
                        className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-sm font-bold shadow-sm transition-colors"
                      >
                        {submitting ? 'Menyiapkan Sesi Ujian...' : 'Masuk Ujian sebagai Akun Ini'}
                      </button>
                    </div>
                  ) : (
                    <div className="text-center space-y-3 py-2">
                      <p className="text-xs text-slate-600">
                        Anda belum login di Portal Siswa pada perangkat ini.
                      </p>
                      <a
                        href="/login"
                        className="inline-flex items-center justify-center w-full py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold transition-colors"
                      >
                        Login Portal Siswa Terlebih Dahulu
                      </a>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        ) : (
          /* =============================================================
             SCREEN 2: CANDIDATE CONFIRMATION & TOKEN ENTRY (ANBK STYLE)
             ============================================================= */
          <div className="max-w-4xl w-full grid grid-cols-1 lg:grid-cols-5 gap-6">
            {/* Left: Candidate Identity Card */}
            <div className="lg:col-span-2 bg-white rounded-2xl shadow-sm border border-slate-200 p-6 space-y-4 self-start">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-extrabold uppercase tracking-wider text-slate-700">
                  Konfirmasi Data Peserta
                </h2>
                <span
                  className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                    candidate.authMethod === 'EXAM_CARD'
                      ? 'bg-blue-50 text-blue-700 border-blue-200'
                      : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  }`}
                >
                  {candidate.authMethod === 'EXAM_CARD' ? 'Kartu Ujian' : 'SSO Portal'}
                </span>
              </div>

              <div className="flex items-center gap-4">
                <div className="w-16 h-20 rounded-xl border border-slate-300 bg-slate-100 overflow-hidden shrink-0 flex items-center justify-center text-xs font-bold text-slate-400">
                  {candidate.photoUrl ? (
                    <img
                      src={candidate.photoUrl}
                      alt={candidate.studentName}
                      className="w-full h-full object-cover object-top"
                    />
                  ) : (
                    <span>3×4</span>
                  )}
                </div>
                <div className="min-w-0">
                  <div className="text-base font-black text-slate-900 leading-tight uppercase">
                    {candidate.studentName}
                  </div>
                  <div className="text-xs font-semibold text-blue-700 mt-1">
                    Kelas {candidate.className || '-'}
                  </div>
                  {candidate.nisn && (
                    <div className="text-[11px] text-slate-500 font-mono">NISN: {candidate.nisn}</div>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5 pt-2 border-t border-slate-100 text-xs">
                <div className="bg-slate-50 p-2.5 rounded-xl border border-slate-200">
                  <div className="text-[10px] uppercase font-bold text-slate-500">Nomor Peserta</div>
                  <div className="font-mono font-black text-slate-900 mt-0.5">
                    {candidate.participantNumber}
                  </div>
                </div>
                <div className="bg-slate-50 p-2.5 rounded-xl border border-slate-200">
                  <div className="text-[10px] uppercase font-bold text-slate-500">Ruang / Meja</div>
                  <div className="font-bold text-slate-900 mt-0.5 truncate">
                    {candidate.roomName || 'Umum'}
                    {candidate.seatNumber > 0 ? ` • #${String(candidate.seatNumber).padStart(2, '0')}` : ''}
                  </div>
                </div>
              </div>
            </div>

            {/* Right: Active Exam Session & Token Entry */}
            <div className="lg:col-span-3 bg-white rounded-2xl shadow-sm border border-slate-200 p-6 space-y-5">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-extrabold text-slate-900">Pilih Sesi &amp; Masukkan Token</h2>
                  <p className="text-xs text-slate-500">
                    Token 6 karakter diberikan oleh Pengawas Ruang saat ujian dimulai.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void loadPortalAndSession()}
                  className="p-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-600"
                  title="Muat ulang daftar sesi"
                >
                  <RefreshCw className="w-4 h-4" />
                </button>
              </div>

              {errorMsg && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-medium flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
                  <span>{errorMsg}</span>
                </div>
              )}

              {verifiedSession ? (
                <div className="p-5 rounded-2xl bg-emerald-50 border border-emerald-200 space-y-4">
                  <div className="flex items-start gap-3">
                    <CheckCircle2 className="w-6 h-6 text-emerald-600 shrink-0 mt-0.5" />
                    <div>
                      <h3 className="text-base font-extrabold text-emerald-950">
                        Token Terverifikasi — Siap Masuk Ujian!
                      </h3>
                      <p className="text-xs text-emerald-800 mt-0.5">{verifiedSession.message}</p>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs">
                    <div className="bg-white p-3 rounded-xl border border-emerald-200">
                      <div className="text-[10px] uppercase font-bold text-slate-500">Paket Soal Anda</div>
                      <div className="text-base font-black text-blue-700 mt-0.5">
                        Paket {verifiedSession.assignedPackageCode}
                      </div>
                    </div>
                    <div className="bg-white p-3 rounded-xl border border-emerald-200">
                      <div className="text-[10px] uppercase font-bold text-slate-500">Durasi Ujian</div>
                      <div className="text-base font-black text-slate-900 mt-0.5">
                        {verifiedSession.durationMinutes} Menit
                      </div>
                    </div>
                    <div className="bg-white p-3 rounded-xl border border-emerald-200">
                      <div className="text-[10px] uppercase font-bold text-slate-500">Aturan Pengawasan</div>
                      <div className="text-xs font-bold text-rose-700 mt-1">
                        Auto-Lock @{verifiedSession.lockAfterViolations} / Maks {verifiedSession.maxTotalViolations}
                      </div>
                    </div>
                  </div>

                  <div className="p-3 rounded-xl bg-white border border-slate-200 text-xs text-slate-700 leading-relaxed">
                    {verifiedSession.totalQuestionsInPackage > 0 ? (
                      <span>
                        Tersedia <strong>{verifiedSession.totalQuestionsInPackage} butir soal</strong> pada Paket{' '}
                        <strong>{verifiedSession.assignedPackageCode}</strong>.
                      </span>
                    ) : (
                      <span>
                        <strong>Pondasi CBT Fase 1 Siap:</strong> Autentikasi Hybrid, Kartu Peserta, Distribusi Paket
                        Selang-Seling Meja (Paket {verifiedSession.assignedPackageCode}), dan Token Dinamis telah
                        terverifikasi. Lembar pengerjaan soal &amp; Bank Soal akan aktif penuh setelah <strong>Fase 2 &amp; Fase 3</strong> selesai.
                      </span>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => setVerifiedSession(null)}
                    className="px-4 py-2 rounded-xl bg-white border border-emerald-300 text-emerald-800 text-xs font-bold hover:bg-emerald-100"
                  >
                    Kembali ke Daftar Sesi
                  </button>
                </div>
              ) : candidate.availableSessions.length === 0 ? (
                <div className="p-8 rounded-2xl bg-slate-50 border border-dashed border-slate-300 text-center space-y-2">
                  <Clock className="w-8 h-8 text-slate-400 mx-auto" />
                  <p className="text-sm font-bold text-slate-700">Belum Ada Sesi Ujian Aktif Saat Ini</p>
                  <p className="text-xs text-slate-500">
                    Tunggu hingga Waka Kurikulum atau Pengawas Ruang membuka sesi ujian pada jadwal Anda, lalu klik
                    tombol muat ulang di kanan atas.
                  </p>
                </div>
              ) : (
                <form onSubmit={handleVerifyToken} className="space-y-4">
                  <div className="space-y-2.5">
                    {candidate.availableSessions.map((sess) => {
                      const active = sess.id === selectedSessionId;
                      const authMeta = CBT_AUTH_MODE_META[sess.authMode];
                      return (
                        <label
                          key={sess.id}
                          className={`block p-3.5 rounded-xl border cursor-pointer transition-all ${
                            active
                              ? 'bg-blue-50/70 border-blue-500 ring-1 ring-blue-200'
                              : 'bg-white border-slate-200 hover:bg-slate-50'
                          }`}
                        >
                          <div className="flex items-start gap-3">
                            <input
                              type="radio"
                              name="selectedCbtSession"
                              checked={active}
                              onChange={() => {
                                setSelectedSessionId(sess.id);
                                setErrorMsg(null);
                              }}
                              className="mt-1 text-blue-600"
                            />
                            <div className="flex-1 min-w-0 space-y-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="text-sm font-extrabold text-slate-900">
                                  {sess.resolvedSubjectForStudent || sess.subject}
                                </span>
                                <span
                                  className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                                    sess.status === 'ACTIVE'
                                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                      : 'bg-amber-50 text-amber-800 border-amber-200'
                                  }`}
                                >
                                  {sess.status === 'ACTIVE' ? 'Dibuka (Aktif)' : 'Menunggu Dibuka'}
                                </span>
                                <span
                                  className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${authMeta.badgeClass}`}
                                >
                                  {authMeta.shortLabel}
                                </span>
                              </div>
                              <div className="text-xs text-slate-600 flex flex-wrap gap-x-3 gap-y-0.5">
                                <span>
                                  {sess.examDate} • {sess.startTime}–{sess.endTime} ({sess.durationMinutes} mnt)
                                </span>
                                {sess.supervisorName && <span>Pengawas: {sess.supervisorName}</span>}
                                {sess.assignedPackageCode && (
                                  <span className="inline-flex items-center gap-1 text-indigo-700 font-semibold">
                                    <Layers className="w-3 h-3" />
                                    Paket {sess.assignedPackageCode}
                                  </span>
                                )}
                              </div>
                              {!sess.authMethodAllowed && (
                                <p className="text-[11px] font-semibold text-rose-700 flex items-center gap-1 pt-0.5">
                                  <Lock className="w-3 h-3" />
                                  {sess.authMode === 'EXAM_CARD'
                                    ? 'Sesi resmi ini wajib masuk memakai Kartu Ujian (Nomor Peserta + Password).'
                                    : 'Sesi ini wajib masuk memakai Akun Portal Siswa (SSO).'}
                                </p>
                              )}
                            </div>
                          </div>
                        </label>
                      );
                    })}
                  </div>

                  {selectedSession && (
                    <div className="pt-2 border-t border-slate-100 space-y-3">
                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1.5">
                          Token Ujian (6 Karakter dari Pengawas Ruang)
                        </label>
                        <input
                          type="text"
                          required
                          maxLength={10}
                          autoComplete="off"
                          value={tokenInput}
                          onChange={(e) => setTokenInput(e.target.value.toUpperCase())}
                          placeholder="Contoh: K7M4P9"
                          className="w-full border border-slate-300 rounded-xl px-4 py-3 text-base font-mono font-black tracking-[0.25em] uppercase text-center focus:outline-none focus:ring-2 focus:ring-blue-500"
                        />
                      </div>

                      <button
                        type="submit"
                        disabled={
                          verifyingToken ||
                          selectedSession.status !== 'ACTIVE' ||
                          !selectedSession.authMethodAllowed
                        }
                        className="w-full py-3 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-sm font-extrabold shadow-sm transition-colors"
                      >
                        {verifyingToken
                          ? 'Memverifikasi Token...'
                          : selectedSession.status !== 'ACTIVE'
                            ? 'Menunggu Pengawas Membuka Sesi'
                            : 'Verifikasi Token & Masuk Ruang Ujian'}
                      </button>
                    </div>
                  )}
                </form>
              )}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
