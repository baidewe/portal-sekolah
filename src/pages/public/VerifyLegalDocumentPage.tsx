import React, { useEffect, useState } from 'react';
import { useParams, useSearchParams, Link } from 'react-router-dom';
import { ShieldCheck, ShieldAlert, FileText, Calendar, User, Building2, CheckCircle2, XCircle, ArrowLeft } from 'lucide-react';
import { LEGAL_DOC_KIND_META, LegalDocKind } from '../../domains/legal/legalDocumentTypes';

interface VerifiedDocInfo {
  id: string;
  schoolName: string;
  docNumber: string;
  title: string;
  kind: LegalDocKind;
  status: string;
  issuedDate: string;
  academicYear: string;
  semester: string;
  recipientName: string;
  issuerLabel: string;
  signerName: string;
  signerTitle: string;
  signedAt: number | null;
  signatureHashPrefix: string;
  revokedAt: number | null;
  revokeReason: string;
  totalJp: number | null;
  homeroomClass: string;
}

export default function VerifyLegalDocumentPage() {
  const { docId } = useParams();
  const [searchParams] = useSearchParams();
  const hashParam = searchParams.get('hash') || '';

  const [loading, setLoading] = useState(true);
  const [valid, setValid] = useState(false);
  const [hashMatched, setHashMatched] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [docInfo, setDocInfo] = useState<VerifiedDocInfo | null>(null);

  useEffect(() => {
    let active = true;
    async function verify() {
      if (!docId) {
        setErrorMsg('ID dokumen tidak ditemukan pada tautan QR.');
        setLoading(false);
        return;
      }
      setLoading(true);
      try {
        const qs = hashParam ? `?hash=${encodeURIComponent(hashParam)}` : '';
        const res = await fetch(`/api/public/verify-legal-doc/${encodeURIComponent(docId)}${qs}`);
        const json = await res.json().catch(() => null);
        if (!active) return;
        if (!res.ok || !json?.success) {
          setErrorMsg(json?.error || 'Dokumen tidak ditemukan atau tidak sah.');
          setValid(false);
          setDocInfo(null);
        } else {
          setValid(Boolean(json.valid));
          setHashMatched(Boolean(json.hashMatched));
          setDocInfo(json.document || null);
        }
      } catch {
        if (active) setErrorMsg('Gagal terhubung ke server verifikasi dokumen.');
      } finally {
        if (active) setLoading(false);
      }
    }
    verify();
    return () => {
      active = false;
    };
  }, [docId, hashParam]);

  const formatDate = (val?: string | number | null) => {
    if (!val) return '-';
    const d = typeof val === 'number' ? new Date(val) : new Date(`${val}T00:00:00`);
    if (Number.isNaN(d.getTime())) return String(val);
    return d.toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });
  };

  return (
    <div className="min-h-screen bg-slate-100 flex flex-col items-center justify-center p-4 sm:p-8">
      <div className="w-full max-w-xl bg-white rounded-2xl shadow-lg border border-slate-200 overflow-hidden">
        {loading ? (
          <div className="p-12 text-center space-y-3">
            <div className="w-9 h-9 border-4 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto" />
            <p className="text-sm font-medium text-slate-600">Memverifikasi keaslian tanda tangan digital...</p>
          </div>
        ) : !docInfo ? (
          <div className="p-8 text-center space-y-4">
            <div className="w-14 h-14 rounded-full bg-rose-100 text-rose-600 flex items-center justify-center mx-auto">
              <XCircle className="w-8 h-8" />
            </div>
            <h1 className="text-xl font-bold text-slate-900">Dokumen Tidak Terverifikasi</h1>
            <p className="text-sm text-slate-600">{errorMsg || 'Dokumen tidak terdaftar dalam sistem sekolah.'}</p>
            <Link
              to="/"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-bold hover:bg-slate-800"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> Kembali ke Portal
            </Link>
          </div>
        ) : (
          <>
            {/* Status Header Banner */}
            <div
              className={`px-6 py-6 text-white ${
                valid
                  ? 'bg-gradient-to-r from-emerald-600 to-teal-700'
                  : 'bg-gradient-to-r from-rose-600 to-red-700'
              }`}
            >
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-xl bg-white/20 flex items-center justify-center shrink-0">
                  {valid ? <ShieldCheck className="w-7 h-7 text-white" /> : <ShieldAlert className="w-7 h-7 text-white" />}
                </div>
                <div>
                  <div className="text-xs font-bold uppercase tracking-wider text-white/85">
                    Verifikasi Dokumen Elektronik Resmi
                  </div>
                  <h1 className="text-lg sm:text-xl font-extrabold mt-0.5">
                    {docInfo.status === 'REVOKED'
                      ? 'DOKUMEN TELAH DICABUT / TIDAK BERLAKU'
                      : valid
                        ? 'DOKUMEN ASLI & SAH (TERVERIFIKASI)'
                        : 'VALIDASI INTEGRITAS GAGAL'}
                  </h1>
                </div>
              </div>
            </div>

            {/* Revocation Notice */}
            {docInfo.status === 'REVOKED' && (
              <div className="mx-6 mt-5 p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-900 text-xs">
                <strong>Dicabut pada {formatDate(docInfo.revokedAt)}:</strong>{' '}
                {docInfo.revokeReason || 'Dokumen telah diperbarui atau dicabut oleh pihak sekolah.'}
              </div>
            )}

            {/* Metadata Details */}
            <div className="p-6 space-y-4">
              <div className="flex items-center gap-2.5 pb-3 border-b border-slate-100">
                <Building2 className="w-5 h-5 text-blue-600 shrink-0" />
                <div>
                  <div className="text-[11px] uppercase font-semibold text-slate-400">Satuan Pendidikan Penerbit</div>
                  <div className="font-bold text-slate-900">{docInfo.schoolName}</div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                <div>
                  <div className="text-[11px] font-semibold uppercase text-slate-400">Nomor Dokumen</div>
                  <div className="font-mono font-bold text-slate-900 mt-0.5">{docInfo.docNumber}</div>
                </div>
                <div>
                  <div className="text-[11px] font-semibold uppercase text-slate-400">Jenis Berkas</div>
                  <div className="font-semibold text-slate-800 mt-0.5">
                    {LEGAL_DOC_KIND_META[docInfo.kind]?.label || docInfo.kind}
                  </div>
                </div>
                <div className="sm:col-span-2">
                  <div className="text-[11px] font-semibold uppercase text-slate-400">Perihal / Judul</div>
                  <div className="font-bold text-slate-900 mt-0.5 flex items-start gap-1.5">
                    <FileText className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                    <span>{docInfo.title}</span>
                  </div>
                </div>
                <div>
                  <div className="text-[11px] font-semibold uppercase text-slate-400">Diberikan Kepada</div>
                  <div className="font-bold text-slate-900 mt-0.5 flex items-center gap-1.5">
                    <User className="w-4 h-4 text-slate-400" />
                    <span>{docInfo.recipientName}</span>
                  </div>
                </div>
                <div>
                  <div className="text-[11px] font-semibold uppercase text-slate-400">Tanggal Ditetapkan</div>
                  <div className="font-medium text-slate-800 mt-0.5 flex items-center gap-1.5">
                    <Calendar className="w-4 h-4 text-slate-400" />
                    <span>{formatDate(docInfo.issuedDate)}</span>
                  </div>
                </div>
                {docInfo.signerName && (
                  <div className="sm:col-span-2 bg-slate-50 border border-slate-200 rounded-xl p-3.5 space-y-1">
                    <div className="text-[11px] font-semibold uppercase text-slate-500">Penanda Tangan Elektronik</div>
                    <div className="font-bold text-slate-900">
                      {docInfo.signerName} <span className="font-normal text-slate-600">({docInfo.signerTitle})</span>
                    </div>
                    <div className="text-xs text-slate-500">
                      Disahkan pada: {formatDate(docInfo.signedAt)}
                    </div>
                  </div>
                )}
              </div>

              {/* Cryptographic Hash Footer */}
              <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-1.5">
                  {hashMatched ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  ) : (
                    <XCircle className="w-4 h-4 text-rose-600" />
                  )}
                  <span className={hashMatched ? 'text-emerald-700 font-semibold' : 'text-rose-700 font-semibold'}>
                    {hashMatched ? 'Checksum SHA-256 Cocok' : 'Checksum Tidak Cocok'}
                  </span>
                </div>
                {docInfo.signatureHashPrefix && (
                  <span className="font-mono text-[11px] text-slate-400">
                    SHA256: {docInfo.signatureHashPrefix}...
                  </span>
                )}
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
