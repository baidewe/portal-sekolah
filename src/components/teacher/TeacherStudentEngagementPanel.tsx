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
} from 'lucide-react';
import { useTenant } from '../../foundation/tenant/TenantContext';
import {
  PACE_OPTIONS,
  EXTRACURRICULAR_PREDICATES,
  listLessonReflections,
  replyLessonReflection,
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

  // Reply inputs
  const [reflectionReplies, setReflectionReplies] = useState<Record<string, string>>({});
  const [consultReplies, setConsultReplies] = useState<Record<string, string>>({});
  const [savingId, setSavingId] = useState<string | null>(null);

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

  const openQuestionsCount = useMemo(
    () =>
      reflections.filter(
        (r) => Boolean(String(r.questionToTeacher || '').trim()) && !String(r.teacherReply || '').trim()
      ).length,
    [reflections]
  );

  const openConsultsCount = useMemo(
    () => consultations.filter((c) => c.status === 'open').length,
    [consultations]
  );

  const handleReplyReflection = async (refId: string) => {
    const text = (reflectionReplies[refId] || '').trim();
    if (!text || frozen) return;
    setSavingId(refId);
    try {
      await replyLessonReflection(refId, text);
      setReflections((prev) =>
        prev.map((r) =>
          r.id === refId ? { ...r, teacherReply: text, teacherRepliedAt: Date.now() } : r
        )
      );
      setReflectionReplies((prev) => ({ ...prev, [refId]: '' }));
    } catch (err) {
      console.error(err);
    } finally {
      setSavingId(null);
    }
  };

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
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-3.5">
        <button
          type="button"
          onClick={() => setSubTab('reflections')}
          className={`inline-flex items-center gap-2 min-h-[40px] px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-colors ${
            subTab === 'reflections'
              ? 'bg-emerald-700 text-white'
              : 'bg-slate-100 text-slate-700 hover:bg-slate-200/80'
          }`}
        >
          <MessageSquareHeart className="w-4 h-4" />
          <span>Refleksi Kelas</span>
          {openQuestionsCount > 0 && (
            <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${subTab === 'reflections' ? 'bg-rose-500 text-white' : 'bg-rose-100 text-rose-700'}`}>
              {openQuestionsCount}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setSubTab('extracurricular')}
          className={`inline-flex items-center gap-2 min-h-[40px] px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-colors ${
            subTab === 'extracurricular'
              ? 'bg-emerald-700 text-white'
              : 'bg-slate-100 text-slate-700 hover:bg-slate-200/80'
          }`}
        >
          <Trophy className="w-4 h-4" />
          <span>Pembina Ekskul ({enrollments.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setSubTab('consultations')}
          className={`inline-flex items-center gap-2 min-h-[40px] px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-colors ${
            subTab === 'consultations'
              ? 'bg-emerald-700 text-white'
              : 'bg-slate-100 text-slate-700 hover:bg-slate-200/80'
          }`}
        >
          <MessageCircleQuestion className="w-4 h-4" />
          <span>Konsultasi &amp; Aspirasi</span>
          {openConsultsCount > 0 && (
            <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${subTab === 'consultations' ? 'bg-amber-400 text-slate-900' : 'bg-amber-100 text-amber-800'}`}>
              {openConsultsCount}
            </span>
          )}
        </button>
      </div>

      {loading ? (
        <div className="py-12 text-center text-sm text-slate-500">Memuat interaksi siswa...</div>
      ) : subTab === 'reflections' ? (
        sessionSummaries.length === 0 ? (
          <div className="py-12 text-center bg-slate-50 rounded-xl border border-dashed border-slate-200">
            <MessageSquareHeart className="w-8 h-8 text-slate-300 mx-auto mb-2" />
            <p className="text-sm font-semibold text-slate-600">Belum ada refleksi siswa masuk</p>
            <p className="text-xs text-slate-500 mt-1">
              Setelah Anda mengisi absensi kelas, siswa otomatis dapat mengirim refleksi pemahaman dari dashboard mereka.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {sessionSummaries.map((sess) => {
              const paceLabel =
                PACE_OPTIONS.find((p) => p.value === sess.topPace)?.label || '-';
              return (
                <div
                  key={sess.attendanceLogId}
                  className="rounded-xl border border-slate-200/80 bg-white p-4 sm:p-5 space-y-4"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3.5 border-b border-slate-100">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h4 className="text-base font-bold text-slate-800">
                          {sess.subject} — {sess.className}
                        </h4>
                        {sess.pertemuan && (
                          <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-[11px] font-semibold border border-slate-200/70">
                            Pert. {sess.pertemuan}
                          </span>
                        )}
                        <span className="text-xs text-slate-500">{sess.date}</span>
                      </div>
                      {sess.materi && (
                        <p className="text-xs sm:text-sm text-slate-600 mt-1">Materi: {sess.materi}</p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 text-xs">
                      <span
                        className={`px-2.5 py-1 rounded-full font-semibold border ${
                          sess.avgUnderstandingPercent >= 75
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                            : sess.avgUnderstandingPercent >= 55
                              ? 'bg-amber-50 text-amber-800 border-amber-200'
                              : 'bg-rose-50 text-rose-800 border-rose-200'
                        }`}
                      >
                        Pemahaman {sess.avgUnderstandingPercent}% ({sess.responseCount} siswa)
                      </span>
                      <span className="px-2.5 py-1 rounded-full bg-slate-100 text-slate-700 border border-slate-200 font-medium">
                        Ritme: {paceLabel}
                      </span>
                      {sess.needsHelpCount > 0 && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-rose-50 text-rose-800 border border-rose-200 font-semibold">
                          <AlertTriangle className="w-3 h-3" />
                          {sess.needsHelpCount} butuh pengulangan
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Individual reflections & Q&A */}
                  <div className="space-y-3">
                    {sess.items.map((r) => (
                      <div
                        key={r.id}
                        className="rounded-xl bg-slate-50/70 border border-slate-200/70 p-3.5 sm:p-4 space-y-2.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-sm font-bold text-slate-800">
                            {r.isAnonymous ? 'Siswa (Anonim)' : r.studentName}
                          </span>
                          <span className="text-xs font-medium text-slate-500">
                            Skor paham: {r.understanding}/4 ·{' '}
                            {PACE_OPTIONS.find((p) => p.value === r.pace)?.label || r.pace}
                          </span>
                        </div>

                        {r.confusionNote && (
                          <p className="text-sm leading-relaxed text-slate-700 bg-white rounded-lg p-3 border border-slate-200/70">
                            <span className="font-semibold text-amber-800">Kendala: </span>
                            {r.confusionNote}
                          </p>
                        )}

                        {r.questionToTeacher && (
                          <div className="rounded-lg bg-white border border-slate-200 p-3 space-y-2.5">
                            <div className="bg-slate-50 rounded-lg p-3">
                              <p className="text-sm leading-relaxed text-slate-700">
                                <span className="font-bold text-emerald-800">Pertanyaan: </span>
                                {r.questionToTeacher}
                              </p>
                            </div>

                            {r.teacherReply ? (
                              <div className="text-sm text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">
                                <span className="font-bold">Balasan Anda: </span>
                                {r.teacherReply}
                              </div>
                            ) : !frozen ? (
                              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                                <input
                                  type="text"
                                  value={reflectionReplies[r.id] || ''}
                                  onChange={(e) =>
                                    setReflectionReplies((prev) => ({
                                      ...prev,
                                      [r.id]: e.target.value,
                                    }))
                                  }
                                  placeholder="Tulis balasan singkat untuk siswa..."
                                  className="flex-1 min-h-[40px] border border-slate-200 rounded-lg px-3 py-2 text-sm bg-white text-slate-800 outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
                                />
                                <button
                                  type="button"
                                  disabled={savingId === r.id || !(reflectionReplies[r.id] || '').trim()}
                                  onClick={() => handleReplyReflection(r.id)}
                                  className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs sm:text-sm font-semibold disabled:opacity-50 transition-colors"
                                >
                                  <Send className="w-3.5 h-3.5" />
                                  <span>Balas</span>
                                </button>
                              </div>
                            ) : null}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        )
      ) : subTab === 'extracurricular' ? (
        <div className="space-y-4">
          {savedNotice && (
            <div className="px-4 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-800 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-700" />
              <span>{savedNotice}</span>
            </div>
          )}

          {catalog.length === 0 ? (
            <div className="py-12 text-center bg-slate-50 rounded-xl border border-dashed border-slate-200">
              <Trophy className="w-8 h-8 text-slate-300 mx-auto mb-2" />
              <p className="text-sm font-semibold text-slate-600">
                Anda belum ditugaskan sebagai pembina ekstrakurikuler
              </p>
              <p className="text-xs text-slate-500 mt-1">
                Penugasan pembina diatur oleh Waka Kurikulum di tab Ekskul &amp; Minat.
              </p>
            </div>
          ) : (
            catalog.map((cat) => {
              const members = enrollments.filter((e) => e.extracurricularId === cat.id);
              return (
                <div key={cat.id} className="rounded-xl border border-slate-200/80 bg-white p-4 sm:p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
                    <div>
                      <h4 className="text-sm sm:text-base font-bold text-slate-800">{cat.name}</h4>
                      <p className="text-xs text-slate-500">
                        {cat.category} · {cat.scheduleDay} {cat.scheduleTime}
                        {cat.location ? ` · ${cat.location}` : ''}
                      </p>
                    </div>
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 text-xs font-semibold">
                      <Users className="w-3.5 h-3.5" />
                      {members.length}/{cat.maxQuota || '∞'} anggota
                    </span>
                  </div>

                  {members.length === 0 ? (
                    <p className="text-xs text-slate-500 py-3">Belum ada siswa yang mendaftar.</p>
                  ) : (
                    <div className="space-y-2.5">
                      {members.map((m) => {
                        const draft = gradeDrafts[m.id] || { predicate: 'Baik', description: '' };
                        return (
                          <div
                            key={m.id}
                            className="rounded-xl bg-slate-50/70 border border-slate-200/80 p-3.5 grid grid-cols-1 lg:grid-cols-12 gap-3 items-center"
                          >
                            <div className="lg:col-span-3">
                              <p className="text-sm font-bold text-slate-800">{m.studentName}</p>
                              <p className="text-xs text-slate-500">Kelas {m.className}</p>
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
                                className="w-full min-h-[40px] border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs bg-white text-slate-800 outline-none focus:border-emerald-700"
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
                                className="w-full min-h-[40px] border border-slate-200 rounded-lg px-3 py-1.5 text-xs bg-white text-slate-800 outline-none focus:border-emerald-700"
                              />
                            </div>
                            <div className="lg:col-span-2 flex justify-end">
                              <button
                                type="button"
                                disabled={frozen || savingId === m.id}
                                onClick={() => handleSaveGrade(m.id)}
                                className="w-full lg:w-auto min-h-[40px] inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold disabled:opacity-50 transition-colors"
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
        <div className="py-12 text-center bg-slate-50 rounded-xl border border-dashed border-slate-200">
          <MessageCircleQuestion className="w-8 h-8 text-slate-300 mx-auto mb-2" />
          <p className="text-sm font-semibold text-slate-600">
            Belum ada konsultasi atau aspirasi siswa
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {consultations.map((c) => (
            <div
              key={c.id}
              className="rounded-xl border border-slate-200/80 bg-white p-4 sm:p-5 space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`px-2.5 py-0.5 rounded-full font-semibold text-xs border ${
                      c.type === 'aspiration'
                        ? 'bg-amber-50 text-amber-800 border-amber-200'
                        : 'bg-emerald-50 text-emerald-800 border-emerald-200'
                    }`}
                  >
                    {c.type === 'aspiration' ? 'Aspirasi Kelas' : `Tanya ${c.subject || 'Mapel'}`}
                  </span>
                  <span className="font-bold text-sm text-slate-800">{c.title}</span>
                </div>
                <span
                  className={`px-2.5 py-0.5 rounded-full text-xs font-semibold border ${
                    c.status === 'open'
                      ? 'bg-amber-50 text-amber-800 border-amber-200'
                      : 'bg-emerald-50 text-emerald-800 border-emerald-200'
                  }`}
                >
                  {c.status === 'open' ? 'Menunggu Balasan' : 'Sudah Dibalas'}
                </span>
              </div>

              <div className="flex items-center gap-1.5 text-xs text-slate-500">
                {c.isIdentityProtected && <Shield className="w-3.5 h-3.5 text-emerald-700" />}
                <span>
                  Dari:{' '}
                  <strong className="text-slate-700">
                    {c.isIdentityProtected
                      ? `${c.studentName} (Identitas Rahasia — Khusus Wali Kelas)`
                      : c.studentName}
                  </strong>{' '}
                  · Kelas {c.className}
                </span>
              </div>

              <p className="text-sm text-slate-700 bg-slate-50 rounded-lg p-3 leading-relaxed border border-slate-200/60">{c.message}</p>

              {c.replyText ? (
                <div className="rounded-lg bg-emerald-50 border border-emerald-200 p-3 text-sm text-emerald-900">
                  <span className="font-bold text-emerald-800">Balasan ({c.repliedByName}): </span>
                  {c.replyText}
                </div>
              ) : !frozen ? (
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-1">
                  <input
                    type="text"
                    value={consultReplies[c.id] || ''}
                    onChange={(e) =>
                      setConsultReplies((prev) => ({ ...prev, [c.id]: e.target.value }))
                    }
                    placeholder="Tulis tanggapan atau arahan untuk siswa..."
                    className="flex-1 min-h-[40px] border border-slate-200 rounded-lg px-3 py-2 text-sm bg-white text-slate-800 outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
                  />
                  <button
                    type="button"
                    disabled={savingId === c.id || !(consultReplies[c.id] || '').trim()}
                    onClick={() => handleReplyConsult(c.id)}
                    className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs sm:text-sm font-semibold disabled:opacity-50 transition-colors"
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
