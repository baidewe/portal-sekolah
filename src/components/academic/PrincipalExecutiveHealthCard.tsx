import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Activity,
  RefreshCw,
  Users,
  GraduationCap,
  BookMarked,
  Building2,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ArrowUpRight,
  MessageSquareHeart,
  Sparkles,
} from 'lucide-react';
import type {
  PrincipalExecutiveSnapshot,
  ExecutiveHealthStatus,
  ExecutivePriorityAlert,
} from '../../domains/academic/principalExecutiveAnalytics';
import {
  listLessonReflections,
  summarizeMonthlyTeacherSatisfaction,
  PRINCIPAL_MIN_SAMPLE_RESPONSES,
  type LessonReflection,
  type QualitativeReflectionAiSummaryClient,
} from '../../domains/student/studentEngagementService';
import PrincipalExecutiveAiPanel from './PrincipalExecutiveAiPanel';

interface PrincipalExecutiveHealthCardProps {
  tenantId?: string;
  monthYm: string;
  onMonthChange?: (ym: string) => void;
  onNavigateTab?: (tab: string) => void;
}

const STATUS_META: Record<
  ExecutiveHealthStatus,
  { label: string; badgeClass: string; barClass: string }
> = {
  SEHAT: {
    label: 'Sehat',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    barClass: 'bg-emerald-500',
  },
  PERLU_PERHATIAN: {
    label: 'Perlu Perhatian',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    barClass: 'bg-amber-500',
  },
  KRITIS: {
    label: 'Kritis',
    badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
    barClass: 'bg-rose-500',
  },
  AWAL_OPERASIONAL: {
    label: 'Awal Operasional',
    badgeClass: 'bg-slate-100 text-slate-600 border-slate-200',
    barClass: 'bg-slate-400',
  },
};

function scoreColorClass(score: number | null): string {
  if (score === null) return 'text-slate-400';
  if (score >= 82) return 'text-emerald-700';
  if (score >= 65) return 'text-amber-700';
  return 'text-rose-600';
}

function scoreBarClass(score: number | null): string {
  if (score === null) return 'bg-slate-200';
  if (score >= 82) return 'bg-emerald-500';
  if (score >= 65) return 'bg-amber-500';
  return 'bg-rose-500';
}

function formatMonthLabel(ym: string): string {
  if (!/^\d{4}-\d{2}$/.test(ym)) return ym;
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(y, m - 1, 1);
  return d.toLocaleDateString('id-ID', { month: 'long', year: 'numeric' });
}

function severityStyle(sev: ExecutivePriorityAlert['severity']): {
  row: string;
  dot: string;
  roleBadge: string;
} {
  if (sev === 'high') {
    return {
      row: 'bg-rose-50/70 border-rose-200/80',
      dot: 'bg-rose-500',
      roleBadge: 'bg-rose-100 text-rose-800',
    };
  }
  if (sev === 'medium') {
    return {
      row: 'bg-amber-50/70 border-amber-200/80',
      dot: 'bg-amber-500',
      roleBadge: 'bg-amber-100 text-amber-800',
    };
  }
  return {
    row: 'bg-sky-50/60 border-sky-200/80',
    dot: 'bg-sky-500',
    roleBadge: 'bg-sky-100 text-sky-800',
  };
}

