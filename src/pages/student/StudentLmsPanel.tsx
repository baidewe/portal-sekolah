import React, { Suspense, useEffect, useState } from 'react';
import {
  BookOpen,
  ClipboardList,
  CheckCircle2,
  Clock,
  ExternalLink,
  ArrowLeft,
  Send,
  Award,
  X,
  Upload,
  RefreshCw,
  Sparkles,
} from 'lucide-react';
import { useTenant } from '../../foundation/tenant/TenantContext';
import type { BookSummary } from '../../components/lms-book/types';
import {
  isGoogleDriveUrl,
  isAllowedProjectVideoUrl,
  validateStudentSubmissionLinks,
  type LmsAssignmentMetadata,
} from '../../domains/academic/lmsAssignmentUtils';

const FlipbookReaderModal = React.lazy(
  () => import('../../components/lms-book/FlipbookReaderModal')
);

interface StudentLmsPanelProps {
  profile: any;
}

export default function StudentLmsPanel({ profile }: StudentLmsPanelProps) {
  const { activeTenant } = useTenant();
  const tenantId = activeTenant?.id || '';

  const [loading, setLoading] = useState(true);
  const [overview, setOverview] = useState<any>(null);
  const [activeRoomId, setActiveRoomId] = useState<string | null>(null);
  const [roomDetail, setRoomDetail] = useState<any>(null);
  const [roomBooks, setRoomBooks] = useState<BookSummary[]>([]);
  const [loadingRoom, setLoadingRoom] = useState(false);
  const [activeBookId, setActiveBookId] = useState<string | null>(null);

  // Assignment runner modal
  const [activeAssId, setActiveAssId] = useState<string | null>(null);
  const [assDetail, setAssDetail] = useState<any>(null);
  const [loadingAss, setLoadingAss] = useState(false);
  const [answersMap, setAnswersMap] = useState<Record<string, string>>({});
  const [textResponse, setTextResponse] = useState('');
  const [attachmentUrl, setAttachmentUrl] = useState('');
  const [videoLinkUrl, setVideoLinkUrl] = useState('');
  const [groupMembers, setGroupMembers] = useState('');
  const [reflectionNote, setReflectionNote] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadOverview = async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ tenantId });
      if (profile?.className) qs.set('className', profile.className);
      const res = await fetch(`/api/lms/student/overview?${qs.toString()}`, { credentials: 'include' });
      const json = await res.json().catch(() => null);
      if (res.ok && json?.success) {
        setOverview(json);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (profile?.uid) loadOverview();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile?.uid, profile?.className, tenantId]);

  const loadRoomBooks = async (roomId: string) => {
    try {
      const res = await fetch(
        `/api/lms/books/room/${encodeURIComponent(roomId)}?tenantId=${encodeURIComponent(tenantId)}&viewAs=student`,
        { credentials: 'include' }
      );
      const json = await res.json().catch(() => null);
      if (res.ok && json?.success) {
        setRoomBooks(json.books || []);
      } else {
        setRoomBooks([]);
      }
    } catch {
      setRoomBooks([]);
    }
  };

  const openRoom = async (roomId: string) => {
    setActiveRoomId(roomId);
    setLoadingRoom(true);
    try {
      const [res] = await Promise.all([
        fetch(
          `/api/lms/rooms/${encodeURIComponent(roomId)}/detail?tenantId=${encodeURIComponent(tenantId)}&viewAs=student`,
          { credentials: 'include' }
        ),
        loadRoomBooks(roomId),
      ]);
      const json = await res.json().catch(() => null);
      if (res.ok && json?.success) {
        setRoomDetail(json);
      } else {
        alert(json?.error || 'Gagal membuka kelas.');
        setActiveRoomId(null);
      }
    } finally {
      setLoadingRoom(false);
    }
  };

  const handleMarkMaterialRead = async (materialId: string) => {
    try {
      await fetch(`/api/lms/materials/${encodeURIComponent(materialId)}/progress`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ tenantId }),
      });
      if (activeRoomId) await openRoom(activeRoomId);
      loadOverview();
    } catch {
      // ignore
    }
  };

  const openAssignment = async (assId: string) => {
    setActiveAssId(assId);
    setLoadingAss(true);
    try {
      const res = await fetch(
        `/api/lms/assignments/${encodeURIComponent(assId)}?tenantId=${encodeURIComponent(tenantId)}&viewAs=student`,
        { credentials: 'include' }
      );
      const json = await res.json().catch(() => null);
      if (res.ok && json?.success) {
        setAssDetail(json);
        const initAns: Record<string, string> = {};
        if (json.mySubmission?.answers) {
          json.mySubmission.answers.forEach((a: any) => {
            initAns[a.questionId] = a.answerText || '';
          });
        }
        setAnswersMap(initAns);
        setTextResponse(json.mySubmission?.textResponse || '');
        setAttachmentUrl(json.mySubmission?.attachmentUrl || '');
        setVideoLinkUrl(json.mySubmission?.metadata?.videoLinkUrl || '');
        setGroupMembers(json.mySubmission?.metadata?.groupMembers || '');
        setReflectionNote(json.mySubmission?.metadata?.reflectionNote || '');
      } else {
        alert(json?.error || 'Gagal memuat soal tugas.');
        setActiveAssId(null);
      }
    } finally {
      setLoadingAss(false);
    }
  };

  const handleSubmitAssignment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeAssId || !assDetail?.assignment) return;

    const assMeta: LmsAssignmentMetadata = assDetail.assignment.metadata || {};
    const check = validateStudentSubmissionLinks({
      assignmentType: String(assDetail.assignment.assignmentType || 'task'),
      metadata: assMeta,
      attachmentUrl,
      videoLinkUrl,
      textResponse,
      hasQuestions: (assDetail.questions || []).length > 0,
    });
    if (!check.ok) {
      alert(check.error || 'Tautan Google Drive belum valid.');
      return;
    }

    setSubmitting(true);
    try {
      const answers = Object.entries(answersMap).map(([questionId, answerText]) => ({
        questionId,
        answerText,
      }));
      const res = await fetch(`/api/lms/assignments/${encodeURIComponent(activeAssId)}/submit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          tenantId,
          textResponse:
            assMeta.submissionMode === 'offline_class' && !textResponse.trim()
              ? 'Sudah dikerjakan — dikumpulkan secara fisik di kelas.'
              : textResponse,
          attachmentUrl,
          answers,
          submissionMetadata: {
            ...(videoLinkUrl.trim() ? { videoLinkUrl: videoLinkUrl.trim() } : {}),
            ...(groupMembers.trim() ? { groupMembers: groupMembers.trim() } : {}),
            ...(reflectionNote.trim() ? { reflectionNote: reflectionNote.trim() } : {}),
          },
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        alert(json?.error || 'Gagal mengumpulkan jawaban.');
        return;
      }
      if (json.physicalVerification === 'pending_teacher_check') {
        alert(
          'Laporan pengumpulan tugas fisik berhasil dicatat! Stempel waktu Anda sudah dikunci dan guru telah diberi notifikasi untuk memverifikasi (poin disiplin cair otomatis setelah guru mengonfirmasi).'
        );
      } else if (json.status === 'graded') {
        const ptsText = json.disciplinePointsAwarded ? ` (+${json.disciplinePointsAwarded} Poin Disiplin)` : '';
        alert(`Jawaban berhasil dikumpulkan! Skor otomatis Anda: ${json.finalScore} / ${json.maxScore}${ptsText}`);
      } else {
        const ptsText = json.disciplinePointsAwarded ? ` (+${json.disciplinePointsAwarded} Poin Disiplin)` : '';
        alert(`Tugas berhasil dikumpulkan${ptsText} dan menunggu penilaian guru.`);
      }
      await openAssignment(activeAssId);
      if (activeRoomId) await openRoom(activeRoomId);
      loadOverview();
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="bg-white rounded-2xl p-12 flex justify-center border border-gray-100">
        <div className="animate-spin h-8 w-8 border-4 border-blue-500 rounded-full border-t-transparent" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {!activeRoomId ? (
        <>
          <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-lg font-bold text-gray-900 flex items-center gap-2">
                  <BookOpen className="w-5 h-5 text-blue-600" />
                  Kelas Digital — Kelas {overview?.className || profile?.className || '-'}
                </h3>
                <p className="text-xs text-gray-500 mt-0.5">
                  Akses materi pelajaran, LKPD, tugas, dan kuis dari guru mata pelajaran kelas Anda.
                </p>
              </div>
              <button
                type="button"
                onClick={loadOverview}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-gray-200 text-xs font-semibold text-gray-600 hover:bg-gray-50"
              >
                <RefreshCw className="w-3.5 h-3.5" /> Segarkan
              </button>
            </div>

            {(overview?.rooms || []).length === 0 ? (
              <div className="bg-gray-50 border border-dashed border-gray-200 rounded-xl p-10 text-center text-sm text-gray-500">
                Belum ada ruang kelas digital yang dibuka oleh guru untuk kelas Anda.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {overview.rooms.map((r: any) => (
                  <div
                    key={r.id}
                    onClick={() => openRoom(r.id)}
                    className="cursor-pointer bg-white border border-gray-200 hover:border-blue-400 rounded-xl p-4 shadow-2xs hover:shadow-md transition-all flex flex-col justify-between"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2 mb-2">
                        <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-blue-50 text-blue-700">
                          {r.className}
                        </span>
                        {r.pendingAssignmentCount > 0 && (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">
                            {r.pendingAssignmentCount} Tugas Belum
                          </span>
                        )}
                      </div>
                      <h4 className="font-bold text-gray-900 text-base">{r.subject}</h4>
                      <p className="text-xs text-gray-500 mt-0.5">{r.teacherName}</p>
                    </div>
                    <div className="mt-4 pt-3 border-t border-gray-100 flex items-center justify-between text-xs text-gray-600">
                      <span>
                        Materi: <strong>{r.completedMaterialCount}/{r.materialCount}</strong>
                      </span>
                      <span>
                        Tugas: <strong>{r.assignmentCount}</strong>
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Tugas & Kuis Semua Mapel */}
          {(overview?.upcomingAssignments || []).length > 0 && (
            <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-6 space-y-4">
              <h4 className="font-bold text-gray-900 flex items-center gap-2 text-base">
                <ClipboardList className="w-5 h-5 text-indigo-600" />
                Daftar Tugas &amp; Kuis Kelas Anda
              </h4>
              <div className="divide-y divide-gray-100">
                {overview.upcomingAssignments.map((a: any) => (
                  <div key={a.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-indigo-50 text-indigo-700">
                          {a.subject}
                        </span>
                        {a.dueDate && (
                          <span className="text-xs text-amber-700 font-medium flex items-center gap-1">
                            <Clock className="w-3 h-3" /> Tenggat: {new Date(a.dueDate).toLocaleDateString('id-ID')}
                          </span>
                        )}
                      </div>
                      <p className="font-bold text-gray-900 text-sm mt-1">{a.title}</p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {a.submissionStatus === 'graded' ? (
                        <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-700">
                          Nilai: {a.finalScore}/{a.maxScore}
                        </span>
                      ) : a.submissionStatus === 'submitted' ? (
                        <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-blue-100 text-blue-700">
                          Sudah Dikumpulkan
                        </span>
                      ) : (
                        <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-amber-100 text-amber-800">
                          Belum Dikerjakan
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => openAssignment(a.id)}
                        className="px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold"
                      >
                        {a.submissionStatus === 'pending' ? 'Kerjakan' : 'Lihat Detail'}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      ) : (
        <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-6 space-y-6">
          <div className="flex items-center gap-3 border-b border-gray-100 pb-4">
            <button
              type="button"
              onClick={() => {
                setActiveRoomId(null);
                setRoomDetail(null);
              }}
              className="p-2 rounded-lg border border-gray-200 hover:bg-gray-50 text-gray-600"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div>
              <h3 className="text-lg font-bold text-gray-900">
                {roomDetail?.room?.subject || 'Memuat...'} — Kelas {roomDetail?.room?.className || '-'}
              </h3>
              <p className="text-xs text-gray-500">Pengajar: {roomDetail?.room?.teacherName || '-'}</p>
            </div>
          </div>

          {loadingRoom || !roomDetail ? (
            <div className="py-10 text-center text-sm text-gray-500">Memuat materi &amp; tugas...</div>
          ) : (
            <div className="space-y-6">
              {/* BUKU DIGITAL INTERAKTIF (PHASE 2) */}
              {roomBooks.length > 0 && (
                <div className="space-y-3">
                  <h4 className="font-bold text-gray-900 text-sm flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-violet-600" />
                    Buku Digital Interaktif &amp; Simulasi ({roomBooks.length})
                  </h4>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {roomBooks.map((b) => (
                      <div
                        key={b.id}
                        className="border border-violet-200 bg-gradient-to-br from-violet-50/70 to-indigo-50/40 rounded-xl p-4 flex flex-col justify-between gap-3"
                      >
                        <div>
                          <div className="flex items-center justify-between gap-2 mb-1">
                            <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-violet-100 text-violet-700">
                              Flipbook Interaktif • {b.pageCount} Hal
                            </span>
                            {(b.myProgressPercent || 0) > 0 && (
                              <span className="text-[11px] font-bold text-emerald-700">
                                {b.myProgressPercent}% dibaca
                              </span>
                            )}
                          </div>
                          <h5 className="font-bold text-gray-900 text-sm">{b.title}</h5>
                          {b.description && <p className="text-xs text-gray-600 mt-0.5 line-clamp-2">{b.description}</p>}
                          <div className="w-full h-1.5 bg-white/80 rounded-full overflow-hidden mt-2.5 border border-violet-100">
                            <div
                              className="h-full bg-violet-600 rounded-full transition-all"
                              style={{ width: `${Math.min(100, b.myProgressPercent || 0)}%` }}
                            />
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setActiveBookId(b.id)}
                          className="w-full py-2 rounded-lg bg-violet-600 hover:bg-violet-700 text-white text-xs font-bold flex items-center justify-center gap-1.5"
                        >
                          <BookOpen className="w-3.5 h-3.5" /> Buka Buku Interaktif
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Materi */}
              <div className="space-y-3">
                <h4 className="font-bold text-gray-900 text-sm flex items-center gap-2">
                  <BookOpen className="w-4 h-4 text-blue-600" />
                  Materi &amp; LKPD ({roomDetail.materials?.length || 0})
                </h4>
                {(roomDetail.materials || []).length === 0 ? (
                  <p className="text-xs text-gray-500 bg-gray-50 p-4 rounded-xl">Belum ada materi diunggah.</p>
                ) : (
                  roomDetail.materials.map((m: any) => (
                    <div key={m.id} className="border border-gray-200 rounded-xl p-4 space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="font-bold text-gray-900 text-sm">{m.title}</div>
                          {m.description && <p className="text-xs text-gray-600 mt-0.5">{m.description}</p>}
                        </div>
                        {m.isRead && (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 shrink-0">
                            ✓ Dibaca
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        {m.sourceType === 'interactive_book' && m.sourceRefId && (
                          <button
                            type="button"
                            onClick={() => setActiveBookId(m.sourceRefId)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-700 text-white text-xs font-bold"
                          >
                            <Sparkles className="w-3.5 h-3.5" /> Buka Flipbook Interaktif
                          </button>
                        )}
                        {m.fileUrl && (
                          <a
                            href={m.fileUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={() => handleMarkMaterialRead(m.id)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold"
                          >
                            <ExternalLink className="w-3.5 h-3.5" /> Buka Materi
                          </a>
                        )}
                        {!m.isRead && (
                          <button
                            type="button"
                            onClick={() => handleMarkMaterialRead(m.id)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-50 text-emerald-700 hover:bg-emerald-100 text-xs font-semibold"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" /> Tandai Selesai Baca
                          </button>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>

              {/* Tugas & Kuis */}
              <div className="space-y-3">
                <h4 className="font-bold text-gray-900 text-sm flex items-center gap-2">
                  <ClipboardList className="w-4 h-4 text-indigo-600" />
                  Tugas &amp; Kuis ({roomDetail.assignments?.length || 0})
                </h4>
                {(roomDetail.assignments || []).length === 0 ? (
                  <p className="text-xs text-gray-500 bg-gray-50 p-4 rounded-xl">Belum ada tugas/kuis.</p>
                ) : (
                  roomDetail.assignments.map((a: any) => (
                    <div key={a.id} className="border border-gray-200 rounded-xl p-4 space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="font-bold text-gray-900 text-sm">{a.title}</div>
                          {a.description && <p className="text-xs text-gray-600 mt-0.5">{a.description}</p>}
                          {a.dueDate && (
                            <p className="text-[11px] text-amber-700 font-semibold mt-1">
                              Tenggat: {new Date(a.dueDate).toLocaleDateString('id-ID')}
                            </p>
                          )}
                        </div>
                        {a.mySubmission?.status === 'graded' ? (
                          <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-700 shrink-0">
                            {a.mySubmission.finalScore}/{a.maxScore}
                          </span>
                        ) : a.mySubmission ? (
                          <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-blue-100 text-blue-700 shrink-0">
                            Terkumpul
                          </span>
                        ) : (
                          <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 shrink-0">
                            Belum
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => openAssignment(a.id)}
                        className="px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold"
                      >
                        {a.mySubmission ? 'Lihat Jawaban & Nilai' : 'Kerjakan Sekarang'}
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
            </div>
          )}
        </div>
      )}

      {/* MODAL PENGERJAAN / HASIL TUGAS & KUIS */}
      {activeAssId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-gray-100 flex items-center justify-between">
              <div>
                <h4 className="font-bold text-gray-900">{assDetail?.assignment?.title || 'Memuat...'}</h4>
                <p className="text-xs text-gray-500">
                  {assDetail?.assignment?.subject} • Skor Maks: {assDetail?.assignment?.maxScore || 100}
                </p>
              </div>
              <button onClick={() => setActiveAssId(null)} className="text-gray-400 hover:text-gray-600 p-1">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-5">
              {loadingAss || !assDetail ? (
                <div className="py-10 text-center text-sm text-gray-500">Memuat soal &amp; instruksi...</div>
              ) : (
                <form onSubmit={handleSubmitAssignment} className="space-y-5">
                  {assDetail.assignment.description && (
                    <div className="bg-blue-50 border border-blue-200 rounded-xl p-3.5 text-xs text-blue-900 whitespace-pre-wrap">
                      {assDetail.assignment.description}
                    </div>
                  )}

                  {/* Teacher LKS Reference, Prompt Screenshot/Drive & Project Rubric */}
                  {assDetail.assignment.metadata?.lksReference && (
                    <div className="bg-amber-50 border border-amber-200 rounded-xl px-3.5 py-2.5 text-xs text-amber-950 font-semibold">
                      Referensi LKS / Buku: {assDetail.assignment.metadata.lksReference}
                    </div>
                  )}

                  {assDetail.assignment.metadata?.promptAttachmentUrl && (
                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-2">
                      <p className="text-[11px] font-bold uppercase text-slate-600">Lampiran Soal / Panduan Guru</p>
                      {assDetail.assignment.metadata.promptAttachmentType === 'image' ? (
                        <a
                          href={assDetail.assignment.metadata.promptAttachmentUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="block"
                        >
                          <img
                            src={assDetail.assignment.metadata.promptAttachmentUrl}
                            alt="Lampiran soal guru"
                            className="max-h-72 rounded-lg border border-slate-200 bg-white"
                          />
                        </a>
                      ) : (
                        <a
                          href={assDetail.assignment.metadata.promptAttachmentUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-blue-200 text-xs font-bold text-blue-700 hover:bg-blue-50"
                        >
                          <ExternalLink className="w-3.5 h-3.5" /> Buka Lampiran Soal / Panduan
                        </a>
                      )}
                    </div>
                  )}

                  {Array.isArray(assDetail.assignment.metadata?.rubricCriteria) &&
                    assDetail.assignment.metadata.rubricCriteria.length > 0 && (
                      <div className="rounded-xl border border-indigo-200 bg-indigo-50/40 p-3.5 space-y-1.5">
                        <p className="text-[11px] font-bold uppercase text-indigo-800">
                          Kriteria Penilaian Proyek ({assDetail.assignment.metadata.workMode === 'group' ? 'Berkelompok' : 'Individu'})
                        </p>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs text-indigo-950">
                          {assDetail.assignment.metadata.rubricCriteria.map((c: any) => (
                            <div key={c.id} className="flex justify-between bg-white/80 rounded-lg px-2.5 py-1.5 border border-indigo-100">
                              <span>{c.label}</span>
                              <span className="font-bold text-indigo-700">{c.maxPoints} poin</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                  {assDetail.mySubmission?.status === 'graded' && (
                    <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <Award className="w-7 h-7 text-emerald-600 shrink-0" />
                        <div>
                          <p className="font-bold text-emerald-950 text-sm">
                            Nilai Akhir: {assDetail.mySubmission.finalScore} / {assDetail.mySubmission.maxScore}
                          </p>
                          {assDetail.mySubmission.teacherFeedback && (
                            <p className="text-xs text-emerald-800 mt-0.5">
                              Catatan Guru: "{assDetail.mySubmission.teacherFeedback}"
                            </p>
                          )}
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Questions list */}
                  {(assDetail.questions || []).length > 0 && (
                    <div className="space-y-4">
                      {assDetail.questions.map((q: any, idx: number) => {
                        const isGraded = assDetail.mySubmission?.status === 'graded';
                        const prevAns = assDetail.mySubmission?.answers?.find((a: any) => a.questionId === q.id);
                        return (
                          <div key={q.id} className="border border-gray-200 rounded-xl p-4 space-y-2.5 bg-gray-50/50">
                            <div className="flex items-start justify-between gap-2">
                              <p className="font-semibold text-sm text-gray-900">
                                {idx + 1}. {q.prompt}
                              </p>
                              <span className="text-[11px] font-bold text-gray-500 shrink-0">{q.points} poin</span>
                            </div>

                            {q.questionType === 'multiple_choice' && Array.isArray(q.options) ? (
                              <div className="space-y-1.5">
                                {q.options.map((opt: string, oIdx: number) => (
                                  <label
                                    key={oIdx}
                                    className={`flex items-center gap-2.5 p-2.5 rounded-lg border text-sm cursor-pointer ${
                                      answersMap[q.id] === opt
                                        ? 'bg-blue-50 border-blue-400 text-blue-950 font-medium'
                                        : 'bg-white border-gray-200 hover:bg-gray-50'
                                    }`}
                                  >
                                    <input
                                      type="radio"
                                      name={`q_${q.id}`}
                                      disabled={isGraded}
                                      checked={answersMap[q.id] === opt}
                                      onChange={() => setAnswersMap((p) => ({ ...p, [q.id]: opt }))}
                                    />
                                    <span>{opt}</span>
                                  </label>
                                ))}
                              </div>
                            ) : (
                              <textarea
                                rows={3}
                                disabled={isGraded}
                                value={answersMap[q.id] || ''}
                                onChange={(e) => setAnswersMap((p) => ({ ...p, [q.id]: e.target.value }))}
                                placeholder="Tulis jawaban Anda di sini..."
                                className="w-full border border-gray-300 rounded-lg p-2.5 text-sm bg-white disabled:bg-gray-100"
                              />
                            )}

                            {isGraded && prevAns && (
                              <div className="text-xs pt-1 flex items-center justify-between">
                                {prevAns.isCorrect !== null && (
                                  <span className={prevAns.isCorrect ? 'text-emerald-700 font-bold' : 'text-rose-700 font-bold'}>
                                    {prevAns.isCorrect ? '✓ Benar' : `✗ Kurang Tepat (Kunci: ${q.correctAnswer || '-'})`}
                                  </span>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* Task / PjBL Submission Form — Strictly Google Drive Link (Zero Server Media Upload) */}
                  {((assDetail.questions || []).length === 0 ||
                    assDetail.assignment.assignmentType === 'task' ||
                    assDetail.assignment.assignmentType === 'project') && (() => {
                    const meta: LmsAssignmentMetadata = assDetail.assignment.metadata || {};
                    const isProject = assDetail.assignment.assignmentType === 'project';
                    const isOffline = meta.submissionMode === 'offline_class';
                    const isDriveRequired = meta.submissionMode === 'drive_link' || (isProject && !isOffline);
                    const isGraded = assDetail.mySubmission?.status === 'graded';
                    const attachInvalid = Boolean(attachmentUrl.trim()) && !isGoogleDriveUrl(attachmentUrl);
                    const videoInvalid = Boolean(videoLinkUrl.trim()) && !isAllowedProjectVideoUrl(videoLinkUrl);

                    return (
                      <div className="space-y-3.5">
                        {isOffline && (() => {
                          const pVerif = assDetail.mySubmission?.metadata?.physicalVerification;
                          const ptsAwarded = assDetail.mySubmission?.metadata?.disciplinePointsAwarded;
                          return (
                            <div className="space-y-2">
                              <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3.5 text-xs text-emerald-900">
                                <strong>Pengumpulan Fisik / LKS di Kelas:</strong> Serahkan buku/LKS ke guru lalu klik <strong>Laporkan Sudah Kumpul</strong> di bawah. Waktu lapor Anda langsung dikunci secara adil; poin disiplin (<strong>+5 Tepat Waktu</strong> / <strong>+2 Terlambat</strong>) otomatis masuk setelah guru mengonfirmasi penerimaan buku.
                              </div>
                              {pVerif === 'pending_teacher_check' && (
                                <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-xs text-amber-900 font-medium">
                                  ⏳ <strong>Menunggu Verifikasi Guru</strong> — Waktu pengumpulan terkunci pada{' '}
                                  {assDetail.mySubmission?.submittedAt
                                    ? new Date(assDetail.mySubmission.submittedAt).toLocaleString('id-ID')
                                    : '-'}
                                  . Guru sudah menerima notifikasi untuk mengecek buku Anda.
                                </div>
                              )}
                              {pVerif === 'confirmed' && (
                                <div className="rounded-xl bg-teal-50 border border-teal-200 p-3 text-xs text-teal-900 font-semibold">
                                  ✓ <strong>Diterima Guru</strong>
                                  {ptsAwarded ? ` (+${ptsAwarded} Poin Disiplin telah masuk ke Total Poin Anda!)` : ' — Pengumpulan fisik sudah dikonfirmasi.'}
                                </div>
                              )}
                              {pVerif === 'rejected' && (
                                <div className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs text-rose-900 font-medium">
                                  ✕ <strong>Belum Diterima Guru:</strong>{' '}
                                  {assDetail.mySubmission?.teacherFeedback ||
                                    'Buku/LKS belum ditemukan di meja guru. Serahkan buku ke guru lalu klik laporkan ulang di bawah.'}
                                </div>
                              )}
                            </div>
                          );
                        })()}

                        {isProject && meta.workMode === 'group' && (
                          <div>
                            <label className="block text-xs font-bold text-gray-700 mb-1">
                              Nama Anggota Kelompok
                            </label>
                            <input
                              type="text"
                              disabled={isGraded}
                              value={groupMembers}
                              onChange={(e) => setGroupMembers(e.target.value)}
                              placeholder="Contoh: Alya Putri, Bagas Pratama, Dimas Aditya"
                              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-xs disabled:bg-gray-100"
                            />
                          </div>
                        )}

                        {!isOffline && (
                          <div className="space-y-1.5">
                            <label className="block text-xs font-bold text-gray-700">
                              {isProject
                                ? 'Tautan Google Drive Foto Karya / Laporan Proyek'
                                : 'Tautan Google Drive Foto / PDF Pekerjaan'}{' '}
                              {isDriveRequired ? <span className="text-rose-600">*</span> : '(Opsional)'}
                            </label>
                            <input
                              type="url"
                              required={isDriveRequired && !videoLinkUrl.trim()}
                              disabled={isGraded}
                              value={attachmentUrl}
                              onChange={(e) => setAttachmentUrl(e.target.value)}
                              placeholder="https://drive.google.com/file/d/... (Wajib link Google Drive)"
                              className={`w-full border rounded-lg px-3 py-2 text-xs disabled:bg-gray-100 ${
                                attachInvalid ? 'border-rose-400 bg-rose-50' : 'border-gray-300'
                              }`}
                            />
                            {attachInvalid ? (
                              <p className="text-[11px] font-semibold text-rose-600">
                                Tautan harus berasal dari Google Drive (drive.google.com atau docs.google.com).
                              </p>
                            ) : (
                              <p className="text-[11px] text-gray-500">
                                Unggah foto/dokumen ke Google Drive Anda → pilih <strong>Bagikan (Siapa saja yang memiliki link)</strong> → tempel tautan di sini.
                              </p>
                            )}
                          </div>
                        )}

                        {isProject && !isOffline && (
                          <div className="space-y-1.5">
                            <label className="block text-xs font-bold text-gray-700">
                              Tautan Video Uji Coba Proyek (Google Drive / YouTube Unlisted — Opsional)
                            </label>
                            <input
                              type="url"
                              disabled={isGraded}
                              value={videoLinkUrl}
                              onChange={(e) => setVideoLinkUrl(e.target.value)}
                              placeholder="https://drive.google.com/... atau https://youtu.be/..."
                              className={`w-full border rounded-lg px-3 py-2 text-xs disabled:bg-gray-100 ${
                                videoInvalid ? 'border-rose-400 bg-rose-50' : 'border-gray-300'
                              }`}
                            />
                            {videoInvalid && (
                              <p className="text-[11px] font-semibold text-rose-600">
                                Video proyek wajib memakai tautan Google Drive atau YouTube.
                              </p>
                            )}
                          </div>
                        )}

                        {isProject ? (
                          <div>
                            <label className="block text-xs font-bold text-gray-700 mb-1">
                              Refleksi Singkat Proyek (Bahan, Kendala Uji Coba &amp; Perbaikan)
                            </label>
                            <textarea
                              rows={3}
                              disabled={isGraded}
                              value={reflectionNote}
                              onChange={(e) => setReflectionNote(e.target.value)}
                              placeholder="Ceritakan bahan yang dipakai, hasil uji coba (mis: jarak luncur/beban), kendala, dan perbaikan yang dilakukan..."
                              className="w-full border border-gray-300 rounded-xl p-3 text-xs disabled:bg-gray-100"
                            />
                          </div>
                        ) : (
                          <div>
                            <label className="block text-xs font-bold text-gray-700 mb-1">
                              {isOffline ? 'Catatan Tambahan untuk Guru (Opsional)' : 'Jawaban / Catatan Singkat'}
                            </label>
                            <textarea
                              rows={isOffline ? 2 : 3}
                              disabled={isGraded}
                              value={textResponse}
                              onChange={(e) => setTextResponse(e.target.value)}
                              placeholder={
                                isOffline
                                  ? 'Opsional: catat kendala atau nomor soal yang belum dipahami...'
                                  : 'Tulis ringkasan jawaban atau keterangan lampiran Google Drive Anda...'
                              }
                              className="w-full border border-gray-300 rounded-xl p-3 text-xs disabled:bg-gray-100"
                            />
                          </div>
                        )}
                      </div>
                    );
                  })()}

                  <div className="pt-3 border-t border-gray-100 flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setActiveAssId(null)}
                      className="px-4 py-2 rounded-xl border border-gray-300 text-xs font-semibold text-gray-700"
                    >
                      Tutup
                    </button>
                    {assDetail.mySubmission?.status !== 'graded' && (
                      <button
                        type="submit"
                        disabled={submitting}
                        className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold disabled:opacity-50"
                      >
                        <Send className="w-3.5 h-3.5" />
                        {submitting
                          ? 'Mengirim...'
                          : assDetail.assignment.metadata?.submissionMode === 'offline_class'
                            ? assDetail.mySubmission?.metadata?.physicalVerification === 'rejected'
                              ? 'Laporkan Ulang Sudah Kumpul'
                              : assDetail.mySubmission?.metadata?.physicalVerification === 'pending_teacher_check'
                                ? 'Perbarui Catatan Laporan'
                                : 'Laporkan Sudah Kumpulkan ke Guru'
                            : assDetail.mySubmission
                              ? 'Perbarui Jawaban'
                              : 'Kumpulkan Tugas'}
                      </button>
                    )}
                  </div>
                </form>
              )}
            </div>
          </div>
        </div>
      )}

      {/* LAZY-LOADED FLIPBOOK READER MODAL */}
      <Suspense
        fallback={
          activeBookId ? (
            <div className="fixed inset-0 z-50 bg-slate-900/80 flex items-center justify-center text-white text-sm">
              Membuka Flipbook Interaktif...
            </div>
          ) : null
        }
      >
        {activeBookId && (
          <FlipbookReaderModal
            bookId={activeBookId}
            tenantId={tenantId}
            viewAs="student"
            onClose={() => {
              setActiveBookId(null);
              if (activeRoomId) {
                loadRoomBooks(activeRoomId);
                openRoom(activeRoomId);
              }
              loadOverview();
            }}
            onProgressUpdated={() => {
              if (activeRoomId) loadRoomBooks(activeRoomId);
            }}
          />
        )}
      </Suspense>
    </div>
  );
}
