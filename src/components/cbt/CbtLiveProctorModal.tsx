import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  KeyRound,
  Lock,
  MonitorCheck,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  Square,
  Unlock,
  Users,
  X,
} from 'lucide-react';
import type { CbtProctorAttemptRow } from '../../domains/cbt/cbtTypes';

interface CbtLiveProctorModalProps {
  tenantId: string;
  sessionId: string;
  sessionTitle: string;
  onClose: () => void;
  onRotateToken?: (sessionId: string) => Promise<void>;
}

interface ProctorLiveResponse {
  serverNow: number;
  canResetAttempt?: boolean;
  session: {
    id: string;
    title: string;
    subject: string;
    status: string;
    activeToken: string;
    tokenExpiresAt: number | null;
    durationMinutes: number;
    maxTotalViolations: number;
  };
  stats: {
    totalParticipants: number;
    inProgress: number;
    locked: number;
    submitted: number;
    online: number;
    totalViolations: number;
  };
  attempts: CbtProctorAttemptRow[];
}

export default function CbtLiveProctorModal({
  tenantId,
  sessionId,
  sessionTitle,
  onClose,
  onRotateToken,
}: CbtLiveProctorModalProps) {
  const [data, setData] = useState<ProctorLiveResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [filterTab, setFilterTab] = useState<'all' | 'locked' | 'active' | 'submitted'>('all');
  const [search, setSearch] = useState('');
  const [busyAttemptId, setBusyAttemptId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const loadLive = useCallback(async () => {
    try {
      const qs = tenantId ? `?tenantId=${encodeURIComponent(tenantId)}` : '';
      const res = await fetch(`/api/cbt/proctor/sessions/${encodeURIComponent(sessionId)}/live${qs}`, {
        credentials: 'include',
      });
      const json = await res.json().catch(() => null);
      if (res.ok && json?.success) {
        setData(json);
      } else if (json?.error) {
        setNotice({ type: 'err', text: json.error });
      }
    } catch {
      setNotice({ type: 'err', text: 'Gagal menyinkronkan data Ruang Proktor.' });
    } finally {
      setLoading(false);
    }
  }, [sessionId, tenantId]);

  useEffect(() => {
    void loadLive();
  }, [loadLive]);

  useEffect(() => {
    if (!autoRefresh) return;
    const t = window.setInterval(() => {
      void loadLive();
    }, 6000);
    return () => window.clearInterval(t);
  }, [autoRefresh, loadLive]);

  const runAction = async (
    att: CbtProctorAttemptRow,
    action: 'unlock' | 'reset_device' | 'add_time' | 'force_submit' | 'reset_attempt',
    extra?: { minutes?: number; note?: string }
  ) => {
    let noteText = extra?.note || '';
    if (
      action === 'force_submit' &&
      !window.confirm(
        `Akhiri paksa & nilai otomatis ujian ${att.studentName} (${att.participantNumber}) sekarang?`
      )
    ) {
      return;
    }
    if (action === 'reset_attempt') {
      const reason = window.prompt(
        `KEPUTUSAN UJIAN ULANG (RESET TOTAL) untuk ${att.studentName} (${att.participantNumber}).\n\nSeluruh jawaban & riwayat pengerjaan lama akan dihapus permanen agar peserta mengulang dari awal.\n\nMasukkan alasan berita acara (wajib):`,
        'Keputusan Panitia: Ujian Ulang'
      );
      if (reason === null || !reason.trim()) return;
      noteText = reason.trim();
    }
    setBusyAttemptId(att.attemptId);
    setNotice(null);
    try {
      const res = await fetch(`/api/cbt/proctor/attempts/${encodeURIComponent(att.attemptId)}/action`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          tenantId,
          action,
          minutes: extra?.minutes,
          note: noteText || undefined,
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        setNotice({ type: 'err', text: json?.error || 'Aksi proktor gagal dijalankan.' });
        return;
      }
      setNotice({ type: 'ok', text: json.message || 'Aksi berhasil dijalankan.' });
      await loadLive();
    } catch {
      setNotice({ type: 'err', text: 'Gagal menghubungi server proktor.' });
    } finally {
      setBusyAttemptId(null);
    }
  };

  const filteredAttempts = useMemo(() => {
    const list = data?.attempts || [];
    const q = search.trim().toLowerCase();
    return list.filter((a) => {
      if (filterTab === 'locked' && !a.isLocked && a.status !== 'LOCKED') return false;
      if (filterTab === 'active' && (a.status !== 'IN_PROGRESS' || a.isLocked)) return false;
      if (filterTab === 'submitted' && a.status !== 'SUBMITTED' && a.status !== 'FORCE_SUBMITTED') return false;
      if (q) {
        const hay = `${a.studentName} ${a.participantNumber} ${a.className} ${a.roomName} ${a.packageCode}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [data, filterTab, search]);

  return (
    <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-3 sm:p-5">
      <div className="bg-white rounded-2xl shadow-[0_12px_36px_rgba(0,0,0,0.2)] border border-neutral-900/[0.1] w-full max-w-6xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="bg-[#141415] text-[#ededed] px-5 py-4 flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08]">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-blue-700 text-white flex items-center justify-center shrink-0">
              <MonitorCheck className="w-[18px] h-[18px]" strokeWidth={1.5} />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-semibold truncate text-[#ededed]">
                Ruang Proktor Live — {data?.session.title || sessionTitle}
              </h3>
              <p className="text-xs text-[#a1a1a6] mt-0.5">
                Pantau peserta real-time, buka kunci pelanggaran, reset perangkat, tambah waktu, atau akhiri paksa
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {data?.session.activeToken && (
              <div className="px-3 py-1.5 rounded-lg bg-[#19191b] border border-white/[0.1] flex items-center gap-2 text-xs">
                <KeyRound className="w-3.5 h-3.5 text-amber-400 shrink-0" strokeWidth={1.5} />
                <span className="text-[#a1a1a6]">Token</span>
                <span className="font-mono tabular-nums font-semibold tracking-widest text-amber-300">
                  {data.session.activeToken}
                </span>
                {onRotateToken && (
                  <button
                    type="button"
                    onClick={async () => {
                      await onRotateToken(sessionId);
                      await loadLive();
                    }}
                    className="ml-1 px-2 py-0.5 rounded-md bg-blue-700 hover:bg-blue-600 text-white text-xs font-medium transition-colors duration-150"
                  >
                    Putar
                  </button>
                )}
              </div>
            )}

            <label className="inline-flex items-center gap-1.5 text-xs font-medium text-[#a1a1a6] bg-[#19191b] px-2.5 py-1.5 rounded-lg border border-white/[0.1] cursor-pointer">
              <input
                type="checkbox"
                checked={autoRefresh}
                onChange={(e) => setAutoRefresh(e.target.checked)}
                className="rounded border-white/20"
              />
              Auto 6d
            </label>

            <button
              type="button"
              onClick={() => void loadLive()}
              className="p-2 rounded-lg bg-[#19191b] hover:bg-[#232325] border border-white/[0.1] text-[#ededed] transition-colors duration-150"
              title="Muat ulang sekarang"
              aria-label="Muat ulang sekarang"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} strokeWidth={1.5} />
            </button>

            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-lg bg-[#19191b] hover:bg-red-700 border border-white/[0.1] text-[#ededed] transition-colors duration-150"
              title="Tutup Ruang Proktor"
              aria-label="Tutup Ruang Proktor"
            >
              <X className="w-4 h-4" strokeWidth={1.5} />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4 bg-[#fafafa]">
          {notice && (
            <div
              className={`p-3 rounded-lg border text-xs font-medium flex items-center justify-between gap-2 ${
                notice.type === 'ok'
                  ? 'bg-emerald-50 border-emerald-200/80 text-emerald-900'
                  : 'bg-red-50 border-red-200/80 text-red-900'
              }`}
            >
              <span>{notice.text}</span>
              <button type="button" onClick={() => setNotice(null)} aria-label="Tutup pemberitahuan">
                <X className="w-3.5 h-3.5" strokeWidth={1.5} />
              </button>
            </div>
          )}

          {/* KPI Strip */}
          {data && (
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
              <div className="bg-white rounded-xl border border-neutral-900/[0.08] p-3.5">
                <div className="text-xs font-medium text-neutral-500 flex items-center justify-between">
                  <span>Peserta masuk</span>
                  <Users className="w-3.5 h-3.5 text-neutral-400" strokeWidth={1.5} />
                </div>
                <div className="font-mono tabular-nums text-2xl font-medium text-neutral-900 mt-1">
                  {data.stats.totalParticipants}
                </div>
              </div>
              <div className="bg-white rounded-xl border border-neutral-900/[0.08] p-3.5">
                <div className="text-xs font-medium text-neutral-500">Aktif / online</div>
                <div className="font-mono tabular-nums text-2xl font-medium text-emerald-700 mt-1">
                  {data.stats.inProgress}{' '}
                  <span className="text-xs font-normal text-neutral-500">({data.stats.online} online)</span>
                </div>
              </div>
              <div
                className={`rounded-xl border p-3.5 ${
                  data.stats.locked > 0 ? 'bg-red-50 border-red-300' : 'bg-white border-neutral-900/[0.08]'
                }`}
              >
                <div className="text-xs font-medium text-red-700 flex items-center justify-between">
                  <span>Terkunci</span>
                  <Lock className="w-3.5 h-3.5 text-red-600" strokeWidth={1.5} />
                </div>
                <div className="font-mono tabular-nums text-2xl font-medium text-red-700 mt-1">
                  {data.stats.locked}
                </div>
              </div>
              <div className="bg-white rounded-xl border border-neutral-900/[0.08] p-3.5">
                <div className="text-xs font-medium text-neutral-500 flex items-center justify-between">
                  <span>Selesai / kumpul</span>
                  <CheckCircle2 className="w-3.5 h-3.5 text-neutral-400" strokeWidth={1.5} />
                </div>
                <div className="font-mono tabular-nums text-2xl font-medium text-blue-700 mt-1">
                  {data.stats.submitted}
                </div>
              </div>
              <div className="bg-white rounded-xl border border-neutral-900/[0.08] p-3.5">
                <div className="text-xs font-medium text-neutral-500 flex items-center justify-between">
                  <span>Pelanggaran</span>
                  <ShieldAlert className="w-3.5 h-3.5 text-neutral-400" strokeWidth={1.5} />
                </div>
                <div className="font-mono tabular-nums text-2xl font-medium text-amber-700 mt-1">
                  {data.stats.totalViolations}
                </div>
              </div>
            </div>
          )}

          {/* Filter & Search Bar */}
          <div className="bg-white rounded-xl border border-neutral-900/[0.08] p-3 flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex items-center gap-1 flex-wrap">
              {[
                { id: 'all', label: `Semua (${data?.stats.totalParticipants ?? 0})` },
                { id: 'locked', label: `Terkunci (${data?.stats.locked ?? 0})` },
                { id: 'active', label: `Mengerjakan (${data?.stats.inProgress ?? 0})` },
                { id: 'submitted', label: `Selesai (${data?.stats.submitted ?? 0})` },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setFilterTab(t.id as any)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium font-mono tabular-nums transition-colors duration-150 ${
                    filterTab === t.id
                      ? t.id === 'locked'
                        ? 'bg-red-700 text-white'
                        : 'bg-neutral-900 text-white'
                      : 'bg-neutral-100 text-neutral-700 hover:bg-neutral-200/70'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
            <div className="relative min-w-[220px] flex-1 sm:flex-none">
              <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" strokeWidth={1.5} />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari peserta, nomor, ruang"
                className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-neutral-300 text-xs focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
            </div>
          </div>

          {/* Live Participants Table */}
          <div className="bg-white rounded-xl border border-neutral-900/[0.08] overflow-hidden shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
            {loading && !data ? (
              <div className="p-10 text-center text-xs text-neutral-500">Memuat data Ruang Proktor...</div>
            ) : filteredAttempts.length === 0 ? (
              <div className="p-12 text-center space-y-2">
                <Users className="w-8 h-8 text-neutral-300 mx-auto" strokeWidth={1.5} />
                <p className="text-sm font-semibold text-neutral-800">Belum ada peserta yang cocok</p>
                <p className="text-xs text-neutral-500 max-w-md mx-auto">
                  Peserta akan muncul secara otomatis begitu mereka memverifikasi Token dan mulai mengerjakan ujian.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-neutral-50 border-b border-neutral-900/[0.08] text-neutral-500">
                    <tr>
                      <th className="p-3 font-medium">Peserta &amp; ruang</th>
                      <th className="p-3 font-medium text-center">Paket</th>
                      <th className="p-3 font-medium">Progres soal</th>
                      <th className="p-3 font-medium text-center">Pelanggaran</th>
                      <th className="p-3 font-medium text-center">Status</th>
                      <th className="p-3 font-medium text-right">Aksi proktor</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-900/[0.06]">
                    {filteredAttempts.map((a) => {
                      const pct =
                        a.totalQuestions > 0 ? Math.round((a.answeredCount / a.totalQuestions) * 100) : 0;
                      const isFinished = a.status === 'SUBMITTED' || a.status === 'FORCE_SUBMITTED';
                      const busy = busyAttemptId === a.attemptId;

                      return (
                        <tr
                          key={a.attemptId}
                          className={a.isLocked ? 'bg-red-50/70' : 'hover:bg-neutral-50/80'}
                        >
                          <td className="p-3">
                            <div className="flex items-center gap-2.5">
                              <span
                                className={`w-2 h-2 rounded-full shrink-0 ${
                                  isFinished
                                    ? 'bg-blue-700'
                                    : a.isOnline
                                      ? 'bg-emerald-600'
                                      : 'bg-neutral-300'
                                }`}
                                title={isFinished ? 'Selesai' : a.isOnline ? 'Online' : 'Offline > 45 dtk'}
                              />
                              <div>
                                <div className="font-semibold text-neutral-900">{a.studentName}</div>
                                <div className="text-xs text-neutral-500 font-mono tabular-nums">
                                  {a.participantNumber || '-'} · {a.className}
                                  {a.roomName ? ` · ${a.roomName}` : ''}
                                  {a.seatNumber > 0 ? ` (#${a.seatNumber})` : ''}
                                </div>
                              </div>
                            </div>
                          </td>
                          <td className="p-3 text-center">
                            <span className="font-mono px-2 py-0.5 rounded-md bg-neutral-100 text-neutral-800 border border-neutral-900/[0.08] font-medium">
                              {a.packageCode}
                            </span>
                          </td>
                          <td className="p-3 min-w-[140px]">
                            <div className="flex items-center justify-between font-mono tabular-nums text-xs font-medium mb-1">
                              <span className="text-neutral-900">
                                {a.answeredCount}/{a.totalQuestions}
                              </span>
                              <span className="text-neutral-500">{pct}%</span>
                            </div>
                            <div className="h-1.5 bg-neutral-200 rounded-full overflow-hidden">
                              <div
                                className={`h-full rounded-full ${
                                  isFinished ? 'bg-emerald-600' : 'bg-blue-700'
                                }`}
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                            {a.extraMinutes > 0 && (
                              <div className="font-mono tabular-nums text-xs text-emerald-700 font-medium mt-0.5">
                                +{a.extraMinutes} mnt tambahan
                              </div>
                            )}
                          </td>
                          <td className="p-3 text-center">
                            <span
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md font-mono tabular-nums font-medium border text-xs ${
                                a.tabViolations === 0
                                  ? 'bg-neutral-50 text-neutral-600 border-neutral-900/[0.08]'
                                  : a.tabViolations >= a.maxTotalViolations
                                    ? 'bg-red-100 text-red-800 border-red-300'
                                    : 'bg-amber-50 text-amber-800 border-amber-300/80'
                              }`}
                              title={a.lockReason || ''}
                            >
                              {a.tabViolations > 0 && <AlertTriangle className="w-3 h-3" strokeWidth={1.5} />}
                              {a.tabViolations}/{a.maxTotalViolations}
                            </span>
                            {a.lockReason && (
                              <div className="text-xs text-red-700 max-w-[160px] truncate mx-auto mt-0.5" title={a.lockReason}>
                                {a.lockReason}
                              </div>
                            )}
                          </td>
                          <td className="p-3 text-center">
                            {a.isLocked ? (
                              <span className="px-2 py-0.5 rounded-md bg-red-700 text-white text-xs font-medium">
                                Terkunci
                              </span>
                            ) : isFinished ? (
                              <div className="space-y-0.5">
                                <span className="px-2 py-0.5 rounded-md bg-blue-50 text-blue-800 border border-blue-200/80 text-xs font-medium">
                                  {a.status === 'FORCE_SUBMITTED' ? 'Akhiri paksa' : 'Terkumpul'}
                                </span>
                                {a.finalScore !== null && (
                                  <div className="font-mono tabular-nums text-xs font-semibold text-emerald-700">
                                    Skor {a.finalScore.toFixed(1)}
                                  </div>
                                )}
                              </div>
                            ) : (
                              <span className="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200/80 text-xs font-medium">
                                Mengerjakan
                              </span>
                            )}
                          </td>
                          <td className="p-3 text-right">
                            {!isFinished ? (
                              <div className="flex flex-wrap justify-end gap-1">
                                {a.isLocked && (
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => void runAction(a, 'unlock')}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-medium transition-colors duration-150"
                                  >
                                    <Unlock className="w-3.5 h-3.5" strokeWidth={1.5} />
                                    Buka kunci
                                  </button>
                                )}
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => void runAction(a, 'reset_device')}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white hover:bg-neutral-50 text-neutral-800 border border-neutral-300 text-xs font-medium transition-colors duration-150"
                                  title="Izinkan siswa pindah HP/PC tanpa kehilangan jawaban"
                                >
                                  <RotateCcw className="w-3.5 h-3.5 text-neutral-500" strokeWidth={1.5} />
                                  Reset login
                                </button>
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => void runAction(a, 'add_time', { minutes: 15 })}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300/80 text-xs font-mono tabular-nums font-medium transition-colors duration-150"
                                  title="Tambah waktu +15 menit untuk peserta ini"
                                >
                                  <Clock className="w-3.5 h-3.5" strokeWidth={1.5} />
                                  +15m
                                </button>
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => void runAction(a, 'force_submit')}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-red-50 hover:bg-red-100 text-red-700 border border-red-200/80 text-xs font-medium transition-colors duration-150"
                                  title="Akhiri paksa dan nilai otomatis"
                                >
                                  <Square className="w-3 h-3" strokeWidth={1.5} />
                                  Akhiri
                                </button>
                                {data?.canResetAttempt && (
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => void runAction(a, 'reset_attempt')}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-neutral-900 hover:bg-red-700 text-white text-xs font-medium transition-colors duration-150"
                                    title="Khusus Waka Kurikulum / Panitia: Hapus attempt lama & izinkan peserta Ujian Ulang dari awal"
                                  >
                                    Ujian ulang
                                  </button>
                                )}
                              </div>
                            ) : (
                              <div className="flex items-center justify-end gap-2">
                                <span className="font-mono tabular-nums text-xs text-neutral-500">
                                  {a.submittedAt
                                    ? new Date(a.submittedAt).toLocaleTimeString('id-ID', {
                                        hour: '2-digit',
                                        minute: '2-digit',
                                      })
                                    : 'Selesai'}
                                </span>
                                {data?.canResetAttempt && (
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => void runAction(a, 'reset_attempt')}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-neutral-100 hover:bg-red-700 text-neutral-700 hover:text-white border border-neutral-300 text-xs font-medium transition-colors duration-150"
                                    title="Khusus Waka Kurikulum / Panitia: Hapus attempt & izinkan Ujian Ulang"
                                  >
                                    Ujian ulang
                                  </button>
                                )}
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