export default function PrincipalExecutiveHealthCard({
  tenantId,
  monthYm,
  onMonthChange,
  onNavigateTab,
}: PrincipalExecutiveHealthCardProps) {
  const [snapshot, setSnapshot] = useState<PrincipalExecutiveSnapshot | null>(null);
  const [monthlyReflections, setMonthlyReflections] = useState<LessonReflection[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [expandedDetail, setExpandedDetail] = useState(false);
  const [monthlyAiMap, setMonthlyAiMap] = useState<
    Record<string, QualitativeReflectionAiSummaryClient>
  >({});
  const [loadingMonthlyAiKey, setLoadingMonthlyAiKey] = useState<string | null>(null);
  const [openCoachingTeacherKey, setOpenCoachingTeacherKey] = useState<string | null>(null);

  const handleToggleMonthlyCoachingAi = async (row: {
    teacherKey: string;
    teacherId: string;
    teacherName: string;
  }) => {
    const cacheKey = `${row.teacherKey}::${monthYm}`;
    if (openCoachingTeacherKey === cacheKey) {
      setOpenCoachingTeacherKey(null);
      return;
    }
    setOpenCoachingTeacherKey(cacheKey);
    if (monthlyAiMap[cacheKey]) return;
    setLoadingMonthlyAiKey(cacheKey);
    try {
      const res = await fetch('/api/ai/teacher/summarize-monthly-teacher-reflections', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          tenantId,
          teacherId: row.teacherId,
          teacherName: row.teacherName,
          monthYm,
        }),
      });
      const json = await res.json().catch(() => null);
      if (res.ok && json?.success && json?.summary) {
        setMonthlyAiMap((prev) => ({ ...prev, [cacheKey]: json.summary }));
      }
    } catch {
      // ignore
    } finally {
      setLoadingMonthlyAiKey(null);
    }
  };

  const loadSnapshot = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams();
      if (tenantId) qs.set('tenantId', tenantId);
      if (monthYm) qs.set('month', monthYm);
      const [res, refs] = await Promise.all([
        fetch(`/api/principal/analytics/snapshot?${qs.toString()}`, {
          credentials: 'include',
        }),
        listLessonReflections(tenantId).catch(() => [] as LessonReflection[]),
      ]);
      const json = await res.json();
      if (!res.ok || !json?.success || !json?.snapshot) {
        throw new Error(json?.error || 'Gagal memuat ringkasan operasional.');
      }
      setSnapshot(json.snapshot);
      setMonthlyReflections(refs);
    } catch (err: any) {
      setError(err?.message || 'Gagal memuat ringkasan operasional.');
    } finally {
      setLoading(false);
    }
  }, [tenantId, monthYm]);

  const teacherSatisfactionSummary = useMemo(
    () => summarizeMonthlyTeacherSatisfaction(monthlyReflections, monthYm),
    [monthlyReflections, monthYm]
  );

  useEffect(() => {
    loadSnapshot();
  }, [loadSnapshot]);

  const statusMeta = snapshot ? STATUS_META[snapshot.overallStatus] : STATUS_META.AWAL_OPERASIONAL;
  const pillars = snapshot?.pillars;

  return (
    <section className="bg-white rounded-2xl shadow-sm border border-gray-100 p-6">
      {/* Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-gray-100">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-indigo-50 border border-indigo-100 flex items-center justify-center text-indigo-600 shrink-0">
            <Activity className="w-5 h-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-base sm:text-lg font-bold text-gray-900">
                Kesehatan Operasional Sekolah
              </h3>
              {snapshot && (
                <span
                  className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-bold border ${statusMeta.badgeClass}`}
                >
                  {snapshot.overallHealthScore !== null
                    ? `${snapshot.overallHealthScore}/100 · ${statusMeta.label}`
                    : statusMeta.label}
                </span>
              )}
            </div>
            <p className="text-xs text-gray-500 mt-0.5">
              Periode {formatMonthLabel(monthYm)}
              {snapshot
                ? ` · ${snapshot.meta.totalTeachers} guru · ${snapshot.meta.totalStudents} siswa · ${snapshot.meta.totalClasses} kelas`
                : ''}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {onMonthChange && (
            <input
              type="month"
              value={monthYm}
              onChange={(e) => onMonthChange(e.target.value)}
              className="border border-gray-300 rounded-lg px-2.5 py-1.5 text-xs font-medium text-gray-700 bg-white outline-none focus:border-indigo-500"
              aria-label="Pilih bulan evaluasi operasional"
            />
          )}
          <button
            type="button"
            onClick={loadSnapshot}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-gray-200 bg-white hover:bg-gray-50 text-xs font-semibold text-gray-700 transition-colors disabled:opacity-50"
            title="Muat ulang data operasional"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Segarkan</span>
          </button>
        </div>
      </div>

      {/* Loading / Error State */}
      {loading && !snapshot ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 mt-5">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-36 rounded-xl bg-gray-50 border border-gray-100 animate-pulse" />
          ))}
        </div>
      ) : error && !snapshot ? (
        <div className="mt-4 p-4 rounded-xl bg-rose-50 border border-rose-200 text-sm text-rose-700 flex items-center justify-between gap-3">
          <span>{error}</span>
          <button
            type="button"
            onClick={loadSnapshot}
            className="px-3 py-1 rounded-lg bg-white border border-rose-200 text-xs font-semibold text-rose-700 hover:bg-rose-100"
          >
            Coba Lagi
          </button>
        </div>
      ) : snapshot && pillars ? (
        <>
          {/* 4-Pillar Score Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 mt-5">
            {/* Pilar 1: KBM & Disiplin Guru */}
            <div className="rounded-xl border border-gray-200/80 bg-gray-50/40 p-4 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-indigo-700">
                    <Users className="w-3.5 h-3.5" />
                    KBM &amp; Guru
                  </span>
                  <span className={`text-lg font-extrabold ${scoreColorClass(pillars.kbmGuru.score)}`}>
                    {pillars.kbmGuru.score !== null ? `${pillars.kbmGuru.score}` : '—'}
                  </span>
                </div>
                <div className="w-full h-1.5 rounded-full bg-gray-200 mt-2 overflow-hidden">
                  <div
                    className={`h-full rounded-full ${scoreBarClass(pillars.kbmGuru.score)}`}
                    style={{ width: `${pillars.kbmGuru.score ?? 0}%` }}
                  />
                </div>
              </div>
              <dl className="mt-3.5 space-y-1.5 text-xs">
                <div className="flex justify-between">
                  <dt className="text-gray-500">SOP Absen</dt>
                  <dd className="font-semibold text-gray-900">
                    {pillars.kbmGuru.avgSopAttendanceRate !== null
                      ? `${pillars.kbmGuru.avgSopAttendanceRate}%`
                      : '—'}
                    {pillars.kbmGuru.totalMissedSopSessions > 0 && (
                      <span className="text-rose-600 ml-1">
                        ({pillars.kbmGuru.totalMissedSopSessions} lalai)
                      </span>
                    )}
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-gray-500">Kepatuhan RPP</dt>
                  <dd className="font-semibold text-gray-900">
                    {pillars.kbmGuru.avgRppComplianceRate !== null
                      ? `${pillars.kbmGuru.avgRppComplianceRate}%`
                      : '—'}
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-gray-500">Piket / Buku LMS</dt>
                  <dd className="font-semibold text-gray-900">
                    {pillars.kbmGuru.piketHandledCount}/{pillars.kbmGuru.piketHandoverCount} ·{' '}
                    {pillars.kbmGuru.publishedLmsBooks} buku
                  </dd>
                </div>
              </dl>
            </div>

            {/* Pilar 2: Akademik & Siswa */}
            <div className="rounded-xl border border-gray-200/80 bg-gray-50/40 p-4 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-emerald-700">
                    <GraduationCap className="w-3.5 h-3.5" />
                    Akademik &amp; Siswa
                  </span>
                  <span
                    className={`text-lg font-extrabold ${scoreColorClass(pillars.akademikSiswa.score)}`}
                  >
                    {pillars.akademikSiswa.score !== null ? `${pillars.akademikSiswa.score}` : '—'}
                  </span>
                </div>
                <div className="w-full h-1.5 rounded-full bg-gray-200 mt-2 overflow-hidden">
                  <div
                    className={`h-full rounded-full ${scoreBarClass(pillars.akademikSiswa.score)}`}
                    style={{ width: `${pillars.akademikSiswa.score ?? 0}%` }}
                  />
                </div>
              </div>
              <dl className="mt-3.5 space-y-1.5 text-xs">
                <div className="flex justify-between">
                  <dt className="text-gray-500">Kehadiran Bulanan</dt>
                  <dd className="font-semibold text-gray-900">
                    {pillars.akademikSiswa.monthAttendanceRate !== null
                      ? `${pillars.akademikSiswa.monthAttendanceRate}%`
                      : '—'}
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-gray-500">Bolos / Alpa</dt>
                  <dd className="font-semibold text-gray-900">
                    <span
                      className={
                        pillars.akademikSiswa.bolosParsialDays > 0 ? 'text-orange-600' : ''
                      }
                    >
                      {pillars.akademikSiswa.bolosParsialDays}
                    </span>{' '}
                    /{' '}
                    <span className={pillars.akademikSiswa.alpaFullDays > 0 ? 'text-rose-600' : ''}>
                      {pillars.akademikSiswa.alpaFullDays}
                    </span>
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-gray-500">Rata Nilai / Kasus</dt>
                  <dd className="font-semibold text-gray-900">
                    {pillars.akademikSiswa.avgGradeOverall !== null
                      ? pillars.akademikSiswa.avgGradeOverall
                      : '—'}{' '}
                    · {pillars.akademikSiswa.recentCasesCount} kasus
                  </dd>
                </div>
                {pillars.akademikSiswa.reflectionCount > 0 && (
                  <div className="flex justify-between">
                    <dt className="text-gray-500">Refleksi Siswa</dt>
                    <dd className="font-semibold text-indigo-700">
                      {pillars.akademikSiswa.avgReflectionUnderstanding ?? '—'}% ({pillars.akademikSiswa.reflectionCount})
                    </dd>
                  </div>
                )}
              </dl>
            </div>

            {/* Pilar 3: Kurikulum & Supervisi */}
            <div className="rounded-xl border border-gray-200/80 bg-gray-50/40 p-4 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-violet-700">
                    <BookMarked className="w-3.5 h-3.5" />
                    Kurikulum &amp; Supervisi
                  </span>
                  <span
                    className={`text-lg font-extrabold ${scoreColorClass(pillars.kurikulumSupervisi.score)}`}
                  >
                    {pillars.kurikulumSupervisi.score !== null
                      ? `${pillars.kurikulumSupervisi.score}`
                      : '—'}
                  </span>
                </div>
                <div className="w-full h-1.5 rounded-full bg-gray-200 mt-2 overflow-hidden">
                  <div
                    className={`h-full rounded-full ${scoreBarClass(pillars.kurikulumSupervisi.score)}`}
                    style={{ width: `${pillars.kurikulumSupervisi.score ?? 0}%` }}
                  />
                </div>
              </div>
              <dl className="mt-3.5 space-y-1.5 text-xs">
                <div className="flex justify-between">
                  <dt className="text-gray-500">Prota/Promes Sah</dt>
                  <dd className="font-semibold text-gray-900">
                    {pillars.kurikulumSupervisi.protaApproved}/{pillars.kurikulumSupervisi.protaTotal}
                    {pillars.kurikulumSupervisi.protaPending > 0 && (
                      <span className="text-amber-700 ml-1">
                        ({pillars.kurikulumSupervisi.protaPending} antre)
                      </span>
                    )}
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-gray-500">Supervisi Selesai</dt>
                  <dd className="font-semibold text-gray-900">
                    {pillars.kurikulumSupervisi.supervisionCompleted}/
                    {pillars.kurikulumSupervisi.supervisionTotal}
                    {pillars.kurikulumSupervisi.supervisionAvgScore !== null &&
                      ` (${pillars.kurikulumSupervisi.supervisionAvgScore})`}
                  </dd>
                </div>
                <div className="flex justify-between items-center">
                  <dt className="text-gray-500">Tindak Lanjut / Ujian</dt>
                  <dd className="font-semibold text-gray-900 flex items-center gap-1">
                    <span
                      className={
                        pillars.kurikulumSupervisi.openFollowUpsCount > 0 ? 'text-amber-700' : ''
                      }
                    >
                      {pillars.kurikulumSupervisi.openFollowUpsCount} terbuka
                    </span>
                    <span>· {pillars.kurikulumSupervisi.publishedExamsCount} ujian</span>
                    {onNavigateTab && pillars.kurikulumSupervisi.openFollowUpsCount > 0 && (
                      <button
                        type="button"
                        onClick={() => onNavigateTab('supervision')}
                        className="text-indigo-600 hover:text-indigo-800 ml-0.5"
                        title="Buka tab Supervisi"
                      >
                        <ArrowUpRight className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </dd>
                </div>
              </dl>
            </div>

            {/* Pilar 4: TU, Keuangan & PPDB */}
            <div className="rounded-xl border border-gray-200/80 bg-gray-50/40 p-4 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-sky-700">
                    <Building2 className="w-3.5 h-3.5" />
                    TU, Keuangan &amp; PPDB
                  </span>
                  <span
                    className={`text-lg font-extrabold ${scoreColorClass(pillars.tuKeuanganPpdb.score)}`}
                  >
                    {pillars.tuKeuanganPpdb.score !== null ? `${pillars.tuKeuanganPpdb.score}` : '—'}
                  </span>
                </div>
                <div className="w-full h-1.5 rounded-full bg-gray-200 mt-2 overflow-hidden">
                  <div
                    className={`h-full rounded-full ${scoreBarClass(pillars.tuKeuanganPpdb.score)}`}
                    style={{ width: `${pillars.tuKeuanganPpdb.score ?? 0}%` }}
                  />
                </div>
              </div>
              <dl className="mt-3.5 space-y-1.5 text-xs">
                <div className="flex justify-between">
                  <dt className="text-gray-500">Biodata E-Raport</dt>
                  <dd className="font-semibold text-gray-900">
                    {pillars.tuKeuanganPpdb.biodataReadinessRate !== null
                      ? `${pillars.tuKeuanganPpdb.biodataReadinessRate}%`
                      : '—'}{' '}
                    ({pillars.tuKeuanganPpdb.biodataCompleteCount}/
                    {pillars.tuKeuanganPpdb.activeStudentsCount})
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-gray-500">Pelunasan SPP</dt>
                  <dd className="font-semibold text-gray-900">
                    {pillars.tuKeuanganPpdb.paymentCollectionRate !== null
                      ? `${pillars.tuKeuanganPpdb.paymentCollectionRate}%`
                      : '—'}
                    {pillars.tuKeuanganPpdb.paymentsPendingCount > 0 && (
                      <span className="text-amber-700 ml-1">
                        ({pillars.tuKeuanganPpdb.paymentsPendingCount} pending)
                      </span>
                    )}
                  </dd>
                </div>
                <div className="flex justify-between items-center">
                  <dt className="text-gray-500">SK E-Sign / PPDB</dt>
                  <dd className="font-semibold text-gray-900 flex items-center gap-1">
                    <span>
                      {pillars.tuKeuanganPpdb.legalDocsSignedCount}/
                      {pillars.tuKeuanganPpdb.legalDocsIssuedCount} SK
                    </span>
                    <span>· {pillars.tuKeuanganPpdb.ppdbTotalRegistrants} PPDB</span>
                    {onNavigateTab && pillars.tuKeuanganPpdb.ppdbPendingReview > 0 && (
                      <button
                        type="button"
                        onClick={() => onNavigateTab('admission')}
                        className="text-indigo-600 hover:text-indigo-800 ml-0.5"
                        title="Buka tab PPDB"
                      >
                        <ArrowUpRight className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </dd>
                </div>
              </dl>
            </div>
          </div>

          {/* Priority Alerts per Role */}
          <div className="mt-5 pt-4 border-t border-gray-100">
            <div className="flex items-center justify-between gap-2 mb-3">
              <h4 className="text-xs font-bold uppercase tracking-wider text-gray-600 flex items-center gap-1.5">
                {snapshot.priorityAlerts.length > 0 ? (
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
                ) : (
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                )}
                <span>Temuan Prioritas Lintas Role ({snapshot.priorityAlerts.length})</span>
              </h4>
              {(pillars.kbmGuru.attentionTeachers.length > 0 ||
                pillars.akademikSiswa.belowKktpSubjects.length > 0 ||
                pillars.akademikSiswa.attentionClasses.length > 0) && (
                <button
                  type="button"
                  onClick={() => setExpandedDetail((v) => !v)}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:text-indigo-800"
                >
                  <span>{expandedDetail ? 'Tutup Rincian' : 'Lihat Rincian Entitas'}</span>
                  {expandedDetail ? (
                    <ChevronUp className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5" />
                  )}
                </button>
              )}
            </div>

            {snapshot.priorityAlerts.length === 0 ? (
              <div className="px-3.5 py-2.5 rounded-xl bg-emerald-50/70 border border-emerald-200/70 text-xs font-medium text-emerald-800 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>Tidak ada anomali operasional prioritas pada periode ini.</span>
              </div>
            ) : (
              <div className="space-y-2">
                {snapshot.priorityAlerts.map((alert) => {
                  const st = severityStyle(alert.severity);
                  return (
                    <div
                      key={alert.id}
                      className={`px-3.5 py-2.5 rounded-xl border flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5 ${st.row}`}
                    >
                      <div className="flex items-start gap-2 min-w-0">
                        <span className={`w-2 h-2 rounded-full mt-1.5 shrink-0 ${st.dot}`} />
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-gray-900">{alert.title}</p>
                          <p className="text-xs text-gray-600 mt-0.5">{alert.evidence}</p>
                        </div>
                      </div>
                      <span
                        className={`self-start sm:self-center shrink-0 px-2 py-0.5 rounded-full text-[11px] font-bold ${st.roleBadge}`}
                      >
                        {alert.targetRole}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Expandable Entity Evidence Drawer */}
            {expandedDetail && (
              <div className="mt-3 pt-3 border-t border-gray-100 grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                <div className="rounded-xl bg-gray-50 border border-gray-200/70 p-3">
                  <p className="font-bold text-gray-800 mb-2">Guru Perlu Pembinaan</p>
                  {pillars.kbmGuru.attentionTeachers.length > 0 ? (
                    <ul className="space-y-1.5">
                      {pillars.kbmGuru.attentionTeachers.map((t) => (
                        <li key={t.name} className="text-gray-700">
                          <span className="font-semibold text-gray-900">{t.name}</span>
                          <span className="text-gray-500">
                            {' '}
                            — SOP {t.sopAttendanceRate ?? '—'}%, RPP {t.rppComplianceRate ?? '—'}%
                            {t.missedSopSessions > 0 ? `, ${t.missedSopSessions} lalai` : ''}
                          </span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-gray-500">Semua guru terpantau patuh.</p>
                  )}
                </div>

                <div className="rounded-xl bg-gray-50 border border-gray-200/70 p-3">
                  <p className="font-bold text-gray-800 mb-2">Kelas Perlu Perhatian</p>
                  {pillars.akademikSiswa.attentionClasses.length > 0 ? (
                    <ul className="space-y-1.5">
                      {pillars.akademikSiswa.attentionClasses.map((c) => (
                        <li key={c.className} className="text-gray-700">
                          <span className="font-semibold text-gray-900">{c.className}</span>
                          <span className="text-gray-500">
                            {' '}
                            — Hadir {c.attendanceRate ?? '—'}%, Bolos {c.bolosParsialDays}, Alpa{' '}
                            {c.alpaDays}
                          </span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-gray-500">Kehadiran seluruh kelas stabil.</p>
                  )}
                </div>

                <div className="rounded-xl bg-gray-50 border border-gray-200/70 p-3">
                  <p className="font-bold text-gray-800 mb-2">
                    Mapel di Bawah KKTP ({snapshot.meta.kktpDefault})
                  </p>
                  {pillars.akademikSiswa.belowKktpSubjects.length > 0 ? (
                    <ul className="space-y-1.5">
                      {pillars.akademikSiswa.belowKktpSubjects.map((s) => (
                        <li key={s.subject} className="text-gray-700">
                          <span className="font-semibold text-gray-900">{s.subject}</span>
                          <span className="text-rose-600 font-semibold"> — rata-rata {s.avgScore}</span>
                          <span className="text-gray-500"> ({s.sampleCount} nilai)</span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-gray-500">Belum ada mapel di bawah KKTP.</p>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Rekap Bulanan Kepuasan & Pemahaman Pembelajaran per Guru (100% Anonim, Terverifikasi Hadir) */}
          <div className="px-6 py-4 border-t border-gray-100 bg-slate-50/40">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div className="flex items-center gap-2">
                <MessageSquareHeart className="w-4 h-4 text-indigo-600" />
                <div>
                  <h4 className="text-xs font-bold uppercase tracking-wide text-gray-800">
                    Rekap Bulanan Kepuasan Pembelajaran per Guru ({formatMonthLabel(monthYm)})
                  </h4>
                  <p className="text-[11px] text-gray-500">
                    100% Anonim · Terverifikasi hanya dari siswa Hadir · Bahan supervisi &amp; coaching mutu KBM
                  </p>
                </div>
              </div>
              {teacherSatisfactionSummary.totalResponses > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                  <span className="px-2.5 py-0.5 rounded-full bg-indigo-50 text-indigo-800 border border-indigo-200 font-bold">
                    Kepuasan Sekolah: {teacherSatisfactionSummary.schoolAvgSatisfactionPercent}%
                  </span>
                  <span className="px-2.5 py-0.5 rounded-full bg-blue-50 text-blue-800 border border-blue-200 font-semibold">
                    Pemahaman: {teacherSatisfactionSummary.schoolAvgUnderstandingPercent}%
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-white text-gray-600 border border-gray-200">
                    {teacherSatisfactionSummary.totalResponses} respon · {teacherSatisfactionSummary.totalSessions} sesi
                  </span>
                </div>
              )}
            </div>

            {teacherSatisfactionSummary.rows.length === 0 ? (
              <div className="rounded-xl border border-dashed border-gray-200 bg-white px-4 py-4 text-center text-xs text-gray-500">
                Belum ada refleksi kepuasan siswa masuk pada bulan {formatMonthLabel(monthYm)}.
              </div>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white">
                <table className="min-w-full divide-y divide-gray-100 text-xs">
                  <thead className="bg-gray-50 text-[11px] uppercase text-gray-500">
                    <tr>
                      <th className="px-3.5 py-2.5 text-left font-bold">Guru &amp; Mapel</th>
                      <th className="px-3 py-2.5 text-center font-bold">Sesi / Respon</th>
                      <th className="px-3 py-2.5 text-center font-bold">Jelas · Suasana · Manfaat</th>
                      <th className="px-3 py-2.5 text-center font-bold">Pemahaman</th>
                      <th className="px-3 py-2.5 text-center font-bold">Kepuasan</th>
                      <th className="px-3.5 py-2.5 text-center font-bold">Status &amp; Coaching AI</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {teacherSatisfactionSummary.rows.map((row) => {
                      const cacheKey = `${row.teacherKey}::${monthYm}`;
                      const isCoachingOpen = openCoachingTeacherKey === cacheKey;
                      const coachingAi = monthlyAiMap[cacheKey];
                      const isLoadingCoaching = loadingMonthlyAiKey === cacheKey;
                      const badge =
                        row.status === 'insufficient_sample'
                          ? {
                              label: `Sampel < ${PRINCIPAL_MIN_SAMPLE_RESPONSES}`,
                              cls: 'bg-slate-100 text-slate-600 border-slate-200',
                            }
                          : row.status === 'sangat_baik'
                            ? {
                                label: 'Sangat Baik',
                                cls: 'bg-emerald-50 text-emerald-700 border-emerald-200',
                              }
                            : row.status === 'baik'
                              ? {
                                  label: 'Baik',
                                  cls: 'bg-blue-50 text-blue-700 border-blue-200',
                                }
                              : {
                                  label: 'Perlu Coaching',
                                  cls: 'bg-amber-50 text-amber-800 border-amber-200',
                                };
                      return (
                        <React.Fragment key={row.teacherKey}>
                          <tr className="hover:bg-gray-50/70">
                            <td className="px-3.5 py-2.5">
                              <div className="font-bold text-gray-900">{row.teacherName}</div>
                              <div className="text-[11px] text-gray-500">
                                {row.subjects.join(', ') || '-'}
                                {row.classes.length > 0 ? ` · Kelas ${row.classes.join(', ')}` : ''}
                              </div>
                              {(row.topMethodLabel || row.topBarrierLabel) && (
                                <div className="mt-1 flex flex-wrap gap-1 text-[10px]">
                                  {row.topMethodLabel && (
                                    <span className="px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-100 font-semibold">
                                      Unggul: {row.topMethodLabel}
                                    </span>
                                  )}
                                  {row.topBarrierLabel && (
                                    <span className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-100 font-semibold">
                                      Kendala: {row.topBarrierLabel}
                                    </span>
                                  )}
                                </div>
                              )}
                            </td>
                            <td className="px-3 py-2.5 text-center text-gray-700 font-semibold whitespace-nowrap">
                              {row.sessionCount} sesi · {row.responseCount} respon
                            </td>
                            <td className="px-3 py-2.5 text-center text-[11px] text-gray-600 whitespace-nowrap">
                              {row.avgClarityPercent}% · {row.avgAtmospherePercent}% · {row.avgRelevancePercent}%
                            </td>
                            <td className="px-3 py-2.5 text-center font-bold text-gray-800">
                              {row.avgUnderstandingPercent}%
                            </td>
                            <td className="px-3 py-2.5 text-center font-extrabold text-indigo-700">
                              {row.avgSatisfactionPercent}%
                            </td>
                            <td className="px-3.5 py-2.5 text-center whitespace-nowrap">
                              <div className="flex flex-col items-center gap-1">
                                <span
                                  className={`inline-flex px-2 py-0.5 rounded-full text-[11px] font-bold border ${badge.cls}`}
                                >
                                  {badge.label}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => void handleToggleMonthlyCoachingAi(row)}
                                  className="inline-flex items-center gap-1 text-[10px] font-bold text-indigo-700 hover:text-indigo-900"
                                >
                                  <Sparkles className="w-3 h-3" />
                                  <span>{isCoachingOpen ? 'Tutup AI' : 'Ringkasan AI'}</span>
                                </button>
                              </div>
                            </td>
                          </tr>
                          {isCoachingOpen && (
                            <tr className="bg-indigo-50/40">
                              <td colSpan={6} className="px-4 py-3 text-xs">
                                {isLoadingCoaching ? (
                                  <div className="text-indigo-700 flex items-center gap-2">
                                    <Sparkles className="w-3.5 h-3.5 animate-pulse" />
                                    <span>Menyusun ringkasan coaching bulanan berbasis masukan anonim...</span>
                                  </div>
                                ) : coachingAi ? (
                                  <div className="space-y-2">
                                    {coachingAi.sorotanPembinaan && (
                                      <p className="text-indigo-950 font-medium leading-relaxed">
                                        <strong>Sorotan Coaching Bulanan:</strong> {coachingAi.sorotanPembinaan}
                                      </p>
                                    )}
                                    <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
                                      <div className="rounded-lg bg-white border border-emerald-200 p-2">
                                        <p className="text-[10px] font-bold text-emerald-800 mb-1">Kekuatan</p>
                                        {coachingAi.kekuatanHariIni.length > 0 ? (
                                          coachingAi.kekuatanHariIni.map((k, idx) => (
                                            <p key={idx} className="text-[11px] text-gray-700">
                                              • {k.tema} ({k.frekuensiLabel})
                                            </p>
                                          ))
                                        ) : (
                                          <p className="text-[11px] text-gray-400">-</p>
                                        )}
                                      </div>
                                      <div className="rounded-lg bg-white border border-amber-200 p-2">
                                        <p className="text-[10px] font-bold text-amber-900 mb-1">Peta Kendala</p>
                                        {coachingAi.kendalaUtama.length > 0 ? (
                                          coachingAi.kendalaUtama.map((k, idx) => (
                                            <p key={idx} className="text-[11px] text-gray-700">
                                              • {k.tema} ({k.frekuensiLabel})
                                            </p>
                                          ))
                                        ) : (
                                          <p className="text-[11px] text-emerald-700">Tidak ada kendala dominan.</p>
                                        )}
                                      </div>
                                      <div className="rounded-lg bg-white border border-indigo-200 p-2">
                                        <p className="text-[10px] font-bold text-indigo-900 mb-1">Rekomendasi Aksi</p>
                                        {coachingAi.aksiPertemuanBerikutnya.length > 0 ? (
                                          coachingAi.aksiPertemuanBerikutnya.map((a, idx) => (
                                            <p key={idx} className="text-[11px] text-gray-700">
                                              • {a}
                                            </p>
                                          ))
                                        ) : (
                                          <p className="text-[11px] text-gray-400">-</p>
                                        )}
                                      </div>
                                    </div>
                                  </div>
                                ) : (
                                  <span className="text-gray-500">
                                    Ringkasan AI belum tersedia untuk guru ini pada bulan terpilih.
                                  </span>
                                )}
                              </td>
                            </tr>
                          )}
                        </React.Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Lapis 2 — On-Demand Principal Executive AI Skills */}
          <PrincipalExecutiveAiPanel tenantId={tenantId} monthYm={monthYm} />
        </>
      ) : null}
    </section>
  );
}
