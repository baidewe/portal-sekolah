import React, { useRef, useState } from 'react';
import { QRCodeCanvas } from 'qrcode.react';
import {
  X,
  Download,
  ExternalLink,
  ShieldCheck,
  ShieldAlert,
  FileText,
  CheckCircle2,
  Printer,
} from 'lucide-react';
import {
  TeacherLegalDocument,
  SchoolLetterheadInfo,
  LEGAL_DOC_KIND_META,
  LEGAL_DOC_STATUS_META,
  buildVerifyDocumentUrl,
} from '../../domains/legal/legalDocumentTypes';
import { downloadLegalDocumentPdf } from '../../domains/legal/legalDocumentPdf';

interface LegalDocumentPreviewModalProps {
  docItem: TeacherLegalDocument | null;
  letterhead: SchoolLetterheadInfo;
  onClose: () => void;
}

export default function LegalDocumentPreviewModal({
  docItem,
  letterhead,
  onClose,
}: LegalDocumentPreviewModalProps) {
  const qrContainerRef = useRef<HTMLDivElement | null>(null);
  const [downloading, setDownloading] = useState(false);

  if (!docItem) return null;

  const verifyUrl = buildVerifyDocumentUrl(docItem.id, docItem.signatureHash);
  const isPdfOrImageUpload = Boolean(docItem.fileUrl && docItem.origin !== 'APP_GENERATED');
  const isImageFile = Boolean(docItem.fileUrl && /\.(png|jpe?g|webp|gif)(\?|$)/i.test(docItem.fileUrl));
  const statusMeta = LEGAL_DOC_STATUS_META[docItem.status] || LEGAL_DOC_STATUS_META.DRAFT;

  const formatDate = (val?: string | number) => {
    if (!val) return '-';
    const d = typeof val === 'number' ? new Date(val) : new Date(`${val}T00:00:00`);
    if (Number.isNaN(d.getTime())) return String(val);
    return d.toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });
  };

  const handleDownloadPdf = async () => {
    setDownloading(true);
    try {
      const canvas = qrContainerRef.current?.querySelector('canvas');
      const qrDataUrl = canvas ? canvas.toDataURL('image/png') : null;
      await downloadLegalDocumentPdf(docItem, letterhead, qrDataUrl);
    } catch (err) {
      console.error('Failed generating legal PDF:', err);
      alert('Gagal mengunduh PDF dokumen.');
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[75] flex items-center justify-center bg-slate-950/70 backdrop-blur-xs p-4">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Top Action Header */}
        <div className="px-6 py-4 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <FileText className="w-4 h-4 text-blue-600 shrink-0" />
              <h3 className="font-bold text-slate-900 text-sm sm:text-base truncate">{docItem.title}</h3>
              <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold border ${statusMeta.badgeClass}`}>
                {statusMeta.label}
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5 font-mono">
              {docItem.docNumber} • Penerima: {docItem.recipientName}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {docItem.origin === 'APP_GENERATED' ? (
              <button
                type="button"
                disabled={downloading}
                onClick={handleDownloadPdf}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-bold shadow-2xs"
              >
                <Download className="w-3.5 h-3.5" />
                {downloading ? 'Menyiapkan PDF...' : 'Unduh PDF Resmi (Ber-QR)'}
              </button>
            ) : docItem.fileUrl ? (
              <a
                href={docItem.fileUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-2xs"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                Buka / Unduh Berkas Asli
              </a>
            ) : null}

            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/70"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Document Body */}
        <div className="flex-1 overflow-y-auto bg-slate-100 p-4 sm:p-8">
          {isPdfOrImageUpload ? (
            <div className="max-w-3xl mx-auto bg-white rounded-xl border border-slate-200 shadow-sm p-6 space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs bg-slate-50 p-4 rounded-xl border border-slate-200">
                <div>
                  <span className="text-slate-500 block">Jenis Dokumen</span>
                  <strong className="text-slate-900">{LEGAL_DOC_KIND_META[docItem.kind]?.label}</strong>
                </div>
                <div>
                  <span className="text-slate-500 block">Instansi Penerbit / Penyelenggara</span>
                  <strong className="text-slate-900">{docItem.issuerLabel || docItem.trainingOrganizer || '-'}</strong>
                </div>
                <div>
                  <span className="text-slate-500 block">Nomor &amp; Tanggal</span>
                  <strong className="text-slate-900 font-mono">
                    {docItem.docNumber} ({formatDate(docItem.issuedDate)})
                  </strong>
                </div>
                {docItem.trainingHours && (
                  <div>
                    <span className="text-slate-500 block">Durasi Pelatihan</span>
                    <strong className="text-slate-900">{docItem.trainingHours} JP</strong>
                  </div>
                )}
              </div>

              {docItem.fileUrl && (
                isImageFile ? (
                  <img
                    src={docItem.fileUrl}
                    alt={docItem.title}
                    className="w-full max-h-[65vh] object-contain rounded-lg border border-slate-200 bg-slate-50"
                  />
                ) : (
                  <iframe
                    src={docItem.fileUrl}
                    title={docItem.title}
                    className="w-full h-[65vh] rounded-lg border border-slate-200"
                  />
                )
              )}
            </div>
          ) : (
            /* Official Corporate A4 Sheet Preview for APP_GENERATED SK / Surat Tugas */
            <div className="max-w-[760px] mx-auto bg-white rounded-lg shadow-md border border-slate-200 p-8 sm:p-12 text-slate-900 space-y-6 relative">
              {/* Kop Surat */}
              <div className="flex items-center gap-4 pb-4 border-b-[3px] border-double border-slate-900">
                {letterhead.logoUrl && (
                  <img
                    src={letterhead.logoUrl}
                    alt="Logo Sekolah"
                    className="w-16 h-16 object-contain shrink-0"
                    onError={(e) => {
                      e.currentTarget.style.display = 'none';
                    }}
                  />
                )}
                <div className="flex-1 text-center">
                  {letterhead.foundationName && (
                    <div className="text-xs font-bold uppercase tracking-wide text-slate-600">
                      {letterhead.foundationName}
                    </div>
                  )}
                  <h2 className="text-lg sm:text-xl font-extrabold uppercase tracking-wide text-slate-900">
                    {letterhead.schoolName}
                  </h2>
                  {(letterhead.address || letterhead.npsn) && (
                    <p className="text-xs text-slate-600 mt-0.5">
                      {[letterhead.address, letterhead.npsn ? `NPSN: ${letterhead.npsn}` : '', letterhead.phone ? `Telp: ${letterhead.phone}` : '']
                        .filter(Boolean)
                        .join(' • ')}
                    </p>
                  )}
                </div>
              </div>

              {docItem.status === 'REVOKED' && (
                <div className="p-3 rounded-lg bg-rose-50 border-2 border-rose-400 text-rose-800 text-center text-xs font-extrabold uppercase tracking-wider flex items-center justify-center gap-2">
                  <ShieldAlert className="w-4 h-4" />
                  DOKUMEN INI TELAH DICABUT / TIDAK BERLAKU — {docItem.revokeReason || 'Diperbarui'}
                </div>
              )}

              {/* Heading */}
              <div className="text-center space-y-1">
                <div className="text-base font-extrabold uppercase underline underline-offset-4">
                  {docItem.kind === 'SURAT_TUGAS' ? 'SURAT TUGAS' : 'SURAT KEPUTUSAN KEPALA SEKOLAH'}
                </div>
                <div className="text-xs font-mono text-slate-700">Nomor: {docItem.docNumber}</div>
                <div className="text-sm font-bold uppercase pt-2">TENTANG: {docItem.title}</div>
              </div>

              {/* Dasar Hukum */}
              {docItem.legalBasis && (
                <div className="text-xs leading-relaxed text-slate-800">
                  <strong className="block mb-1">Dasar / Pertimbangan:</strong>
                  <p className="whitespace-pre-line">{docItem.legalBasis}</p>
                </div>
              )}

              {/* Identitas Penerima */}
              <div className="text-xs space-y-2">
                <p>Kepala Sekolah dengan ini menetapkan / menugaskan kepada:</p>
                <div className="grid grid-cols-[130px_1fr] gap-y-1 pl-3">
                  <span className="font-semibold text-slate-600">Nama Lengkap</span>
                  <span className="font-bold">: {docItem.recipientName}</span>
                  {docItem.recipientNip && (
                    <>
                      <span className="font-semibold text-slate-600">NIP / NUPTK</span>
                      <span className="font-mono">: {docItem.recipientNip}</span>
                    </>
                  )}
                  {docItem.academicYear && (
                    <>
                      <span className="font-semibold text-slate-600">Periode Akademik</span>
                      <span>: TA {docItem.academicYear}{docItem.semester ? ` • Semester ${docItem.semester}` : ''}</span>
                    </>
                  )}
                  {docItem.taskPeriod && (
                    <>
                      <span className="font-semibold text-slate-600">Waktu Pelaksanaan</span>
                      <span>: {docItem.taskPeriod}</span>
                    </>
                  )}
                  {docItem.taskLocation && (
                    <>
                      <span className="font-semibold text-slate-600">Tempat / Lokasi</span>
                      <span>: {docItem.taskLocation}</span>
                    </>
                  )}
                </div>
              </div>

              {/* Isi Keputusan */}
              {docItem.contentText && (
                <p className="text-xs leading-relaxed text-slate-800 whitespace-pre-line">{docItem.contentText}</p>
              )}

              {/* Tabel Beban Mengajar (jika SK Mengajar) */}
              {Array.isArray(docItem.teachingAssignments) && docItem.teachingAssignments.length > 0 && (
                <div className="border border-slate-300 rounded-lg overflow-hidden">
                  <table className="w-full text-xs text-left border-collapse">
                    <thead>
                      <tr className="bg-slate-900 text-white">
                        <th className="py-2 px-3 w-10">No</th>
                        <th className="py-2 px-3">Mata Pelajaran</th>
                        <th className="py-2 px-3">Kelas / Rombel</th>
                        <th className="py-2 px-3 text-right">Beban (JP/Minggu)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {docItem.teachingAssignments.map((row, i) => (
                        <tr key={i}>
                          <td className="py-2 px-3 font-mono">{i + 1}</td>
                          <td className="py-2 px-3 font-semibold">{row.subject}</td>
                          <td className="py-2 px-3">{row.className}</td>
                          <td className="py-2 px-3 text-right font-mono">{row.hours} JP</td>
                        </tr>
                      ))}
                      <tr className="bg-slate-100 font-bold">
                        <td className="py-2 px-3" colSpan={2}>
                          TOTAL BEBAN MENGAJAR
                        </td>
                        <td className="py-2 px-3 text-indigo-800">
                          {docItem.homeroomClass ? `Tugas Tambahan: Wali Kelas ${docItem.homeroomClass}` : '-'}
                        </td>
                        <td className="py-2 px-3 text-right font-mono">
                          {docItem.totalJp ?? docItem.teachingAssignments.reduce((s, r) => s + r.hours, 0)} JP
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              )}

              {/* Blok Tanda Tangan Digital & QR Verifikasi */}
              <div className="pt-6 flex flex-col sm:flex-row items-start sm:items-end justify-between gap-6">
                {/* QR Box (also serves as hidden canvas source for PDF export) */}
                <div
                  ref={qrContainerRef}
                  className={`flex items-center gap-3 p-3 rounded-xl border ${
                    docItem.status === 'SIGNED'
                      ? 'bg-emerald-50/60 border-emerald-200'
                      : 'bg-slate-50 border-slate-200'
                  }`}
                >
                  <div className="bg-white p-1.5 rounded-lg border border-slate-200 shrink-0">
                    <QRCodeCanvas value={verifyUrl} size={82} level="M" />
                  </div>
                  <div className="text-[11px] space-y-0.5 max-w-[210px]">
                    {docItem.status === 'SIGNED' ? (
                      <>
                        <div className="font-bold text-emerald-800 flex items-center gap-1">
                          <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                          E-Sign Digital Terverifikasi
                        </div>
                        <div className="text-slate-600">Disahkan: {formatDate(docItem.signedAt)}</div>
                        <div className="font-mono text-[10px] text-slate-500 break-all">
                          SHA256: {(docItem.signatureHash || '').slice(0, 20)}...
                        </div>
                        <a
                          href={verifyUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-blue-600 hover:underline font-semibold inline-block pt-0.5"
                        >
                          Buka Halaman Verifikasi →
                        </a>
                      </>
                    ) : (
                      <div className="text-slate-500">
                        <strong>Belum Ditandatangani</strong>
                        <p className="text-[10px] mt-0.5">QR verifikasi akan aktif setelah disahkan Kepala Sekolah.</p>
                      </div>
                    )}
                  </div>
                </div>

                {/* Principal Signature Specimen */}
                <div className="text-xs text-left min-w-[210px]">
                  <div>Ditetapkan pada: {formatDate(docItem.issuedDate)}</div>
                  <div className="font-bold mt-0.5">{docItem.signerTitle || 'Kepala Sekolah,'}</div>
                  <div className="h-16 flex items-center my-1">
                    {docItem.status === 'SIGNED' && (docItem.signatureImageUrl || letterhead.principalSignatureUrl) ? (
                      <img
                        src={docItem.signatureImageUrl || letterhead.principalSignatureUrl}
                        alt="Tanda Tangan Digital"
                        className="max-h-14 object-contain"
                      />
                    ) : docItem.status === 'SIGNED' ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-700 text-[11px] font-bold">
                        <CheckCircle2 className="w-3.5 h-3.5" /> Ditandatangani Secara Elektronik
                      </span>
                    ) : (
                      <span className="text-slate-400 italic">[ Menunggu E-Sign Kepala Sekolah ]</span>
                    )}
                  </div>
                  <div className="font-bold underline text-slate-900">
                    {docItem.signerName || letterhead.principalName || 'Kepala Sekolah'}
                  </div>
                  {(docItem.signerNip || letterhead.principalNip) && (
                    <div className="text-[11px] text-slate-600 font-mono">
                      NIP. {docItem.signerNip || letterhead.principalNip}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
