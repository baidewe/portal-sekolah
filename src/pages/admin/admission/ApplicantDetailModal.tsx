import React, { useState, useEffect } from 'react';
import { applicantService } from '../../../domains/admission/services/ApplicantService';
import { admissionDocumentService } from '../../../domains/admission/services/AdmissionDocumentService';
import { admissionPaymentService } from '../../../domains/admission/services/AdmissionPaymentService';
import { admissionVerificationService } from '../../../domains/admission/services/AdmissionVerificationService';
import { admissionSelectionService } from '../../../domains/admission/services/AdmissionSelectionService';
import { admissionAuditService } from '../../../domains/admission/services/AdmissionAuditService';
import { admissionConversionService } from '../../../domains/admission/services/AdmissionConversionService';
import { ppdbSettingsService } from '../../../domains/admission/services/PpdbSettingsService';
import { formatDateIdShort } from '../../../domains/admission/ppdbUtils';
import { Applicant, ApplicantStatus } from '../../../domains/admission/entities/Applicant';
import { AdmissionAudit } from '../../../domains/admission/entities/AdmissionAudit';
import { DocumentItem } from '../../../domains/document/types';
import { FinanceInvoice, FinancePayment } from '../../../domains/finance/types';
import { useAuth } from '../../../contexts/AuthContext';
import { useTenant } from '../../../foundation/tenant/TenantContext';
import { X, CheckCircle, AlertCircle, Eye, FileText, DollarSign, Clock, Download, ChevronRight, Award, Activity, MessageCircle, Ticket, ExternalLink, UserX, Trash2, UserCheck } from 'lucide-react';
import { getMasterCurriculumConfig } from '../../../domains/academic/services';
import { PermissionGuard } from '../../../components/PermissionGuard';

