import React, { useEffect, useMemo, useState } from 'react';
import {
  ShieldCheck,
  KeyRound,
  RefreshCw,
  Play,
  Square,
  Sliders,
  Copy,
  Check,
  Users,
  ExternalLink,
  Printer,
  AlertCircle,
  CheckCircle2,
  Lock,
  Layers,
  X,
  UserPlus,
  Trash2,
  MonitorCheck,
} from 'lucide-react';
import CbtLiveProctorModal from './CbtLiveProctorModal';
import { useTenant } from '../../foundation/tenant/TenantContext';
import { usePeriod } from '../../contexts/PeriodContext';
import { useVirtualMode } from '../../contexts/VirtualModeContext';
import { getExamRooms, getExamSchedules } from '../../domains/academic/services';
import type { ExamRoom, ExamSchedule } from '../../domains/academic/types';
import {
  CBT_AUTH_MODE_META,
  CBT_SESSION_STATUS_META,
  type CbtAuthMode,
  type CbtCapabilities,
  type CbtDelegationLevel,
  type CbtDelegationRecord,
  type CbtDistributionMode,
  type CbtExamSession,
  type CbtSessionStatus,
} from '../../domains/cbt/cbtTypes';
import { computeExamDurationMinutes } from '../../domains/cbt/cbtFoundationUtils';

interface CurriculumCbtControlPanelProps {
  onQuickPrintCards?: (docType: 'kartu_peserta' | 'kartu_proktor', roomId?: string) => void;
}

