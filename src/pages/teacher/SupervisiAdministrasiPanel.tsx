import React, { useState, useEffect, useMemo } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { useTenant } from '../../foundation/tenant/TenantContext';
import { usePeriod } from '../../contexts/PeriodContext';
import { SupervisionSession } from '../../domains/supervision/models/SupervisionSession';
import { SupervisionFollowUp } from '../../domains/supervision/models/SupervisionFollowUp';
import { SupervisionEvidence } from '../../domains/supervision/models/SupervisionEvidence';
import { SUPERVISION_ADMINISTRATION_CHECKLIST } from '../../domains/supervision/models/SupervisionChecklist';
import {
  CheckCircle,
  AlertCircle,
  FileText,
  Upload,
  RefreshCw,
  Award,
  ClipboardCheck,
  Lock,
  BookOpen,
} from 'lucide-react';
import { db } from '../../lib/firebase';
import { collection, query, where, getDocs } from 'firebase/firestore';
import { SupervisionEvidenceService } from '../../domains/supervision/services/SupervisionEvidenceService';
import { SupervisionEvidenceRepositoryImpl } from '../../domains/supervision/repositories/SupervisionEvidenceRepositoryImpl';
import { SupervisionRepositoryImpl } from '../../domains/supervision/repositories/SupervisionRepositoryImpl';
import { SupervisionFollowUpRepositoryImpl } from '../../domains/supervision/repositories/SupervisionFollowUpRepositoryImpl';
import { SupervisionService } from '../../domains/supervision/services/SupervisionService';
import { getTeacherDocumentsResult } from '../../domains/teacher/services';

interface ProtaPromesRef {
  id: string;
  subject: string;
  className: string;
  semester?: string;
  status?: string;
  materialsCount: number;
}

interface SystemRecordStats {
  journalCount: number;
  attendanceCount: number;
  assessmentCount: number;
}