export default function ApplicantDetailModal({ applicantId, onClose, onUpdate }: { applicantId: string, onClose: () => void, onUpdate: () => void }) {
  const { user, profile } = useAuth();
  const { activeTenant } = useTenant();
  const [applicant, setApplicant] = useState<Applicant | null>(null);
  const [documents, setDocuments] = useState<DocumentItem[]>([]);
  const [invoice, setInvoice] = useState<FinanceInvoice | null>(null);
  const [payments, setPayments] = useState<FinancePayment[]>([]);
  const [audits, setAudits] = useState<AdmissionAudit[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'profile' | 'registration' | 'docs' | 'payment' | 'verification' | 'selection' | 'conversion' | 'audit'>('profile');
  const [notes, setNotes] = useState('');
  const [acceptanceMessage, setAcceptanceMessage] = useState('');
  const [issueVoucher, setIssueVoucher] = useState(false);
  const [voucherTitle, setVoucherTitle] = useState('');
  const [voucherValidityDays, setVoucherValidityDays] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [redeemingVoucher, setRedeemingVoucher] = useState(false);
  const [isConverted, setIsConverted] = useState(false);
  const [availableClasses, setAvailableClasses] = useState<string[]>([]);
  const [assignedClassName, setAssignedClassName] = useState('');
  const [withdrawReason, setWithdrawReason] = useState('');
  const [withdrawStudentAction, setWithdrawStudentAction] = useState<'delete' | 'deactivate'>('delete');
  const [withdrawing, setWithdrawing] = useState(false);
  const [deletingApplicant, setDeletingApplicant] = useState(false);
  const [successMsg, setSuccessMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [waNotice, setWaNotice] = useState<{ sent: boolean; text: string; fallbackUrl?: string } | null>(null);

  useEffect(() => {
    fetchDetail();
  }, [applicantId]);

  const fetchDetail = async () => {
    setLoading(true);
    const [appRes, docRes, invRes, payRes, auditRes, currRes] = await Promise.all([
      applicantService.getById(applicantId),
      admissionDocumentService.getDocumentsForApplicant(applicantId),
      admissionPaymentService.getApplicantInvoice(applicantId),
      admissionPaymentService.getApplicantPayments(applicantId),
      admissionAuditService.getByApplicant(applicantId),
      getMasterCurriculumConfig().catch(() => null),
    ]);
    if (currRes && currRes.isSuccess && Array.isArray(currRes.getValue()?.classes)) {
      setAvailableClasses(currRes.getValue()!.classes!);
    }
    if (appRes) {
      setApplicant(appRes);
      setAssignedClassName(appRes.assignedClassName || '');
      const resolvedTenantId = appRes.tenantId || activeTenant?.id || '';
      if (appRes.acceptanceMessage) setAcceptanceMessage(appRes.acceptanceMessage);
      if (appRes.voucherCode) {
        setIssueVoucher(true);
        setVoucherTitle(appRes.voucherTitle || '');
      } else if (resolvedTenantId) {
        ppdbSettingsService.getByTenant(resolvedTenantId).then((sRes) => {
          if (sRes.isSuccess && sRes.getValue()) {
            const s = sRes.getValue()!;
            if (!appRes.acceptanceMessage && s.defaultAcceptanceMessage) {
              setAcceptanceMessage(s.defaultAcceptanceMessage);
            }
            if (s.defaultVoucherTitle || s.defaultAcceptanceMessage) {
              setIssueVoucher(Boolean(s.defaultVoucherTitle));
              setVoucherTitle(s.defaultVoucherTitle || '');
              if (s.defaultVoucherValidityDays) {
                setVoucherValidityDays(String(s.defaultVoucherValidityDays));
              }
            }
          }
        });
      }
      if (appRes.convertedStudentUid) {
        setIsConverted(true);
      } else if (appRes.createdBy && appRes.createdBy !== 'public_ppdb') {
        import('../../../domains/academic/services').then(({ usersService }) => {
          usersService.getByIdResult(appRes.createdBy).then(u => {
            setIsConverted(Boolean(u.isSuccess && u.getValue()?.conversionCompleted && u.getValue()?.role === 'student'));
          });
        });
      } else {
        setIsConverted(false);
      }
    }
    if (docRes.isSuccess) setDocuments(docRes.getValue()!);
    if (invRes.isSuccess) setInvoice(invRes.getValue()!);
    if (payRes.isSuccess) setPayments(payRes.getValue()!);
    if (auditRes.isSuccess) setAudits(auditRes.getValue()!.sort((a, b) => b.timestamp - a.timestamp));
    setLoading(false);
  };


  const notifyApplicantStatusViaApi = async () => {
    const tenantId = applicant?.tenantId || activeTenant?.id || '';
    if (!tenantId) return;
    try {
      const resp = await fetch('/api/ppdb/notify-status', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          tenantId,
          applicantId,
        }),
      });
      const json = await resp.json().catch(() => null);
      if (resp.ok && json?.success) {
        if (json.waSent) {
          setWaNotice({
            sent: true,
            text: 'Notifikasi WhatsApp otomatis berhasil dikirim ke calon siswa.',
            fallbackUrl: json.waFallbackUrl,
          });
        } else {
          setWaNotice({
            sent: false,
            text: `Status tersimpan. WA otomatis belum terkirim (${json.waError || 'Token Fonnte belum diatur'}) — gunakan tombol Kirim WA Manual di sebelah kanan.`,
            fallbackUrl: json.waFallbackUrl,
          });
        }
      }
    } catch {
      // Non-blocking: status update already succeeded
    }
  };

  const handleVerify = async () => {
    if (!user) return;
    setVerifying(true);
    setErrorMsg('');
    setWaNotice(null);
    const res = await admissionVerificationService.verifyApplicant(applicantId, user.uid, notes);
    setVerifying(false);
    if (res.isFailure) {
      setErrorMsg(res.getError()!);
    } else {
      onUpdate();
      await fetchDetail();
      await notifyApplicantStatusViaApi();
    }
  };

  const handleRevision = async () => {
    if (!user) return;
    if (!notes) {
      setErrorMsg('Alasan perbaikan wajib diisi');
      return;
    }
    setVerifying(true);
    setErrorMsg('');
    setWaNotice(null);
    const res = await admissionVerificationService.requestRevision(applicantId, user.uid, notes);
    setVerifying(false);
    if (res.isFailure) {
      setErrorMsg(res.getError()!);
    } else {
      onUpdate();
      await fetchDetail();
      await notifyApplicantStatusViaApi();
    }
  };

  const handleSelectionDecision = async (
    targetStatus: ApplicantStatus.SELECTED | ApplicantStatus.NOT_SELECTED | ApplicantStatus.WAITLISTED
  ) => {
    if (!user) return;
    setVerifying(true);
    setErrorMsg('');
    setWaNotice(null);
    const parsedDays = parseInt(voucherValidityDays, 10);
    const res = await admissionSelectionService.manuallySelectApplicant(
      applicantId,
      user.uid,
      targetStatus,
      notes,
      false,
      targetStatus === ApplicantStatus.SELECTED
        ? {
            acceptanceMessage,
            issueVoucher,
            voucherTitle,
            voucherValidityDays: Number.isFinite(parsedDays) && parsedDays > 0 ? parsedDays : null,
          }
        : undefined
    );
    setVerifying(false);
    if (res.isFailure) {
      setErrorMsg(res.getError()!);
    } else {
      onUpdate();
      await fetchDetail();
      await notifyApplicantStatusViaApi();
    }
  };

  const handleRedeemVoucher = async () => {
    if (!user || !applicant?.voucherCode) return;
    if (!window.confirm(`Tandai kupon ${applicant.voucherCode} (${applicant.voucherTitle || 'Manfaat Penerimaan'}) sudah diambil oleh ${applicant.fullName}?`)) {
      return;
    }
    setRedeemingVoucher(true);
    setErrorMsg('');
    const actorName = profile?.name || user.displayName || user.email || 'Petugas TU';
    const res = await admissionSelectionService.redeemAcceptanceVoucher(
      applicantId,
      user.uid,
      actorName,
      applicant.tenantId || activeTenant?.id
    );
    setRedeemingVoucher(false);
    if (res.isFailure) {
      setErrorMsg(res.getError()!);
    } else {
      onUpdate();
      await fetchDetail();
    }
  };

  const resolvedTenantIdForAction = applicant?.tenantId || activeTenant?.id || '';

  const handleConfirmReRegistration = async () => {
    if (!resolvedTenantIdForAction) return;
    if (!window.confirm(`Konfirmasi bahwa ${applicant?.fullName} telah menyelesaikan Daftar Ulang?`)) return;
    setVerifying(true);
    setErrorMsg('');
    setSuccessMsg('');
    const res = await admissionConversionService.confirmReRegistration(resolvedTenantIdForAction, applicantId);
    setVerifying(false);
    if (res.isFailure) {
      setErrorMsg(res.getError()!);
    } else {
      setSuccessMsg('Daftar ulang berhasil dikonfirmasi. Pendaftar kini siap ditarik menjadi Data Siswa Aktif.');
      onUpdate();
      await fetchDetail();
    }
  };

  const handleConvertToStudent = async (autoCompleteReRegistration: boolean) => {
    if (!user || !resolvedTenantIdForAction) return;
    const clsNote = assignedClassName ? ` (Kelas awal: ${assignedClassName})` : '';
    if (!window.confirm(`Tarik ${applicant?.fullName} menjadi Data Siswa Aktif${clsNote}?`)) return;
    setVerifying(true);
    setErrorMsg('');
    setSuccessMsg('');
    const res = await admissionConversionService.convertApplicantToStudent(applicantId, user.uid, {
      tenantId: resolvedTenantIdForAction,
      className: assignedClassName,
      autoCompleteReRegistration,
    });
    setVerifying(false);
    if (res.isFailure) {
      setErrorMsg(res.getError()!);
    } else {
      setSuccessMsg(`Berhasil! ${applicant?.fullName} telah resmi ditarik menjadi Data Siswa Aktif.`);
      onUpdate();
      await fetchDetail();
    }
  };

  const handleWithdrawApplicant = async () => {
    if (!resolvedTenantIdForAction) return;
    const cleanReason = withdrawReason.trim();
    if (cleanReason.length < 3) {
      setErrorMsg('Harap isi alasan pembatalan / pengunduran diri terlebih dahulu.');
      return;
    }
    const actionLabel = isConverted
      ? withdrawStudentAction === 'delete'
        ? 'menghapus data akun siswa terkait'
        : 'menonaktifkan akun siswa terkait (arsip)'
      : 'membatalkan status penerimaan dan membebaskan kuota gelombang';
    if (!window.confirm(`Konfirmasi Pembatalan:\n\nTandai ${applicant?.fullName} sebagai MENGUNDURKAN DIRI (WITHDRAWN) dan ${actionLabel}?`)) {
      return;
    }
    setWithdrawing(true);
    setErrorMsg('');
    setSuccessMsg('');
    const res = await admissionConversionService.withdrawApplicant({
      tenantId: resolvedTenantIdForAction,
      applicantId,
      reason: cleanReason,
      studentDataAction: withdrawStudentAction,
    });
    setWithdrawing(false);
    if (res.isFailure) {
      setErrorMsg(res.getError()!);
    } else {
      const val = res.getValue()!;
      setWithdrawReason('');
      setSuccessMsg(
        `Status diubah menjadi Mengundurkan Diri (WITHDRAWN). Kuota gelombang otomatis dibebaskan.${
          val.studentAction === 'delete'
            ? ' Data akun siswa terkait berhasil dihapus.'
            : val.studentAction === 'deactivate'
              ? ' Akun siswa terkait dinonaktifkan & dilepas dari kelas.'
              : ''
        }${val.voidedVoucher ? ' Kupon manfaat ikut dihanguskan.' : ''}`
      );
      onUpdate();
      await fetchDetail();
    }
  };

  const handleDeleteApplicantPermanently = async () => {
    if (!resolvedTenantIdForAction) return;
    if (
      !window.confirm(
        `PERINGATAN HAPUS PERMANEN:\n\nData pendaftar "${applicant?.fullName}" (${applicant?.registrationNumber || applicantId}), berkas KK/KTP, riwayat audit, dan akun siswa hasil konversi PPDB (jika ada) akan DIHAPUS PERMANEN dari database.\n\nLanjutkan hapus permanen?`
      )
    ) {
      return;
    }
    setDeletingApplicant(true);
    setErrorMsg('');
    const res = await admissionConversionService.deleteApplicant(resolvedTenantIdForAction, applicantId);
    setDeletingApplicant(false);
    if (res.isFailure) {
      setErrorMsg(res.getError()!);
    } else {
      onUpdate();
      onClose();
    }
  };

  if (loading) {
    return (
      <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center">
        <div className="bg-white p-6 rounded-xl flex items-center space-x-3 shadow-xl">
           <div className="w-6 h-6 border-4 border-blue-500 border-t-transparent rounded-full animate-spin"></div>
           <span className="font-medium text-gray-700">Memuat data...</span>
        </div>
      </div>
    );
  }

  if (!applicant) return null;

  return (
    <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-5xl max-h-[90vh] flex flex-col overflow-hidden">
        <div className="flex justify-between items-center p-6 border-b border-gray-100 bg-gray-50/50">
          <div>
            <div className="flex items-center space-x-3 mb-1">
              <h2 className="text-xl font-bold text-gray-900">{applicant.fullName}</h2>
              <span className={`px-2.5 py-0.5 text-xs font-bold uppercase tracking-wider rounded-md ${
                ['VERIFIED', 'SELECTED', 'ENROLLED'].includes(applicant.status) ? 'bg-green-100 text-green-800' :
                ['REJECTED', 'NOT_SELECTED'].includes(applicant.status) ? 'bg-red-100 text-red-800' :
                applicant.status === 'WITHDRAWN' ? 'bg-slate-200 text-slate-800' :
                ['DOCUMENT_REVISION', 'WAITLISTED'].includes(applicant.status) ? 'bg-orange-100 text-orange-800' :
                ['SUBMITTED', 'DOCUMENT_REVIEW'].includes(applicant.status) ? 'bg-blue-100 text-blue-800' :
                'bg-gray-100 text-gray-800'
              }`}>
                {applicant.status === 'WITHDRAWN' ? 'MENGUNDURKAN DIRI' : applicant.status.replace('_', ' ')}
              </span>
            </div>
            <p className="text-sm text-gray-500 font-mono">{applicant.registrationNumber || 'Draft'}</p>
          </div>
          <button onClick={onClose} className="p-2 text-gray-400 hover:text-gray-600 hover:bg-gray-100 rounded-full transition-colors"><X className="w-6 h-6"/></button>
        </div>

        <div className="border-b border-gray-200 px-6 overflow-x-auto">
          <nav className="-mb-px flex space-x-6">
            <button
              onClick={() => setActiveTab('profile')}
              className={`py-4 px-1 border-b-2 font-medium text-sm whitespace-nowrap transition-colors ${activeTab === 'profile' ? 'border-blue-500 text-blue-600' : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'}`}
            >
              Data Pribadi
            </button>
            <button
              onClick={() => setActiveTab('registration')}
              className={`py-4 px-1 border-b-2 font-medium text-sm whitespace-nowrap transition-colors ${activeTab === 'registration' ? 'border-blue-500 text-blue-600' : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'}`}
            >
              Registrasi & Sekolah
            </button>
            <button
              onClick={() => setActiveTab('docs')}
              className={`py-4 px-1 border-b-2 font-medium text-sm whitespace-nowrap flex items-center transition-colors ${activeTab === 'docs' ? 'border-blue-500 text-blue-600' : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'}`}
            >
              Dokumen <span className={`ml-2 py-0.5 px-2 rounded-full text-xs ${activeTab === 'docs' ? 'bg-blue-100 text-blue-700' : 'bg-gray-100 text-gray-600'}`}>{documents.length}</span>
            </button>
            <button
              onClick={() => setActiveTab('payment')}
              className={`py-4 px-1 border-b-2 font-medium text-sm whitespace-nowrap transition-colors ${activeTab === 'payment' ? 'border-blue-500 text-blue-600' : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'}`}
            >
              Pembayaran
            </button>
            <button
              onClick={() => setActiveTab('verification')}
              className={`py-4 px-1 border-b-2 font-medium text-sm whitespace-nowrap transition-colors ${activeTab === 'verification' ? 'border-blue-500 text-blue-600' : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'}`}
            >
              Verifikasi
            </button>
            <button
              onClick={() => setActiveTab('selection')}
              className={`py-4 px-1 border-b-2 font-medium text-sm whitespace-nowrap transition-colors ${activeTab === 'selection' ? 'border-blue-500 text-blue-600' : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'}`}
            >
              Seleksi
            </button>
            <button
              onClick={() => setActiveTab('conversion')}
              className={`py-4 px-1 border-b-2 font-medium text-sm whitespace-nowrap transition-colors flex items-center ${activeTab === 'conversion' ? 'border-blue-500 text-blue-600' : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'}`}
            >
              Konversi Siswa
            </button>
            <button
              onClick={() => setActiveTab('audit')}
              className={`py-4 px-1 border-b-2 font-medium text-sm whitespace-nowrap transition-colors flex items-center ${activeTab === 'audit' ? 'border-blue-500 text-blue-600' : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'}`}
            >
              Aktivitas
            </button>
          </nav>
        </div>

        <div className="flex-1 overflow-y-auto p-6 bg-gray-50/50">
          {errorMsg && (
            <div className="mb-6 p-4 bg-red-50 text-red-700 rounded-xl flex items-start border border-red-100 shadow-sm">
              <AlertCircle className="w-5 h-5 mr-3 mt-0.5 flex-shrink-0" />
              <p className="text-sm font-medium">{errorMsg}</p>
            </div>
          )}

          {successMsg && (
            <div className="mb-6 p-4 bg-emerald-50 text-emerald-800 rounded-xl flex items-start border border-emerald-200 shadow-sm">
              <CheckCircle className="w-5 h-5 mr-3 mt-0.5 flex-shrink-0 text-emerald-600" />
              <p className="text-sm font-medium">{successMsg}</p>
            </div>
          )}

          {waNotice && (
            <div
              className={`mb-6 p-4 rounded-xl flex flex-wrap items-center justify-between gap-3 border shadow-sm ${
                waNotice.sent
                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                  : 'bg-amber-50 text-amber-900 border-amber-200'
              }`}
            >
              <div className="flex items-start gap-2.5 text-sm">
                <MessageCircle className="w-5 h-5 mt-0.5 shrink-0" />
                <span>{waNotice.text}</span>
              </div>
              {waNotice.fallbackUrl && (
                <a
                  href={waNotice.fallbackUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shrink-0"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>{waNotice.sent ? 'Buka Chat WA' : 'Kirim WA Manual'}</span>
                </a>
              )}
            </div>
          )}

          {activeTab === 'conversion' && (
            <div className="space-y-6">
              <div className="bg-white p-6 rounded-xl border border-gray-100 shadow-sm space-y-6">
                <h3 className="text-lg font-bold text-gray-900 border-b pb-4">Daftar Ulang, Konversi Siswa &amp; Pembatalan</h3>
                
                <PermissionGuard permission="admission:enroll" fallback={<div className="bg-gray-50 p-4 rounded-xl text-gray-500 text-center border border-gray-200">Anda tidak memiliki izin untuk mengelola konversi atau pembatalan siswa.</div>}>
                {applicant.status === ApplicantStatus.WITHDRAWN ? (
                  <div className="bg-slate-50 p-6 rounded-xl border border-slate-300 space-y-2">
                    <div className="flex items-center gap-2 text-slate-900 font-bold text-base">
                      <UserX className="w-5 h-5 text-red-600" />
                      <span>Pendaftar Mengundurkan Diri / Dibatalkan (WITHDRAWN)</span>
                    </div>
                    {applicant.withdrawnReason && (
                      <p className="text-sm text-slate-700"><strong>Alasan:</strong> {applicant.withdrawnReason}</p>
                    )}
                    <p className="text-xs text-slate-500">
                      Diproses oleh {applicant.withdrawnBy || 'Panitia'}
                      {applicant.withdrawnAt ? ` pada ${new Date(applicant.withdrawnAt).toLocaleString('id-ID')}` : ''}.
                      Kuota gelombang telah otomatis dibebaskan.
                    </p>
                  </div>
                ) : isConverted ? (
                  <div className="bg-green-50 p-6 rounded-xl border border-green-200 space-y-2 text-center">
                    <CheckCircle className="w-12 h-12 text-green-500 mx-auto" />
                    <h4 className="text-lg font-bold text-green-900">Siswa Aktif</h4>
                    <p className="text-green-800 text-sm">
                      Pendaftar ini telah berhasil ditarik menjadi data siswa aktif pada sistem sekolah.
                    </p>
                    <div className="flex flex-wrap justify-center gap-2 pt-2 text-xs">
                      {applicant.convertedStudentUid && (
                        <span className="px-2.5 py-1 rounded-full bg-white border border-green-200 font-mono text-green-800">
                          UID: {applicant.convertedStudentUid}
                        </span>
                      )}
                      {applicant.assignedClassName && (
                        <span className="px-2.5 py-1 rounded-full bg-white border border-green-200 font-semibold text-green-800">
                          Kelas Awal: {applicant.assignedClassName}
                        </span>
                      )}
                      {applicant.convertedAt && (
                        <span className="px-2.5 py-1 rounded-full bg-white border border-green-200 text-green-700">
                          Dikonversi: {formatDateIdShort(applicant.convertedAt)}
                        </span>
                      )}
                    </div>
                  </div>
                ) : (applicant.status === ApplicantStatus.SELECTED || applicant.status === ApplicantStatus.ENROLLED) ? (
                  <div className="space-y-4">
                    <div className="bg-blue-50 p-4 rounded-xl flex items-start border border-blue-200">
                      <AlertCircle className="w-5 h-5 text-blue-600 mr-3 mt-0.5 shrink-0" />
                      <div>
                        <h4 className="font-bold text-blue-900">
                          {applicant.status === ApplicantStatus.ENROLLED && applicant.reRegistrationStatus === 'COMPLETED'
                            ? 'Daftar Ulang Selesai — Siap Ditarik Jadi Siswa Aktif'
                            : 'Lulus Seleksi — Siap Konfirmasi Daftar Ulang & Tarik Data Siswa'}
                        </h4>
                        <p className="text-blue-800 text-sm mt-1">
                          Mendukung pendaftar dari <strong>Form Publik</strong> maupun <strong>Portal Akun</strong>. Sistem otomatis membuat/memperbarui akun siswa, profil akademik, dan keanggotaan sekolah.
                        </p>
                      </div>
                    </div>

                    {availableClasses.length > 0 && (
                      <div className="bg-gray-50 p-4 rounded-xl border border-gray-200">
                        <label className="block text-xs font-bold text-gray-700 uppercase tracking-wide mb-1.5">
                          Penempatan Kelas / Rombel Awal (Opsional)
                        </label>
                        <select
                          value={assignedClassName}
                          onChange={(e) => setAssignedClassName(e.target.value)}
                          className="w-full sm:w-72 border border-gray-300 bg-white rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-blue-500"
                        >
                          <option value="">-- Biarkan kosong (atur nanti di Kurikulum) --</option>
                          {availableClasses.map((cls) => (
                            <option key={cls} value={cls}>{cls}</option>
                          ))}
                        </select>
                      </div>
                    )}

                    <div className="flex flex-col sm:flex-row gap-3">
                      {applicant.reRegistrationStatus !== 'COMPLETED' && (
                        <button
                          type="button"
                          onClick={handleConfirmReRegistration}
                          disabled={verifying}
                          className="flex-1 flex justify-center items-center px-5 py-3.5 border-2 border-emerald-600 text-emerald-700 bg-white hover:bg-emerald-50 rounded-xl font-bold text-sm transition-colors disabled:opacity-50 cursor-pointer"
                        >
                          <CheckCircle className="w-5 h-5 mr-2" />
                          Konfirmasi Daftar Ulang Saja
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleConvertToStudent(applicant.reRegistrationStatus !== 'COMPLETED')}
                        disabled={verifying}
                        className="flex-1 flex justify-center items-center px-5 py-3.5 border border-transparent text-white bg-blue-600 hover:bg-blue-700 rounded-xl font-bold text-sm transition-colors shadow-sm disabled:opacity-50 cursor-pointer"
                      >
                        {verifying ? (
                          <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin mr-2"></div>
                        ) : (
                          <UserCheck className="w-5 h-5 mr-2" />
                        )}
                        {applicant.reRegistrationStatus === 'COMPLETED'
                          ? 'Tarik Menjadi Data Siswa Aktif'
                          : 'Konfirmasi Daftar Ulang & Tarik Jadi Siswa'}
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="bg-yellow-50 p-6 rounded-xl text-center border border-yellow-200">
                    <AlertCircle className="w-10 h-10 text-yellow-500 mx-auto mb-3" />
                    <h4 className="text-lg font-bold text-yellow-900">Belum Memenuhi Syarat Konversi</h4>
                    <p className="text-yellow-700 mt-2 text-sm">
                      Konversi hanya dapat dilakukan setelah pendaftar dinyatakan <b>Lulus (SELECTED)</b> di tab Seleksi.
                    </p>
                  </div>
                )}

                {/* Pembatalan / Pengunduran Diri (untuk SELECTED, ENROLLED, atau Siswa Aktif yang batal masuk) */}
                {(applicant.status === ApplicantStatus.SELECTED || applicant.status === ApplicantStatus.ENROLLED || isConverted) &&
                  applicant.status !== ApplicantStatus.WITHDRAWN && (
                  <div className="pt-6 border-t border-gray-200 space-y-4">
                    <div className="flex items-center gap-2 text-red-800 font-bold text-sm">
                      <UserX className="w-4 h-4 text-red-600" />
                      <span>Pembatalan Penerimaan / Pengunduran Diri Siswa</span>
                    </div>
                    <p className="text-xs text-gray-600">
                      Gunakan fitur ini jika calon siswa yang sudah diterima atau sudah ditarik menjadi siswa tiba-tiba membatalkan / mengundurkan diri. Status PPDB berubah menjadi <strong>WITHDRAWN</strong>, kuota gelombang otomatis kembali tersedia, kupon manfaat yang belum diambil otomatis hangus, dan tagihan PPDB yang belum dibayar dibatalkan.
                    </p>
                    <div>
                      <label className="block text-xs font-semibold text-gray-700 mb-1">
                        Alasan Pembatalan / Pengunduran Diri <span className="text-red-500">*</span>
                      </label>
                      <input
                        type="text"
                        value={withdrawReason}
                        onChange={(e) => setWithdrawReason(e.target.value)}
                        placeholder="Contoh: Pindah ke sekolah lain / Pindah domisili ikut orang tua"
                        className="w-full border border-red-200 rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-red-500/30 focus:border-red-400"
                      />
                    </div>
                    {isConverted && (
                      <div className="bg-red-50/70 border border-red-200 rounded-xl p-3.5 space-y-2 text-xs">
                        <div className="font-bold text-red-900">Tindakan terhadap Data Akun Siswa yang Sudah Ditarik:</div>
                        <label className="flex items-start gap-2 cursor-pointer text-gray-800">
                          <input
                            type="radio"
                            name="withdrawStudentAction"
                            checked={withdrawStudentAction === 'delete'}
                            onChange={() => setWithdrawStudentAction('delete')}
                            className="mt-0.5 text-red-600"
                          />
                          <span><strong>Hapus Data Akun Siswa</strong> (hapus akun siswa, keanggotaan sekolah, dan profil akademiknya agar data kelas tetap bersih)</span>
                        </label>
                        <label className="flex items-start gap-2 cursor-pointer text-gray-800">
                          <input
                            type="radio"
                            name="withdrawStudentAction"
                            checked={withdrawStudentAction === 'deactivate'}
                            onChange={() => setWithdrawStudentAction('deactivate')}
                            className="mt-0.5 text-red-600"
                          />
                          <span><strong>Nonaktifkan / Arsipkan Saja</strong> (lepas dari kelas &amp; daftar siswa aktif, tetapi simpan arsip akun dengan status withdrawn)</span>
                        </label>
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={handleWithdrawApplicant}
                      disabled={withdrawing || !withdrawReason.trim()}
                      className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-sm font-bold disabled:opacity-50 cursor-pointer"
                    >
                      <UserX className="w-4 h-4" />
                      <span>{withdrawing ? 'Memproses Pembatalan...' : 'Batalkan Penerimaan (Mengundurkan Diri)'}</span>
                    </button>
                  </div>
                )}

                {/* Hapus Permanen (untuk data dobel / fiktif / batal) */}
                <div className="pt-5 border-t border-gray-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-bold text-gray-700">Hapus Permanen Data Pendaftar</div>
                    <div className="text-[11px] text-gray-500">Hanya untuk data fiktif, pendaftar dobel, atau arsip batal yang ingin dihapus bersih termasuk berkas KK/KTP.</div>
                  </div>
                  <button
                    type="button"
                    onClick={handleDeleteApplicantPermanently}
                    disabled={deletingApplicant}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-red-300 bg-red-50 hover:bg-red-100 text-red-700 text-xs font-bold disabled:opacity-50 shrink-0 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>{deletingApplicant ? 'Menghapus...' : 'Hapus Permanen'}</span>
                  </button>
                </div>
                </PermissionGuard>
              </div>
            </div>
          )}

          {activeTab === 'audit' && (
            <div className="bg-white p-6 rounded-xl border border-gray-100 shadow-sm">
              <h3 className="text-lg font-bold text-gray-900 mb-4 border-b pb-4 flex items-center">
                <Activity className="w-5 h-5 mr-2 text-blue-600" /> Riwayat Aktivitas & Audit
              </h3>
              {audits.length === 0 ? (
                <div className="text-center py-8 text-gray-500">
                  <Activity className="w-10 h-10 mx-auto mb-3 text-gray-300" />
                  <p>Belum ada riwayat aktivitas tercatat.</p>
                </div>
              ) : (
                <div className="space-y-4">
                  {audits.map((audit) => (
                    <div key={audit.id} className="flex flex-col sm:flex-row sm:items-start p-4 border border-gray-100 rounded-xl bg-gray-50/50">
                      <div className="flex items-center mb-2 sm:mb-0 sm:w-48 flex-shrink-0 text-sm text-gray-500">
                        <Clock className="w-4 h-4 mr-1.5" />
                        {new Date(audit.timestamp).toLocaleString('id-ID')}
                      </div>
                      <div className="flex-1">
                        <div className="flex items-center space-x-2 mb-1">
                          <span className={`px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider rounded ${
                            audit.action.includes('VERIFY') || audit.action.includes('APPROVED') ? 'bg-green-100 text-green-800' :
                            audit.action.includes('REJECT') || audit.action.includes('REVISION') ? 'bg-red-100 text-red-800' :
                            'bg-blue-100 text-blue-800'
                          }`}>
                            {audit.action}
                          </span>
                          <span className="text-sm font-medium text-gray-900">oleh {audit.actorId}</span>
                        </div>
                        {audit.reason && (
                          <p className="text-sm text-gray-600 bg-white p-2 border border-gray-100 rounded mt-2">
                            <span className="font-semibold text-gray-700">Catatan:</span> {audit.reason}
                          </p>
                        )}
                        {audit.metadata && Object.keys(audit.metadata).length > 0 && (
                          <div className="mt-2 text-xs text-gray-500 bg-gray-100 p-2 rounded font-mono overflow-x-auto">
                            {JSON.stringify(audit.metadata, null, 2)}
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {activeTab === 'profile' && (
            <div className="bg-white p-6 rounded-xl border border-gray-100 shadow-sm space-y-6">
               <h3 className="text-lg font-bold text-gray-900 border-b pb-4">Data Pribadi</h3>
               <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                 <div className="space-y-4">
                   <div><span className="text-xs font-semibold text-gray-500 uppercase tracking-wider block mb-1">Nama Lengkap</span> <span className="font-medium text-gray-900">{applicant.fullName}</span></div>
                   <div><span className="text-xs font-semibold text-gray-500 uppercase tracking-wider block mb-1">NIK</span> <span className="font-medium text-gray-900">{applicant.nationalId}</span></div>
                   <div><span className="text-xs font-semibold text-gray-500 uppercase tracking-wider block mb-1">Tempat, Tanggal Lahir</span> <span className="font-medium text-gray-900">{applicant.birthPlace}, {applicant.birthDate}</span></div>
                   <div><span className="text-xs font-semibold text-gray-500 uppercase tracking-wider block mb-1">Jenis Kelamin</span> <span className="font-medium text-gray-900">{applicant.gender === 'L' ? 'Laki-laki' : 'Perempuan'}</span></div>
                 </div>
                 <div className="space-y-4">
                   <div><span className="text-xs font-semibold text-gray-500 uppercase tracking-wider block mb-1">Email</span> <span className="font-medium text-gray-900">{applicant.email || '-'}</span></div>
                   <div>
                     <span className="text-xs font-semibold text-gray-500 uppercase tracking-wider block mb-1">No. HP / WA</span>
                     <div className="flex flex-wrap items-center gap-2">
                       <span className="font-medium text-gray-900">{applicant.phone || '-'}</span>
                       {applicant.phone && (
                         <a
                           href={`https://wa.me/${applicant.phone.replace(/\D/g, '').replace(/^0/, '62')}?text=${encodeURIComponent(`Halo ${applicant.fullName}, kami dari Panitia PPDB terkait pendaftaran Anda (${applicant.registrationNumber || ''}).`)}`}
                           target="_blank"
                           rel="noopener noreferrer"
                           className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100 text-xs font-semibold"
                         >
                           <MessageCircle className="w-3.5 h-3.5" /> Hubungi WA
                         </a>
                       )}
                     </div>
                   </div>
                   {applicant.parentName && (
                     <div><span className="text-xs font-semibold text-gray-500 uppercase tracking-wider block mb-1">Nama Orang Tua / Wali</span> <span className="font-medium text-gray-900">{applicant.parentName}</span></div>
                   )}
                   <div><span className="text-xs font-semibold text-gray-500 uppercase tracking-wider block mb-1">Agama</span> <span className="font-medium text-gray-900">{applicant.religion || '-'}</span></div>
                   <div><span className="text-xs font-semibold text-gray-500 uppercase tracking-wider block mb-1">Alamat Lengkap</span> <span className="font-medium text-gray-900">{applicant.address || '-'}</span></div>
                 </div>
               </div>
            </div>
          )}

          {activeTab === 'registration' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
               <div className="bg-white p-6 rounded-xl border border-gray-100 shadow-sm">
                  <h3 className="text-lg font-bold text-gray-900 border-b pb-4 mb-4">Pilihan PPDB</h3>
                  <div className="space-y-4">
                    <div><span className="text-xs font-semibold text-gray-500 uppercase tracking-wider block mb-1">Jalur Pendaftaran</span> <span className="font-medium text-gray-900">{applicant.applicantType}</span></div>
                    <div><span className="text-xs font-semibold text-gray-500 uppercase tracking-wider block mb-1">Program / Jurusan</span> <span className="font-medium text-gray-900">{applicant.program || '-'}</span></div>
                    <div><span className="text-xs font-semibold text-gray-500 uppercase tracking-wider block mb-1">Tahun Akademik</span> <span className="font-medium text-gray-900">{applicant.academicYear}</span></div>
                  </div>
               </div>
               <div className="bg-white p-6 rounded-xl border border-gray-100 shadow-sm">
                  <h3 className="text-lg font-bold text-gray-900 border-b pb-4 mb-4">Asal Sekolah</h3>
                  <div className="space-y-4">
                    <div><span className="text-xs font-semibold text-gray-500 uppercase tracking-wider block mb-1">Nama Sekolah</span> <span className="font-medium text-gray-900">{applicant.schoolOrigin}</span></div>
                    <div><span className="text-xs font-semibold text-gray-500 uppercase tracking-wider block mb-1">NPSN</span> <span className="font-medium text-gray-900">{applicant.schoolOriginNpsn || '-'}</span></div>
                    <div><span className="text-xs font-semibold text-gray-500 uppercase tracking-wider block mb-1">NISN</span> <span className="font-medium text-gray-900">{applicant.nisn || '-'}</span></div>
                    <div><span className="text-xs font-semibold text-gray-500 uppercase tracking-wider block mb-1">Tahun Lulus</span> <span className="font-medium text-gray-900">{applicant.graduationYear || '-'}</span></div>
                  </div>
               </div>
            </div>
          )}

          {activeTab === 'docs' && (
            <div className="space-y-4">
              {/* Direct Uploaded KK & KTP from Public PPDB Form */}
              {(applicant.kkUrl || applicant.ktpUrl) && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {[
                    { label: 'Kartu Keluarga (KK)', url: applicant.kkUrl },
                    { label: 'KTP Orang Tua / Wali', url: applicant.ktpUrl },
                  ]
                    .filter((item) => Boolean(item.url))
                    .map((item) => {
                      const isPdf = item.url!.toLowerCase().endsWith('.pdf');
                      return (
                        <div key={item.label} className="bg-white p-5 rounded-xl border border-emerald-200 shadow-sm space-y-3">
                          <div className="flex items-center justify-between">
                            <h4 className="font-bold text-gray-900 flex items-center gap-2">
                              <FileText className="w-5 h-5 text-emerald-600" />
                              {item.label}
                            </h4>
                            <span className="px-2 py-0.5 text-[10px] font-bold uppercase rounded bg-emerald-50 text-emerald-700 border border-emerald-200">
                              TERLAMPIR
                            </span>
                          </div>
                          {!isPdf && (
                            <a href={item.url} target="_blank" rel="noreferrer" className="block overflow-hidden rounded-lg border border-gray-200 bg-gray-50">
                              <img src={item.url} alt={item.label} className="w-full h-44 object-cover hover:scale-[1.02] transition-transform" />
                            </a>
                          )}
                          <div className="flex items-center gap-2">
                            <a
                              href={item.url}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center px-3.5 py-2 border border-gray-200 rounded-lg text-xs font-semibold text-gray-700 bg-white hover:bg-gray-50"
                            >
                              <Eye className="w-4 h-4 mr-1.5" /> Buka Ukuran Penuh
                            </a>
                            <a
                              href={item.url}
                              download
                              className="inline-flex items-center px-3.5 py-2 border border-emerald-200 rounded-lg text-xs font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100"
                            >
                              <Download className="w-4 h-4 mr-1.5" /> Unduh
                            </a>
                          </div>
                        </div>
                      );
                    })}
                </div>
              )}

              {documents.length === 0 && !applicant.kkUrl && !applicant.ktpUrl ? (
                <div className="bg-white p-12 rounded-xl border border-gray-100 text-center shadow-sm">
                  <FileText className="w-12 h-12 text-gray-300 mx-auto mb-3" />
                  <p className="text-gray-900 font-medium">Belum Ada Dokumen</p>
                  <p className="text-sm text-gray-500 mt-1">Pendaftar belum mengunggah dokumen apapun.</p>
                </div>
              ) : documents.length > 0 ? (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {documents.map(doc => (
                    <div key={doc.id} className="bg-white p-5 rounded-xl border border-gray-100 shadow-sm flex items-start">
                      <div className={`p-3 rounded-xl mr-4 ${doc.status === 'APPROVED' ? 'bg-green-50 text-green-600' : doc.status === 'REJECTED' || doc.status === 'REVISION_REQUIRED' ? 'bg-red-50 text-red-600' : 'bg-blue-50 text-blue-600'}`}>
                        <FileText className="w-6 h-6" />
                      </div>
                      <div className="flex-1">
                        <h4 className="font-bold text-gray-900 mb-1">{doc.metadata?.requirementId || doc.title}</h4>
                        <div className="flex items-center space-x-2 mb-3">
                          <span className={`px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider rounded ${doc.status === 'APPROVED' ? 'bg-green-100 text-green-800' : doc.status === 'REJECTED' || doc.status === 'REVISION_REQUIRED' ? 'bg-red-100 text-red-800' : 'bg-orange-100 text-orange-800'}`}>
                            {doc.status.replace('_', ' ')}
                          </span>
                        </div>
                        {doc.url ? (
                          <a href={doc.url} target="_blank" rel="noreferrer" className="inline-flex items-center justify-center px-4 py-2 border border-gray-200 rounded-lg text-sm font-medium text-gray-700 bg-white hover:bg-gray-50 transition-colors">
                            <Eye className="w-4 h-4 mr-2" /> Lihat Dokumen
                          </a>
                        ) : (
                          <span className="text-sm text-gray-400 italic">File belum diunggah</span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              ) : null}
            </div>
          )}

          {activeTab === 'payment' && (
            <div className="space-y-6">
              <div className="bg-white p-6 rounded-xl border border-gray-100 shadow-sm">
                 <div className="flex items-center justify-between border-b pb-4 mb-4">
                   <h3 className="text-lg font-bold text-gray-900 flex items-center">
                     <DollarSign className="w-5 h-5 mr-2 text-emerald-600"/> Tagihan Pembayaran
                   </h3>
                   {invoice && (
                     <span className={`px-3 py-1 text-xs font-bold uppercase tracking-wider rounded-full ${invoice.status === 'paid' ? 'bg-green-100 text-green-800' : 'bg-orange-100 text-orange-800'}`}>
                       {invoice.status}
                     </span>
                   )}
                 </div>
                 
                 {invoice ? (
                   <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                     <div className="space-y-4">
                       <div><span className="text-xs font-semibold text-gray-500 uppercase tracking-wider block mb-1">No. Invoice</span> <span className="font-medium text-gray-900">{invoice.invoiceNumber}</span></div>
                       <div><span className="text-xs font-semibold text-gray-500 uppercase tracking-wider block mb-1">Tanggal Terbit</span> <span className="font-medium text-gray-900">{new Date(invoice.issuedDate).toLocaleDateString('id-ID')}</span></div>
                       <div><span className="text-xs font-semibold text-gray-500 uppercase tracking-wider block mb-1">Jatuh Tempo</span> <span className="font-medium text-red-600">{new Date(invoice.dueDate).toLocaleDateString('id-ID')}</span></div>
                     </div>
                     <div className="bg-gray-50 p-6 rounded-xl border border-gray-100 flex flex-col justify-center items-center">
                       <span className="text-sm font-medium text-gray-500 mb-2">Total Tagihan</span>
                       <span className="text-3xl font-bold font-mono text-gray-900">Rp {invoice.totalAmount.toLocaleString('id-ID')}</span>
                     </div>
                   </div>
                 ) : (
                   <div className="text-center py-8 text-gray-500">
                     <AlertCircle className="w-10 h-10 mx-auto mb-3 text-gray-300" />
                     <p>Belum ada tagihan yang diterbitkan untuk pendaftar ini.</p>
                   </div>
                 )}
              </div>

              {payments.length > 0 && (
                <div className="bg-white p-6 rounded-xl border border-gray-100 shadow-sm">
                  <h3 className="text-lg font-bold text-gray-900 mb-4 border-b pb-4">Riwayat Transaksi</h3>
                  <div className="space-y-3">
                    {payments.map(payment => (
                      <div key={payment.id} className="flex items-center justify-between p-4 border border-gray-100 rounded-xl bg-gray-50/50">
                        <div className="flex items-center">
                          <div className={`p-2 rounded-lg mr-4 ${payment.status === 'verified' ? 'bg-green-100 text-green-600' : payment.status === 'rejected' ? 'bg-red-100 text-red-600' : 'bg-orange-100 text-orange-600'}`}>
                            {payment.status === 'verified' ? <CheckCircle className="w-5 h-5" /> : payment.status === 'rejected' ? <X className="w-5 h-5" /> : <Clock className="w-5 h-5" />}
                          </div>
                          <div>
                            <p className="font-bold font-mono text-gray-900">Rp {payment.amount.toLocaleString('id-ID')}</p>
                            <p className="text-xs text-gray-500 mt-0.5">{new Date(payment.paymentDate).toLocaleDateString('id-ID')} • Metode: {payment.method}</p>
                          </div>
                        </div>
                        <span className={`px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider rounded ${payment.status === 'verified' ? 'bg-green-100 text-green-800' : payment.status === 'rejected' ? 'bg-red-100 text-red-800' : 'bg-orange-100 text-orange-800'}`}>
                          {payment.status}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {activeTab === 'verification' && (
            <div className="space-y-6">
              <div className="bg-white p-6 rounded-xl border border-gray-100 shadow-sm">
                <h3 className="text-lg font-bold text-gray-900 mb-4 border-b pb-4">Alur Verifikasi</h3>
                
                <div className="relative pb-8">
                  <div className="absolute left-4 top-2 bottom-0 w-0.5 bg-gray-200"></div>
                  
                  <div className="relative flex items-start mb-6">
                    <div className="w-8 h-8 rounded-full bg-blue-100 flex items-center justify-center ring-4 ring-white z-10">
                      <CheckCircle className="w-5 h-5 text-blue-600" />
                    </div>
                    <div className="ml-4">
                      <h4 className="font-semibold text-gray-900">Pendaftaran Disubmit</h4>
                      <p className="text-sm text-gray-500 mt-1">{new Date(applicant.createdAt).toLocaleDateString('id-ID')} • Oleh Calon Siswa</p>
                    </div>
                  </div>
                  
                  <div className="relative flex items-start mb-6">
                    <div className={`w-8 h-8 rounded-full flex items-center justify-center ring-4 ring-white z-10 ${
                      applicant.status === 'DOCUMENT_REVIEW' || applicant.status === 'VERIFIED' ? 'bg-blue-100' : 'bg-gray-100'
                    }`}>
                      <FileText className={`w-5 h-5 ${applicant.status === 'DOCUMENT_REVIEW' || applicant.status === 'VERIFIED' ? 'text-blue-600' : 'text-gray-400'}`} />
                    </div>
                    <div className="ml-4">
                      <h4 className="font-semibold text-gray-900">Pemeriksaan Dokumen</h4>
                      <p className="text-sm text-gray-500 mt-1">
                        {applicant.status === 'VERIFIED' ? 'Dokumen lengkap dan valid' : 
                         applicant.status === 'DOCUMENT_REVISION' ? 'Membutuhkan perbaikan dokumen' : 
                         'Menunggu panitia memverifikasi'}
                      </p>
                    </div>
                  </div>

                  <div className="relative flex items-start">
                    <div className={`w-8 h-8 rounded-full flex items-center justify-center ring-4 ring-white z-10 ${
                      applicant.status === 'VERIFIED' ? 'bg-green-100' : 'bg-gray-100'
                    }`}>
                      <CheckCircle className={`w-5 h-5 ${applicant.status === 'VERIFIED' ? 'text-green-600' : 'text-gray-400'}`} />
                    </div>
                    <div className="ml-4">
                      <h4 className="font-semibold text-gray-900">Terverifikasi</h4>
                      <p className="text-sm text-gray-500 mt-1">
                        {applicant.status === 'VERIFIED' ? `Diverifikasi pada ${new Date(applicant.updatedAt).toLocaleDateString('id-ID')}` : 'Belum diverifikasi'}
                      </p>
                    </div>
                  </div>
                </div>
              </div>

              <PermissionGuard permission="admission:verify" fallback={<div className="bg-gray-50 p-4 rounded-xl text-gray-500 text-center border border-gray-200">Anda tidak memiliki izin untuk melakukan verifikasi.</div>}>
                <div className="bg-white p-6 rounded-xl border border-gray-100 shadow-sm">
                  <h3 className="text-lg font-bold text-gray-900 mb-4 border-b pb-4">Tindakan Verifikasi</h3>
                  
                  {['VERIFIED', 'SELECTED', 'NOT_SELECTED', 'WAITLISTED', 'ENROLLED'].includes(applicant.status) ? (
                    <div className="bg-green-50 text-green-700 p-4 rounded-xl flex items-center border border-green-100">
                      <CheckCircle className="w-5 h-5 mr-3" />
                      <div>
                        <p className="font-bold">Pendaftar telah diverifikasi</p>
                        <p className="text-sm mt-0.5">Tidak ada tindakan verifikasi lanjutan yang diperlukan.</p>
                      </div>
                    </div>
                  ) : (
                    <>
                      <div className="mb-6">
                        <label className="block text-sm font-semibold text-gray-900 mb-2">Catatan Verifikasi</label>
                        <textarea 
                          value={notes}
                          onChange={e => setNotes(e.target.value)}
                          className="w-full border border-gray-300 rounded-xl p-4 outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 text-sm transition-all shadow-sm"
                          rows={3}
                          placeholder="Tambahkan catatan mengapa dokumen ditolak atau informasi tambahan lainnya..."
                        />
                        <p className="text-xs text-gray-500 mt-2 flex items-center">
                          <AlertCircle className="w-3.5 h-3.5 mr-1" />
                          Catatan ini wajib diisi jika meminta perbaikan ke calon siswa.
                        </p>
                      </div>
                      <div className="flex flex-col sm:flex-row gap-3">
                        <button 
                          onClick={handleRevision}
                          disabled={verifying}
                          className="flex-1 flex justify-center items-center px-6 py-3 border border-orange-200 text-orange-700 bg-orange-50 hover:bg-orange-100 rounded-xl font-bold text-sm transition-colors shadow-sm disabled:opacity-50"
                        >
                          {verifying ? <div className="w-4 h-4 border-2 border-orange-700 border-t-transparent rounded-full animate-spin mr-2"></div> : <AlertCircle className="w-5 h-5 mr-2" />}
                          Minta Perbaikan
                        </button>
                        <button 
                          onClick={handleVerify}
                          disabled={verifying}
                          className="flex-1 flex justify-center items-center px-6 py-3 border border-transparent text-white bg-blue-600 hover:bg-blue-700 rounded-xl font-bold text-sm transition-colors shadow-sm disabled:opacity-50"
                        >
                          {verifying ? <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin mr-2"></div> : <CheckCircle className="w-5 h-5 mr-2" />}
                          Setujui & Verifikasi
                        </button>
                      </div>
                    </>
                  )}
                </div>
              </PermissionGuard>
            </div>
          )}

          {activeTab === 'selection' && (
            <div className="space-y-6">
              <div className="bg-white p-6 rounded-xl border border-gray-100 shadow-sm">
                <h3 className="text-lg font-bold text-gray-900 mb-4 border-b pb-4">Status Seleksi</h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div>
                    <span className="text-xs font-semibold text-gray-500 uppercase tracking-wider block mb-2">Hasil Seleksi Saat Ini</span>
                    <span className={`inline-flex items-center px-3 py-1.5 rounded-lg text-sm font-bold uppercase tracking-wider ${
                      ['SELECTED', 'ENROLLED'].includes(applicant.status) ? 'bg-green-100 text-green-800' :
                      ['NOT_SELECTED'].includes(applicant.status) ? 'bg-red-100 text-red-800' :
                      ['WAITLISTED'].includes(applicant.status) ? 'bg-yellow-100 text-yellow-800' :
                      'bg-gray-100 text-gray-800'
                    }`}>
                      {applicant.status === 'VERIFIED' ? 'MENUNGGU SELEKSI' : applicant.status.replace('_', ' ')}
                    </span>
                  </div>
                  <div>
                    <span className="text-xs font-semibold text-gray-500 uppercase tracking-wider block mb-2">Jalur Pendaftaran</span>
                    <span className="font-medium text-gray-900">{applicant.applicantType} - {applicant.program || 'Umum'}</span>
                  </div>
                </div>
              </div>

              {applicant.voucherCode && (
                <div className="bg-white p-6 rounded-xl border border-indigo-200 shadow-sm space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-indigo-100 pb-3">
                    <div className="flex items-center gap-2">
                      <Ticket className="w-5 h-5 text-indigo-600" />
                      <h3 className="text-base font-bold text-gray-900">
                        Kupon Manfaat Diterima
                      </h3>
                    </div>
                    {applicant.voucherVoidedAt || applicant.status === ApplicantStatus.WITHDRAWN ? (
                      <span className="px-3 py-1 rounded-full text-xs font-bold bg-red-100 text-red-800">
                        HANGUS (DIBATALKAN)
                      </span>
                    ) : applicant.voucherRedeemedAt ? (
                      <span className="px-3 py-1 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800">
                        SUDAH DIAMBIL • {formatDateIdShort(applicant.voucherRedeemedAt)}
                      </span>
                    ) : (
                      <span className="px-3 py-1 rounded-full text-xs font-bold bg-indigo-100 text-indigo-800">
                        AKTIF (BELUM DIAMBIL)
                      </span>
                    )}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-sm">
                    <div>
                      <span className="text-xs text-gray-500 block">Kode Kupon</span>
                      <strong className="font-mono text-indigo-700 text-base">{applicant.voucherCode}</strong>
                    </div>
                    <div>
                      <span className="text-xs text-gray-500 block">Manfaat</span>
                      <strong className="text-gray-900">{applicant.voucherTitle || 'Manfaat Penerimaan'}</strong>
                    </div>
                    <div>
                      <span className="text-xs text-gray-500 block">Berlaku s/d</span>
                      <strong className="text-gray-900">
                        {applicant.voucherExpiresAt ? formatDateIdShort(applicant.voucherExpiresAt) : 'Tanpa batas'}
                      </strong>
                    </div>
                  </div>
                  {applicant.acceptanceMessage && (
                    <p className="text-xs text-gray-700 bg-slate-50 border border-slate-200 rounded-lg p-3 whitespace-pre-line">
                      {applicant.acceptanceMessage}
                    </p>
                  )}
                  {applicant.voucherVoidedAt || applicant.status === ApplicantStatus.WITHDRAWN ? (
                    <p className="text-xs text-red-700 font-medium">
                      Kupon dibatalkan / hangus karena pendaftar mengundurkan diri.
                    </p>
                  ) : applicant.voucherRedeemedAt ? (
                    <p className="text-xs text-emerald-700 font-medium">
                      Diserahkan oleh {applicant.voucherRedeemedBy || 'Petugas TU'} pada {formatDateIdShort(applicant.voucherRedeemedAt)}.
                    </p>
                  ) : (
                    <button
                      type="button"
                      onClick={handleRedeemVoucher}
                      disabled={redeemingVoucher}
                      className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold disabled:opacity-50 cursor-pointer"
                    >
                      <CheckCircle className="w-4 h-4" />
                      <span>{redeemingVoucher ? 'Memproses...' : 'Tandai Kupon Sudah Diambil'}</span>
                    </button>
                  )}
                </div>
              )}

              <PermissionGuard permission="admission:select" fallback={<div className="bg-gray-50 p-4 rounded-xl text-gray-500 text-center border border-gray-200">Anda tidak memiliki izin untuk melakukan seleksi.</div>}>
                <div className="bg-white p-6 rounded-xl border border-gray-100 shadow-sm space-y-5">
                  <h3 className="text-lg font-bold text-gray-900 border-b pb-4">Keputusan Seleksi Manual</h3>
                  
                  {!['VERIFIED', 'SELECTED', 'NOT_SELECTED', 'WAITLISTED'].includes(applicant.status) ? (
                    <div className="bg-yellow-50 text-yellow-700 p-4 rounded-xl flex items-center border border-yellow-200">
                      <AlertCircle className="w-5 h-5 mr-3" />
                      <div>
                        <p className="font-bold">Pendaftar belum siap untuk diseleksi</p>
                        <p className="text-sm mt-0.5">Selesaikan proses verifikasi dokumen terlebih dahulu.</p>
                      </div>
                    </div>
                  ) : (
                    <>
                      <div>
                        <label className="block text-sm font-semibold text-gray-900 mb-2">Catatan Seleksi</label>
                        <textarea 
                          value={notes}
                          onChange={e => setNotes(e.target.value)}
                          className="w-full border border-gray-300 rounded-xl p-3.5 outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 text-sm transition-all shadow-sm"
                          rows={2}
                          placeholder="Catatan singkat panitia (opsional)..."
                        />
                      </div>

                      <div className="p-4 rounded-xl bg-emerald-50/70 border border-emerald-200 space-y-3">
                        <label className="block text-sm font-bold text-emerald-900">
                          Pesan Khusus &amp; Kupon jika Diterima (Opsional)
                        </label>
                        <textarea
                          value={acceptanceMessage}
                          onChange={(e) => setAcceptanceMessage(e.target.value)}
                          rows={3}
                          placeholder="Contoh: Selamat! Anda berhak mendapatkan GRATIS 1 Stel Seragam. Tunjukkan kupon ini ke ruang TU saat daftar ulang."
                          className="w-full border border-emerald-200 bg-white rounded-lg p-3 text-sm outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
                        />
                        <label className="flex items-center gap-2 text-xs font-semibold text-emerald-900 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={issueVoucher}
                            onChange={(e) => setIssueVoucher(e.target.checked)}
                            className="rounded border-emerald-400 text-emerald-600 focus:ring-emerald-500"
                          />
                          <span>Terbitkan Kupon Manfaat Digital (1 kode kupon unik + QR untuk siswa ini)</span>
                        </label>
                        {issueVoucher && (
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
                            <div className="sm:col-span-2">
                              <input
                                type="text"
                                value={voucherTitle}
                                onChange={(e) => setVoucherTitle(e.target.value)}
                                placeholder="Judul Kupon (mis. Gratis 1 Stel Seragam)"
                                className="w-full border border-emerald-200 bg-white rounded-lg px-3 py-2 text-xs outline-none focus:border-emerald-500"
                              />
                            </div>
                            <div>
                              <input
                                type="number"
                                min={1}
                                max={365}
                                value={voucherValidityDays}
                                onChange={(e) => setVoucherValidityDays(e.target.value)}
                                placeholder="Berlaku (hari)"
                                className="w-full border border-emerald-200 bg-white rounded-lg px-3 py-2 text-xs outline-none focus:border-emerald-500"
                              />
                            </div>
                          </div>
                        )}
                      </div>

                      <div className="flex flex-col sm:flex-row gap-3">
                        <button 
                          type="button"
                          onClick={() => handleSelectionDecision(ApplicantStatus.NOT_SELECTED)}
                          disabled={verifying}
                          className="flex-1 flex justify-center items-center px-6 py-3 border border-red-200 text-red-700 bg-red-50 hover:bg-red-100 rounded-xl font-bold text-sm transition-colors shadow-sm disabled:opacity-50 cursor-pointer"
                        >
                          {verifying ? <div className="w-4 h-4 border-2 border-red-700 border-t-transparent rounded-full animate-spin mr-2"></div> : <X className="w-5 h-5 mr-2" />}
                          Tolak (Tidak Lulus)
                        </button>
                        <button 
                          type="button"
                          onClick={() => handleSelectionDecision(ApplicantStatus.WAITLISTED)}
                          disabled={verifying}
                          className="flex-1 flex justify-center items-center px-6 py-3 border border-yellow-200 text-yellow-700 bg-yellow-50 hover:bg-yellow-100 rounded-xl font-bold text-sm transition-colors shadow-sm disabled:opacity-50 cursor-pointer"
                        >
                          {verifying ? <div className="w-4 h-4 border-2 border-yellow-700 border-t-transparent rounded-full animate-spin mr-2"></div> : <Clock className="w-5 h-5 mr-2" />}
                          Daftar Tunggu
                        </button>
                        <button 
                          type="button"
                          onClick={() => handleSelectionDecision(ApplicantStatus.SELECTED)}
                          disabled={verifying}
                          className="flex-1 flex justify-center items-center px-6 py-3 border border-transparent text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl font-bold text-sm transition-colors shadow-sm disabled:opacity-50 cursor-pointer"
                        >
                          {verifying ? <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin mr-2"></div> : <Award className="w-5 h-5 mr-2" />}
                          Terima (Lulus)
                        </button>
                      </div>
                    </>
                  )}
                </div>
              </PermissionGuard>
            </div>
          )}

        </div>
      </div>
    </div>
  );
}
