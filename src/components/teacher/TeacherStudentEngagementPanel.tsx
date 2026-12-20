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
          <span>Refleksi Kelas</span>
          {openQuestionsCount > 0 && (
            <span className="px-1.5 py-0.5 rounded-full bg-rose-500 text-white text-[10px]">
              {openQuestionsCount}
            </span>
          )}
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
            {sessionSummaries.map((sess) => {
              const paceLabel =
                PACE_OPTIONS.find((p) => p.value === sess.topPace)?.label || '-';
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
                        className={`px-2.5 py-1 rounded-full font-bold border ${
                          sess.avgUnderstandingPercent >= 75
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : sess.avgUnderstandingPercent >= 55
                              ? 'bg-amber-50 text-amber-800 border-amber-200'
                              : 'bg-rose-50 text-rose-700 border-rose-200'
                        }`}
                      >
                        Pemahaman {sess.avgUnderstandingPercent}% ({sess.responseCount} siswa)
                      </span>
                      <span className="px-2.5 py-1 rounded-full bg-blue-50 text-blue-700 border border-blue-200 font-semibold">
                        Ritme: {paceLabel}
                      </span>
                      {sess.needsHelpCount > 0 && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-rose-50 text-rose-700 border border-rose-200 font-semibold">
                          <AlertTriangle className="w-3 h-3" />
                          {sess.needsHelpCount} butuh pengulangan
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Individual reflections & Q&A */}
                  <div className="space-y-2.5">
                    {sess.items.map((r) => (
                      <div
                        key={r.id}
                        className="rounded-xl bg-gray-50/80 border border-gray-200/70 p-3.5 text-xs space-y-2"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-bold text-gray-800">
                            {r.isAnonymous ? 'Siswa (Anonim)' : r.studentName}
                          </span>
                          <span className="text-[11px] font-semibold text-gray-500">
                            Skor paham: {r.understanding}/4 ·{' '}
                            {PACE_OPTIONS.find((p) => p.value === r.pace)?.label || r.pace}
                          </span>
                        </div>

                        {r.confusionNote && (
                          <p className="text-gray-700">
                            <span className="font-semibold text-amber-800">Kendala: </span>
                            {r.confusionNote}
                          </p>
                        )}

                        {r.questionToTeacher && (
                          <div className="rounded-lg bg-white border border-indigo-200 p-2.5 space-y-2">
                            <p className="text-gray-900">
                              <span className="font-bold text-indigo-700">Pertanyaan: </span>
                              {r.questionToTeacher}
                            </p>

                            {r.teacherReply ? (
                              <div className="text-emerald-800 bg-emerald-50 rounded px-2.5 py-1.5">
                                <span className="font-bold">Balasan Anda: </span>
                                {r.teacherReply}
                              </div>
                            ) : !frozen ? (
                              <div className="flex items-center gap-2">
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
                                  className="flex-1 border border-gray-300 rounded-lg px-2.5 py-1.5 text-xs bg-white outline-none focus:border-indigo-500"
                                />
                                <button
                                  type="button"
                                  disabled={savingId === r.id || !(reflectionReplies[r.id] || '').trim()}
                                  onClick={() => handleReplyReflection(r.id)}
                                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-semibold disabled:opacity-50"
                                >
                                  <Send className="w-3 h-3" />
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