export default function SupervisiAdministrasiPanel() {
  const { profile } = useAuth();
  const { activeTenant, loading: tenantLoading } = useTenant();
  const { activeYear, activeSemester, viewingYear, viewingSemester, isReadOnly } = usePeriod();

  const targetYear = viewingYear || activeYear;
  const targetSemester = viewingSemester || activeSemester;
  const tenantId = activeTenant?.id || '';

  const [activeSupervision, setActiveSupervision] = useState<SupervisionSession | null>(null);
  const [evidences, setEvidences] = useState<SupervisionEvidence[]>([]);
  const [loading, setLoading] = useState(true);
  const [followUps, setFollowUps] = useState<SupervisionFollowUp[]>([]);
  const [teacherDocs, setTeacherDocs] = useState<any[]>([]);
  const [protaDocs, setProtaDocs] = useState<ProtaPromesRef[]>([]);
  const [sysStats, setSysStats] = useState<SystemRecordStats>({
    journalCount: 0,
    attendanceCount: 0,
    assessmentCount: 0,
  });

  const supervisionRepo = useMemo(() => new SupervisionRepositoryImpl(), []);
  const evidenceRepo = useMemo(() => new SupervisionEvidenceRepositoryImpl(), []);
  const followUpRepo = useMemo(() => new SupervisionFollowUpRepositoryImpl(), []);
  const evidenceService = useMemo(
    () => new SupervisionEvidenceService(evidenceRepo, supervisionRepo),
    [evidenceRepo, supervisionRepo]
  );
  const supervisionService = useMemo(
    () => new SupervisionService(supervisionRepo, evidenceRepo, followUpRepo),
    [supervisionRepo, evidenceRepo, followUpRepo]
  );

  useEffect(() => {
    if (tenantLoading) return;
    if (!profile?.uid || !tenantId || !targetYear || !targetSemester) {
      setLoading(false);
      return;
    }
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile?.uid, tenantId, tenantLoading, targetYear?.id, targetSemester?.id]);

  const loadData = async () => {
    if (!profile?.uid || !tenantId || !targetYear || !targetSemester) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const sessions = await supervisionRepo.findByPeriod(tenantId, targetYear.id, targetSemester.id);
      const mySession =
        sessions.find((s) => s.props.teacherId === profile.uid && s.props.status.value !== 'CANCELLED') || null;

      if (mySession) {
        setActiveSupervision(mySession);

        const [evsResult, docsRes, protaSnap, attSnap, assSnap, fuRes] = await Promise.all([
          evidenceService.getEvidencesBySupervision(tenantId, mySession.props.id!),
          getTeacherDocumentsResult(profile.uid),
          getDocs(query(collection(db, 'prota_promes'), where('teacherId', '==', profile.uid))).catch(() => null),
          getDocs(query(collection(db, 'attendance_logs'), where('teacherId', '==', profile.uid))).catch(() => null),
          getDocs(query(collection(db, 'academic_assessments'), where('teacherId', '==', profile.uid))).catch(() => null),
          supervisionService.getFollowUps(tenantId, mySession.props.id!).catch(() => null),
        ]);

        if (evsResult.isSuccess) {
          setEvidences(evsResult.getValue() || []);
        }
        if (docsRes.isSuccess) {
          setTeacherDocs(docsRes.getValue() || []);
        }
        if (protaSnap) {
          const list: ProtaPromesRef[] = protaSnap.docs.map((d) => {
            const raw = d.data() as any;
            return {
              id: d.id,
              subject: raw.subject || 'Mapel',
              className: raw.className || 'Semua Kelas',
              semester: raw.semester || '',
              status: raw.status || 'DRAFT',
              materialsCount: Array.isArray(raw.materials) ? raw.materials.length : 0,
            };
          });
          setProtaDocs(list);
        }
        const attCount = attSnap ? attSnap.docs.length : 0;
        const journalWithTopic = attSnap
          ? attSnap.docs.filter((d) => {
              const raw = d.data() as any;
              return Boolean(raw.materi || raw.lastTaughtNote || raw.topic || raw.journal || raw.notes || raw.material);
            }).length
          : 0;
        setSysStats({
          journalCount: journalWithTopic || attCount,
          attendanceCount: attCount,
          assessmentCount: assSnap ? assSnap.docs.length : 0,
        });
        if (fuRes && fuRes.isSuccess) {
          setFollowUps(fuRes.getValue() || []);
        }
      } else {
        setActiveSupervision(null);
        setEvidences([]);
        setFollowUps([]);
      }
    } catch (error) {
      console.error('Error loading supervision data', error);
    } finally {
      setLoading(false);
    }
  };

  const handleUpdateFollowUp = async (followUpId: string, nextStatus: 'IN_PROGRESS' | 'COMPLETED') => {
    if (isReadOnly) return;
    try {
      const res = await supervisionService.updateFollowUpStatus(tenantId, followUpId, nextStatus);
      if (res.isFailure) {
        alert((res as any).getError() || 'Gagal memperbarui status tindak lanjut.');
      } else {
        await loadData();
      }
    } catch (err) {
      console.error(err);
      alert('Terjadi kesalahan saat memperbarui tindak lanjut.');
    }
  };

  if (loading || tenantLoading) {
    return (
      <div className="flex items-center justify-center p-12">
        <div className="animate-spin h-8 w-8 border-4 border-blue-500 rounded-full border-t-transparent"></div>
      </div>
    );
  }

  if (!targetYear || !targetSemester) {
    return (
      <div className="bg-gray-50 p-10 rounded-2xl border border-gray-200 text-center">
        <AlertCircle className="w-16 h-16 text-gray-400 mx-auto mb-4" />
        <h3 className="text-xl font-bold text-gray-800 mb-2">Periode Aktif Belum Diatur</h3>
        <p className="text-gray-500">Silakan hubungi Admin Sekolah untuk mengatur tahun ajaran dan semester aktif.</p>
      </div>
    );
  }

  if (!activeSupervision) {
    return (
      <div className="bg-gray-50 p-10 rounded-2xl border border-gray-200 text-center">
        <CheckCircle className="w-16 h-16 text-gray-300 mx-auto mb-4" />
        <h3 className="text-xl font-bold text-gray-800 mb-2">Belum Ada Jadwal Supervisi Aktif</h3>
        <p className="text-gray-500 max-w-lg mx-auto">
          Anda belum dijadwalkan untuk supervisi administrasi pada periode{' '}
          <strong>
            {targetYear.name} ({targetSemester.name})
          </strong>
          . Jadwal supervisi ditetapkan oleh Kepala Sekolah atau Waka Kurikulum.
        </p>
      </div>
    );
  }

  const sessionStatus = activeSupervision.props.status.value;
  const isSubmitted =
    sessionStatus === 'SUBMITTED' ||
    sessionStatus === 'RESUBMITTED' ||
    sessionStatus === 'UNDER_REVIEW' ||
    sessionStatus === 'COMPLETED';

  return (
    <div className="space-y-6">
      {isReadOnly && (
        <div className="bg-amber-50 border border-amber-200 text-amber-900 p-4 rounded-xl flex items-center gap-3 text-sm">
          <Lock className="w-5 h-5 text-amber-600 shrink-0" />
          <span>Mode Arsip (Read-Only): Anda sedang melihat riwayat supervisi periode terdahulu.</span>
        </div>
      )}

      {/* Session Info */}
      <div className="bg-white border border-gray-200 rounded-xl p-6 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h3 className="text-lg font-bold text-gray-900 mb-1">
            Supervisi {activeSupervision.props.type.value === 'KBM' ? 'Observasi KBM' : 'Administrasi Pembelajaran'}
          </h3>
          <p className="text-gray-500 text-sm">
            Tanggal Jadwal:{' '}
            <strong>
              {new Date(activeSupervision.props.scheduledDate).toLocaleDateString('id-ID', { dateStyle: 'full' })}
            </strong>
          </p>
        </div>
        <div className="flex items-center gap-3">
          <StatusBadge status={sessionStatus} />
        </div>
      </div>

      {sessionStatus === 'REVISION_REQUIRED' && (
        <div className="bg-yellow-50 border border-yellow-200 text-yellow-800 p-4 rounded-xl flex items-start shadow-sm">
          <AlertCircle className="w-6 h-6 mr-3 flex-shrink-0" />
          <div>
            <h4 className="font-bold mb-1">Perbaikan Diperlukan</h4>
            <p className="text-sm">
              Supervisor (Kepala Sekolah / Waka Kurikulum) meminta perbaikan pada beberapa bukti administrasi Anda.
              Silakan periksa catatan revisi, perbarui bukti yang diminta, lalu klik <strong>Resubmit Perbaikan</strong>.
            </p>
          </div>
        </div>
      )}

      {/* Hasil Akhir Supervisi (jika COMPLETED) */}
      {sessionStatus === 'COMPLETED' && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-6 shadow-sm space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-emerald-200/70 pb-4">
            <div className="flex items-center gap-3">
              <div className="p-2.5 bg-emerald-100 text-emerald-700 rounded-xl">
                <Award className="w-6 h-6" />
              </div>
              <div>
                <h4 className="font-bold text-emerald-950">Hasil Akhir Supervisi Kepala Sekolah</h4>
                <p className="text-xs text-emerald-700">
                  Selesai pada:{' '}
                  {activeSupervision.props.completedAt
                    ? new Date(activeSupervision.props.completedAt).toLocaleDateString('id-ID', { dateStyle: 'long' })
                    : '-'}
                </p>
              </div>
            </div>
            {activeSupervision.props.finalResult && (
              <div className="bg-white border border-emerald-200 rounded-xl px-4 py-2 text-right">
                <p className="text-xs text-gray-500 uppercase font-semibold">Nilai Akhir</p>
                <p className="text-2xl font-bold text-emerald-700">
                  {activeSupervision.props.finalResult.percentage.toFixed(1)}%{' '}
                  <span className="text-xs font-semibold bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded-full">
                    {activeSupervision.props.finalResult.category}
                  </span>
                </p>
              </div>
            )}
          </div>

          {activeSupervision.props.finalFeedback && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
              {activeSupervision.props.finalFeedback.summary && (
                <div className="md:col-span-2 bg-white/80 rounded-lg p-3.5 border border-emerald-100">
                  <p className="text-xs font-bold text-emerald-800 uppercase mb-1">Kesimpulan Supervisor</p>
                  <p className="text-gray-800">{activeSupervision.props.finalFeedback.summary}</p>
                </div>
              )}
              {activeSupervision.props.finalFeedback.strengths?.length > 0 && (
                <div className="bg-white/80 rounded-lg p-3.5 border border-emerald-100">
                  <p className="text-xs font-bold text-emerald-800 uppercase mb-1">Kekuatan</p>
                  <ul className="list-disc list-inside space-y-1 text-gray-700">
                    {activeSupervision.props.finalFeedback.strengths.map((s, idx) => (
                      <li key={idx}>{s}</li>
                    ))}
                  </ul>
                </div>
              )}
              {activeSupervision.props.finalFeedback.weaknesses?.length > 0 && (
                <div className="bg-white/80 rounded-lg p-3.5 border border-emerald-100">
                  <p className="text-xs font-bold text-amber-800 uppercase mb-1">Area Perbaikan</p>
                  <ul className="list-disc list-inside space-y-1 text-gray-700">
                    {activeSupervision.props.finalFeedback.weaknesses.map((w, idx) => (
                      <li key={idx}>{w}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Tindak Lanjut / Follow-up */}
      {followUps.length > 0 && (
        <div className="bg-white border border-gray-200 rounded-xl overflow-hidden shadow-sm">
          <div className="p-4 bg-indigo-50/60 border-b border-gray-200 flex items-center gap-2">
            <ClipboardCheck className="w-5 h-5 text-indigo-600" />
            <h4 className="font-semibold text-gray-900">Rencana Tindak Lanjut & Pembinaan</h4>
          </div>
          <div className="divide-y divide-gray-100">
            {followUps.map((fu) => (
              <div key={fu.props.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <p className="font-medium text-gray-900 text-sm">{fu.props.target}</p>
                  <p className="text-xs text-gray-500 mt-0.5">
                    Batas waktu: {new Date(fu.props.dueDate).toLocaleDateString('id-ID')} • Status:{' '}
                    <span className="font-semibold text-indigo-700">{fu.props.status}</span>
                  </p>
                </div>
                {!isReadOnly && fu.props.status === 'OPEN' && (
                  <button
                    onClick={() => handleUpdateFollowUp(fu.props.id!, 'IN_PROGRESS')}
                    className="px-3 py-1.5 bg-indigo-600 text-white rounded-lg text-xs font-medium hover:bg-indigo-700"
                  >
                    Tandai Sedang Dikerjakan
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Checklist */}
      <div className="bg-white border border-gray-200 rounded-xl overflow-hidden shadow-sm">
        <div className="p-4 bg-gray-50 border-b border-gray-200 flex items-center justify-between">
          <h4 className="font-semibold text-gray-800">Checklist Kelengkapan Administrasi</h4>
          <span className="text-xs text-gray-500">
            Prota/Promes terdeteksi: <strong>{protaDocs.length}</strong> • Dokumen RPP/LKPD:{' '}
            <strong>{teacherDocs.length}</strong>
          </span>
        </div>
        <div className="divide-y divide-gray-100">
          {SUPERVISION_ADMINISTRATION_CHECKLIST.map((item) => (
            <ChecklistItemRow
              key={item.code}
              item={item}
              evidence={evidences.find((e) => e.props.itemCode === item.code)}
              teacherDocs={teacherDocs}
              protaDocs={protaDocs}
              sysStats={sysStats}
              supervision={activeSupervision}
              onUpdate={loadData}
              isSubmitted={isSubmitted}
              isReadOnly={isReadOnly}
              evidenceService={evidenceService}
              tenantId={tenantId}
            />
          ))}
        </div>
      </div>

      {/* Submission Action */}
      {!isSubmitted && !isReadOnly && (
        <SubmissionSummary
          evidences={evidences}
          supervision={activeSupervision}
          onSubmitted={loadData}
          evidenceService={evidenceService}
          tenantId={tenantId}
        />
      )}
    </div>
  );
}

function ChecklistItemRow({
  item,
  evidence,
  teacherDocs,
  protaDocs,
  sysStats,
  supervision,
  onUpdate,
  isSubmitted,
  isReadOnly,
  evidenceService,
  tenantId,
}: any) {
  const [showAttach, setShowAttach] = useState(false);
  const [selectedDocId, setSelectedDocId] = useState('');
  const [manualText, setManualText] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  const status = evidence?.props.status || 'MISSING';
  const isRevisionRequired = status === 'REVISION_REQUIRED';

  const canEdit =
    !isReadOnly &&
    ((!isSubmitted && supervision.props.status.value !== 'REVISION_REQUIRED') || isRevisionRequired);

  const isProtaPromesItem = item.code === 'PER-01' || item.code === 'PER-02';

  const systemHint =
    item.code === 'PEL-01'
      ? `${sysStats.journalCount} entri Jurnal Mengajar tercatat di EduOS`
      : item.code === 'PEL-02'
      ? `${sysStats.attendanceCount} sesi Daftar Hadir Siswa tercatat di EduOS`
      : item.code === 'ASE-03'
      ? `${sysStats.assessmentCount} sesi Penilaian Siswa tercatat di EduOS`
      : 'Data aktivitas akademik otomatis dari sistem EduOS';

  const resolveDocumentLabel = (sourceId: string) => {
    if (sourceId.startsWith('prota:')) {
      const pid = sourceId.slice('prota:'.length);
      const found = protaDocs.find((p: ProtaPromesRef) => p.id === pid);
      if (found) {
        return `Prota/Promes ${found.subject} (${found.className}) — ${found.status === 'VERIFIED' ? 'Disahkan Kurikulum' : found.status}`;
      }
      return `Prota/Promes ID: ${pid}`;
    }
    const foundDoc = teacherDocs.find((d: any) => d.id === sourceId);
    if (foundDoc) {
      return `${foundDoc.judul || foundDoc.title || 'Dokumen'} (${foundDoc.jenis || foundDoc.type || 'Dokumen'} • ${foundDoc.className || 'Umum'})`;
    }
    return `Dokumen ID: ${sourceId}`;
  };

  const handleAttach = async (sourceType: 'DOCUMENT' | 'SYSTEM_RECORD' | 'MANUAL_ENTRY', systemSourceId?: string) => {
    const chosenVal =
      sourceType === 'SYSTEM_RECORD'
        ? systemSourceId || 'EDUOS_SYSTEM_RECORD'
        : sourceType === 'MANUAL_ENTRY'
        ? manualText.trim()
        : selectedDocId;

    if (!chosenVal) return;
    setIsSaving(true);
    try {
      const command = {
        tenantId,
        supervisionId: supervision.props.id,
        teacherId: supervision.props.teacherId,
        academicYearId: supervision.props.academicYearId,
        semesterId: supervision.props.semesterId,
        category: item.category,
        itemCode: item.code,
        sourceType,
        sourceId: chosenVal,
      };

      const res = await evidenceService.attachEvidence(command);
      if (res.isSuccess) {
        setShowAttach(false);
        setSelectedDocId('');
        setManualText('');
        onUpdate();
      } else {
        alert(res.getError() as string);
      }
    } catch (e) {
      console.error(e);
      alert('Terjadi kesalahan saat menyimpan bukti.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="p-4 hover:bg-gray-50 transition-colors">
      <div className="flex items-start justify-between">
        <div className="flex-1">
          <div className="flex items-center space-x-2">
            <span className="text-[11px] font-mono bg-gray-100 text-gray-600 px-1.5 py-0.5 rounded">{item.code}</span>
            <h5 className="font-medium text-gray-900">{item.label}</h5>
            {item.required && (
              <span className="text-xs bg-red-100 text-red-700 px-2 py-0.5 rounded-full font-medium">Wajib</span>
            )}
          </div>
          <p className="text-sm text-gray-500 mt-1">{item.description}</p>

          {evidence && evidence.props.sourceId && evidence.props.sourceType === 'DOCUMENT' && (
            <div className="mt-3 flex items-center p-3 bg-blue-50 border border-blue-100 rounded-lg">
              {evidence.props.sourceId.startsWith('prota:') ? (
                <BookOpen className="w-5 h-5 text-blue-600 mr-3 shrink-0" />
              ) : (
                <FileText className="w-5 h-5 text-blue-500 mr-3 shrink-0" />
              )}
              <div className="flex-1">
                <p className="text-sm font-medium text-blue-900 line-clamp-1">
                  {resolveDocumentLabel(evidence.props.sourceId)}
                </p>
                <p className="text-xs text-blue-600 mt-0.5">
                  Sumber: {evidence.props.sourceId.startsWith('prota:') ? 'Prota & Promes (Relasi Kurikulum)' : 'Arsip Dokumen Guru'}
                </p>
              </div>
            </div>
          )}

          {evidence && evidence.props.sourceId && evidence.props.sourceType === 'SYSTEM_RECORD' && (
            <div className="mt-3 flex items-center p-3 bg-indigo-50 border border-indigo-100 rounded-lg">
              <CheckCircle className="w-5 h-5 text-indigo-500 mr-3 shrink-0" />
              <div className="flex-1">
                <p className="text-sm font-medium text-indigo-900 line-clamp-1">
                  Otomatis dari Sistem EduOS ({systemHint})
                </p>
                <p className="text-xs text-indigo-600 mt-0.5">Sumber: Log & Rekaman Akademik Terverifikasi</p>
              </div>
            </div>
          )}

          {evidence && evidence.props.sourceId && evidence.props.sourceType === 'MANUAL_ENTRY' && (
            <div className="mt-3 flex items-center p-3 bg-gray-50 border border-gray-200 rounded-lg">
              <FileText className="w-5 h-5 text-gray-500 mr-3 flex-shrink-0" />
              <div className="flex-1">
                <p className="text-sm text-gray-900 line-clamp-3 italic">"{evidence.props.sourceId}"</p>
                <p className="text-xs text-gray-500 mt-0.5">Sumber: Catatan Langsung</p>
              </div>
            </div>
          )}

          {isRevisionRequired && evidence?.props.reviewerNotes && (
            <div className="mt-3 p-3 bg-yellow-50 border border-yellow-200 rounded-lg text-sm text-yellow-800">
              <strong>Catatan Perbaikan:</strong> {evidence.props.reviewerNotes}
            </div>
          )}

          {evidence?.props?.reviewHistory && evidence.props.reviewHistory.length > 0 && (
            <div className="mt-3">
              <button
                onClick={() => {
                  const el = document.getElementById(`history-teacher-${evidence.props.id}`);
                  if (el) el.classList.toggle('hidden');
                }}
                className="text-xs font-semibold text-gray-500 hover:text-gray-700 underline"
              >
                Lihat Riwayat Review ({evidence.props.reviewHistory.length})
              </button>
              <div id={`history-teacher-${evidence.props.id}`} className="hidden mt-2 space-y-2 border-l-2 border-gray-200 pl-3">
                {evidence.props.reviewHistory.map((hist: any, idx: number) => (
                  <div key={idx} className="text-xs bg-gray-50 p-2 rounded">
                    <div className="flex justify-between text-gray-500 mb-1">
                      <span className="font-semibold">Iterasi #{hist.iteration || idx + 1}</span>
                      <span>{new Date(hist.timestamp).toLocaleDateString('id-ID')}</span>
                    </div>
                    <div className="font-medium mb-1">
                      <EvidenceBadge status={hist.status} />
                    </div>
                    <p className="text-gray-700">{hist.notes || '-'}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {showAttach && canEdit && (
            <div className="mt-4 p-4 border border-gray-200 rounded-xl bg-white shadow-sm">
              <label className="block text-sm font-medium text-gray-700 mb-2">Pilih Sumber Bukti Administrasi</label>

              {item.expectedSourceTypes.includes('DOCUMENT') && (
                <div className="mb-4">
                  <span className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2 block">
                    {isProtaPromesItem ? 'Prota/Promes Resmi & Dokumen Guru' : 'Dokumen Repositori Guru'}
                  </span>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <select
                      value={selectedDocId}
                      onChange={(e) => setSelectedDocId(e.target.value)}
                      className="flex-1 border border-gray-300 rounded-lg px-3 py-2 outline-none focus:border-blue-500 text-sm"
                    >
                      <option value="">-- Pilih Dokumen --</option>
                      {isProtaPromesItem && protaDocs.length > 0 && (
                        <optgroup label="Prota & Promes (Terhubung Kurikulum)">
                          {protaDocs.map((p: ProtaPromesRef) => (
                            <option key={`prota:${p.id}`} value={`prota:${p.id}`}>
                              [Prota/Promes {p.status === 'VERIFIED' ? '✓ Disahkan' : p.status}] {p.subject} -{' '}
                              {p.className} ({p.materialsCount} bab)
                            </option>
                          ))}
                        </optgroup>
                      )}
                      {teacherDocs.length > 0 && (
                        <optgroup label="Arsip Dokumen RPP / LKPD / Bahan Ajar">
                          {teacherDocs.map((doc: any) => (
                            <option key={doc.id} value={doc.id}>
                              {doc.judul || doc.title} ({doc.jenis || doc.type || 'Dokumen'}) -{' '}
                              {doc.className || 'Umum'}
                            </option>
                          ))}
                        </optgroup>
                      )}
                    </select>
                    <button
                      onClick={() => handleAttach('DOCUMENT')}
                      disabled={!selectedDocId || isSaving}
                      className="bg-blue-600 text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-blue-700 disabled:opacity-50"
                    >
                      {isSaving ? 'Menyimpan...' : 'Tautkan Dokumen'}
                    </button>
                  </div>
                </div>
              )}

              {item.expectedSourceTypes.includes('SYSTEM_RECORD') && (
                <div className="mb-4 pt-4 border-t border-gray-100">
                  <span className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2 block">
                    Data Sistem Otomatis
                  </span>
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-indigo-50 p-3 rounded-lg border border-indigo-100">
                    <div className="flex items-center">
                      <RefreshCw className="w-5 h-5 text-indigo-600 mr-3 shrink-0" />
                      <div>
                        <p className="text-sm font-medium text-indigo-900">Gunakan Data Sistem EduOS</p>
                        <p className="text-xs text-indigo-700">{systemHint}</p>
                      </div>
                    </div>
                    <button
                      onClick={() => handleAttach('SYSTEM_RECORD', `EDUOS_SYSTEM_RECORD:${item.code}`)}
                      disabled={isSaving}
                      className="bg-indigo-600 text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-indigo-700 disabled:opacity-50 shrink-0"
                    >
                      Tautkan Data
                    </button>
                  </div>
                </div>
              )}

              {item.expectedSourceTypes.includes('MANUAL_ENTRY') && (
                <div className="mb-4 pt-4 border-t border-gray-100">
                  <span className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2 block">
                    Teks / Catatan Langsung
                  </span>
                  <div className="flex flex-col space-y-2">
                    <textarea
                      value={manualText}
                      onChange={(e) => setManualText(e.target.value)}
                      placeholder="Ketik catatan refleksi atau rencana tindak lanjut di sini..."
                      className="w-full border border-gray-300 rounded-lg px-3 py-2 outline-none focus:border-blue-500 text-sm h-24 resize-none"
                    />
                    <div className="flex justify-end">
                      <button
                        onClick={() => handleAttach('MANUAL_ENTRY')}
                        disabled={!manualText.trim() || isSaving}
                        className="bg-blue-600 text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-blue-700 disabled:opacity-50"
                      >
                        {isSaving ? 'Menyimpan...' : 'Simpan Catatan'}
                      </button>
                    </div>
                  </div>
                </div>
              )}

              <div className="flex justify-end pt-2 border-t border-gray-100">
                <button
                  onClick={() => setShowAttach(false)}
                  className="bg-gray-100 text-gray-700 px-4 py-2 rounded-lg text-sm font-medium hover:bg-gray-200"
                >
                  Tutup
                </button>
              </div>
            </div>
          )}
        </div>

        <div className="ml-6 flex flex-col items-end space-y-2 shrink-0">
          <EvidenceBadge status={status} />
          {canEdit && !showAttach && (
            <button
              onClick={() => setShowAttach(true)}
              className="text-blue-600 hover:text-blue-800 text-sm font-medium flex items-center"
            >
              <Upload className="w-4 h-4 mr-1" />
              {evidence ? 'Ganti' : 'Lampirkan'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function SubmissionSummary({ evidences, supervision, onSubmitted, evidenceService, tenantId }: any) {
  const [isSubmitting, setIsSubmitting] = useState(false);

  const requiredItems = SUPERVISION_ADMINISTRATION_CHECKLIST.filter((i) => i.required);
  const completedRequired = requiredItems.filter((i) =>
    evidences.some((e: any) => e.props.itemCode === i.code && e.props.sourceId)
  );

  const isComplete = completedRequired.length === requiredItems.length;

  const handleSubmit = async () => {
    if (!isComplete && supervision.props.status.value !== 'REVISION_REQUIRED') {
      alert('Harap lengkapi semua dokumen wajib sebelum submit.');
      return;
    }

    if (
      confirm(
        'Apakah Anda yakin ingin submit? Data tidak dapat diubah setelah disubmit kecuali ada permintaan perbaikan.'
      )
    ) {
      setIsSubmitting(true);
      try {
        const command = {
          tenantId,
          supervisionId: supervision.props.id,
          teacherId: supervision.props.teacherId,
        };
        const res = await evidenceService.submitSupervisionEvidence(command);
        if (res.isFailure) throw new Error(res.getError() as string);

        const supService = new SupervisionService(new SupervisionRepositoryImpl());
        const newStatus = supervision.props.status.value === 'REVISION_REQUIRED' ? 'RESUBMITTED' : 'SUBMITTED';
        const transitionRes = await supService.updateSessionStatus(
          supervision.props.id,
          newStatus,
          supervision.props.teacherId
        );
        if (transitionRes.isFailure) throw new Error(transitionRes.getError() as string);

        onSubmitted();
      } catch (error: any) {
        console.error(error);
        alert(error?.message || 'Gagal melakukan submit. Silakan coba lagi.');
      } finally {
        setIsSubmitting(false);
      }
    }
  };

  return (
    <div className="bg-gray-50 border border-gray-200 rounded-xl p-5 shadow-sm flex flex-col sm:flex-row items-center justify-between">
      <div>
        <h4 className="font-bold text-gray-900 mb-1">Status Kelengkapan</h4>
        <p className="text-sm text-gray-600">
          Wajib Terpenuhi: <span className="font-bold">{completedRequired.length} / {requiredItems.length}</span>
        </p>
      </div>
      <div className="mt-4 sm:mt-0">
        <button
          onClick={handleSubmit}
          disabled={!isComplete || isSubmitting}
          className={`px-6 py-2.5 rounded-xl font-medium text-white transition-colors ${
            !isComplete ? 'bg-gray-300 cursor-not-allowed' : 'bg-green-600 hover:bg-green-700 shadow-sm'
          }`}
        >
          {isSubmitting
            ? 'Memproses...'
            : supervision.props.status.value === 'REVISION_REQUIRED'
            ? 'Resubmit Perbaikan'
            : 'Submit Eviden'}
        </button>
      </div>
    </div>
  );
}

function StatusBadge({ status }: { status: string }) {
  const map: Record<string, { color: string; label: string }> = {
    DRAFT: { color: 'bg-gray-100 text-gray-700', label: 'Belum Dimulai' },
    SCHEDULED: { color: 'bg-blue-100 text-blue-700', label: 'Terjadwal' },
    SUBMITTED: { color: 'bg-indigo-100 text-indigo-700', label: 'Terkirim' },
    UNDER_REVIEW: { color: 'bg-yellow-100 text-yellow-700', label: 'Sedang Diperiksa' },
    REVISION_REQUIRED: { color: 'bg-red-100 text-red-700', label: 'Perlu Perbaikan' },
    RESUBMITTED: { color: 'bg-indigo-100 text-indigo-700', label: 'Dikirim Ulang' },
    COMPLETED: { color: 'bg-green-100 text-green-700', label: 'Selesai' },
    CANCELLED: { color: 'bg-gray-100 text-gray-500', label: 'Dibatalkan' },
  };
  const config = map[status] || { color: 'bg-gray-100 text-gray-700', label: status };
  return <span className={`px-3 py-1 rounded-full text-xs font-bold ${config.color}`}>{config.label}</span>;
}

function EvidenceBadge({ status }: { status: string }) {
  const map: Record<string, { color: string; label: string }> = {
    MISSING: { color: 'bg-gray-100 text-gray-500', label: 'Kosong' },
    DRAFT: { color: 'bg-blue-100 text-blue-700', label: 'Terlampir' },
    SUBMITTED: { color: 'bg-indigo-100 text-indigo-700', label: 'Terkirim' },
    UNDER_REVIEW: { color: 'bg-yellow-100 text-yellow-700', label: 'Diperiksa' },
    REVISION_REQUIRED: { color: 'bg-red-100 text-red-700', label: 'Perlu Revisi' },
    RESUBMITTED: { color: 'bg-indigo-100 text-indigo-700', label: 'Dikirim Ulang' },
    APPROVED: { color: 'bg-green-100 text-green-700', label: 'Disetujui' },
    REJECTED: { color: 'bg-red-100 text-red-700', label: 'Ditolak' },
  };
  const config = map[status] || { color: 'bg-gray-100 text-gray-500', label: status };
  return <span className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${config.color}`}>{config.label}</span>;
}
