import React, { useRef, useState } from 'react';
import {
  X,
  Printer,
  Upload,
  Edit3,
  Eye,
  Clock,
  CheckCircle2,
  ShieldCheck,
  BookOpenCheck,
  HelpCircle,
  Trophy,
} from 'lucide-react';
import OfficialSchoolLetterhead from '../common/OfficialSchoolLetterhead';
import { SchoolLetterheadInfo } from '../../domains/legal/legalDocumentTypes';
import { ScienceRichText } from '../shared/ScienceRichText';
import { sanitizeSafeDiagramSvg } from '../shared/svgDiagramSanitizer';
import { RppKktpRowClient, RppPhaseCalibrationClient, RppSyncIdClient } from './StructuredRppDocumentModal';

export interface LkpdHintBoxClient {
  judul: string;
  langkahAwalTerisi: string;
  pertanyaanPenuntun: string;
}

export interface LkpdCekMandiriClient {
  instruksi: string;
  pernyataan: string[];
}

export interface LkpdTantanganLevelBosClient {
  judul: string;
  skenario: string;
  pertanyaanTantangan: string;
}

export interface LkpdObservationTableClient {
  caption?: string;
  headers: string[];
  rows: string[][];
}

export interface LkpdErrorAnalysisBoxClient {
  judul: string;
  kutipanSiswa: string;
  pertanyaanAnalisis: string;
}

export interface LkpdStageItemClient {
  syncId: RppSyncIdClient;
  bagianKode?: 'Bagian A' | 'Bagian B' | 'Bagian C' | 'Bagian D' | 'Bagian E';
  pertemuanLabel?: string;
  judulTahap: string;
  estimasiMenit: number;
  statusPenilaian: 'Formatif (Non-Grading)' | 'Sumatif (Dinilai)';
  instruksiSiswa: string[];
  diagramSvg?: string | null;
  diagramCaption?: string | null;
  observationTable?: LkpdObservationTableClient | null;
  errorAnalysisBox?: LkpdErrorAnalysisBoxClient | null;
  aktivitasAtauSoal: string[];
  ruangJawabanHint: string;
  showCalculationBox?: boolean;
  workspaceBoxLabel?: string;
  statusPemanasanChecklist?: boolean;
  compactQuickAnswerMode?: boolean;
  hintBox?: LkpdHintBoxClient | null;
  cekMandiri?: LkpdCekMandiriClient | null;
  kriteriaSukses?: string[];
  refleksiSatuKalimatPrompt?: string | null;
  tantanganLevelBos?: LkpdTantanganLevelBosClient | null;
}

export interface LkpdTeacherAnswerKeyItemClient {
  syncId: RppSyncIdClient;
  bagianKode?: string;
  judulTahap: string;
  kunciAtauContohRespon: string[];
  catatanPenilaian: string;
}

export interface LkpdSyncAuditClient {
  allFiveSyncIdsPaired: boolean;
  timeAllocationMatchesRpp: boolean;
  formalFormulaDeferredToStage3: boolean;
  formativeSummativeSeparated: boolean;
  differentiationBoxesSynced: boolean;
  notOnlyMultipleChoice?: boolean;
  phaseCalibrationApplied?: boolean;
  formulaTextClean: boolean;
  formulaIssues: string[];
}

export interface StructuredLkpdDocumentClient {
  judulLkpd: string;
  pedagogicalStyle: 'gasing_bbl_dl' | 'ppa_standard';
  phaseCalibration?: RppPhaseCalibrationClient;
  linkedRppTitle: string;
  identitas: {
    satuanPendidikan: string;
    mataPelajaran: string;
    fase: string;
    kelas: string;
    semester: string;
    tahunPelajaran: string;
    pertemuanKe: number;
    pertemuanAkhir?: number;
    jumlahPertemuan?: number;
    jpPerPertemuan?: number;
    alokasiWaktuLabel: string;
    totalMenit: number;
    jpCount: number;
    namaGuru: string;
    kepalaSekolah: string;
  };
  tujuanPembelajaran: string[];
  petunjukUmumSiswa: string[];
  alatDanBahan: string[];
  tahapanLkpd: LkpdStageItemClient[];
  peganganGuru: {
    kunciJawabanPerTahap: LkpdTeacherAnswerKeyItemClient[];
    rubrikSumatif: RppKktpRowClient[];
    catatanIntervensiDiffSupport: string;
    catatanPengayaanDiffEnrichment: string;
  };
  syncAudit: LkpdSyncAuditClient;
}

interface StructuredLkpdDocumentModalProps {
  lkpd: StructuredLkpdDocumentClient;
  letterhead: SchoolLetterheadInfo;
  modelUsed?: string;
  savingArchive?: boolean;
  onChange: (updated: StructuredLkpdDocumentClient) => void;
  onSaveToArchive: (studentHtmlString: string, lkpd: StructuredLkpdDocumentClient) => void;
  onClose: () => void;
}

