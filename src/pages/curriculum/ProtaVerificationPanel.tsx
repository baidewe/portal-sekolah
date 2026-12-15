import React, { useEffect, useMemo, useState } from 'react';
import {
  ClipboardCheck,
  Search,
  CheckCircle2,
  RotateCcw,
  ChevronDown,
  ChevronUp,
  BookOpen,
  Clock,
  AlertCircle,
  MessageSquare,
} from 'lucide-react';
import { collection, getDocs, doc, updateDoc } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { useAuth } from '../../contexts/AuthContext';
import { useTenant } from '../../foundation/tenant/TenantContext';

interface ProtaMaterial {
  id: string;
  title: string;
  targetJP: number;
  cpElement?: string;
  tp?: string;
}

interface ProtaDoc {
  id: string;
  tenantId?: string;
  teacherId: string;
  teacherName?: string;
  subject: string;
  className: string;
  phase?: string;
  academicYearName?: string;
  semesterName?: string;
  jpPerWeek?: number;
  effectiveWeeks?: number;
  availableJP?: number;
  totalPlannedJP?: number;
  materials?: ProtaMaterial[];
  status: 'DRAFT' | 'SUBMITTED' | 'VERIFIED';
  reviewNote?: string;
  verifiedBy?: string;
  verifiedAt?: number;
  reviewedBy?: string;
  reviewedAt?: number;
  updatedAt?: number;
}

interface ProtaVerificationPanelProps {
  isReadOnly?: boolean;
}

