import React, { useEffect, useState, useMemo, useCallback } from 'react';
import {
  MessageSquareHeart,
  Trophy,
  MessageCircleQuestion,
  Send,
  CheckCircle2,
  Save,
  Shield,
  Users,
  AlertTriangle,
  Sparkles,
  RefreshCw,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { useTenant } from '../../foundation/tenant/TenantContext';
import {
  PACE_OPTIONS,
  EXTRACURRICULAR_PREDICATES,
  listLessonReflections,
  summarizeReflectionsBySession,
  listExtracurricularCatalog,
  listStudentExtracurriculars,
  gradeStudentExtracurricular,
  listStudentConsultations,
  replyStudentConsultation,
  type LessonReflection,
  type ExtracurricularCatalogItem,
  type StudentExtracurricularEnrollment,
  type StudentConsultationItem,
  type QualitativeReflectionAiSummaryClient,
} from '../../domains/student/studentEngagementService';

interface TeacherStudentEngagementPanelProps {
  profile: any;
  homeroomClass?: string | null;
  frozen?: boolean;
}

export default function TeacherStudentEngagementPanel({
  profile,
  homeroomClass,
  frozen,
}: TeacherStudentEngagementPanelProps) {
  const { activeTenant } = useTenant();
  const tenantId = activeTenant?.id || 'default';
  const teacherId = profile?.uid || '';
  const teacherName = profile?.name || profile?.displayName || 'Guru';

  const [subTab, setSubTab] = useState<'reflections' | 'extracurricular' | 'consultations'>(
    'reflections'
  );
  const [loading, setLoading] = useState(true);

  const [reflections, setReflections] = useState<LessonReflection[]>([]);
  const [catalog, setCatalog] = useState<ExtracurricularCatalogItem[]>([]);
  const [enrollments, setEnrollments] = useState<StudentExtracurricularEnrollment[]>([]);
  const [consultations, setConsultations] = useState<StudentConsultationItem[]>([]);

  // Reply inputs (consultations only — reflections are 100% anonymous aggregates)
  const [consultReplies, setConsultReplies] = useState<Record<string, string>>({});
  const [savingId, setSavingId] = useState<string | null>(null);

  // Default AI Qualitative Summaries (auto-cached in MySQL per attendanceLogId) + Collapsible raw note drawers
  const [aiSummaries, setAiSummaries] = useState<
    Record<string, QualitativeReflectionAiSummaryClient>
  >({});
  const [loadingAiLogIds, setLoadingAiLogIds] = useState<Record<string, boolean>>({});
  const [expandedNotesLogIds, setExpandedNotesLogIds] = useState<Record<string, boolean>>({});
  const [noteFilterTab, setNoteFilterTab] = useState<
    Record<string, 'easiest' | 'confusion' | 'suggestions'>
  >({});

  // Extracurricular grading drafts
  const [gradeDrafts, setGradeDrafts] = useState<
    Record<string, { predicate: 'Sangat Baik' | 'Baik' | 'Cukup'; description: string }>
  >({});
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [refs, cats, enrs, cons] = await Promise.all([
        listLessonReflections(tenantId),
        listExtracurricularCatalog(tenantId),
        listStudentExtracurriculars(tenantId),
        listStudentConsultations(tenantId),
      ]);

      const myRefs = refs.filter(
        (r) =>
          !teacherId ||
          r.teacherId === teacherId ||
          (r.teacherName && r.teacherName.toLowerCase() === teacherName.toLowerCase())
      );
      setReflections(myRefs);

      const myCatalog = cats.filter(
        (c) =>
          !teacherId ||
          c.coachTeacherId === teacherId ||
          (c.coachTeacherName && c.coachTeacherName.toLowerCase() === teacherName.toLowerCase())
      );
      setCatalog(myCatalog);

      const myCatIds = new Set(myCatalog.map((c) => c.id));
      const myEnrollments = enrs.filter(
        (e) =>
          e.status === 'active' &&
          (myCatIds.has(e.extracurricularId) || e.coachTeacherId === teacherId)
      );
      setEnrollments(myEnrollments);

      const draftInit: Record<string, { predicate: 'Sangat Baik' | 'Baik' | 'Cukup'; description: string }> = {};
      for (const e of myEnrollments) {
        draftInit[e.id] = {
          predicate: (e.predicate as any) || 'Baik',
          description: e.description || '',
        };
      }
      setGradeDrafts(draftInit);

      const normHome = String(homeroomClass || '').trim().toLowerCase();
      const myCons = cons.filter((c) => {
        if (c.targetTeacherId && c.targetTeacherId === teacherId) return true;
        if (
          c.type === 'aspiration' &&
          normHome &&
          String(c.className || '').trim().toLowerCase() === normHome
        ) {
          return true;
        }
        return false;
      });
      setConsultations(myCons);
    } catch (err) {
      console.error('Failed loading teacher engagement data:', err);
    } finally {
      setLoading(false);
    }
  }, [tenantId, teacherId, teacherName, homeroomClass]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const sessionSummaries = useMemo(() => summarizeReflectionsBySession(reflections), [reflections]);

  const fetchSessionAiSummary = useCallback(
    async (attendanceLogId: string, forceRefresh = false) => {
      if (!attendanceLogId) return;
      setLoadingAiLogIds((prev) => ({ ...prev, [attendanceLogId]: true }));
      try {
        const res = await fetch('/api/ai/teacher/summarize-session-reflections', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({
            tenantId,
            attendanceLogId,
            forceRefresh,
          }),
        });
        const json = await res.json().catch(() => null);
        if (res.ok && json?.success && json?.summary) {
          setAiSummaries((prev) => ({ ...prev, [attendanceLogId]: json.summary }));
        }
      } catch {
        // graceful fallback: quantitative + raw grouped notes remain visible
      } finally {
        setLoadingAiLogIds((prev) => ({ ...prev, [attendanceLogId]: false }));
      }
    },
    [tenantId]
  );

  // Default Active: auto-fetch cached AI qualitative summary for recent sessions with >= 2 meaningful notes
  useEffect(() => {
    if (subTab !== 'reflections' || sessionSummaries.length === 0) return;
    const eligible = sessionSummaries
      .slice(0, 6)
      .filter(
        (s) =>
          s.totalMeaningfulNotes >= 2 &&
          !aiSummaries[s.attendanceLogId] &&
          !loadingAiLogIds[s.attendanceLogId]
      );
    for (const s of eligible) {
      void fetchSessionAiSummary(s.attendanceLogId, false);
    }
  }, [subTab, sessionSummaries, aiSummaries, loadingAiLogIds, fetchSessionAiSummary]);

  const openConsultsCount = useMemo(
    () => consultations.filter((c) => c.status === 'open').length,
    [consultations]
  );

  const handleSaveGrade = async (enrollmentId: string) => {
    const draft = gradeDrafts[enrollmentId];
    if (!draft || frozen) return;
    setSavingId(enrollmentId);
    setSavedNotice(null);
    try {
      await gradeStudentExtracurricular(enrollmentId, {
        predicate: draft.predicate,
        description: draft.description,
      });
      setEnrollments((prev) =>
        prev.map((e) =>
          e.id === enrollmentId
            ? { ...e, predicate: draft.predicate, description: draft.description, evaluatedAt: Date.now() }
            : e
        )
      );
      setSavedNotice('Nilai & deskripsi ekskul tersimpan dan siap ditarik ke E-Raport Wali Kelas.');
      setTimeout(() => setSavedNotice(null), 3000);
    } catch (err) {
      console.error(err);
    } finally {
      setSavingId(null);
    }
  };

  const handleReplyConsult = async (consultId: string) => {
    const text = (consultReplies[consultId] || '').trim();
    if (!text || frozen) return;
    setSavingId(consultId);
    try {
      await replyStudentConsultation(consultId, {
        replyText: text,
        repliedByName: teacherName,
        status: 'replied',
      });
      setConsultations((prev) =>
        prev.map((c) =>
          c.id === consultId
            ? {
                ...c,
                status: 'replied',
                replyText: text,
                repliedByName: teacherName,
                repliedAt: Date.now(),
              }
            : c
        )
      );
      setConsultReplies((prev) => ({ ...prev, [consultId]: '' }));
    } catch (err) {
      console.error(err);
    } finally {
      setSavingId(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* Sub-tab Navigation */}
      <div className="flex flex-wrap items-center gap-2 border-b border-gray-200 pb-3">
        <button
          type="button"
          onClick={() => setSubTab('reflections')}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-colors ${
            subTab === 'reflections'
              ? 'bg-indigo-600 text-white shadow-xs'
              : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
          }`}
        >
          <MessageSquareHeart className="w-4 h-4" />
          <span>Refleksi &amp; Kepuasan ({sessionSummaries.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setSubTab('extracurricular')}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-colors ${
            subTab === 'extracurricular'
              ? 'bg-indigo-600 text-white shadow-xs'
              : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
          }`}
        >
          <Trophy className="w-4 h-4" />
          <span>Pembina Ekskul ({enrollments.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setSubTab('consultations')}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-colors ${
            subTab === 'consultations'
              ? 'bg-indigo-600 text-white shadow-xs'
              : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
          }`}
        >
          <MessageCircleQuestion className="w-4 h-4" />
          <span>Konsultasi &amp; Aspirasi</span>
          {openConsultsCount > 0 && (
            <span className="px-1.5 py-0.5 rounded-full bg-amber-500 text-white text-[10px]">
              {openConsultsCount}
            </span>
          )}
        </button>
      </div>

      {loading ? (
        <div className="py-12 text-center text-sm text-gray-500">Memuat interaksi siswa...</div>
      ) : subTab === 'reflections' ? (
        sessionSummaries.length === 0 ? (
          <div className="py-12 text-center bg-gray-50 rounded-xl border border-dashed border-gray-200">
            <MessageSquareHeart className="w-8 h-8 text-gray-300 mx-auto mb-2" />
            <p className="text-sm font-semibold text-gray-600">Belum ada refleksi siswa masuk</p>
            <p className="text-xs text-gray-500 mt-1">
              Setelah Anda mengisi absensi kelas, siswa otomatis dapat mengirim refleksi pemahaman dari dashboard mereka.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="rounded-xl bg-indigo-50/70 border border-indigo-200 px-4 py-2.5 text-xs text-indigo-900">
              <strong>Mode 100% Anonim &amp; Terverifikasi Kehadiran:</strong> Hanya siswa yang tercatat{' '}
              <strong>Hadir</strong> pada sesi absensi yang dapat menilai. Anda melihat persentase kepuasan &amp;
              pemahaman agregat per pertemuan tanpa identitas siswa. Untuk tanya jawab personal (dengan nama siswa),
              buka tab <strong>Tanya Guru &amp; Aspirasi</strong>.
            </div>

            {sessionSummaries.map((sess) => {
              const paceLabel =
                PACE_OPTIONS.find((p) => p.value === sess.topPace)?.label || '-';
              const participationLabel = sess.presentCountSnapshot
                ? `${sess.responseCount}/${sess.presentCountSnapshot} siswa hadir`
                : `${sess.responseCount} siswa hadir`;
              const pctBadgeClass = (pct: number) =>
                pct >= 80
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  : pct >= 65
                    ? 'bg-amber-50 text-amber-800 border-amber-200'
                    : 'bg-rose-50 text-rose-700 border-rose-200';
              return (
                <div
                  key={sess.attendanceLogId}
                  className="rounded-2xl border border-gray-200 bg-white p-5 space-y-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-gray-100">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h4 className="text-sm font-bold text-gray-900">
                          {sess.subject} — {sess.className}
                        </h4>
                        {sess.pertemuan && (
                          <span className="px-2 py-0.5 rounded bg-gray-100 text-gray-700 text-[11px] font-semibold">
                            Pert. {sess.pertemuan}
                          </span>
                        )}
                        <span className="text-xs text-gray-500">{sess.date}</span>
                      </div>
                      {sess.materi && (
                        <p className="text-xs text-gray-600 mt-0.5">Materi: {sess.materi}</p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span
                        className={`px-3 py-1 rounded-full font-extrabold border ${pctBadgeClass(sess.avgSatisfactionPercent)}`}
                      >
                        Kepuasan {sess.avgSatisfactionPercent}%
                      </span>
                      <span
                        className={`px-2.5 py-1 rounded-full font-bold border ${pctBadgeClass(sess.avgUnderstandingPercent)}`}
                      >
                        Pemahaman {sess.avgUnderstandingPercent}% ({participationLabel})
                      </span>
                      <span className="px-2.5 py-1 rounded-full bg-blue-50 text-blue-700 border border-blue-200 font-semibold">
                        Ritme: {paceLabel}
                      </span>
                      {sess.needsHelpCount > 0 && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-rose-50 text-rose-700 border border-rose-200 font-semibold">
                          <AlertTriangle className="w-3 h-3" />
                          {Math.round((sess.needsHelpCount / Math.max(1, sess.responseCount)) * 100)}% butuh pengulangan
                        </span>
                      )}
                    </div>
                  </div>

                  {/* 3-Aspect PPA 2025 Percentage Breakdown (100% Aggregate, Zero Student Names) */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    {[
                      { label: 'Kejelasan Penyampaian', pct: sess.avgClarityPercent },
                      { label: 'Suasana & Kenyamanan Kelas', pct: sess.avgAtmospherePercent },
                      { label: 'Kebermanfaatan Nyata', pct: sess.avgRelevancePercent },
                    ].map((metric) => (
                      <div
                        key={metric.label}
                        className="rounded-xl bg-gray-50/80 border border-gray-200/70 p-3 space-y-1.5"
                      >
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-semibold text-gray-700">{metric.label}</span>
                          <span className="font-extrabold text-gray-900">{metric.pct}%</span>
                        </div>
                        <div className="w-full h-1.5 rounded-full bg-gray-200 overflow-hidden">
                          <div
                            className={`h-full rounded-full ${
                              metric.pct >= 80
                                ? 'bg-emerald-500'
                                : metric.pct >= 65
                                  ? 'bg-amber-500'
                                  : 'bg-rose-500'
                            }`}
                            style={{ width: `${Math.min(100, Math.max(0, metric.pct))}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Method & Barrier Quantitative Breakdown Chips */}
                  {(sess.methodBreakdown.length > 0 || sess.barrierBreakdown.length > 0) && (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      {sess.methodBreakdown.length > 0 && (
                        <div className="rounded-xl bg-blue-50/50 border border-blue-100 p-3 space-y-1.5">
                          <p className="text-[11px] font-bold uppercase tracking-wide text-blue-900">
                            Metode Paling Membantu Siswa
                          </p>
                          <div className="flex flex-wrap gap-1.5">
                            {sess.methodBreakdown.slice(0, 4).map((m) => (
                              <span
                                key={m.id}
                                className="px-2 py-0.5 rounded-full bg-white border border-blue-200 text-[11px] font-semibold text-blue-800"
                              >
                                {m.label} <strong>{m.percent}%</strong>
                              </span>
                            ))}
                          </div>
                        </div>
                      )}
                      {sess.barrierBreakdown.length > 0 && (
                        <div className="rounded-xl bg-amber-50/50 border border-amber-100 p-3 space-y-1.5">
                          <p className="text-[11px] font-bold uppercase tracking-wide text-amber-900">
                            Peta Kendala Belajar Kelas
                          </p>
                          <div className="flex flex-wrap gap-1.5">
                            {sess.barrierBreakdown.slice(0, 4).map((b) => (
                              <span
                                key={b.id}
                                className={`px-2 py-0.5 rounded-full border text-[11px] font-semibold ${
                                  b.id === 'tidak_ada'
                                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                                    : 'bg-white border-amber-200 text-amber-900'
                                }`}
                              >
                                {b.label} <strong>{b.percent}%</strong>
                              </span>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Default Active AI Qualitative Synthesis (6-Rule Engine + Smart Cache) */}
                  {sess.totalMeaningfulNotes > 0 && (() => {
                    const aiSum = aiSummaries[sess.attendanceLogId];
                    const isLoadingAi = Boolean(loadingAiLogIds[sess.attendanceLogId]);
                    const isNotesOpen = Boolean(expandedNotesLogIds[sess.attendanceLogId]);
                    const activeNoteTab = noteFilterTab[sess.attendanceLogId] || 'confusion';
                    return (
                      <div className="space-y-2.5">
                        {isLoadingAi && !aiSum ? (
                          <div className="rounded-xl bg-indigo-50/50 border border-indigo-100 p-3 text-xs text-indigo-800 flex items-center gap-2">
                            <Sparkles className="w-4 h-4 animate-pulse text-indigo-600" />
                            <span>Menyusun rangkuman kualitatif AI (anonim &amp; berbasis frekuensi)...</span>
                          </div>
                        ) : aiSum ? (
                          <div className="rounded-xl bg-gradient-to-br from-indigo-50/70 to-slate-50 border border-indigo-200/80 p-3.5 space-y-3">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wide text-indigo-900">
                                <Sparkles className="w-3.5 h-3.5 text-indigo-600" />
                                {aiSum.source === 'ai'
                                  ? 'Rangkuman Kualitatif AI (Coaching Pedagogik)'
                                  : 'Ringkasan Terkelompok Otomatis'}
                              </span>
                              <button
                                type="button"
                                disabled={isLoadingAi}
                                onClick={() => void fetchSessionAiSummary(sess.attendanceLogId, true)}
                                className="inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-700 hover:text-indigo-900 disabled:opacity-50"
                                title="Perbarui rangkuman AI"
                              >
                                <RefreshCw className={`w-3 h-3 ${isLoadingAi ? 'animate-spin' : ''}`} />
                                <span>Perbarui</span>
                              </button>
                            </div>

                            <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 text-xs">
                              <div className="rounded-lg bg-white border border-emerald-200/80 p-2.5 space-y-1">
                                <p className="text-[11px] font-bold text-emerald-800">Kekuatan Hari Ini</p>
                                {aiSum.kekuatanHariIni.length > 0 ? (
                                  <ul className="space-y-1 text-gray-700">
                                    {aiSum.kekuatanHariIni.map((k, idx) => (
                                      <li key={idx}>
                                        • {k.tema}{' '}
                                        <span className="text-[10px] font-semibold text-emerald-700">
                                          ({k.frekuensiLabel})
                                        </span>
                                      </li>
                                    ))}
                                  </ul>
                                ) : (
                                  <p className="text-[11px] text-gray-400">Belum ada catatan kekuatan.</p>
                                )}
                              </div>

                              <div className="rounded-lg bg-white border border-amber-200/80 p-2.5 space-y-1">
                                <p className="text-[11px] font-bold text-amber-900">Peta Kendala Utama</p>
                                {aiSum.kendalaUtama.length > 0 ? (
                                  <ul className="space-y-1 text-gray-700">
                                    {aiSum.kendalaUtama.map((k, idx) => (
                                      <li key={idx}>
                                        • {k.tema}{' '}
                                        <span
                                          className={`inline-block px-1.5 py-0.2 rounded text-[10px] font-bold ${
                                            k.tingkat === 'dominan'
                                              ? 'bg-rose-100 text-rose-800'
                                              : k.tingkat === 'sedang'
                                                ? 'bg-amber-100 text-amber-800'
                                                : 'bg-gray-100 text-gray-600'
                                          }`}
                                        >
                                          {k.frekuensiLabel}
                                        </span>
                                      </li>
                                    ))}
                                  </ul>
                                ) : (
                                  <p className="text-[11px] text-emerald-700">Tidak ada kendala dominan.</p>
                                )}
                              </div>

                              <div className="rounded-lg bg-white border border-indigo-200/80 p-2.5 space-y-1">
                                <p className="text-[11px] font-bold text-indigo-900">
                                  Aksi Pertemuan Berikutnya
                                </p>
                                {aiSum.aksiPertemuanBerikutnya.length > 0 ? (
                                  <ul className="space-y-1 text-gray-700">
                                    {aiSum.aksiPertemuanBerikutnya.map((a, idx) => (
                                      <li key={idx}>• {a}</li>
                                    ))}
                                  </ul>
                                ) : (
                                  <p className="text-[11px] text-gray-400">Pertahankan alur belajar saat ini.</p>
                                )}
                              </div>
                            </div>
                          </div>
                        ) : null}

                        {/* Collapsible 3-Category Grouped Raw Notes Drawer */}
                        <div className="rounded-xl border border-gray-200 bg-gray-50/60 overflow-hidden">
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedNotesLogIds((prev) => ({
                                ...prev,
                                [sess.attendanceLogId]: !prev[sess.attendanceLogId],
                              }))
                            }
                            className="w-full px-3.5 py-2 flex items-center justify-between text-xs font-semibold text-gray-700 hover:bg-gray-100/70"
                          >
                            <span>
                              Lihat Catatan &amp; Saran Anonim Terkelompok ({sess.totalMeaningfulNotes} catatan)
                            </span>
                            {isNotesOpen ? (
                              <ChevronUp className="w-4 h-4 text-gray-400" />
                            ) : (
                              <ChevronDown className="w-4 h-4 text-gray-400" />
                            )}
                          </button>

                          {isNotesOpen && (
                            <div className="p-3 border-t border-gray-200 bg-white space-y-2.5">
                              <div className="flex flex-wrap gap-1.5">
                                {[
                                  {
                                    id: 'easiest' as const,
                                    label: `Mudah Dipahami (${sess.groupedEasiestNotes.length})`,
                                  },
                                  {
                                    id: 'confusion' as const,
                                    label: `Membingungkan (${sess.groupedConfusionNotes.length})`,
                                  },
                                  {
                                    id: 'suggestions' as const,
                                    label: `Saran Berikutnya (${sess.groupedSuggestions.length})`,
                                  },
                                ].map((t) => (
                                  <button
                                    key={t.id}
                                    type="button"
                                    onClick={() =>
                                      setNoteFilterTab((prev) => ({
                                        ...prev,
                                        [sess.attendanceLogId]: t.id,
                                      }))
                                    }
                                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border ${
                                      activeNoteTab === t.id
                                        ? 'bg-indigo-600 text-white border-indigo-600'
                                        : 'bg-gray-50 text-gray-600 border-gray-200 hover:bg-gray-100'
                                    }`}
                                  >
                                    {t.label}
                                  </button>
                                ))}
                              </div>

                              <div className="max-h-56 overflow-y-auto pr-1 space-y-1.5 text-xs">
                                {(() => {
                                  const list =
                                    activeNoteTab === 'easiest'
                                      ? sess.groupedEasiestNotes
                                      : activeNoteTab === 'suggestions'
                                        ? sess.groupedSuggestions
                                        : sess.groupedConfusionNotes;
                                  if (list.length === 0) {
                                    return (
                                      <p className="text-gray-400 italic py-2">
                                        Tidak ada catatan pada kategori ini.
                                      </p>
                                    );
                                  }
                                  return list.map((n, i) => (
                                    <div
                                      key={i}
                                      className="flex items-start justify-between gap-2 rounded-lg bg-gray-50 border border-gray-100 px-2.5 py-1.5 text-gray-700"
                                    >
                                      <span>{n.text}</span>
                                      {n.count > 1 && (
                                        <span className="shrink-0 px-1.5 py-0.5 rounded-full bg-indigo-100 text-indigo-800 text-[10px] font-bold">
                                          ×{n.count}
                                        </span>
                                      )}
                                    </div>
                                  ));
                                })()}
                              </div>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })()}
                </div>
              );
            })}
          </div>
        )
      ) : subTab === 'extracurricular' ? (
        <div className="space-y-4">
          {savedNotice && (
            <div className="px-4 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-800 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              <span>{savedNotice}</span>
            </div>
          )}

          {catalog.length === 0 ? (
            <div className="py-12 text-center bg-gray-50 rounded-xl border border-dashed border-gray-200">
              <Trophy className="w-8 h-8 text-gray-300 mx-auto mb-2" />
              <p className="text-sm font-semibold text-gray-600">
                Anda belum ditugaskan sebagai pembina ekstrakurikuler
              </p>
              <p className="text-xs text-gray-500 mt-1">
                Penugasan pembina diatur oleh Waka Kurikulum di tab Ekskul &amp; Minat.
              </p>
            </div>
          ) : (
            catalog.map((cat) => {
              const members = enrollments.filter((e) => e.extracurricularId === cat.id);
              return (
                <div key={cat.id} className="rounded-2xl border border-gray-200 bg-white p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-gray-100">
                    <div>
                      <h4 className="text-sm font-bold text-gray-900">{cat.name}</h4>
                      <p className="text-xs text-gray-500">
                        {cat.category} · {cat.scheduleDay} {cat.scheduleTime}
                        {cat.location ? ` · ${cat.location}` : ''}
                      </p>
                    </div>
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-indigo-50 text-indigo-700 text-xs font-bold">
                      <Users className="w-3.5 h-3.5" />
                      {members.length}/{cat.maxQuota || '∞'} anggota
                    </span>
                  </div>

                  {members.length === 0 ? (
                    <p className="text-xs text-gray-500 py-3">Belum ada siswa yang mendaftar.</p>
                  ) : (
                    <div className="space-y-2.5">
                      {members.map((m) => {
                        const draft = gradeDrafts[m.id] || { predicate: 'Baik', description: '' };
                        return (
                          <div
                            key={m.id}
                            className="rounded-xl bg-gray-50 border border-gray-200/80 p-3.5 grid grid-cols-1 lg:grid-cols-12 gap-3 items-center"
                          >
                            <div className="lg:col-span-3">
                              <p className="text-xs font-bold text-gray-900">{m.studentName}</p>
                              <p className="text-[11px] text-gray-500">Kelas {m.className}</p>
                            </div>
                            <div className="lg:col-span-2">
                              <select
                                value={draft.predicate}
                                disabled={frozen}
                                onChange={(e) =>
                                  setGradeDrafts((prev) => ({
                                    ...prev,
                                    [m.id]: {
                                      ...draft,
                                      predicate: e.target.value as any,
                                    },
                                  }))
                                }
                                className="w-full border border-gray-300 rounded-lg px-2.5 py-1.5 text-xs bg-white outline-none focus:border-indigo-500"
                              >
                                {EXTRACURRICULAR_PREDICATES.map((p) => (
                                  <option key={p} value={p}>
                                    {p}
                                  </option>
                                ))}
                              </select>
                            </div>
                            <div className="lg:col-span-5">
                              <input
                                type="text"
                                value={draft.description}
                                disabled={frozen}
                                onChange={(e) =>
                                  setGradeDrafts((prev) => ({
                                    ...prev,
                                    [m.id]: { ...draft, description: e.target.value },
                                  }))
                                }
                                placeholder="Catatan perkembangan untuk E-Raport (mis: Aktif, disiplin, menjuarai...)"
                                className="w-full border border-gray-300 rounded-lg px-2.5 py-1.5 text-xs bg-white outline-none focus:border-indigo-500"
                              />
                            </div>
                            <div className="lg:col-span-2 flex justify-end">
                              <button
                                type="button"
                                disabled={frozen || savingId === m.id}
                                onClick={() => handleSaveGrade(m.id)}
                                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold disabled:opacity-50"
                              >
                                <Save className="w-3.5 h-3.5" />
                                <span>{savingId === m.id ? '...' : 'Simpan'}</span>
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      ) : consultations.length === 0 ? (
        <div className="py-12 text-center bg-gray-50 rounded-xl border border-dashed border-gray-200">
          <MessageCircleQuestion className="w-8 h-8 text-gray-300 mx-auto mb-2" />
          <p className="text-sm font-semibold text-gray-600">
            Belum ada konsultasi atau aspirasi siswa
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {consultations.map((c) => (
            <div
              key={c.id}
              className="rounded-xl border border-gray-200 bg-white p-4 space-y-2.5 text-xs"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`px-2 py-0.5 rounded-full font-bold text-[11px] ${
                      c.type === 'aspiration'
                        ? 'bg-violet-100 text-violet-800'
                        : 'bg-blue-100 text-blue-800'
                    }`}
                  >
                    {c.type === 'aspiration' ? 'Aspirasi Kelas' : `Tanya ${c.subject || 'Mapel'}`}
                  </span>
                  <span className="font-bold text-gray-900">{c.title}</span>
                </div>
                <span
                  className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                    c.status === 'open'
                      ? 'bg-amber-100 text-amber-800'
                      : 'bg-emerald-100 text-emerald-700'
                  }`}
                >
                  {c.status === 'open' ? 'Menunggu Balasan' : 'Sudah Dibalas'}
                </span>
              </div>

              <div className="flex items-center gap-1.5 text-[11px] text-gray-500">
                {c.isIdentityProtected && <Shield className="w-3.5 h-3.5 text-violet-500" />}
                <span>
                  Dari:{' '}
                  <strong>
                    {c.isIdentityProtected
                      ? `${c.studentName} (Identitas Rahasia — Khusus Wali Kelas)`
                      : c.studentName}
                  </strong>{' '}
                  · Kelas {c.className}
                </span>
              </div>

              <p className="text-gray-800 bg-gray-50 rounded-lg p-3 leading-relaxed">{c.message}</p>

              {c.replyText ? (
                <div className="rounded-lg bg-emerald-50 border border-emerald-200 p-3 text-emerald-950">
                  <span className="font-bold text-emerald-800">Balasan ({c.repliedByName}): </span>
                  {c.replyText}
                </div>
              ) : !frozen ? (
                <div className="flex items-center gap-2 pt-1">
                  <input
                    type="text"
                    value={consultReplies[c.id] || ''}
                    onChange={(e) =>
                      setConsultReplies((prev) => ({ ...prev, [c.id]: e.target.value }))
                    }
                    placeholder="Tulis tanggapan atau arahan untuk siswa..."
                    className="flex-1 border border-gray-300 rounded-lg px-3 py-1.5 text-xs bg-white outline-none focus:border-indigo-500"
                  />
                  <button
                    type="button"
                    disabled={savingId === c.id || !(consultReplies[c.id] || '').trim()}
                    onClick={() => handleReplyConsult(c.id)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-bold disabled:opacity-50"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>Kirim Balasan</span>
                  </button>
                </div>
              ) : null}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
