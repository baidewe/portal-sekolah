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
  type CbtActiveAttemptPayload,
  type CbtCandidateMe,
  type CbtStudentVisibleSession,
} from '../../domains/cbt/cbtTypes';
import CbtStudentExamRunner from '../../components/cbt/CbtStudentExamRunner';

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
  const [startingExam, setStartingExam] = useState(false);
  const [activeAttempt, setActiveAttempt] = useState<CbtActiveAttemptPayload | null>(null);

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

  const handleStartOrResumeExam = async (sessionId: string, tokenForStart?: string) => {
    setStartingExam(true);
    setErrorMsg(null);
    try {
      const storageKey = `eduos_cbt_dev_${sessionId}`;
      const storedDevToken =
        typeof window !== 'undefined' ? window.localStorage.getItem(storageKey) || '' : '';
      const res = await fetch('/api/cbt/runtime/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          sessionId,
          token: tokenForStart ?? tokenInput.trim(),
          deviceSessionToken: storedDevToken || undefined,
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success || !json?.attempt) {
        setErrorMsg(json?.error || 'Gagal memulai lembar ujian CBT.');
        return null;
      }
      const att = json.attempt as CbtActiveAttemptPayload;
      if (att.deviceSessionToken && typeof window !== 'undefined') {
        window.localStorage.setItem(storageKey, att.deviceSessionToken);
      }
      setActiveAttempt(att);
      try {
        if (att.status === 'IN_PROGRESS' && !att.isLocked && document.documentElement.requestFullscreen) {
          void document.documentElement.requestFullscreen().catch(() => {});
        }
      } catch {
        // ignore fullscreen rejection
      }
      return att;
    } catch {
      setErrorMsg('Gagal terhubung ke server ujian saat memulai lembar soal.');
      return null;
    } finally {
      setStartingExam(false);
    }
  };

  const handleReloadUnlockedAttempt = async (
    sessionId: string,
    deviceSessionToken: string
  ): Promise<CbtActiveAttemptPayload | null> => {
    try {
      const res = await fetch('/api/cbt/runtime/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ sessionId, deviceSessionToken }),
      });
      const json = await res.json().catch(() => null);
      if (res.ok && json?.success && json?.attempt) {
        return json.attempt as CbtActiveAttemptPayload;
      }
      return null;
    } catch {
      return null;
    }
  };

  if (activeAttempt && candidate) {
    return (
      <CbtStudentExamRunner
        schoolName={schoolName}
        candidate={candidate}
        initialAttempt={activeAttempt}
        onExitToPortal={() => {
          setActiveAttempt(null);
          setVerifiedSession(null);
          setTokenInput('');
          void loadPortalAndSession();
        }}
        onReloadAttempt={handleReloadUnlockedAttempt}
      />
    );
  }

  return (
    <div className="min-h-screen bg-[#fafafa] text-neutral-900 flex flex-col">
      {/* Focused ANBK-style Top Header (Zero Dashboard Clutter) */}
      <header className="bg-white border-b border-neutral-900/[0.08]">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-lg bg-white border border-neutral-900/[0.08] p-1 flex items-center justify-center shrink-0">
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
              <div className="text-sm sm:text-base font-semibold text-neutral-900 truncate leading-tight">
                {schoolName}
              </div>
              <div className="text-xs text-neutral-500 flex items-center gap-1.5 mt-0.5">
                <ShieldCheck className="w-3.5 h-3.5 text-blue-700 shrink-0" strokeWidth={1.5} />
                <span className="truncate">Portal ujian online (CBT) · Sesi terisolasi</span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {candidate ? (
              <button
                type="button"
                onClick={handleLogoutCbt}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white hover:bg-neutral-50 border border-neutral-900/[0.1] text-neutral-700 hover:text-neutral-900 text-xs font-medium transition-colors duration-150"
              >
                <LogOut className="w-3.5 h-3.5 text-neutral-500" strokeWidth={1.5} />
                <span>Keluar ujian</span>
              </button>
            ) : (
              <a
                href="/app"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white hover:bg-neutral-50 border border-neutral-900/[0.1] text-neutral-700 hover:text-neutral-900 text-xs font-medium transition-colors duration-150"
              >
                <ArrowLeft className="w-3.5 h-3.5 text-neutral-500" strokeWidth={1.5} />
                <span>Portal sekolah</span>
              </a>
            )}
          </div>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center p-4 sm:p-6">
        {loading ? (
          <div className="bg-white rounded-2xl shadow-[0_1px_2px_rgba(0,0,0,0.04)] border border-neutral-900/[0.08] p-10 text-center space-y-3 max-w-md w-full">
            <div className="w-7 h-7 border-2 border-blue-700 border-t-transparent rounded-full animate-spin mx-auto" />
            <p className="text-sm text-neutral-600">Menyiapkan ruang autentikasi CBT...</p>
          </div>
        ) : !candidate ? (
          /* =============================================================
             SCREEN 1: ISOLATED HYBRID LOGIN (EXAM CARD + OPTIONAL SSO)
             ============================================================= */
          <div className="bg-white rounded-2xl shadow-[0_8px_24px_rgba(0,0,0,0.06)] border border-neutral-900/[0.08] max-w-md w-full overflow-hidden">
            <div className="px-6 pt-6 pb-4 border-b border-neutral-900/[0.06]">
              <h1 className="text-lg sm:text-xl font-semibold text-neutral-900">Masuk ruang ujian CBT</h1>
              <p className="text-xs text-neutral-500 mt-1 leading-relaxed">
                Sesi ujian terpisah dari portal harian agar aman digunakan pada komputer lab maupun perangkat sekolah.
              </p>
              {portalInfo && (
                <div className="mt-3 flex flex-wrap items-center gap-2 text-xs font-mono tabular-nums">
                  <span className="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-800 border border-emerald-200/80 font-medium">
                    {portalInfo.activeSessionCount} sesi aktif
                  </span>
                  {portalInfo.readySessionCount > 0 && (
                    <span className="px-2 py-0.5 rounded-md bg-amber-50 text-amber-800 border border-amber-200/80 font-medium">
                      {portalInfo.readySessionCount} menunggu dibuka
                    </span>
                  )}
                </div>
              )}
            </div>

            {/* Auth Mode Tabs */}
            <div className="grid grid-cols-2 bg-neutral-100 border border-neutral-900/[0.06] p-1 mx-6 mt-5 rounded-lg gap-1">
              <button
                type="button"
                onClick={() => {
                  setLoginTab('EXAM_CARD');
                  setErrorMsg(null);
                }}
                className={`py-2 px-3 rounded-md text-xs font-medium transition-colors duration-150 flex items-center justify-center gap-1.5 ${
                  loginTab === 'EXAM_CARD'
                    ? 'bg-white text-neutral-900 shadow-[0_1px_2px_rgba(0,0,0,0.05)]'
                    : 'text-neutral-600 hover:text-neutral-900'
                }`}
              >
                <KeyRound className="w-3.5 h-3.5" strokeWidth={1.5} />
                Kartu ujian
              </button>
              <button
                type="button"
                onClick={() => {
                  setLoginTab('SSO_TOKEN');
                  setErrorMsg(null);
                }}
                className={`py-2 px-3 rounded-md text-xs font-medium transition-colors duration-150 flex items-center justify-center gap-1.5 ${
                  loginTab === 'SSO_TOKEN'
                    ? 'bg-white text-neutral-900 shadow-[0_1px_2px_rgba(0,0,0,0.05)]'
                    : 'text-neutral-600 hover:text-neutral-900'
                }`}
              >
                <UserCheck className="w-3.5 h-3.5" strokeWidth={1.5} />
                Akun portal (SSO)
              </button>
            </div>

            <div className="p-6 space-y-4">
              {errorMsg && (
                <div className="p-3 rounded-lg bg-red-50 border border-red-200/80 text-red-800 text-xs flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" strokeWidth={1.5} />
                  <span>{errorMsg}</span>
                </div>
              )}

              {loginTab === 'EXAM_CARD' ? (
                <form onSubmit={handleExamCardLogin} className="space-y-4">
                  <div>
                    <label className="block text-xs font-medium text-neutral-700 mb-1.5">
                      Nomor peserta ujian
                    </label>
                    <input
                      type="text"
                      required
                      autoComplete="off"
                      value={participantNumber}
                      onChange={(e) => setParticipantNumber(e.target.value.toUpperCase())}
                      placeholder="26-R01-001"
                      className="w-full border border-neutral-300 rounded-lg px-3.5 py-2.5 text-sm font-mono font-medium uppercase tracking-wider focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-neutral-700 mb-1.5">
                      Password ujian (sesuai kartu peserta)
                    </label>
                    <div className="relative">
                      <input
                        type={showPassword ? 'text' : 'password'}
                        required
                        autoComplete="off"
                        value={examPassword}
                        onChange={(e) => setExamPassword(e.target.value.toUpperCase())}
                        placeholder="Password kartu ujian"
                        className="w-full border border-neutral-300 rounded-lg pl-3.5 pr-10 py-2.5 text-sm font-mono font-medium uppercase tracking-wider focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((p) => !p)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-neutral-400 hover:text-neutral-700"
                        aria-label={showPassword ? 'Sembunyikan password' : 'Tampilkan password'}
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" strokeWidth={1.5} /> : <Eye className="w-4 h-4" strokeWidth={1.5} />}
                      </button>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full py-2.5 rounded-lg bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white text-sm font-medium transition-colors duration-150"
                  >
                    {submitting ? 'Memeriksa kartu peserta...' : 'Masuk dengan kartu ujian'}
                  </button>
                </form>
              ) : (
                <div className="space-y-4">
                  <div className="p-3.5 rounded-lg bg-neutral-50 border border-neutral-900/[0.08] text-xs text-neutral-700 leading-relaxed">
                    <strong className="font-medium text-neutral-900">Mode SSO Portal Siswa:</strong> Digunakan untuk Ulangan Harian, Remidi, atau sesi bertipe{' '}
                    <strong className="font-medium text-neutral-900">Hybrid / SSO + Token</strong> tanpa perlu mencetak Kartu Peserta.
                  </div>

                  {portalUser && portalProfile ? (
                    <div className="space-y-3">
                      <div className="p-3 rounded-xl bg-neutral-50 border border-neutral-900/[0.08] flex items-center gap-3">
                        <div className="w-10 h-10 rounded-full bg-neutral-200/80 text-neutral-700 font-medium flex items-center justify-center uppercase shrink-0 overflow-hidden">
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
                          <div className="text-sm font-semibold text-neutral-900 truncate">{portalProfile.name}</div>
                          <div className="text-xs text-neutral-500 truncate">
                            {portalProfile.className ? `Kelas ${portalProfile.className} · ` : ''}
                            {portalProfile.email}
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={handleSsoEnter}
                        className="w-full py-2.5 rounded-lg bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white text-sm font-medium transition-colors duration-150"
                      >
                        {submitting ? 'Menyiapkan sesi ujian...' : 'Masuk ujian sebagai akun ini'}
                      </button>
                    </div>
                  ) : (
                    <div className="text-center space-y-3 py-2">
                      <p className="text-xs text-neutral-600">
                        Anda belum login di Portal Siswa pada perangkat ini.
                      </p>
                      <a
                        href="/login"
                        className="inline-flex items-center justify-center w-full py-2.5 rounded-lg bg-neutral-900 hover:bg-neutral-800 text-white text-xs font-medium transition-colors duration-150"
                      >
                        Login portal siswa terlebih dahulu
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
            <div className="lg:col-span-2 bg-white rounded-2xl shadow-[0_1px_2px_rgba(0,0,0,0.04)] border border-neutral-900/[0.08] p-6 space-y-4 self-start">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-neutral-900">
                  Konfirmasi data peserta
                </h2>
                <span
                  className={`text-xs font-medium px-2 py-0.5 rounded-md border ${
                    candidate.authMethod === 'EXAM_CARD'
                      ? 'bg-blue-50 text-blue-700 border-blue-200/80'
                      : 'bg-emerald-50 text-emerald-700 border-emerald-200/80'
                  }`}
                >
                  {candidate.authMethod === 'EXAM_CARD' ? 'Kartu ujian' : 'SSO portal'}
                </span>
              </div>

              <div className="flex items-center gap-4">
                <div className="w-16 h-20 rounded-xl border border-neutral-900/[0.1] bg-neutral-100 overflow-hidden shrink-0 flex items-center justify-center text-xs font-medium text-neutral-400">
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
                  <div className="text-base font-semibold text-neutral-900 leading-tight">
                    {candidate.studentName}
                  </div>
                  <div className="text-xs font-medium text-blue-700 mt-1">
                    Kelas {candidate.className || '-'}
                  </div>
                  {candidate.nisn && (
                    <div className="text-xs text-neutral-500 font-mono tabular-nums mt-0.5">
                      NISN {candidate.nisn}
                    </div>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5 pt-3 border-t border-neutral-900/[0.06] text-xs">
                <div className="bg-neutral-50 p-3 rounded-xl border border-neutral-900/[0.08]">
                  <div className="text-xs text-neutral-500">Nomor peserta</div>
                  <div className="font-mono tabular-nums font-medium text-neutral-900 mt-0.5">
                    {candidate.participantNumber}
                  </div>
                </div>
                <div className="bg-neutral-50 p-3 rounded-xl border border-neutral-900/[0.08]">
                  <div className="text-xs text-neutral-500">Ruang / meja</div>
                  <div className="font-mono tabular-nums font-medium text-neutral-900 mt-0.5 truncate">
                    {candidate.roomName || 'Umum'}
                    {candidate.seatNumber > 0 ? ` · #${String(candidate.seatNumber).padStart(2, '0')}` : ''}
                  </div>
                </div>
              </div>
            </div>

            {/* Right: Active Exam Session & Token Entry */}
            <div className="lg:col-span-3 bg-white rounded-2xl shadow-[0_1px_2px_rgba(0,0,0,0.04)] border border-neutral-900/[0.08] p-6 space-y-5">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-semibold text-neutral-900">Pilih sesi dan masukkan token</h2>
                  <p className="text-xs text-neutral-500 mt-0.5">
                    Token 6 karakter diberikan oleh pengawas ruang saat ujian dimulai
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void loadPortalAndSession()}
                  className="p-2 rounded-lg border border-neutral-900/[0.1] hover:bg-neutral-50 text-neutral-600 transition-colors duration-150"
                  title="Muat ulang daftar sesi"
                  aria-label="Muat ulang daftar sesi"
                >
                  <RefreshCw className="w-4 h-4" strokeWidth={1.5} />
                </button>
              </div>

              {errorMsg && (
                <div className="p-3 rounded-lg bg-red-50 border border-red-200/80 text-red-800 text-xs flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" strokeWidth={1.5} />
                  <span>{errorMsg}</span>
                </div>
              )}

              {verifiedSession ? (
                <div className="p-5 rounded-xl bg-emerald-50/60 border border-emerald-200/80 space-y-4">
                  <div className="flex items-start gap-3">
                    <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" strokeWidth={1.5} />
                    <div>
                      <h3 className="text-sm sm:text-base font-semibold text-emerald-950">
                        Token terverifikasi — siap masuk ujian
                      </h3>
                      <p className="text-xs text-emerald-800 mt-0.5">{verifiedSession.message}</p>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs">
                    <div className="bg-white p-3 rounded-lg border border-emerald-200/80">
                      <div className="text-xs text-neutral-500">Paket soal</div>
                      <div className="font-mono text-sm font-semibold text-blue-700 mt-0.5">
                        Paket {verifiedSession.assignedPackageCode}
                      </div>
                    </div>
                    <div className="bg-white p-3 rounded-lg border border-emerald-200/80">
                      <div className="text-xs text-neutral-500">Durasi ujian</div>
                      <div className="font-mono tabular-nums text-sm font-semibold text-neutral-900 mt-0.5">
                        {verifiedSession.durationMinutes} menit
                      </div>
                    </div>
                    <div className="bg-white p-3 rounded-lg border border-emerald-200/80">
                      <div className="text-xs text-neutral-500">Aturan pengawasan</div>
                      <div className="font-mono tabular-nums text-xs font-medium text-red-700 mt-1">
                        Lock @{verifiedSession.lockAfterViolations} / Maks {verifiedSession.maxTotalViolations}
                      </div>
                    </div>
                  </div>

                  <div className="p-3 rounded-lg bg-white border border-neutral-900/[0.08] text-xs text-neutral-700 leading-relaxed">
                    {verifiedSession.totalQuestionsInPackage > 0 ? (
                      <span>
                        Tersedia <strong className="font-mono tabular-nums font-semibold text-neutral-900">{verifiedSession.totalQuestionsInPackage} butir soal</strong> pada Paket{' '}
                        <strong className="font-semibold text-neutral-900">{verifiedSession.assignedPackageCode}</strong>. Pastikan baterai cukup dan jangan
                        berpindah tab selama ujian berlangsung.
                      </span>
                    ) : (
                      <span>
                        Paket <strong className="font-semibold text-neutral-900">{verifiedSession.assignedPackageCode}</strong> belum memiliki butir soal.
                        Hubungi Pengawas Ruang atau Panitia Ujian.
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5">
                    {verifiedSession.totalQuestionsInPackage > 0 && (
                      <button
                        type="button"
                        disabled={startingExam}
                        onClick={() => void handleStartOrResumeExam(verifiedSession.sessionId, tokenInput)}
                        className="flex-1 py-2.5 px-5 rounded-lg bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white text-sm font-medium transition-colors duration-150"
                      >
                        {startingExam ? 'Menyiapkan lembar soal...' : 'Mulai mengerjakan ujian'}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setVerifiedSession(null)}
                      className="px-4 py-2.5 rounded-lg bg-white border border-neutral-900/[0.12] text-neutral-700 text-xs font-medium hover:bg-neutral-50 transition-colors duration-150"
                    >
                      Kembali
                    </button>
                  </div>
                </div>
              ) : candidate.availableSessions.length === 0 ? (
                <div className="p-8 rounded-xl bg-neutral-50 border border-dashed border-neutral-300 text-center space-y-2">
                  <Clock className="w-7 h-7 text-neutral-400 mx-auto" strokeWidth={1.5} />
                  <p className="text-sm font-semibold text-neutral-800">Belum ada sesi ujian aktif saat ini</p>
                  <p className="text-xs text-neutral-500 max-w-sm mx-auto leading-relaxed">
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
                          className={`block p-3.5 rounded-xl border cursor-pointer transition-colors duration-150 ${
                            active
                              ? 'bg-blue-50/50 border-blue-600'
                              : 'bg-white border-neutral-900/[0.08] hover:bg-neutral-50'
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
                              className="mt-1 text-blue-700"
                            />
                            <div className="flex-1 min-w-0 space-y-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="text-sm font-semibold text-neutral-900">
                                  {sess.resolvedSubjectForStudent || sess.subject}
                                </span>
                                <span
                                  className={`text-xs font-medium px-2 py-0.5 rounded-md border ${
                                    sess.status === 'ACTIVE'
                                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200/80'
                                      : 'bg-amber-50 text-amber-800 border-amber-200/80'
                                  }`}
                                >
                                  {sess.status === 'ACTIVE' ? 'Aktif' : 'Menunggu dibuka'}
                                </span>
                                <span
                                  className={`text-xs font-medium px-2 py-0.5 rounded-md border ${authMeta.badgeClass}`}
                                >
                                  {authMeta.shortLabel}
                                </span>
                              </div>
                              <div className="text-xs text-neutral-600 flex flex-wrap gap-x-3 gap-y-0.5">
                                <span className="font-mono tabular-nums">
                                  {sess.examDate} · {sess.startTime}–{sess.endTime} ({sess.durationMinutes} mnt)
                                </span>
                                {sess.supervisorName && <span>Pengawas: {sess.supervisorName}</span>}
                                {sess.assignedPackageCode && (
                                  <span className="inline-flex items-center gap-1 text-blue-700 font-medium">
                                    <Layers className="w-3.5 h-3.5" strokeWidth={1.5} />
                                    Paket {sess.assignedPackageCode}
                                  </span>
                                )}
                              </div>
                              {!sess.authMethodAllowed && (
                                <p className="text-xs font-medium text-red-700 flex items-center gap-1.5 pt-0.5">
                                  <Lock className="w-3.5 h-3.5 shrink-0" strokeWidth={1.5} />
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
                    <div className="pt-3 border-t border-neutral-900/[0.06] space-y-3">
                      <div>
                        <label className="block text-xs font-medium text-neutral-700 mb-1.5">
                          Token ujian (6 karakter dari pengawas ruang)
                        </label>
                        <input
                          type="text"
                          required
                          maxLength={10}
                          autoComplete="off"
                          value={tokenInput}
                          onChange={(e) => setTokenInput(e.target.value.toUpperCase())}
                          placeholder="K7M4P9"
                          className="w-full border border-neutral-300 rounded-lg px-4 py-3 text-base font-mono font-medium tracking-[0.25em] uppercase text-center focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                        />
                      </div>

                      <button
                        type="submit"
                        disabled={
                          verifyingToken ||
                          selectedSession.status !== 'ACTIVE' ||
                          !selectedSession.authMethodAllowed
                        }
                        className="w-full py-2.5 rounded-lg bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white text-sm font-medium transition-colors duration-150"
                      >
                        {verifyingToken
                          ? 'Memverifikasi token...'
                          : selectedSession.status !== 'ACTIVE'
                            ? 'Menunggu pengawas membuka sesi'
                            : 'Verifikasi token dan masuk ruang ujian'}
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
