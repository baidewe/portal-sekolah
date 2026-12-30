import React, { useEffect, useMemo, useState } from 'react';
import {
  Printer,
  CheckCircle2,
  Clock,
  Search,
  RefreshCw,
  FileText,
  Camera,
  Users,
} from 'lucide-react';
import { collection, doc, getDocs, updateDoc } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { useAuth } from '../../contexts/AuthContext';
import { useTenant } from '../../foundation/tenant/TenantContext';
import { loadSchoolLetterhead } from '../../domains/legal/legalDocumentService';
import type { SchoolLetterheadInfo } from '../../domains/legal/legalDocumentTypes';
import {
  summarizeLjkSections,
  type LjkPrintRequestRecord,
  type LjkStudentIdentity,
} from '../../domains/academic/ljkUtils';
import { downloadLjkPdf } from '../../domains/academic/ljkPdfGenerator';

export default function TuLjkPrintQueuePanel() {
  const { profile } = useAuth();
  const { activeTenant } = useTenant();
  const tenantId = activeTenant?.id || 'default';

  const [requests, setRequests] = useState<LjkPrintRequestRecord[]>([]);
  const [students, setStudents] = useState<LjkStudentIdentity[]>([]);
  const [letterhead, setLetterhead] = useState<SchoolLetterheadInfo>({
    schoolName: activeTenant?.name || 'SEKOLAH',
    logoUrl: '/logo.png',
  });
  const [loading, setLoading] = useState(true);
  const [filterStatus, setFilterStatus] = useState<'ALL' | 'QUEUED_FOR_TU' | 'PRINTED'>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [printingId, setPrintingId] = useState<string | null>(null);
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  const loadQueue = async () => {
    setLoading(true);
    try {
      const [reqSnap, usersSnap, lh] = await Promise.all([
        getDocs(collection(db, 'ljk_print_requests')).catch(() => null),
        getDocs(collection(db, 'users')).catch(() => null),
        loadSchoolLetterhead(tenantId, activeTenant?.name),
      ]);

      setLetterhead(lh);

      const allReq = reqSnap
        ? reqSnap.docs
            .map((d) => ({ id: d.id, ...(d.data() as any) }) as LjkPrintRequestRecord)
            .filter((r) => !tenantId || tenantId === 'default' || !r.tenantId || r.tenantId === tenantId)
            .sort((a, b) => {
              if (a.status !== b.status) return a.status === 'QUEUED_FOR_TU' ? -1 : 1;
              return Number(b.createdAt || 0) - Number(a.createdAt || 0);
            })
        : [];
      setRequests(allReq);

      const allStud: LjkStudentIdentity[] = usersSnap
        ? usersSnap.docs
            .map((d) => ({ id: d.id, uid: d.id, ...(d.data() as any) }))
            .filter(
              (u) =>
                u.role === 'student' &&
                (!tenantId || tenantId === 'default' || !u.tenantId || u.tenantId === tenantId)
            )
            .map((u) => ({
              uid: String(u.uid || u.id),
              name: String(u.name || u.displayName || '').trim(),
              className: String(u.className || u.kelas || '').trim() || undefined,
              nisn: u.nisn ? String(u.nisn).trim() : undefined,
              nis: u.nis ? String(u.nis).trim() : undefined,
              photoUrl: String(u.photoUrl || u.photoURL || u.avatarUrl || '').trim() || undefined,
            }))
            .filter((s) => s.name)
            .sort((a, b) => {
              const clsCmp = (a.className || 'ZZZ').localeCompare(b.className || 'ZZZ', 'id', { numeric: true });
              if (clsCmp !== 0) return clsCmp;
              return a.name.localeCompare(b.name, 'id');
            })
        : [];
      setStudents(allStud);
    } catch (err) {
      console.error('[TuLjkPrintQueuePanel] load error:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadQueue();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tenantId]);

  const resolveStudentsForRequest = (reqItem: LjkPrintRequestRecord): LjkStudentIdentity[] => {
    if (reqItem.config.identityMode !== 'personalized') return [];
    if (reqItem.targetScope === 'by_class') {
      const clsSet = new Set(reqItem.targetClasses || []);
      return students.filter((s) => s.className && clsSet.has(s.className));
    }
    const uidSet = new Set(reqItem.selectedStudentUids || []);
    return students.filter((s) => uidSet.has(s.uid));
  };

  const handlePrintPdf = async (reqItem: LjkPrintRequestRecord, forceBlankMaster = false) => {
    const key = `${reqItem.id}_${forceBlankMaster ? 'blank' : 'full'}`;
    setPrintingId(key);
    try {
      const targetStudents = forceBlankMaster ? [] : resolveStudentsForRequest(reqItem);
      await downloadLjkPdf({
        config: reqItem.config,
        letterhead,
        students: targetStudents,
        forceBlankMaster,
      });
    } catch (err) {
      console.error('TU failed generating LJK PDF:', err);
      alert('Gagal membuat PDF LJK.');
    } finally {
      setPrintingId(null);
    }
  };

  const handleTogglePrinted = async (reqItem: LjkPrintRequestRecord) => {
    if (!reqItem.id) return;
    setUpdatingId(reqItem.id);
    try {
      const nextStatus = reqItem.status === 'PRINTED' ? 'QUEUED_FOR_TU' : 'PRINTED';
      await updateDoc(doc(db, 'ljk_print_requests', reqItem.id), {
        status: nextStatus,
        printedAt: nextStatus === 'PRINTED' ? Date.now() : null,
        printedByUid: nextStatus === 'PRINTED' ? profile?.uid || null : null,
        printedByName: nextStatus === 'PRINTED' ? profile?.name || 'Tata Usaha' : null,
        updatedAt: Date.now(),
      });
      await loadQueue();
    } catch (err) {
      console.error('Failed updating LJK print status:', err);
      alert('Gagal memperbarui status cetak LJK.');
    } finally {
      setUpdatingId(null);
    }
  };

  const pendingCount = useMemo(
    () => requests.filter((r) => r.status === 'QUEUED_FOR_TU').length,
    [requests]
  );

  const filteredRequests = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return requests.filter((r) => {
      if (filterStatus !== 'ALL' && r.status !== filterStatus) return false;
      if (!q) return true;
      return [
        r.config.combinedCode,
        r.config.subject,
        r.config.teacherName,
        r.config.examTitle,
        (r.targetClasses || []).join(' '),
        r.notesForTu,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [requests, filterStatus, searchQuery]);

  return (
    <div className="space-y-5">
      {/* Filter Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-orange-50/50 border border-orange-200/80 rounded-xl p-4">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setFilterStatus('ALL')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold border ${
              filterStatus === 'ALL'
                ? 'bg-gray-900 text-white border-gray-900'
                : 'bg-white text-gray-700 border-gray-300'
            }`}
          >
            Semua ({requests.length})
          </button>
          <button
            type="button"
            onClick={() => setFilterStatus('QUEUED_FOR_TU')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold border ${
              filterStatus === 'QUEUED_FOR_TU'
                ? 'bg-orange-600 text-white border-orange-600'
                : 'bg-white text-orange-800 border-orange-300'
            }`}
          >
            Menunggu Cetak ({pendingCount})
          </button>
          <button
            type="button"
            onClick={() => setFilterStatus('PRINTED')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold border ${
              filterStatus === 'PRINTED'
                ? 'bg-emerald-600 text-white border-emerald-600'
                : 'bg-white text-emerald-800 border-emerald-300'
            }`}
          >
            Sudah Dicetak ({requests.length - pendingCount})
          </button>
        </div>

        <div className="flex items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari kode (A4), guru, mapel, kelas..."
              className="pl-8 pr-3 py-1.5 border border-gray-300 rounded-lg text-xs bg-white w-56 outline-none focus:ring-2 focus:ring-orange-500"
            />
          </div>
          <button
            type="button"
            onClick={() => void loadQueue()}
            className="p-2 rounded-lg border border-gray-300 bg-white hover:bg-gray-50 text-gray-600"
            title="Segarkan Antrean"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Queue List */}
      {loading ? (
        <div className="p-8 text-center text-sm text-gray-500">Memuat antrean cetak LJK dari guru...</div>
      ) : filteredRequests.length === 0 ? (
        <div className="p-10 text-center bg-gray-50 rounded-xl border border-dashed border-gray-300 space-y-2">
          <Printer className="w-10 h-10 text-gray-300 mx-auto" />
          <div className="text-sm font-semibold text-gray-700">Belum Ada Antrean Cetak LJK</div>
          <p className="text-xs text-gray-500 max-w-md mx-auto">
            Saat guru membuat LJK di menu <strong>Portal Guru → Alat Guru → Studio Cetak LJK</strong> lalu menekan <em>Kirim ke Antrean Cetak TU</em>, berkasnya langsung muncul di sini siap cetak.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredRequests.map((reqItem) => {
            const c = reqItem.config;
            const liveStudents = resolveStudentsForRequest(reqItem);
            const isPrinted = reqItem.status === 'PRINTED';
            const fullKey = `${reqItem.id}_full`;
            const blankKey = `${reqItem.id}_blank`;
            const totalPrintSheets =
              c.identityMode === 'personalized'
                ? liveStudents.length + (c.extraBlankCopies || 0)
                : 1;

            return (
              <div
                key={reqItem.id}
                className={`rounded-xl border p-4 transition-shadow hover:shadow-sm ${
                  isPrinted ? 'bg-gray-50/70 border-gray-200' : 'bg-white border-orange-200'
                }`}
              >
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <div className="flex items-start gap-3.5 min-w-0">
                    {/* Colored Teacher Circle Badge */}
                    <div className="flex flex-col items-center shrink-0">
                      <div
                        className="w-12 h-12 rounded-full flex items-center justify-center font-extrabold text-sm border-2 shadow-sm"
                        style={{
                          backgroundColor: c.badgeColor?.bgHex || '#DC2626',
                          borderColor: c.badgeColor?.borderHex || '#991B1B',
                          color: c.badgeColor?.textHex || '#FFFFFF',
                        }}
                      >
                        {c.combinedCode}
                      </div>
                      <span className="text-[10px] font-semibold text-gray-500 mt-1">
                        {c.badgeColor?.name || 'Merah'}
                      </span>
                    </div>

                    <div className="space-y-1 min-w-0 text-xs">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-gray-900 text-sm">
                          {c.subject} — {c.examTitle}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border inline-flex items-center gap-1 ${
                            isPrinted
                              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                              : 'bg-amber-50 text-amber-800 border-amber-200'
                          }`}
                        >
                          {isPrinted ? <CheckCircle2 className="w-3 h-3" /> : <Clock className="w-3 h-3" />}
                          {isPrinted ? `Dicetak oleh ${reqItem.printedByName || 'TU'}` : 'Menunggu Cetak'}
                        </span>
                        <span className="px-2 py-0.5 rounded bg-gray-100 text-gray-700 font-mono text-[10px] font-bold">
                          {c.paperSize.toUpperCase()}
                        </span>
                      </div>

                      <div className="text-gray-700 font-medium">
                        Guru: <strong>{c.teacherName}</strong> (Kode Guru {c.teacherCode}) • Tgl Ujian: {c.examDate || '-'}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 text-gray-600">
                        <span>{summarizeLjkSections(c)}</span>
                        <span>•</span>
                        {c.identityMode === 'personalized' ? (
                          <span className="inline-flex items-center gap-1 font-semibold text-blue-800 bg-blue-50 px-2 py-0.5 rounded border border-blue-200">
                            <Users className="w-3 h-3" />
                            {liveStudents.length} siswa
                            {c.extraBlankCopies > 0 ? ` + ${c.extraBlankCopies} cadangan` : ''} ({totalPrintSheets} lbr)
                            {reqItem.targetScope === 'by_class' && reqItem.targetClasses?.length > 0
                              ? ` • Kelas ${reqItem.targetClasses.join(', ')}`
                              : ''}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 font-semibold text-gray-700 bg-gray-100 px-2 py-0.5 rounded">
                            <FileText className="w-3 h-3" /> Master Kosong (Fotokopi)
                          </span>
                        )}
                        {c.includePhoto && (
                          <span className="inline-flex items-center gap-1 text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200 font-semibold">
                            <Camera className="w-3 h-3" /> + Pasfoto 3×4
                          </span>
                        )}
                      </div>

                      {reqItem.notesForTu && (
                        <div className="text-orange-900 bg-orange-50/70 border border-orange-200/70 rounded px-2.5 py-1 inline-block mt-1">
                          Catatan Guru: &ldquo;{reqItem.notesForTu}&rdquo;
                        </div>
                      )}
                    </div>
                  </div>

                  {/* TU Print Actions */}
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={printingId === fullKey}
                      onClick={() => void handlePrintPdf(reqItem, false)}
                      className="px-3.5 py-2 rounded-lg bg-orange-600 hover:bg-orange-700 text-white text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-50"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      <span>
                        {printingId === fullKey
                          ? 'Menyusun PDF...'
                          : c.identityMode === 'personalized'
                            ? `Cetak LJK (${totalPrintSheets} Hal)`
                            : 'Cetak Master LJK'}
                      </span>
                    </button>

                    {c.identityMode === 'personalized' && (
                      <button
                        type="button"
                        disabled={printingId === blankKey}
                        onClick={() => void handlePrintPdf(reqItem, true)}
                        className="px-3 py-2 rounded-lg border border-gray-300 bg-white hover:bg-gray-50 text-gray-700 text-xs font-semibold inline-flex items-center gap-1 disabled:opacity-50"
                        title="Unduh versi 1 lembar kosong untuk fotokopi"
                      >
                        <FileText className="w-3.5 h-3.5" />
                        <span>Master 1 Hal</span>
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={updatingId === reqItem.id}
                      onClick={() => void handleTogglePrinted(reqItem)}
                      className={`px-3 py-2 rounded-lg border text-xs font-semibold inline-flex items-center gap-1 disabled:opacity-50 ${
                        isPrinted
                          ? 'bg-white border-gray-300 text-gray-600 hover:bg-gray-100'
                          : 'bg-emerald-50 border-emerald-300 text-emerald-800 hover:bg-emerald-100'
                      }`}
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>{isPrinted ? 'Kembalikan ke Antrean' : 'Tandai Dicetak'}</span>
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
