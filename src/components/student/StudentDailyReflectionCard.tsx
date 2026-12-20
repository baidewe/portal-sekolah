import React, { useEffect, useState, useMemo, useCallback } from 'react';
import {
  MessageSquareHeart,
  CheckCircle2,
  Send,
  ChevronDown,
  ChevronUp,
  EyeOff,
  Reply,
  Sparkles,
} from 'lucide-react';
import { collection, getDocs } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import {
  UNDERSTANDING_OPTIONS,
  PACE_OPTIONS,
  listLessonReflections,
  saveLessonReflection,
  matchTenantScope,
  type LessonReflection,
  type UnderstandingLevel,
  type LessonPaceMood,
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

  // Active form state
  const [understanding, setUnderstanding] = useState<UnderstandingLevel>(3);
  const [pace, setPace] = useState<LessonPaceMood>('menyenangkan');
  const [confusionNote, setConfusionNote] = useState('');
  const [questionToTeacher, setQuestionToTeacher] = useState('');
  const [isAnonymous, setIsAnonymous] = useState(false);
  const [saving, setSaving] = useState(false);
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    if (!studentId || !className) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const [attSnap, refs] = await Promise.all([
        getDocs(collection(db, 'attendance_logs')),
        listLessonReflections(tenantId),
      ]);

      const normCls = className.trim().toLowerCase();
      const recentSessions: RecentClassSession[] = attSnap.docs
        .map((d) => ({ id: d.id, ...(d.data() as any) }))
        .filter((log) => {
          if (!matchTenantScope(log, tenantId)) return false;
          const logCls = String(log.className || log.kelas || '').trim().toLowerCase();
          return logCls === normCls && Boolean(log.date || log.tanggal);
        })
        .map((log) => ({
          id: log.id,
          date: String(log.date || log.tanggal || '').slice(0, 10),
          className: String(log.className || log.kelas || className),
          subject: String(log.subject || log.mapel || 'Pelajaran'),
          pertemuan: log.pertemuan ? String(log.pertemuan) : undefined,
          materi: log.materi ? String(log.materi) : undefined,
          teacherId: String(log.teacherId || ''),
          teacherName: String(log.teacherName || 'Guru Mapel'),
        }))
        .sort((a, b) => b.date.localeCompare(a.date))
        .slice(0, 6);

      const refMap: Record<string, LessonReflection> = {};
      for (const r of refs) {
        if (r.studentId === studentId) {
          refMap[r.attendanceLogId] = r;
        }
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
    if (expandedSessionId === sess.id) {
      setExpandedSessionId(null);
      return;
    }
    const existing = myReflections[sess.id];
    setUnderstanding((existing?.understanding as UnderstandingLevel) || 3);
    setPace(existing?.pace || 'menyenangkan');
    setConfusionNote(existing?.confusionNote || '');
    setQuestionToTeacher(existing?.questionToTeacher || '');
    setIsAnonymous(Boolean(existing?.isAnonymous));
    setFeedbackMsg(null);
    setExpandedSessionId(sess.id);
  };

  const handleSave = async (sess: RecentClassSession) => {
    if (!studentId || saving) return;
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
        isAnonymous,
        understanding,
        pace,
        confusionNote: confusionNote.trim(),
        questionToTeacher: questionToTeacher.trim(),
        teacherReply: existing?.teacherReply,
        teacherRepliedAt: existing?.teacherRepliedAt,
        createdAt: existing?.createdAt,
      });
      setMyReflections((prev) => ({ ...prev, [sess.id]: saved }));
      setFeedbackMsg('Refleksi tersimpan dan langsung terkirim ke guru mapel.');
      setTimeout(() => {
        setExpandedSessionId(null);
        setFeedbackMsg(null);
      }, 900);
    } catch (err) {
      console.error('Error saving lesson reflection:', err);
      setFeedbackMsg('Gagal menyimpan refleksi. Coba lagi.');
    } finally {
      setSaving(false);
    }
  };

  const pendingCount = useMemo(
    () => sessions.filter((s) => !myReflections[s.id]).length,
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
            <h3 className="text-base font-bold text-gray-900">Refleksi Pembelajaran Kelas</h3>
            <p className="text-xs text-gray-500">
              Beri umpan balik singkat ke guru agar materi berikutnya makin pas untuk kelasmu.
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
            const uMeta = ref
              ? UNDERSTANDING_OPTIONS.find((o) => o.value === ref.understanding)
              : null;

            return (
              <div
                key={sess.id}
                className={`rounded-xl border transition-colors ${
                  isOpen
                    ? 'border-indigo-300 bg-indigo-50/30'
                    : ref
                      ? 'border-gray-200 bg-gray-50/40'
                      : 'border-amber-200/80 bg-amber-50/30'
                }`}
              >
                <button
                  type="button"
                  onClick={() => openSessionForm(sess)}
                  className="w-full px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-left"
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
                    {ref?.teacherReply && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-800 text-[11px] font-bold">
                        <Reply className="w-3 h-3" />
                        Dibalas Guru
                      </span>
                    )}
                    {ref && uMeta ? (
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${uMeta.badgeClass}`}
                      >
                        <CheckCircle2 className="w-3 h-3" />
                        {uMeta.shortLabel}
                      </span>
                    ) : (
                      <span className="px-2.5 py-0.5 rounded-full bg-indigo-600 text-white text-[11px] font-bold">
                        Isi Refleksi
                      </span>
                    )}
                    {isOpen ? (
                      <ChevronUp className="w-4 h-4 text-gray-400" />
                    ) : (
                      <ChevronDown className="w-4 h-4 text-gray-400" />
                    )}
                  </div>
                </button>

                {/* Teacher's reply preview even when collapsed */}
                {!isOpen && ref?.teacherReply && (
                  <div className="mx-4 mb-3 px-3 py-2 rounded-lg bg-indigo-50 border border-indigo-200/80 text-xs text-indigo-950">
                    <span className="font-bold text-indigo-700">Balasan {sess.teacherName}: </span>
                    {ref.teacherReply}
                  </div>
                )}

                {isOpen && (
                  <div className="px-4 pb-4 pt-2 border-t border-indigo-100 space-y-3.5">
                    {ref?.teacherReply && (
                      <div className="px-3 py-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-950">
                        <p className="font-bold text-emerald-800 flex items-center gap-1 mb-0.5">
                          <Sparkles className="w-3.5 h-3.5" />
                          Balasan dari {sess.teacherName}
                        </p>
                        <p>{ref.teacherReply}</p>
                      </div>
                    )}

                    {/* 1. Understanding level */}
                    <div>
                      <label className="block text-xs font-bold text-gray-700 mb-1.5">
                        Seberapa paham kamu dengan materi hari ini?
                      </label>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                        {UNDERSTANDING_OPTIONS.map((opt) => (
                          <button
                            key={opt.value}
                            type="button"
                            onClick={() => setUnderstanding(opt.value)}
                            className={`px-2.5 py-2 rounded-lg text-xs font-semibold border text-center transition-all ${
                              understanding === opt.value
                                ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                                : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50'
                            }`}
                          >
                            {opt.shortLabel}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* 2. Pace & mood */}
                    <div>
                      <label className="block text-xs font-bold text-gray-700 mb-1.5">
                        Suasana &amp; ritme belajar di kelas:
                      </label>
                      <div className="flex flex-wrap gap-2">
                        {PACE_OPTIONS.map((p) => (
                          <button
                            key={p.value}
                            type="button"
                            onClick={() => setPace(p.value)}
                            className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors ${
                              pace === p.value
                                ? 'bg-blue-600 text-white border-blue-600'
                                : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'
                            }`}
                          >
                            {p.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* 3. Optional note & question */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-gray-700 mb-1">
                          Bagian yang masih membingungkan (opsional)
                        </label>
                        <input
                          type="text"
                          value={confusionNote}
                          onChange={(e) => setConfusionNote(e.target.value)}
                          placeholder="Contoh: masih bingung rumus bagian kedua..."
                          className="w-full border border-gray-300 rounded-lg px-3 py-1.5 text-xs bg-white outline-none focus:border-indigo-500"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-gray-700 mb-1">
                          Pertanyaan langsung ke guru (opsional)
                        </label>
                        <input
                          type="text"
                          value={questionToTeacher}
                          onChange={(e) => setQuestionToTeacher(e.target.value)}
                          placeholder="Tulis pertanyaan agar dibalas guru di sini..."
                          className="w-full border border-gray-300 rounded-lg px-3 py-1.5 text-xs bg-white outline-none focus:border-indigo-500"
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                      <label className="inline-flex items-center gap-2 text-xs text-gray-600 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={isAnonymous}
                          onChange={(e) => setIsAnonymous(e.target.checked)}
                          className="rounded border-gray-300 text-indigo-600 focus:ring-indigo-500"
                        />
                        <EyeOff className="w-3.5 h-3.5 text-gray-400" />
                        <span>Kirim sebagai anonim (nama disembunyikan di layar guru)</span>
                      </label>

                      <button
                        type="button"
                        onClick={() => handleSave(sess)}
                        disabled={saving}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold transition-colors disabled:opacity-50"
                      >
                        <Send className="w-3.5 h-3.5" />
                        <span>{saving ? 'Mengirim...' : ref ? 'Perbarui Refleksi' : 'Kirim Refleksi'}</span>
                      </button>
                    </div>

                    {feedbackMsg && (
                      <p className="text-xs font-semibold text-emerald-700">{feedbackMsg}</p>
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
