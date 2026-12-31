import React, { useEffect, useMemo, useState } from 'react';
import {
  Trophy,
  Award,
  BookOpen,
  Search,
  RefreshCw,
  FileDown,
  Printer,
  ChevronDown,
  ChevronUp,
  Bell,
  Sparkles,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';
import {
  TEACHER_PERFORMANCE_GRADE_META,
  type TeacherPerformanceGrade,
  type TeacherPerformanceRow,
} from '../../domains/academic/teacherPerformanceEngine';
import { exportToCSV } from '../../lib/exportUtils';

interface PrincipalTeacherPerformancePanelProps {
  tenantId?: string;
  monthYm: string;
  onMonthChange?: (ym: string) => void;
}

interface PerformanceApiPayload {
  success: boolean;
  schoolName: string;
  monthYm: string;
  scope: 'month' | 'semester';
  schoolSummary: {
    totalTeachers: number;
    evaluatedTeachers: number;
    avgFinalScore: number | null;
    istimewaCount: number;
    sangatBaikCount: number;
    baikCount: number;
    perluPembinaanCount: number;
    totalPublishedBooks: number;
    bookInnovatorsCount: number;
  };
  top3: TeacherPerformanceRow[];
  teachers: TeacherPerformanceRow[];
}

function safeAvatarSrc(raw?: string): string {
  const v = String(raw || '').trim();
  if (!v) return '';
  if (
    /^https?:\/\//i.test(v) ||
    v.startsWith('/') ||
    /^data:image\/(?:jpeg|jpg|png|webp|gif);base64,/i.test(v)
  ) {
    return v;
  }
  return '';
}

function scoreChipColor(score: number | null): string {
  if (score === null) return 'bg-slate-100 text-slate-400';
  if (score >= 85) return 'bg-emerald-50 text-emerald-700 border border-emerald-200';
  if (score >= 70) return 'bg-amber-50 text-amber-800 border border-amber-200';
  return 'bg-rose-50 text-rose-700 border border-rose-200';
}

function formatMonthId(ym: string): string {
  if (!/^\d{4}-\d{2}$/.test(ym)) return ym;
  const [y, m] = ym.split('-').map(Number);
  return new Date(y, (m || 1) - 1, 1).toLocaleDateString('id-ID', {
    month: 'long',
    year: 'numeric',
  });
}

export default function PrincipalTeacherPerformancePanel({
  tenantId,
  monthYm,
  onMonthChange,
}: PrincipalTeacherPerformancePanelProps) {
  const [scope, setScope] = useState<'month' | 'semester'>('month');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<PerformanceApiPayload | null>(null);
  const [search, setSearch] = useState('');
  const [gradeFilter, setGradeFilter] = useState<'ALL' | TeacherPerformanceGrade>('ALL');
  const [expandedUid, setExpandedUid] = useState<string | null>(null);
  const [brokenPhotos, setBrokenPhotos] = useState<Record<string, boolean>>({});
  const [notifyingKey, setNotifyingKey] = useState<string | null>(null);
  const [notifyFeedback, setNotifyFeedback] = useState<string>('');

  const loadData = async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({
        scope,
        month: monthYm,
        ...(tenantId ? { tenantId } : {}),
      });
      const res = await fetch(`/api/principal/analytics/teacher-performance?${qs.toString()}`, {
        credentials: 'include',
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        throw new Error(json?.error || 'Gagal memuat rapor kinerja guru.');
      }
      setData(json);
    } catch (err: any) {
      setError(err?.message || 'Gagal memuat data kinerja guru.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tenantId, monthYm, scope]);

  const filteredTeachers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (data?.teachers || []).filter((t) => {
      const matchesGrade = gradeFilter === 'ALL' || t.grade === gradeFilter;
      if (!matchesGrade) return false;
      if (!q) return true;
      return (
        t.name.toLowerCase().includes(q) ||
        t.email.toLowerCase().includes(q) ||
        t.subjects.some((s) => s.toLowerCase().includes(q))
      );
    });
  }, [data?.teachers, search, gradeFilter]);

  const handleSendNotification = async (
    teacher: TeacherPerformanceRow,
    kind: 'appreciation' | 'coaching'
  ) => {
    const key = `${teacher.uid}:${kind}`;
    setNotifyingKey(key);
    setNotifyFeedback('');
    try {
      const customBody =
        kind === 'appreciation'
          ? `Apresiasi Kepala Sekolah: Terima kasih ${teacher.name} atas kinerja gemilang (Skor ${teacher.finalScore ?? '-'}${teacher.bookInnovationBonus > 0 ? `, termasuk +${teacher.bookInnovationBonus} Inovasi Buku Digital` : ''}) pada ${scope === 'month' ? formatMonthId(monthYm) : 'Semester Aktif'}.`
          : `Arahan Pembinaan Kepala Sekolah untuk ${teacher.name}: ${teacher.improvementHints[0] || 'Mohon melengkapi SOP KBM, perangkat ajar, dan evaluasi kelas pada periode berjalan.'}`;

      const res = await fetch('/api/principal/analytics/teacher-performance/notify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          tenantId,
          teacherUid: teacher.uid,
          kind,
          monthYm,
          message: customBody,
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        throw new Error(json?.error || 'Gagal mengirim notifikasi.');
      }
      setNotifyFeedback(
        kind === 'appreciation'
          ? `Notifikasi Apresiasi berhasil dikirim ke ${teacher.name}.`
          : `Pengingat Pembinaan berhasil dikirim ke ${teacher.name}.`
      );
      setTimeout(() => setNotifyFeedback(''), 5000);
    } catch (err: any) {
      alert(err?.message || 'Gagal mengirim notifikasi ke guru.');
    } finally {
      setNotifyingKey(null);
    }
  };

  const handleExportCsv = () => {
    if (!data?.teachers?.length) return;
    const rows = data.teachers.map((t) => {
      const pMap = Object.fromEntries(t.pillars.map((p) => [p.key, p]));
      const fmtP = (k: string) => {
        const p = pMap[k];
        if (!p || p.score === null) return p?.control === 'external' ? 'Menunggu' : '-';
        return `${p.weightedPoints}/${p.weight} (${p.score}%)`;
      };
      return {
        Peringkat: t.rank,
        Nama_Guru: t.name,
        Email: t.email,
        Mapel: t.subjects.join('; '),
        Skor_Aktual_0_100: t.finalScore ?? '-',
        Plafon_Poin_Aktif: t.activeMaxPoints,
        Capaian_Pilar_Aktif_Pct: t.activeAchievementPercent !== null ? `${t.activeAchievementPercent}%` : '-',
        Skor_Dasar_6_Pilar: t.baseScore ?? '-',
        Nilai_Plus_Inovasi_Buku: `+${t.bookInnovationBonus}`,
        Buku_Interaktif_Terbit: t.bookStats.publishedBooksCount,
        Predikat: TEACHER_PERFORMANCE_GRADE_META[t.grade].label,
        SOP_KBM_25: fmtP('sopKbm'),
        Perangkat_TP_20: fmtP('perangkat'),
        LMS_dan_Koreksi_20: fmtP('lmsEvaluasi'),
        Refleksi_Siswa_15: fmtP('refleksiSiswa'),
        Supervisi_10: fmtP('supervisi'),
        Pembinaan_Siswa_10: fmtP('pembinaan'),
        TP_Terpenuhi_vs_Terjadwal:
          t.evidence.scheduledDueTpCount > 0
            ? `${t.evidence.coveredDueTpCount}/${t.evidence.scheduledDueTpCount}`
            : '-',
      };
    });
    exportToCSV(rows, `Rapor_Kinerja_Guru_${scope === 'month' ? monthYm : 'Semester'}`);
  };

  const handlePrintPdf = () => {
    if (!data) return;
    const periodLabel = scope === 'month' ? formatMonthId(data.monthYm) : 'Semester Aktif';
    const escapeHtml = (s: unknown) =>
      String(s ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');

    const rowsHtml = data.teachers
      .map((t) => {
        const pMap = Object.fromEntries(t.pillars.map((p) => [p.key, p]));
        const cell = (k: string) => {
          const p = pMap[k];
          if (!p || p.score === null) {
            return p?.control === 'external'
              ? '<span style="color:#94a3b8;font-size:9px;">Menunggu</span>'
              : '-';
          }
          return `<strong>${p.weightedPoints}</strong><span style="color:#64748b;font-size:9px;">/${p.weight}</span><br/><span style="color:#64748b;font-size:9px;">(${p.score}%)</span>`;
        };
        const ceilingNote =
          t.finalScore !== null && t.activeMaxPoints < 100
            ? `<br/><span style="color:#475569;font-size:9px;">${t.activeAchievementPercent}% dari ${t.activeMaxPoints} aktif</span>`
            : '';
        return `<tr>
          <td style="text-align:center;font-weight:bold;">#${t.rank}</td>
          <td><strong>${escapeHtml(t.name)}</strong><br/><span style="color:#64748b;font-size:10px;">${escapeHtml(t.subjects.join(', ') || '-')}</span></td>
          <td style="text-align:center;">${cell('sopKbm')}</td>
          <td style="text-align:center;">${cell('perangkat')}</td>
          <td style="text-align:center;">${cell('lmsEvaluasi')}</td>
          <td style="text-align:center;">${cell('refleksiSiswa')}</td>
          <td style="text-align:center;">${cell('supervisi')}</td>
          <td style="text-align:center;">${cell('pembinaan')}</td>
          <td style="text-align:center;color:#6d28d9;font-weight:bold;">+${t.bookInnovationBonus} (${t.bookStats.publishedBooksCount} bk)</td>
          <td style="text-align:center;font-weight:bold;font-size:13px;">${t.finalScore ?? '-'}${ceilingNote}</td>
          <td style="text-align:center;">${escapeHtml(TEACHER_PERFORMANCE_GRADE_META[t.grade].label)}</td>
        </tr>`;
      })
      .join('');

    const html = `<!DOCTYPE html><html lang="id"><head><meta charset="utf-8"/><title>Rapor Kinerja Guru — ${escapeHtml(data.schoolName)}</title>
      <style>
        @page { size: A4 landscape; margin: 12mm; }
        body { font-family: Arial, sans-serif; color: #0f172a; font-size: 11px; }
        h2 { margin: 0 0 4px 0; font-size: 16px; }
        p.sub { margin: 0 0 12px 0; color: #475569; font-size: 11px; }
        table { width: 100%; border-collapse: collapse; }
        th, td { border: 1px solid #cbd5e1; padding: 6px; vertical-align: middle; }
        th { background: #f1f5f9; font-size: 10px; text-transform: uppercase; }
      </style></head><body>
      <h2>Laporan Indeks &amp; Peringkat Kinerja Guru (IPKG) — ${escapeHtml(data.schoolName)}</h2>
      <p class="sub">Periode: ${escapeHtml(periodLabel)} • Dicetak: ${new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })} • Skema Akumulatif Murni: 4 Pilar Wajib Guru (SOP KBM 25 • Perangkat RPP/TP Terjadwal 20 • LMS &amp; Koreksi 20 • Pembinaan 10 = 75 poin) + 2 Pilar Terbuka (Refleksi 15 • Supervisi KS 10) + Inovasi Buku (+0 s.d. +5)</p>
      <table>
        <thead><tr>
          <th>Rank</th><th>Nama Guru &amp; Mapel</th><th>SOP KBM (25)</th><th>Perangkat (20)</th><th>LMS/Nilai (20)</th><th>Refleksi (15)</th><th>Supervisi (10)</th><th>Pembinaan (10)</th><th>+Inovasi Buku</th><th>Skor Aktual</th><th>Predikat</th>
        </tr></thead>
        <tbody>${rowsHtml}</tbody>
      </table>
    </body></html>`;

    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    document.body.appendChild(iframe);
    const frameDoc = iframe.contentWindow?.document;
    if (!frameDoc) {
      document.body.removeChild(iframe);
      return;
    }
    frameDoc.open();
    frameDoc.write(html);
    frameDoc.close();
    window.setTimeout(() => {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
      window.setTimeout(() => {
        if (document.body.contains(iframe)) document.body.removeChild(iframe);
      }, 1200);
    }, 350);
  };

  return (
    <div className="space-y-6">
      {/* Header & Controls */}
      <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h3 className="text-lg font-extrabold text-gray-900 flex items-center gap-2">
            <Trophy className="w-5 h-5 text-amber-500" />
            Rapor &amp; Peringkat Kinerja Guru (Khusus Kepala Sekolah)
          </h3>
          <p className="text-xs text-gray-500 mt-1">
            Skor <strong>Akumulatif Murni</strong> berbasis <strong>4 Pilar Wajib Guru (75 poin)</strong>: SOP KBM 25 • Perangkat (Prota &amp; RPP per TP Terjadwal Kalender) 20 • LMS &amp; Koreksi 20 • Pembinaan 10, ditambah <strong>2 Pilar Terbuka</strong> (Refleksi Siswa 15 • Supervisi KS 10) saat data masuk + <strong>Inovasi Buku (+0 s.d. +5)</strong>.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg bg-slate-100 p-0.5 text-xs font-bold">
            <button
              type="button"
              onClick={() => setScope('month')}
              className={`px-3 py-1.5 rounded-md transition-colors ${
                scope === 'month' ? 'bg-white text-blue-700 shadow-2xs' : 'text-slate-600'
              }`}
            >
              Bulanan
            </button>
            <button
              type="button"
              onClick={() => setScope('semester')}
              className={`px-3 py-1.5 rounded-md transition-colors ${
                scope === 'semester' ? 'bg-white text-blue-700 shadow-2xs' : 'text-slate-600'
              }`}
            >
              Semester Aktif
            </button>
          </div>

          {scope === 'month' && onMonthChange && (
            <input
              type="month"
              value={monthYm}
              onChange={(e) => onMonthChange(e.target.value)}
              className="border border-gray-300 rounded-lg px-2.5 py-1.5 text-xs font-semibold bg-white"
            />
          )}

          <button
            type="button"
            onClick={handleExportCsv}
            disabled={!data?.teachers?.length}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-gray-300 bg-white hover:bg-gray-50 text-xs font-bold text-gray-700 disabled:opacity-40"
          >
            <FileDown className="w-3.5 h-3.5 text-emerald-600" /> CSV
          </button>
          <button
            type="button"
            onClick={handlePrintPdf}
            disabled={!data?.teachers?.length}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-xs font-bold text-white disabled:opacity-40"
          >
            <Printer className="w-3.5 h-3.5" /> Cetak / PDF
          </button>
          <button
            type="button"
            onClick={() => void loadData()}
            disabled={loading}
            className="p-2 rounded-lg border border-gray-200 bg-white hover:bg-gray-50 text-gray-600"
            title="Segarkan data"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {notifyFeedback && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-800 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{notifyFeedback}</span>
        </div>
      )}

      {error && (
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-800 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Summary KPI Row */}
      {data && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white rounded-xl border border-gray-100 shadow-2xs p-4">
            <div className="text-[11px] font-bold uppercase tracking-wider text-gray-400">Rata-Rata Kinerja</div>
            <div className="text-2xl font-extrabold text-gray-900 mt-1">
              {data.schoolSummary.avgFinalScore !== null ? `${data.schoolSummary.avgFinalScore}` : '-'}
              <span className="text-xs font-semibold text-gray-400 ml-1">/ 100</span>
            </div>
            <div className="text-[11px] text-gray-500 mt-0.5">
              {data.schoolSummary.evaluatedTeachers} dari {data.schoolSummary.totalTeachers} guru memiliki data aktif
            </div>
          </div>
          <div className="bg-white rounded-xl border border-emerald-100 shadow-2xs p-4">
            <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-600">Istimewa / Teladan</div>
            <div className="text-2xl font-extrabold text-emerald-700 mt-1">
              {data.schoolSummary.istimewaCount} <span className="text-xs font-semibold text-gray-400">Guru</span>
            </div>
            <div className="text-[11px] text-gray-500 mt-0.5">
              Sangat Baik: {data.schoolSummary.sangatBaikCount} • Baik: {data.schoolSummary.baikCount}
            </div>
          </div>
          <div className="bg-white rounded-xl border border-violet-100 shadow-2xs p-4">
            <div className="text-[11px] font-bold uppercase tracking-wider text-violet-600">Inovator Buku Digital</div>
            <div className="text-2xl font-extrabold text-violet-700 mt-1">
              {data.schoolSummary.bookInnovatorsCount} <span className="text-xs font-semibold text-gray-400">Guru</span>
            </div>
            <div className="text-[11px] text-gray-500 mt-0.5">
              Total {data.schoolSummary.totalPublishedBooks} buku interaktif terbit ke siswa
            </div>
          </div>
          <div className="bg-white rounded-xl border border-rose-100 shadow-2xs p-4">
            <div className="text-[11px] font-bold uppercase tracking-wider text-rose-600">Perlu Pembinaan</div>
            <div className="text-2xl font-extrabold text-rose-700 mt-1">
              {data.schoolSummary.perluPembinaanCount} <span className="text-xs font-semibold text-gray-400">Guru</span>
            </div>
            <div className="text-[11px] text-gray-500 mt-0.5">Capaian di bawah 70% dari plafon pilar aktif</div>
          </div>
        </div>
      )}

      {/* Podium Top 3 Guru Berkinerja Terbaik (strictly >= 70% capaian pilar aktif) */}
      {data && data.top3.length > 0 ? (
        <div className="bg-gradient-to-br from-amber-50/80 via-white to-indigo-50/60 rounded-2xl border border-amber-200/70 p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h4 className="font-extrabold text-sm text-amber-950 flex items-center gap-2">
              <Award className="w-4 h-4 text-amber-600" />
              Top 3 Guru Berkinerja Terbaik —{' '}
              {scope === 'month' ? formatMonthId(data.monthYm) : 'Semester Aktif'}
            </h4>
            <span className="text-[11px] font-semibold text-amber-800">
              Kandidat Apresiasi Rapat Evaluasi (Minimal Predikat Baik ≥ 70% Plafon Aktif)
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {data.top3.map((t) => {
              const photo = !brokenPhotos[t.uid] ? safeAvatarSrc(t.photoUrl) : '';
              const medalStyle =
                t.rank === 1
                  ? 'bg-amber-400 text-amber-950 border-amber-300'
                  : t.rank === 2
                    ? 'bg-slate-200 text-slate-900 border-slate-300'
                    : 'bg-orange-200 text-orange-950 border-orange-300';
              return (
                <div
                  key={t.uid}
                  className="bg-white rounded-xl border border-gray-200 p-4 shadow-2xs flex flex-col justify-between gap-3"
                >
                  <div className="flex items-start gap-3">
                    <div className="relative shrink-0">
                      {photo ? (
                        <img
                          src={photo}
                          alt={t.name}
                          referrerPolicy="no-referrer"
                          onError={() => setBrokenPhotos((p) => ({ ...p, [t.uid]: true }))}
                          className="w-12 h-12 rounded-xl object-cover object-top border border-gray-200"
                        />
                      ) : (
                        <div className="w-12 h-12 rounded-xl bg-blue-50 text-blue-700 font-bold text-base flex items-center justify-center border border-blue-100">
                          {t.name.charAt(0).toUpperCase()}
                        </div>
                      )}
                      <span
                        className={`absolute -top-2 -left-2 w-6 h-6 rounded-full text-[11px] font-extrabold flex items-center justify-center border shadow-2xs ${medalStyle}`}
                      >
                        #{t.rank}
                      </span>
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="font-bold text-sm text-gray-900 truncate">{t.name}</div>
                      <div className="text-[11px] text-gray-500 truncate">
                        {t.subjects.join(', ') || 'Guru Mata Pelajaran'}
                      </div>
                      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                        <span className="text-xs font-extrabold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-md">
                          Skor {t.finalScore}/{t.activeMaxPoints} ({t.activeAchievementPercent}%)
                        </span>
                        {t.bookInnovationBonus > 0 && (
                          <span className="text-[10px] font-bold text-violet-800 bg-violet-100 px-2 py-0.5 rounded-md inline-flex items-center gap-1">
                            <BookOpen className="w-3 h-3" /> +{t.bookInnovationBonus} Inovasi Buku
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {t.badges.length > 0 && (
                    <div className="flex flex-wrap gap-1">
                      {t.badges.map((b) => (
                        <span
                          key={b}
                          className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-50 text-amber-900 border border-amber-200"
                        >
                          ★ {b}
                        </span>
                      ))}
                    </div>
                  )}

                  <button
                    type="button"
                    disabled={notifyingKey === `${t.uid}:appreciation`}
                    onClick={() => void handleSendNotification(t, 'appreciation')}
                    className="w-full py-1.5 px-3 rounded-lg bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-800 text-xs font-bold inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    {notifyingKey === `${t.uid}:appreciation` ? 'Mengirim...' : 'Kirim Apresiasi KS'}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      ) : data && data.schoolSummary.evaluatedTeachers > 0 ? (
        <div className="bg-slate-50 rounded-2xl border border-slate-200 p-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-xs text-slate-700">
            <Award className="w-4 h-4 text-slate-400 shrink-0" />
            <span>
              <strong>Podium Top 3 belum terbuka:</strong> Belum ada guru yang mencapai ambang minimal predikat <strong>Baik (≥ 70% dari plafon pilar aktif)</strong> pada {scope === 'month' ? formatMonthId(data.monthYm) : 'Semester Aktif'}. Skor dihitung akumulatif murni agar progres tiap pilar benar-benar objektif.
            </span>
          </div>
        </div>
      ) : null}

      {/* Full Teacher Ranking Table */}
      <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
        <div className="p-5 border-b border-gray-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-sm">
            <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nama guru atau mata pelajaran..."
              className="w-full pl-9 pr-3 py-2 text-xs border border-gray-300 rounded-lg outline-none focus:border-blue-500"
            />
          </div>
          <select
            value={gradeFilter}
            onChange={(e) => setGradeFilter(e.target.value as any)}
            className="border border-gray-300 rounded-lg px-3 py-2 text-xs font-semibold bg-white"
          >
            <option value="ALL">Semua Predikat</option>
            <option value="ISTIMEWA">Istimewa (≥ 90)</option>
            <option value="SANGAT_BAIK">Sangat Baik (80–89)</option>
            <option value="BAIK">Baik (70–79)</option>
            <option value="PERLU_PEMBINAAN">Perlu Pembinaan (&lt; 70)</option>
            <option value="BELUM_ADA_DATA">Belum Ada Data</option>
          </select>
        </div>

        {loading && !data ? (
          <div className="py-12 text-center text-sm text-gray-500">Menghitung indeks kinerja guru...</div>
        ) : filteredTeachers.length === 0 ? (
          <div className="py-12 text-center text-sm text-gray-500">
            Tidak ada data guru yang cocok dengan filter.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-gray-200 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  <th className="py-3 px-4 w-12 text-center">Rank</th>
                  <th className="py-3 px-4">Guru &amp; Mapel</th>
                  <th className="py-3 px-2 text-center">SOP KBM<br />(25%)</th>
                  <th className="py-3 px-2 text-center">Perangkat<br />(20%)</th>
                  <th className="py-3 px-2 text-center">LMS/Nilai<br />(20%)</th>
                  <th className="py-3 px-2 text-center">Refleksi<br />(15%)</th>
                  <th className="py-3 px-2 text-center">Supervisi<br />(10%)</th>
                  <th className="py-3 px-2 text-center">Pembinaan<br />(10%)</th>
                  <th className="py-3 px-3 text-center text-violet-700">+Inovasi<br />Buku</th>
                  <th className="py-3 px-3 text-center">Skor Akhir</th>
                  <th className="py-3 px-4 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 text-xs">
                {filteredTeachers.map((t) => {
                  const isOpen = expandedUid === t.uid;
                  const pMap = Object.fromEntries(t.pillars.map((p) => [p.key, p]));
                  const photo = !brokenPhotos[t.uid] ? safeAvatarSrc(t.photoUrl) : '';
                  const gradeMeta = TEACHER_PERFORMANCE_GRADE_META[t.grade];
                  return (
                    <React.Fragment key={t.uid}>
                      <tr className="hover:bg-slate-50/70 transition-colors">
                        <td className="py-3 px-4 text-center font-extrabold text-slate-700">#{t.rank}</td>
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-2.5">
                            {photo ? (
                              <img
                                src={photo}
                                alt={t.name}
                                loading="lazy"
                                referrerPolicy="no-referrer"
                                onError={() => setBrokenPhotos((p) => ({ ...p, [t.uid]: true }))}
                                className="w-9 h-9 rounded-lg object-cover object-top border border-gray-200 shrink-0"
                              />
                            ) : (
                              <div className="w-9 h-9 rounded-lg bg-blue-50 text-blue-700 font-bold text-xs flex items-center justify-center shrink-0">
                                {t.name.charAt(0).toUpperCase()}
                              </div>
                            )}
                            <div className="min-w-0">
                              <div className="font-bold text-gray-900 truncate max-w-[180px]">{t.name}</div>
                              <div className="text-[11px] text-gray-500 truncate max-w-[180px]">
                                {t.subjects.join(', ') || t.email}
                              </div>
                            </div>
                          </div>
                        </td>
                        {(['sopKbm', 'perangkat', 'lmsEvaluasi', 'refleksiSiswa', 'supervisi', 'pembinaan'] as const).map(
                          (k) => {
                            const p = pMap[k];
                            return (
                              <td key={k} className="py-3 px-2 text-center" title={p?.detail || ''}>
                                {p?.score !== null && p?.score !== undefined ? (
                                  <div className="inline-flex flex-col items-center">
                                    <span
                                      className={`inline-block px-2 py-0.5 rounded-md text-[11px] font-bold font-mono tabular-nums ${scoreChipColor(
                                        p.score
                                      )}`}
                                    >
                                      {p.weightedPoints}/{p.weight}
                                    </span>
                                    <span className="text-[10px] text-slate-400 font-mono tabular-nums mt-0.5">
                                      {p.score}%
                                    </span>
                                  </div>
                                ) : (
                                  <span className="inline-block px-2 py-0.5 rounded-md text-[10px] font-semibold bg-slate-100 text-slate-400">
                                    {p?.control === 'external' ? 'Menunggu' : '-'}
                                  </span>
                                )}
                              </td>
                            );
                          }
                        )}
                        <td className="py-3 px-3 text-center" title={t.bookStats.reason}>
                          {t.bookInnovationBonus > 0 ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-violet-100 text-violet-800 border border-violet-200 text-[11px] font-extrabold">
                              +{t.bookInnovationBonus}
                              <span className="font-normal text-[10px]">({t.bookStats.publishedBooksCount}bk)</span>
                            </span>
                          ) : (
                            <span className="text-slate-400">0</span>
                          )}
                        </td>
                        <td className="py-3 px-3 text-center">
                          <div className="font-extrabold text-sm text-gray-900 font-mono tabular-nums">
                            {t.finalScore !== null ? t.finalScore : '-'}
                            {t.finalScore !== null && (
                              <span className="text-[10px] font-semibold text-gray-400">
                                /{t.activeMaxPoints}
                              </span>
                            )}
                          </div>
                          {t.activeAchievementPercent !== null && t.activeMaxPoints < 100 && (
                            <div
                              className="text-[10px] text-slate-500 font-medium"
                              title={`Menunggu: ${t.pendingExternalPillars.map((x) => `${x.label} (${x.weight})`).join(', ')}`}
                            >
                              {t.activeAchievementPercent}% pilar aktif
                            </div>
                          )}
                          <span
                            className={`inline-block mt-0.5 px-2 py-0.5 rounded-full text-[10px] font-bold border ${gradeMeta.badgeClass}`}
                          >
                            {gradeMeta.label}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => setExpandedUid(isOpen ? null : t.uid)}
                              className="px-2 py-1 rounded-lg border border-gray-200 hover:bg-gray-100 text-gray-700 text-[11px] font-semibold inline-flex items-center gap-1"
                            >
                              Detail {isOpen ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                            </button>
                            <button
                              type="button"
                              disabled={notifyingKey !== null}
                              onClick={() =>
                                void handleSendNotification(
                                  t,
                                  t.grade === 'PERLU_PEMBINAAN' ? 'coaching' : 'appreciation'
                                )
                              }
                              title={
                                t.grade === 'PERLU_PEMBINAAN'
                                  ? 'Kirim Pengingat Pembinaan ke Guru'
                                  : 'Kirim Apresiasi Kinerja ke Guru'
                              }
                              className={`p-1.5 rounded-lg border text-xs ${
                                t.grade === 'PERLU_PEMBINAAN'
                                  ? 'bg-rose-50 hover:bg-rose-100 border-rose-200 text-rose-700'
                                  : 'bg-emerald-50 hover:bg-emerald-100 border-emerald-200 text-emerald-700'
                              }`}
                            >
                              <Bell className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>

                      {isOpen && (
                        <tr className="bg-slate-50/90">
                          <td colSpan={11} className="p-4">
                            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                              <div className="lg:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                {t.pillars.map((p) => (
                                  <div
                                    key={p.key}
                                    className="bg-white rounded-xl border border-gray-200 p-3 space-y-1"
                                  >
                                    <div className="flex items-center justify-between gap-2">
                                      <span className="font-bold text-[11px] text-gray-800">
                                        {p.label} ({p.weight} poin)
                                      </span>
                                      <span className="font-extrabold text-xs text-gray-900 font-mono tabular-nums">
                                        {p.score !== null
                                          ? `${p.weightedPoints}/${p.weight} (${p.score}%)`
                                          : p.control === 'external'
                                            ? 'Menunggu'
                                            : '-'}
                                      </span>
                                    </div>
                                    <div className="w-full h-1.5 rounded-full bg-slate-100 overflow-hidden">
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

                              <div className="space-y-3">
                                <div className="bg-violet-50 border border-violet-200 rounded-xl p-3 space-y-1">
                                  <div className="text-xs font-extrabold text-violet-900 flex items-center gap-1.5">
                                    <BookOpen className="w-3.5 h-3.5" />
                                    Nilai Plus Inovasi Buku (+{t.bookInnovationBonus} / +5)
                                  </div>
                                  <p className="text-[11px] text-violet-800">{t.bookStats.reason}</p>
                                  <p className="text-[10px] text-violet-700/80">
                                    Akumulasi 6 Pilar: <strong>{t.baseScore ?? '-'}</strong> + Bonus:{' '}
                                    <strong>+{t.bookInnovationBonus}</strong> = Skor Aktual:{' '}
                                    <strong>{t.finalScore ?? '-'}</strong> / {t.activeMaxPoints} poin aktif
                                    {t.activeAchievementPercent !== null ? ` (${t.activeAchievementPercent}%)` : ''}
                                  </p>
                                  {t.pendingExternalPillars.length > 0 && (
                                    <p className="text-[10px] text-slate-600">
                                      Belum terbuka:{' '}
                                      {t.pendingExternalPillars
                                        .map((x) => `${x.label} (${x.weight} poin)`)
                                        .join(' • ')}
                                    </p>
                                  )}
                                </div>

                                {t.improvementHints.length > 0 && (
                                  <div className="bg-white border border-gray-200 rounded-xl p-3 space-y-1.5">
                                    <div className="text-[11px] font-bold text-gray-800">
                                      Catatan Pembinaan / Tindak Lanjut:
                                    </div>
                                    <ul className="list-disc pl-4 space-y-1 text-[11px] text-gray-600">
                                      {t.improvementHints.map((h, i) => (
                                        <li key={i}>{h}</li>
                                      ))}
                                    </ul>
                                  </div>
                                )}
                              </div>
                            </div>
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
    </div>
  );
}