export default function CurriculumCbtControlPanel({
  onQuickPrintCards,
}: CurriculumCbtControlPanelProps) {
  const { activeTenant } = useTenant();
  const { viewingYear, viewingSemester } = usePeriod();
  const { isVirtualMode } = useVirtualMode();
  const tenantId = activeTenant?.id || '';

  const [loading, setLoading] = useState(true);
  const [rooms, setRooms] = useState<ExamRoom[]>([]);
  const [schedules, setSchedules] = useState<ExamSchedule[]>([]);
  const [sessions, setSessions] = useState<CbtExamSession[]>([]);
  const [totalCredentials, setTotalCredentials] = useState(0);
  const [credentialsByRoom, setCredentialsByRoom] = useState<
    Array<{ roomId: string; roomName: string; count: number }>
  >([]);
  const [capabilities, setCapabilities] = useState<CbtCapabilities | null>(null);
  const [delegations, setDelegations] = useState<CbtDelegationRecord[]>([]);
  const [eligibleStaff, setEligibleStaff] = useState<
    Array<{ uid: string; name: string; email: string; role: string }>
  >([]);
  const [selectedStaffUid, setSelectedStaffUid] = useState('');
  const [draftDelLevel, setDraftDelLevel] = useState<CbtDelegationLevel>('OPERATOR');
  const [draftDelExpiresDate, setDraftDelExpiresDate] = useState('');
  const [draftDelNote, setDraftDelNote] = useState('');
  const [savingDelegation, setSavingDelegation] = useState(false);
  const [revokingUid, setRevokingUid] = useState<string | null>(null);

  const [syncingCreds, setSyncingCreds] = useState(false);
  const [rotatingId, setRotatingId] = useState<string | null>(null);
  const [updatingStatusId, setUpdatingStatusId] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [proctorSession, setProctorSession] = useState<CbtExamSession | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [nowTick, setNowTick] = useState(Date.now());

  // Session Config Modal state
  const [configSchedule, setConfigSchedule] = useState<ExamSchedule | null>(null);
  const [editingSession, setEditingSession] = useState<CbtExamSession | null>(null);
  const [draftAuthMode, setDraftAuthMode] = useState<CbtAuthMode>('EXAM_CARD');
  const [draftDistMode, setDraftDistMode] = useState<CbtDistributionMode>('seat_alternate');
  const [draftPackageCount, setDraftPackageCount] = useState(1);
  const [draftDuration, setDraftDuration] = useState(90);
  const [draftTokenInterval, setDraftTokenInterval] = useState(10);
  const [draftLockAfter, setDraftLockAfter] = useState(1);
  const [draftMaxViolations, setDraftMaxViolations] = useState(3);
  const [draftShuffleQuestions, setDraftShuffleQuestions] = useState(true);
  const [draftShuffleOptions, setDraftShuffleOptions] = useState(true);
  const [draftRequireExambro, setDraftRequireExambro] = useState(false);
  const [draftShowScore, setDraftShowScore] = useState(false);
  const [draftStatus, setDraftStatus] = useState<CbtSessionStatus>('READY');
  const [savingSession, setSavingSession] = useState(false);

  useEffect(() => {
    const timer = setInterval(() => setNowTick(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const loadAll = async () => {
    setLoading(true);
    try {
      const [rList, sList] = await Promise.all([
        getExamRooms(tenantId || undefined),
        getExamSchedules(tenantId || undefined),
      ]);
      setRooms(rList);
      setSchedules(sList);

      if (!isVirtualMode) {
        const qs = tenantId ? `?tenantId=${encodeURIComponent(tenantId)}` : '';
        const res = await fetch(`/api/cbt/overview${qs}`, { credentials: 'include' });
        const json = await res.json().catch(() => null);
        if (res.ok && json?.success) {
          setSessions(json.sessions || []);
          setTotalCredentials(Number(json.totalCredentials || 0));
          setCredentialsByRoom(json.credentialsByRoom || []);
          const caps = (json.capabilities || null) as CbtCapabilities | null;
          setCapabilities(caps);
          setDelegations(json.delegations || []);

          if (caps?.canManageDelegations) {
            const delRes = await fetch(`/api/cbt/delegations${qs}`, { credentials: 'include' });
            const delJson = await delRes.json().catch(() => null);
            if (delRes.ok && delJson?.success) {
              setDelegations(delJson.delegations || []);
              setEligibleStaff(delJson.eligibleStaff || []);
            }
          }
        }
      }
    } catch (err) {
      console.error('[CurriculumCbtControlPanel] loadAll error:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tenantId, isVirtualMode]);

  const sessionByScheduleId = useMemo(() => {
    const map = new Map<string, CbtExamSession>();
    for (const s of sessions) {
      if (s.examScheduleId) map.set(s.examScheduleId, s);
    }
    return map;
  }, [sessions]);

  const totalMappedStudentsInRooms = useMemo(
    () => rooms.reduce((sum, r) => sum + (Array.isArray(r.students) ? r.students.length : 0), 0),
    [rooms]
  );

  const cbtPortalUrl = useMemo(() => {
    if (typeof window === 'undefined') return '/ujian';
    const routingMode = localStorage.getItem('tenantRoutingMode');
    const lastSub = localStorage.getItem('lastTenantSubdomain');
    if (routingMode === 'saas' && lastSub) {
      return `${window.location.origin}/s/${lastSub}/ujian`;
    }
    return `${window.location.origin}/ujian`;
  }, []);

  const handleCopy = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // ignore
    }
  };

  const handleSyncCredentials = async (regeneratePasswords = false) => {
    if (isVirtualMode) {
      setFeedback({
        type: 'err',
        text: 'Penerbitan kredensial MySQL CBT hanya aktif pada mode Live (nonaktifkan Sandbox terlebih dahulu).',
      });
      return;
    }
    if (
      regeneratePasswords &&
      !window.confirm(
        'Yakin ingin membuat ulang seluruh Password Ujian? Kartu Peserta lama yang sudah dicetak tidak akan berlaku lagi.'
      )
    ) {
      return;
    }
    setSyncingCreds(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/cbt/credentials/sync-from-rooms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          tenantId,
          academicYear: viewingYear?.name || '',
          semester: viewingSemester?.name || '',
          regeneratePasswords,
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        throw new Error(json?.error || 'Gagal menyinkronkan Nomor Peserta.');
      }
      setFeedback({
        type: 'ok',
        text: `Berhasil menerbitkan/menyinkronkan ${json.totalSynced} Nomor Peserta & Password Ujian dari ${json.roomCount} Ruang Ujian (${json.createdCount} baru, ${json.updatedCount} diperbarui).`,
      });
      await loadAll();
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Gagal sinkronisasi kredensial.' });
    } finally {
      setSyncingCreds(false);
    }
  };

  const openSessionModal = (sc: ExamSchedule, existing?: CbtExamSession) => {
    setConfigSchedule(sc);
    setEditingSession(existing || null);
    setDraftAuthMode(existing?.authMode || 'EXAM_CARD');
    setDraftDistMode(existing?.packageDistributionMode || 'seat_alternate');
    setDraftPackageCount(Math.max(1, existing?.packages?.length || 2));
    setDraftDuration(
      existing?.durationMinutes || computeExamDurationMinutes(sc.startTime, sc.endTime, 90)
    );
    setDraftTokenInterval(existing?.tokenIntervalMinutes || 10);
    setDraftLockAfter(existing?.lockAfterViolations ?? 1);
    setDraftMaxViolations(existing?.maxTotalViolations ?? 3);
    setDraftShuffleQuestions(existing ? existing.shuffleQuestions : true);
    setDraftShuffleOptions(existing ? existing.shuffleOptions : true);
    setDraftRequireExambro(existing ? existing.requireExambro : false);
    setDraftShowScore(existing ? existing.showScoreAfterSubmit : false);
    setDraftStatus(existing?.status || 'READY');
  };

  const handleSaveSession = async () => {
    if (!configSchedule) return;
    setSavingSession(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/cbt/sessions/upsert', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          id: editingSession?.id,
          tenantId,
          examScheduleId: configSchedule.id,
          title: `${configSchedule.subject} — ${configSchedule.roomName}`,
          subject: configSchedule.subject,
          subjectsMapping: configSchedule.subjectsMapping || null,
          roomId: configSchedule.roomId,
          roomName: configSchedule.roomName,
          supervisorUid: configSchedule.supervisorId,
          supervisorName: configSchedule.supervisorName,
          examDate: configSchedule.date,
          startTime: configSchedule.startTime,
          endTime: configSchedule.endTime,
          durationMinutes: draftDuration,
          authMode: draftAuthMode,
          tokenIntervalMinutes: draftTokenInterval,
          packageDistributionMode: draftDistMode,
          packageCount: draftPackageCount,
          shuffleQuestions: draftShuffleQuestions,
          shuffleOptions: draftShuffleOptions,
          requireExambro: draftRequireExambro,
          showScoreAfterSubmit: draftShowScore,
          lockAfterViolations: draftLockAfter,
          maxTotalViolations: draftMaxViolations,
          academicYear: configSchedule.academicYear || viewingYear?.name || '',
          semester: configSchedule.semester || viewingSemester?.name || '',
          status: draftStatus,
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        throw new Error(json?.error || 'Gagal menyimpan konfigurasi sesi CBT.');
      }
      setFeedback({
        type: 'ok',
        text: `Sesi CBT "${json.session.title}" tersimpan dengan Token ${json.session.activeToken} (${CBT_AUTH_MODE_META[json.session.authMode as CbtAuthMode].shortLabel}).`,
      });
      setConfigSchedule(null);
      setEditingSession(null);
      await loadAll();
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Gagal menyimpan sesi CBT.' });
    } finally {
      setSavingSession(false);
    }
  };

  const handleRotateToken = async (session: CbtExamSession) => {
    setRotatingId(session.id);
    setFeedback(null);
    try {
      const res = await fetch(`/api/cbt/sessions/${encodeURIComponent(session.id)}/rotate-token`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ tenantId }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        throw new Error(json?.error || 'Gagal memperbarui token.');
      }
      setSessions((prev) =>
        prev.map((s) =>
          s.id === session.id
            ? {
                ...s,
                activeToken: json.activeToken,
                tokenUpdatedAt: json.tokenUpdatedAt,
                tokenExpiresAt: json.tokenExpiresAt,
              }
            : s
        )
      );
      setFeedback({ type: 'ok', text: `Token baru sesi "${session.title}": ${json.activeToken}` });
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Gagal memutar token.' });
    } finally {
      setRotatingId(null);
    }
  };

  const handleChangeStatus = async (session: CbtExamSession, nextStatus: CbtSessionStatus) => {
    setUpdatingStatusId(session.id);
    setFeedback(null);
    try {
      const res = await fetch(`/api/cbt/sessions/${encodeURIComponent(session.id)}/status`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ tenantId, status: nextStatus }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        throw new Error(json?.error || 'Gagal mengubah status sesi CBT.');
      }
      setSessions((prev) =>
        prev.map((s) =>
          s.id === session.id
            ? {
                ...s,
                status: json.status,
                activeToken: json.activeToken || s.activeToken,
                tokenExpiresAt: json.tokenExpiresAt || s.tokenExpiresAt,
              }
            : s
        )
      );
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Gagal mengubah status sesi.' });
    } finally {
      setUpdatingStatusId(null);
    }
  };

  const handleGrantDelegation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedStaffUid) return;
    setSavingDelegation(true);
    setFeedback(null);
    try {
      const expiresAt = draftDelExpiresDate
        ? new Date(`${draftDelExpiresDate}T23:59:59`).getTime()
        : null;
      const res = await fetch('/api/cbt/delegations/upsert', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          tenantId,
          userUid: selectedStaffUid,
          delegationLevel: draftDelLevel,
          note: draftDelNote.trim() || null,
          expiresAt,
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        throw new Error(json?.error || 'Gagal melimpahkan wewenang CBT.');
      }
      setFeedback({
        type: 'ok',
        text: `Berhasil melimpahkan akses ${draftDelLevel === 'COMMITTEE' ? 'Panitia Ujian (Akses Penuh)' : 'Operator CBT (Token, Kartu & Proktor)'} kepada ${json.delegation?.userName || 'staf'}.`,
      });
      setSelectedStaffUid('');
      setDraftDelNote('');
      setDraftDelExpiresDate('');
      await loadAll();
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Gagal menyimpan pelimpahan.' });
    } finally {
      setSavingDelegation(false);
    }
  };

  const handleRevokeDelegation = async (userUid: string, userName: string) => {
    if (!window.confirm(`Cabut pelimpahan akses CBT untuk ${userName}?`)) return;
    setRevokingUid(userUid);
    setFeedback(null);
    try {
      const qs = tenantId ? `?tenantId=${encodeURIComponent(tenantId)}` : '';
      const res = await fetch(`/api/cbt/delegations/${encodeURIComponent(userUid)}${qs}`, {
        method: 'DELETE',
        credentials: 'include',
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        throw new Error(json?.error || 'Gagal mencabut pelimpahan.');
      }
      setFeedback({ type: 'ok', text: `Pelimpahan akses CBT untuk ${userName} telah dicabut.` });
      await loadAll();
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Gagal mencabut pelimpahan.' });
    } finally {
      setRevokingUid(null);
    }
  };

  const formatCountdown = (expiresAt?: number | null) => {
    if (!expiresAt) return '-';
    const diffSec = Math.floor((expiresAt - nowTick) / 1000);
    if (diffSec <= 0) return 'Kedaluwarsa';
    const m = Math.floor(diffSec / 60);
    const s = diffSec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  if (loading) {
    return (
      <div className="bg-white rounded-2xl border border-gray-200 p-10 text-center text-sm text-gray-500">
        Memuat konfigurasi CBT, Ruang Ujian, dan Jadwal Kurikulum...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {isVirtualMode && (
        <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-start gap-2.5">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
          <span>
            Anda sedang berada di <strong>Mode Virtual (Sandbox)</strong>. Penerbitan Nomor Peserta &amp; kontrol
            Token Live berjalan langsung di tabel MySQL <code>cbt_*</code> pada mode Live.
          </span>
        </div>
      )}

      {feedback && (
        <div
          className={`p-3.5 rounded-xl border text-xs font-medium flex items-start justify-between gap-2 ${
            feedback.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-red-50 border-red-200 text-red-800'
          }`}
        >
          <div className="flex items-start gap-2">
            {feedback.type === 'ok' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
            )}
            <span>{feedback.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-current opacity-60 hover:opacity-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Top Row: Participant Credentials Bridge & Standalone Portal Link */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 bg-white rounded-2xl border border-neutral-900/[0.08] p-5 shadow-[0_1px_2px_rgba(0,0,0,0.04)] space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
            <div>
              <h3 className="text-base font-semibold text-neutral-900 flex items-center gap-2">
                <Users className="w-4 h-4 text-neutral-500" strokeWidth={1.5} />
                Kredensial kartu peserta CBT
              </h3>
              <p className="text-xs text-neutral-500 mt-1 leading-relaxed">
                Otomatis membaca <strong className="font-mono tabular-nums font-medium text-neutral-800">{rooms.length} ruang ujian</strong> ({totalMappedStudentsInRooms} siswa
                terpetakan) dari tab Pemetaan Ruang untuk menerbitkan Nomor Peserta dan Password Ujian tanpa unggah Excel ulang.
              </p>
            </div>
            <div className="text-right shrink-0">
              <div className="font-mono tabular-nums text-2xl font-medium text-blue-700">{totalCredentials}</div>
              <div className="text-xs text-neutral-500">Kartu aktif</div>
            </div>
          </div>

          {credentialsByRoom.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {credentialsByRoom.map((r) => (
                <span
                  key={r.roomId || r.roomName}
                  className="font-mono tabular-nums text-xs font-medium px-2.5 py-1 rounded-md bg-neutral-100 text-neutral-700 border border-neutral-900/[0.08]"
                >
                  {r.roomName}: {r.count} siswa
                </span>
              ))}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="button"
              disabled={syncingCreds || totalMappedStudentsInRooms === 0}
              onClick={() => handleSyncCredentials(false)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white text-xs font-medium transition-colors duration-150"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncingCreds ? 'animate-spin' : ''}`} strokeWidth={1.5} />
              {syncingCreds
                ? 'Menerbitkan...'
                : totalCredentials > 0
                  ? 'Sinkronkan ulang dari ruang ujian'
                  : 'Terbitkan nomor peserta & password'}
            </button>

            {totalCredentials > 0 && (
              <>
                <button
                  type="button"
                  onClick={() => onQuickPrintCards?.('kartu_peserta')}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white hover:bg-neutral-50 text-neutral-800 border border-neutral-300 text-xs font-medium transition-colors duration-150"
                >
                  <Printer className="w-3.5 h-3.5 text-neutral-500" strokeWidth={1.5} />
                  Cetak kartu peserta
                </button>
                <button
                  type="button"
                  onClick={() => onQuickPrintCards?.('kartu_proktor')}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white hover:bg-neutral-50 text-neutral-800 border border-neutral-300 text-xs font-medium transition-colors duration-150"
                >
                  <Printer className="w-3.5 h-3.5 text-neutral-500" strokeWidth={1.5} />
                  Cetak kartu pengawas
                </button>
                <button
                  type="button"
                  disabled={syncingCreds}
                  onClick={() => handleSyncCredentials(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white hover:bg-red-50 text-red-700 border border-red-200/80 text-xs font-medium transition-colors duration-150"
                >
                  <KeyRound className="w-3.5 h-3.5" strokeWidth={1.5} />
                  Acak ulang password
                </button>
              </>
            )}
          </div>
        </div>

        {/* Standalone Exam Portal Shortcut */}
        <div className="bg-[#141415] text-[#ededed] rounded-2xl border border-white/[0.08] p-5 flex flex-col justify-between space-y-4">
          <div>
            <div className="inline-flex items-center gap-1.5 text-xs font-medium text-[#a1a1a6] mb-1.5">
              <ShieldCheck className="w-4 h-4 text-blue-400" strokeWidth={1.5} />
              <span>Portal khusus ujian · sesi terisolasi</span>
            </div>
            <h4 className="text-base font-semibold text-[#ededed]">Pintu masuk peserta CBT</h4>
            <p className="text-xs text-[#a1a1a6] mt-1 leading-relaxed">
              Layar fokus ringan tanpa menu portal harian. Mendukung <strong className="font-medium text-[#ededed]">Kartu Ujian</strong> (Nomor Peserta +
              Password + Token) dan <strong className="font-medium text-[#ededed]">SSO Hybrid</strong>.
            </p>
          </div>
          <div className="space-y-2">
            <div className="bg-[#19191b] border border-white/[0.1] rounded-lg px-3 py-2 text-xs font-mono truncate text-[#ededed]">
              {cbtPortalUrl}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleCopy('portal_url', cbtPortalUrl)}
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-[#232325] hover:bg-white/[0.14] border border-white/[0.08] text-[#ededed] text-xs font-medium transition-colors duration-150"
              >
                {copiedKey === 'portal_url' ? <Check className="w-3.5 h-3.5 text-[#4cc38a]" strokeWidth={1.5} /> : <Copy className="w-3.5 h-3.5" strokeWidth={1.5} />}
                {copiedKey === 'portal_url' ? 'Tersalin' : 'Salin link'}
              </button>
              <a
                href={cbtPortalUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-blue-700 hover:bg-blue-600 text-white text-xs font-medium transition-colors duration-150"
              >
                <ExternalLink className="w-3.5 h-3.5" strokeWidth={1.5} />
                Buka /ujian
              </a>
            </div>
          </div>
        </div>
      </div>

      {/* Exam Schedules -> CBT Sessions Mapping Table */}
      <div className="bg-white rounded-2xl border border-neutral-900/[0.08] overflow-hidden shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
        <div className="px-5 py-4 border-b border-neutral-900/[0.06] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-semibold text-neutral-900 flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-neutral-500" strokeWidth={1.5} />
              Sesi ujian CBT &amp; token dinamis
            </h3>
            <p className="text-xs text-neutral-500 mt-0.5">
              Aktifkan Mode CBT pada jadwal ujian resmi Kurikulum, pilih mode login, dan kelola token 6 karakter secara real-time
            </p>
          </div>
          <span className="font-mono tabular-nums text-xs font-medium text-neutral-500 shrink-0">
            {sessions.filter((s) => s.status === 'ACTIVE').length} aktif · {schedules.length} jadwal
          </span>
        </div>

        {schedules.length === 0 ? (
          <div className="p-10 text-center text-sm text-neutral-500">
            Belum ada Jadwal Ujian di tab <strong className="font-medium text-neutral-800">Jadwal &amp; Pengawas</strong>. Buat jadwal ujian terlebih dahulu
            agar langsung terhubung ke sesi CBT.
          </div>
        ) : (
          <div className="divide-y divide-neutral-900/[0.06]">
            {schedules.map((sc) => {
              const linked = sc.id ? sessionByScheduleId.get(sc.id) : undefined;
              const statusMeta = linked ? CBT_SESSION_STATUS_META[linked.status] : null;
              const authMeta = linked ? CBT_AUTH_MODE_META[linked.authMode] : null;
              const countdown = linked ? formatCountdown(linked.tokenExpiresAt) : '-';
              const isExpired = countdown === 'Kedaluwarsa';

              return (
                <div
                  key={sc.id || `${sc.date}_${sc.roomId}_${sc.startTime}`}
                  className="p-4 sm:p-5 flex flex-col xl:flex-row xl:items-center justify-between gap-4 hover:bg-neutral-50/70 transition-colors duration-150"
                >
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-neutral-900">{sc.subject}</span>
                      <span className="font-mono text-xs font-medium px-2 py-0.5 rounded-md bg-neutral-100 text-neutral-700 border border-neutral-900/[0.08]">
                        {sc.roomName}
                      </span>
                      {linked && statusMeta ? (
                        <span className={`text-xs font-medium px-2 py-0.5 rounded-md border ${statusMeta.badgeClass}`}>
                          CBT: {statusMeta.label}
                        </span>
                      ) : (
                        <span className="text-xs font-medium px-2 py-0.5 rounded-md bg-neutral-100 text-neutral-500 border border-neutral-900/[0.08]">
                          CBT belum aktif
                        </span>
                      )}
                      {linked && authMeta && (
                        <span className={`text-xs font-medium px-2 py-0.5 rounded-md border ${authMeta.badgeClass}`}>
                          {authMeta.shortLabel}
                        </span>
                      )}
                    </div>

                    <div className="text-xs text-neutral-600 flex flex-wrap items-center gap-x-3 gap-y-1">
                      <span>
                        Tanggal:{' '}
                        <strong className="font-medium text-neutral-900">
                          {sc.date
                            ? new Date(sc.date).toLocaleDateString('id-ID', {
                                weekday: 'short',
                                day: 'numeric',
                                month: 'short',
                                year: 'numeric',
                              })
                            : '-'}
                        </strong>
                      </span>
                      <span>
                        Jam: <strong className="font-mono tabular-nums font-medium text-neutral-900">{sc.startTime} – {sc.endTime}</strong>
                      </span>
                      <span>
                        Pengawas: <strong className="font-medium text-neutral-900">{sc.supervisorName || '-'}</strong>
                      </span>
                      {linked && (
                        <span className="inline-flex items-center gap-1 text-blue-700 font-medium">
                          <Layers className="w-3.5 h-3.5" strokeWidth={1.5} />
                          {linked.packages?.map((p) => `Paket ${p.packageCode}`).join(', ') || 'Paket A'} (
                          {linked.packageDistributionMode === 'seat_alternate' ? 'Selang-seling meja' : 'Acak merata'})
                        </span>
                      )}
                      {linked && (
                        <span className="inline-flex items-center gap-1 font-mono tabular-nums text-red-700 font-medium">
                          <Lock className="w-3 h-3" strokeWidth={1.5} />
                          Lock @{linked.lockAfterViolations} / Maks {linked.maxTotalViolations}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Right Actions: Token Box + Controls */}
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {linked ? (
                      <>
                        {/* Live Token Card */}
                        <div className="flex items-center gap-2 bg-[#141415] text-[#ededed] px-3 py-1.5 rounded-lg border border-white/[0.1]">
                          <div>
                            <div className="font-mono tabular-nums text-xs text-[#a1a1a6] leading-none">
                              Token ({countdown})
                            </div>
                            <div
                              className={`text-sm font-mono tabular-nums font-semibold tracking-widest mt-0.5 ${
                                isExpired ? 'text-red-400 line-through' : 'text-[#4cc38a]'
                              }`}
                            >
                              {linked.activeToken || '------'}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleCopy(`tok_${linked.id}`, linked.activeToken)}
                            title="Salin Token"
                            aria-label="Salin token"
                            className="p-1.5 rounded-md bg-white/10 hover:bg-white/20 text-white transition-colors duration-150"
                          >
                            {copiedKey === `tok_${linked.id}` ? (
                              <Check className="w-3.5 h-3.5 text-[#4cc38a]" strokeWidth={1.5} />
                            ) : (
                              <Copy className="w-3.5 h-3.5" strokeWidth={1.5} />
                            )}
                          </button>
                          <button
                            type="button"
                            disabled={rotatingId === linked.id}
                            onClick={() => handleRotateToken(linked)}
                            title="Putar Token Baru"
                            aria-label="Putar token baru"
                            className="p-1.5 rounded-md bg-blue-700 hover:bg-blue-600 disabled:opacity-50 text-white transition-colors duration-150"
                          >
                            <RefreshCw className={`w-3.5 h-3.5 ${rotatingId === linked.id ? 'animate-spin' : ''}`} />
                          </button>
                        </div>

                        <button
                          type="button"
                          onClick={() => setProctorSession(linked)}
                          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-xs transition-colors"
                          title="Buka Ruang Proktor Live: pantau peserta, buka kunci, reset login, tambah waktu"
                        >
                          <MonitorCheck className="w-3.5 h-3.5" />
                          Proktor Live
                        </button>

                        {linked.status !== 'ACTIVE' ? (
                          <button
                            type="button"
                            disabled={updatingStatusId === linked.id}
                            onClick={() => handleChangeStatus(linked, 'ACTIVE')}
                            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition-colors"
                          >
                            <Play className="w-3.5 h-3.5" />
                            Buka Ujian
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={updatingStatusId === linked.id}
                            onClick={() => handleChangeStatus(linked, 'CLOSED')}
                            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold transition-colors"
                          >
                            <Square className="w-3.5 h-3.5" />
                            Tutup Sesi
                          </button>
                        )}

                        {capabilities?.canConfigureSessions !== false && (
                          <button
                            type="button"
                            onClick={() => openSessionModal(sc, linked)}
                            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white hover:bg-gray-100 text-gray-700 border border-gray-300 text-xs font-semibold transition-colors"
                          >
                            <Sliders className="w-3.5 h-3.5" />
                            Atur
                          </button>
                        )}
                      </>
                    ) : capabilities?.canConfigureSessions !== false ? (
                      <button
                        type="button"
                        onClick={() => openSessionModal(sc)}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-xs transition-colors"
                      >
                        <ShieldCheck className="w-4 h-4" />
                        Aktifkan Mode CBT
                      </button>
                    ) : (
                      <span className="text-xs text-gray-400 italic">Menunggu diaktifkan Kurikulum / Panitia</span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Waka Kurikulum Delegation Panel: Tim Panitia & Operator CBT */}
      {capabilities?.canManageDelegations && !isVirtualMode && (
        <div className="bg-white rounded-2xl border border-gray-200 overflow-hidden shadow-xs">
          <div className="px-5 py-4 border-b border-gray-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-bold text-gray-900 flex items-center gap-2">
                <UserPlus className="w-5 h-5 text-blue-600" />
                Pelimpahan Wewenang: Tim Panitia &amp; Operator CBT
              </h3>
              <p className="text-xs text-gray-500 mt-0.5">
                Limpahkan tugas operasional ujian kepada Guru atau Staf TU tanpa membuka akses jadwal KBM harian atau
                pengaturan sistem. Masa tugas dapat dibatasi per pekan ujian dan dicabut 1 klik.
              </p>
            </div>
            <span className="text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-200 px-2.5 py-1 rounded-full self-start sm:self-auto">
              {delegations.length} Tim Aktif
            </span>
          </div>

          <div className="p-5 space-y-5">
            <form
              onSubmit={handleGrantDelegation}
              className="grid grid-cols-1 md:grid-cols-12 gap-3 bg-slate-50 p-4 rounded-xl border border-slate-200 items-end"
            >
              <div className="md:col-span-4">
                <label className="block text-[11px] font-bold text-gray-700 mb-1">
                  Pilih Guru / Staf TU
                </label>
                <select
                  required
                  value={selectedStaffUid}
                  onChange={(e) => setSelectedStaffUid(e.target.value)}
                  className="w-full border border-gray-300 rounded-xl px-3 py-2 text-xs font-medium bg-white"
                >
                  <option value="">-- Pilih Staf Sekolah ({eligibleStaff.length}) --</option>
                  {eligibleStaff.map((st) => (
                    <option key={st.uid} value={st.uid}>
                      {st.name} ({st.role === 'tu' ? 'TU' : st.role === 'teacher' ? 'Guru' : st.role})
                    </option>
                  ))}
                </select>
              </div>

              <div className="md:col-span-3">
                <label className="block text-[11px] font-bold text-gray-700 mb-1">
                  Tingkat Wewenang
                </label>
                <select
                  value={draftDelLevel}
                  onChange={(e) => setDraftDelLevel(e.target.value as CbtDelegationLevel)}
                  className="w-full border border-gray-300 rounded-xl px-3 py-2 text-xs font-semibold bg-white"
                >
                  <option value="OPERATOR">Operator CBT (Token, Kartu &amp; Proktor)</option>
                  <option value="COMMITTEE">Panitia Ujian (Akses Penuh Ujian)</option>
                </select>
              </div>

              <div className="md:col-span-2">
                <label className="block text-[11px] font-bold text-gray-700 mb-1">
                  Berlaku Sampai (Opsional)
                </label>
                <input
                  type="date"
                  value={draftDelExpiresDate}
                  onChange={(e) => setDraftDelExpiresDate(e.target.value)}
                  className="w-full border border-gray-300 rounded-xl px-2.5 py-2 text-xs bg-white"
                />
              </div>

              <div className="md:col-span-3 flex items-end gap-2">
                <div className="flex-1">
                  <label className="block text-[11px] font-bold text-gray-700 mb-1">
                    Catatan / SK (Opsional)
                  </label>
                  <input
                    type="text"
                    value={draftDelNote}
                    onChange={(e) => setDraftDelNote(e.target.value)}
                    placeholder="Mis. SK Panitia SAS 2026"
                    className="w-full border border-gray-300 rounded-xl px-3 py-2 text-xs bg-white"
                  />
                </div>
                <button
                  type="submit"
                  disabled={savingDelegation || !selectedStaffUid}
                  className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-bold whitespace-nowrap shadow-xs h-[34px]"
                >
                  {savingDelegation ? 'Menyimpan...' : 'Limpahkan'}
                </button>
              </div>
            </form>

            {delegations.length === 0 ? (
              <p className="text-xs text-gray-500 text-center py-4">
                Belum ada pelimpahan Panitia/Operator CBT aktif. Saat ini kendali penuh dipegang oleh Waka Kurikulum.
              </p>
            ) : (
              <div className="divide-y divide-gray-100 border border-gray-100 rounded-xl overflow-hidden">
                {delegations.map((d) => {
                  const isExpired = Boolean(d.expiresAt && d.expiresAt < nowTick);
                  return (
                    <div
                      key={d.id}
                      className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white hover:bg-slate-50/70"
                    >
                      <div className="space-y-0.5 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-bold text-gray-900">{d.userName}</span>
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                              d.delegationLevel === 'COMMITTEE'
                                ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
                                : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            }`}
                          >
                            {d.delegationLevel === 'COMMITTEE'
                              ? 'Panitia Ujian (Penuh)'
                              : 'Operator CBT (Token & Kartu)'}
                          </span>
                          {isExpired && (
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200">
                              Kedaluwarsa
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-gray-500 flex flex-wrap gap-x-3 gap-y-0.5">
                          <span>{d.userEmail}</span>
                          {d.note && <span>Catatan: <strong>{d.note}</strong></span>}
                          <span>
                            Masa Tugas:{' '}
                            <strong>
                              {d.expiresAt
                                ? `s.d. ${new Date(d.expiresAt).toLocaleDateString('id-ID')}`
                                : 'Sampai dicabut'}
                            </strong>
                          </span>
                          <span>Dilimpahkan oleh: {d.grantedByName || '-'}</span>
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled={revokingUid === d.userUid}
                        onClick={() => handleRevokeDelegation(d.userUid, d.userName)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-bold self-start sm:self-auto shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        {revokingUid === d.userUid ? 'Mencabut...' : 'Cabut Akses'}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Configure CBT Session Modal */}
      {configSchedule && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-xl max-h-[90vh] overflow-y-auto border border-gray-200">
            <div className="px-6 py-4 border-b border-gray-100 flex items-center justify-between sticky top-0 bg-white z-10">
              <div>
                <h3 className="text-base font-bold text-gray-900">
                  Konfigurasi Sesi CBT — {configSchedule.subject}
                </h3>
                <p className="text-xs text-gray-500">
                  {configSchedule.roomName} • {configSchedule.date} ({configSchedule.startTime}–{configSchedule.endTime})
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setConfigSchedule(null);
                  setEditingSession(null);
                }}
                className="p-1.5 rounded-lg text-gray-400 hover:bg-gray-100 hover:text-gray-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-5 text-sm">
              {/* Auth Mode Hybrid Enterprise */}
              <div className="space-y-2">
                <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider">
                  1. Mode Autentikasi Peserta Ujian (Hybrid Enterprise)
                </label>
                <div className="space-y-2">
                  {(['EXAM_CARD', 'HYBRID', 'SSO_TOKEN'] as CbtAuthMode[]).map((mode) => {
                    const meta = CBT_AUTH_MODE_META[mode];
                    const selected = draftAuthMode === mode;
                    return (
                      <label
                        key={mode}
                        className={`flex items-start gap-3 p-3 rounded-xl border cursor-pointer transition-colors ${
                          selected ? 'bg-blue-50/70 border-blue-400 ring-1 ring-blue-200' : 'bg-white border-gray-200 hover:bg-gray-50'
                        }`}
                      >
                        <input
                          type="radio"
                          name="cbtAuthMode"
                          checked={selected}
                          onChange={() => setDraftAuthMode(mode)}
                          className="mt-1 text-blue-600"
                        />
                        <div>
                          <div className="font-bold text-xs text-gray-900">{meta.label}</div>
                          <p className="text-[11px] text-gray-600 mt-0.5">{meta.description}</p>
                        </div>
                      </label>
                    );
                  })}
                </div>
              </div>

              {/* Multi-Package & Distribution */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">Jumlah Paket Setara (A/B/C)</label>
                  <select
                    value={draftPackageCount}
                    onChange={(e) => setDraftPackageCount(Number(e.target.value))}
                    className="w-full border border-gray-300 rounded-xl px-3 py-2 text-xs font-semibold bg-white"
                  >
                    <option value={1}>1 Paket (Paket A)</option>
                    <option value={2}>2 Paket Setara (Paket A &amp; B)</option>
                    <option value={3}>3 Paket Setara (Paket A, B, &amp; C)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">Distribusi Paket ke Peserta</label>
                  <select
                    value={draftDistMode}
                    onChange={(e) => setDraftDistMode(e.target.value as CbtDistributionMode)}
                    className="w-full border border-gray-300 rounded-xl px-3 py-2 text-xs font-semibold bg-white"
                  >
                    <option value="seat_alternate">Selang-Seling Nomor Meja (Kanan-Kiri Beda)</option>
                    <option value="balanced_random">Acak Merata (Balanced Random)</option>
                  </select>
                </div>
              </div>

              {/* Duration & Token */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-gray-700 mb-1">Durasi (Menit)</label>
                  <input
                    type="number"
                    min={10}
                    max={360}
                    value={draftDuration}
                    onChange={(e) => setDraftDuration(Number(e.target.value) || 90)}
                    className="w-full border border-gray-300 rounded-xl px-3 py-2 text-xs font-bold"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-gray-700 mb-1">Interval Token (Mnt)</label>
                  <input
                    type="number"
                    min={5}
                    max={180}
                    value={draftTokenInterval}
                    onChange={(e) => setDraftTokenInterval(Number(e.target.value) || 10)}
                    className="w-full border border-gray-300 rounded-xl px-3 py-2 text-xs font-bold"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-gray-700 mb-1">Auto-Lock @Pelangg.</label>
                  <input
                    type="number"
                    min={1}
                    max={10}
                    value={draftLockAfter}
                    onChange={(e) => setDraftLockAfter(Number(e.target.value) || 1)}
                    className="w-full border border-gray-300 rounded-xl px-3 py-2 text-xs font-bold"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-gray-700 mb-1">Batas Keras Maks.</label>
                  <input
                    type="number"
                    min={1}
                    max={20}
                    value={draftMaxViolations}
                    onChange={(e) => setDraftMaxViolations(Number(e.target.value) || 3)}
                    className="w-full border border-gray-300 rounded-xl px-3 py-2 text-xs font-bold"
                  />
                </div>
              </div>

              {/* Security Toggles */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                {[
                  {
                    label: 'Acak Urutan Nomor Soal',
                    checked: draftShuffleQuestions,
                    set: setDraftShuffleQuestions,
                  },
                  {
                    label: 'Acak Opsi Jawaban (A–E)',
                    checked: draftShuffleOptions,
                    set: setDraftShuffleOptions,
                  },
                  {
                    label: 'Wajib Mode Exambro APK',
                    checked: draftRequireExambro,
                    set: setDraftRequireExambro,
                  },
                  {
                    label: 'Tampilkan Skor Setelah Selesai',
                    checked: draftShowScore,
                    set: setDraftShowScore,
                  },
                ].map((opt) => (
                  <label
                    key={opt.label}
                    className="flex items-center gap-2.5 p-2.5 rounded-xl border border-gray-200 bg-gray-50/70 cursor-pointer text-xs font-semibold text-gray-800"
                  >
                    <input
                      type="checkbox"
                      checked={opt.checked}
                      onChange={(e) => opt.set(e.target.checked)}
                      className="rounded border-gray-300 text-blue-600"
                    />
                    <span>{opt.label}</span>
                  </label>
                ))}
              </div>

              {/* Status */}
              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">Status Awal Sesi</label>
                <select
                  value={draftStatus}
                  onChange={(e) => setDraftStatus(e.target.value as CbtSessionStatus)}
                  className="w-full border border-gray-300 rounded-xl px-3 py-2 text-xs font-semibold bg-white"
                >
                  <option value="DRAFT">Draft (Belum Tampil ke Siswa)</option>
                  <option value="READY">Siap Ujian (Menunggu Pengawas Buka Sesi)</option>
                  <option value="ACTIVE">Aktif Berlangsung (Siswa Bisa Masukkan Token)</option>
                  <option value="CLOSED">Ditutup</option>
                </select>
              </div>
            </div>

            <div className="px-6 py-4 border-t border-gray-100 bg-gray-50 flex items-center justify-end gap-2 sticky bottom-0">
              <button
                type="button"
                onClick={() => {
                  setConfigSchedule(null);
                  setEditingSession(null);
                }}
                className="px-4 py-2 rounded-xl border border-gray-300 bg-white text-xs font-semibold text-gray-700 hover:bg-gray-100"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={savingSession}
                onClick={handleSaveSession}
                className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-bold shadow-xs"
              >
                {savingSession ? 'Menyimpan...' : 'Simpan Konfigurasi CBT'}
              </button>
            </div>
          </div>
        </div>
      )}

      {proctorSession && (
        <CbtLiveProctorModal
          tenantId={tenantId}
          sessionId={proctorSession.id}
          sessionTitle={proctorSession.title}
          onClose={() => setProctorSession(null)}
          onRotateToken={async (sid) => {
            const target = sessions.find((s) => s.id === sid) || proctorSession;
            if (target) await handleRotateToken(target);
          }}
        />
      )}
    </div>
  );
}
