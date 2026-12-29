import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  User,
  Camera,
  Save,
  CheckCircle2,
  ShieldCheck,
  Briefcase,
  FileText,
  Award,
  Search,
  Printer,
  Eye,
  Clock,
  Lock,
  Upload,
  Trash2,
  BookOpen,
  Calendar,
  MapPin,
  AlertCircle,
  RefreshCw,
} from 'lucide-react';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { useAuth } from '../../contexts/AuthContext';
import { useTenant } from '../../foundation/tenant/TenantContext';
import PassportPhotoCropperModal from './PassportPhotoCropperModal';
import LegalDocumentPreviewModal from '../legal/LegalDocumentPreviewModal';
import {
  listTeacherLegalDocs,
  loadSchoolLetterhead,
} from '../../domains/legal/legalDocumentService';
import {
  LEGAL_DOC_KIND_META,
  LEGAL_DOC_STATUS_META,
  type SchoolLetterheadInfo,
  type TeacherLegalDocument,
} from '../../domains/legal/legalDocumentTypes';
import { downloadStaffPortfolioPdf } from '../../domains/legal/schoolLetterheadPdf';
import {
  buildPtkAssignmentTimeline,
  computeStaffProfileCompleteness,
  EMPLOYMENT_STATUS_OPTIONS,
  extractStaffProfileForm,
  matchesTimelineFilter,
  sanitizeStaffSelfProfilePatch,
  type StaffSelfProfileForm,
  type TimelineFilterCategory,
} from '../../domains/teacher/staffProfileUtils';

interface StaffProfilePanelProps {
  initialTab?: 'profile' | 'timeline';
  compact?: boolean;
}

const ROLE_DISPLAY_LABELS: Record<string, string> = {
  teacher: 'Guru Mata Pelajaran',
  curriculum: 'Waka Kurikulum',
  tu: 'Staf Tata Usaha (TU)',
  bendahara: 'Bendahara Sekolah',
  admin: 'Kepala Sekolah',
  super_admin: 'Admin Sekolah',
  admission_staff: 'Panitia PPDB',
  exam_committee: 'Panitia Ujian / CBT',
};

