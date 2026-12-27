import React, { useEffect, useState } from 'react';
import {
  Award,
  BookOpen,
  ChevronDown,
  ChevronUp,
  Lock,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import {
  TEACHER_PERFORMANCE_GRADE_META,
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
    <div className="bg-white rounded-2xl shadow-sm border border-indigo-100 overflow-hidden">
      <div className="px-5 py-4 bg-gradient-to-r from-indigo-50/70 via-white to-violet-50/60 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-indigo-600 text-white flex items-center justify-center shrink-0 shadow-xs">
            <TrendingUp className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-bold text-sm text-gray-900">Rapor Kinerja Mandiri Saya</h3>
              <span
                className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${gradeMeta.badgeClass}`}
              >
                {gradeMeta.label}
              </span>
              {report.bookInnovationBonus > 0 && (
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-violet-100 text-violet-800 border border-violet-200 inline-flex items-center gap-1">
                  <BookOpen className="w-3 h-3" /> +{report.bookInnovationBonus} Inovasi Buku
                </span>
              )}
            </div>
            <p className="text-[11px] text-gray-500 mt-0.5 flex items-center gap-1">
              <Lock className="w-3 h-3 text-slate-400 shrink-0" />
              Privat hanya untuk Anda (6 Pilar Operasional + Nilai Plus Buku Interaktif)
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <div className="text-right">
            <div className="text-xl font-extrabold text-indigo-950 leading-none">
              {report.finalScore !== null ? report.finalScore : '-'}
              <span className="text-[11px] font-semibold text-gray-400 ml-0.5">/100</span>
            </div>
            <div className="text-[10px] text-gray-500 mt-0.5">
              {scope === 'month' ? 'Bulan Ini' : 'Semester Aktif'}
            </div>
          </div>

          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-indigo-200 bg-white hover:bg-indigo-50 text-indigo-700 text-xs font-bold transition-colors"
          >
            {expanded ? 'Tutup' : 'Rincian 6 Pilar'}
            {expanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {expanded && (
        <div className="p-5 border-t border-indigo-100 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {report.badges.map((b) => (
                <span
                  key={b}
                  className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-900 border border-amber-200 inline-flex items-center gap-1"
                >
                  <Award className="w-3 h-3 text-amber-600" /> {b}
                </span>
              ))}
            </div>
            <div className="inline-flex rounded-lg bg-slate-100 p-0.5 text-xs font-bold">
              <button
                type="button"
                onClick={() => setScope('month')}
                className={`px-2.5 py-1 rounded-md ${
                  scope === 'month' ? 'bg-white text-indigo-700 shadow-2xs' : 'text-slate-600'
                }`}
              >
                Bulan Ini
              </button>
              <button
                type="button"
                onClick={() => setScope('semester')}
                className={`px-2.5 py-1 rounded-md ${
                  scope === 'semester' ? 'bg-white text-indigo-700 shadow-2xs' : 'text-slate-600'
                }`}
              >
                Semester Aktif
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {report.pillars.map((p) => (
              <div key={p.key} className="rounded-xl border border-gray-200 bg-slate-50/60 p-3 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-gray-800">{p.shortLabel} ({p.weight}%)</span>
                  <span className="text-xs font-extrabold text-gray-900">
                    {p.score !== null ? `${p.score}%` : 'Belum dihitung'}
                  </span>
                </div>
                <div className="w-full h-1.5 rounded-full bg-gray-200 overflow-hidden">
                  <div
                    className={`h-full rounded-full ${
                      p.score === null
                        ? 'bg-slate-300'
                        : p.score >= 85
                          ? 'bg-emerald-500'
                          : p.score >= 70
                            ? 'bg-amber-500'
                            : 'bg-rose-500'
                    }`}
                    style={{ width: `${p.score ?? 0}%` }}
                  />
                </div>
                <p className="text-[11px] text-gray-500">{p.detail}</p>
              </div>
            ))}
          </div>

          {/* Nilai Plus Inovasi Buku Interaktif + Saran Peningkatan */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            <div className="rounded-xl bg-violet-50/70 border border-violet-200 p-4 flex flex-col justify-between gap-2.5">
              <div>
                <div className="text-xs font-extrabold text-violet-950 flex items-center gap-1.5">
                  <BookOpen className="w-4 h-4 text-violet-600" />
                  Nilai Plus Inovasi Buku Interaktif: +{report.bookInnovationBonus} / +5 Poin
                </div>
                <p className="text-xs text-violet-800 mt-1">{report.bookStats.reason}</p>
                <p className="text-[11px] text-violet-700/80 mt-0.5">
                  Skor Dasar 6 Pilar: <strong>{report.baseScore ?? '-'}</strong> + Bonus Inovasi:{' '}
                  <strong>+{report.bookInnovationBonus}</strong> = Skor Akhir:{' '}
                  <strong>{report.finalScore ?? '-'}</strong>
                </p>
              </div>
              {onNavigateTab && (
                <button
                  type="button"
                  onClick={() => onNavigateTab('lms')}
                  className="self-start inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-700 text-white text-xs font-bold"
                >
                  <Sparkles className="w-3.5 h-3.5" /> Kelola Buku Interaktif (LMS)
                </button>
              )}
            </div>

            <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-2">
              <div className="text-xs font-extrabold text-slate-800">
                Rekomendasi Peningkatan Mandiri
              </div>
              {report.improvementHints.length === 0 ? (
                <p className="text-xs text-emerald-700 font-medium">
                  Luar biasa! Seluruh indikator kinerja utama Anda sudah optimal pada periode ini.
                </p>
              ) : (
                <ul className="list-disc pl-4 space-y-1 text-xs text-slate-600">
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
