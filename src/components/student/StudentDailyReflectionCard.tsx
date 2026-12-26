import React, { useEffect, useState, useMemo, useCallback } from 'react';
import {
  MessageSquareHeart,
  CheckCircle2,
  Send,
  ChevronDown,
  ChevronUp,
  ShieldCheck,
  Lock,
  Clock,
} from 'lucide-react';
import { collection, getDocs } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import {
  UNDERSTANDING_OPTIONS,
  PACE_OPTIONS,
  SATISFACTION_SCALE_OPTIONS,
  SATISFACTION_RUBRIC_ASPECTS,
  REFLECTION_BARRIER_OPTIONS,
  REFLECTION_METHOD_OPTIONS,
  listMyLessonReflections,
  saveLessonReflection,
  inspectStudentAttendanceInLog,
  isWithinReflectionWindowClient,
  computeSingleReflectionSatisfactionPercent,
  matchTenantScope,
  type LessonReflection,
  type UnderstandingLevel,
  type LessonPaceMood,
  type ReflectionBarrierTag,
  type ReflectionMethodTag,
} from '../../domains/student/studentEngagementService';

interface StudentDailyReflectionCardProps {
  studentId?: string;
  studentName?: string;
  className?: string;
  tenantId?: string;
}

interface RecentClassSession {
  id: string;
  date: string;
  className: string;
  subject: string;
  pertemuan?: string;
  materi?: string;
  teacherId: string;
  teacherName: string;
  attendanceEligibility: 'present' | 'absent' | 'not_listed';
  attendanceRawStatus: string | null;
  presentCount: number;
  withinWindow: boolean;
}

function formatDateId(iso: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso;
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}

