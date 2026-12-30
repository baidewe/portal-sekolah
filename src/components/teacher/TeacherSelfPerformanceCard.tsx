import React, { useEffect, useState } from 'react';
import {
  Award,
  BookOpen,
  ChevronDown,
  ChevronUp,
  Lock,
  TrendingUp,
} from 'lucide-react';
import {
  TEACHER_PERFORMANCE_GRADE_META,
  type PendingExternalPillar,
  type TeacherBookInnovationStats,
  type TeacherPerformanceGrade,
  type TeacherPillarScore,
} from '../../domains/academic/teacherPerformanceEngine';

interface SelfPerformanceReport {
  uid: string;
  name: string;
  subjects: string[];
  classesCount: number;
  baseScore: number | null;
  bookInnovationBonus: number;
  finalScore: number | null;
  activeMaxPoints?: number;
  activeAchievementPercent?: number | null;
  pendingExternalPillars?: PendingExternalPillar[];
  grade: TeacherPerformanceGrade;
  pillars: TeacherPillarScore[];
  bookStats: TeacherBookInnovationStats;
  badges: string[];
  improvementHints: string[];
}

interface TeacherSelfPerformanceCardProps {
  tenantId?: string;
  onNavigateTab?: (tab: string) => void;
}

export default function TeacherSelfPerformanceCard({
  tenantId,
  onNavigateTab,
}: TeacherSelfPerformanceCardProps) {
  const [scope, setScope] = useState<'month' | 'semester'>('month');
  const [expanded, setExpanded] = useState(false);
  const [loading, setLoading] = useState(true);
  const [monthYm, setMonthYm] = useState(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  });
  const [report, setReport] = useState<SelfPerformanceReport | null>(null);

  useEffect(() => {
    let active = true;
    const loadSelf = async () => {
      setLoading(true);
      try {
        const qs = new URLSearchParams({
          scope,
          month: monthYm,
          ...(tenantId ? { tenantId } : {}),
        });
        const res = await fetch(`/api/principal/analytics/my-performance?${qs.toString()}`, {
          credentials: 'include',
        });
        const json = await res.json().catch(() => null);
        if (active && res.ok && json?.success) {
          setReport(json.myReport || null);
          if (json.monthYm) setMonthYm(json.monthYm);
        }
      } catch {
        // silent fallback
      } finally {
        if (active) setLoading(false);
      }
    };
    void loadSelf();
    return () => {
      active = false;
    };
  }, [tenantId, scope, monthYm]);

  if (loading && !report) return null;
  if (!report) return null;

  const gradeMeta = TEACHER_PERFORMANCE_GRADE_META[report.grade];

  return (
    <div className="bg-white rounded-2xl shadow-[0_1px_2px_rgba(0,0,0,0.04)] border border-neutral-900/[0.08] overflow-hidden">
      <div className="px-5 py-4 bg-white flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-neutral-100 border border-neutral-900/[0.08] text-neutral-700 flex items-center justify-center shrink-0">
            <TrendingUp className="w-[18px] h-[18px]" strokeWidth={1.5} />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-semibold text-sm text-neutral-900">Rapor kinerja mandiri saya</h3>
              <span
                className={`text-xs font-medium px-2 py-0.5 rounded-md border ${gradeMeta.badgeClass}`}
              >
                {gradeMeta.label}
              </span>
              {report.bookInnovationBonus > 0 && (
                <span className="font-mono tabular-nums text-xs font-medium px-2 py-0.5 rounded-md bg-blue-50 text-blue-800 border border-blue-200/80 inline-flex items-center gap-1">
                  <BookOpen className="w-3.5 h-3.5" strokeWidth={1.5} /> +{report.bookInnovationBonus} inovasi buku
                </span>
              )}
            </div>
            <p className="text-xs text-neutral-500 mt-0.5 flex items-center gap-1.5">
              <Lock className="w-3.5 h-3.5 text-neutral-400 shrink-0" strokeWidth={1.5} />
              <span>Privat hanya untuk Anda · 6 pilar operasional + nilai plus buku interaktif</span>
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <div className="text-right">
            <div className="font-mono tabular-nums text-xl font-medium text-neutral-900 leading-none">
              {report.finalScore !== null ? report.finalScore : '-'}
              <span className="text-xs font-normal text-neutral-400 ml-0.5">
                /{report.activeMaxPoints ?? 100}
              </span>
            </div>
            <div className="text-xs text-neutral-500 mt-1">
              {report.activeAchievementPercent !== null &&
              report.activeAchievementPercent !== undefined &&
              (report.activeMaxPoints ?? 100) < 100
                ? `${report.activeAchievementPercent}% pilar aktif · ${scope === 'month' ? 'Bulan ini' : 'Semester aktif'}`
                : scope === 'month'
                  ? 'Bulan ini'
                  : 'Semester aktif'}
            </div>
          </div>

          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-neutral-900/[0.1] bg-white hover:bg-neutral-50 text-neutral-800 text-xs font-medium transition-colors duration-150"
          >
            <span>{expanded ? 'Tutup' : 'Rincian 6 pilar'}</span>
            {expanded ? <ChevronUp className="w-4 h-4 text-neutral-500" strokeWidth={1.5} /> : <ChevronDown className="w-4 h-4 text-neutral-500" strokeWidth={1.5} />}
          </button>
        </div>
      </div>

      {expanded && (
        <div className="p-5 border-t border-neutral-900/[0.06] bg-neutral-50/40 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {report.badges.map((b) => (
                <span
                  key={b}
                  className="text-xs font-medium px-2 py-0.5 rounded-md bg-amber-50 text-amber-900 border border-amber-200/80 inline-flex items-center gap-1"
                >
                  <Award className="w-3.5 h-3.5 text-amber-700" strokeWidth={1.5} /> {b}
                </span>
              ))}
            </div>
            <div className="inline-flex rounded-lg bg-neutral-100 border border-neutral-900/[0.06] p-0.5 text-xs font-medium">
              <button
                type="button"
                onClick={() => setScope('month')}
                className={`px-2.5 py-1 rounded-md transition-colors duration-150 ${
                  scope === 'month' ? 'bg-white text-neutral-900 shadow-[0_1px_2px_rgba(0,0,0,0.05)]' : 'text-neutral-600 hover:text-neutral-900'
                }`}
              >
                Bulan ini
              </button>
              <button
                type="button"
                onClick={() => setScope('semester')}
                className={`px-2.5 py-1 rounded-md transition-colors duration-150 ${
                  scope === 'semester' ? 'bg-white text-neutral-900 shadow-[0_1px_2px_rgba(0,0,0,0.05)]' : 'text-neutral-600 hover:text-neutral-900'
                }`}
              >
                Semester aktif
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {report.pillars.map((p) => (
              <div key={p.key} className="rounded-xl border border-neutral-900/[0.08] bg-white p-3.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-neutral-700">
                    {p.shortLabel} <span className="font-mono tabular-nums text-neutral-400">({p.weight} poin)</span>
                  </span>
                  <span className="font-mono tabular-nums text-xs font-semibold text-neutral-900">
                    {p.score !== null
                      ? `${p.weightedPoints ?? 0}/${p.weight} (${p.score}%)`
                      : p.control === 'external'
                        ? 'Menunggu'
                        : 'Belum ada data'}
                  </span>
                </div>
                <div className="w-full h-1.5 rounded-full bg-neutral-200/80 overflow-hidden">
                  <div
                    className={`h-full rounded-full ${
                      p.score === null
                        ? 'bg-neutral-300'
                        : p.score >= 85
                          ? 'bg-emerald-600'
                          : p.score >= 70
                            ? 'bg-amber-600'
                            : 'bg-red-600'
                    }`}
                    style={{ width: `${p.score ?? 0}%` }}
                  />
                </div>
                <p className="text-xs text-neutral-500 leading-relaxed">{p.detail}</p>
              </div>
            ))}
          </div>

          {report.pendingExternalPillars && report.pendingExternalPillars.length > 0 && (
            <div className="rounded-xl bg-white border border-neutral-900/[0.08] px-3.5 py-2.5 text-xs text-neutral-600">
              <strong className="font-medium text-neutral-900">Plafon aktif saat ini: {report.activeMaxPoints ?? 75} poin.</strong>{' '}
              Pilar belum terbuka:{' '}
              {report.pendingExternalPillars.map((x) => `${x.label} (${x.weight} poin)`).join(' · ')} — tidak mengurangi predikat Anda sampai jadwal supervisi / sampel refleksi siswa masuk.
            </div>
          )}

          {/* Nilai Plus Inovasi Buku Interaktif + Saran Peningkatan */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            <div className="rounded-xl bg-white border border-neutral-900/[0.08] p-4 flex flex-col justify-between gap-3">
              <div>
                <div className="text-xs font-semibold text-neutral-900 flex items-center gap-1.5">
                  <BookOpen className="w-4 h-4 text-blue-700" strokeWidth={1.5} />
                  <span>
                    Nilai plus inovasi buku interaktif:{' '}
                    <span className="font-mono tabular-nums text-blue-700">+{report.bookInnovationBonus} / +5</span> poin
                  </span>
                </div>
                <p className="text-xs text-neutral-600 mt-1.5 leading-relaxed">{report.bookStats.reason}</p>
                <p className="text-xs text-neutral-500 mt-1 font-mono tabular-nums">
                  Dasar 6 pilar: <strong className="font-medium text-neutral-900">{report.baseScore ?? '-'}</strong> + Bonus:{' '}
                  <strong className="font-medium text-neutral-900">+{report.bookInnovationBonus}</strong> = Akhir:{' '}
                  <strong className="font-semibold text-neutral-900">{report.finalScore ?? '-'}</strong>
                </p>
              </div>
              {onNavigateTab && (
                <button
                  type="button"
                  onClick={() => onNavigateTab('lms')}
                  className="self-start inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-medium transition-colors duration-150"
                >
                  <BookOpen className="w-3.5 h-3.5" strokeWidth={1.5} /> Kelola buku interaktif (LMS)
                </button>
              )}
            </div>

            <div className="rounded-xl bg-white border border-neutral-900/[0.08] p-4 space-y-2">
              <div className="text-xs font-semibold text-neutral-900">
                Rekomendasi peningkatan mandiri
              </div>
              {report.improvementHints.length === 0 ? (
                <p className="text-xs text-emerald-700 font-medium leading-relaxed">
                  Seluruh indikator kinerja utama Anda sudah optimal pada periode ini.
                </p>
              ) : (
                <ul className="list-disc pl-4 space-y-1 text-xs text-neutral-600 leading-relaxed">
                  {report.improvementHints.map((hint, idx) => (
                    <li key={idx}>{hint}</li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
