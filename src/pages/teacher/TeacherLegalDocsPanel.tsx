import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  FileText,
  ShieldCheck,
  Award,
  Upload,
  Eye,
  ExternalLink,
  Search,
  RefreshCw,
  CheckCircle2,
  Clock,
  ShieldAlert,
  Plus,
  X,
} from 'lucide-react';
import { useTenant } from '../../foundation/tenant/TenantContext';
import { usePeriod } from '../../contexts/PeriodContext';
import {
  TeacherLegalDocument,
  SchoolLetterheadInfo,
  LEGAL_DOC_KIND_META,
  LEGAL_DOC_STATUS_META,
} from '../../domains/legal/legalDocumentTypes';
import {
  listTeacherLegalDocs,
  loadSchoolLetterhead,
  uploadTeacherCertificate,
} from '../../domains/legal/legalDocumentService';
import LegalDocumentPreviewModal from '../../components/legal/LegalDocumentPreviewModal';

interface TeacherLegalDocsPanelProps {
  profile: any;
}

export default function TeacherLegalDocsPanel({ profile }: TeacherLegalDocsPanelProps) {
  const { activeTenant } = useTenant();
  const { activeYear, activeSemester } = usePeriod();
  const tenantId = activeTenant?.id || 'default';

  const [subTab, setSubTab] = useState<'official' | 'certificates'>('official');
  const [docs, setDocs] = useState<TeacherLegalDocument[]>([]);
  const [letterhead, setLetterhead] = useState<SchoolLetterheadInfo>({
    schoolName: activeTenant?.name || 'Sekolah',
  });
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [previewDoc, setPreviewDoc] = useState<TeacherLegalDocument | null>(null);

  // Self-upload certificate modal state
  const [showCertModal, setShowCertModal] = useState(false);
  const [certTitle, setCertTitle] = useState('');
  const [certOrganizer, setCertOrganizer] = useState('');
  const [certNumber, setCertNumber] = useState('');
  const [certDate, setCertDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [certHours, setCertHours] = useState('');
  const [certFileUrl, setCertFileUrl] = useState('');
  const [certFileName, setCertFileName] = useState('');
  const [uploadingFile, setUploadingFile] = useState(false);
  const [savingCert, setSavingCert] = useState(false);
  const certFileInputRef = useRef<HTMLInputElement | null>(null);

  const loadData = async () => {
    if (!profile?.uid) return;
    setLoading(true);
    try {
      const [list, lh] = await Promise.all([
        listTeacherLegalDocs(tenantId, profile.uid),
        loadSchoolLetterhead(tenantId, activeTenant?.name),
      ]);
      setDocs(list);
      setLetterhead(lh);
    } catch (err) {
      console.error('Failed loading teacher legal docs:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile?.uid, tenantId]);

  // Strict RBAC visibility: Teacher only sees finalized/signed/revoked official docs (never internal TU/KS drafts!)
  const officialDocs = useMemo(
    () =>
      docs.filter(
        (d) =>
          d.origin !== 'TEACHER_UPLOAD' &&
          (d.status === 'SIGNED' || d.status === 'VERIFIED' || d.status === 'REVOKED')
      ),
    [docs]
  );

  const myCertificates = useMemo(
    () => docs.filter((d) => d.origin === 'TEACHER_UPLOAD' || d.kind === 'SERTIFIKAT_PELATIHAN'),
    [docs]
  );

  const displayedList = useMemo(() => {
    const base = subTab === 'official' ? officialDocs : myCertificates;
    const q = searchQuery.trim().toLowerCase();
    if (!q) return base;
    return base.filter((d) =>
      [d.title, d.docNumber, d.issuerLabel, d.trainingOrganizer, d.academicYear]
        .join(' ')
        .toLowerCase()
        .includes(q)
    );
  }, [subTab, officialDocs, myCertificates, searchQuery]);

  const totalVerifiedTrainingHours = useMemo(
    () =>
      myCertificates
        .filter((c) => c.status === 'VERIFIED' || c.status === 'SIGNED')
        .reduce((sum, c) => sum + Number(c.trainingHours || 0), 0),
    [myCertificates]
  );

  const handleCertFileUpload = async (file: File | undefined) => {
    if (!file || !profile?.uid) return;
    if (file.size > 10 * 1024 * 1024) {
      alert('Ukuran file maksimal 10 MB.');
      return;
    }
    setUploadingFile(true);
    try {
      const safeName = file.name.replace(/[^a-zA-Z0-9._\-]/g, '_');
      const formData = new FormData();
      formData.append('file', file);
      formData.append('path', `legal-certificates/${tenantId}/${profile.uid}/${Date.now()}_${safeName}`);
      const res = await fetch('/api/storage/upload', {
        method: 'POST',
        credentials: 'include',
        body: formData,
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success || !json?.url) {
        throw new Error(json?.error || 'Gagal mengunggah berkas sertifikat.');
      }
      setCertFileUrl(json.url);
      setCertFileName(file.name);
      if (!certTitle.trim()) {
        setCertTitle(file.name.replace(/\.[^.]+$/, ''));
      }
    } catch (err: any) {
      alert(err?.message || 'Gagal mengunggah file.');
    } finally {
      setUploadingFile(false);
      if (certFileInputRef.current) certFileInputRef.current.value = '';
    }
  };

  const handleSaveCertificate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile?.uid || !certTitle.trim() || !certOrganizer.trim() || !certFileUrl) {
      alert('Mohon lengkapi judul, penyelenggara, dan berkas sertifikat.');
      return;
    }
    setSavingCert(true);
    try {
      await uploadTeacherCertificate({
        tenantId,
        academicYear: activeYear?.name || '',
        semester: activeSemester?.name || '',
        title: certTitle,
        docNumber: certNumber,
        issuedDate: certDate,
        trainingOrganizer: certOrganizer,
        trainingHours: certHours ? Number(certHours) : undefined,
        fileUrl: certFileUrl,
        fileName: certFileName || 'sertifikat.pdf',
        teacherUid: profile.uid,
        teacherName: profile.name || profile.email || 'Guru',
        teacherEmail: profile.email || '',
      });
      setShowCertModal(false);
      setCertTitle('');
      setCertOrganizer('');
      setCertNumber('');
      setCertHours('');
      setCertFileUrl('');
      setCertFileName('');
      await loadData();
    } catch (err) {
      console.error(err);
      alert('Gagal menyimpan sertifikat pelatihan.');
    } finally {
      setSavingCert(false);
    }
  };

  const formatDate = (iso?: string) => {
    if (!iso) return '-';
    const d = new Date(`${iso}T00:00:00`);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
  };

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="bg-gradient-to-r from-slate-900 to-blue-950 rounded-2xl p-5 sm:p-6 text-white flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-blue-300 text-xs font-bold uppercase tracking-wider">
            <ShieldCheck className="w-4 h-4" />
            Brankas Legal &amp; Portofolio Kompetensi Guru
          </div>
          <h3 className="text-xl font-bold mt-1">Arsip SK, Surat Tugas &amp; Sertifikat Pelatihan</h3>
          <p className="text-xs text-slate-300 mt-1 max-w-2xl">
            Seluruh SK Pembagian Tugas Mengajar, Surat Tugas resmi ber-QR dari Kepala Sekolah, dan arsip SK Yayasan tersimpan permanen dan terverifikasi pada akun Anda.
          </p>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <div className="bg-white/10 border border-white/15 rounded-xl px-4 py-2.5 text-center">
            <div className="text-[10px] uppercase tracking-wider text-blue-200 font-semibold">SK &amp; Surat Sah</div>
            <div className="text-xl font-extrabold">{officialDocs.filter((d) => d.status !== 'REVOKED').length}</div>
          </div>
          <div className="bg-white/10 border border-white/15 rounded-xl px-4 py-2.5 text-center">
            <div className="text-[10px] uppercase tracking-wider text-emerald-200 font-semibold">JP Diklat Sah</div>
            <div className="text-xl font-extrabold">{totalVerifiedTrainingHours} JP</div>
          </div>
        </div>
      </div>

      {/* Sub-navigation & Search */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="inline-flex bg-slate-100 p-1 rounded-xl">
          <button
            type="button"
            onClick={() => setSubTab('official')}
            className={`px-4 py-2 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-colors ${
              subTab === 'official'
                ? 'bg-white text-blue-700 shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <FileText className="w-3.5 h-3.5" />
            SK &amp; Surat Resmi ({officialDocs.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('certificates')}
            className={`px-4 py-2 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-colors ${
              subTab === 'certificates'
                ? 'bg-white text-emerald-700 shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Award className="w-3.5 h-3.5" />
            Sertifikat Pelatihan Saya ({myCertificates.length})
          </button>
        </div>

        <div className="flex items-center gap-2">
          <div className="relative flex-1 sm:w-60">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari nomor SK, perihal, tahun..."
              className="w-full pl-8 pr-3 py-2 text-xs bg-white border border-slate-300 rounded-lg outline-none focus:border-blue-500"
            />
          </div>
          {subTab === 'certificates' && (
            <button
              type="button"
              onClick={() => setShowCertModal(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-2xs shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              Unggah Sertifikat
            </button>
          )}
          <button
            type="button"
            onClick={loadData}
            className="p-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-600"
            title="Segarkan"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Document List */}
      {loading ? (
        <div className="py-12 flex justify-center">
          <div className="w-8 h-8 border-4 border-blue-600 border-t-transparent rounded-full animate-spin" />
        </div>
      ) : displayedList.length === 0 ? (
        <div className="bg-slate-50 border border-dashed border-slate-300 rounded-2xl p-10 text-center space-y-2">
          <FileText className="w-10 h-10 text-slate-300 mx-auto" />
          <h4 className="font-bold text-slate-700 text-sm">
            {subTab === 'official'
              ? 'Belum Ada SK / Surat Tugas Resmi di Akun Anda'
              : 'Belum Ada Sertifikat Pelatihan yang Diunggah'}
          </h4>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            {subTab === 'official'
              ? 'SK Pembagian Tugas Mengajar, Surat Tugas dari Kepala Sekolah, atau SK Yayasan yang diterbitkan untuk akun Anda akan tampil otomatis di sini.'
              : 'Unggah sertifikat pelatihan, diklat, MGMP, atau webinar eksternal Anda agar tercatat di portofolio sekolah dan siap diverifikasi.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {displayedList.map((item) => {
            const kindMeta = LEGAL_DOC_KIND_META[item.kind] || LEGAL_DOC_KIND_META.LAINNYA;
            const statusMeta = LEGAL_DOC_STATUS_META[item.status] || LEGAL_DOC_STATUS_META.DRAFT;
            return (
              <div
                key={item.id}
                className={`bg-white rounded-xl border p-4 shadow-2xs flex flex-col justify-between gap-3 transition-all hover:shadow-sm ${
                  item.status === 'REVOKED' ? 'border-rose-200 bg-rose-50/20' : 'border-slate-200'
                }`}
              >
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${kindMeta.badgeClass}`}>
                      {kindMeta.shortLabel}
                    </span>
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${statusMeta.badgeClass}`}>
                      {statusMeta.label}
                    </span>
                  </div>

                  <div>
                    <h4 className="font-bold text-slate-900 text-sm leading-snug">{item.title}</h4>
                    <div className="text-[11px] font-mono text-slate-500 mt-0.5">
                      No: {item.docNumber} • {formatDate(item.issuedDate)}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-600">
                    <span>Penerbit: <strong>{item.issuerLabel}</strong></span>
                    {item.totalJp != null && item.totalJp > 0 && (
                      <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-700 font-semibold">
                        {item.totalJp} JP/Minggu
                      </span>
                    )}
                    {item.homeroomClass && (
                      <span className="px-2 py-0.5 rounded bg-amber-50 text-amber-800 font-semibold">
                        Wali Kelas {item.homeroomClass}
                      </span>
                    )}
                    {item.trainingHours && (
                      <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 font-semibold">
                        {item.trainingHours} JP Pelatihan
                      </span>
                    )}
                  </div>

                  {item.status === 'SIGNED' && item.signerName && (
                    <div className="text-[11px] text-emerald-700 flex items-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                      <span>Ditandatangani digital oleh {item.signerName}</span>
                    </div>
                  )}

                  {item.status === 'REVOKED' && (
                    <div className="text-[11px] text-rose-700 flex items-center gap-1.5">
                      <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                      <span>Dicabut: {item.revokeReason || 'Diperbarui oleh sekolah'}</span>
                    </div>
                  )}

                  {item.status === 'REJECTED' && item.verificationNote && (
                    <div className="text-[11px] text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-2.5 py-1.5">
                      Catatan penolakan: {item.verificationNote}
                    </div>
                  )}

                  {item.status === 'PENDING_VERIFY' && (
                    <div className="text-[11px] text-amber-700 flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5 shrink-0" />
                      <span>Menunggu verifikasi Kepala Sekolah / Tata Usaha</span>
                    </div>
                  )}
                </div>

                <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                  <span className="text-[10px] text-slate-400">
                    {item.academicYear ? `TA ${item.academicYear}${item.semester ? ` • ${item.semester}` : ''}` : 'Arsip Permanen'}
                  </span>
                  <div className="flex items-center gap-2">
                    {item.fileUrl && item.origin !== 'APP_GENERATED' && (
                      <a
                        href={item.fileUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold"
                      >
                        <ExternalLink className="w-3.5 h-3.5" /> File
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => setPreviewDoc(item)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      {item.origin === 'APP_GENERATED' ? 'Lihat & Unduh PDF' : 'Pratinjau'}
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Upload External Certificate Modal */}
      {showCertModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <form
            onSubmit={handleSaveCertificate}
            className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-lg overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h4 className="font-bold text-slate-900 text-sm flex items-center gap-2">
                  <Award className="w-4 h-4 text-emerald-600" />
                  Unggah Sertifikat Pelatihan / Diklat
                </h4>
                <p className="text-xs text-slate-500 mt-0.5">
                  Sertifikat akan masuk ke portofolio Anda dan diteruskan untuk verifikasi KS / TU.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowCertModal(false)}
                className="p-1 text-slate-400 hover:text-slate-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Judul Pelatihan / Sertifikat *</label>
                <input
                  type="text"
                  required
                  value={certTitle}
                  onChange={(e) => setCertTitle(e.target.value)}
                  placeholder="Contoh: Diklat Implementasi Pembelajaran Mendalam & KKA 2025"
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm outline-none focus:border-emerald-500"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Lembaga Penyelenggara *</label>
                  <input
                    type="text"
                    required
                    value={certOrganizer}
                    onChange={(e) => setCertOrganizer(e.target.value)}
                    placeholder="Contoh: Kemendikdasmen / BBGP / MGMP"
                    className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm outline-none focus:border-emerald-500"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Nomor Sertifikat (Opsional)</label>
                  <input
                    type="text"
                    value={certNumber}
                    onChange={(e) => setCertNumber(e.target.value)}
                    placeholder="Contoh: 1204/BBGP/2026"
                    className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm outline-none focus:border-emerald-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Tanggal Terbit</label>
                  <input
                    type="date"
                    value={certDate}
                    onChange={(e) => setCertDate(e.target.value)}
                    className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm outline-none focus:border-emerald-500"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Total JP Pelatihan</label>
                  <input
                    type="number"
                    min={1}
                    max={500}
                    value={certHours}
                    onChange={(e) => setCertHours(e.target.value)}
                    placeholder="Contoh: 32"
                    className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm outline-none focus:border-emerald-500"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">File Sertifikat (PDF / JPG / PNG, maks 10MB) *</label>
                <input
                  ref={certFileInputRef}
                  type="file"
                  accept="application/pdf,image/jpeg,image/png,image/webp"
                  className="hidden"
                  onChange={(e) => handleCertFileUpload(e.target.files?.[0])}
                />
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    disabled={uploadingFile}
                    onClick={() => certFileInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 font-bold"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    {uploadingFile ? 'Mengunggah...' : 'Pilih Berkas'}
                  </button>
                  <span className="text-slate-600 truncate">
                    {certFileName ? `✓ ${certFileName}` : 'Belum ada file dipilih'}
                  </span>
                </div>
              </div>
            </div>

            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-100 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowCertModal(false)}
                className="px-4 py-2 rounded-lg border border-slate-300 bg-white text-slate-700 text-xs font-semibold"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={savingCert || uploadingFile || !certFileUrl}
                className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold"
              >
                {savingCert ? 'Menyimpan...' : 'Simpan & Ajukan Verifikasi'}
              </button>
            </div>
          </form>
        </div>
      )}

      <LegalDocumentPreviewModal
        docItem={previewDoc}
        letterhead={letterhead}
        onClose={() => setPreviewDoc(null)}
      />
    </div>
  );
}