export default function StudentDailyReflectionCard({
  studentId,
  studentName,
  className,
  tenantId,
}: StudentDailyReflectionCardProps) {
  const [sessions, setSessions] = useState<RecentClassSession[]>([]);
  const [myReflections, setMyReflections] = useState<Record<string, LessonReflection>>({});
  const [loading, setLoading] = useState(true);
  const [expandedSessionId, setExpandedSessionId] = useState<string | null>(null);

  // Active form state (100% anonymous, 4-question Hybrid Quant + Qual)
  const [understanding, setUnderstanding] = useState<UnderstandingLevel>(3);
  const [easiestPartNote, setEasiestPartNote] = useState('');
  const [barrierTags, setBarrierTags] = useState<ReflectionBarrierTag[]>(['tidak_ada']);
  const [confusionNote, setConfusionNote] = useState('');
  const [helpfulMethodTags, setHelpfulMethodTags] = useState<ReflectionMethodTag[]>([]);
  const [satisfactionClarity, setSatisfactionClarity] = useState<UnderstandingLevel>(3);
  const [satisfactionAtmosphere, setSatisfactionAtmosphere] = useState<UnderstandingLevel>(3);
  const [satisfactionRelevance, setSatisfactionRelevance] = useState<UnderstandingLevel>(3);
  const [pace, setPace] = useState<LessonPaceMood>('menyenangkan');
  const [nextMeetingSuggestion, setNextMeetingSuggestion] = useState('');
  const [saving, setSaving] = useState(false);
  const [feedbackMsg, setFeedbackMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const toggleBarrierTag = (tag: ReflectionBarrierTag) => {
    setBarrierTags((prev) => {
      if (tag === 'tidak_ada') {
        return prev.includes('tidak_ada') ? [] : ['tidak_ada'];
      }
      const withoutNone = prev.filter((t) => t !== 'tidak_ada');
      return withoutNone.includes(tag)
        ? withoutNone.filter((t) => t !== tag)
        : [...withoutNone, tag];
    });
  };

  const toggleMethodTag = (tag: ReflectionMethodTag) => {
    setHelpfulMethodTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]
    );
  };

  const loadData = useCallback(async () => {
    if (!studentId || !className) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const [attSnap, refs] = await Promise.all([
        getDocs(collection(db, 'attendance_logs')),
        listMyLessonReflections(studentId, tenantId),
      ]);

      const normCls = className.trim().toLowerCase();
      const recentSessions: RecentClassSession[] = attSnap.docs
        .map((d) => ({ id: d.id, ...(d.data() as any) }))
        .filter((log) => {
          if (!matchTenantScope(log, tenantId)) return false;
          const logCls = String(log.className || log.kelas || '').trim().toLowerCase();
          return logCls === normCls && Boolean(log.date || log.tanggal);
        })
        .map((log) => {
          const dateIso = String(log.date || log.tanggal || '').slice(0, 10);
          const attInfo = inspectStudentAttendanceInLog(log, studentId);
          return {
            id: log.id,
            date: dateIso,
            className: String(log.className || log.kelas || className),
            subject: String(log.subject || log.mapel || 'Pelajaran'),
            pertemuan: log.pertemuan ? String(log.pertemuan) : undefined,
            materi: log.materi ? String(log.materi) : undefined,
            teacherId: String(log.teacherId || ''),
            teacherName: String(log.teacherName || 'Guru Mapel'),
            attendanceEligibility: attInfo.eligibility,
            attendanceRawStatus: attInfo.rawStatus,
            presentCount: attInfo.presentCount,
            withinWindow: isWithinReflectionWindowClient(dateIso),
          };
        })
        .sort((a, b) => b.date.localeCompare(a.date))
        .slice(0, 6);

      const refMap: Record<string, LessonReflection> = {};
      for (const r of refs) {
        refMap[r.attendanceLogId] = r;
      }

      setSessions(recentSessions);
      setMyReflections(refMap);
    } catch (err) {
      console.error('Failed loading daily reflections:', err);
    } finally {
      setLoading(false);
    }
  }, [studentId, className, tenantId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const openSessionForm = (sess: RecentClassSession) => {
    if (sess.attendanceEligibility !== 'present' || !sess.withinWindow) return;
    if (expandedSessionId === sess.id) {
      setExpandedSessionId(null);
      return;
    }
    const existing = myReflections[sess.id];
    setUnderstanding((existing?.understanding as UnderstandingLevel) || 3);
    setEasiestPartNote(existing?.easiestPartNote || '');
    setBarrierTags(
      Array.isArray(existing?.barrierTags) && existing.barrierTags.length > 0
        ? existing.barrierTags
        : ['tidak_ada']
    );
    setConfusionNote(existing?.confusionNote || '');
    setHelpfulMethodTags(Array.isArray(existing?.helpfulMethodTags) ? existing.helpfulMethodTags : []);
    setSatisfactionClarity((existing?.satisfactionClarity as UnderstandingLevel) || 3);
    setSatisfactionAtmosphere((existing?.satisfactionAtmosphere as UnderstandingLevel) || 3);
    setSatisfactionRelevance((existing?.satisfactionRelevance as UnderstandingLevel) || 3);
    setPace(existing?.pace || 'menyenangkan');
    setNextMeetingSuggestion(existing?.nextMeetingSuggestion || '');
    setFeedbackMsg(null);
    setExpandedSessionId(sess.id);
  };

  const handleSave = async (sess: RecentClassSession) => {
    if (!studentId || saving) return;
    if (sess.attendanceEligibility !== 'present') {
      setFeedbackMsg({
        type: 'err',
        text: 'Hanya siswa yang tercatat Hadir pada pertemuan ini yang dapat mengirim refleksi.',
      });
      return;
    }
    if (!sess.withinWindow) {
      setFeedbackMsg({
        type: 'err',
        text: 'Batas waktu pengisian refleksi (7 hari setelah KBM) telah berakhir.',
      });
      return;
    }
    setSaving(true);
    setFeedbackMsg(null);
    try {
      const existing = myReflections[sess.id];
      const saved = await saveLessonReflection({
        tenantId: tenantId || 'default',
        attendanceLogId: sess.id,
        date: sess.date,
        className: sess.className,
        subject: sess.subject,
        pertemuan: sess.pertemuan,
        materi: sess.materi,
        teacherId: sess.teacherId,
        teacherName: sess.teacherName,
        studentId,
        studentName: studentName || 'Siswa',
        isAnonymous: true,
        understanding,
        easiestPartNote: easiestPartNote.trim(),
        barrierTags: barrierTags.length > 0 ? barrierTags : ['tidak_ada'],
        confusionNote: confusionNote.trim(),
        helpfulMethodTags,
        satisfactionClarity,
        satisfactionAtmosphere,
        satisfactionRelevance,
        presentCountSnapshot: sess.presentCount > 0 ? sess.presentCount : undefined,
        pace,
        nextMeetingSuggestion: nextMeetingSuggestion.trim(),
        createdAt: existing?.createdAt,
      });
      setMyReflections((prev) => ({ ...prev, [sess.id]: saved }));
      setFeedbackMsg({
        type: 'ok',
        text: 'Refleksi anonim tersimpan! Guru hanya melihat persentase kelas, bukan namamu.',
      });
      setTimeout(() => {
        setExpandedSessionId(null);
        setFeedbackMsg(null);
      }, 1100);
    } catch (err: any) {
      console.error('Error saving lesson reflection:', err);
      setFeedbackMsg({
        type: 'err',
        text: err?.message || 'Gagal menyimpan refleksi. Pastikan kamu tercatat Hadir pada sesi ini.',
      });
    } finally {
      setSaving(false);
    }
  };

  const pendingCount = useMemo(
    () =>
      sessions.filter(
        (s) => s.attendanceEligibility === 'present' && s.withinWindow && !myReflections[s.id]
      ).length,
    [sessions, myReflections]
  );

  if (!className || (!loading && sessions.length === 0)) {
    return null;
  }

  return (
    <section className="bg-white rounded-2xl shadow-sm border border-gray-100 p-6">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-indigo-50 border border-indigo-100 flex items-center justify-center text-indigo-600 shrink-0">
            <MessageSquareHeart className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base font-bold text-gray-900">Refleksi &amp; Kepuasan Pembelajaran</h3>
            <p className="text-xs text-gray-500">
              100% Anonim · Khusus siswa yang tercatat Hadir · Guru &amp; KS hanya melihat persentase kelas.
            </p>
          </div>
        </div>

        {pendingCount > 0 && (
          <span className="px-2.5 py-1 rounded-full bg-amber-50 text-amber-800 border border-amber-200 text-xs font-bold">
            {pendingCount} sesi belum direfleksi
          </span>
        )}
      </div>

      {loading ? (
        <div className="h-20 rounded-xl bg-gray-50 animate-pulse" />
      ) : (
        <div className="space-y-2.5">
          {sessions.map((sess) => {
            const ref = myReflections[sess.id];
            const isOpen = expandedSessionId === sess.id;
            const isPresent = sess.attendanceEligibility === 'present';
            const canFill = isPresent && sess.withinWindow;
            const satPct = ref ? computeSingleReflectionSatisfactionPercent(ref) : null;

            return (
              <div
                key={sess.id}
                className={`rounded-xl border transition-colors ${
                  !canFill
                    ? 'border-gray-200 bg-gray-50/70 opacity-80'
                    : isOpen
                      ? 'border-indigo-300 bg-indigo-50/30'
                      : ref
                        ? 'border-emerald-200/80 bg-emerald-50/20'
                        : 'border-amber-200/80 bg-amber-50/30'
                }`}
              >
                <button
                  type="button"
                  disabled={!canFill}
                  onClick={() => openSessionForm(sess)}
                  className="w-full px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-left disabled:cursor-not-allowed"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-bold text-gray-900">{sess.subject}</span>
                      {sess.pertemuan && (
                        <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-white border border-gray-200 text-gray-600">
                          Pert. {sess.pertemuan}
                        </span>
                      )}
                      <span className="text-xs text-gray-500">{formatDateId(sess.date)}</span>
                    </div>
                    <p className="text-xs text-gray-600 mt-0.5 truncate">
                      {sess.teacherName}
                      {sess.materi ? ` · ${sess.materi}` : ''}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {!isPresent ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-gray-100 text-gray-500 border border-gray-200 text-[11px] font-semibold">
                        <Lock className="w-3 h-3" />
                        {sess.attendanceEligibility === 'absent'
                          ? `Tidak Hadir (${sess.attendanceRawStatus || 'Absen'})`
                          : 'Tidak Terdaftar Hadir'}
                      </span>
                    ) : !sess.withinWindow ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-gray-100 text-gray-500 border border-gray-200 text-[11px] font-semibold">
                        <Clock className="w-3 h-3" />
                        {ref ? `Terkirim (${satPct}%)` : 'Batas 7 Hari Berakhir'}
                      </span>
                    ) : ref ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold border bg-emerald-50 text-emerald-700 border-emerald-200">
                        <CheckCircle2 className="w-3 h-3" />
                        Terkirim (Anonim)
                      </span>
                    ) : (
                      <span className="px-2.5 py-0.5 rounded-full bg-indigo-600 text-white text-[11px] font-bold">
                        Isi Refleksi
                      </span>
                    )}
                    {canFill &&
                      (isOpen ? (
                        <ChevronUp className="w-4 h-4 text-gray-400" />
                      ) : (
                        <ChevronDown className="w-4 h-4 text-gray-400" />
                      ))}
                  </div>
                </button>

                {isOpen && canFill && (
                  <div className="px-4 pb-4 pt-3 border-t border-indigo-100 space-y-4">
                    <div className="flex items-start gap-2 rounded-lg bg-emerald-50 border border-emerald-200 px-3 py-2 text-[11px] text-emerald-900">
                      <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                      <span>
                        <strong>100% Anonim &amp; Aman:</strong> Namamu tidak pernah ditampilkan ke Guru maupun Kepala Sekolah — mereka hanya melihat persentase kepuasan &amp; pemahaman kelas. Jika ingin bertanya langsung agar dibalas personal, gunakan menu <strong>Tanya Guru Mapel</strong>.
                      </span>
                    </div>

                    {/* 1. Pemahaman Materi (Quant Scale + Q1 Optional Note) */}
                    <div className="space-y-2 rounded-xl bg-white border border-gray-200 p-3">
                      <label className="block text-xs font-bold text-gray-800">
                        1. Pemahaman Materi — Seberapa paham kamu dengan penjelasan hari ini?
                      </label>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                        {UNDERSTANDING_OPTIONS.map((opt) => (
                          <button
                            key={opt.value}
                            type="button"
                            onClick={() => setUnderstanding(opt.value)}
                            className={`px-2.5 py-2 rounded-lg text-xs font-semibold border text-center transition-all ${
                              understanding === opt.value
                                ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                                : 'bg-gray-50 text-gray-700 border-gray-200 hover:bg-gray-100'
                            }`}
                          >
                            {opt.shortLabel}
                          </button>
                        ))}
                      </div>
                      <input
                        type="text"
                        value={easiestPartNote}
                        onChange={(e) => setEasiestPartNote(e.target.value)}
                        placeholder="Bagian mana dari penjelasan Bapak/Ibu hari ini yang paling mudah kamu pahami? (opsional)"
                        className="w-full border border-gray-200 rounded-lg px-3 py-1.5 text-xs bg-gray-50/70 focus:bg-white outline-none focus:border-indigo-500"
                      />
                    </div>

                    {/* 2. Kendala Belajar (Quant Barrier Chips + Q2 Optional Note) */}
                    <div className="space-y-2 rounded-xl bg-white border border-gray-200 p-3">
                      <label className="block text-xs font-bold text-gray-800">
                        2. Kendala Belajar — Apakah ada bagian yang membingungkan atau terlalu cepat?
                      </label>
                      <div className="flex flex-wrap gap-1.5">
                        {REFLECTION_BARRIER_OPTIONS.map((b) => {
                          const active = barrierTags.includes(b.id);
                          return (
                            <button
                              key={b.id}
                              type="button"
                              onClick={() => toggleBarrierTag(b.id)}
                              className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-colors ${
                                active
                                  ? b.id === 'tidak_ada'
                                    ? 'bg-emerald-600 text-white border-emerald-600'
                                    : 'bg-amber-600 text-white border-amber-600'
                                  : 'bg-gray-50 text-gray-600 border-gray-200 hover:bg-gray-100'
                              }`}
                            >
                              {b.label}
                            </button>
                          );
                        })}
                      </div>
                      <input
                        type="text"
                        value={confusionNote}
                        onChange={(e) => setConfusionNote(e.target.value)}
                        placeholder="Bagian mana yang menurutmu masih membingungkan atau terlalu cepat dijelaskan? (opsional)"
                        className="w-full border border-gray-200 rounded-lg px-3 py-1.5 text-xs bg-gray-50/70 focus:bg-white outline-none focus:border-indigo-500"
                      />
                    </div>

                    {/* 3. Metode Mengajar (Quant Method Chips + Pace) */}
                    <div className="space-y-2 rounded-xl bg-white border border-gray-200 p-3">
                      <label className="block text-xs font-bold text-gray-800">
                        3. Metode Mengajar — Aktivitas apa hari ini yang paling membantumu belajar?
                      </label>
                      <div className="flex flex-wrap gap-1.5">
                        {REFLECTION_METHOD_OPTIONS.map((m) => {
                          const active = helpfulMethodTags.includes(m.id);
                          return (
                            <button
                              key={m.id}
                              type="button"
                              onClick={() => toggleMethodTag(m.id)}
                              className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-colors ${
                                active
                                  ? 'bg-blue-600 text-white border-blue-600'
                                  : 'bg-gray-50 text-gray-600 border-gray-200 hover:bg-gray-100'
                              }`}
                            >
                              {m.label}
                            </button>
                          );
                        })}
                      </div>
                      <div className="pt-1 flex flex-wrap items-center gap-1.5">
                        <span className="text-[11px] font-semibold text-gray-500 mr-1">Ritme kelas:</span>
                        {PACE_OPTIONS.map((p) => (
                          <button
                            key={p.value}
                            type="button"
                            onClick={() => setPace(p.value)}
                            className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-colors ${
                              pace === p.value
                                ? 'bg-indigo-600 text-white border-indigo-600'
                                : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'
                            }`}
                          >
                            {p.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* 4. Kepuasan & Saran Pertemuan Berikutnya (3-Aspect Rubric + Q4 Optional Note) */}
                    <div className="space-y-2.5 rounded-xl bg-white border border-gray-200 p-3">
                      <p className="text-xs font-bold text-gray-800">
                        4. Kepuasan &amp; Saran untuk Pertemuan Berikutnya:
                      </p>
                      <div className="space-y-1.5">
                        {SATISFACTION_RUBRIC_ASPECTS.map((aspect) => {
                          const currentVal =
                            aspect.key === 'satisfactionClarity'
                              ? satisfactionClarity
                              : aspect.key === 'satisfactionAtmosphere'
                                ? satisfactionAtmosphere
                                : satisfactionRelevance;
                          const setVal =
                            aspect.key === 'satisfactionClarity'
                              ? setSatisfactionClarity
                              : aspect.key === 'satisfactionAtmosphere'
                                ? setSatisfactionAtmosphere
                                : setSatisfactionRelevance;
                          return (
                            <div
                              key={aspect.key}
                              className="rounded-lg bg-gray-50/70 border border-gray-200/80 p-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                            >
                              <div className="min-w-0">
                                <p className="text-xs font-bold text-gray-800">{aspect.label}</p>
                                <p className="text-[11px] text-gray-500">{aspect.hint}</p>
                              </div>
                              <div className="grid grid-cols-4 gap-1 shrink-0">
                                {SATISFACTION_SCALE_OPTIONS.map((opt) => (
                                  <button
                                    key={opt.value}
                                    type="button"
                                    onClick={() => setVal(opt.value)}
                                    className={`px-2 py-1 rounded-md text-[11px] font-bold border transition-all ${
                                      currentVal === opt.value
                                        ? 'bg-indigo-600 text-white border-indigo-600 shadow-2xs'
                                        : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-100'
                                    }`}
                                  >
                                    {opt.label}
                                  </button>
                                ))}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                      <input
                        type="text"
                        value={nextMeetingSuggestion}
                        onChange={(e) => setNextMeetingSuggestion(e.target.value)}
                        placeholder="Satu hal yang bisa Bapak/Ibu lakukan pada pertemuan berikutnya agar belajarmu lebih nyaman adalah... (opsional)"
                        className="w-full border border-gray-200 rounded-lg px-3 py-1.5 text-xs bg-gray-50/70 focus:bg-white outline-none focus:border-indigo-500"
                      />
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                      <span className="text-[11px] text-gray-500">
                        1 suara per pertemuan · Terverifikasi Hadir
                      </span>

                      <button
                        type="button"
                        onClick={() => handleSave(sess)}
                        disabled={saving}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold transition-colors disabled:opacity-50"
                      >
                        <Send className="w-3.5 h-3.5" />
                        <span>{saving ? 'Mengirim...' : ref ? 'Perbarui Refleksi' : 'Kirim Refleksi Anonim'}</span>
                      </button>
                    </div>

                    {feedbackMsg && (
                      <p
                        className={`text-xs font-semibold ${
                          feedbackMsg.type === 'ok' ? 'text-emerald-700' : 'text-rose-700'
                        }`}
                      >
                        {feedbackMsg.text}
                      </p>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
