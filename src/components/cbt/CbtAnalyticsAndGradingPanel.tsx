import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Award,
  BarChart3,
  CheckCircle2,
  Download,
  FileCheck2,
  GitBranch,
  Printer,
  RefreshCw,
  Scale,
  Search,
  Sparkles,
  UploadCloud,
  X,
} from 'lucide-react';
import { useTenant } from '../../foundation/tenant/TenantContext';
import { useVirtualMode } from '../../contexts/VirtualModeContext';
import ScienceRichText from '../shared/ScienceRichText';
import OfficialSchoolLetterhead from '../common/OfficialSchoolLetterhead';
import { loadSchoolLetterhead } from '../../domains/legal/legalDocumentService';
import type { SchoolLetterheadInfo } from '../../domains/legal/legalDocumentTypes';
import { exportToCSV } from '../../lib/exportUtils';
import {
  CBT_CURATION_STATUS_META,
  CBT_DIFFICULTY_LEVEL_META,
  CBT_QUESTION_TYPE_META,
  type CbtAnswerKey,
  type CbtDifficultyLevel,
  type CbtQuestionContent,
} from '../../domains/cbt/cbtTypes';
import type {
  CbtItemPsychometricRow,
  CbtSessionPsychometricsReport,
} from '../../domains/cbt/cbtPsychometricsUtils';

interface AnalyticsSessionOption {
  id: string;
  title: string;
  subject: string;
  examDate: string;
  startTime: string;
  endTime: string;
  status: string;
  academicYear: string;
  semester: string;
  submittedCount: number;
  totalAttempts: number;
}

interface EssayQueueGroup {
  questionId: string;
  itemCode: string;
  subject: string;
  tpText: string | null;
  questionText: string;
  stimulusText: string | null;
  defaultWeight: number;
  essaySampleAnswer: string;
  essayRubric: string;
  ungradedCount: number;
  submissions: Array<{
    attemptId: string;
    studentUid: string;
    studentName: string;
    className: string;
    participantNumber: string;
    packageCode: string;
    essayAnswer: string;
    maxWeight: number;
    pointsEarned: number | null;
  }>;
}

interface AiCurateResult {
  questionId: string;
  itemCode: string;
  currentVersion: number;
  subject: string;
  phase: string;
  classLevel: string;
  tpId: string | null;
  tpText: string | null;
  questionType: string;
  cognitiveLevel: string;
  defaultWeight: number;
  diagnosis: string;
  suspectedKeyError: boolean;
  recommendedDifficultyLevel: CbtDifficultyLevel;
  improvementSummary: string[];
  revisedContent: CbtQuestionContent;
  revisedAnswerKey: CbtAnswerKey;
}