export default function StaffProfilePanel({
  initialTab = 'profile',
  compact = false,
}: StaffProfilePanelProps) {
  const { profile, activeRole, refreshProfile, isPublicDemo } = useAuth();
  const { activeTenant } = useTenant();
  const tenantId = activeTenant?.id || profile?.tenantId || 'default';

  const [subTab, setSubTab] = useState<'profile' | 'timeline'>(initialTab);
  const [form, setForm] = useState<StaffSelfProfileForm>(() => extractStaffProfileForm(profile));
  const [loadingProfile, setLoadingProfile] = useState(true);
  const [savingProfile, setSavingProfile] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [uploadingSig, setUploadingSig] = useState(false);
  const [pendingCropFile, setPendingCropFile] = useState<File | null>(null);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Relational SK & Assignment Timeline state
  const [legalDocs, setLegalDocs] = useState<TeacherLegalDocument[]>([]);
  const [loadingTimeline, setLoadingTimeline] = useState(true);
  const [timelineFilter, setTimelineFilter] = useState<TimelineFilterCategory>('all');
  const [timelineQuery, setTimelineQuery] = useState('');
  const [previewDoc, setPreviewDoc] = useState<TeacherLegalDocument | null>(null);
  const [letterhead, setLetterhead] = useState<SchoolLetterheadInfo>({
    schoolName: activeTenant?.name || 'Sekolah',
    logoUrl: '/logo.png',
  });
  const [exportingPortfolio, setExportingPortfolio] = useState(false);

  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const sigInputRef = useRef<HTMLInputElement | null>(null);

  const loadFullProfileAndTimeline = async () => {
    if (!profile?.uid) return;
    setLoadingProfile(true);
    setLoadingTimeline(true);
    try {
      const [userSnap, tpSnap, docs, lh] = await Promise.all([
        getDoc(doc(db, 'users', profile.uid)).catch(() => null),
        getDoc(doc(db, 'teacher_profiles', profile.uid)).catch(() => null),
        listTeacherLegalDocs(tenantId, profile.uid).catch(() => []),
        loadSchoolLetterhead(tenantId, activeTenant?.name),
      ]);

      const mergedRaw: Record<string, any> = {
        ...(tpSnap?.exists() ? tpSnap.data() : {}),
        ...(profile || {}),
        ...(userSnap?.exists() ? userSnap.data() : {}),
      };
      setForm(extractStaffProfileForm(mergedRaw));
      setLegalDocs(docs);
      setLetterhead(lh);
    } catch (err) {
      console.error('[StaffProfilePanel] load error:', err);
    } finally {
      setLoadingProfile(false);
      setLoadingTimeline(false);
    }
  };

  useEffect(() => {
    void loadFullProfileAndTimeline();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile?.uid, tenantId]);

  const completeness = useMemo(() => computeStaffProfileCompleteness(form), [form]);
  const timeline = useMemo(() => buildPtkAssignmentTimeline(legalDocs), [legalDocs]);

  const filteredGroups = useMemo(() => {
    return timeline.groups
      .map((grp) => ({
        ...grp,
        items: grp.items.filter((item) => matchesTimelineFilter(item, timelineFilter, timelineQuery)),
      }))
      .filter((grp) => grp.items.length > 0);
  }, [timeline.groups, timelineFilter, timelineQuery]);

  const roleLabels = useMemo(() => {
    const raw = [profile?.role, ...(profile?.additionalRoles || [])].filter(Boolean) as string[];
    const unique = Array.from(new Set(raw));
    if (unique.length === 0 && activeRole) unique.push(activeRole);
    return unique.map((r) => ROLE_DISPLAY_LABELS[r] || r);
  }, [profile?.role, profile?.additionalRoles, activeRole]);

  const uploadAssetFile = async (file: File, folder: string): Promise<string> => {
    const safeName = file.name.replace(/[^a-zA-Z0-9._\-]/g, '_');
    const formData = new FormData();
    formData.append('file', file);
    formData.append('path', `${folder}/${tenantId}/${profile?.uid || 'ptk'}_${Date.now()}_${safeName}`);
    const res = await fetch('/api/storage/upload', {
      method: 'POST',
      credentials: 'include',
      body: formData,
    });
    const json = await res.json().catch(() => null);
    if (!res.ok || !json?.success || !json?.url) {
      throw new Error(json?.error || 'Gagal mengunggah file gambar.');
    }
    return String(json.url);
  };

  const handlePhotoCropped = async (croppedFile: File) => {
    setPendingCropFile(null);
    if (!profile?.uid || isPublicDemo) return;
    setUploadingPhoto(true);
    setNotice(null);
    try {
      const url = await uploadAssetFile(croppedFile, 'staff-profiles');
      setForm((prev) => ({ ...prev, photoUrl: url }));
      await setDoc(doc(db, 'users', profile.uid), { photoUrl: url, updatedAt: Date.now() }, { merge: true });
      await refreshProfile();
      setNotice({ type: 'success', text: 'Foto profil berhasil diperbarui dan langsung sinkron ke seluruh portal.' });
    } catch (err: any) {
      setNotice({ type: 'error', text: err?.message || 'Gagal mengunggah foto profil.' });
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleSignatureUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !profile?.uid || isPublicDemo) return;
    if (file.size > 2 * 1024 * 1024) {
      setNotice({ type: 'error', text: 'Ukuran gambar tanda tangan maksimal 2 MB (PNG transparan disarankan).' });
      return;
    }
    setUploadingSig(true);
    setNotice(null);
    try {
      const url = await uploadAssetFile(file, 'staff-signatures');
      setForm((prev) => ({ ...prev, signatureUrl: url }));
      setNotice({ type: 'success', text: 'Tanda tangan digital terunggah. Klik "Simpan Perubahan Profil" untuk menyimpan.' });
    } catch (err: any) {
      setNotice({ type: 'error', text: err?.message || 'Gagal mengunggah tanda tangan.' });
    } finally {
      setUploadingSig(false);
      if (sigInputRef.current) sigInputRef.current.value = '';
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile?.uid || isPublicDemo) return;
    if (form.name.trim().length < 2) {
      setNotice({ type: 'error', text: 'Nama lengkap wajib diisi (minimal 2 karakter).' });
      return;
    }
    setSavingProfile(true);
    setNotice(null);
    try {
      const safePatch = sanitizeStaffSelfProfilePatch(form);
      await setDoc(doc(db, 'users', profile.uid), safePatch, { merge: true });
      await setDoc(
        doc(db, 'teacher_profiles', profile.uid),
        {
          userId: profile.uid,
          tenantId,
          nip: safePatch.nip,
          nuptk: safePatch.nuptk,
          placeOfBirth: safePatch.birthPlace,
          dateOfBirth: safePatch.birthDate,
          gender: safePatch.gender,
          address: safePatch.address,
          phone: safePatch.waNumber,
          education: safePatch.education,
          specialization: safePatch.specialization,
          employmentStatus: safePatch.employmentStatus,
          bio: safePatch.bio,
          signatureUrl: safePatch.signatureUrl,
          showOnPublicWebsite: safePatch.showOnPublicWebsite,
          updatedAt: Date.now(),
        },
        { merge: true }
      ).catch(() => null);

      await refreshProfile();
      setNotice({
        type: 'success',
        text: 'Profil PTK berhasil disimpan! Perubahan nama, foto, dan identitas otomatis sinkron di Header, RPP, E-Raport, dan TU.',
      });
    } catch (err: any) {
      console.error('[StaffProfilePanel] save error:', err);
      setNotice({ type: 'error', text: err?.message || 'Gagal menyimpan profil.' });
    } finally {
      setSavingProfile(false);
    }
  };

  const handleExportPortfolioPdf = async () => {
    setExportingPortfolio(true);
    try {
      const empLabel =
        EMPLOYMENT_STATUS_OPTIONS.find((o) => o.value === form.employmentStatus)?.label ||
        form.employmentStatus ||
        '-';
      const records = timeline.allVisibleDocs.map((d) => {
        const parts: string[] = [];
        if (Array.isArray(d.teachingAssignments) && d.teachingAssignments.length > 0) {
          parts.push(
            `Mengajar: ${d.teachingAssignments.map((a) => `${a.subject} (${a.className}, ${a.hours} JP)`).join('; ')}`
          );
        }
        if (d.homeroomClass) parts.push(`Wali Kelas ${d.homeroomClass}`);
        if (d.taskPeriod) parts.push(`Periode: ${d.taskPeriod}`);
        if (d.taskLocation) parts.push(`Lokasi: ${d.taskLocation}`);
        if (d.trainingOrganizer) {
          parts.push(
            `Penyelenggara: ${d.trainingOrganizer}${d.trainingHours ? ` (${d.trainingHours} JP)` : ''}`
          );
        }
        return {
          issuedDate: d.issuedDate || '-',
          academicYear: d.academicYear ? `TA ${d.academicYear}` : '',
          docNumber: d.docNumber || '-',
          kindLabel: LEGAL_DOC_KIND_META[d.kind]?.shortLabel || d.kind,
          title: d.title || '-',
          issuerLabel: d.issuerLabel || '-',
          statusLabel: LEGAL_DOC_STATUS_META[d.status]?.label || d.status,
          detailNote: parts.join(' • '),
        };
      });

      await downloadStaffPortfolioPdf({
        staff: {
          name: form.name || profile?.name || '-',
          email: profile?.email || '',
          roleLabel: roleLabels.join(', '),
          nip: form.nip,
          nuptk: form.nuptk,
          employmentStatusLabel: empLabel,
          education: form.education,
          specialization: form.specialization,
          waNumber: form.waNumber,
          birthPlace: form.birthPlace,
          birthDate: form.birthDate,
          address: form.address,
          photoUrl: form.photoUrl,
        },
        summary: {
          officialAssignmentsCount: timeline.officialAssignmentsCount,
          teachingSkCount: timeline.teachingSkCount,
          dutyLettersCount: timeline.dutyLettersCount,
          verifiedCertificatesCount: timeline.verifiedCertificatesCount,
          totalTrainingHours: timeline.totalTrainingHours,
          yearSpanLabel: timeline.yearSpanLabel,
        },
        records,
        letterhead,
      });
    } catch (err) {
      console.error('Failed exporting staff portfolio PDF:', err);
      alert('Gagal mencetak PDF Rekam Jejak PTK.');
    } finally {
      setExportingPortfolio(false);
    }
  };

  if (!profile) return null;

  return (
    <div className={compact ? 'space-y-5' : 'space-y-6'}>
      {/* Identity Header Summary Card */}
      <div className="bg-white rounded-2xl border border-neutral-200 shadow-sm p-5 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="relative shrink-0">
              <div className="w-20 h-24 rounded-xl overflow-hidden bg-neutral-100 border border-neutral-200 flex items-center justify-center text-2xl font-bold text-neutral-500">
                {form.photoUrl ? (
                  <img
                    src={form.photoUrl}
                    alt={form.name || profile.name}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  (form.name || profile.name || 'U').charAt(0).toUpperCase()
                )}
              </div>
              {!isPublicDemo && (
                <button
                  type="button"
                  disabled={uploadingPhoto}
                  onClick={() => photoInputRef.current?.click()}
                  className="absolute -bottom-2 -right-2 p-1.5 rounded-lg bg-neutral-900 text-white hover:bg-neutral-800 shadow-sm border-2 border-white disabled:opacity-50"
                  title="Ganti Pasfoto Profil"
                >
                  <Camera className="w-3.5 h-3.5" />
                </button>
              )}
              <input
                ref={photoInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) setPendingCropFile(f);
                  if (photoInputRef.current) photoInputRef.current.value = '';
                }}
              />
            </div>

            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg sm:text-xl font-bold text-neutral-900 truncate">
                  {form.name || profile.name}
                </h2>
                {roleLabels.map((lbl) => (
                  <span
                    key={lbl}
                    className="px-2 py-0.5 rounded-md bg-blue-50 border border-blue-200 text-blue-800 text-xs font-semibold"
                  >
                    {lbl}
                  </span>
                ))}
              </div>
              <div className="text-xs text-neutral-500 flex flex-wrap items-center gap-x-3 gap-y-1">
                <span>{profile.email}</span>
                {form.nip && <span className="font-mono text-neutral-700">NIP/NIY: {form.nip}</span>}
                {form.nuptk && <span className="font-mono text-neutral-700">NUPTK: {form.nuptk}</span>}
              </div>
              <div className="pt-1 flex items-center gap-2.5">
                <div className="w-36 h-1.5 bg-neutral-200 rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full ${
                      completeness.percent === 100 ? 'bg-emerald-600' : 'bg-blue-600'
                    }`}
                    style={{ width: `${completeness.percent}%` }}
                  />
                </div>
                <span className="text-xs font-medium text-neutral-600">
                  Kelengkapan profil {completeness.percent}% ({completeness.filled}/{completeness.total})
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void loadFullProfileAndTimeline()}
              className="px-3 py-2 rounded-lg border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-700 text-xs font-semibold inline-flex items-center gap-1.5"
              title="Muat ulang data profil & SK"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingTimeline ? 'animate-spin' : ''}`} />
              <span>Segarkan</span>
            </button>
            <button
              type="button"
              disabled={exportingPortfolio}
              onClick={() => void handleExportPortfolioPdf()}
              className="px-3.5 py-2 rounded-lg bg-neutral-900 hover:bg-neutral-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>{exportingPortfolio ? 'Menyusun PDF...' : 'Cetak Rekam Jejak (PDF A4)'}</span>
            </button>
          </div>
        </div>

        {/* Sub-tab Switcher */}
        <div className="mt-5 pt-4 border-t border-neutral-100 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setSubTab('profile')}
            className={`px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold inline-flex items-center gap-2 transition-colors ${
              subTab === 'profile'
                ? 'bg-blue-600 text-white'
                : 'bg-neutral-100 text-neutral-700 hover:bg-neutral-200'
            }`}
          >
            <User className="w-4 h-4" />
            <span>Identitas, Foto &amp; Tanda Tangan</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('timeline')}
            className={`px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold inline-flex items-center gap-2 transition-colors ${
              subTab === 'timeline'
                ? 'bg-blue-600 text-white'
                : 'bg-neutral-100 text-neutral-700 hover:bg-neutral-200'
            }`}
          >
            <Briefcase className="w-4 h-4" />
            <span>Rekam Jejak Penugasan &amp; SK Resmi</span>
            <span
              className={`px-1.5 py-0.5 rounded text-[11px] font-mono ${
                subTab === 'timeline'
                  ? 'bg-blue-500 text-white'
                  : 'bg-white text-neutral-700 border border-neutral-200'
              }`}
            >
              {timeline.totalRecords}
            </span>
          </button>
        </div>
      </div>

      {notice && (
        <div
          className={`p-3.5 rounded-xl border text-xs sm:text-sm font-medium flex items-center gap-2 ${
            notice.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-red-50 border-red-200 text-red-900'
          }`}
        >
          {notice.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
          )}
          <span>{notice.text}</span>
        </div>
      )}

      {/* SUBTAB 1: SELF-SERVICE PROFILE FORM */}
      {subTab === 'profile' && (
        <form onSubmit={handleSaveProfile} className="space-y-5">
          {loadingProfile ? (
            <div className="bg-white rounded-2xl border border-neutral-200 p-8 text-center text-sm text-neutral-500">
              Memuat profil PTK...
            </div>
          ) : (
            <>
              <div className="bg-white rounded-2xl border border-neutral-200 shadow-sm p-5 sm:p-6 space-y-4">
                <div>
                  <h3 className="text-base font-bold text-neutral-900">Data Identitas &amp; Kepegawaian PTK</h3>
                  <p className="text-xs text-neutral-500 mt-0.5">
                    Perubahan nama/gelar dan identitas akan otomatis digunakan pada RPP, LKPD, E-Raport Wali Kelas, Surat Massal TU, dan Direktori Sekolah.
                  </p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
                  <div className="md:col-span-2">
                    <label className="block text-xs font-semibold text-neutral-700 mb-1">
                      Nama Lengkap beserta Gelar Akademik *
                    </label>
                    <input
                      type="text"
                      required
                      disabled={isPublicDemo}
                      value={form.name}
                      onChange={(e) => setForm({ ...form, name: e.target.value })}
                      placeholder="Contoh: Drs. Ahmad Fauzi, M.Pd."
                      className="w-full border border-neutral-300 rounded-lg px-3 py-2 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none disabled:bg-neutral-50"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-neutral-700 mb-1">NIP / NIY</label>
                    <input
                      type="text"
                      disabled={isPublicDemo}
                      value={form.nip}
                      onChange={(e) => setForm({ ...form, nip: e.target.value })}
                      placeholder="Nomor Induk Pegawai / Yayasan"
                      className="w-full border border-neutral-300 rounded-lg px-3 py-2 font-mono text-sm focus:ring-2 focus:ring-blue-500 outline-none disabled:bg-neutral-50"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-neutral-700 mb-1">NUPTK</label>
                    <input
                      type="text"
                      disabled={isPublicDemo}
                      value={form.nuptk}
                      onChange={(e) => setForm({ ...form, nuptk: e.target.value })}
                      placeholder="16 digit NUPTK (jika ada)"
                      className="w-full border border-neutral-300 rounded-lg px-3 py-2 font-mono text-sm focus:ring-2 focus:ring-blue-500 outline-none disabled:bg-neutral-50"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-neutral-700 mb-1">Status Kepegawaian</label>
                    <select
                      disabled={isPublicDemo}
                      value={form.employmentStatus}
                      onChange={(e) => setForm({ ...form, employmentStatus: e.target.value })}
                      className="w-full border border-neutral-300 rounded-lg px-3 py-2 bg-white focus:ring-2 focus:ring-blue-500 outline-none disabled:bg-neutral-50"
                    >
                      {EMPLOYMENT_STATUS_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-neutral-700 mb-1">No. WhatsApp Aktif</label>
                    <input
                      type="tel"
                      disabled={isPublicDemo}
                      value={form.waNumber}
                      onChange={(e) => setForm({ ...form, waNumber: e.target.value })}
                      placeholder="08xxxxxxxxxx"
                      className="w-full border border-neutral-300 rounded-lg px-3 py-2 focus:ring-2 focus:ring-blue-500 outline-none disabled:bg-neutral-50"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-neutral-700 mb-1">Pendidikan Terakhir</label>
                    <input
                      type="text"
                      disabled={isPublicDemo}
                      value={form.education}
                      onChange={(e) => setForm({ ...form, education: e.target.value })}
                      placeholder="Mis. S1 Pendidikan Matematika — UM"
                      className="w-full border border-neutral-300 rounded-lg px-3 py-2 focus:ring-2 focus:ring-blue-500 outline-none disabled:bg-neutral-50"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-neutral-700 mb-1">Bidang Studi / Keahlian</label>
                    <input
                      type="text"
                      disabled={isPublicDemo}
                      value={form.specialization}
                      onChange={(e) => setForm({ ...form, specialization: e.target.value })}
                      placeholder="Mis. Matematika, Fisika, atau Administrasi Kearsipan"
                      className="w-full border border-neutral-300 rounded-lg px-3 py-2 focus:ring-2 focus:ring-blue-500 outline-none disabled:bg-neutral-50"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-neutral-700 mb-1">Tempat Lahir</label>
                    <input
                      type="text"
                      disabled={isPublicDemo}
                      value={form.birthPlace}
                      onChange={(e) => setForm({ ...form, birthPlace: e.target.value })}
                      placeholder="Kota / Kabupaten"
                      className="w-full border border-neutral-300 rounded-lg px-3 py-2 focus:ring-2 focus:ring-blue-500 outline-none disabled:bg-neutral-50"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-neutral-700 mb-1">Tanggal Lahir</label>
                      <input
                        type="date"
                        disabled={isPublicDemo}
                        value={form.birthDate}
                        onChange={(e) => setForm({ ...form, birthDate: e.target.value })}
                        className="w-full border border-neutral-300 rounded-lg px-3 py-2 focus:ring-2 focus:ring-blue-500 outline-none disabled:bg-neutral-50"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-neutral-700 mb-1">Jenis Kelamin</label>
                      <select
                        disabled={isPublicDemo}
                        value={form.gender}
                        onChange={(e) => setForm({ ...form, gender: e.target.value })}
                        className="w-full border border-neutral-300 rounded-lg px-3 py-2 bg-white focus:ring-2 focus:ring-blue-500 outline-none disabled:bg-neutral-50"
                      >
                        <option value="">-- Pilih --</option>
                        <option value="L">Laki-laki</option>
                        <option value="P">Perempuan</option>
                      </select>
                    </div>
                  </div>

                  <div className="md:col-span-2">
                    <label className="block text-xs font-semibold text-neutral-700 mb-1">Alamat Domisili</label>
                    <input
                      type="text"
                      disabled={isPublicDemo}
                      value={form.address}
                      onChange={(e) => setForm({ ...form, address: e.target.value })}
                      placeholder="Alamat lengkap sesuai KTP / domisili aktif"
                      className="w-full border border-neutral-300 rounded-lg px-3 py-2 focus:ring-2 focus:ring-blue-500 outline-none disabled:bg-neutral-50"
                    />
                  </div>

                  <div className="md:col-span-2">
                    <label className="block text-xs font-semibold text-neutral-700 mb-1">
                      Profil / Bio Singkat Pendidik (Opsional)
                    </label>
                    <textarea
                      rows={3}
                      disabled={isPublicDemo}
                      value={form.bio}
                      onChange={(e) => setForm({ ...form, bio: e.target.value })}
                      placeholder="Pengalaman mengajar, fokus pembelajaran, atau motto pendidikan..."
                      className="w-full border border-neutral-300 rounded-lg px-3 py-2 focus:ring-2 focus:ring-blue-500 outline-none disabled:bg-neutral-50"
                    />
                  </div>
                </div>

                {/* Digital Signature Upload */}
                <div className="pt-4 border-t border-neutral-100 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <h4 className="text-sm font-bold text-neutral-900">Tanda Tangan Digital PTK (Opsional)</h4>
                    <p className="text-xs text-neutral-500 mt-0.5">
                      Unggah scan tanda tangan (PNG latar transparan disarankan) untuk RPP, LKPD, dan E-Raport Wali Kelas.
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    {form.signatureUrl && (
                      <div className="h-14 w-32 rounded-lg border border-neutral-200 bg-neutral-50 p-1.5 flex items-center justify-center">
                        <img
                          src={form.signatureUrl}
                          alt="Tanda Tangan PTK"
                          className="max-h-full max-w-full object-contain"
                        />
                      </div>
                    )}
                    <input
                      ref={sigInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="hidden"
                      onChange={handleSignatureUpload}
                    />
                    {!isPublicDemo && (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={uploadingSig}
                          onClick={() => sigInputRef.current?.click()}
                          className="px-3 py-2 rounded-lg border border-neutral-300 bg-white hover:bg-neutral-50 text-xs font-semibold text-neutral-700 inline-flex items-center gap-1.5 disabled:opacity-50"
                        >
                          <Upload className="w-3.5 h-3.5" />
                          <span>{uploadingSig ? 'Mengunggah...' : form.signatureUrl ? 'Ganti TTD' : 'Unggah TTD'}</span>
                        </button>
                        {form.signatureUrl && (
                          <button
                            type="button"
                            onClick={() => setForm((prev) => ({ ...prev, signatureUrl: '' }))}
                            className="p-2 rounded-lg border border-red-200 text-red-600 hover:bg-red-50"
                            title="Hapus Tanda Tangan"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                {/* Public Website Directory Toggle */}
                <label className="pt-3 border-t border-neutral-100 flex items-center gap-2.5 cursor-pointer text-xs text-neutral-700">
                  <input
                    type="checkbox"
                    disabled={isPublicDemo}
                    checked={form.showOnPublicWebsite}
                    onChange={(e) => setForm({ ...form, showOnPublicWebsite: e.target.checked })}
                    className="rounded border-neutral-300 text-blue-600 focus:ring-blue-500"
                  />
                  <span>Izinkan nama, pasfoto, dan bidang studi saya ditampilkan pada Direktori Pendidik di website sekolah.</span>
                </label>

                <div className="pt-3 border-t border-neutral-100 flex justify-end">
                  <button
                    type="submit"
                    disabled={savingProfile || isPublicDemo}
                    className="px-6 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-bold inline-flex items-center gap-2 disabled:opacity-50"
                  >
                    <Save className="w-4 h-4" />
                    <span>{savingProfile ? 'Menyimpan...' : 'Simpan Perubahan Profil'}</span>
                  </button>
                </div>
              </div>

              {/* Zero-Trust Locked Account Info */}
              <div className="bg-neutral-50 rounded-2xl border border-neutral-200 p-4 sm:p-5">
                <div className="flex items-center gap-2 text-xs font-bold text-neutral-700 mb-3">
                  <Lock className="w-4 h-4 text-neutral-500" />
                  <span>Informasi Akun Terkunci (Dikelola Admin Sekolah / Kepala Sekolah)</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  <div className="bg-white rounded-lg border border-neutral-200 p-3">
                    <div className="text-neutral-500">Email Login</div>
                    <div className="font-semibold text-neutral-900 mt-0.5 truncate">{profile.email}</div>
                  </div>
                  <div className="bg-white rounded-lg border border-neutral-200 p-3">
                    <div className="text-neutral-500">Peran &amp; Hak Akses</div>
                    <div className="font-semibold text-neutral-900 mt-0.5">{roleLabels.join(', ')}</div>
                  </div>
                  <div className="bg-white rounded-lg border border-neutral-200 p-3">
                    <div className="text-neutral-500">Instansi / Sekolah</div>
                    <div className="font-semibold text-neutral-900 mt-0.5 truncate">
                      {activeTenant?.name || letterhead.schoolName}
                    </div>
                  </div>
                </div>
              </div>
            </>
          )}
        </form>
      )}

      {/* SUBTAB 2: RELATIONAL CAREER & OFFICIAL SK ASSIGNMENT TIMELINE */}
      {subTab === 'timeline' && (
        <div className="space-y-5">
          {/* Career KPIs */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-white rounded-xl border border-neutral-200 p-4">
              <div className="text-xs text-neutral-500 font-medium">Total Penugasan Resmi</div>
              <div className="text-2xl font-bold text-neutral-900 mt-1 font-mono tabular-nums">
                {timeline.officialAssignmentsCount}
              </div>
              <div className="text-[11px] text-neutral-500 mt-0.5">Rentang: {timeline.yearSpanLabel}</div>
            </div>
            <div className="bg-white rounded-xl border border-neutral-200 p-4">
              <div className="text-xs text-neutral-500 font-medium">SK Mengajar &amp; Wali Kelas</div>
              <div className="text-2xl font-bold text-blue-700 mt-1 font-mono tabular-nums">
                {timeline.teachingSkCount}
              </div>
              <div className="text-[11px] text-neutral-500 mt-0.5">
                {timeline.uniqueSubjects.length} mapel tercatat
              </div>
            </div>
            <div className="bg-white rounded-xl border border-neutral-200 p-4">
              <div className="text-xs text-neutral-500 font-medium">Surat Tugas Dinas</div>
              <div className="text-2xl font-bold text-emerald-700 mt-1 font-mono tabular-nums">
                {timeline.dutyLettersCount}
              </div>
              <div className="text-[11px] text-neutral-500 mt-0.5">
                {timeline.externalSkCount} SK Yayasan/Dinas
              </div>
            </div>
            <div className="bg-white rounded-xl border border-neutral-200 p-4">
              <div className="text-xs text-neutral-500 font-medium">Sertifikat Terverifikasi</div>
              <div className="text-2xl font-bold text-amber-700 mt-1 font-mono tabular-nums">
                {timeline.verifiedCertificatesCount}
              </div>
              <div className="text-[11px] text-neutral-500 mt-0.5">
                Total {timeline.totalTrainingHours} JP pelatihan
              </div>
            </div>
          </div>

          {/* Aggregated Historical Subject & Homeroom Badges */}
          {(timeline.uniqueSubjects.length > 0 || timeline.uniqueHomeroomClasses.length > 0) && (
            <div className="bg-white rounded-xl border border-neutral-200 p-4 flex flex-wrap items-center gap-4 text-xs">
              {timeline.uniqueSubjects.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-semibold text-neutral-600 inline-flex items-center gap-1">
                    <BookOpen className="w-3.5 h-3.5 text-blue-600" /> Mapel Diampu:
                  </span>
                  {timeline.uniqueSubjects.map((s) => (
                    <span
                      key={s}
                      className="px-2 py-0.5 rounded bg-blue-50 border border-blue-200 text-blue-800 font-medium"
                    >
                      {s}
                    </span>
                  ))}
                </div>
              )}
              {timeline.uniqueHomeroomClasses.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-semibold text-neutral-600">Riwayat Wali Kelas:</span>
                  {timeline.uniqueHomeroomClasses.map((cls) => (
                    <span
                      key={cls}
                      className="px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-800 font-medium"
                    >
                      Kelas {cls}
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Filter & Search Bar */}
          <div className="bg-white rounded-xl border border-neutral-200 p-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: 'all', label: 'Semua' },
                  { id: 'sk_akademik', label: 'SK Mengajar & Wali' },
                  { id: 'surat_tugas', label: 'Surat Tugas' },
                  { id: 'sk_kepegawaian', label: 'SK Yayasan / Dinas' },
                  { id: 'sertifikat', label: 'Sertifikat Pelatihan' },
                ] as Array<{ id: TimelineFilterCategory; label: string }>
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setTimelineFilter(tab.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                    timelineFilter === tab.id
                      ? 'bg-neutral-900 text-white'
                      : 'bg-neutral-100 text-neutral-700 hover:bg-neutral-200'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="relative w-full sm:w-64">
              <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" />
              <input
                type="text"
                value={timelineQuery}
                onChange={(e) => setTimelineQuery(e.target.value)}
                placeholder="Cari nomor SK, judul tugas, mapel..."
                className="w-full pl-8 pr-3 py-1.5 border border-neutral-300 rounded-lg text-xs outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
          </div>

          {/* Vertical Chronological Timeline */}
          {loadingTimeline ? (
            <div className="bg-white rounded-2xl border border-neutral-200 p-10 text-center text-sm text-neutral-500">
              Memuat rekam jejak penugasan &amp; SK resmi...
            </div>
          ) : filteredGroups.length === 0 ? (
            <div className="bg-white rounded-2xl border border-dashed border-neutral-300 p-10 text-center space-y-2">
              <ShieldCheck className="w-10 h-10 text-neutral-300 mx-auto" />
              <div className="text-sm font-semibold text-neutral-700">
                {timeline.totalRecords === 0
                  ? 'Belum Ada Rekam Jejak SK / Penugasan Tercatat'
                  : 'Tidak ada penugasan yang cocok dengan filter.'}
              </div>
              <p className="text-xs text-neutral-500 max-w-md mx-auto">
                Setiap kali Kepala Sekolah atau Tata Usaha menerbitkan dan menandatangani SK Pembagian Tugas, SK Wali Kelas, atau Surat Tugas untuk Anda, dokumennya akan tercatat otomatis secara kronologis di sini.
              </p>
            </div>
          ) : (
            <div className="space-y-6">
              {filteredGroups.map((group) => (
                <div key={group.yearLabel} className="space-y-3">
                  <div className="flex items-center gap-2">
                    <span className="px-3 py-1 rounded-full bg-neutral-900 text-white text-xs font-bold inline-flex items-center gap-1.5">
                      <Calendar className="w-3.5 h-3.5" />
                      {group.yearLabel}
                    </span>
                    <span className="text-xs text-neutral-500 font-medium">
                      {group.items.length} catatan penugasan
                    </span>
                    <div className="flex-1 h-px bg-neutral-200" />
                  </div>

                  <div className="relative pl-6 space-y-3 before:content-[''] before:absolute before:left-[9px] before:top-2 before:bottom-2 before:w-0.5 before:bg-neutral-200">
                    {group.items.map((item) => {
                      const kindMeta = LEGAL_DOC_KIND_META[item.kind] || {
                        label: item.kind,
                        shortLabel: item.kind,
                      };
                      const statusMeta = LEGAL_DOC_STATUS_META[item.status] || {
                        label: item.status,
                        badgeClass: 'bg-neutral-100 text-neutral-700 border-neutral-200',
                      };
                      const isRevoked = item.status === 'REVOKED';
                      const dotColor = isRevoked
                        ? 'bg-rose-500 ring-rose-100'
                        : item.status === 'SIGNED' || item.status === 'VERIFIED'
                          ? 'bg-emerald-600 ring-emerald-100'
                          : 'bg-amber-500 ring-amber-100';

                      return (
                        <div
                          key={item.id}
                          className={`relative bg-white rounded-xl border p-4 shadow-sm transition-shadow hover:shadow-md ${
                            isRevoked ? 'border-rose-200 bg-rose-50/20' : 'border-neutral-200'
                          }`}
                        >
                          <span
                            className={`absolute -left-[22px] top-5 w-3.5 h-3.5 rounded-full ring-4 ${dotColor}`}
                          />

                          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                            <div className="space-y-1.5 min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                                <span className="px-2 py-0.5 rounded bg-neutral-100 text-neutral-700 font-semibold">
                                  {kindMeta.shortLabel}
                                </span>
                                <span className={`px-2 py-0.5 rounded border font-semibold ${statusMeta.badgeClass}`}>
                                  {statusMeta.label}
                                </span>
                                {item.signatureHash && !isRevoked && (
                                  <span className="px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-800 font-mono inline-flex items-center gap-1">
                                    <ShieldCheck className="w-3 h-3" /> E-Sign SHA-256
                                  </span>
                                )}
                                <span className="text-neutral-500 inline-flex items-center gap-1 ml-1">
                                  <Clock className="w-3 h-3" /> {item.issuedDate || '-'}
                                  {item.semester ? ` • Smt ${item.semester}` : ''}
                                </span>
                              </div>

                              <h4
                                className={`text-sm sm:text-base font-bold ${
                                  isRevoked ? 'line-through text-neutral-500' : 'text-neutral-900'
                                }`}
                              >
                                {item.title}
                              </h4>

                              <div className="text-xs font-mono text-neutral-600">
                                No. {item.docNumber || '-'}
                                {item.issuerLabel ? ` • ${item.issuerLabel}` : ''}
                              </div>

                              {/* Relational Teaching / Homeroom / Duty Details */}
                              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                                {item.homeroomClass && (
                                  <span className="px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-semibold">
                                    Wali Kelas {item.homeroomClass}
                                  </span>
                                )}
                                {Array.isArray(item.teachingAssignments) &&
                                  item.teachingAssignments.map((a, idx) => (
                                    <span
                                      key={idx}
                                      className="px-2 py-0.5 rounded bg-blue-50 border border-blue-200 text-blue-800 text-[11px] font-medium"
                                    >
                                      {a.subject} — {a.className} ({a.hours} JP)
                                    </span>
                                  ))}
                                {item.totalJp && (!item.teachingAssignments || item.teachingAssignments.length === 0) && (
                                  <span className="px-2 py-0.5 rounded bg-blue-50 border border-blue-200 text-blue-800 text-[11px] font-semibold">
                                    Total {item.totalJp} JP
                                  </span>
                                )}
                                {item.taskLocation && (
                                  <span className="px-2 py-0.5 rounded bg-neutral-100 text-neutral-700 text-[11px] inline-flex items-center gap-1">
                                    <MapPin className="w-3 h-3" /> {item.taskLocation}
                                  </span>
                                )}
                                {item.taskPeriod && (
                                  <span className="px-2 py-0.5 rounded bg-neutral-100 text-neutral-700 text-[11px]">
                                    Periode: {item.taskPeriod}
                                  </span>
                                )}
                                {item.trainingOrganizer && (
                                  <span className="px-2 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-800 text-[11px] inline-flex items-center gap-1">
                                    <Award className="w-3 h-3" /> {item.trainingOrganizer}
                                    {item.trainingHours ? ` (${item.trainingHours} JP)` : ''}
                                  </span>
                                )}
                              </div>

                              {item.signerName && (
                                <div className="text-[11px] text-neutral-500 pt-0.5">
                                  Disahkan oleh: <strong className="text-neutral-700">{item.signerName}</strong>
                                  {item.signerTitle ? ` (${item.signerTitle})` : ''}
                                </div>
                              )}
                              {isRevoked && item.revokeReason && (
                                <div className="text-[11px] text-rose-700 font-medium pt-0.5">
                                  Alasan pencabutan: {item.revokeReason}
                                </div>
                              )}
                            </div>

                            <div className="flex items-center gap-2 shrink-0">
                              <button
                                type="button"
                                onClick={() => setPreviewDoc(item)}
                                className="px-3 py-1.5 rounded-lg border border-blue-200 bg-blue-50 hover:bg-blue-100 text-blue-800 text-xs font-semibold inline-flex items-center gap-1.5"
                              >
                                <Eye className="w-3.5 h-3.5" />
                                <span>Lihat &amp; Unduh SK</span>
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Passport Photo Cropper Modal */}
      {pendingCropFile && (
        <PassportPhotoCropperModal
          file={pendingCropFile}
          title="Sesuaikan Pasfoto Profil PTK (3×4)"
          subtitle="Geser dan perbesar agar wajah terlihat jelas untuk profil portal, Rapor Kinerja, dan CV Penugasan."
          onCancel={() => setPendingCropFile(null)}
          onConfirm={(croppedFile) => void handlePhotoCropped(croppedFile)}
        />
      )}

      {/* Official SK / Legal Doc Viewer Modal */}
      {previewDoc && (
        <LegalDocumentPreviewModal
          docItem={previewDoc}
          letterhead={letterhead}
          onClose={() => setPreviewDoc(null)}
        />
      )}
    </div>
  );
}
