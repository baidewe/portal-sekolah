import React, { useEffect, useState } from 'react';
import {
  Award,
  Trophy,
  TrendingUp,
  CheckCircle2,
  ClipboardCheck,
  Sparkles,
  ShieldCheck,
  Clock,
  RefreshCw,
} from 'lucide-react';
import type { StudentLeaderboardEntry } from '../../domains/student/disciplinePointsUtils';

interface PointHistoryItem {
  id: string;
  sourceType: 'attendance' | 'lms_task' | 'teacher_appreciation' | string;
  subCode: string;
  subject: string;
  label: string;
  note?: string;
  points: number;
  actorName?: string;
  monthYm?: string;
  createdAt: number;
}

interface MyDisciplineSummary {
  uid: string;
  name: string;
  className: string;
  monthPoints: number;
  semesterPoints: number;
  activeScopePoints: number;
  disciplineIndexPercent: number;
  classRank: number | null;
  classSize: number;
  schoolRank: number | null;
  schoolSize: number;
  pointsToTop5: number;
  badges: string[];
  breakdown: {
    attendancePoints: number;
    taskPoints: number;
    appreciationPoints: number;
    presentCount: number;
    dispensasiCount: number;
    onTimeTaskCount: number;
    lateTaskCount: number;
  };
}

interface LeaderboardApiResponse {
  success: boolean;
  scope: 'month' | 'semester';
  monthYm: string;
  period?: {
    academicYearName?: string;
    semesterName?: string;
  };
  className: string;
  topClass: StudentLeaderboardEntry[];
  topSchool: StudentLeaderboardEntry[];
  mySummary: MyDisciplineSummary | null;
  myRecentLogs: PointHistoryItem[];
}

interface StudentDisciplineLeaderboardCardProps {
  tenantId?: string;
  studentUid?: string;
  className?: string;
  onPointsLoaded?: (semesterPoints: number, monthPoints: number) => void;
}

function formatMonthLabel(monthYm: string): string {
  if (!/^\d{4}-\d{2}$/.test(monthYm)) return 'Bulan Ini';
  const [y, m] = monthYm.split('-').map(Number);
  const d = new Date(y, (m || 1) - 1, 1);
  return d.toLocaleDateString('id-ID', { month: 'long', year: 'numeric' });
}