export default function CbtAnalyticsAndGradingPanel() {
  const { activeTenant } = useTenant();
  const { isVirtualMode } = useVirtualMode();
  const tenantId = activeTenant?.id || '';

  const [sessions, setSessions] = useState<AnalyticsSessionOption[]>([]);
  const [selectedSessionId, setSelectedSessionId] = useState('');
  const [kktp, setKktp] = useState(75);
  const [loadingSessions, setLoadingSessions] = useState(true);
  const [loadingSummary, setLoadingSummary] = useState(false);

  const [activeSubTab, setActiveSubTab] = useState<'scores' | 'essays' | 'psychometrics' | 'print'>('scores');
  const [sessionMeta, setSessionMeta] = useState<AnalyticsSessionOption | null>(null);
  const [report, setReport] = useState<CbtSessionPsychometricsReport | null>(null);
  const [essayQueue, setEssayQueue] = useState<EssayQueueGroup[]>([]);
  const [letterhead, setLetterhead] = useState<SchoolLetterheadInfo | null>(null);

  // Scoreboard filters & E-Raport sync
  const [scoreClassFilter, setScoreClassFilter] = useState('');
  const [scoreSearch, setScoreSearch] = useState('');
  const [raportAssessType, setRaportAssessType] = useState<'STS' | 'SAS' | 'Sumatif' | 'Ujian Sekolah'>('STS');
  const [syncingRaport, setSyncingRaport] = useState(false);

  // Essay grading drafts
  const [essayDraftScores, setEssayDraftScores] = useState<Record<string, string>>({});
  const [essayAiHints, setEssayAiHints] = useState<Record<string, string>>({});
  const [essayBusyKey, setEssayBusyKey] = useState<string | null>(null);
  const [savingEssays, setSavingEssays] = useState(false);

  // Layer 1 badges & Layer 2 AI Curator
  const [applyingBadges, setApplyingBadges] = useState(false);
  const [curatingQId, setCuratingQId] = useState<string | null>(null);
  const [curationModal, setCurationModal] = useState<AiCurateResult | null>(null);
  const [applyingV2, setApplyingV2] = useState(false);

  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    if (!tenantId) return;
    void loadSchoolLetterhead(tenantId).then((lh) => setLetterhead(lh)).catch(() => {});
  }, [tenantId]);

  const loadSessions = useCallback(async () => {
    if (isVirtualMode) {
      setLoadingSessions(false);
      return;
    }
    setLoadingSessions(true);
    try {
      const qs = tenantId ? `?tenantId=${encodeURIComponent(tenantId)}` : '';
      const res = await fetch(`/api/cbt/analytics/sessions${qs}`, { credentials: 'include' });
      const json = await res.json().catch(() => null);
      if (res.ok && json?.success) {
        const list: AnalyticsSessionOption[] = json.sessions || [];
        setSessions(list);
        if (!selectedSessionId && list.length > 0) {
          const withSub = list.find((s) => s.submittedCount > 0) || list[0];
          setSelectedSessionId(withSub.id);
        }
      } else if (res.status === 404) {
        setFeedback({
          type: 'err',
          text: 'Endpoint Analitik CBT (/api/cbt/analytics) belum aktif pada server yang sedang berjalan. Silakan restart terminal server (tekan Ctrl+C lalu jalankan npm run dev lagi), kemudian refresh halaman ini.',
        });
      } else if (json?.error) {
        setFeedback({ type: 'err', text: json.error });
      }
    } finally {
      setLoadingSessions(false);
    }
  }, [isVirtualMode, tenantId, selectedSessionId]);

  const loadSummary = useCallback(async () => {
    if (!selectedSessionId || isVirtualMode) return;
    setLoadingSummary(true);
    setFeedback(null);
    try {
      const qs = new URLSearchParams();
      if (tenantId) qs.set('tenantId', tenantId);
      qs.set('kktp', String(kktp));
      const res = await fetch(
        `/api/cbt/analytics/sessions/${encodeURIComponent(selectedSessionId)}/summary?${qs.toString()}`,
        { credentials: 'include' }
      );
      const json = await res.json().catch(() => null);
      if (res.ok && json?.success) {
        setSessionMeta(json.session || null);
        setReport(json.report || null);
        setEssayQueue(json.essayQueue || []);
        const initScores: Record<string, string> = {};
        for (const grp of (json.essayQueue || []) as EssayQueueGroup[]) {
          for (const sub of grp.submissions) {
            const k = `${sub.attemptId}::${grp.questionId}`;
            initScores[k] = sub.pointsEarned !== null ? String(sub.pointsEarned) : '';
          }
        }
        setEssayDraftScores(initScores);
      } else if (json?.error) {
        setFeedback({ type: 'err', text: json.error });
      }
    } catch {
      setFeedback({ type: 'err', text: 'Gagal memuat analisis hasil ujian CBT.' });
    } finally {
      setLoadingSummary(false);
    }
  }, [selectedSessionId, tenantId, kktp, isVirtualMode]);

  useEffect(() => {
    void loadSessions();
  }, [loadSessions]);

  useEffect(() => {
    if (selectedSessionId) void loadSummary();
  }, [selectedSessionId, loadSummary]);

  const availableClasses = useMemo(() => {
    const set = new Set<string>();
    for (const r of report?.unifiedScoreboard || []) {
      if (r.className) set.add(r.className);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'id'));
  }, [report]);

  const filteredScoreboard = useMemo(() => {
    const q = scoreSearch.trim().toLowerCase();
    return (report?.unifiedScoreboard || []).filter((r) => {
      if (scoreClassFilter && r.className !== scoreClassFilter) return false;
      if (q && !`${r.studentName} ${r.participantNumber} ${r.className}`.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [report, scoreClassFilter, scoreSearch]);

  const handleSyncToRaport = async () => {
    if (!selectedSessionId) return;
    if (
      report &&
      report.overallStats.pendingEssayCount > 0 &&
      !window.confirm(
        `Masih ada ${report.overallStats.pendingEssayCount} jawaban Esai yang belum dikoreksi. Tetap tarik nilai sementara ke Buku Nilai & E-Raport sekarang?`
      )
    ) {
      return;
    }
    setSyncingRaport(true);
    setFeedback(null);
    try {
      const res = await fetch(
        `/api/cbt/analytics/sessions/${encodeURIComponent(selectedSessionId)}/sync-raport`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({
            tenantId,
            assessmentType: raportAssessType,
            kktp,
          }),
        }
      );
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        throw new Error(json?.error || 'Gagal menyinkronkan nilai ke E-Raport.');
      }
      setFeedback({ type: 'ok', text: json.message });
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Gagal sinkronisasi E-Raport.' });
    } finally {
      setSyncingRaport(false);
    }
  };

  const handleExportScoresCsv = () => {
    if (!filteredScoreboard.length) return;
    exportToCSV(
      filteredScoreboard.map((r, idx) => ({
        Peringkat: idx + 1,
        No_Peserta: r.participantNumber,
        Nama_Siswa: r.studentName,
        Kelas: r.className,
        Paket: r.packageCode,
        Terjawab: `${r.answeredCount}/${r.totalQuestions}`,
        Nilai_Akhir: r.finalScore,
        Status_KKTP: r.passedKktp ? 'Tuntas' : 'Remedial',
        Pelanggaran: r.tabViolations,
        TP_Tertinggi: r.highestTp ? `${r.highestTp.tpText} (${r.highestTp.percentage}%)` : '-',
        TP_Terendah: r.lowestTp ? `${r.lowestTp.tpText} (${r.lowestTp.percentage}%)` : '-',
      })),
      `Nilai_CBT_${(sessionMeta?.title || 'Ujian').replace(/[^a-zA-Z0-9_-]/g, '_')}`
    );
  };

  const handleSaveEssayGroup = async (grp: EssayQueueGroup) => {
    const payloadGrades = grp.submissions
      .map((sub) => {
        const key = `${sub.attemptId}::${grp.questionId}`;
        const raw = essayDraftScores[key];
        if (raw === undefined || raw === '') return null;
        return {
          attemptId: sub.attemptId,
          questionId: grp.questionId,
          maxWeight: sub.maxWeight,
          pointsEarned: Number(raw),
        };
      })
      .filter(Boolean);

    if (payloadGrades.length === 0) {
      setFeedback({ type: 'err', text: 'Isi minimal 1 skor esai terlebih dahulu.' });
      return;
    }

    setSavingEssays(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/cbt/analytics/answers/grade-essay', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ tenantId, grades: payloadGrades }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        throw new Error(json?.error || 'Gagal menyimpan skor esai.');
      }
      setFeedback({
        type: 'ok',
        text: `${json.gradedCount} jawaban esai tersimpan & nilai akhir ${json.recomputedAttempts} siswa otomatis dihitung ulang!`,
      });
      await loadSummary();
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Gagal menyimpan skor esai.' });
    } finally {
      setSavingEssays(false);
    }
  };

  const handleAiEssayAssist = async (grp: EssayQueueGroup, sub: EssayQueueGroup['submissions'][number]) => {
    const key = `${sub.attemptId}::${grp.questionId}`;
    setEssayBusyKey(key);
    try {
      const res = await fetch('/api/cbt/analytics/ai-essay-assist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          tenantId,
          questionId: grp.questionId,
          studentAnswer: sub.essayAnswer,
          maxWeight: sub.maxWeight,
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        throw new Error(json?.error || 'Gagal memanggil AI saran skor esai.');
      }
      setEssayDraftScores((prev) => ({ ...prev, [key]: String(json.suggestedScore) }));
      setEssayAiHints((prev) => ({ ...prev, [key]: json.rationale }));
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Gagal memanggil AI saran esai.' });
    } finally {
      setEssayBusyKey(null);
    }
  };

  const handleApplyQualityBadges = async () => {
    if (!selectedSessionId) return;
    setApplyingBadges(true);
    setFeedback(null);
    try {
      const res = await fetch(
        `/api/cbt/analytics/sessions/${encodeURIComponent(selectedSessionId)}/apply-quality-badges`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({ tenantId }),
        }
      );
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        throw new Error(json?.error || 'Gagal memperbarui lencana mutu.');
      }
      setFeedback({
        type: 'ok',
        text: `Lencana mutu Lapis 1 (Soal Emas / Perlu Revisi / Gugur) berhasil diterapkan ke ${json.updatedCount} butir di Bank Soal Hidup!`,
      });
      await loadSummary();
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Gagal menerapkan lencana mutu.' });
    } finally {
      setApplyingBadges(false);
    }
  };

  const handleRunAiCuratorLayer2 = async (item: CbtItemPsychometricRow) => {
    setCuratingQId(item.questionId);
    setFeedback(null);
    try {
      const res = await fetch('/api/cbt/analytics/ai-curate-item', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          tenantId,
          questionId: item.questionId,
          psychometricSummary: {
            attemptCount: item.attemptCount,
            difficultyP: item.difficultyP,
            empiricalDifficulty: item.empiricalDifficulty,
            teacherDifficulty: item.teacherDifficulty,
            discriminationD: item.discriminationD,
            discriminationClass: item.discriminationClass,
            recommendedBadge: item.recommendedBadge,
            distractorStats: item.distractorStats,
          },
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success || !json?.curation) {
        throw new Error(json?.error || 'Gagal menjalankan Kurator AI Lapis 2.');
      }
      setCurationModal(json.curation as AiCurateResult);
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Gagal memanggil Kurator AI.' });
    } finally {
      setCuratingQId(null);
    }
  };

  const handleApplyAiRevisionAsV2 = async () => {
    if (!curationModal) return;
    setApplyingV2(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/cbt/bank/questions/save', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          id: curationModal.questionId,
          tenantId,
          subject: curationModal.subject,
          phase: curationModal.phase,
          classLevel: curationModal.classLevel,
          tpId: curationModal.tpId,
          tpText: curationModal.tpText || `${curationModal.subject} — Revisi Kurator AI`,
          questionType: curationModal.questionType,
          cognitiveLevel: curationModal.cognitiveLevel,
          difficultyLevel: curationModal.recommendedDifficultyLevel,
          defaultWeight: curationModal.defaultWeight,
          curationStatus: 'SIAP_UJI',
          content: curationModal.revisedContent,
          answerKey: curationModal.revisedAnswerKey,
          createNewVersion: true,
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        throw new Error(json?.error || 'Gagal menyimpan versi revisi v+1.');
      }
      setFeedback({
        type: 'ok',
        text: `Revisi Kurator AI tersimpan sebagai ${json.question.itemCode} versi v${json.question.version}! Arsip v${curationModal.currentVersion} tetap utuh.`,
      });
      setCurationModal(null);
      await loadSummary();
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Gagal menerapkan revisi v2.' });
    } finally {
      setApplyingV2(false);
    }
  };

  const totalPendingEssays = report?.overallStats.pendingEssayCount || 0;

  return (
    <div className="space-y-5">
      {isVirtualMode && (
        <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-center gap-2 print:hidden">
          <AlertCircle className="w-4 h-4 shrink-0 text-amber-600" />
          <span>Evaluasi Psikometri &amp; Penilaian CBT membaca data ujian nyata dari MySQL Live.</span>
        </div>
      )}

      {/* Top Session Picker & Controls (Hidden on Print) */}
      <div className="bg-white rounded-2xl border border-neutral-900/[0.08] p-4 space-y-3 shadow-[0_1px_2px_rgba(0,0,0,0.04)] print:hidden">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-3">
          <div className="flex-1 min-w-0">
            <label className="block text-xs font-medium text-neutral-600 mb-1.5">
              Pilih sesi ujian CBT untuk evaluasi, psikometri, dan E-Raport
            </label>
            <select
              value={selectedSessionId}
              onChange={(e) => setSelectedSessionId(e.target.value)}
              disabled={loadingSessions}
              className="w-full border border-neutral-300 rounded-lg px-3 py-2 text-xs sm:text-sm font-medium bg-white text-neutral-900 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
            >
              <option value="">
                {loadingSessions ? 'Memuat daftar sesi...' : `-- Pilih sesi ujian CBT (${sessions.length}) --`}
              </option>
              {sessions.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.title} · {s.examDate} ({s.submittedCount} kumpul · {s.status})
                </option>
              ))}
            </select>
          </div>
          <div className="flex items-center gap-2">
            <div>
              <label className="block text-xs font-medium text-neutral-600 mb-1.5">KKTP / KKM</label>
              <input
                type="number"
                min={0}
                max={100}
                value={kktp}
                onChange={(e) => setKktp(Math.max(0, Math.min(100, Number(e.target.value) || 75)))}
                className="w-20 border border-neutral-300 rounded-lg px-2.5 py-2 text-xs sm:text-sm font-mono tabular-nums font-medium text-center focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
            </div>
            <button
              type="button"
              onClick={() => void loadSummary()}
              className="self-end p-2.5 rounded-lg border border-neutral-300 bg-white hover:bg-neutral-50 text-neutral-600 transition-colors duration-150"
              title="Hitung ulang analisis"
              aria-label="Hitung ulang analisis"
            >
              <RefreshCw className={`w-4 h-4 ${loadingSummary ? 'animate-spin' : ''}`} strokeWidth={1.5} />
            </button>
          </div>
        </div>

        {/* 4 Sub-Tabs */}
        <div className="flex flex-wrap gap-1 pt-2.5 border-t border-neutral-900/[0.06]">
          {[
            { id: 'scores', icon: <Award className="w-4 h-4" strokeWidth={1.5} />, label: `Daftar nilai & E-Raport (${report?.overallStats.submittedCount ?? 0})` },
            { id: 'essays', icon: <FileCheck2 className="w-4 h-4" strokeWidth={1.5} />, label: `Koreksi esai cepat${totalPendingEssays > 0 ? ` (${totalPendingEssays} baru)` : ''}` },
            { id: 'psychometrics', icon: <BarChart3 className="w-4 h-4" strokeWidth={1.5} />, label: 'Psikometri Lapis 1 & Kurator AI' },
            { id: 'print', icon: <Printer className="w-4 h-4" strokeWidth={1.5} />, label: 'Cetak laporan analisis butir' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveSubTab(t.id as any)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition-colors duration-150 ${
                activeSubTab === t.id
                  ? 'bg-neutral-900 text-white'
                  : 'bg-neutral-100 text-neutral-700 hover:bg-neutral-200/70'
              }`}
            >
              {t.icon}
              <span>{t.label}</span>
            </button>
          ))}
        </div>
      </div>

      {feedback && (
        <div
          className={`p-3.5 rounded-xl border text-xs font-medium flex items-start justify-between gap-2 print:hidden ${
            feedback.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200/80 text-emerald-900'
              : 'bg-red-50 border-red-200/80 text-red-900'
          }`}
        >
          <div className="flex items-start gap-2">
            {feedback.type === 'ok' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-700" strokeWidth={1.5} />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-700" strokeWidth={1.5} />
            )}
            <span>{feedback.text}</span>
          </div>
          <button type="button" onClick={() => setFeedback(null)} aria-label="Tutup pesan">
            <X className="w-4 h-4" strokeWidth={1.5} />
          </button>
        </div>
      )}

      {/* KPI Summary Strip */}
      {report && (
        <div className="grid grid-cols-2 md:grid-cols-5 gap-3 print:hidden">
          <div className="bg-white rounded-xl border border-neutral-900/[0.08] p-3.5">
            <div className="text-xs font-medium text-neutral-500">Peserta terkumpul</div>
            <div className="font-mono tabular-nums text-2xl font-medium text-neutral-900 mt-1">
              {report.overallStats.submittedCount}
            </div>
          </div>
          <div className="bg-white rounded-xl border border-neutral-900/[0.08] p-3.5">
            <div className="text-xs font-medium text-neutral-500">Rata-rata / median</div>
            <div className="font-mono tabular-nums text-2xl font-medium text-blue-700 mt-1">
              {report.overallStats.avgScore}{' '}
              <span className="text-xs font-normal text-neutral-400">/ {report.overallStats.medianScore}</span>
            </div>
          </div>
          <div className="bg-white rounded-xl border border-neutral-900/[0.08] p-3.5">
            <div className="text-xs font-medium text-neutral-500">Tuntas (≥ {kktp})</div>
            <div className="font-mono tabular-nums text-2xl font-medium text-emerald-700 mt-1">
              {report.overallStats.passRate}%{' '}
              <span className="text-xs font-normal text-neutral-500">({report.overallStats.passCount})</span>
            </div>
          </div>
          <div className="bg-white rounded-xl border border-neutral-900/[0.08] p-3.5">
            <div className="text-xs font-medium text-neutral-500">Esai belum dinilai</div>
            <div className="font-mono tabular-nums text-2xl font-medium text-amber-700 mt-1">
              {report.overallStats.pendingEssayCount}
            </div>
          </div>
          <div
            className={`rounded-xl border p-3.5 ${
              report.packageFairness.status === 'UNBALANCED_WARNING'
                ? 'bg-red-50 border-red-300'
                : 'bg-white border-neutral-900/[0.08]'
            }`}
          >
            <div className="text-xs font-medium text-neutral-500 flex items-center justify-between">
              <span>Keadilan paket</span>
              <Scale className="w-3.5 h-3.5 text-neutral-400" strokeWidth={1.5} />
            </div>
            <div className="font-mono tabular-nums text-sm font-semibold text-neutral-900 mt-1.5">
              {report.packageFairness.status === 'SINGLE_PACKAGE'
                ? 'Paket tunggal'
                : report.packageFairness.status === 'FAIR'
                  ? `Adil (Δ ${report.packageFairness.maxMeanGap})`
                  : `Jomplang (Δ ${report.packageFairness.maxMeanGap})`}
            </div>
          </div>
        </div>
      )}

      {!selectedSessionId ? (
        <div className="bg-white rounded-2xl border border-dashed border-neutral-300 p-10 text-center text-xs text-neutral-500">
          Pilih salah satu sesi ujian CBT di atas untuk melihat daftar nilai, koreksi esai, psikometri butir soal, dan sinkronisasi E-Raport.
        </div>
      ) : loadingSummary && !report ? (
        <div className="bg-white rounded-2xl border border-neutral-900/[0.08] p-10 text-center text-xs text-neutral-500">
          Menghitung psikometri Lapis 1 (Indeks Kesukaran P, Daya Pembeda D, dan Pengecoh)...
        </div>
      ) : report ? (
        <>
          {/* =================================================================
              TAB 1: UNIFIED SCOREBOARD (PAKET A/B/C) + 1-CLICK E-RAPORT SYNC
             ================================================================= */}
          {activeSubTab === 'scores' && (
            <div className="bg-white rounded-2xl border border-neutral-900/[0.08] overflow-hidden shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
              <div className="p-4 border-b border-neutral-900/[0.06] bg-neutral-50/70 flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex flex-wrap items-center gap-2 flex-1">
                  <div className="relative min-w-[180px]">
                    <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" strokeWidth={1.5} />
                    <input
                      type="text"
                      value={scoreSearch}
                      onChange={(e) => setScoreSearch(e.target.value)}
                      placeholder="Cari nama atau nomor peserta"
                      className="pl-8 pr-3 py-1.5 rounded-lg border border-neutral-300 text-xs bg-white focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                    />
                  </div>
                  <select
                    value={scoreClassFilter}
                    onChange={(e) => setScoreClassFilter(e.target.value)}
                    className="border border-neutral-300 rounded-lg px-3 py-1.5 text-xs bg-white font-medium text-neutral-800"
                  >
                    <option value="">Semua kelas ({availableClasses.length})</option>
                    {availableClasses.map((c) => (
                      <option key={c} value={c}>Kelas {c}</option>
                    ))}
                  </select>
                </div>

                {/* 1-Click E-Raport Sync & CSV Export */}
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={raportAssessType}
                    onChange={(e) => setRaportAssessType(e.target.value as any)}
                    className="border border-neutral-300 rounded-lg px-2.5 py-1.5 text-xs font-medium bg-white text-neutral-800"
                    title="Jenis Asesmen pada Buku Nilai & E-Raport"
                  >
                    <option value="STS">Jenis: STS (Tengah Semester)</option>
                    <option value="SAS">Jenis: SAS (Akhir Semester)</option>
                    <option value="Sumatif">Jenis: Sumatif Lingkup Materi</option>
                    <option value="Ujian Sekolah">Jenis: Ujian Sekolah</option>
                  </select>
                  <button
                    type="button"
                    disabled={syncingRaport || report.unifiedScoreboard.length === 0}
                    onClick={() => void handleSyncToRaport()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white text-xs font-medium transition-colors duration-150"
                  >
                    <UploadCloud className="w-4 h-4" strokeWidth={1.5} />
                    {syncingRaport ? 'Menyinkronkan...' : 'Tarik ke Buku Nilai & E-Raport'}
                  </button>
                  <button
                    type="button"
                    disabled={filteredScoreboard.length === 0}
                    onClick={handleExportScoresCsv}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white border border-neutral-300 hover:bg-neutral-50 text-xs font-medium text-neutral-700 transition-colors duration-150"
                  >
                    <Download className="w-3.5 h-3.5 text-neutral-500" strokeWidth={1.5} />
                    CSV
                  </button>
                </div>
              </div>

              {filteredScoreboard.length === 0 ? (
                <div className="p-10 text-center text-xs text-gray-500">
                  Belum ada peserta yang mengumpulkan ujian pada sesi ini.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-50 border-b border-gray-200 text-slate-600">
                      <tr>
                        <th className="p-3 w-10 text-center">#</th>
                        <th className="p-3">Peserta</th>
                        <th className="p-3 text-center">Kelas</th>
                        <th className="p-3 text-center">Paket</th>
                        <th className="p-3 text-center">Terjawab</th>
                        <th className="p-3">Capaian TP (Untuk E-Raport)</th>
                        <th className="p-3 text-center">Nilai (0–100)</th>
                        <th className="p-3 text-center">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {filteredScoreboard.map((r, idx) => (
                        <tr key={r.attemptId} className="hover:bg-slate-50/60">
                          <td className="p-3 text-center font-bold text-gray-400">{idx + 1}</td>
                          <td className="p-3">
                            <div className="font-extrabold text-gray-900 uppercase">{r.studentName}</div>
                            <div className="text-[11px] font-mono text-gray-500">{r.participantNumber || '-'}</div>
                          </td>
                          <td className="p-3 text-center font-semibold">{r.className}</td>
                          <td className="p-3 text-center">
                            <span className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-800 border border-indigo-200 font-black">
                              {r.packageCode}
                            </span>
                          </td>
                          <td className="p-3 text-center font-mono">
                            {r.answeredCount}/{r.totalQuestions}
                            {r.pendingEssayCount > 0 && (
                              <div className="text-[10px] font-sans font-bold text-amber-700">
                                {r.pendingEssayCount} esai tunggu
                              </div>
                            )}
                          </td>
                          <td className="p-3 max-w-xs space-y-1">
                            {r.highestTp ? (
                              <>
                                <div className="text-[11px] text-emerald-800 truncate" title={r.highestTp.tpText}>
                                  <strong>Kuat:</strong> {r.highestTp.tpText} ({r.highestTp.percentage}%)
                                </div>
                                {r.lowestTp && r.lowestTp.tpText !== r.highestTp.tpText && (
                                  <div className="text-[11px] text-amber-800 truncate" title={r.lowestTp.tpText}>
                                    <strong>Perlu Penguatan:</strong> {r.lowestTp.tpText} ({r.lowestTp.percentage}%)
                                  </div>
                                )}
                              </>
                            ) : (
                              <span className="text-[11px] text-gray-400 italic">Belum ada tautan TP</span>
                            )}
                          </td>
                          <td className="p-3 text-center font-mono text-base font-black text-slate-900">
                            {r.finalScore.toFixed(1)}
                          </td>
                          <td className="p-3 text-center">
                            <span
                              className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${
                                r.passedKktp
                                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                  : 'bg-rose-50 text-rose-700 border-rose-200'
                              }`}
                            >
                              {r.passedKktp ? 'Tuntas' : 'Remedial'}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* =================================================================
              TAB 2: FAST ESSAY GRADING (GROUPED PER QUESTION + AI RUBRIC ASSIST)
             ================================================================= */}
          {activeSubTab === 'essays' && (
            <div className="space-y-4">
              {essayQueue.length === 0 ? (
                <div className="bg-white rounded-2xl border border-dashed border-gray-300 p-10 text-center text-xs text-gray-500">
                  Sesi ujian ini tidak memuat butir soal Esai/Uraian — seluruh soal objektif (PG, PGK, Benar/Salah, Menjodohkan, Isian) sudah dikoreksi otomatis 100% oleh server!
                </div>
              ) : (
                essayQueue.map((grp, gIdx) => (
                  <div key={grp.questionId} className="bg-white rounded-2xl border border-gray-200 overflow-hidden shadow-xs">
                    <div className="p-4 bg-rose-50/50 border-b border-rose-100 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="px-2.5 py-0.5 rounded-lg bg-rose-600 text-white text-xs font-black">
                            ESAI #{gIdx + 1} • {grp.itemCode}
                          </span>
                          <span className="text-xs font-bold text-slate-700">
                            Bobot Maks: {grp.defaultWeight} poin • {grp.ungradedCount} belum dinilai
                          </span>
                        </div>
                        <button
                          type="button"
                          disabled={savingEssays}
                          onClick={() => void handleSaveEssayGroup(grp)}
                          className="px-4 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold shadow-xs"
                        >
                          {savingEssays ? 'Menyimpan...' : 'Simpan Semua Nilai Esai Ini'}
                        </button>
                      </div>
                      <div className="text-sm font-semibold text-gray-900">
                        <ScienceRichText text={grp.questionText} />
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-[11px]">
                        <div className="p-2.5 rounded-xl bg-white border border-rose-200 text-slate-700">
                          <strong className="text-rose-800">Contoh Jawaban Ideal:</strong> {grp.essaySampleAnswer || '-'}
                        </div>
                        <div className="p-2.5 rounded-xl bg-white border border-rose-200 text-slate-700">
                          <strong className="text-rose-800">Rubrik Penskoran:</strong> {grp.essayRubric || '-'}
                        </div>
                      </div>
                    </div>

                    <div className="divide-y divide-gray-100">
                      {grp.submissions.length === 0 ? (
                        <div className="p-6 text-center text-xs text-gray-400">Belum ada jawaban siswa untuk soal esai ini.</div>
                      ) : (
                        grp.submissions.map((sub) => {
                          const key = `${sub.attemptId}::${grp.questionId}`;
                          return (
                            <div key={key} className="p-4 flex flex-col md:flex-row md:items-start justify-between gap-4">
                              <div className="flex-1 space-y-1.5">
                                <div className="flex items-center gap-2 text-xs">
                                  <span className="font-extrabold text-gray-900 uppercase">{sub.studentName}</span>
                                  <span className="text-gray-500 font-mono">{sub.participantNumber} • {sub.className}</span>
                                  {sub.pointsEarned !== null ? (
                                    <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold">
                                      Dinilai: {sub.pointsEarned}/{sub.maxWeight}
                                    </span>
                                  ) : (
                                    <span className="px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 text-[10px] font-bold">
                                      Menunggu Koreksi
                                    </span>
                                  )}
                                </div>
                                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-800 whitespace-pre-line">
                                  {sub.essayAnswer || <span className="italic text-slate-400">(Siswa tidak mengisi jawaban)</span>}
                                </div>
                                {essayAiHints[key] && (
                                  <div className="text-[11px] text-indigo-800 bg-indigo-50 border border-indigo-200 rounded-lg px-2.5 py-1.5">
                                    <strong>Saran Rubrik AI:</strong> {essayAiHints[key]}
                                  </div>
                                )}
                              </div>

                              <div className="flex md:flex-col items-center md:items-end gap-2 shrink-0">
                                <div className="flex items-center gap-1.5">
                                  <input
                                    type="number"
                                    step="0.5"
                                    min={0}
                                    max={sub.maxWeight}
                                    value={essayDraftScores[key] ?? ''}
                                    onChange={(e) =>
                                      setEssayDraftScores((prev) => ({ ...prev, [key]: e.target.value }))
                                    }
                                    placeholder={`0–${sub.maxWeight}`}
                                    className="w-24 border-2 border-indigo-300 rounded-xl px-3 py-2 text-sm font-black text-center"
                                  />
                                  <span className="text-xs font-bold text-gray-500">/ {sub.maxWeight}</span>
                                </div>
                                <button
                                  type="button"
                                  disabled={essayBusyKey === key}
                                  onClick={() => void handleAiEssayAssist(grp, sub)}
                                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 text-[11px] font-bold"
                                >
                                  <Sparkles className="w-3.5 h-3.5" />
                                  {essayBusyKey === key ? 'Menilai...' : 'Saran Skor AI'}
                                </button>
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {/* =================================================================
              TAB 3: LAYER 1 CTT PSYCHOMETRICS + LAYER 2 ON-DEMAND AI CURATOR
             ================================================================= */}
          {activeSubTab === 'psychometrics' && (
            <div className="space-y-4">
              {/* Multi-Package Fairness Comparison */}
              {report.packageFairness.packages.length > 0 && (
                <div
                  className={`rounded-2xl border p-4 space-y-2.5 ${
                    report.packageFairness.status === 'UNBALANCED_WARNING'
                      ? 'bg-rose-50/70 border-rose-300'
                      : 'bg-white border-gray-200'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="text-xs font-extrabold text-gray-900 flex items-center gap-1.5 uppercase">
                      <Scale className="w-4 h-4 text-indigo-600" />
                      Uji Keadilan Antar-Paket (Paket A vs B vs C)
                    </h4>
                    <span className="text-xs font-semibold text-gray-600">{report.packageFairness.note}</span>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs border border-gray-200 rounded-xl overflow-hidden bg-white">
                      <thead className="bg-slate-50 text-slate-600">
                        <tr>
                          <th className="p-2 text-left">Paket</th>
                          <th className="p-2 text-center">Peserta</th>
                          <th className="p-2 text-center">Rata-Rata</th>
                          <th className="p-2 text-center">Min – Maks</th>
                          <th className="p-2 text-center">Simpangan Baku (σ)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-100">
                        {report.packageFairness.packages.map((p) => (
                          <tr key={p.packageCode}>
                            <td className="p-2 font-black text-indigo-800">Paket {p.packageCode}</td>
                            <td className="p-2 text-center">{p.participantCount}</td>
                            <td className="p-2 text-center font-mono font-black">{p.avgScore}</td>
                            <td className="p-2 text-center font-mono">
                              {p.minScore} – {p.maxScore}
                            </td>
                            <td className="p-2 text-center font-mono">{p.stdDev}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Per-Item CTT Table + Layer 2 AI Curator Trigger */}
              <div className="bg-white rounded-2xl border border-gray-200 overflow-hidden shadow-xs">
                <div className="p-4 border-b border-gray-100 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h4 className="text-sm font-extrabold text-gray-900">
                      Analisis Butir Soal Lapis 1 (Teori Tes Klasik — 0 Token AI)
                    </h4>
                    <p className="text-[11px] text-gray-500">
                      Membandingkan estimasi kesulitan guru dengan Indeks Kesukaran Empiris (P), Daya Pembeda (D), dan Efektivitas Pengecoh.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={applyingBadges || report.itemAnalytics.length === 0}
                    onClick={() => void handleApplyQualityBadges()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-bold shadow-xs"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    {applyingBadges ? 'Menerapkan...' : 'Terapkan Lencana Mutu ke Bank Soal'}
                  </button>
                </div>

                <div className="divide-y divide-gray-100">
                  {report.itemAnalytics.map((it) => {
                    const badgeMeta = CBT_CURATION_STATUS_META[it.recommendedBadge];
                    const tDiffMeta = CBT_DIFFICULTY_LEVEL_META[it.teacherDifficulty];
                    const eDiffMeta = it.empiricalDifficulty
                      ? CBT_DIFFICULTY_LEVEL_META[it.empiricalDifficulty]
                      : null;

                    return (
                      <div key={it.questionId} className="p-4 space-y-2.5 hover:bg-slate-50/60">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-mono text-xs font-black bg-slate-100 border border-slate-200 px-2 py-0.5 rounded">
                                {it.itemCode} v{it.version}
                              </span>
                              <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${CBT_QUESTION_TYPE_META[it.questionType].badgeClass}`}>
                                {CBT_QUESTION_TYPE_META[it.questionType].shortLabel} • {it.cognitiveLevel}
                              </span>
                              <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${badgeMeta.badgeClass}`}>
                                Rekomendasi: {badgeMeta.label}
                              </span>
                              <span className="text-[10px] text-gray-500 font-semibold">N = {it.attemptCount}</span>
                            </div>
                            <div className="text-xs font-medium text-gray-800 line-clamp-2">
                              <ScienceRichText text={it.questionPreview} />
                            </div>
                          </div>

                          <button
                            type="button"
                            disabled={curatingQId === it.questionId}
                            onClick={() => void handleRunAiCuratorLayer2(it)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-[11px] font-bold shadow-xs shrink-0"
                          >
                            <Sparkles className="w-3.5 h-3.5" />
                            {curatingQId === it.questionId ? 'Menganalisis...' : 'Kurasi AI Lapis 2'}
                          </button>
                        </div>

                        {/* Metric Pills: P, Calibration vs Teacher, D */}
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                          <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                            <div className="text-[10px] font-bold uppercase text-slate-500">Indeks Kesukaran (P)</div>
                            <div className="font-mono font-black text-slate-900 mt-0.5">
                              {it.difficultyP !== null ? it.difficultyP.toFixed(2) : '-'}{' '}
                              {eDiffMeta && (
                                <span className={`ml-1 font-sans text-[10px] px-1.5 py-0.5 rounded border ${eDiffMeta.badgeClass}`}>
                                  Empiris: {eDiffMeta.label}
                                </span>
                              )}
                            </div>
                            <div className="text-[10px] text-slate-500 mt-1">
                              Estimasi Guru: <strong>{tDiffMeta.label}</strong>
                              {it.calibrationVsTeacher === 'MATCH' && ' (✓ Cocok)'}
                              {it.calibrationVsTeacher === 'EASIER_THAN_ESTIMATE' && ' (↓ Lebih Mudah)'}
                              {it.calibrationVsTeacher === 'HARDER_THAN_ESTIMATE' && ' (↑ Lebih Sukar)'}
                            </div>
                          </div>

                          <div
                            className={`p-2.5 rounded-xl border ${
                              it.discriminationClass === 'ANOMALY'
                                ? 'bg-rose-50 border-rose-300'
                                : it.discriminationClass === 'GOOD'
                                  ? 'bg-emerald-50 border-emerald-200'
                                  : 'bg-slate-50 border-slate-200'
                            }`}
                          >
                            <div className="text-[10px] font-bold uppercase text-slate-500">Daya Pembeda (D)</div>
                            <div className="font-mono font-black text-slate-900 mt-0.5">
                              {it.discriminationD !== null ? it.discriminationD.toFixed(2) : '-'}
                              <span className="ml-1.5 font-sans text-[10px] font-bold">
                                ({it.discriminationClass === 'GOOD'
                                  ? 'Baik'
                                  : it.discriminationClass === 'FAIR'
                                    ? 'Cukup'
                                    : it.discriminationClass === 'WEAK'
                                      ? 'Lemah'
                                      : it.discriminationClass === 'ANOMALY'
                                        ? 'ANOMALI!'
                                        : 'Sampel Kecil'})
                              </span>
                            </div>
                            <div className="text-[10px] text-slate-600 mt-1">{it.recommendationNote}</div>
                          </div>

                          <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                            <div className="text-[10px] font-bold uppercase text-slate-500 mb-1">
                              Efektivitas Pengecoh (Opsi)
                            </div>
                            {it.distractorStats.length === 0 ? (
                              <span className="text-[11px] text-slate-400 italic">Non-PG / Belum ada data</span>
                            ) : (
                              <div className="flex flex-wrap gap-1">
                                {it.distractorStats.map((d) => (
                                  <span
                                    key={d.optionId}
                                    className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
                                      d.flag === 'KEY'
                                        ? 'bg-emerald-100 text-emerald-900 border-emerald-300'
                                        : d.flag === 'SUSPICIOUS_UPPER'
                                          ? 'bg-rose-100 text-rose-900 border-rose-300'
                                          : d.flag === 'DEAD_DISTRACTOR'
                                            ? 'bg-amber-100 text-amber-900 border-amber-300'
                                            : 'bg-white text-slate-700 border-slate-200'
                                    }`}
                                    title={`Dipilih ${d.count} siswa (Atas: ${d.upperCount}, Bawah: ${d.lowerCount})`}
                                  >
                                    {d.optionId}{d.isKey ? '★' : ''}: {d.percentage}%
                                    {d.flag === 'DEAD_DISTRACTOR' && ' (Mati)'}
                                    {d.flag === 'SUSPICIOUS_UPPER' && ' (⚠)'}
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* =================================================================
              TAB 4: PRINTABLE ACCREDITATION REPORT WITH SCHOOL LETTERHEAD
             ================================================================= */}
          {activeSubTab === 'print' && (
            <div className="space-y-4">
              <div className="flex justify-end print:hidden">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-extrabold shadow-sm"
                >
                  <Printer className="w-4 h-4" />
                  Cetak / Simpan PDF Laporan Analisis Butir (A4)
                </button>
              </div>

              <div className="bg-white rounded-2xl border border-gray-300 p-6 sm:p-8 space-y-5 shadow-xs print:border-0 print:shadow-none print:p-0">
                {letterhead && <OfficialSchoolLetterhead letterhead={letterhead} />}

                <div className="text-center border-b-2 border-slate-800 pb-3">
                  <h2 className="text-base font-black uppercase tracking-wide text-slate-900">
                    LAPORAN ANALISIS BUTIR SOAL &amp; HASIL ASESMEN CBT
                  </h2>
                  <p className="text-xs text-slate-600 mt-0.5">
                    Bukti Evaluasi Mutu Pembelajaran, Akreditasi Sekolah &amp; Supervisi Akademik
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-x-6 gap-y-1 text-xs border border-slate-200 rounded-xl p-3.5 bg-slate-50/50">
                  <div><strong>Sesi Ujian:</strong> {sessionMeta?.title || '-'}</div>
                  <div><strong>Tanggal / Jam:</strong> {sessionMeta?.examDate || '-'} ({sessionMeta?.startTime}–{sessionMeta?.endTime})</div>
                  <div><strong>Mata Pelajaran:</strong> {sessionMeta?.subject || '-'}</div>
                  <div><strong>TA / Semester:</strong> {sessionMeta?.academicYear || '-'} / {sessionMeta?.semester || '-'}</div>
                  <div><strong>Jumlah Peserta:</strong> {report.overallStats.submittedCount} siswa</div>
                  <div><strong>Rata-Rata / SD (σ):</strong> {report.overallStats.avgScore} / {report.overallStats.stdDev}</div>
                  <div><strong>Nilai Min – Maks:</strong> {report.overallStats.minScore} – {report.overallStats.maxScore}</div>
                  <div><strong>Ketuntasan (KKTP {kktp}):</strong> {report.overallStats.passCount} siswa ({report.overallStats.passRate}%)</div>
                </div>

                {report.packageFairness.packages.length > 1 && (
                  <div className="space-y-1.5">
                    <h4 className="text-xs font-black uppercase text-slate-800">A. Kesetaraan Multi-Paket</h4>
                    <table className="w-full text-[11px] border-collapse border border-slate-300">
                      <thead className="bg-slate-100">
                        <tr>
                          <th className="border border-slate-300 p-1.5 text-left">Paket</th>
                          <th className="border border-slate-300 p-1.5 text-center">Peserta</th>
                          <th className="border border-slate-300 p-1.5 text-center">Rata-Rata</th>
                          <th className="border border-slate-300 p-1.5 text-center">Min – Maks</th>
                          <th className="border border-slate-300 p-1.5 text-center">Simpangan Baku</th>
                        </tr>
                      </thead>
                      <tbody>
                        {report.packageFairness.packages.map((p) => (
                          <tr key={p.packageCode}>
                            <td className="border border-slate-300 p-1.5 font-bold">Paket {p.packageCode}</td>
                            <td className="border border-slate-300 p-1.5 text-center">{p.participantCount}</td>
                            <td className="border border-slate-300 p-1.5 text-center font-mono">{p.avgScore}</td>
                            <td className="border border-slate-300 p-1.5 text-center font-mono">{p.minScore}–{p.maxScore}</td>
                            <td className="border border-slate-300 p-1.5 text-center font-mono">{p.stdDev}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    <p className="text-[11px] text-slate-600 italic">{report.packageFairness.note}</p>
                  </div>
                )}

                <div className="space-y-1.5">
                  <h4 className="text-xs font-black uppercase text-slate-800">
                    {report.packageFairness.packages.length > 1 ? 'B.' : 'A.'} Analisis Psikometri Butir Soal (Teori Tes Klasik)
                  </h4>
                  <table className="w-full text-[11px] border-collapse border border-slate-300">
                    <thead className="bg-slate-100">
                      <tr>
                        <th className="border border-slate-300 p-1.5 text-left">Kode Item</th>
                        <th className="border border-slate-300 p-1.5 text-center">Tipe / Kog.</th>
                        <th className="border border-slate-300 p-1.5 text-center">N</th>
                        <th className="border border-slate-300 p-1.5 text-center">Indeks P (Empiris)</th>
                        <th className="border border-slate-300 p-1.5 text-center">Daya Pembeda D</th>
                        <th className="border border-slate-300 p-1.5 text-center">Pengecoh Mati</th>
                        <th className="border border-slate-300 p-1.5 text-left">Status Mutu &amp; Tindak Lanjut</th>
                      </tr>
                    </thead>
                    <tbody>
                      {report.itemAnalytics.map((it) => (
                        <tr key={it.questionId}>
                          <td className="border border-slate-300 p-1.5 font-mono font-bold">{it.itemCode} v{it.version}</td>
                          <td className="border border-slate-300 p-1.5 text-center">
                            {CBT_QUESTION_TYPE_META[it.questionType].shortLabel} / {it.cognitiveLevel}
                          </td>
                          <td className="border border-slate-300 p-1.5 text-center">{it.attemptCount}</td>
                          <td className="border border-slate-300 p-1.5 text-center font-mono">
                            {it.difficultyP !== null ? it.difficultyP.toFixed(2) : '-'}{' '}
                            ({it.empiricalDifficulty ? CBT_DIFFICULTY_LEVEL_META[it.empiricalDifficulty].label : '-'})
                          </td>
                          <td className="border border-slate-300 p-1.5 text-center font-mono">
                            {it.discriminationD !== null ? it.discriminationD.toFixed(2) : '-'}
                          </td>
                          <td className="border border-slate-300 p-1.5 text-center">{it.deadDistractorCount}</td>
                          <td className="border border-slate-300 p-1.5">
                            <strong>{CBT_CURATION_STATUS_META[it.recommendedBadge].label}:</strong> {it.recommendationNote}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="grid grid-cols-2 gap-8 pt-8 text-xs text-center">
                  <div className="space-y-14">
                    <div>
                      Mengetahui,<br />
                      <strong>Waka Kurikulum / Kepala Sekolah</strong>
                    </div>
                    <div className="border-t border-slate-400 w-52 mx-auto pt-1 font-bold">
                      {letterhead?.principalName || '(........................................)'}
                    </div>
                  </div>
                  <div className="space-y-14">
                    <div>
                      {letterhead?.cityName || 'Malang'}, {new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })}<br />
                      <strong>Guru Mata Pelajaran</strong>
                    </div>
                    <div className="border-t border-slate-400 w-52 mx-auto pt-1 font-bold">
                      (........................................)
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </>
      ) : null}

      {/* =================================================================
          LAYER 2 AI ITEM CURATOR MODAL (DIAGNOSIS + 1-CLICK APPLY AS v2)
         ================================================================= */}
      {curationModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/70 flex items-center justify-center p-4 print:hidden">
          <div className="bg-white rounded-3xl shadow-2xl border border-slate-200 max-w-3xl w-full max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-5 py-4 bg-indigo-950 text-white flex items-center justify-between">
              <div>
                <h3 className="text-base font-black flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-amber-300" />
                  Kurator AI Lapis 2 — {curationModal.itemCode} (v{curationModal.currentVersion} → v{curationModal.currentVersion + 1})
                </h3>
                <p className="text-[11px] text-indigo-200">
                  Keputusan akhir ada di tangan Guru Mapel; arsip versi lama tetap tersimpan utuh.
                </p>
              </div>
              <button type="button" onClick={() => setCurationModal(null)} className="p-1.5 rounded-xl hover:bg-white/10">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-4 text-xs">
              <div className={`p-3.5 rounded-xl border ${curationModal.suspectedKeyError ? 'bg-rose-50 border-rose-300 text-rose-900' : 'bg-indigo-50 border-indigo-200 text-indigo-950'}`}>
                <div className="font-extrabold mb-1 flex items-center gap-1.5">
                  {curationModal.suspectedKeyError && <AlertTriangle className="w-4 h-4 text-rose-600" />}
                  Diagnosis Psikometri:
                </div>
                <p className="leading-relaxed">{curationModal.diagnosis}</p>
              </div>

              {curationModal.improvementSummary.length > 0 && (
                <div className="space-y-1">
                  <div className="font-bold text-gray-800">Perbaikan yang Diusulkan:</div>
                  <ul className="list-disc pl-5 text-gray-700 space-y-0.5">
                    {curationModal.improvementSummary.map((s, i) => (
                      <li key={i}>{s}</li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="p-4 rounded-2xl border border-emerald-200 bg-emerald-50/40 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="font-extrabold text-emerald-900">
                    Pratinjau Usulan Revisi (v{curationModal.currentVersion + 1})
                  </span>
                  <span className={`px-2 py-0.5 rounded-full border text-[10px] font-bold ${CBT_DIFFICULTY_LEVEL_META[curationModal.recommendedDifficultyLevel].badgeClass}`}>
                    Kesulitan Baru: {CBT_DIFFICULTY_LEVEL_META[curationModal.recommendedDifficultyLevel].label}
                  </span>
                </div>
                {curationModal.revisedContent.stimulusText && (
                  <div className="p-2.5 rounded-xl bg-white border border-slate-200">
                    <ScienceRichText text={curationModal.revisedContent.stimulusText} />
                  </div>
                )}
                <div className="text-sm font-semibold text-gray-900">
                  <ScienceRichText text={curationModal.revisedContent.questionText} />
                </div>
                {curationModal.revisedContent.options && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                    {curationModal.revisedContent.options.map((o) => {
                      const isKey =
                        curationModal.questionType === 'pg'
                          ? curationModal.revisedAnswerKey.correctOptionId === o.id
                          : (curationModal.revisedAnswerKey.correctOptionIds || []).includes(o.id);
                      return (
                        <div
                          key={o.id}
                          className={`px-2.5 py-1.5 rounded-lg border flex items-start gap-1.5 ${
                            isKey ? 'bg-emerald-100 border-emerald-400 font-bold text-emerald-950' : 'bg-white border-gray-200'
                          }`}
                        >
                          <span>{o.id}.</span>
                          <ScienceRichText text={o.text} />
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCurationModal(null)}
                className="px-4 py-2 rounded-xl border border-gray-300 bg-white text-xs font-bold text-gray-700"
              >
                Tutup
              </button>
              <button
                type="button"
                disabled={applyingV2}
                onClick={() => void handleApplyAiRevisionAsV2()}
                className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-extrabold shadow-xs"
              >
                <GitBranch className="w-4 h-4" />
                {applyingV2
                  ? 'Menyimpan Versi Baru...'
                  : `Terapkan sebagai Versi Baru (v${curationModal.currentVersion + 1})`}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
