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
  ShieldCheck,
  PenTool,
  Download,
} from 'lucide-react';
import { collection, getDocs, doc, updateDoc } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { useAuth } from '../../contexts/AuthContext';
import { useTenant } from '../../foundation/tenant/TenantContext';
import { loadSchoolLetterhead } from '../../domains/legal/legalDocumentService';
import { SchoolLetterheadInfo } from '../../domains/legal/legalDocumentTypes';
import {
  ProtaApprovalStatus,
  ProtaPromesDocument,
  PROTA_STATUS_META,
  computeProtaApprovalHash,
  migrateLegacyMaterialsToChapters,
} from '../../domains/academic/protaPromesTypes';
import { downloadProtaAnnualPdf } from '../../domains/academic/protaPromesPdf';

interface ProtaVerificationPanelProps {
  isReadOnly?: boolean;
  /**
   * RBAC Segregation of Duties:
   * - 'curriculum': verifies SUBMITTED drafts -> CURRICULUM_VERIFIED (or requests revision)
   * - 'principal': E-Signs CURRICULUM_VERIFIED / legacy VERIFIED -> APPROVED (SHA-256 archived) or requests revision
   */
  roleMode?: 'curriculum' | 'principal';
}

export default function ProtaVerificationPanel({
  isReadOnly = false,
  roleMode = 'curriculum',
}: ProtaVerificationPanelProps) {
  const { profile } = useAuth();
  const { activeTenant } = useTenant();
  const tenantId = activeTenant?.id || '';
  const isPrincipal = roleMode === 'principal';

  const [docsList, setDocsList] = useState<ProtaPromesDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [filterStatus, setFilterStatus] = useState<
    'ALL' | 'SUBMITTED' | 'CURRICULUM_VERIFIED' | 'APPROVED' | 'DRAFT'
  >(isPrincipal ? 'CURRICULUM_VERIFIED' : 'ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [revisionDoc, setRevisionDoc] = useState<ProtaPromesDocument | null>(null);
  const [revisionNote, setRevisionNote] = useState('');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [letterhead, setLetterhead] = useState<SchoolLetterheadInfo>({
    schoolName: activeTenant?.name || 'SEKOLAH',
    logoUrl: '/logo.png',
  });

  useEffect(() => {
    loadSchoolLetterhead(tenantId || 'default', activeTenant?.name).then(setLetterhead);
  }, [tenantId, activeTenant?.name]);

  const loadProtaDocs = async () => {
    setLoading(true);
    try {
      const snap = await getDocs(collection(db, 'prota_promes'));
      const list: ProtaPromesDocument[] = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as any) } as ProtaPromesDocument))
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

  const isCurrVerifiedStatus = (s: ProtaApprovalStatus) => s === 'CURRICULUM_VERIFIED' || s === 'VERIFIED';

  const counts = useMemo(
    () => ({
      all: docsList.length,
      submitted: docsList.filter((d) => d.status === 'SUBMITTED').length,
      currVerified: docsList.filter((d) => isCurrVerifiedStatus(d.status)).length,
      approved: docsList.filter((d) => d.status === 'APPROVED').length,
      draft: docsList.filter((d) => d.status === 'DRAFT').length,
    }),
    [docsList]
  );

  const filteredDocs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return docsList.filter((d) => {
      if (filterStatus === 'CURRICULUM_VERIFIED') {
        if (!isCurrVerifiedStatus(d.status)) return false;
      } else if (filterStatus !== 'ALL' && d.status !== filterStatus) {
        return false;
      }
      if (!q) return true;
      return (
        String(d.teacherName || '').toLowerCase().includes(q) ||
        String(d.subject || '').toLowerCase().includes(q) ||
        String(d.className || '').toLowerCase().includes(q)
      );
    });
  }, [docsList, filterStatus, searchQuery]);

  // Stage 2: Waka Kurikulum verifies SUBMITTED -> CURRICULUM_VERIFIED
  const handleCurriculumVerify = async (item: ProtaPromesDocument) => {
    if (isReadOnly || isPrincipal) return;
    setProcessingId(item.id);
    setFeedback(null);
    try {
      const now = Date.now();
      const reviewer = profile?.name || profile?.displayName || profile?.email || 'Waka Kurikulum';
      const updates: Partial<ProtaPromesDocument> = {
        status: 'CURRICULUM_VERIFIED',
        curriculumVerifiedBy: reviewer,
        curriculumVerifiedUid: profile?.uid || '',
        curriculumVerifiedAt: now,
        verifiedBy: reviewer,
        verifiedAt: now,
        reviewedBy: reviewer,
        reviewedAt: now,
        reviewNote: '',
      };
      await updateDoc(doc(db, 'prota_promes', item.id), updates);
      setDocsList((prev) => prev.map((d) => (d.id === item.id ? { ...d, ...updates } : d)));
      setFeedback({
        type: 'success',
        text: `Prota/Promes ${item.subject} (${item.className}) milik ${item.teacherName || 'Guru'} lolos Verifikasi Kurikulum dan diteruskan ke antrean Pengesahan Kepala Sekolah.`,
      });
    } catch (err: any) {
      console.error('Failed curriculum verification:', err);
      setFeedback({ type: 'error', text: err?.message || 'Gagal memverifikasi Prota/Promes.' });
    } finally {
      setProcessingId(null);
    }
  };

  // Stage 3: Kepala Sekolah E-Signs CURRICULUM_VERIFIED -> APPROVED (SHA-256)
  const handlePrincipalApprove = async (item: ProtaPromesDocument) => {
    if (isReadOnly || !isPrincipal) return;
    setProcessingId(item.id);
    setFeedback(null);
    try {
      const now = Date.now();
      const signerName =
        letterhead.principalName || profile?.name || profile?.displayName || profile?.email || 'Kepala Sekolah';
      const signerUid = profile?.uid || '';
      const hash = await computeProtaApprovalHash({
        id: item.id,
        tenantId: item.tenantId || tenantId || 'default',
        teacherId: item.teacherId,
        subject: item.subject,
        className: item.className,
        academicYearName: item.academicYearName || '',
        principalApprovedUid: signerUid,
        principalApprovedBy: signerName,
        totalPlannedMeetings: Number(item.totalPlannedMeetings || 0),
        totalPlannedJP: Number(item.totalPlannedJP || 0),
      });

      const updates: Partial<ProtaPromesDocument> = {
        status: 'APPROVED',
        principalApprovedBy: signerName,
        principalApprovedUid: signerUid,
        principalApprovedAt: now,
        principalNip: letterhead.principalNip || '',
        principalSignatureUrl: letterhead.principalSignatureUrl || '',
        principalSignatureHash: hash,
        reviewNote: '',
      };
      await updateDoc(doc(db, 'prota_promes', item.id), updates);
      setDocsList((prev) => prev.map((d) => (d.id === item.id ? { ...d, ...updates } : d)));
      setFeedback({
        type: 'success',
        text: `Prota & Promes ${item.subject} (${item.className}) milik ${item.teacherName || 'Guru'} berhasil disahkan (E-Sign SHA-256) dan diarsipkan resmi di akun guru.`,
      });
    } catch (err: any) {
      console.error('Failed principal approval:', err);
      setFeedback({ type: 'error', text: err?.message || 'Gagal mengesahkan Prota/Promes.' });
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
      const reviewer =
        profile?.name ||
        profile?.displayName ||
        profile?.email ||
        (isPrincipal ? 'Kepala Sekolah' : 'Waka Kurikulum');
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

  const handleDownloadPdf = async (item: ProtaPromesDocument) => {
    const chapters =
      Array.isArray(item.chapters) && item.chapters.length > 0
        ? item.chapters
        : migrateLegacyMaterialsToChapters(
            item.materials || [],
            String(item.semesterName || '').toLowerCase().includes('genap') ? 'genap' : 'ganjil',
            item.jpPerWeek || 2
          );
    await downloadProtaAnnualPdf({
      docData: item,
      chapters,
      letterhead,
    });
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h3 className="text-lg font-bold text-gray-900 flex items-center gap-2">
            {isPrincipal ? (
              <ShieldCheck className="w-5 h-5 text-emerald-600" />
            ) : (
              <ClipboardCheck className="w-5 h-5 text-blue-600" />
            )}
            {isPrincipal
              ? 'Pengesahan & E-Sign Prota / Promes Guru (Kepala Sekolah)'
              : 'Verifikasi Prota & Promes Guru (Waka Kurikulum)'}
          </h3>
          <p className="text-sm text-gray-500 mt-0.5">
            {isPrincipal
              ? 'Tinjau Prota & Promes yang sudah lolos Verifikasi Waka Kurikulum, lalu sahkan dengan E-Sign Digital (SHA-256) agar terarsip resmi di akun guru.'
              : 'Periksa kesesuaian CP/TP, jumlah pertemuan, dan distribusi JP 1 Tahun sebelum diteruskan ke antrean Pengesahan Kepala Sekolah (RBAC Berjenjang).'}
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

      {/* KPI Filter Strip */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
        <button
          type="button"
          onClick={() => setFilterStatus('ALL')}
          className={`p-3.5 rounded-xl border text-left transition-colors ${
            filterStatus === 'ALL' ? 'bg-slate-900 text-white border-slate-900' : 'bg-white border-gray-200 hover:bg-gray-50'
          }`}
        >
          <div className="text-[11px] font-medium opacity-80">Total Dokumen</div>
          <div className="text-2xl font-bold mt-0.5">{counts.all}</div>
        </button>
        <button
          type="button"
          onClick={() => setFilterStatus('SUBMITTED')}
          className={`p-3.5 rounded-xl border text-left transition-colors ${
            filterStatus === 'SUBMITTED' ? 'bg-amber-50 border-amber-400' : 'bg-white border-gray-200 hover:bg-gray-50'
          }`}
        >
          <div className="text-[11px] text-amber-700 font-semibold">Tahap 1: Antrean Kurikulum</div>
          <div className="text-2xl font-bold text-amber-800 mt-0.5">{counts.submitted}</div>
        </button>
        <button
          type="button"
          onClick={() => setFilterStatus('CURRICULUM_VERIFIED')}
          className={`p-3.5 rounded-xl border text-left transition-colors ${
            filterStatus === 'CURRICULUM_VERIFIED' ? 'bg-blue-50 border-blue-400' : 'bg-white border-gray-200 hover:bg-gray-50'
          }`}
        >
          <div className="text-[11px] text-blue-700 font-semibold">Tahap 2: Antrean E-Sign KS</div>
          <div className="text-2xl font-bold text-blue-800 mt-0.5">{counts.currVerified}</div>
        </button>
        <button
          type="button"
          onClick={() => setFilterStatus('APPROVED')}
          className={`p-3.5 rounded-xl border text-left transition-colors ${
            filterStatus === 'APPROVED' ? 'bg-emerald-50 border-emerald-400' : 'bg-white border-gray-200 hover:bg-gray-50'
          }`}
        >
          <div className="text-[11px] text-emerald-700 font-semibold">Sah &amp; Terarsip</div>
          <div className="text-2xl font-bold text-emerald-800 mt-0.5">{counts.approved}</div>
        </button>
        <button
          type="button"
          onClick={() => setFilterStatus('DRAFT')}
          className={`p-3.5 rounded-xl border text-left transition-colors ${
            filterStatus === 'DRAFT' ? 'bg-slate-100 border-slate-400' : 'bg-white border-gray-200 hover:bg-gray-50'
          }`}
        >
          <div className="text-[11px] text-slate-600 font-semibold">Draft / Revisi</div>
          <div className="text-2xl font-bold text-slate-800 mt-0.5">{counts.draft}</div>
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
      <div className="relative">
        <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Cari nama guru, mata pelajaran, atau kelas..."
          className="w-full pl-10 pr-4 py-2.5 text-sm border border-gray-300 rounded-xl bg-white focus:ring-2 focus:ring-blue-500 outline-none"
        />
      </div>

      {/* List */}
      {loading ? (
        <div className="p-10 text-center text-sm text-gray-500 bg-white rounded-xl border border-gray-200">
          Memuat daftar Prota &amp; Promes guru...
        </div>
      ) : filteredDocs.length === 0 ? (
        <div className="p-10 text-center bg-white rounded-xl border border-dashed border-gray-300">
          <BookOpen className="w-8 h-8 text-gray-300 mx-auto mb-2" />
          <p className="text-sm font-semibold text-gray-700">Tidak ada dokumen Prota/Promes pada filter ini.</p>
          <p className="text-xs text-gray-500 mt-1">
            {isPrincipal
              ? 'Dokumen akan masuk antrean E-Sign Kepala Sekolah segera setelah diverifikasi oleh Waka Kurikulum.'
              : 'Guru mengajukan Prota & Promes dari Dashboard Guru → Tab Prota & Promes.'}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredDocs.map((item) => {
            const isExpanded = expandedId === item.id;
            const stMeta = PROTA_STATUS_META[item.status] || PROTA_STATUS_META.DRAFT;
            const structuredChapters =
              Array.isArray(item.chapters) && item.chapters.length > 0
                ? item.chapters
                : migrateLegacyMaterialsToChapters(
                    item.materials || [],
                    String(item.semesterName || '').toLowerCase().includes('genap') ? 'genap' : 'ganjil',
                    item.jpPerWeek || 2
                  );
            const totalChapters = structuredChapters.length;
            const totalTps = structuredChapters.reduce((s, c) => s + (c.tps?.length || 0), 0);
            const totalMeetings =
              item.totalPlannedMeetings ??
              structuredChapters.reduce((s, c) => s + (c.tps || []).reduce((ts, t) => ts + (t.meetings || 0), 0), 0);

            return (
              <div
                key={item.id}
                className="bg-white rounded-xl border border-gray-200 shadow-2xs overflow-hidden"
              >
                <div className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-gray-900 text-sm">
                        {item.subject} — Kelas {item.className}
                      </span>
                      <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold border ${stMeta.badgeClass}`}>
                        {stMeta.shortLabel}
                      </span>
                      {item.phase && (
                        <span className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 text-[10px] font-bold">
                          Fase {item.phase}
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-gray-600 flex flex-wrap items-center gap-x-3 gap-y-1">
                      <span>
                        Guru: <strong>{item.teacherName || item.teacherId}</strong>
                      </span>
                      <span>TA {item.academicYearName || '-'}</span>
                      <span className="inline-flex items-center gap-1 text-blue-700 font-semibold">
                        <Clock className="w-3.5 h-3.5" />
                        {totalChapters} Bab • {totalTps} TP • {totalMeetings} Pertemuan ({item.totalPlannedJP ?? 0} JP)
                      </span>
                    </div>
                    {(item.curriculumVerifiedBy || item.principalApprovedBy) && (
                      <div className="text-[11px] text-emerald-700 flex flex-wrap gap-3">
                        {item.curriculumVerifiedBy && <span>✓ Kurikulum: {item.curriculumVerifiedBy}</span>}
                        {item.principalApprovedBy && <span>✓ E-Sign KS: {item.principalApprovedBy}</span>}
                      </div>
                    )}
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
                      onClick={() => setExpandedId(isExpanded ? null : item.id)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold"
                    >
                      {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                      Rincian Bab &amp; TP
                    </button>

                    <button
                      type="button"
                      onClick={() => handleDownloadPdf(item)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-semibold"
                    >
                      <Download className="w-3.5 h-3.5" /> PDF
                    </button>

                    {/* Stage 2 Action: Waka Kurikulum only */}
                    {!isPrincipal && !isReadOnly && item.status === 'SUBMITTED' && (
                      <>
                        <button
                          type="button"
                          disabled={processingId === item.id}
                          onClick={() => handleCurriculumVerify(item)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-bold"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Verifikasi Kurikulum
                        </button>
                        <button
                          type="button"
                          disabled={processingId === item.id}
                          onClick={() => {
                            setRevisionDoc(item);
                            setRevisionNote(item.reviewNote || '');
                          }}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-semibold"
                        >
                          <RotateCcw className="w-3.5 h-3.5" /> Revisi
                        </button>
                      </>
                    )}

                    {/* Stage 3 Action: Kepala Sekolah E-Sign only on CURRICULUM_VERIFIED / legacy VERIFIED */}
                    {isPrincipal && !isReadOnly && isCurrVerifiedStatus(item.status) && (
                      <>
                        <button
                          type="button"
                          disabled={processingId === item.id}
                          onClick={() => handlePrincipalApprove(item)}
                          className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold"
                        >
                          <PenTool className="w-3.5 h-3.5" />
                          {processingId === item.id ? 'Mengesahkan...' : 'Sahkan & E-Sign Digital'}
                        </button>
                        <button
                          type="button"
                          disabled={processingId === item.id}
                          onClick={() => {
                            setRevisionDoc(item);
                            setRevisionNote(item.reviewNote || '');
                          }}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-semibold"
                        >
                          <RotateCcw className="w-3.5 h-3.5" /> Revisi
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {/* Expanded Chapter & TP Detail */}
                {isExpanded && (
                  <div className="px-4 pb-4 pt-3 border-t border-slate-100 bg-slate-50/70 space-y-3">
                    {(['ganjil', 'genap'] as const).map((semKey) => {
                      const semList = structuredChapters.filter((c) => c.semester === semKey);
                      if (semList.length === 0) return null;
                      return (
                        <div key={semKey} className="space-y-2">
                          <div className="text-[11px] font-extrabold uppercase tracking-wider text-slate-600">
                            Semester {semKey === 'ganjil' ? 'Ganjil (Jul–Des)' : 'Genap (Jan–Jun)'}
                          </div>
                          {semList.map((chap, idx) => (
                            <div key={chap.id} className="bg-white rounded-lg border border-slate-200 p-3 space-y-1.5 text-xs">
                              <div className="font-bold text-slate-900 flex items-center justify-between gap-2">
                                <span>
                                  {idx + 1}. {chap.title}
                                </span>
                                <span className="text-[11px] font-bold text-blue-700">
                                  {(chap.tps || []).reduce((s, t) => s + (t.meetings || 0), 0)} Pertemuan
                                </span>
                              </div>
                              <div className="pl-3 space-y-1">
                                {(chap.tps || []).map((tp) => (
                                  <div key={tp.id} className="flex items-start justify-between gap-2 text-slate-700">
                                    <span>
                                      <strong className="font-mono text-indigo-700">{tp.code}:</strong> {tp.description}
                                    </span>
                                    <span className="px-2 py-0.5 rounded bg-slate-100 font-bold text-slate-800 shrink-0">
                                      {tp.meetings} Pert.
                                    </span>
                                  </div>
                                ))}
                              </div>
                            </div>
                          ))}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Revision Modal */}
      {revisionDoc && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-2xl shadow-xl max-w-md w-full p-6 space-y-4">
            <h4 className="font-bold text-gray-900 text-base">
              Kembalikan Prota/Promes untuk Revisi
            </h4>
            <p className="text-xs text-gray-600">
              Dokumen: <strong>{revisionDoc.subject} ({revisionDoc.className})</strong> — {revisionDoc.teacherName}
            </p>
            <textarea
              rows={4}
              value={revisionNote}
              onChange={(e) => setRevisionNote(e.target.value)}
              placeholder="Tuliskan catatan bagian TP/alokasi pertemuan yang perlu diperbaiki guru..."
              className="w-full border border-gray-300 rounded-xl p-3 text-sm outline-none focus:ring-2 focus:ring-rose-400"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRevisionDoc(null)}
                className="px-4 py-2 rounded-lg bg-gray-100 hover:bg-gray-200 text-gray-700 text-xs font-semibold"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={processingId === revisionDoc.id}
                onClick={handleConfirmRevision}
                className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold"
              >
                Kirim Catatan Revisi
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
