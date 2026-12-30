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
} from 'lucide-react';
import OfficialSchoolLetterhead from '../common/OfficialSchoolLetterhead';
import {
  TeacherLegalDocument,
  SchoolLetterheadInfo,
  LEGAL_DOC_KIND_META,
  LEGAL_DOC_STATUS_META,
  buildVerifyDocumentUrl,
} from '../../domains/legal/legalDocumentTypes';
import { downloadLegalDocumentPdf } from '../../domains/legal/legalDocumentPdf';
import {
  buildSkPrincipalTitles,
  formatSkAboutTitle,
  parseSkContentBlocks,
  parseSkLegalBasis,
  type SkBlock,
} from '../../domains/legal/skBodyLayout';
import {
  EXTRA_TASK_CATEGORY_META,
  computeSkWorkloadTotals,
  resolveExtraTaskCategory,
} from '../../domains/legal/skWorkloadUtils';

function renderSkBlocksHtml(blocks: SkBlock[]) {
  return blocks.map((blk, idx) => {
    if (blk.type === 'centered_heading') {
      return (
        <div
          key={idx}
          className="text-center font-extrabold uppercase tracking-[0.14em] text-slate-900 pt-3 pb-1"
        >
          {blk.text}
        </div>
      );
    }
    if (blk.type === 'section_heading') {
      return (
        <div
          key={idx}
          className={`font-extrabold uppercase text-slate-900 ${idx > 0 ? 'pt-2.5' : ''} pb-1`}
        >
          {blk.label} :
        </div>
      );
    }
    if (blk.type === 'list_item') {
      return (
        <div
          key={idx}
          className="grid grid-cols-[24px_1fr] gap-x-1.5 pl-4 pb-1 leading-relaxed text-justify"
        >
          <span className={`${blk.boldMarker ? 'font-bold' : 'font-normal'} text-slate-900`}>
            {blk.marker}
          </span>
          <span className="text-slate-800">{blk.text}</span>
        </div>
      );
    }
    if (blk.type === 'diktum_row') {
      return (
        <div
          key={idx}
          className="grid grid-cols-[92px_12px_1fr] gap-x-1 pb-1.5 leading-relaxed text-justify"
        >
          <span className="font-bold uppercase text-slate-900">{blk.label}</span>
          <span className="font-bold text-slate-900">:</span>
          <span className="text-slate-800">{blk.text}</span>
        </div>
      );
    }
    return (
      <p key={idx} className="leading-relaxed text-justify text-slate-800 pb-1">
        {blk.text}
      </p>
    );
  });
}

interface LegalDocumentPreviewModalProps {
  docItem: TeacherLegalDocument | null;
  letterhead: SchoolLetterheadInfo;
  onClose: () => void;
  /** True when previewing an unsaved draft before issuing/publishing */
  isDraftPreview?: boolean;
  /** Optional primary confirmation action inside draft preview (e.g. Confirm & Publish) */
  confirmLabel?: string;
  confirmBusy?: boolean;
  onConfirmPublish?: () => void;
}