const SYNC_STAGE_BADGE: Record<RppSyncIdClient, { label: string; color: string }> = {
  STAGE_1_GATE: { label: 'Bagian A', color: 'bg-sky-100 text-sky-900 border-sky-300' },
  STAGE_2_CONCRETE: { label: 'Bagian B', color: 'bg-amber-100 text-amber-900 border-amber-300' },
  STAGE_3_ABSTRACT: { label: 'Bagian C', color: 'bg-indigo-100 text-indigo-900 border-indigo-300' },
  STAGE_4_REFLEX: { label: 'Bagian D', color: 'bg-teal-100 text-teal-900 border-teal-300' },
  STAGE_5_TRANSFER: { label: 'Bagian E', color: 'bg-emerald-100 text-emerald-900 border-emerald-300' },
};

export const StructuredLkpdDocumentModal: React.FC<StructuredLkpdDocumentModalProps> = ({
  lkpd,
  letterhead,
  modelUsed,
  savingArchive = false,
  onChange,
  onSaveToArchive,
  onClose,
}) => {
  const [viewMode, setViewMode] = useState<'student' | 'teacher' | 'edit'>('student');
  const [paperSize, setPaperSize] = useState<'A4' | 'F4'>('A4');
  const docContainerRef = useRef<HTMLDivElement | null>(null);

  const totalMenitAktual = (lkpd.tahapanLkpd || []).reduce(
    (sum, st) => sum + Math.max(0, Number(st.estimasiMenit || 0)),
    0
  );

  const buildStandalonePrintableHtml = (targetPaper: 'A4' | 'F4') => {
    const innerHtml = docContainerRef.current?.innerHTML || '';
    const pageRule = targetPaper === 'F4' ? '215mm 330mm' : 'A4 portrait';
    const styles = Array.from(document.querySelectorAll('style, link[rel="stylesheet"]'))
      .map((el) => el.outerHTML)
      .join('\n');

    return `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="utf-8" />
  <title>${lkpd.judulLkpd}</title>
  ${styles}
  <style>
    @page { size: ${pageRule}; margin: 14mm 15mm; }
    body { background: #ffffff !important; color: #0f172a; margin: 0; padding: 0; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    .lkpd-print-root { max-width: 100% !important; box-shadow: none !important; border: none !important; padding: 0 !important; margin: 0 !important; }
    table { page-break-inside: auto; }
    tr { page-break-inside: avoid; break-inside: avoid; }
    .avoid-break { page-break-inside: avoid; break-inside: avoid; }
  </style>
</head>
<body>
  <div class="lkpd-print-root">${innerHtml}</div>
</body>
</html>`;
  };

  const handlePrintPdf = () => {
    if (viewMode === 'edit') {
      setViewMode('student');
      window.setTimeout(() => handlePrintPdf(), 120);
      return;
    }
    const html = buildStandalonePrintableHtml(paperSize);
    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    document.body.appendChild(iframe);

    const frameDoc = iframe.contentWindow?.document;
    if (!frameDoc) {
      document.body.removeChild(iframe);
      return;
    }
    frameDoc.open();
    frameDoc.write(html);
    frameDoc.close();

    window.setTimeout(() => {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
      window.setTimeout(() => {
        if (document.body.contains(iframe)) document.body.removeChild(iframe);
      }, 1200);
    }, 450);
  };

  const handleSaveArchive = () => {
    // Always capture the clean Student Version HTML for archive printing (no leaked keys)
    if (viewMode !== 'student') {
      setViewMode('student');
      window.setTimeout(() => {
        const html = buildStandalonePrintableHtml(paperSize);
        onSaveToArchive(html, lkpd);
      }, 150);
      return;
    }
    const html = buildStandalonePrintableHtml(paperSize);
    onSaveToArchive(html, lkpd);
  };

  const audit = lkpd.syncAudit;
  const auditAllGreen =
    audit &&
    audit.allFiveSyncIdsPaired &&
    audit.timeAllocationMatchesRpp &&
    audit.formativeSummativeSeparated &&
    audit.differentiationBoxesSynced &&
    audit.formulaTextClean;

  return (
    <div
      className="fixed inset-0 z-[80] bg-slate-950/80 backdrop-blur-[1px] flex flex-col"
      onClick={onClose}
    >
      {/* Top Action Bar */}
      <div
        className="px-4 py-3 bg-slate-900 text-white border-b border-white/10 flex flex-wrap items-center justify-between gap-3 shrink-0"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex bg-slate-800 rounded-lg p-0.5 border border-white/10">
            <button
              type="button"
              onClick={() => setViewMode('student')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 ${
                viewMode === 'student' ? 'bg-emerald-600 text-white' : 'text-slate-300 hover:text-white'
              }`}
            >
              <Eye className="w-3.5 h-3.5" /> Versi Siswa (Tanpa Kunci)
            </button>
            <button
              type="button"
              onClick={() => setViewMode('teacher')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 ${
                viewMode === 'teacher' ? 'bg-indigo-600 text-white' : 'text-slate-300 hover:text-white'
              }`}
            >
              <BookOpenCheck className="w-3.5 h-3.5" /> Pegangan Guru &amp; Kunci
            </button>
            <button
              type="button"
              onClick={() => setViewMode('edit')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 ${
                viewMode === 'edit' ? 'bg-amber-600 text-white' : 'text-slate-300 hover:text-white'
              }`}
            >
              <Edit3 className="w-3.5 h-3.5" /> Edit LKPD
            </button>
          </div>

          <span className="hidden md:inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 text-[11px] font-semibold">
            <Clock className="w-3 h-3" /> {totalMenitAktual} Menit ({lkpd.identitas.jpCount} JP)
          </span>
          <span
            className={`hidden xl:inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold border ${
              auditAllGreen
                ? 'bg-indigo-500/20 text-indigo-200 border-indigo-400/30'
                : 'bg-amber-500/20 text-amber-200 border-amber-400/30'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            {auditAllGreen ? 'Sinkron 5/5 Sync ID • Bebas Galat Rumus' : 'Cek Audit Sinkronisasi'}
            {modelUsed ? ` • ${modelUsed}` : ''}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex bg-slate-800 rounded-lg p-0.5 border border-white/10 text-xs">
            <button
              type="button"
              onClick={() => setPaperSize('A4')}
              className={`px-2.5 py-1 rounded font-semibold ${
                paperSize === 'A4' ? 'bg-white text-slate-900' : 'text-slate-300 hover:text-white'
              }`}
            >
              A4
            </button>
            <button
              type="button"
              onClick={() => setPaperSize('F4')}
              className={`px-2.5 py-1 rounded font-semibold ${
                paperSize === 'F4' ? 'bg-white text-slate-900' : 'text-slate-300 hover:text-white'
              }`}
            >
              F4
            </button>
          </div>

          <button
            type="button"
            onClick={handlePrintPdf}
            className="px-3.5 py-1.5 rounded-lg bg-slate-700 hover:bg-slate-600 text-white text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <Printer className="w-3.5 h-3.5" />
            Cetak {viewMode === 'teacher' ? 'Pegangan Guru' : 'Versi Siswa'} ({paperSize})
          </button>

          <button
            type="button"
            disabled={savingArchive}
            onClick={handleSaveArchive}
            className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-bold inline-flex items-center gap-1.5"
          >
            <Upload className="w-3.5 h-3.5" />
            {savingArchive ? 'Menyimpan...' : 'Simpan LKPD ke Arsip'}
          </button>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg bg-slate-800 hover:bg-red-600 text-slate-300 hover:text-white"
            title="Tutup"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Main Scroll Stage */}
      <div
        className="flex-1 overflow-y-auto p-4 sm:p-6 bg-slate-200/90"
        onClick={(e) => e.stopPropagation()}
      >
        {viewMode === 'edit' ? (
          <div className="max-w-4xl mx-auto bg-white rounded-2xl shadow-lg border border-slate-200 p-6 space-y-5 text-xs">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Edit Cepat LKPD Tersinkron</h3>
                <p className="text-[11px] text-slate-500">
                  Mendukung rumus Matematika/Fisika <code>$...$</code> dan reaksi Kimia/Biologi <code>\ce{'{...}'}</code>.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setViewMode('student')}
                className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white font-semibold"
              >
                Lihat Versi Siswa
              </button>
            </div>

            <div>
              <label className="font-semibold text-slate-700 block mb-1">Judul LKPD</label>
              <input
                type="text"
                value={lkpd.judulLkpd}
                onChange={(e) => onChange({ ...lkpd, judulLkpd: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
            </div>

            <div className="space-y-3">
              <p className="font-bold text-slate-800">5 Tahap Sinkron RPP ↔ LKPD</p>
              {lkpd.tahapanLkpd.map((st, idx) => (
                <div key={st.syncId} className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className={`px-2 py-0.5 rounded border text-[10px] font-bold ${SYNC_STAGE_BADGE[st.syncId].color}`}>
                        {st.syncId}
                      </span>
                      <input
                        type="text"
                        value={st.judulTahap}
                        onChange={(e) => {
                          const next = lkpd.tahapanLkpd.map((x, i) =>
                            i === idx ? { ...x, judulTahap: e.target.value } : x
                          );
                          onChange({ ...lkpd, tahapanLkpd: next });
                        }}
                        className="px-2 py-1 border border-slate-300 rounded bg-white font-bold text-slate-900 min-w-[260px]"
                      />
                    </div>
                    <span className="text-[11px] font-semibold text-slate-600">
                      {st.estimasiMenit} menit • {st.statusPenilaian}
                    </span>
                  </div>

                  <div>
                    <label className="text-[11px] font-semibold text-slate-600">Aktivitas / Soal Siswa (per baris)</label>
                    <textarea
                      rows={3}
                      value={st.aktivitasAtauSoal.join('\n')}
                      onChange={(e) => {
                        const next = lkpd.tahapanLkpd.map((x, i) =>
                          i === idx ? { ...x, aktivitasAtauSoal: e.target.value.split('\n') } : x
                        );
                        onChange({ ...lkpd, tahapanLkpd: next });
                      }}
                      className="w-full mt-0.5 px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                    />
                  </div>

                  {st.hintBox && (
                    <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 space-y-1.5">
                      <label className="text-[11px] font-bold text-amber-900 block">
                        Kotak Bantuan (DIFF_SUPPORT — Contoh Terisi Sebagian)
                      </label>
                      <textarea
                        rows={2}
                        value={st.hintBox.langkahAwalTerisi}
                        onChange={(e) => {
                          const next = lkpd.tahapanLkpd.map((x, i) =>
                            i === idx && x.hintBox
                              ? { ...x, hintBox: { ...x.hintBox, langkahAwalTerisi: e.target.value } }
                              : x
                          );
                          onChange({ ...lkpd, tahapanLkpd: next });
                        }}
                        className="w-full px-2 py-1 border border-amber-300 rounded bg-white"
                      />
                    </div>
                  )}

                  {st.tantanganLevelBos && (
                    <div className="p-2.5 rounded-lg bg-purple-50 border border-purple-200 space-y-1.5">
                      <label className="text-[11px] font-bold text-purple-900 block">
                        Tantangan Level Bos (DIFF_ENRICHMENT)
                      </label>
                      <textarea
                        rows={2}
                        value={st.tantanganLevelBos.pertanyaanTantangan}
                        onChange={(e) => {
                          const next = lkpd.tahapanLkpd.map((x, i) =>
                            i === idx && x.tantanganLevelBos
                              ? {
                                  ...x,
                                  tantanganLevelBos: {
                                    ...x.tantanganLevelBos,
                                    pertanyaanTantangan: e.target.value,
                                  },
                                }
                              : x
                          );
                          onChange({ ...lkpd, tahapanLkpd: next });
                        }}
                        className="w-full px-2 py-1 border border-purple-300 rounded bg-white"
                      />
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        ) : viewMode === 'student' ? (
          /* OFFICIAL PRINTABLE STUDENT WORKSHEET (NO ANSWER KEYS) */
          <div
            ref={docContainerRef}
            className={`mx-auto bg-white shadow-xl border border-slate-300 text-slate-900 p-7 sm:p-10 space-y-5 ${
              paperSize === 'F4' ? 'max-w-[820px]' : 'max-w-[794px]'
            }`}
          >
            <OfficialSchoolLetterhead letterhead={letterhead} />

            <div className="text-center border-b border-slate-200 pb-3">
              <p className="text-[11px] font-bold uppercase tracking-widest text-emerald-800">
                LEMBAR KERJA PESERTA DIDIK (LKPD) — VERSI SISWA
              </p>
              <h1 className="text-base sm:text-lg font-extrabold text-slate-900 mt-1">
                {lkpd.judulLkpd}
              </h1>
              <p className="text-[11px] text-slate-500 mt-0.5">
                {lkpd.identitas.mataPelajaran} • Kelas {lkpd.identitas.kelas} (Fase {lkpd.identitas.fase}) •{' '}
                {lkpd.identitas.pertemuanAkhir && lkpd.identitas.pertemuanAkhir > lkpd.identitas.pertemuanKe
                  ? `Pertemuan Ke-${lkpd.identitas.pertemuanKe} s.d. ${lkpd.identitas.pertemuanAkhir} (${
                      lkpd.identitas.jumlahPertemuan ||
                      lkpd.identitas.pertemuanAkhir - lkpd.identitas.pertemuanKe + 1
                    } Pertemuan)`
                  : `Pertemuan Ke-${lkpd.identitas.pertemuanKe}`}{' '}
                • {lkpd.identitas.alokasiWaktuLabel}
              </p>
            </div>

            {/* Student Identity Fill-in Grid */}
            <table className="w-full text-xs border-collapse border border-slate-400">
              <tbody>
                <tr>
                  <td className="border border-slate-400 bg-slate-50 px-2.5 py-2 font-semibold w-[18%]">Nama Lengkap</td>
                  <td className="border border-slate-400 px-2.5 py-2 w-[37%]">............................................................</td>
                  <td className="border border-slate-400 bg-slate-50 px-2.5 py-2 font-semibold w-[15%]">Kelas / No.</td>
                  <td className="border border-slate-400 px-2.5 py-2 w-[30%]">{lkpd.identitas.kelas} / ............</td>
                </tr>
                <tr>
                  <td className="border border-slate-400 bg-slate-50 px-2.5 py-2 font-semibold">Kelompok</td>
                  <td className="border border-slate-400 px-2.5 py-2">............................................................</td>
                  <td className="border border-slate-400 bg-slate-50 px-2.5 py-2 font-semibold">Tanggal</td>
                  <td className="border border-slate-400 px-2.5 py-2">.... / .... / {new Date().getFullYear()}</td>
                </tr>
              </tbody>
            </table>

            {/* TP & Petunjuk Umum — clean publisher-grade left-accented layout */}
            <div className="space-y-2.5 text-xs avoid-break">
              <div className="p-3 rounded-r-lg border-l-4 border-emerald-700 bg-emerald-50/50 border-y border-r border-emerald-100 space-y-1">
                <p className="font-extrabold text-emerald-950 uppercase text-[11px] tracking-wide">
                  Tujuan Pembelajaran
                </p>
                <ol className="list-decimal pl-4 space-y-1 text-slate-800 leading-relaxed">
                  {lkpd.tujuanPembelajaran.map((tp, idx) => (
                    <li key={idx}><ScienceRichText text={tp} /></li>
                  ))}
                </ol>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-1.5">
                <p className="font-bold text-slate-900 uppercase text-[11px]">Petunjuk Belajar &amp; Alat/Bahan</p>
                <ul className="list-disc pl-4 space-y-0.5 text-slate-700 leading-relaxed">
                  {lkpd.petunjukUmumSiswa.map((p, idx) => (
                    <li key={idx}>{p}</li>
                  ))}
                </ul>
                {lkpd.alatDanBahan.length > 0 && (
                  <p className="text-[11px] text-slate-700 pt-1 border-t border-slate-200">
                    <strong>Alat &amp; Bahan:</strong> {lkpd.alatDanBahan.join(', ')}
                  </p>
                )}
              </div>
            </div>

            {/* 5 Synced Stages */}
            <div className="space-y-4">
              {lkpd.tahapanLkpd.map((st) => {
                const badge = SYNC_STAGE_BADGE[st.syncId];
                const isSummative = st.syncId === 'STAGE_5_TRANSFER';
                return (
                  <section
                    key={st.syncId}
                    className={`border rounded-xl overflow-hidden ${
                      isSummative ? 'border-emerald-400' : 'border-slate-300'
                    }`}
                  >
                    <div
                      className={`px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 ${
                        isSummative ? 'bg-emerald-800 text-white' : 'bg-[#1e3a5f] text-white'
                      }`}
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="px-2 py-0.5 rounded bg-white/15 text-[10px] font-bold">
                          {st.bagianKode || badge.label}
                        </span>
                        {st.pertemuanLabel && (
                          <span className="px-2 py-0.5 rounded bg-amber-400/25 border border-amber-300/40 text-amber-100 text-[10px] font-bold">
                            {st.pertemuanLabel}
                          </span>
                        )}
                        <h2 className="text-xs font-extrabold">{st.judulTahap}</h2>
                      </div>
                      <span className="text-[10px] font-semibold bg-black/20 px-2 py-0.5 rounded">
                        {st.estimasiMenit} menit • {st.statusPenilaian}
                      </span>
                    </div>

                    <div className="p-3.5 text-xs space-y-3 leading-relaxed">
                      {/* Kriteria Sukses above STAGE_5 Real-World Mission */}
                      {isSummative && st.kriteriaSukses && st.kriteriaSukses.length > 0 && (
                        <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-300 avoid-break">
                          <p className="font-extrabold text-emerald-950 text-[11px] uppercase mb-1 flex items-center gap-1.5">
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700" />
                            Kriteria Sukses (Target Kualitas Pekerjaanmu)
                          </p>
                          <ul className="space-y-1 text-emerald-950">
                            {st.kriteriaSukses.map((k, kIdx) => (
                              <li key={kIdx} className="flex items-start gap-2">
                                <span className="inline-block w-3.5 h-3.5 mt-0.5 border border-emerald-600 rounded-sm shrink-0" />
                                <ScienceRichText text={k} />
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}

                      {st.instruksiSiswa.length > 0 && (
                        <div className="text-slate-700 italic">
                          {st.instruksiSiswa.map((ins, iIdx) => (
                            <p key={iIdx}><ScienceRichText text={ins} /></p>
                          ))}
                        </div>
                      )}

                      {/* Safe Vector Diagram SVG Illustration (if present) */}
                      {(() => {
                        const safeSvg = sanitizeSafeDiagramSvg(st.diagramSvg);
                        if (!safeSvg) return null;
                        return (
                          <figure className="p-3 rounded-lg border border-slate-200 bg-slate-50/40 avoid-break space-y-1.5">
                            <div
                              className="w-full overflow-hidden"
                              dangerouslySetInnerHTML={{ __html: safeSvg }}
                            />
                            {st.diagramCaption && (
                              <figcaption className="text-center text-[11px] italic text-slate-600">
                                <ScienceRichText text={st.diagramCaption} className="inline" />
                              </figcaption>
                            )}
                          </figure>
                        );
                      })()}

                      {/* Structured Observation / Measurement / Transfer Table (ready for student writing) */}
                      {st.observationTable &&
                        st.observationTable.headers.length >= 2 &&
                        st.observationTable.rows.length > 0 && (
                          <div className="space-y-1.5 avoid-break">
                            {st.observationTable.caption && (
                              <p className="text-[11px] font-bold text-slate-800">
                                <ScienceRichText text={st.observationTable.caption} className="inline" />
                              </p>
                            )}
                            <table className="w-full text-[11px] border-collapse border border-slate-400">
                              <thead>
                                <tr className="bg-[#1e3a5f] text-white">
                                  {st.observationTable.headers.map((h, hIdx) => (
                                    <th
                                      key={hIdx}
                                      className="border border-slate-400 px-2.5 py-2 text-center font-bold"
                                    >
                                      <ScienceRichText text={h} className="inline" />
                                    </th>
                                  ))}
                                </tr>
                              </thead>
                              <tbody>
                                {st.observationTable.rows.map((row, rIdx) => (
                                  <tr key={rIdx} className={rIdx % 2 === 1 ? 'bg-slate-50/60' : 'bg-white'}>
                                    {st.observationTable!.headers.map((_h, cIdx) => {
                                      const cell = String(row[cIdx] ?? '').trim();
                                      return (
                                        <td
                                          key={cIdx}
                                          className={`border border-slate-400 px-2.5 py-2.5 align-middle ${
                                            cIdx === 0 && cell ? 'font-semibold text-slate-900 bg-slate-50/80' : 'text-slate-800'
                                          }`}
                                          style={{ minHeight: '30px' }}
                                        >
                                          {cell ? <ScienceRichText text={cell} className="inline" /> : '\u00A0'}
                                        </td>
                                      );
                                    })}
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        )}

                      {/* Mindful Error Analysis Callout Box (fictional student misconception) */}
                      {st.errorAnalysisBox && (
                        <div className="p-3 rounded-lg border border-orange-200 bg-orange-50/40 avoid-break space-y-2">
                          <p className="font-extrabold text-orange-950 text-[11px] uppercase tracking-wide">
                            {st.errorAnalysisBox.judul}
                          </p>
                          <blockquote className="pl-3 py-1.5 border-l-4 border-orange-500 bg-white/80 rounded-r text-slate-800 italic">
                            <ScienceRichText text={st.errorAnalysisBox.kutipanSiswa} />
                          </blockquote>
                          <p className="font-semibold text-slate-900">
                            <ScienceRichText text={st.errorAnalysisBox.pertanyaanAnalisis} />
                          </p>
                          <div className="pt-1 space-y-5">
                            <div className="border-b border-dashed border-slate-400" />
                            <div className="border-b border-dashed border-slate-400" />
                            <div className="border-b border-dashed border-slate-400" />
                          </div>
                        </div>
                      )}

                      {/* Questions & Per-Question Writing Space (or Compact Quick Answer Grid for Bagian D) */}
                      {st.compactQuickAnswerMode ? (
                        <>
                          <ol className="list-decimal pl-5 space-y-2 text-slate-900">
                            {st.aktivitasAtauSoal.map((q, qIdx) => (
                              <li key={qIdx} className="leading-relaxed">
                                <ScienceRichText text={q} />
                              </li>
                            ))}
                          </ol>
                          <div className="border border-dashed border-teal-400 rounded-lg p-3 bg-teal-50/30 avoid-break">
                            <p className="text-[10px] font-bold text-teal-800 mb-2">
                              Jawaban Cepat &amp; Spontan — {st.ruangJawabanHint}
                            </p>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                              {st.aktivitasAtauSoal.map((_q, qIdx) => (
                                <div key={qIdx} className="flex items-center gap-2 text-[11px] text-slate-700">
                                  <span className="font-bold">{qIdx + 1}.</span>
                                  <span className="flex-1 border-b border-slate-400 h-4" />
                                </div>
                              ))}
                            </div>
                          </div>
                        </>
                      ) : (
                        <ol className="list-decimal pl-5 space-y-3.5 text-slate-900">
                          {st.aktivitasAtauSoal.map((q, qIdx) => (
                            <li key={qIdx} className="leading-relaxed avoid-break">
                              <ScienceRichText text={q} />
                              <div className="mt-2.5 space-y-5">
                                <div className="border-b border-dashed border-slate-400" />
                                <div className="border-b border-dashed border-slate-400" />
                                {isSummative && (
                                  <div className="border-b border-dashed border-slate-400" />
                                )}
                              </div>
                            </li>
                          ))}
                        </ol>
                      )}

                      {/* Spacious Domain-Aware Workspace / Sketch / Draft Box */}
                      {st.showCalculationBox && (
                        <div className="border border-slate-400 rounded-lg p-3 min-h-[115px] bg-white avoid-break">
                          <p className="text-[10px] font-extrabold uppercase tracking-wide text-slate-600">
                            {st.workspaceBoxLabel || 'Ruang Kerja / Sketsa'} ({st.bagianKode || badge.label})
                          </p>
                        </div>
                      )}

                      {/* Bagian A: Status Kesiapan tanpa kolom skor (BBL_02 Safe Space) */}
                      {(st.statusPemanasanChecklist || st.syncId === 'STAGE_1_GATE') && (
                        <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-lg bg-sky-50 border border-sky-200 text-[11px] avoid-break">
                          <span className="font-bold text-sky-950">
                            Status Pemanasan (Tanpa Nilai Rapor):
                          </span>
                          <div className="flex items-center gap-4 font-semibold text-sky-900">
                            <span>☐ Siap Lanjut</span>
                            <span>☐ Perlu Review Singkat</span>
                          </div>
                        </div>
                      )}

                      {/* Bagian E: Kotak Refleksi 1 Kalimat (DL: Mindful) */}
                      {isSummative && st.refleksiSatuKalimatPrompt && (
                        <div className="p-3 rounded-lg bg-indigo-50/70 border border-indigo-300 avoid-break space-y-2">
                          <p className="font-extrabold text-indigo-950 text-[11px] uppercase">
                            Kotak Refleksi 1 Kalimat (Kesadaran Belajar)
                          </p>
                          <p className="text-slate-800 text-xs">
                            <ScienceRichText text={st.refleksiSatuKalimatPrompt} />
                          </p>
                          <div className="pt-2 space-y-4">
                            <div className="border-b border-indigo-400" />
                            <div className="border-b border-dotted border-indigo-300" />
                          </div>
                        </div>
                      )}

                      {/* DIFF_SUPPORT Hint Box (STAGE_2 & STAGE_3) */}
                      {st.hintBox && (
                        <div className="p-2.5 rounded-lg bg-amber-50/90 border border-amber-300 avoid-break">
                          <p className="font-bold text-amber-950 text-[11px] flex items-center gap-1.5 mb-1">
                            <HelpCircle className="w-3.5 h-3.5 text-amber-700" />
                            {st.hintBox.judul}
                          </p>
                          <p className="text-slate-800">
                            <strong>Contoh Terisi Sebagian:</strong>{' '}
                            <ScienceRichText text={st.hintBox.langkahAwalTerisi} className="inline" />
                          </p>
                          <p className="text-amber-900 mt-1">
                            <strong>Pertanyaan Penuntun:</strong>{' '}
                            <ScienceRichText text={st.hintBox.pertanyaanPenuntun} className="inline" />
                          </p>
                        </div>
                      )}

                      {/* Mindful Self-Assessment (STAGE_4) */}
                      {st.cekMandiri && (
                        <div className="p-2.5 rounded-lg bg-teal-50/70 border border-teal-300 avoid-break space-y-1.5">
                          <p className="font-bold text-teal-950 text-[11px] uppercase">
                            Cek Mandiri (Refleksi Kesadaran Belajar — Tanpa Nilai Rapor)
                          </p>
                          <p className="text-[11px] text-teal-900">{st.cekMandiri.instruksi}</p>
                          <table className="w-full text-[11px] border-collapse border border-teal-300 bg-white">
                            <thead>
                              <tr className="bg-teal-100/70">
                                <th className="border border-teal-300 px-2 py-1 text-left">Pernyataan Pemahaman</th>
                                <th className="border border-teal-300 px-2 py-1 text-center w-[15%]">Belum Paham</th>
                                <th className="border border-teal-300 px-2 py-1 text-center w-[15%]">Mulai Paham</th>
                                <th className="border border-teal-300 px-2 py-1 text-center w-[15%]">Sangat Paham</th>
                              </tr>
                            </thead>
                            <tbody>
                              {st.cekMandiri.pernyataan.map((stmt, sIdx) => (
                                <tr key={sIdx}>
                                  <td className="border border-teal-300 px-2 py-1.5"><ScienceRichText text={stmt} /></td>
                                  <td className="border border-teal-300 px-2 py-1.5 text-center">☐</td>
                                  <td className="border border-teal-300 px-2 py-1.5 text-center">☐</td>
                                  <td className="border border-teal-300 px-2 py-1.5 text-center">☐</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}

                      {/* DIFF_ENRICHMENT Boss-Level Challenge (STAGE_5) */}
                      {st.tantanganLevelBos && (
                        <div className="p-3 rounded-lg bg-purple-50 border-2 border-purple-300 avoid-break space-y-1.5">
                          <p className="font-extrabold text-purple-950 text-[11px] uppercase flex items-center gap-1.5">
                            <Trophy className="w-3.5 h-3.5 text-purple-700" />
                            {st.tantanganLevelBos.judul}
                          </p>
                          <p className="text-slate-800"><ScienceRichText text={st.tantanganLevelBos.skenario} /></p>
                          <p className="font-semibold text-purple-950">
                            <ScienceRichText text={st.tantanganLevelBos.pertanyaanTantangan} />
                          </p>
                        </div>
                      )}
                    </div>
                  </section>
                );
              })}
            </div>
          </div>
        ) : (
          /* TEACHER GUIDE & ANSWER KEY + RUBRIC + SYNC AUDIT */
          <div
            ref={docContainerRef}
            className={`mx-auto bg-white shadow-xl border border-slate-300 text-slate-900 p-7 sm:p-10 space-y-5 ${
              paperSize === 'F4' ? 'max-w-[820px]' : 'max-w-[794px]'
            }`}
          >
            <OfficialSchoolLetterhead letterhead={letterhead} />

            <div className="text-center border-b border-slate-200 pb-3">
              <p className="text-[11px] font-bold uppercase tracking-widest text-indigo-800">
                PEGANGAN GURU — KUNCI JAWABAN, RUBRIK SUMATIF &amp; PANDUAN DIFERENSIASI LKPD
              </p>
              <h1 className="text-base sm:text-lg font-extrabold text-slate-900 mt-1">
                {lkpd.judulLkpd}
              </h1>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Tersinkron dengan RPP: {lkpd.linkedRppTitle} • Guru: {lkpd.identitas.namaGuru}
              </p>
            </div>

            {/* Kunci Jawaban per Sync ID */}
            <section className="space-y-2">
              <h2 className="text-xs font-extrabold uppercase tracking-wide bg-[#1e3a5f] text-white px-3 py-1.5 rounded-t">
                1. Kunci Jawaban &amp; Panduan Respon Per Tahap (STAGE_1 s.d. STAGE_5)
              </h2>
              <div className="border border-slate-300 rounded-b divide-y divide-slate-200 text-xs">
                {lkpd.peganganGuru.kunciJawabanPerTahap.map((k) => (
                  <div key={k.syncId} className="p-3 space-y-1.5 avoid-break">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-bold text-slate-900">
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-indigo-50 text-indigo-800 border border-indigo-200 mr-2">
                          {k.bagianKode || SYNC_STAGE_BADGE[k.syncId].label}
                        </span>
                        {k.judulTahap}
                      </span>
                    </div>
                    <ol className="list-decimal pl-5 space-y-1 text-slate-800 leading-relaxed">
                      {k.kunciAtauContohRespon.map((ans, aIdx) => (
                        <li key={aIdx}><ScienceRichText text={ans} /></li>
                      ))}
                    </ol>
                    <p className="text-[11px] text-slate-600 bg-slate-50 px-2.5 py-1.5 rounded border border-slate-200">
                      <strong>Catatan Penilaian Guru:</strong> <ScienceRichText text={k.catatanPenilaian} className="inline" />
                    </p>
                  </div>
                ))}
              </div>
            </section>

            {/* Rubrik Sumatif 4 Level (Bagian E Only) */}
            <section className="space-y-2 avoid-break">
              <h2 className="text-xs font-extrabold uppercase tracking-wide bg-emerald-800 text-white px-3 py-1.5 rounded-t">
                2. Rubrik Sumatif Analitik 4 Level (Khusus Bagian E: Misi Dunia Nyata — Tersinkron RPP)
              </h2>
              <table className="w-full text-[11px] border-collapse border border-slate-300">
                <thead>
                  <tr className="bg-slate-100">
                    <th className="border border-slate-300 px-2 py-1.5 text-left w-[20%]">Kriteria</th>
                    <th className="border border-slate-300 px-2 py-1.5 text-left w-[20%]">1 - Perlu Bimbingan</th>
                    <th className="border border-slate-300 px-2 py-1.5 text-left w-[20%]">2 - Cukup</th>
                    <th className="border border-slate-300 px-2 py-1.5 text-left w-[20%] bg-emerald-50 text-emerald-900">3 - Baik (Tuntas)</th>
                    <th className="border border-slate-300 px-2 py-1.5 text-left w-[20%] bg-indigo-50 text-indigo-900">4 - Sangat Baik</th>
                  </tr>
                </thead>
                <tbody>
                  {lkpd.peganganGuru.rubrikSumatif.map((row, idx) => (
                    <tr key={idx} className="align-top">
                      <td className="border border-slate-300 px-2 py-1.5 font-semibold"><ScienceRichText text={row.aspek} /></td>
                      <td className="border border-slate-300 px-2 py-1.5"><ScienceRichText text={row.baruMemulai} /></td>
                      <td className="border border-slate-300 px-2 py-1.5"><ScienceRichText text={row.berkembang} /></td>
                      <td className="border border-slate-300 px-2 py-1.5 bg-emerald-50/30"><ScienceRichText text={row.cakap} /></td>
                      <td className="border border-slate-300 px-2 py-1.5 bg-indigo-50/30"><ScienceRichText text={row.mahir} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>

            {/* Panduan Diferensiasi Guru */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs avoid-break">
              <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 space-y-1">
                <p className="font-bold text-amber-950">Panduan Intervensi Pendampingan (Langkah Mikro 3–5 Menit)</p>
                <p className="text-slate-700 leading-relaxed">
                  <ScienceRichText text={lkpd.peganganGuru.catatanIntervensiDiffSupport} />
                </p>
              </div>
              <div className="p-3 rounded-lg bg-purple-50 border border-purple-200 space-y-1">
                <p className="font-bold text-purple-950">Panduan Pengayaan (Konsultan Kelompok &amp; Tantangan Level Bos)</p>
                <p className="text-slate-700 leading-relaxed">
                  <ScienceRichText text={lkpd.peganganGuru.catatanPengayaanDiffEnrichment} />
                </p>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default StructuredLkpdDocumentModal;
