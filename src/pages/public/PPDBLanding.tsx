import React, { useState, useEffect, useRef } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  GraduationCap,
  ArrowRight,
  ArrowLeft,
  FileText,
  CheckCircle2,
  Upload,
  Search,
  Calendar,
  Phone,
  Mail,
  MapPin,
  Printer,
  ShieldCheck,
  AlertCircle,
  Loader2,
  Clock,
  Check,
  User,
  School,
  Copy,
  MessageCircle,
  Ticket,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { collection, getDocs } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { TenantPublicProfile } from '../../domains/website/types';
import { admissionWaveService } from '../../domains/admission/services/AdmissionWaveService';
import { AdmissionWave, WaveStatus } from '../../domains/admission/entities/AdmissionWave';
import {
  getPpdbTargetStartYear,
  resolveEffectivePpdbWaveDisplay,
  buildWhatsAppFallbackUrl,
  formatPpdbCommitteeNewApplicantWa,
  formatDateIdShort,
} from '../../domains/admission/ppdbUtils';
import { preparePpdbDocumentFile } from '../../lib/clientImageCompress';
import SponsoredAdSlot from '../../components/ads/SponsoredAdSlot';

interface UploadedDocState {
  url: string;
  fileName: string;
  mimeType: string;
  size: number;
}

interface RegistrationReceipt {
  registrationNumber: string;
  academicYear: string;
  applicantType: string;
  fullName: string;
  schoolOrigin: string;
  schoolName: string;
  phone: string;
  status: string;
  createdAt: number;
  committeeWaPhone?: string;
  studentWaSent?: boolean;
  committeeWaSent?: boolean;
}

interface StatusCheckResult {
  registrationNumber: string;
  fullName: string;
  schoolOrigin: string;
  applicantType: string;
  academicYear?: string;
  status: string;
  createdAt: number;
  adminNotes?: string;
  reRegistrationStatus?: string | null;
  acceptanceMessage?: string;
  voucherCode?: string;
  voucherTitle?: string;
  voucherExpiresAt?: number | null;
  voucherRedeemedAt?: number | null;
  voucherRedeemedBy?: string;
  canReviseDocuments?: boolean;
  committeeWaPhone?: string;
}