export default function ProtaVerificationPanel({ isReadOnly = false }: ProtaVerificationPanelProps) {
  const { profile } = useAuth();
  const { activeTenant } = useTenant();
  const tenantId = activeTenant?.id || '';

  const [docsList, setDocsList] = useState<ProtaDoc[]>([]);
  const [loading, setLoading] = useState(true);
  const [filterStatus, setFilterStatus] = useState<'ALL' | 'SUBMITTED' | 'VERIFIED' | 'DRAFT'>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [revisionDoc, setRevisionDoc] = useState<ProtaDoc | null>(null);
  const [revisionNote, setRevisionNote] = useState('');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const loadProtaDocs = async () => {
    setLoading(true);
    try {
      const snap = await getDocs(collection(db, 'prota_promes'));
      const list: ProtaDoc[] = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as any) }))
        .filter((item) => !tenantId || !item.tenantId || item.tenantId === tenantId)
        .sort((a, b) => Number(b.updatedAt || 0) - Number(a.updatedAt || 0));
      setDocsList(list);
    } catch (err) {
      console.error('Failed loading prota_promes for verification:', err);
      setFeedback({ type: 'error', text: 'Gagal memuat daftar Prota & Promes guru.' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadProtaDocs();
  }, [tenantId]);

  const counts = useMemo(() => {
    return {
      all: docsList.length,
      submitted: docsList.filter((d) => d.status === 'SUBMITTED').length,
      verified: docsList.filter((d) => d.status === 'VERIFIED').length,
      draft: docsList.filter((d) => d.status === 'DRAFT').length,
    };
  }, [docsList]);

  const filteredDocs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return docsList.filter((d) => {
      if (filterStatus !== 'ALL' && d.status !== filterStatus) return false;
      if (!q) return true;
      return (
        String(d.teacherName || '').toLowerCase().includes(q) ||
        String(d.subject || '').toLowerCase().includes(q) ||
        String(d.className || '').toLowerCase().includes(q)
      );
    });
  }, [docsList, filterStatus, searchQuery]);

  const handleApprove = async (item: ProtaDoc) => {
    if (isReadOnly) return;
    setProcessingId(item.id);
    setFeedback(null);
    try {
      const now = Date.now();
      const reviewer = profile?.name || profile?.displayName || profile?.email || 'Waka Kurikulum';
      await updateDoc(doc(db, 'prota_promes', item.id), {
        status: 'VERIFIED',
        verifiedBy: reviewer,
        verifiedAt: now,
        reviewedBy: reviewer,
        reviewedAt: now,
        reviewNote: '',
      });
      setDocsList((prev) =>
        prev.map((d) =>
          d.id === item.id
            ? { ...d, status: 'VERIFIED', verifiedBy: reviewer, verifiedAt: now, reviewNote: '' }
            : d
        )
      );
      setFeedback({
        type: 'success',
        text: `Prota/Promes ${item.subject} (${item.className}) milik ${item.teacherName || 'Guru'} berhasil disetujui (VERIFIED).`,
      });
    } catch (err: any) {
      console.error('Failed approving prota_promes:', err);
      setFeedback({ type: 'error', text: err?.message || 'Gagal menyetujui Prota/Promes.' });
    } finally {
      setProcessingId(null);
    }
  };

  const handleConfirmRevision = async () => {
    if (!revisionDoc || isReadOnly) return;
    if (!revisionNote.trim()) {
      alert('Tuliskan catatan revisi agar guru mengetahui bagian yang perlu diperbaiki.');
      return;
    }
    setProcessingId(revisionDoc.id);
    setFeedback(null);
    try {
      const now = Date.now();
      const reviewer = profile?.name || profile?.displayName || profile?.email || 'Waka Kurikulum';
      await updateDoc(doc(db, 'prota_promes', revisionDoc.id), {
        status: 'DRAFT',
        reviewNote: revisionNote.trim(),
        reviewedBy: reviewer,
        reviewedAt: now,
      });
      setDocsList((prev) =>
        prev.map((d) =>
          d.id === revisionDoc.id
            ? { ...d, status: 'DRAFT', reviewNote: revisionNote.trim(), reviewedBy: reviewer, reviewedAt: now }
            : d
        )
      );
      setFeedback({
        type: 'success',
        text: `Prota/Promes ${revisionDoc.subject} (${revisionDoc.className}) dikembalikan ke guru untuk revisi.`,
      });
      setRevisionDoc(null);
      setRevisionNote('');
    } catch (err: any) {
      console.error('Failed requesting revision:', err);
      setFeedback({ type: 'error', text: err?.message || 'Gagal mengembalikan Prota/Promes untuk revisi.' });
    } finally {
      setProcessingId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Summary */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h3 className="text-lg font-bold text-gray-900 flex items-center gap-2">
            <ClipboardCheck className="w-5 h-5 text-blue-600" />
            Verifikasi Prota &amp; Promes Guru
          </h3>
          <p className="text-sm text-gray-500 mt-0.5">
            Tinjau distribusi bab &amp; kesesuaian alokasi JP kiriman guru sebelum disahkan (Separation of Duties RBAC: hanya Kurikulum yang dapat menyetujui status VERIFIED).
          </p>
        </div>
        <button
          type="button"
          onClick={loadProtaDocs}
          className="self-start md:self-auto px-3.5 py-2 text-xs font-semibold rounded-lg border border-gray-300 bg-white hover:bg-gray-50 text-gray-700"
        >
          Muat Ulang Data
        </button>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <button
          type="button"
          onClick={() => setFilterStatus('ALL')}
          className={`p-4 rounded-xl border text-left transition-colors ${
            filterStatus === 'ALL' ? 'bg-blue-50 border-blue-300' : 'bg-white border-gray-200 hover:bg-gray-50'
          }`}
        >
          <div className="text-xs text-gray-500 font-medium">Total Dokumen</div>
          <div className="text-2xl font-bold text-gray-900 mt-1">{counts.all}</div>
        </button>
        <button
          type="button"
          onClick={() => setFilterStatus('SUBMITTED')}
          className={`p-4 rounded-xl border text-left transition-colors ${
            filterStatus === 'SUBMITTED' ? 'bg-amber-50 border-amber-300' : 'bg-white border-gray-200 hover:bg-gray-50'
          }`}
        >
          <div className="text-xs text-amber-700 font-medium">Menunggu Verifikasi</div>
          <div className="text-2xl font-bold text-amber-800 mt-1">{counts.submitted}</div>
        </button>
        <button
          type="button"
          onClick={() => setFilterStatus('VERIFIED')}
          className={`p-4 rounded-xl border text-left transition-colors ${
            filterStatus === 'VERIFIED' ? 'bg-emerald-50 border-emerald-300' : 'bg-white border-gray-200 hover:bg-gray-50'
          }`}
        >
          <div className="text-xs text-emerald-700 font-medium">Disetujui (VERIFIED)</div>
          <div className="text-2xl font-bold text-emerald-800 mt-1">{counts.verified}</div>
        </button>
        <button
          type="button"
          onClick={() => setFilterStatus('DRAFT')}
          className={`p-4 rounded-xl border text-left transition-colors ${
            filterStatus === 'DRAFT' ? 'bg-slate-100 border-slate-300' : 'bg-white border-gray-200 hover:bg-gray-50'
          }`}
        >
          <div className="text-xs text-slate-600 font-medium">Masih Draft / Revisi</div>
          <div className="text-2xl font-bold text-slate-800 mt-1">{counts.draft}</div>
        </button>
      </div>

      {feedback && (
        <div
          className={`p-3.5 rounded-xl border text-sm flex items-center gap-2 ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-red-50 border-red-200 text-red-800'
          }`}
        >
          {feedback.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0 text-red-600" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Search */}
      <div className="relative max-w-md">
        <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Cari nama guru, mata pelajaran, atau kelas..."
          className="w-full pl-9 pr-3 py-2 text-sm border border-gray-300 rounded-lg outline-none focus:border-blue-500"
        />
      </div>

      {/* List */}
      {loading ? (
        <div className="py-12 text-center">
          <div className="animate-spin w-8 h-8 border-4 border-blue-500 border-t-transparent rounded-full mx-auto mb-2" />
          <p className="text-sm text-gray-500">Memuat Prota &amp; Promes guru...</p>
        </div>
      ) : filteredDocs.length === 0 ? (
        <div className="py-12 text-center bg-gray-50 rounded-xl border border-dashed border-gray-300">
          <BookOpen className="w-10 h-10 text-gray-400 mx-auto mb-2" />
          <p className="font-semibold text-gray-700">Belum ada dokumen Prota &amp; Promes yang sesuai filter.</p>
          <p className="text-xs text-gray-500 mt-1">
            Saat guru menekan &quot;Simpan &amp; Submit Promes&quot; di Dashboard Guru, dokumen akan muncul di sini untuk diverifikasi.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredDocs.map((item) => {
            const isOpen = expandedId === item.id;
            const mats = Array.isArray(item.materials) ? item.materials : [];
            const planned = item.totalPlannedJP ?? mats.reduce((s, m) => s + Number(m.targetJP || 0), 0);
            const avail = item.availableJP ?? 0;
            const jpBalanced = avail > 0 && planned === avail;

            return (
              <div key={item.id} className="bg-white border border-gray-200 rounded-xl shadow-sm overflow-hidden">
                <div className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-gray-900 text-sm">{item.subject}</span>
                      <span className="text-xs font-semibold px-2 py-0.5 rounded bg-blue-50 text-blue-700">
                        Kelas {item.className}
                      </span>
                      {item.phase && (
                        <span className="text-xs font-semibold px-2 py-0.5 rounded bg-indigo-50 text-indigo-700">
                          Fase {item.phase}
                        </span>
                      )}
                      <span
                        className={`text-xs font-bold px-2.5 py-0.5 rounded-full ${
                          item.status === 'VERIFIED'
                            ? 'bg-emerald-100 text-emerald-800'
                            : item.status === 'SUBMITTED'
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-gray-100 text-gray-600'
                        }`}
                      >
                        {item.status === 'SUBMITTED'
                          ? 'MENUNGGU VERIFIKASI'
                          : item.status === 'VERIFIED'
                            ? 'DISETUJUI (VERIFIED)'
                            : 'DRAFT'}
                      </span>
                    </div>
                    <div className="text-xs text-gray-600 flex flex-wrap items-center gap-x-3 gap-y-1">
                      <span>
                        Guru: <strong className="text-gray-900">{item.teacherName || item.teacherId}</strong>
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Clock className="w-3.5 h-3.5 text-gray-400" />
                        Alokasi: <strong className={jpBalanced ? 'text-emerald-700' : 'text-amber-700'}>{planned} / {avail} JP</strong> ({mats.length} bab)
                      </span>
                      {item.updatedAt && (
                        <span>Diperbarui: {new Date(item.updatedAt).toLocaleDateString('id-ID')}</span>
                      )}
                    </div>
                    {item.reviewNote && (
                      <div className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-2.5 py-1 inline-flex items-center gap-1.5 mt-1">
                        <MessageSquare className="w-3.5 h-3.5 shrink-0" />
                        <span>Catatan Revisi: {item.reviewNote}</span>
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setExpandedId(isOpen ? null : item.id)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-lg border border-gray-200 bg-gray-50 hover:bg-gray-100 text-gray-700"
                    >
                      <span>Rincian Bab</span>
                      {isOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                    </button>

                    {!isReadOnly && item.status !== 'VERIFIED' && (
                      <button
                        type="button"
                        disabled={processingId === item.id}
                        onClick={() => handleApprove(item)}
                        className="inline-flex items-center gap-1 px-3.5 py-1.5 text-xs font-bold rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Setujui
                      </button>
                    )}

                    {!isReadOnly && item.status !== 'DRAFT' && (
                      <button
                        type="button"
                        disabled={processingId === item.id}
                        onClick={() => {
                          setRevisionDoc(item);
                          setRevisionNote(item.reviewNote || '');
                        }}
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 disabled:opacity-50"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        Minta Revisi
                      </button>
                    )}
                  </div>
                </div>

                {isOpen && (
                  <div className="border-t border-gray-100 bg-slate-50/70 p-4">
                    {mats.length === 0 ? (
                      <p className="text-xs text-gray-500 italic">Belum ada daftar bab pada dokumen ini.</p>
                    ) : (
                      <div className="space-y-2">
                        {mats.map((m, idx) => (
                          <div
                            key={m.id || idx}
                            className="flex items-start justify-between gap-3 bg-white border border-gray-200/80 rounded-lg px-3.5 py-2.5 text-xs"
                          >
                            <div className="flex-1 min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="font-bold text-blue-700">#{idx + 1}</span>
                                <span className="font-semibold text-gray-900">{m.title}</span>
                                {m.cpElement && (
                                  <span className="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 text-[11px]">
                                    {m.cpElement}
                                  </span>
                                )}
                              </div>
                              {m.tp && (
                                <p className="mt-1 text-[11px] text-gray-600 leading-relaxed">
                                  <span className="font-semibold text-gray-700">TP: </span>
                                  {m.tp}
                                </p>
                              )}
                            </div>
                            <span className="font-bold text-gray-700 shrink-0">{m.targetJP} JP</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Revision Modal */}
      {revisionDoc && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl max-w-md w-full overflow-hidden">
            <div className="px-5 py-4 border-b border-gray-100 bg-amber-50">
              <h4 className="font-bold text-amber-950 text-sm">Minta Revisi Prota / Promes</h4>
              <p className="text-xs text-amber-800 mt-0.5">
                {revisionDoc.subject} • Kelas {revisionDoc.className} ({revisionDoc.teacherName})
              </p>
            </div>
            <div className="p-5 space-y-3">
              <label className="block text-xs font-semibold text-gray-700">Catatan Perbaikan untuk Guru</label>
              <textarea
                rows={4}
                value={revisionNote}
                onChange={(e) => setRevisionNote(e.target.value)}
                placeholder="Contoh: Mohon tambahkan alokasi 4 JP untuk Asesmen Sumatif Lingkup Materi di Bab 3..."
                className="w-full border border-gray-300 rounded-lg p-3 text-sm outline-none focus:border-amber-500"
              />
            </div>
            <div className="px-5 py-3.5 border-t border-gray-100 bg-gray-50 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setRevisionDoc(null);
                  setRevisionNote('');
                }}
                className="px-4 py-2 text-xs font-semibold text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={processingId === revisionDoc.id}
                onClick={handleConfirmRevision}
                className="px-4 py-2 text-xs font-bold text-white bg-amber-600 hover:bg-amber-700 disabled:opacity-50 rounded-lg"
              >
                {processingId === revisionDoc.id ? 'Mengirim...' : 'Kembalikan ke Guru'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
