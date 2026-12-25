import React, { useEffect, useRef, useState } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { useTenant } from '../../foundation/tenant/TenantContext';
import { 
  Users, BookOpen, GraduationCap, FileText, 
  CreditCard, Calendar, Activity, AlertCircle, 
  CheckCircle, ChevronDown, Bell, Clock, ArrowRight,
  ClipboardList, Award, Camera, QrCode, X
} from 'lucide-react';
import { ParentDashboardWorkflow } from '../../workflows/parent/ParentDashboardWorkflow';
import { ParentDashboardDTO } from '../../domains/parent/dtos/ParentFacadeDTO';
import SchoolNotReadyBanner from '../../components/onboarding/SchoolNotReadyBanner';
import PublishedRaportViewerCard from '../../components/academic/PublishedRaportViewerCard';

interface ChildLmsSummary {
  totalAssignments: number;
  submittedCount: number;
  pendingCount: number;
  gradedAverage: number | null;
  upcomingAssignments: { id: string; title: string; subject: string; dueDate: number | null }[];
  recentGrades: { id: string; title: string; subject: string; finalScore: number; maxScore: number; teacherFeedback: string; gradedAt: number | null }[];
}

export default function ParentDashboard() {
  const { profile } = useAuth();
  const { activeTenant } = useTenant();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  
  const [linkedStudents, setLinkedStudents] = useState<any[]>([]);
  const [selectedStudentId, setSelectedStudentId] = useState<string | null>(null);
  const [dashboardData, setDashboardData] = useState<ParentDashboardDTO | null>(null);
  const [lmsSummary, setLmsSummary] = useState<ChildLmsSummary | null>(null);
  const [loadingLms, setLoadingLms] = useState(false);
  const [showAddStudent, setShowAddStudent] = useState(false);
  const [linkMode, setLinkMode] = useState<'code' | 'identity'>('code');
  const [linkCodeInput, setLinkCodeInput] = useState('');
  const [identityNisn, setIdentityNisn] = useState('');
  const [identityBirthDate, setIdentityBirthDate] = useState('');
  const [identityPhone, setIdentityPhone] = useState('');
  const [submittingLink, setSubmittingLink] = useState(false);
  const [linkSuccessMsg, setLinkSuccessMsg] = useState<string | null>(null);
  const autoRedeemedRef = useRef(false);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [scannerError, setScannerError] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const scanTimerRef = useRef<number | null>(null);

  const extractCodeFromPayload = (raw: string) => {
    const trimmed = String(raw || '').trim();
    if (!trimmed) return '';
    try {
      if (/^https?:\/\//i.test(trimmed) || trimmed.includes('linkParent=')) {
        const parsed = new URL(trimmed, window.location.origin);
        const param = parsed.searchParams.get('linkParent');
        if (param) return param.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
      }
    } catch {
      // ignore
    }
    return trimmed.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
  };

  const stopCameraScanner = () => {
    if (scanTimerRef.current !== null) {
      window.clearInterval(scanTimerRef.current);
      scanTimerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setScannerOpen(false);
  };

  const reloadLinkedStudents = async (preferredStudentId?: string) => {
    if (!profile?.uid) return;
    const studentsRes = await ParentDashboardWorkflow.getLinkedStudents(profile.uid);
    if (studentsRes.isSuccess) {
      const students = studentsRes.getValue();
      setLinkedStudents(students);
      if (preferredStudentId) {
        setSelectedStudentId(preferredStudentId);
      } else if (students.length > 0 && !selectedStudentId) {
        setSelectedStudentId(students[0].studentProfile?.userId || students[0].relation.studentId);
      }
    }
  };

  const handleRedeemCode = async (rawValue: string) => {
    const cleaned = extractCodeFromPayload(rawValue);
    if (!cleaned || !profile?.uid) return;
    setSubmittingLink(true);
    setError(null);
    setLinkSuccessMsg(null);
    try {
      const res = await ParentDashboardWorkflow.linkParentByCode(profile.uid, cleaned, activeTenant?.id || '');
      if (res.isSuccess) {
        const linked = res.getValue();
        stopCameraScanner();
        setLinkCodeInput('');
        setShowAddStudent(false);
        setLinkSuccessMsg(`Berhasil menautkan akun siswa ${linked.studentName}.`);
        await reloadLinkedStudents(linked.studentId);
      } else if (res.isFailure) {
        setError(String(res.getError() || 'Gagal menautkan akun siswa.'));
      }
    } catch (err: any) {
      setError(err?.message || 'Gagal menghubungkan akun siswa.');
    } finally {
      setSubmittingLink(false);
    }
  };

  const startCameraScanner = async () => {
    setScannerError(null);
    setError(null);
    const DetectorCtor = (window as any).BarcodeDetector;
    if (!navigator.mediaDevices?.getUserMedia) {
      setScannerError('Kamera tidak tersedia di perangkat/browser ini. Gunakan kamera HP bawaan untuk memindai QR atau ketik kode 8 karakter.');
      return;
    }
    if (!DetectorCtor) {
      setScannerError('Browser ini belum mendukung pemindai QR langsung. Pindai QR siswa dengan kamera HP bawaan (akan membuka EduOS otomatis) atau ketik kode 8 karakter.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false,
      });
      streamRef.current = stream;
      setScannerOpen(true);
      const detector = new DetectorCtor({ formats: ['qr_code'] });

      window.setTimeout(() => {
        if (videoRef.current && streamRef.current) {
          videoRef.current.srcObject = streamRef.current;
          videoRef.current.play().catch(() => {});
        }
      }, 60);

      scanTimerRef.current = window.setInterval(async () => {
        const videoEl = videoRef.current;
        if (!videoEl || videoEl.readyState < 2) return;
        try {
          const results = await detector.detect(videoEl);
          if (results && results.length > 0 && results[0]?.rawValue) {
            const extracted = extractCodeFromPayload(results[0].rawValue);
            if (extracted.length >= 6) {
              stopCameraScanner();
              setLinkCodeInput(extracted);
              void handleRedeemCode(extracted);
            }
          }
        } catch {
          // ignore transient frame read errors
        }
      }, 280);
    } catch {
      stopCameraScanner();
      setScannerError('Izin kamera ditolak atau kamera sedang digunakan aplikasi lain. Anda tetap dapat memasukkan kode 8 karakter secara manual.');
    }
  };

  useEffect(() => {
    return () => {
      stopCameraScanner();
    };
  }, []);

  const handleLinkByIdentity = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!identityNisn.trim() || !identityBirthDate || !profile?.uid) return;
    setSubmittingLink(true);
    setError(null);
    setLinkSuccessMsg(null);
    try {
      const res = await ParentDashboardWorkflow.linkParentByStudentIdentity({
        nisn: identityNisn.trim(),
        birthDate: identityBirthDate,
        parentPhone: identityPhone.trim() || (profile as any)?.waNumber || (profile as any)?.phone || '',
        tenantId: activeTenant?.id || '',
      });
      if (res.isSuccess) {
        const linked = res.getValue();
        setIdentityNisn('');
        setIdentityBirthDate('');
        setShowAddStudent(false);
        setLinkSuccessMsg(`Berhasil menautkan akun siswa ${linked.studentName} melalui verifikasi biodata.`);
        await reloadLinkedStudents(linked.studentId);
      } else if (res.isFailure) {
        setError(String(res.getError() || 'Gagal memverifikasi data siswa.'));
      }
    } catch (err: any) {
      setError(err?.message || 'Gagal menghubungkan akun siswa.');
    } finally {
      setSubmittingLink(false);
    }
  };

  useEffect(() => {
    if (!profile?.uid || autoRedeemedRef.current) return;
    try {
      const params = new URLSearchParams(window.location.search);
      const fromUrl = params.get('linkParent');
      const fromStorage = sessionStorage.getItem('pendingParentLinkCode');
      const raw = fromUrl || fromStorage || '';
      const cleaned = extractCodeFromPayload(raw);
      if (cleaned.length >= 6) {
        autoRedeemedRef.current = true;
        setLinkCodeInput(cleaned);
        sessionStorage.removeItem('pendingParentLinkCode');
        if (fromUrl) {
          params.delete('linkParent');
          const nextQs = params.toString();
          const nextUrl = `${window.location.pathname}${nextQs ? `?${nextQs}` : ''}${window.location.hash}`;
          window.history.replaceState({}, '', nextUrl);
        }
        void handleRedeemCode(cleaned);
      }
    } catch {
      // ignore
    }
  }, [profile?.uid]);

  useEffect(() => {
    const init = async () => {
      if (!profile?.uid) return;
      setLoading(true);
      
      try {
        await reloadLinkedStudents();
      } catch (err: any) {
        console.error("Failed to initialize parent dashboard", err);
        setError("Gagal memuat profil parent: " + (err.message || String(err)));
      } finally {
        setLoading(false);
      }
    };

    init();
  }, [profile?.uid]);
  useEffect(() => {
    const fetchDashboard = async () => {
      if (!profile?.uid || !selectedStudentId) return;
      
      const dashRes = await ParentDashboardWorkflow.getDashboardSummary(profile.uid, selectedStudentId);
      if (dashRes.isSuccess) {
        setDashboardData(dashRes.getValue());
        setError(null);
      } else {
        setError(dashRes.isFailure ? dashRes.getError() as string : 'Terjadi kesalahan');
      }
    };

    fetchDashboard();
  }, [selectedStudentId, profile?.uid]);

  useEffect(() => {
    let active = true;
    const fetchChildLms = async () => {
      if (!profile?.uid || !selectedStudentId) {
        setLmsSummary(null);
        return;
      }
      setLoadingLms(true);
      try {
        const tenantId = activeTenant?.id || 'default';
        const res = await fetch(
          `/api/lms/parent/child-summary?tenantId=${encodeURIComponent(tenantId)}&studentId=${encodeURIComponent(selectedStudentId)}`,
          { credentials: 'include' }
        );
        const json = await res.json().catch(() => null);
        if (active && res.ok && json?.success) {
          setLmsSummary({
            totalAssignments: Number(json.totalAssignments || 0),
            submittedCount: Number(json.submittedCount || 0),
            pendingCount: Number(json.pendingCount || 0),
            gradedAverage: json.gradedAverage != null ? Number(json.gradedAverage) : null,
            upcomingAssignments: Array.isArray(json.upcomingAssignments) ? json.upcomingAssignments : [],
            recentGrades: Array.isArray(json.recentGrades) ? json.recentGrades : [],
          });
        } else if (active) {
          setLmsSummary(null);
        }
      } catch {
        if (active) setLmsSummary(null);
      } finally {
        if (active) setLoadingLms(false);
      }
    };
    fetchChildLms();
    return () => { active = false; };
  }, [selectedStudentId, profile?.uid, activeTenant?.id]);

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600"></div>
      </div>
    );
  }

  return (
    <div className="space-y-5 sm:space-y-6">
      <SchoolNotReadyBanner roleLabel="Orang Tua" />
      {/* HEADER SECTION */}
      <div className="bg-white rounded-xl shadow-none sm:shadow-sm border border-slate-200 overflow-hidden">
        <div className="p-5 sm:p-7 bg-gradient-to-br from-emerald-800 to-emerald-700 text-white">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-5">
            <div className="flex items-center gap-4">
              <div className="h-14 w-14 sm:h-16 sm:w-16 rounded-xl bg-white/15 flex items-center justify-center border border-white/25 backdrop-blur-sm shrink-0">
                <Users className="h-7 w-7 sm:h-8 sm:w-8 text-white" />
              </div>
              <div>
                <h1 className="text-xl sm:text-2xl font-bold tracking-tight">{profile?.displayName || 'Portal Orang Tua'}</h1>
                <p className="text-emerald-100 text-sm mt-1 flex items-center gap-2">
                  <span>Orang Tua / Wali</span>
                  <span className="w-1 h-1 rounded-full bg-emerald-300"></span>
                  <span>{linkedStudents.length} Anak Terhubung</span>
                </p>
              </div>
            </div>
            
            <div className="flex items-center gap-3">
              <button className="p-2.5 bg-white/15 hover:bg-white/25 rounded-lg transition-colors relative border border-white/20">
                <Bell className="h-5 w-5" />
                <span className="absolute top-1.5 right-1.5 w-2 h-2 bg-rose-400 rounded-full border border-emerald-700"></span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {linkSuccessMsg && (
        <div className="bg-emerald-50 text-emerald-700 p-4 rounded-xl border border-emerald-200 flex items-center justify-between gap-3">
           <div className="flex items-center gap-2.5 text-sm font-medium">
             <CheckCircle className="h-5 w-5 shrink-0" />
             <p>{linkSuccessMsg}</p>
           </div>
           <button type="button" onClick={() => setLinkSuccessMsg(null)} className="text-emerald-600 hover:text-emerald-800">
             <X className="h-4 w-4" />
           </button>
        </div>
      )}

      {error && (
        <div className="bg-red-50 text-red-600 p-4 rounded-xl border border-red-100 flex items-center gap-3">
           <AlertCircle className="h-5 w-5 shrink-0" />
           <p>{error}</p>
        </div>
      )}

      {/* STUDENT SELECTOR */}
      {linkedStudents.length > 0 && (
        <div className="bg-white p-3.5 sm:p-4 rounded-xl shadow-none sm:shadow-sm border border-slate-200 flex gap-3 overflow-x-auto no-scrollbar">
          {linkedStudents.map((link) => {
            const stuId = link.studentProfile?.userId || link.relation.studentId;
            return (
            <button
              key={stuId}
              onClick={() => setSelectedStudentId(stuId)}
              className={`flex items-center gap-3 p-3 rounded-xl min-w-[200px] border transition-all ${
                selectedStudentId === stuId
                  ? 'border-emerald-700 bg-emerald-50/60 ring-1 ring-emerald-700'
                  : 'border-slate-200 hover:border-emerald-300 hover:bg-slate-50'
              }`}
            >
              <div className={`h-10 w-10 rounded-lg flex items-center justify-center shrink-0 ${
                selectedStudentId === stuId ? 'bg-emerald-700' : 'bg-slate-100'
              }`}>
                <GraduationCap className={`h-5 w-5 ${
                  selectedStudentId === stuId ? 'text-white' : 'text-slate-500'
                }`} />
              </div>
              <div className="text-left min-w-0">
                <p className={`font-semibold text-sm truncate ${
                   selectedStudentId === stuId ? 'text-emerald-900' : 'text-slate-700'
                }`}>
                  {link.studentProfile?.fullName || 'Nama Siswa'}
                </p>
                <p className="text-xs text-slate-500 truncate">
                  {link.studentProfile?.nis || '-'} • Kelas {link.studentProfile?.className || '-'}
                </p>
              </div>
            </button>
            );
          })}
          
          <button
            onClick={() => setShowAddStudent(true)}
            className="flex items-center gap-3 p-3 rounded-xl min-w-[190px] border border-dashed border-slate-300 hover:border-emerald-400 hover:bg-emerald-50/50 transition-all text-emerald-700"
          >
            <div className="h-10 w-10 rounded-lg flex items-center justify-center bg-emerald-50 text-emerald-700 border border-emerald-200 shrink-0">
               <span className="text-xl font-bold">+</span>
            </div>
            <div className="text-left">
               <p className="font-semibold text-sm">Tambah Siswa</p>
               <p className="text-xs text-slate-500">Pakai Kode Sambungan</p>
            </div>
          </button>
        </div>
      )}

      {(!linkedStudents.length || showAddStudent) && !loading && (
         <div className="bg-white p-6 sm:p-8 rounded-2xl border border-gray-100 shadow-sm flex flex-col items-center justify-center text-center max-w-xl mx-auto mt-6 relative">
            {linkedStudents.length > 0 && (
               <button 
                 type="button"
                 onClick={() => {
                   stopCameraScanner();
                   setShowAddStudent(false);
                 }}
                 className="absolute top-4 right-4 text-gray-400 hover:text-gray-600 font-medium text-sm p-2 bg-gray-100 rounded-lg"
               >
                 Tutup
               </button>
            )}
            <div className="w-12 h-12 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center mb-3">
              <QrCode className="h-6 w-6" />
            </div>
            <h3 className="font-bold text-xl text-gray-900 mb-1.5">Hubungkan Profil Siswa</h3>
            <p className="text-sm text-gray-500 mb-4 max-w-md">
              Pilih cara termudah untuk menautkan akun putra/putri Anda ke Portal Orang Tua.
            </p>

            <div className="flex w-full max-w-sm rounded-xl bg-gray-100 p-1 mb-5">
              <button
                type="button"
                onClick={() => {
                  setLinkMode('code');
                  setError(null);
                }}
                className={`flex-1 py-2 rounded-lg text-xs font-bold transition-colors ${
                  linkMode === 'code'
                    ? 'bg-white text-indigo-700 shadow-xs'
                    : 'text-gray-600 hover:text-gray-900'
                }`}
              >
                Kode / Scan QR
              </button>
              <button
                type="button"
                onClick={() => {
                  stopCameraScanner();
                  setLinkMode('identity');
                  setError(null);
                  if (!identityPhone && ((profile as any)?.waNumber || (profile as any)?.phone)) {
                    setIdentityPhone((profile as any)?.waNumber || (profile as any)?.phone || '');
                  }
                }}
                className={`flex-1 py-2 rounded-lg text-xs font-bold transition-colors ${
                  linkMode === 'identity'
                    ? 'bg-white text-indigo-700 shadow-xs'
                    : 'text-gray-600 hover:text-gray-900'
                }`}
              >
                NISN &amp; Tgl Lahir
              </button>
            </div>

            {linkMode === 'code' ? (
              <>
                <p className="text-xs text-gray-500 mb-4 max-w-md">
                  Pindai QR atau masukkan kode sekali pakai 8 karakter dari tab <strong>Profil</strong> akun siswa (berlaku 24 jam).
                </p>

                {scannerOpen && (
                  <div className="w-full max-w-sm mb-4 rounded-xl overflow-hidden border border-indigo-200 bg-slate-950 relative">
                    <video ref={videoRef} playsInline muted autoPlay className="w-full aspect-square object-cover" />
                    <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
                      <div className="w-48 h-48 border-2 border-indigo-400/90 rounded-2xl shadow-[0_0_0_9999px_rgba(15,23,42,0.45)]" />
                    </div>
                    <button
                      type="button"
                      onClick={stopCameraScanner}
                      className="absolute top-2.5 right-2.5 bg-slate-900/80 hover:bg-slate-900 text-white text-xs font-semibold px-2.5 py-1.5 rounded-lg inline-flex items-center gap-1"
                    >
                      <X className="w-3.5 h-3.5" /> Tutup Kamera
                    </button>
                  </div>
                )}

                {scannerError && (
                  <div className="w-full max-w-sm mb-4 rounded-xl bg-amber-50 border border-amber-200 px-3.5 py-2.5 text-xs text-amber-800 text-left">
                    {scannerError}
                  </div>
                )}

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void handleRedeemCode(linkCodeInput);
                  }}
                  className="w-full max-w-sm space-y-2.5"
                >
                  <div className="flex gap-2">
                    <input 
                      name="linkCode"
                      type="text"
                      value={linkCodeInput}
                      onChange={(e) => setLinkCodeInput(e.target.value.toUpperCase())}
                      placeholder="Contoh: 7K4M9P2X"
                      className="flex-1 px-4 py-3 rounded-xl border border-gray-300 focus:outline-none focus:ring-2 focus:ring-indigo-500 font-mono text-center uppercase tracking-widest"
                      required
                    />
                    <button 
                      type="submit"
                      disabled={submittingLink || !linkCodeInput.trim()}
                      className="bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white px-5 py-3 rounded-xl font-medium transition-colors whitespace-nowrap"
                    >
                      {submittingLink ? 'Menautkan...' : 'Sambungkan'}
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={scannerOpen ? stopCameraScanner : startCameraScanner}
                    disabled={submittingLink}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-indigo-200 bg-indigo-50/70 hover:bg-indigo-100 text-indigo-700 text-sm font-semibold transition-colors"
                  >
                    <Camera className="w-4 h-4" />
                    {scannerOpen ? 'Hentikan Pemindai Kamera' : 'Scan QR Kamera'}
                  </button>
                </form>
              </>
            ) : (
              <form onSubmit={handleLinkByIdentity} className="w-full max-w-sm space-y-3 text-left">
                <p className="text-xs text-gray-500 text-center">
                  Cocokkan NISN, Tanggal Lahir anak, dan Nomor WA Orang Tua yang terdaftar di biodata sekolah (tanpa perlu pinjam HP anak).
                </p>
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">NISN / NIS Anak</label>
                  <input
                    type="text"
                    required
                    value={identityNisn}
                    onChange={(e) => setIdentityNisn(e.target.value)}
                    placeholder="Contoh: 0084512001"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Tanggal Lahir Anak</label>
                  <input
                    type="date"
                    required
                    value={identityBirthDate}
                    onChange={(e) => setIdentityBirthDate(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Nomor WhatsApp Orang Tua (Terdaftar di Sekolah)</label>
                  <input
                    type="tel"
                    required
                    value={identityPhone}
                    onChange={(e) => setIdentityPhone(e.target.value)}
                    placeholder="Contoh: 081234567890"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
                <button
                  type="submit"
                  disabled={submittingLink || !identityNisn.trim() || !identityBirthDate}
                  className="w-full bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white py-2.5 rounded-xl text-sm font-bold transition-colors"
                >
                  {submittingLink ? 'Memverifikasi...' : 'Verifikasi & Hubungkan Anak'}
                </button>
              </form>
            )}
         </div>
      )}
             
      {dashboardData && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="space-y-6 lg:col-span-2">
             {/* QUICK SUMMARY (Today) */}
             <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-6">
                <h3 className="font-semibold text-gray-800 mb-4 flex items-center gap-2">
                   <Activity className="h-5 w-5 text-indigo-500" />
                   Ringkasan Hari Ini
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                   <div className="p-4 bg-gray-50 rounded-lg border border-gray-100">
                      <p className="text-sm text-gray-500 mb-1">Status Kehadiran</p>
                      <p className="font-semibold text-green-600 flex items-center gap-2">
                         <CheckCircle className="h-4 w-4" /> Hadir
                      </p>
                   </div>
                   <div className="p-4 bg-gray-50 rounded-lg border border-gray-100">
                      <p className="text-sm text-gray-500 mb-1">Jadwal Berikutnya</p>
                      <p className="font-semibold text-gray-800 flex items-center gap-2">
                         <Clock className="h-4 w-4 text-gray-400" /> Matematika (09:00)
                      </p>
                   </div>
                </div>
             </div>

             {/* ATTENDANCE & ACADEMIC GRID */}
             <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                
                {/* ATTENDANCE */}
                <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-6">
                   <div className="flex justify-between items-start mb-4">
                      <h3 className="font-semibold text-gray-800 flex items-center gap-2">
                         <Calendar className="h-5 w-5 text-emerald-500" />
                         Kehadiran
                      </h3>
                   </div>
                   
                   <div className="flex items-end gap-2 mb-6">
                      <span className="text-3xl font-bold text-gray-800">
                         {dashboardData.attendance.totalMeetings > 0 
                            ? Math.round((dashboardData.attendance.present / dashboardData.attendance.totalMeetings) * 100) 
                            : 0}%
                      </span>
                      <span className="text-sm text-gray-500 mb-1">Tingkat Kehadiran</span>
                   </div>

                   <div className="space-y-3">
                      <div className="flex justify-between text-sm">
                         <span className="text-gray-500">Hadir</span>
                         <span className="font-medium text-emerald-600">{dashboardData.attendance.present} Hari</span>
                      </div>
                      <div className="flex justify-between text-sm">
                         <span className="text-gray-500">Sakit / Izin</span>
                         <span className="font-medium text-yellow-600">{dashboardData.attendance.sick + dashboardData.attendance.leave} Hari</span>
                      </div>
                      <div className="flex justify-between text-sm">
                         <span className="text-gray-500">Alfa</span>
                         <span className="font-medium text-red-600">{dashboardData.attendance.absent} Hari</span>
                      </div>
                   </div>
                   
                   <button className="w-full mt-6 py-2 text-sm text-indigo-600 font-medium hover:bg-indigo-50 rounded-lg transition-colors flex items-center justify-center gap-2">
                      Detail Kehadiran <ArrowRight className="h-4 w-4" />
                   </button>
                </div>

                {/* ACADEMIC */}
                <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-6">
                   <div className="flex justify-between items-start mb-4">
                      <h3 className="font-semibold text-gray-800 flex items-center gap-2">
                         <BookOpen className="h-5 w-5 text-blue-500" />
                         Akademik
                      </h3>
                   </div>
                   
                   <div className="flex items-end gap-2 mb-6">
                      <span className="text-3xl font-bold text-gray-800">{dashboardData.academic.averageGrade || 0}</span>
                      <span className="text-sm text-gray-500 mb-1">Rata-rata Nilai</span>
                   </div>

                   <div className="space-y-3">
                      <div className="flex justify-between text-sm">
                         <span className="text-gray-500">Semester</span>
                         <span className="font-medium text-gray-800">{dashboardData.academic.currentSemester}</span>
                      </div>
                      <div className="flex justify-between text-sm">
                         <span className="text-gray-500">Peringkat Kelas</span>
                         <span className="font-medium text-gray-800">{dashboardData.academic.rank ? `${dashboardData.academic.rank}` : '-'}</span>
                      </div>
                      <div className="flex justify-between text-sm">
                         <span className="text-gray-500">Status</span>
                         <span className="font-medium text-green-600 capitalize">{dashboardData.studentProfile.status}</span>
                      </div>
                   </div>

                   <button className="w-full mt-6 py-2 text-sm text-indigo-600 font-medium hover:bg-indigo-50 rounded-lg transition-colors flex items-center justify-center gap-2">
                      Lihat Rapor <ArrowRight className="h-4 w-4" />
                   </button>
                </div>
             </div>

             {/* STATUS TUGAS & KELAS DIGITAL ANAK (LMS) */}
             <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-6">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                   <h3 className="font-semibold text-gray-800 flex items-center gap-2">
                      <ClipboardList className="h-5 w-5 text-indigo-500" />
                      Status Tugas &amp; Kelas Digital Anak (LMS)
                   </h3>
                   {lmsSummary?.gradedAverage != null && (
                      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                         <Award className="h-3.5 w-3.5" />
                         Rata-rata Nilai LMS: {lmsSummary.gradedAverage}
                      </span>
                   )}
                </div>

                {loadingLms ? (
                   <div className="py-8 flex items-center justify-center">
                      <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-indigo-600"></div>
                   </div>
                ) : !lmsSummary || lmsSummary.totalAssignments === 0 ? (
                   <div className="p-5 rounded-xl bg-gray-50 border border-dashed border-gray-200 text-center text-sm text-gray-500">
                      Belum ada tugas atau kuis Kelas Digital (LMS) yang diterbitkan untuk kelas anak Anda.
                   </div>
                ) : (
                   <div className="space-y-5">
                      <div className="grid grid-cols-3 gap-3">
                         <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-100">
                            <p className="text-xs text-slate-500">Total Tugas</p>
                            <p className="text-xl font-bold text-slate-800 mt-0.5">{lmsSummary.totalAssignments}</p>
                         </div>
                         <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-100">
                            <p className="text-xs text-emerald-700">Dikumpulkan</p>
                            <p className="text-xl font-bold text-emerald-700 mt-0.5">{lmsSummary.submittedCount}</p>
                         </div>
                         <div className={`p-3.5 rounded-xl border ${lmsSummary.pendingCount > 0 ? 'bg-amber-50 border-amber-200' : 'bg-gray-50 border-gray-100'}`}>
                            <p className={`text-xs ${lmsSummary.pendingCount > 0 ? 'text-amber-700' : 'text-gray-500'}`}>Belum Dikerjakan</p>
                            <p className={`text-xl font-bold mt-0.5 ${lmsSummary.pendingCount > 0 ? 'text-amber-700' : 'text-gray-700'}`}>{lmsSummary.pendingCount}</p>
                         </div>
                      </div>

                      {lmsSummary.upcomingAssignments.length > 0 && (
                         <div>
                            <p className="text-xs font-semibold uppercase tracking-wider text-gray-500 mb-2">
                               Tugas Menunggu Dikerjakan
                            </p>
                            <div className="space-y-2">
                               {lmsSummary.upcomingAssignments.map((task) => {
                                  const isOverdue = task.dueDate != null && task.dueDate < Date.now();
                                  return (
                                     <div key={task.id} className="flex items-center justify-between gap-3 p-3 rounded-lg bg-gray-50 border border-gray-100">
                                        <div className="min-w-0">
                                           <p className="text-sm font-semibold text-gray-800 truncate">{task.title}</p>
                                           <p className="text-xs text-gray-500">{task.subject || 'Mata Pelajaran'}</p>
                                        </div>
                                        <span className={`shrink-0 text-xs font-medium px-2.5 py-1 rounded-full ${isOverdue ? 'bg-red-100 text-red-700' : 'bg-amber-100 text-amber-800'}`}>
                                           {task.dueDate
                                              ? `${isOverdue ? 'Terlambat: ' : 'Batas: '}${new Date(task.dueDate).toLocaleDateString('id-ID', { day: 'numeric', month: 'short' })}`
                                              : 'Belum dikumpulkan'}
                                        </span>
                                     </div>
                                  );
                               })}
                            </div>
                         </div>
                      )}

                      {lmsSummary.recentGrades.length > 0 && (
                         <div>
                            <p className="text-xs font-semibold uppercase tracking-wider text-gray-500 mb-2">
                               Hasil Nilai LMS Terbaru
                            </p>
                            <div className="space-y-2">
                               {lmsSummary.recentGrades.map((g) => (
                                  <div key={g.id} className="flex items-start justify-between gap-3 p-3 rounded-lg bg-emerald-50/40 border border-emerald-100">
                                     <div className="min-w-0">
                                        <p className="text-sm font-semibold text-gray-800 truncate">{g.title}</p>
                                        <p className="text-xs text-gray-500">{g.subject || 'Mata Pelajaran'}</p>
                                        {g.teacherFeedback && (
                                           <p className="text-xs text-gray-600 mt-1 italic">&ldquo;{g.teacherFeedback}&rdquo;</p>
                                        )}
                                     </div>
                                     <div className="shrink-0 text-right">
                                        <span className="text-base font-bold text-emerald-700">{g.finalScore}</span>
                                        <span className="text-xs text-gray-400">/{g.maxScore}</span>
                                     </div>
                                  </div>
                               ))}
                            </div>
                         </div>
                      )}
                   </div>
                )}
             </div>

          </div>

          {/* RIGHT COLUMN: Finance, Docs, Quick Actions */}
          <div className="space-y-6">
             <PublishedRaportViewerCard
               studentId={selectedStudentId}
               tenantId={activeTenant?.id}
               schoolName={activeTenant?.name}
             />

             {/* FINANCE */}
             <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-6">
                <h3 className="font-semibold text-gray-800 mb-4 flex items-center gap-2">
                   <CreditCard className="h-5 w-5 text-rose-500" />
                   Keuangan
                </h3>
                
                <div className={`p-4 rounded-xl border mb-4 ${
                   dashboardData.finance.status === 'Clear' 
                   ? 'bg-green-50 border-green-100' 
                   : 'bg-rose-50 border-rose-100'
                }`}>
                   <p className="text-sm text-gray-600 mb-1">Total Tunggakan</p>
                   <p className={`text-2xl font-bold ${
                      dashboardData.finance.status === 'Clear' ? 'text-green-700' : 'text-rose-700'
                   }`}>
                      Rp {dashboardData.finance.totalUnpaid.toLocaleString('id-ID')}
                   </p>
                </div>

                <button className="w-full py-2 text-sm text-indigo-600 font-medium hover:bg-indigo-50 rounded-lg transition-colors flex items-center justify-center gap-2">
                   Riwayat Pembayaran <ArrowRight className="h-4 w-4" />
                </button>
             </div>

             {/* NOTIFICATIONS / ALERTS */}
             <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-6">
                <h3 className="font-semibold text-gray-800 mb-4 flex items-center gap-2">
                   <Bell className="h-5 w-5 text-amber-500" />
                   Notifikasi Terbaru
                </h3>
                
                <div className="space-y-3">
                   {dashboardData.notifications.length > 0 ? (
                      dashboardData.notifications.map(notif => (
                         <div key={notif.id} className="p-3 bg-gray-50 rounded-lg border border-gray-100 text-sm">
                            <p className="font-medium text-gray-800">{notif.title}</p>
                            <p className="text-gray-500 text-xs mt-1">{new Date(notif.date).toLocaleDateString()}</p>
                         </div>
                      ))
                   ) : (
                      <div className="text-center py-6 text-gray-500 text-sm">
                         Tidak ada notifikasi baru.
                      </div>
                   )}
                </div>
             </div>

             {/* QUICK ACTIONS */}
             <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-6">
                <h3 className="font-semibold text-gray-800 mb-4 flex items-center gap-2">
                   <FileText className="h-5 w-5 text-indigo-500" />
                   Aksi Cepat
                </h3>
                <div className="space-y-2">
                   <button className="w-full text-left px-4 py-3 rounded-lg border border-gray-100 hover:border-indigo-300 hover:bg-indigo-50 transition-colors text-sm font-medium text-gray-700 hover:text-indigo-700">
                      Ajukan Surat Izin
                   </button>
                   <button className="w-full text-left px-4 py-3 rounded-lg border border-gray-100 hover:border-indigo-300 hover:bg-indigo-50 transition-colors text-sm font-medium text-gray-700 hover:text-indigo-700">
                      Unduh Kalender Akademik
                   </button>
                   <button className="w-full text-left px-4 py-3 rounded-lg border border-gray-100 hover:border-indigo-300 hover:bg-indigo-50 transition-colors text-sm font-medium text-gray-700 hover:text-indigo-700">
                      Hubungi Wali Kelas
                   </button>
                </div>
             </div>

          </div>

        </div>
      )}

    </div>
  );
}