export default function LegalDocumentPreviewModal({
  docItem,
  letterhead,
  onClose,
  isDraftPreview = false,
  confirmLabel,
  confirmBusy = false,
  onConfirmPublish,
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
            {isDraftPreview ? (
              <>
                <button
                  type="button"
                  disabled={confirmBusy}
                  onClick={onClose}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-bold"
                >
                  Kembali Edit
                </button>
                {onConfirmPublish && (
                  <button
                    type="button"
                    disabled={confirmBusy}
                    onClick={onConfirmPublish}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold shadow-2xs"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    {confirmBusy ? 'Memproses...' : confirmLabel || 'Yakin Benar • Terbitkan'}
                  </button>
                )}
              </>
            ) : docItem.origin === 'APP_GENERATED' ? (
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

        {isDraftPreview && (
          <div className="px-6 py-2.5 bg-amber-50 border-b border-amber-200 text-amber-950 text-xs flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold">
              PRATINJAU DRAF (BELUM DITERBITKAN) — Periksa Kop Surat, Nomor Permendagri 83, Menimbang/Mengingat, Identitas Penerima, dan Rincian JP sebelum menerbitkan dokumen resmi.
            </span>
          </div>
        )}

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
              {/* Kop Surat Resmi Terpusat */}
              <OfficialSchoolLetterhead letterhead={letterhead} compact />

              {docItem.status === 'REVOKED' && (
                <div className="p-3 rounded-lg bg-rose-50 border-2 border-rose-400 text-rose-800 text-center text-xs font-extrabold uppercase tracking-wider flex items-center justify-center gap-2">
                  <ShieldAlert className="w-4 h-4" />
                  DOKUMEN INI TELAH DICABUT / TIDAK BERLAKU — {docItem.revokeReason || 'Diperbarui'}
                </div>
              )}

              {/* Heading Resmi SK / Surat Tugas (Tata Naskah Dinas) */}
              {(() => {
                const isSuratTugas = docItem.kind === 'SURAT_TUGAS';
                const { upperTitle, preambleLine } = buildSkPrincipalTitles(
                  letterhead.schoolName,
                  letterhead.province
                );
                const aboutTitle = formatSkAboutTitle(docItem.title, docItem.kind);
                const parsedBasis = docItem.legalBasis
                  ? parseSkLegalBasis(docItem.legalBasis)
                  : null;
                const parsedContent = docItem.contentText
                  ? parseSkContentBlocks(docItem.contentText)
                  : [];
                const alreadyHasMemutuskan =
                  Boolean(parsedBasis?.blocks.some((b) => b.type === 'centered_heading')) ||
                  parsedContent.some((b) => b.type === 'centered_heading');

                return (
                  <>
                    <div className="text-center space-y-0.5 text-slate-900">
                      {isSuratTugas ? (
                        <>
                          <div className="text-[15px] font-extrabold uppercase underline underline-offset-4">
                            SURAT TUGAS
                          </div>
                          <div className="text-xs font-bold pt-0.5">
                            Nomor : {docItem.docNumber}
                          </div>
                          {aboutTitle && (
                            <div className="text-xs font-bold uppercase pt-2.5">{aboutTitle}</div>
                          )}
                        </>
                      ) : (
                        <>
                          <div className="text-[15px] font-extrabold uppercase tracking-wide">
                            SURAT KEPUTUSAN
                          </div>
                          <div className="text-[14px] font-extrabold uppercase">
                            {upperTitle}
                          </div>
                          <div className="text-xs font-bold pt-0.5">
                            NOMOR : {docItem.docNumber}
                          </div>
                          <div className="text-xs font-bold pt-3 pb-1">Tentang</div>
                          <div className="text-[13px] font-extrabold uppercase leading-snug max-w-[600px] mx-auto">
                            {aboutTitle}
                          </div>
                        </>
                      )}
                    </div>

                    {/* Kalimat Pembuka Konsiderans */}
                    {!isSuratTugas && (
                      <div className="text-xs text-slate-900 pt-1">{preambleLine}</div>
                    )}

                    {/* Konsiderans / Dasar Hukum (Hanging Indent Rapi) */}
                    {parsedBasis && parsedBasis.blocks.length > 0 && (
                      <div className="text-xs text-slate-800 space-y-0.5">
                        {!parsedBasis.hasExplicitSections && (
                          <div className="font-extrabold uppercase text-slate-900 pb-1">
                            {isSuratTugas ? 'DASAR :' : 'MENIMBANG / DASAR :'}
                          </div>
                        )}
                        {renderSkBlocksHtml(parsedBasis.blocks)}
                      </div>
                    )}

                    {/* Blok MEMUTUSKAN / MENETAPKAN */}
                    {!isSuratTugas && !alreadyHasMemutuskan && (
                      <div className="pt-1 space-y-1">
                        <div className="text-center text-xs font-extrabold uppercase tracking-[0.16em] text-slate-900">
                          MEMUTUSKAN
                        </div>
                        <div className="text-xs font-extrabold uppercase text-slate-900">
                          MENETAPKAN :
                        </div>
                      </div>
                    )}

                    {/* Identitas Penerima (Titik Dua Lurus Vertikal) */}
                    <div className="text-xs space-y-2">
                      <p className="text-slate-800">
                        {isSuratTugas
                          ? 'Kepala Sekolah dengan ini menugaskan kepada:'
                          : 'Keputusan Kepala Sekolah tentang penugasan kepada:'}
                      </p>
                      <div className="space-y-1 pl-4">
                        <div className="grid grid-cols-[132px_12px_1fr]">
                          <span className="font-semibold text-slate-700">Nama Lengkap</span>
                          <span className="text-slate-700">:</span>
                          <span className="font-bold text-slate-900">{docItem.recipientName}</span>
                        </div>
                        {docItem.recipientNip && (
                          <div className="grid grid-cols-[132px_12px_1fr]">
                            <span className="font-semibold text-slate-700">NIP / NUPTK</span>
                            <span className="text-slate-700">:</span>
                            <span className="font-mono text-slate-900">{docItem.recipientNip}</span>
                          </div>
                        )}
                        {docItem.academicYear && (
                          <div className="grid grid-cols-[132px_12px_1fr]">
                            <span className="font-semibold text-slate-700">Periode Akademik</span>
                            <span className="text-slate-700">:</span>
                            <span className="text-slate-900">
                              Tahun Pelajaran {docItem.academicYear}
                              {docItem.semester ? ` • Semester ${docItem.semester}` : ''}
                            </span>
                          </div>
                        )}
                        {docItem.taskPeriod && (
                          <div className="grid grid-cols-[132px_12px_1fr]">
                            <span className="font-semibold text-slate-700">Waktu Pelaksanaan</span>
                            <span className="text-slate-700">:</span>
                            <span className="text-slate-900">{docItem.taskPeriod}</span>
                          </div>
                        )}
                        {docItem.taskLocation && (
                          <div className="grid grid-cols-[132px_12px_1fr]">
                            <span className="font-semibold text-slate-700">Tempat / Lokasi</span>
                            <span className="text-slate-700">:</span>
                            <span className="text-slate-900">{docItem.taskLocation}</span>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Isi Keputusan / Diktum */}
                    {parsedContent.length > 0 && (
                      <div className="text-xs text-slate-800 space-y-0.5">
                        {renderSkBlocksHtml(parsedContent)}
                      </div>
                    )}
                  </>
                );
              })()}

              {/* Tabel Beban Mengajar & Ekuivalensi JTM (Permendikdasmen No. 11/2025) */}
              {(() => {
                const teachRows = Array.isArray(docItem.teachingAssignments)
                  ? docItem.teachingAssignments
                  : [];
                const extraRows = Array.isArray(docItem.extraTaskEquivalencies)
                  ? docItem.extraTaskEquivalencies
                  : [];
                if (teachRows.length === 0 && extraRows.length === 0) return null;

                const summary = computeSkWorkloadTotals(teachRows, extraRows);
                const grandTotalJtm = docItem.totalJp ?? summary.recognizedTotalJtm;
                const hasBoth = teachRows.length > 0 && extraRows.length > 0;

                return (
                  <div className="border border-slate-300 rounded-lg overflow-hidden">
                    <table className="w-full text-xs text-left border-collapse">
                      <thead>
                        <tr className="bg-slate-900 text-white">
                          <th className="py-2 px-3 w-10">No</th>
                          <th className="py-2 px-3">
                            {extraRows.length > 0
                              ? 'Mata Pelajaran / Tugas Tambahan'
                              : 'Mata Pelajaran'}
                          </th>
                          <th className="py-2 px-3">
                            {extraRows.length > 0
                              ? 'Kelas / Keterangan Tugas'
                              : 'Kelas / Rombel'}
                          </th>
                          <th className="py-2 px-3 text-right">Beban (JTM/Minggu)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {hasBoth && (
                          <tr className="bg-slate-50 font-bold text-slate-700">
                            <td className="py-1.5 px-3" colSpan={4}>
                              A. Beban Mengajar Tatap Muka ({summary.rombelCount} Rombel)
                            </td>
                          </tr>
                        )}
                        {teachRows.map((row, i) => (
                          <tr key={`t-${i}`}>
                            <td className="py-2 px-3 font-mono">{i + 1}</td>
                            <td className="py-2 px-3 font-semibold">{row.subject}</td>
                            <td className="py-2 px-3">{row.className}</td>
                            <td className="py-2 px-3 text-right font-mono">{row.hours} JTM</td>
                          </tr>
                        ))}

                        {hasBoth && (
                          <tr className="bg-slate-50 font-bold text-slate-700">
                            <td className="py-1.5 px-3" colSpan={4}>
                              B. Tugas Tambahan &amp; Ekuivalensi JTM (Permendikdasmen No. 11/2025)
                            </td>
                          </tr>
                        )}
                        {extraRows.map((row, i) => {
                          const cat = resolveExtraTaskCategory(row);
                          const catMeta = EXTRA_TASK_CATEGORY_META[cat];
                          return (
                            <tr key={`e-${i}`}>
                              <td className="py-2 px-3 font-mono">
                                {hasBoth ? i + 1 : teachRows.length + i + 1}
                              </td>
                              <td className="py-2 px-3">
                                <span className="font-semibold">{row.taskName}</span>
                                <span
                                  className={`ml-1.5 inline-block px-1.5 py-0.5 rounded text-[10px] font-semibold border ${catMeta.badgeClass}`}
                                >
                                  {catMeta.shortLabel}
                                </span>
                              </td>
                              <td className="py-2 px-3 text-slate-700">
                                {row.detail ||
                                  (cat === 'guru_wali'
                                    ? 'Dihitung dalam total beban kerja 37 jam 30 menit'
                                    : 'Tugas Tambahan')}
                              </td>
                              <td className="py-2 px-3 text-right font-mono">
                                {row.hours} JTM{cat === 'guru_wali' ? '*' : ''}
                              </td>
                            </tr>
                          );
                        })}

                        <tr className="bg-slate-100 font-bold">
                          <td className="py-2 px-3" colSpan={2}>
                            {extraRows.length > 0 ? 'TOTAL JTM DIAKUI' : 'TOTAL BEBAN MENGAJAR'}
                          </td>
                          <td className="py-2 px-3 text-indigo-800">
                            {hasBoth
                              ? `Tatap Muka ${summary.teachingJtm} JTM + Tugas Tambahan Diakui ${summary.recognizedExtraJtm} JTM${summary.isLainCapped ? ' (plafon tugas lain maks 6 JTM)' : ''}`
                              : docItem.homeroomClass && extraRows.length === 0
                                ? `Tugas Tambahan: Wali Kelas ${docItem.homeroomClass}`
                                : extraRows.length > 0
                                  ? `Ekuivalensi Tugas Tambahan Diakui${summary.isLainCapped ? ' (plafon maks 6 JTM)' : ''}`
                                  : '-'}
                          </td>
                          <td className="py-2 px-3 text-right font-mono">{grandTotalJtm} JTM</td>
                        </tr>
                        {summary.guruWaliJtm > 0 && (
                          <tr className="bg-teal-50/70 text-[11px] text-teal-900">
                            <td className="py-1.5 px-3" colSpan={4}>
                              *Catatan Guru Wali (+{summary.guruWaliJtm} JTM): dihitung dalam total beban kerja mingguan 37 jam 30 menit sesuai Permendikdasmen No. 11/2025 dan tidak menggantikan jam tatap muka utama.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                );
              })()}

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