const STATUS_LABELS: Record<string, { label: string; desc: string; cls: string }> = {
  SUBMITTED: {
    label: 'Berkas Terkirim — Menunggu Verifikasi',
    desc: 'Formulir dan dokumen KK/KTP Anda telah diterima sistem dan sedang menunggu pengecekan Panitia PPDB.',
    cls: 'bg-blue-50 text-blue-800 border-blue-200',
  },
  DOCUMENT_REVIEW: {
    label: 'Sedang Diperiksa Panitia',
    desc: 'Panitia PPDB sedang melakukan verifikasi kesesuaian data dan dokumen Anda.',
    cls: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  DOCUMENT_REVISION: {
    label: 'Perlu Perbaikan Dokumen',
    desc: 'Mohon perhatikan catatan panitia di bawah atau hubungi sekretariat PPDB sekolah.',
    cls: 'bg-orange-50 text-orange-800 border-orange-200',
  },
  VERIFIED: {
    label: 'Berkas Terverifikasi',
    desc: 'Seluruh data dan dokumen Anda telah dinyatakan lengkap dan valid oleh panitia.',
    cls: 'bg-indigo-50 text-indigo-800 border-indigo-200',
  },
  SELECTED: {
    label: 'Dinyatakan LULUS Seleksi',
    desc: 'Selamat! Anda diterima sebagai calon peserta didik baru. Silakan lanjutkan proses daftar ulang di sekolah.',
    cls: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  },
  WAITLISTED: {
    label: 'Daftar Tunggu (Cadangan)',
    desc: 'Anda berada dalam daftar tunggu. Panitia akan menghubungi jika kuota tersedia.',
    cls: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  NOT_SELECTED: {
    label: 'Belum Lulus Seleksi',
    desc: 'Mohon maaf, Anda belum dapat diterima pada gelombang seleksi ini.',
    cls: 'bg-red-50 text-red-800 border-red-200',
  },
  ENROLLED: {
    label: 'Terdaftar Resmi sebagai Siswa',
    desc: 'Proses daftar ulang Anda telah selesai. Selamat bergabung!',
    cls: 'bg-emerald-100 text-emerald-900 border-emerald-300',
  },
};

export default function PPDBLanding({ tenantProfile }: { tenantProfile?: TenantPublicProfile }) {
  const location = useLocation();
  const formRef = useRef<HTMLDivElement>(null);

  const basePath = location.pathname.startsWith('/s/')
    ? `/s/${location.pathname.split('/')[2]}`
    : '';
  const tenantId = tenantProfile?.tenantId || '';
  const schoolName = tenantProfile?.schoolName || 'Portal PPDB Sekolah';
  const primaryColor = tenantProfile?.primaryColor || '#0f2744';
  const accentColor = tenantProfile?.accentColor || '#d99b26';

  const [activeTab, setActiveTab] = useState<'register' | 'status'>('register');
  const [activeWave, setActiveWave] = useState<AdmissionWave | null>(null);
  const [activeSchoolYear, setActiveSchoolYear] = useState<string | null>(null);
  const [loadingWave, setLoadingWave] = useState(true);

  // Registration Form State
  const [formData, setFormData] = useState({
    fullName: '',
    phone: '',
    schoolOrigin: '',
    gender: 'L',
    parentName: '',
    nationalId: '',
    address: '',
    email: '',
    applicantType: 'Reguler',
  });
  const [kkDoc, setKkDoc] = useState<UploadedDocState | null>(null);
  const [ktpDoc, setKtpDoc] = useState<UploadedDocState | null>(null);
  const [uploadingDoc, setUploadingDoc] = useState<'kk' | 'ktp' | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<RegistrationReceipt | null>(null);
  const [copiedRegNo, setCopiedRegNo] = useState(false);

  // Status Checker & Revision Re-Upload State
  const [checkRegNo, setCheckRegNo] = useState('');
  const [checkPhone, setCheckPhone] = useState('');
  const [checkingStatus, setCheckingStatus] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [statusResult, setStatusResult] = useState<StatusCheckResult | null>(null);
  const [revKkDoc, setRevKkDoc] = useState<UploadedDocState | null>(null);
  const [revKtpDoc, setRevKtpDoc] = useState<UploadedDocState | null>(null);
  const [uploadingRevDoc, setUploadingRevDoc] = useState<'kk' | 'ktp' | null>(null);
  const [submittingRevision, setSubmittingRevision] = useState(false);
  const [revisionNotice, setRevisionNotice] = useState<string | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const regParam = params.get('reg')?.trim();
    if (regParam) {
      setCheckRegNo(regParam.toUpperCase());
      setActiveTab('status');
    }
  }, [location.search]);

  useEffect(() => {
    if (!tenantId) {
      setLoadingWave(false);
      return;
    }
    let cancelled = false;
    Promise.all([
      admissionWaveService.getAllByTenantResult(tenantId),
      getDocs(collection(db, 'academic_years')).catch(() => null),
    ]).then(([waveRes, aySnap]) => {
      if (cancelled) return;

      let resolvedSchoolYear: string | null = null;
      let fallbackGlobalYear: string | null = null;
      if (aySnap) {
        aySnap.docs.forEach((d) => {
          const ay = d.data() as Record<string, any>;
          const isAct =
            Boolean(ay?.isActive) ||
            String(ay?.state || ay?.status || '').toUpperCase() === 'ACTIVE';
          if (!isAct) return;
          const candidate = String(ay?.name || ay?.academicYear || ay?.year || '').trim();
          if (!/^\d{4}\s*\/\s*\d{4}$/.test(candidate)) return;
          const clean = candidate.replace(/\s+/g, '');
          if (ay?.tenantId === tenantId) {
            resolvedSchoolYear = clean;
          } else if (!ay?.tenantId && !fallbackGlobalYear) {
            fallbackGlobalYear = clean;
          }
        });
      }
      setActiveSchoolYear(resolvedSchoolYear || fallbackGlobalYear);

      if (waveRes.isSuccess) {
        const waves = waveRes.getValue() || [];
        const sortNewest = (list: AdmissionWave[]) =>
          [...list].sort((a, b) => {
            const yearDiff =
              getPpdbTargetStartYear(b.academicYear) - getPpdbTargetStartYear(a.academicYear);
            if (yearDiff !== 0) return yearDiff;
            return (Number(b.updatedAt || b.createdAt) || 0) - (Number(a.updatedAt || a.createdAt) || 0);
          });
        const openWaves = sortNewest(waves.filter((w) => w.status === WaveStatus.OPEN));
        const chosen = openWaves[0] || sortNewest(waves)[0] || null;
        setActiveWave(chosen);
        if (chosen?.paths && chosen.paths.length > 0) {
          setFormData((prev) => ({ ...prev, applicantType: chosen.paths![0] }));
        }
      }
      setLoadingWave(false);
    });
    return () => {
      cancelled = true;
    };
  }, [tenantId]);

  const waveDisplay = resolveEffectivePpdbWaveDisplay({
    waveName: activeWave?.name,
    waveAcademicYear: activeWave?.academicYear,
    activeAcademicYear: activeSchoolYear,
  });

  const scrollToForm = (tab: 'register' | 'status' = 'register') => {
    setActiveTab(tab);
    setTimeout(() => {
      formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 50);
  };

  const handleUploadDoc = async (e: React.ChangeEvent<HTMLInputElement>, docType: 'kk' | 'ktp') => {
    const rawFile = e.target.files?.[0];
    if (!rawFile || !tenantId) return;

    setFormError(null);
    setUploadingDoc(docType);
    try {
      const prepared = await preparePpdbDocumentFile(rawFile);
      const body = new FormData();
      body.append('tenantId', tenantId);
      body.append('docType', docType);
      body.append('file', prepared.file);

      const resp = await fetch('/api/ppdb/upload', {
        method: 'POST',
        body,
      });
      const json = await resp.json();
      if (!resp.ok || !json.success) {
        throw new Error(json.error || `Gagal mengunggah berkas ${docType.toUpperCase()}.`);
      }

      const uploaded: UploadedDocState = {
        url: json.url,
        fileName: prepared.file.name,
        mimeType: json.mimeType,
        size: json.size,
      };
      if (docType === 'kk') setKkDoc(uploaded);
      else setKtpDoc(uploaded);
    } catch (err: any) {
      setFormError(err?.message || 'Gagal mengunggah dokumen.');
    } finally {
      setUploadingDoc(null);
      e.target.value = '';
    }
  };

  const handleSubmitRegistration = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!tenantId) {
      setFormError('Halaman PPDB harus dibuka melalui alamat resmi sekolah (/s/<kode-sekolah>/ppdb).');
      return;
    }
    if (!kkDoc?.url) {
      setFormError('Harap unggah foto/scan Kartu Keluarga (KK) terlebih dahulu.');
      return;
    }
    if (!ktpDoc?.url) {
      setFormError('Harap unggah foto/scan KTP Orang Tua / Wali terlebih dahulu.');
      return;
    }

    setSubmitting(true);
    try {
      const resp = await fetch('/api/ppdb/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tenantId,
          basePath,
          waveId: activeWave?.id || 'DEFAULT',
          academicYear: waveDisplay.effectiveAcademicYear,
          ...formData,
          kkUrl: kkDoc.url,
          ktpUrl: ktpDoc.url,
        }),
      });
      const json = await resp.json();
      if (!resp.ok || !json.success) {
        throw new Error(json.error || 'Gagal mengirim formulir pendaftaran.');
      }

      setReceipt({
        registrationNumber: json.registrationNumber,
        academicYear: json.academicYear || waveDisplay.effectiveAcademicYear,
        applicantType: formData.applicantType,
        fullName: json.fullName,
        schoolOrigin: json.schoolOrigin,
        schoolName: json.schoolName || schoolName,
        phone: formData.phone,
        status: json.status,
        createdAt: json.createdAt,
        committeeWaPhone: json.committeeWaPhone || '',
        studentWaSent: Boolean(json.studentWaSent),
        committeeWaSent: Boolean(json.committeeWaSent),
      });
      setCheckRegNo(json.registrationNumber);
      setCheckPhone(formData.phone);
    } catch (err: any) {
      setFormError(err?.message || 'Terjadi kesalahan saat menyimpan pendaftaran.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleUploadRevisionDoc = async (e: React.ChangeEvent<HTMLInputElement>, docType: 'kk' | 'ktp') => {
    const rawFile = e.target.files?.[0];
    if (!rawFile || !tenantId) return;
    setStatusError(null);
    setUploadingRevDoc(docType);
    try {
      const prepared = await preparePpdbDocumentFile(rawFile);
      const body = new FormData();
      body.append('tenantId', tenantId);
      body.append('docType', docType);
      body.append('file', prepared.file);
      const resp = await fetch('/api/ppdb/upload', { method: 'POST', body });
      const json = await resp.json();
      if (!resp.ok || !json.success) {
        throw new Error(json.error || `Gagal mengunggah berkas ${docType.toUpperCase()}.`);
      }
      const uploaded: UploadedDocState = {
        url: json.url,
        fileName: prepared.file.name,
        mimeType: json.mimeType,
        size: json.size,
      };
      if (docType === 'kk') setRevKkDoc(uploaded);
      else setRevKtpDoc(uploaded);
    } catch (err: any) {
      setStatusError(err?.message || 'Gagal mengunggah berkas revisi.');
    } finally {
      setUploadingRevDoc(null);
      e.target.value = '';
    }
  };

  const handleSubmitRevisionDocs = async () => {
    if (!tenantId || !statusResult) return;
    if (!revKkDoc?.url && !revKtpDoc?.url) {
      setStatusError('Pilih minimal satu berkas perbaikan (KK atau KTP) terlebih dahulu.');
      return;
    }
    setSubmittingRevision(true);
    setStatusError(null);
    setRevisionNotice(null);
    try {
      const resp = await fetch('/api/ppdb/revise-documents', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tenantId,
          registrationNumber: statusResult.registrationNumber,
          phone: checkPhone,
          kkUrl: revKkDoc?.url,
          ktpUrl: revKtpDoc?.url,
        }),
      });
      const json = await resp.json();
      if (!resp.ok || !json.success) {
        throw new Error(json.error || 'Gagal mengirim perbaikan berkas.');
      }
      setRevKkDoc(null);
      setRevKtpDoc(null);
      setRevisionNotice(
        json.committeeWaSent
          ? 'Berkas revisi berhasil dikirim dan Panitia PPDB telah diberi notifikasi WhatsApp.'
          : 'Berkas revisi berhasil dikirim. Panitia PPDB akan segera memeriksa ulang dokumen Anda.'
      );
      setStatusResult((prev) =>
        prev ? { ...prev, status: 'SUBMITTED', canReviseDocuments: false } : prev
      );
    } catch (err: any) {
      setStatusError(err?.message || 'Gagal mengirim perbaikan berkas.');
    } finally {
      setSubmittingRevision(false);
    }
  };

  const handleCopyRegNo = async (regNo: string) => {
    try {
      await navigator.clipboard.writeText(regNo);
      setCopiedRegNo(true);
      setTimeout(() => setCopiedRegNo(false), 2500);
    } catch {
      // ignore clipboard restrictions
    }
  };

  const handleCheckStatus = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusError(null);
    setRevisionNotice(null);
    setStatusResult(null);
    if (!tenantId) {
      setStatusError('Identitas sekolah tidak ditemukan.');
      return;
    }
    setCheckingStatus(true);
    try {
      const resp = await fetch('/api/ppdb/check-status', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tenantId,
          registrationNumber: checkRegNo,
          phone: checkPhone,
        }),
      });
      const json = await resp.json();
      if (!resp.ok || !json.success) {
        throw new Error(json.error || 'Data pendaftaran tidak ditemukan.');
      }
      setStatusResult(json.data);
    } catch (err: any) {
      setStatusError(err?.message || 'Gagal memeriksa status pendaftaran.');
    } finally {
      setCheckingStatus(false);
    }
  };

  const formatDate = (ts: number) =>
    new Date(ts).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });

  const pathOptions =
    activeWave?.paths && activeWave.paths.length > 0
      ? activeWave.paths
      : ['Reguler', 'Prestasi', 'Afirmasi'];

  return (
    <div className="min-h-screen bg-slate-50 font-sans text-gray-900">
      {/* Header Navigation */}
      <nav
        className="bg-white/95 backdrop-blur-md border-b sticky top-0 z-50 print:hidden"
        style={{ borderBottomColor: accentColor, borderBottomWidth: '3px' }}
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex justify-between h-20 items-center gap-4">
            <div className="flex items-center space-x-3 min-w-0">
              {tenantProfile?.logoUrl ? (
                <img
                  src={tenantProfile.logoUrl}
                  alt={schoolName}
                  className="w-11 h-11 object-contain rounded-xl border border-slate-100 bg-white p-1 shrink-0"
                />
              ) : (
                <div
                  className="w-11 h-11 rounded-xl flex items-center justify-center text-white shrink-0"
                  style={{ backgroundColor: primaryColor }}
                >
                  <GraduationCap className="w-6 h-6" />
                </div>
              )}
              <div className="min-w-0">
                <span className="font-bold text-base sm:text-lg tracking-tight text-gray-900 block truncate">
                  PPDB Online
                </span>
                <span className="text-xs font-semibold text-gray-500 uppercase tracking-wider block truncate">
                  {schoolName}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2 sm:gap-3 shrink-0">
              {basePath && (
                <Link
                  to={basePath}
                  className="hidden sm:inline-flex items-center text-xs font-semibold text-gray-600 hover:text-gray-900 px-3 py-2 rounded-lg hover:bg-gray-100"
                >
                  <ArrowLeft className="w-3.5 h-3.5 mr-1" /> Website Sekolah
                </Link>
              )}
              <button
                type="button"
                onClick={() => scrollToForm('status')}
                className="text-xs sm:text-sm font-semibold text-gray-700 bg-gray-100 hover:bg-gray-200 px-3.5 py-2 rounded-lg transition-colors"
              >
                Cek Status
              </button>
              <button
                type="button"
                onClick={() => scrollToForm('register')}
                className="text-xs sm:text-sm font-bold text-white px-4 py-2 rounded-lg shadow-sm hover:opacity-95 transition-opacity"
                style={{ backgroundColor: primaryColor }}
              >
                Daftar Sekarang
              </button>
            </div>
          </div>
        </div>
      </nav>

      {/* Hero Banner */}
      <section
        className="relative py-16 md:py-20 text-white overflow-hidden print:hidden"
        style={{ backgroundColor: primaryColor }}
      >
        <div
          className="absolute inset-0 opacity-15"
          style={{ backgroundImage: `radial-gradient(circle at 80% 30%, ${accentColor}, transparent 55%)` }}
        />
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 relative z-10 text-center">
          <div
            className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full text-xs font-bold uppercase tracking-wider mb-5 border"
            style={{ backgroundColor: `${accentColor}28`, borderColor: `${accentColor}90`, color: '#fffbeb' }}
          >
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
            {loadingWave
              ? 'Memuat gelombang PPDB...'
              : activeWave
                ? `${waveDisplay.effectiveWaveName} • Tahun Ajaran ${waveDisplay.effectiveAcademicYear}`
                : `Penerimaan Peserta Didik Baru TA ${waveDisplay.effectiveAcademicYear} • ${schoolName}`}
          </div>

          <h1 className="font-serif text-3xl sm:text-5xl font-bold tracking-tight leading-tight mb-4">
            Pendaftaran Siswa Baru {schoolName}
          </h1>
          <p className="text-base sm:text-lg text-slate-200 max-w-2xl mx-auto mb-8 leading-relaxed">
            Daftar langsung secara daring dalam 2 menit tanpa perlu membuat akun. Siapkan foto/scan <strong>Kartu Keluarga (KK)</strong> dan <strong>KTP Orang Tua/Wali</strong>.
          </p>

          <div className="flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => scrollToForm('register')}
              className="inline-flex items-center px-7 py-3.5 rounded-xl font-bold text-sm text-slate-950 shadow-lg hover:opacity-95 transition-all"
              style={{ backgroundColor: accentColor }}
            >
              Isi Formulir Pendaftaran <ArrowRight className="w-4 h-4 ml-2" />
            </button>
            <button
              type="button"
              onClick={() => scrollToForm('status')}
              className="inline-flex items-center px-6 py-3.5 rounded-xl font-bold text-sm text-white bg-white/15 border border-white/30 hover:bg-white/25 transition-colors"
            >
              <Search className="w-4 h-4 mr-2" /> Cek Status Pendaftaran
            </button>
          </div>
        </div>
      </section>

      {/* Main Interactive Area: Direct Registration Form OR Status Checker */}
      <section ref={formRef} className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 -mt-8 pb-16 relative z-20">
        {/* Switcher Tabs */}
        <div className="bg-white rounded-t-2xl border border-b-0 border-gray-200 p-2 flex gap-2 shadow-sm print:hidden">
          <button
            type="button"
            onClick={() => setActiveTab('register')}
            className={`flex-1 py-3 px-4 rounded-xl text-sm font-bold flex items-center justify-center gap-2 transition-colors ${
              activeTab === 'register'
                ? 'text-white shadow-sm'
                : 'text-gray-600 hover:bg-gray-100'
            }`}
            style={activeTab === 'register' ? { backgroundColor: primaryColor } : undefined}
          >
            <FileText className="w-4 h-4" />
            Formulir Pendaftaran Online
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('status')}
            className={`flex-1 py-3 px-4 rounded-xl text-sm font-bold flex items-center justify-center gap-2 transition-colors ${
              activeTab === 'status'
                ? 'text-white shadow-sm'
                : 'text-gray-600 hover:bg-gray-100'
            }`}
            style={activeTab === 'status' ? { backgroundColor: primaryColor } : undefined}
          >
            <Search className="w-4 h-4" />
            Cek Status Pendaftaran
          </button>
        </div>

        {/* TAB 1: DIRECT REGISTRATION FORM OR RECEIPT */}
        {activeTab === 'register' && (
          <div className="bg-white rounded-b-2xl border border-gray-200 shadow-lg p-6 sm:p-10">
            {receipt ? (
              /* Printable Registration Receipt */
              <div className="space-y-6">
                <div className="text-center">
                  <div className="w-16 h-16 bg-emerald-100 text-emerald-600 rounded-full flex items-center justify-center mx-auto mb-3 print:hidden">
                    <CheckCircle2 className="w-9 h-9" />
                  </div>
                  <span className="inline-block px-3 py-1 rounded-full text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 mb-2">
                    PENDAFTARAN BERHASIL TERKIRIM
                  </span>
                  <h2 className="text-2xl font-extrabold text-gray-900">Bukti Pendaftaran PPDB</h2>
                  <p className="text-sm text-gray-500 mt-1">{receipt.schoolName}</p>
                </div>

                <div className="p-6 rounded-2xl bg-slate-50 border-2 border-dashed border-slate-300 text-center">
                  <div className="text-xs font-bold uppercase tracking-widest text-slate-500">Nomor Unik Pendaftaran Anda</div>
                  <div className="text-3xl font-mono font-extrabold tracking-wider mt-1" style={{ color: primaryColor }}>
                    {receipt.registrationNumber}
                  </div>
                  <div className="mt-2.5 flex justify-center print:hidden">
                    <button
                      type="button"
                      onClick={() => handleCopyRegNo(receipt.registrationNumber)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-slate-300 hover:bg-slate-100 text-xs font-semibold text-slate-700 cursor-pointer"
                    >
                      {copiedRegNo ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedRegNo ? 'Nomor Tersalin!' : 'Salin Nomor Pendaftaran'}</span>
                    </button>
                  </div>
                  <p className="text-xs text-slate-600 mt-3">
                    {receipt.studentWaSent
                      ? 'Nomor unik pendaftaran & link Cek Status telah dikirim otomatis ke WhatsApp Anda.'
                      : 'Simpan / cetak nomor ini bersama Nomor HP Anda untuk mengecek hasil verifikasi & kelulusan.'}
                  </p>
                  {receipt.committeeWaSent && (
                    <p className="text-[11px] text-emerald-700 font-semibold mt-1">
                      Panitia PPDB juga sudah menerima notifikasi pendaftaran Anda.
                    </p>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm bg-white border border-gray-200 rounded-xl p-5">
                  <div>
                    <span className="text-xs text-gray-500 block">Nama Calon Siswa</span>
                    <strong className="text-gray-900">{receipt.fullName}</strong>
                  </div>
                  <div>
                    <span className="text-xs text-gray-500 block">Asal Sekolah</span>
                    <strong className="text-gray-900">{receipt.schoolOrigin}</strong>
                  </div>
                  <div>
                    <span className="text-xs text-gray-500 block">No. HP / WhatsApp</span>
                    <strong className="text-gray-900">{receipt.phone}</strong>
                  </div>
                  <div>
                    <span className="text-xs text-gray-500 block">Tanggal Daftar</span>
                    <strong className="text-gray-900">{formatDate(receipt.createdAt)}</strong>
                  </div>
                  <div className="sm:col-span-2 pt-2 border-t border-gray-100">
                    <span className="text-xs text-gray-500 block">Kelengkapan Berkas</span>
                    <strong className="text-emerald-700">Kartu Keluarga (KK) & KTP Orang Tua/Wali Terlampir</strong>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-center gap-3 pt-2 print:hidden">
                  {receipt.committeeWaPhone && (() => {
                    const waUrl = buildWhatsAppFallbackUrl(
                      receipt.committeeWaPhone,
                      formatPpdbCommitteeNewApplicantWa({
                        schoolName: receipt.schoolName,
                        fullName: receipt.fullName,
                        schoolOrigin: receipt.schoolOrigin,
                        applicantType: receipt.applicantType,
                        phone: receipt.phone,
                        registrationNumber: receipt.registrationNumber,
                        academicYear: receipt.academicYear,
                      })
                    );
                    if (!waUrl) return null;
                    return (
                      <a
                        href={waUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={`inline-flex items-center px-5 py-2.5 rounded-xl text-sm font-bold shadow-sm ${
                          receipt.committeeWaSent
                            ? 'bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200'
                            : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                        }`}
                      >
                        <MessageCircle className="w-4 h-4 mr-2" />
                        {receipt.committeeWaSent ? 'Hubungi WA Panitia' : 'Kirim Bukti ke WA Panitia'}
                      </a>
                    );
                  })()}
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="inline-flex items-center px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-bold"
                  >
                    <Printer className="w-4 h-4 mr-2" /> Cetak / Simpan PDF
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('status')}
                    className="inline-flex items-center px-5 py-2.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 text-sm font-bold"
                  >
                    <Search className="w-4 h-4 mr-2" /> Cek Status Sekarang
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setReceipt(null);
                      setKkDoc(null);
                      setKtpDoc(null);
                      setFormData({
                        fullName: '',
                        phone: '',
                        schoolOrigin: '',
                        gender: 'L',
                        parentName: '',
                        nationalId: '',
                        address: '',
                        email: '',
                        applicantType: pathOptions[0],
                      });
                    }}
                    className="text-sm font-semibold text-gray-500 hover:text-gray-800 px-3 py-2"
                  >
                    Daftarkan Siswa Lain
                  </button>
                </div>
              </div>
            ) : (
              /* Direct Registration Form */
              <form onSubmit={handleSubmitRegistration} className="space-y-6">
                <div className="border-b border-gray-100 pb-4">
                  <h2 className="text-xl font-bold text-gray-900">Formulir Calon Peserta Didik Baru</h2>
                  <p className="text-sm text-gray-500 mt-1">
                    Lengkapi biodata singkat dan unggah foto/scan <strong>KK</strong> serta <strong>KTP Orang Tua/Wali</strong>. Kolom bertanda <span className="text-red-500 font-bold">*</span> wajib diisi.
                  </p>
                </div>

                {formError && (
                  <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm flex items-start gap-2.5">
                    <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
                    <span>{formError}</span>
                  </div>
                )}

                {/* Core Mandatory Fields */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                  <div className="md:col-span-2">
                    <label className="block text-sm font-semibold text-gray-700 mb-1.5">
                      Nama Lengkap Calon Siswa <span className="text-red-500">*</span>
                    </label>
                    <div className="relative">
                      <User className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        required
                        value={formData.fullName}
                        onChange={(e) => setFormData({ ...formData, fullName: e.target.value })}
                        placeholder="Sesuai Akta Kelahiran / Kartu Keluarga"
                        className="w-full pl-10 pr-4 py-2.5 border border-gray-300 rounded-xl text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-sm font-semibold text-gray-700 mb-1.5">
                      No. HP / WhatsApp Aktif <span className="text-red-500">*</span>
                    </label>
                    <div className="relative">
                      <Phone className="w-4 h-4 text-emerald-600 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="tel"
                        required
                        value={formData.phone}
                        onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                        placeholder="Contoh: 081234567890"
                        className="w-full pl-10 pr-4 py-2.5 border border-gray-300 rounded-xl text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-sm font-semibold text-gray-700 mb-1.5">
                      Asal Sekolah <span className="text-red-500">*</span>
                    </label>
                    <div className="relative">
                      <School className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        required
                        value={formData.schoolOrigin}
                        onChange={(e) => setFormData({ ...formData, schoolOrigin: e.target.value })}
                        placeholder="Contoh: SMPN 1 Wagir / MTs Al-Huda"
                        className="w-full pl-10 pr-4 py-2.5 border border-gray-300 rounded-xl text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-sm font-semibold text-gray-700 mb-1.5">Jenis Kelamin</label>
                    <select
                      value={formData.gender}
                      onChange={(e) => setFormData({ ...formData, gender: e.target.value })}
                      className="w-full px-3.5 py-2.5 border border-gray-300 rounded-xl text-sm bg-white focus:ring-2 focus:ring-blue-500 outline-none"
                    >
                      <option value="L">Laki-laki</option>
                      <option value="P">Perempuan</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-sm font-semibold text-gray-700 mb-1.5">Jalur Pendaftaran</label>
                    <select
                      value={formData.applicantType}
                      onChange={(e) => setFormData({ ...formData, applicantType: e.target.value })}
                      className="w-full px-3.5 py-2.5 border border-gray-300 rounded-xl text-sm bg-white focus:ring-2 focus:ring-blue-500 outline-none"
                    >
                      {pathOptions.map((p) => (
                        <option key={p} value={p}>
                          {p}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1.5">Nama Orang Tua / Wali (Opsional)</label>
                    <input
                      type="text"
                      value={formData.parentName}
                      onChange={(e) => setFormData({ ...formData, parentName: e.target.value })}
                      placeholder="Nama Ayah / Ibu / Wali"
                      className="w-full px-3.5 py-2.5 border border-gray-300 rounded-xl text-sm focus:ring-2 focus:ring-blue-500 outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1.5">NIK / NISN (Opsional)</label>
                    <input
                      type="text"
                      value={formData.nationalId}
                      onChange={(e) => setFormData({ ...formData, nationalId: e.target.value })}
                      placeholder="16 digit NIK atau 10 digit NISN"
                      className="w-full px-3.5 py-2.5 border border-gray-300 rounded-xl text-sm focus:ring-2 focus:ring-blue-500 outline-none"
                    />
                  </div>

                  <div className="md:col-span-2">
                    <label className="block text-sm font-medium text-gray-700 mb-1.5">Alamat Domisili (Opsional)</label>
                    <textarea
                      rows={2}
                      value={formData.address}
                      onChange={(e) => setFormData({ ...formData, address: e.target.value })}
                      placeholder="Dusun, RT/RW, Desa/Kelurahan, Kecamatan"
                      className="w-full px-3.5 py-2.5 border border-gray-300 rounded-xl text-sm focus:ring-2 focus:ring-blue-500 outline-none"
                    />
                  </div>
                </div>

                {/* Mandatory Document Uploads: KK & KTP */}
                <div className="pt-2">
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 mb-3">
                    <h3 className="text-sm font-bold text-gray-900 uppercase tracking-wider">
                      Unggah Foto Berkas Wajib (KK &amp; KTP)
                    </h3>
                    <span className="text-xs text-emerald-700 font-medium">
                      Cukup foto langsung dari kamera HP atau Galeri (JPG/PNG) — file PDF juga diterima. Foto besar otomatis diperkecil.
                    </span>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {/* Upload KK */}
                    <div
                      className={`p-4 rounded-xl border-2 border-dashed transition-colors ${
                        kkDoc ? 'border-emerald-300 bg-emerald-50/40' : 'border-gray-300 bg-slate-50/60'
                      }`}
                    >
                      <div className="flex items-center justify-between mb-2">
                        <span className="text-sm font-bold text-gray-900">
                          1. Kartu Keluarga (KK) <span className="text-red-500">*</span>
                        </span>
                        {kkDoc && (
                          <span className="inline-flex items-center text-xs font-bold text-emerald-700">
                            <Check className="w-3.5 h-3.5 mr-1" /> Terunggah ({Math.max(1, Math.round(kkDoc.size / 1024))} KB)
                          </span>
                        )}
                      </div>
                      {kkDoc ? (
                        <div className="space-y-2">
                          <div className="text-xs text-gray-600 truncate font-medium">{kkDoc.fileName}</div>
                          {kkDoc.mimeType.startsWith('image/') && (
                            <img src={kkDoc.url} alt="Preview KK" className="h-24 w-full object-cover rounded-lg border border-emerald-200" />
                          )}
                          <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-700 cursor-pointer hover:underline">
                            Ganti Foto / File KK
                            <input
                              type="file"
                              accept="image/*,.pdf"
                              className="hidden"
                              disabled={uploadingDoc !== null}
                              onChange={(e) => handleUploadDoc(e, 'kk')}
                            />
                          </label>
                        </div>
                      ) : (
                        <label className="flex flex-col items-center justify-center py-5 cursor-pointer text-center">
                          {uploadingDoc === 'kk' ? (
                            <Loader2 className="w-7 h-7 text-blue-600 animate-spin mb-2" />
                          ) : (
                            <Upload className="w-7 h-7 text-gray-400 mb-2" />
                          )}
                          <span className="text-xs font-semibold text-blue-700">
                            {uploadingDoc === 'kk' ? 'Memperkecil & mengunggah foto KK...' : 'Ambil Foto Kamera / Pilih Gambar KK'}
                          </span>
                          <span className="text-[11px] text-gray-500 mt-1">Bisa langsung foto dari HP (tidak harus PDF)</span>
                          <input
                            type="file"
                            accept="image/*,.pdf"
                            className="hidden"
                            disabled={uploadingDoc !== null}
                            onChange={(e) => handleUploadDoc(e, 'kk')}
                          />
                        </label>
                      )}
                    </div>

                    {/* Upload KTP */}
                    <div
                      className={`p-4 rounded-xl border-2 border-dashed transition-colors ${
                        ktpDoc ? 'border-emerald-300 bg-emerald-50/40' : 'border-gray-300 bg-slate-50/60'
                      }`}
                    >
                      <div className="flex items-center justify-between mb-2">
                        <span className="text-sm font-bold text-gray-900">
                          2. KTP Orang Tua / Wali <span className="text-red-500">*</span>
                        </span>
                        {ktpDoc && (
                          <span className="inline-flex items-center text-xs font-bold text-emerald-700">
                            <Check className="w-3.5 h-3.5 mr-1" /> Terunggah ({Math.max(1, Math.round(ktpDoc.size / 1024))} KB)
                          </span>
                        )}
                      </div>
                      {ktpDoc ? (
                        <div className="space-y-2">
                          <div className="text-xs text-gray-600 truncate font-medium">{ktpDoc.fileName}</div>
                          {ktpDoc.mimeType.startsWith('image/') && (
                            <img src={ktpDoc.url} alt="Preview KTP" className="h-24 w-full object-cover rounded-lg border border-emerald-200" />
                          )}
                          <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-700 cursor-pointer hover:underline">
                            Ganti Foto / File KTP
                            <input
                              type="file"
                              accept="image/*,.pdf"
                              className="hidden"
                              disabled={uploadingDoc !== null}
                              onChange={(e) => handleUploadDoc(e, 'ktp')}
                            />
                          </label>
                        </div>
                      ) : (
                        <label className="flex flex-col items-center justify-center py-5 cursor-pointer text-center">
                          {uploadingDoc === 'ktp' ? (
                            <Loader2 className="w-7 h-7 text-blue-600 animate-spin mb-2" />
                          ) : (
                            <Upload className="w-7 h-7 text-gray-400 mb-2" />
                          )}
                          <span className="text-xs font-semibold text-blue-700">
                            {uploadingDoc === 'ktp' ? 'Memperkecil & mengunggah foto KTP...' : 'Ambil Foto Kamera / Pilih Gambar KTP'}
                          </span>
                          <span className="text-[11px] text-gray-500 mt-1">Bisa langsung foto dari HP (tidak harus PDF)</span>
                          <input
                            type="file"
                            accept="image/*,.pdf"
                            className="hidden"
                            disabled={uploadingDoc !== null}
                            onChange={(e) => handleUploadDoc(e, 'ktp')}
                          />
                        </label>
                      )}
                    </div>
                  </div>
                </div>

                {/* Security Assurance Note */}
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex items-start gap-2.5 text-xs text-slate-600">
                  <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <span>
                    Dokumen KK & KTP Anda tersimpan aman khusus di ruang data terisolasi <strong>{schoolName}</strong> dan hanya dapat diakses oleh Panitia PPDB resmi sekolah.
                  </span>
                </div>

                <button
                  type="submit"
                  disabled={submitting || uploadingDoc !== null}
                  className="w-full py-3.5 px-6 rounded-xl text-white font-bold text-base shadow-md hover:opacity-95 disabled:opacity-50 flex items-center justify-center gap-2 transition-all"
                  style={{ backgroundColor: primaryColor }}
                >
                  {submitting ? (
                    <>
                      <Loader2 className="w-5 h-5 animate-spin" /> Mengirim Formulir...
                    </>
                  ) : (
                    <>
                      Kirim Pendaftaran PPDB <ArrowRight className="w-5 h-5" />
                    </>
                  )}
                </button>
              </form>
            )}
          </div>
        )}

        {/* TAB 2: PUBLIC STATUS CHECKER */}
        {activeTab === 'status' && (
          <div className="bg-white rounded-b-2xl border border-gray-200 shadow-lg p-6 sm:p-10 space-y-6">
            <div>
              <h2 className="text-xl font-bold text-gray-900">Cek Status Pendaftaran PPDB</h2>
              <p className="text-sm text-gray-500 mt-1">
                Masukkan <strong>Nomor Pendaftaran</strong> dan <strong>Nomor HP</strong> yang Anda gunakan saat mendaftar.
              </p>
            </div>

            <form onSubmit={handleCheckStatus} className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
              <div className="md:col-span-5">
                <label className="block text-xs font-semibold uppercase tracking-wider text-gray-600 mb-1.5">
                  Nomor Pendaftaran
                </label>
                <input
                  type="text"
                  required
                  value={checkRegNo}
                  onChange={(e) => setCheckRegNo(e.target.value.toUpperCase())}
                  placeholder={`Contoh: PPDB-${getPpdbTargetStartYear(waveDisplay.effectiveAcademicYear)}-8F4K2A`}
                  className="w-full px-3.5 py-2.5 border border-gray-300 rounded-xl text-sm font-mono uppercase focus:ring-2 focus:ring-blue-500 outline-none"
                />
              </div>
              <div className="md:col-span-4">
                <label className="block text-xs font-semibold uppercase tracking-wider text-gray-600 mb-1.5">
                  Nomor HP Terdaftar
                </label>
                <input
                  type="tel"
                  required
                  value={checkPhone}
                  onChange={(e) => setCheckPhone(e.target.value)}
                  placeholder="08xxxxxxxxxx"
                  className="w-full px-3.5 py-2.5 border border-gray-300 rounded-xl text-sm focus:ring-2 focus:ring-blue-500 outline-none"
                />
              </div>
              <div className="md:col-span-3">
                <button
                  type="submit"
                  disabled={checkingStatus}
                  className="w-full py-2.5 px-4 rounded-xl text-white font-bold text-sm shadow-sm hover:opacity-95 disabled:opacity-50 inline-flex items-center justify-center gap-1.5"
                  style={{ backgroundColor: primaryColor }}
                >
                  {checkingStatus ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
                  Cek Status
                </button>
              </div>
            </form>

            {statusError && (
              <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{statusError}</span>
              </div>
            )}

            {revisionNotice && (
              <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{revisionNotice}</span>
              </div>
            )}

            {statusResult && (() => {
              const meta = STATUS_LABELS[statusResult.status] || {
                label: statusResult.status,
                desc: 'Status pendaftaran sedang diproses oleh panitia.',
                cls: 'bg-gray-50 text-gray-800 border-gray-200',
              };
              const isAccepted = statusResult.status === 'SELECTED' || statusResult.status === 'ENROLLED';
              const hasAcceptanceCard = isAccepted && Boolean(statusResult.acceptanceMessage || statusResult.voucherCode);
              return (
                <div className="space-y-5">
                  <div className="rounded-2xl border border-gray-200 overflow-hidden">
                    <div className={`p-5 border-b ${meta.cls}`}>
                      <div className="text-xs font-bold uppercase tracking-wider opacity-80">Status Terkini</div>
                      <div className="text-lg font-extrabold mt-0.5">{meta.label}</div>
                      <p className="text-xs mt-1 leading-relaxed">{meta.desc}</p>
                    </div>
                    <div className="p-5 grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm bg-white">
                      <div>
                        <span className="text-xs text-gray-500 block">Nomor Pendaftaran</span>
                        <strong className="font-mono text-gray-900">{statusResult.registrationNumber}</strong>
                      </div>
                      <div>
                        <span className="text-xs text-gray-500 block">Nama Calon Siswa</span>
                        <strong className="text-gray-900">{statusResult.fullName}</strong>
                      </div>
                      <div>
                        <span className="text-xs text-gray-500 block">Asal Sekolah</span>
                        <strong className="text-gray-900">{statusResult.schoolOrigin}</strong>
                      </div>
                      <div>
                        <span className="text-xs text-gray-500 block">Jalur &amp; Tanggal Daftar</span>
                        <strong className="text-gray-900">
                          {statusResult.applicantType} • {formatDate(statusResult.createdAt)}
                        </strong>
                      </div>
                      {statusResult.adminNotes && (
                        <div className="sm:col-span-2 p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
                          <strong>Catatan Panitia:</strong> {statusResult.adminNotes}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Revision Re-Upload Box when Panitia requested document revision */}
                  {(statusResult.canReviseDocuments || statusResult.status === 'DOCUMENT_REVISION') && (
                    <div className="rounded-2xl border border-orange-200 bg-orange-50/60 p-5 space-y-4 print:hidden">
                      <div>
                        <h3 className="text-sm font-bold text-orange-950">Unggah Ulang Berkas Perbaikan</h3>
                        <p className="text-xs text-orange-800 mt-0.5">
                          Cukup foto langsung dari kamera HP atau pilih dari Galeri (PDF juga diterima, foto besar otomatis diperkecil), lalu klik kirim perbaikan.
                        </p>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <label className="flex items-center justify-between gap-2 p-3 rounded-xl bg-white border border-orange-200 cursor-pointer hover:bg-orange-50/40">
                          <div className="min-w-0">
                            <span className="text-xs font-bold text-gray-900 block">Kartu Keluarga (KK)</span>
                            <span className="text-[11px] text-gray-500 truncate block">
                              {uploadingRevDoc === 'kk'
                                ? 'Mengunggah...'
                                : revKkDoc
                                  ? `Terpilih: ${revKkDoc.fileName}`
                                  : 'Opsional — pilih file baru'}
                            </span>
                          </div>
                          <Upload className="w-4 h-4 text-orange-600 shrink-0" />
                          <input
                            type="file"
                            accept="image/*,.pdf"
                            onChange={(e) => handleUploadRevisionDoc(e, 'kk')}
                            className="hidden"
                          />
                        </label>
                        <label className="flex items-center justify-between gap-2 p-3 rounded-xl bg-white border border-orange-200 cursor-pointer hover:bg-orange-50/40">
                          <div className="min-w-0">
                            <span className="text-xs font-bold text-gray-900 block">KTP Orang Tua / Wali</span>
                            <span className="text-[11px] text-gray-500 truncate block">
                              {uploadingRevDoc === 'ktp'
                                ? 'Mengunggah...'
                                : revKtpDoc
                                  ? `Terpilih: ${revKtpDoc.fileName}`
                                  : 'Opsional — pilih file baru'}
                            </span>
                          </div>
                          <Upload className="w-4 h-4 text-orange-600 shrink-0" />
                          <input
                            type="file"
                            accept="image/*,.pdf"
                            onChange={(e) => handleUploadRevisionDoc(e, 'ktp')}
                            className="hidden"
                          />
                        </label>
                      </div>
                      <button
                        type="button"
                        onClick={handleSubmitRevisionDocs}
                        disabled={submittingRevision || Boolean(uploadingRevDoc) || (!revKkDoc && !revKtpDoc)}
                        className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs font-bold disabled:opacity-50 cursor-pointer"
                      >
                        {submittingRevision ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
                        <span>{submittingRevision ? 'Mengirim Perbaikan...' : 'Kirim Perbaikan Berkas'}</span>
                      </button>
                    </div>
                  )}

                  {/* Printable Acceptance Message & Single-Use Benefit Coupon Card */}
                  {hasAcceptanceCard && (
                    <div className="rounded-2xl border-2 border-dashed border-emerald-400 bg-gradient-to-br from-emerald-50 via-white to-teal-50 p-6 space-y-4 shadow-sm">
                      <div className="flex flex-wrap items-start justify-between gap-4">
                        <div className="space-y-1.5 flex-1 min-w-[220px]">
                          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-600 text-white text-[11px] font-bold uppercase tracking-wider">
                            <Ticket className="w-3.5 h-3.5" />
                            <span>{statusResult.voucherCode ? 'Kupon Manfaat Penerimaan' : 'Pesan Resmi Panitia PPDB'}</span>
                          </div>
                          <h3 className="text-lg font-extrabold text-emerald-950">
                            {statusResult.voucherTitle || `Selamat Diterima di ${schoolName}`}
                          </h3>
                          {statusResult.acceptanceMessage && (
                            <p className="text-sm text-emerald-900 whitespace-pre-line leading-relaxed">
                              {statusResult.acceptanceMessage}
                            </p>
                          )}
                        </div>
                        {statusResult.voucherCode && (
                          <div className="bg-white p-3 rounded-xl border border-emerald-200 flex flex-col items-center shrink-0">
                            <QRCodeSVG
                              value={`${statusResult.registrationNumber}|${statusResult.voucherCode}`}
                              size={92}
                            />
                            <span className="mt-1.5 text-[10px] font-mono font-bold text-emerald-900">
                              {statusResult.voucherCode}
                            </span>
                          </div>
                        )}
                      </div>

                      {statusResult.voucherCode && (
                        <div className="pt-3 border-t border-emerald-200/80 flex flex-wrap items-center justify-between gap-3 text-xs">
                          <div className="space-y-0.5">
                            <div>
                              <span className="text-gray-600">Kode Kupon: </span>
                              <strong className="font-mono text-emerald-900">{statusResult.voucherCode}</strong>
                              {statusResult.voucherExpiresAt && (
                                <span className="text-gray-600">
                                  {' '}• Berlaku s/d <strong>{formatDateIdShort(statusResult.voucherExpiresAt)}</strong>
                                </span>
                              )}
                            </div>
                            <div className="font-semibold">
                              {statusResult.voucherRedeemedAt ? (
                                <span className="text-slate-600">
                                  Status: SUDAH DIAMBIL pada {formatDateIdShort(statusResult.voucherRedeemedAt)}
                                </span>
                              ) : (
                                <span className="text-emerald-700">
                                  Status: AKTIF — Tunjukkan kartu / screenshot ini ke TU Sekolah
                                </span>
                              )}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => window.print()}
                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold print:hidden cursor-pointer"
                          >
                            <Printer className="w-3.5 h-3.5" />
                            <span>Cetak / Simpan Kupon</span>
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })()}
          </div>
        )}
      </section>

      {/* Dynamic Wave Info & School Contact */}
      <section className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 pb-16 space-y-8 print:hidden">
        {activeWave && (
          <div className="bg-white rounded-2xl border border-gray-200 p-6 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="p-2.5 rounded-xl bg-blue-50 text-blue-600 shrink-0">
                <Calendar className="w-5 h-5" />
              </div>
              <div>
                <div className="text-xs font-bold uppercase tracking-wider text-blue-700">
                  {waveDisplay.effectiveWaveName}
                  {!waveDisplay.effectiveWaveName.includes(waveDisplay.effectiveAcademicYear)
                    ? ` • TA ${waveDisplay.effectiveAcademicYear}`
                    : ''}
                </div>
                <div className="font-bold text-gray-900">
                  Periode: {formatDate(activeWave.startDate)} – {formatDate(activeWave.endDate)}
                </div>
                <div className="text-xs text-gray-500 mt-0.5">
                  Kuota: {activeWave.quota ? `${activeWave.quota} siswa` : 'Sesuai ketersediaan'} • Jalur: {pathOptions.join(', ')}
                </div>
              </div>
            </div>
            <span className="inline-flex items-center px-3 py-1 rounded-full text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 self-start md:self-center">
              <Clock className="w-3.5 h-3.5 mr-1" /> {activeWave.status === WaveStatus.OPEN ? 'Pendaftaran Dibuka' : activeWave.status}
            </span>
          </div>
        )}

        {/* Dynamic School Contact Cards */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="bg-white p-5 rounded-2xl border border-gray-200 flex items-start gap-3">
            <Phone className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
            <div>
              <div className="text-xs font-bold text-gray-500 uppercase">Telepon / WhatsApp</div>
              <div className="text-sm font-semibold text-gray-900 mt-0.5">
                {tenantProfile?.phone || 'Hubungi sekretariat sekolah'}
              </div>
            </div>
          </div>
          <div className="bg-white p-5 rounded-2xl border border-gray-200 flex items-start gap-3">
            <Mail className="w-5 h-5 text-blue-600 shrink-0 mt-0.5" />
            <div className="min-w-0">
              <div className="text-xs font-bold text-gray-500 uppercase">Email Resmi</div>
              <div className="text-sm font-semibold text-gray-900 mt-0.5 truncate">
                {tenantProfile?.email || '-'}
              </div>
            </div>
          </div>
          <div className="bg-white p-5 rounded-2xl border border-gray-200 flex items-start gap-3">
            <MapPin className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
            <div>
              <div className="text-xs font-bold text-gray-500 uppercase">Sekretariat Sekolah</div>
              <div className="text-sm font-semibold text-gray-900 mt-0.5">
                {tenantProfile?.address || '-'}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Curated Sponsor Slot */}
      {tenantProfile && (
        <SponsoredAdSlot
          slot="PUBLIC_WEBSITE"
          role="public"
          schoolName={tenantProfile.schoolName}
          schoolAddress={tenantProfile.address}
        />
      )}

      {/* Footer */}
      <footer className="bg-white border-t border-gray-200 py-8 print:hidden">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 text-center text-xs text-gray-500">
          &copy; {new Date().getFullYear()} {schoolName}. Portal PPDB Resmi — Diberdayakan oleh EduOS.
        </div>
      </footer>
    </div>
  );
}