export const StudentDisciplineLeaderboardCard: React.FC<StudentDisciplineLeaderboardCardProps> = ({
  tenantId,
  studentUid,
  className,
  onPointsLoaded,
}) => {
  const [scope, setScope] = useState<'month' | 'semester'>('month');
  const [boardTab, setBoardTab] = useState<'class' | 'school'>('class');
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<LeaderboardApiResponse | null>(null);
  const [brokenPhotos, setBrokenPhotos] = useState<Record<string, boolean>>({});

  const fetchBoard = async (targetScope: 'month' | 'semester') => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({
        scope: targetScope,
        ...(tenantId ? { tenantId } : {}),
        ...(className ? { className } : {}),
      });
      const res = await fetch(`/api/discipline-points/leaderboard?${qs.toString()}`, {
        credentials: 'include',
      });
      const json: LeaderboardApiResponse | null = await res.json().catch(() => null);
      if (res.ok && json?.success) {
        setData(json);
        if (json.mySummary && onPointsLoaded) {
          onPointsLoaded(json.mySummary.semesterPoints, json.mySummary.monthPoints);
        }
      }
    } catch {
      // silent fallback
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void fetchBoard(scope);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scope, tenantId, studentUid, className]);

  const activeEntries = boardTab === 'class' ? data?.topClass || [] : data?.topSchool || [];
  const mySummary = data?.mySummary || null;
  const recentLogs = data?.myRecentLogs || [];

  const getRankBadgeStyle = (rank: number) => {
    if (rank === 1) return 'bg-amber-400 text-amber-950 ring-2 ring-amber-200';
    if (rank === 2) return 'bg-slate-300 text-slate-900 ring-2 ring-slate-100';
    if (rank === 3) return 'bg-orange-300 text-orange-950 ring-2 ring-orange-100';
    return 'bg-blue-50 text-blue-700 border border-blue-200';
  };

  const getLogMeta = (log: PointHistoryItem) => {
    if (log.sourceType === 'attendance' && log.subCode === 'D') {
      return {
        pill: 'bg-teal-50 text-teal-800 border-teal-200',
        tag: 'Dispensasi Sekolah',
        icon: ShieldCheck,
      };
    }
    if (log.sourceType === 'attendance') {
      return {
        pill:
          log.points >= 4
            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
            : log.points > 0
              ? 'bg-amber-50 text-amber-800 border-amber-200'
              : 'bg-rose-50 text-rose-700 border-rose-200',
        tag: 'Kehadiran',
        icon: CheckCircle2,
      };
    }
    if (log.sourceType === 'lms_task') {
      return {
        pill:
          log.subCode === 'on_time'
            ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
            : 'bg-amber-50 text-amber-800 border-amber-200',
        tag: log.subCode === 'on_time' ? 'Tugas Tepat Waktu' : 'Tugas Terlambat',
        icon: ClipboardCheck,
      };
    }
    return {
      pill: 'bg-violet-50 text-violet-800 border-violet-200',
      tag: 'Apresiasi Guru',
      icon: Sparkles,
    };
  };

  return (
    <div className="space-y-6">
      {/* 1. PAPAN PERINGKAT DISIPLIN (TOP 5 POSITIF + POSISI PRIBADI) */}
      <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
        <div className="p-5 sm:p-6 bg-gradient-to-r from-amber-50 via-white to-blue-50/70 border-b border-gray-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-base sm:text-lg font-extrabold text-gray-900 flex items-center gap-2">
              <Trophy className="w-5 h-5 text-amber-500 shrink-0" />
              Papan Peringkat Disiplin (Top 5)
            </h3>
            <p className="text-xs text-gray-600 mt-0.5">
              Akumulasi kehadiran (termasuk Dispensasi Tugas Sekolah), ketepatan kumpul tugas, &amp; apresiasi guru —{' '}
              <strong>
                {scope === 'month'
                  ? formatMonthLabel(data?.monthYm || '')
                  : `Semester ${data?.period?.semesterName || 'Aktif'} ${data?.period?.academicYearName || ''}`}
              </strong>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-lg bg-white border border-gray-200 p-0.5 text-xs font-bold">
              <button
                type="button"
                onClick={() => setScope('month')}
                className={`px-2.5 py-1 rounded-md transition-colors ${
                  scope === 'month' ? 'bg-blue-600 text-white shadow-2xs' : 'text-gray-600 hover:text-gray-900'
                }`}
              >
                Bulan Ini
              </button>
              <button
                type="button"
                onClick={() => setScope('semester')}
                className={`px-2.5 py-1 rounded-md transition-colors ${
                  scope === 'semester' ? 'bg-blue-600 text-white shadow-2xs' : 'text-gray-600 hover:text-gray-900'
                }`}
              >
                Semester Ini
              </button>
            </div>
            <button
              type="button"
              onClick={() => void fetchBoard(scope)}
              disabled={loading}
              className="p-1.5 rounded-lg border border-gray-200 bg-white text-gray-500 hover:text-blue-600 hover:bg-blue-50 disabled:opacity-50"
              title="Segarkan papan peringkat"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {/* Sub-tabs: Top 5 Kelas vs Top 5 Sekolah */}
        <div className="px-5 pt-4 flex items-center gap-2 border-b border-gray-100">
          <button
            type="button"
            onClick={() => setBoardTab('class')}
            className={`px-3.5 py-2 text-xs font-bold border-b-2 transition-colors ${
              boardTab === 'class'
                ? 'border-blue-600 text-blue-700'
                : 'border-transparent text-gray-500 hover:text-gray-800'
            }`}
          >
            Top 5 Kelas {data?.className || className || ''}
          </button>
          <button
            type="button"
            onClick={() => setBoardTab('school')}
            className={`px-3.5 py-2 text-xs font-bold border-b-2 transition-colors ${
              boardTab === 'school'
                ? 'border-amber-500 text-amber-700'
                : 'border-transparent text-gray-500 hover:text-gray-800'
            }`}
          >
            Top 5 Tingkat Sekolah
          </button>
        </div>

        <div className="p-5 space-y-4">
          {loading && !data ? (
            <div className="py-8 text-center text-xs text-gray-400">Memuat klasemen kedisiplinan...</div>
          ) : activeEntries.length === 0 ? (
            <div className="text-center py-8 bg-gray-50 rounded-xl border border-dashed border-gray-200">
              <Trophy className="w-8 h-8 text-gray-300 mx-auto mb-2" />
              <p className="text-sm font-semibold text-gray-600">Belum ada poin tercatat pada periode ini</p>
              <p className="text-xs text-gray-400 mt-1">
                Hadir tepat waktu dan kumpulkan tugas sebelum tenggat untuk menjadi yang pertama di Top 5!
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {activeEntries.map((entry) => {
                const isMe = entry.uid === (studentUid || mySummary?.uid);
                const showPhoto = Boolean(entry.photoUrl) && !brokenPhotos[entry.uid];
                return (
                  <div
                    key={entry.uid}
                    className={`flex items-center justify-between gap-3 p-3 rounded-xl border transition-colors ${
                      isMe
                        ? 'bg-blue-50/80 border-blue-300 ring-1 ring-blue-200'
                        : entry.rank === 1
                          ? 'bg-amber-50/40 border-amber-200'
                          : 'bg-gray-50/60 border-gray-100 hover:bg-gray-50'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-extrabold shrink-0 ${getRankBadgeStyle(entry.rank)}`}
                      >
                        {entry.rank}
                      </span>
                      {showPhoto ? (
                        <img
                          src={entry.photoUrl}
                          alt={entry.name}
                          loading="lazy"
                          referrerPolicy="no-referrer"
                          onError={() => setBrokenPhotos((p) => ({ ...p, [entry.uid]: true }))}
                          className="w-10 h-10 rounded-xl object-cover object-top border border-gray-200 shrink-0"
                        />
                      ) : (
                        <div className="w-10 h-10 rounded-xl bg-blue-100 text-blue-700 font-bold text-sm flex items-center justify-center shrink-0">
                          {entry.name.charAt(0).toUpperCase()}
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-bold text-sm text-gray-900 truncate">{entry.name}</span>
                          {isMe && (
                            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-blue-600 text-white">
                              Kamu
                            </span>
                          )}
                          {boardTab === 'school' && entry.className && (
                            <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-gray-200/80 text-gray-700">
                              Kelas {entry.className}
                            </span>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                          <span className="text-[11px] font-semibold text-emerald-700">
                            Indeks Disiplin {entry.disciplineIndexPercent}%
                          </span>
                          {entry.badges.map((b) => (
                            <span
                              key={b}
                              className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-amber-100 text-amber-900"
                            >
                              ★ {b}
                            </span>
                          ))}
                        </div>
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <div className="text-base font-extrabold text-gray-900">{entry.totalPoints}</div>
                      <div className="text-[10px] uppercase tracking-wider font-semibold text-gray-400">Poin</div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* KARTU POSISI PRIBADI SISWA (ANTI-SHAMING, FOKUS PROGRES DIRI) */}
          {mySummary && (
            <div className="rounded-xl bg-gradient-to-r from-indigo-50 via-blue-50/70 to-emerald-50/50 border border-indigo-200/80 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Award className="w-5 h-5 text-indigo-600 shrink-0" />
                  <div>
                    <div className="text-xs font-extrabold text-indigo-950">
                      Posisi Disiplin Kamu ({scope === 'month' ? 'Bulan Ini' : 'Semester Aktif'})
                    </div>
                    <div className="text-[11px] text-indigo-800/80">
                      {mySummary.classRank
                        ? `Peringkat #${mySummary.classRank} dari ${mySummary.classSize} siswa di Kelas ${mySummary.className}`
                        : 'Terus kumpulkan poin dari kehadiran & ketepatan tugas!'}
                      {mySummary.pointsToTop5 > 0 && (
                        <strong className="text-emerald-700">
                          {' '}
                          • Kurang {mySummary.pointsToTop5} poin lagi untuk masuk Top 5 Kelas!
                        </strong>
                      )}
                    </div>
                  </div>
                </div>
                <span className="px-2.5 py-1 rounded-full bg-white border border-indigo-200 text-xs font-extrabold text-indigo-900">
                  {mySummary.activeScopePoints} Poin • {mySummary.disciplineIndexPercent}%
                </span>
              </div>

              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="bg-white/85 rounded-lg p-2 border border-indigo-100">
                  <div className="text-sm font-extrabold text-emerald-700">
                    +{mySummary.breakdown.attendancePoints}
                  </div>
                  <div className="text-[10px] font-semibold text-gray-500">
                    Kehadiran{mySummary.breakdown.dispensasiCount > 0 ? ` (${mySummary.breakdown.dispensasiCount} Dispen)` : ''}
                  </div>
                </div>
                <div className="bg-white/85 rounded-lg p-2 border border-indigo-100">
                  <div className="text-sm font-extrabold text-indigo-700">
                    +{mySummary.breakdown.taskPoints}
                  </div>
                  <div className="text-[10px] font-semibold text-gray-500">
                    Tugas ({mySummary.breakdown.onTimeTaskCount} Tepat)
                  </div>
                </div>
                <div className="bg-white/85 rounded-lg p-2 border border-indigo-100">
                  <div className="text-sm font-extrabold text-violet-700">
                    +{mySummary.breakdown.appreciationPoints}
                  </div>
                  <div className="text-[10px] font-semibold text-gray-500">Apresiasi Guru</div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* 2. RIWAYAT POIN TERBARU (TRANSPARAN & REAL-TIME) */}
      <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-6">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h3 className="text-base sm:text-lg font-bold text-gray-900">Riwayat Poin Terbaru</h3>
            <p className="text-xs text-gray-500">
              Catatan otomatis dari absensi semua mapel, dispensasi tugas sekolah, ketepatan tugas LMS, &amp; apresiasi guru.
            </p>
          </div>
          <TrendingUp className="w-5 h-5 text-blue-500 shrink-0" />
        </div>

        {recentLogs.length === 0 ? (
          <div className="text-center py-8 bg-gray-50 rounded-xl border border-gray-100 border-dashed">
            <Award className="w-8 h-8 text-gray-300 mx-auto mb-2" />
            <p className="text-gray-500 font-medium text-sm">Belum ada riwayat poin di semester aktif</p>
          </div>
        ) : (
          <div className="divide-y divide-gray-100 max-h-[380px] overflow-y-auto pr-1">
            {recentLogs.map((log) => {
              const meta = getLogMeta(log);
              const Icon = meta.icon;
              return (
                <div key={log.id} className="py-3 flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0">
                    <div className={`p-2 rounded-xl border shrink-0 mt-0.5 ${meta.pill}`}>
                      <Icon className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${meta.pill}`}>
                          {meta.tag}
                        </span>
                        {log.subject && (
                          <span className="text-[11px] font-semibold text-gray-500">{log.subject}</span>
                        )}
                      </div>
                      <p className="text-xs sm:text-sm font-semibold text-gray-900 mt-1 leading-snug">
                        {log.label}
                      </p>
                      {log.note && (
                        <p className="text-[11px] text-gray-600 mt-0.5 line-clamp-2">{log.note}</p>
                      )}
                      <div className="text-[10px] text-gray-400 mt-1 flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        {log.createdAt
                          ? new Date(log.createdAt).toLocaleString('id-ID', {
                              day: 'numeric',
                              month: 'short',
                              hour: '2-digit',
                              minute: '2-digit',
                            })
                          : '-'}
                        {log.actorName ? ` • ${log.actorName}` : ''}
                      </div>
                    </div>
                  </div>
                  <div
                    className={`shrink-0 text-sm font-extrabold px-2.5 py-1 rounded-lg ${
                      log.points > 0
                        ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                        : 'bg-gray-100 text-gray-500'
                    }`}
                  >
                    +{log.points}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};

export default StudentDisciplineLeaderboardCard;
