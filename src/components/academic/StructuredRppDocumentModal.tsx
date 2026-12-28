import React, { useRef, useState } from 'react';
import { X, Printer, Upload, Edit3, Eye, Clock, CheckCircle2, ShieldCheck, Sparkles, ExternalLink } from 'lucide-react';
import OfficialSchoolLetterhead from '../common/OfficialSchoolLetterhead';
import { SchoolLetterheadInfo } from '../../domains/legal/legalDocumentTypes';
import { ScienceRichText } from '../shared/ScienceRichText';
import {
  RPP_INNOVATION_TARGET_STAGE_LABELS,
  type RppPedagogicalInnovation,
} from '../../domains/academic/rppInnovationUtils';

export type RppSyncIdClient =
  | 'STAGE_1_GATE'
  | 'STAGE_2_CONCRETE'
  | 'STAGE_3_ABSTRACT'
  | 'STAGE_4_REFLEX'
  | 'STAGE_5_TRANSFER';

export interface RppStageItemClient {
  tahap: 'Pendahuluan' | 'Memahami' | 'Mengaplikasi' | 'Merefleksi' | 'Penutup';
  syncId?: RppSyncIdClient;
  syncLabel?: string;
  namaFaseGasing?: string;
  aturanPenilaian?: string;
  prinsip: string[];
  levelSolo: string;
  durasiMenit: number;
  aktivitasGuru: string[];
  aktivitasMurid: string[];
}

export interface RppObservasiFormatifRowClient {
  stageId: 'STAGE_1_GATE' | 'STAGE_2_CONCRETE' | 'STAGE_3_ABSTRACT' | 'STAGE_4_REFLEX';
  bagianLabel?: string;
  indikator: string;
  belumMuncul: string;
  mulaiMuncul: string;
  konsisten: string;
}

export interface RppPhaseCalibrationClient {
  band: 'fase_A_to_C' | 'fase_D' | 'fase_E_to_F';
  label: string;
  mencongakMode: string;
  concreteType: string;
}

export interface RppValidationCheckItemClient {
  label: string;
  passed: boolean;
  note?: string;
}

export interface RppMeetingStepItemClient {
  tahap: 'Pendahuluan' | 'Inti' | 'Penutup';
  durasiMenit: number;
  aktivitasGuru: string[];
  aktivitasMurid: string[];
}

export interface RppMeetingSessionClient {
  pertemuanKe: number;
  judulSesi: string;
  fokusKedalaman: string;
  targetSolo: string;
  bagianSinkronLkpd: string;
  durasiMenit: number;
  langkahPembelajaran: RppMeetingStepItemClient[];
}

export interface RppKktpRowClient {
  aspek: string;
  baruMemulai: string;
  berkembang: string;
  cakap: string;
  mahir: string;
}

export interface StructuredRppDocumentClient {
  judulRpp: string;
  format: 'rpm_deep_learning' | 'rpp_ringkas';
  pedagogicalStyle?: 'gasing_bbl_dl' | 'ppa_standard';
  pedagogicalModelId?:
    | 'pbl'
    | 'pjbl'
    | 'discovery'
    | 'praktikum'
    | 'kolaboratif'
    | 'ctl_stem'
    | 'game_based'
    | 'genre_based';
  pedagogicalInnovation?: RppPedagogicalInnovation;
  phaseCalibration?: RppPhaseCalibrationClient;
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
    modelPembelajaranLabel: string;
  };
  identifikasi: {
    kesiapanMurid: string;
    asesmenAwal: string;
    tindakLanjutSiap: string;
    tindakLanjutBelumSiap: string;
    karakteristikMateri: string;
    dimensiProfilLulusan: string[];
  };
  desainPembelajaran: {
    capaianPembelajaran: string;
    tujuanPembelajaran: string[];
    pemahamanBermakna: string;
    pertanyaanPemantik: string[];
    praktikPedagogis: string;
    kemitraanPembelajaran: string;
    lingkunganPembelajaran: string;
    pemanfaatanDigital: string;
  };
  pengalamanBelajar: RppStageItemClient[];
  pertemuanSesi?: RppMeetingSessionClient[];
  diferensiasi: {
    perluBimbingan: string;
    cukup: string;
    mahir: string;
  };
  observasiFormatif?: RppObservasiFormatifRowClient[];
  asesmen: {
    assessmentAsLearning: string;
    assessmentForLearning: string;
    assessmentOfLearning: string;
    contohSoalAtauTugas: string[];
    rubrikKktp: RppKktpRowClient[];
  };
  remedialPengayaan: {
    remedial: string;
    pengayaan: string;
  };
  validationChecklist?: RppValidationCheckItemClient[];
  referensiRegulasi: string[];
}

interface StructuredRppDocumentModalProps {
  rpp: StructuredRppDocumentClient;
  letterhead: SchoolLetterheadInfo;
  modelUsed?: string;
  savingArchive?: boolean;
  generatingSyncedLkpd?: boolean;
  onGenerateSyncedLkpd?: (rpp: StructuredRppDocumentClient) => void;
  onOpenHybridLkpd?: (rpp: StructuredRppDocumentClient) => void;
  onChange: (updated: StructuredRppDocumentClient) => void;
  onAttachOfficialHtml: (htmlString: string, rpp: StructuredRppDocumentClient) => void | Promise<void>;
  onClose: () => void;
}

function formatDateIdLong(d = new Date()): string {
  return d.toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });
}

export const StructuredRppDocumentModal: React.FC<StructuredRppDocumentModalProps> = ({
  rpp,
  letterhead,
  modelUsed,
  savingArchive = false,
  generatingSyncedLkpd = false,
  onGenerateSyncedLkpd,
  onOpenHybridLkpd,
  onChange,
  onAttachOfficialHtml,
  onClose,
}) => {
  const [mode, setMode] = useState<'preview' | 'edit'>('preview');
  const [paperSize, setPaperSize] = useState<'A4' | 'F4'>('A4');
  const docContainerRef = useRef<HTMLDivElement | null>(null);

  const hasMultiMeeting =
    Array.isArray(rpp.pertemuanSesi) && rpp.pertemuanSesi.length >= 2;
  const totalMenitAktual = hasMultiMeeting
    ? rpp.pertemuanSesi!.reduce(
        (sum, s) =>
          sum +
          (s.langkahPembelajaran || []).reduce(
            (stSum, st) => stSum + Math.max(0, Number(st.durasiMenit || 0)),
            0
          ),
        0
      )
    : (rpp.pengalamanBelajar || []).reduce(
        (sum, st) => sum + Math.max(0, Number(st.durasiMenit || 0)),
        0
      );
  const pertemuanLabel =
    rpp.identitas.pertemuanAkhir && rpp.identitas.pertemuanAkhir > rpp.identitas.pertemuanKe
      ? `Ke-${rpp.identitas.pertemuanKe} s.d. ${rpp.identitas.pertemuanAkhir} (${
          rpp.identitas.jumlahPertemuan ||
          rpp.identitas.pertemuanAkhir - rpp.identitas.pertemuanKe + 1
        } Pertemuan)`
      : `Ke-${rpp.identitas.pertemuanKe}`;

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
  <title>${rpp.judulRpp}</title>
  ${styles}
  <style>
    @page { size: ${pageRule}; margin: 14mm 15mm; }
    body { background: #ffffff !important; color: #0f172a; margin: 0; padding: 0; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    .rpp-print-root { max-width: 100% !important; box-shadow: none !important; border: none !important; padding: 0 !important; margin: 0 !important; }
    table { page-break-inside: auto; }
    tr { page-break-inside: avoid; break-inside: avoid; }
    .avoid-break { page-break-inside: avoid; break-inside: avoid; }
  </style>
</head>
<body>
  <div class="rpp-print-root">${innerHtml}</div>
</body>
</html>`;
  };

  const handlePrintPdf = () => {
    if (mode !== 'preview') {
      setMode('preview');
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

  const handleAttach = () => {
    if (mode !== 'preview') {
      setMode('preview');
      window.setTimeout(() => {
        const html = buildStandalonePrintableHtml(paperSize);
        onAttachOfficialHtml(html, rpp);
      }, 120);
      return;
    }
    const html = buildStandalonePrintableHtml(paperSize);
    onAttachOfficialHtml(html, rpp);
  };

  const effectivePrincipal =
    letterhead.principalName || rpp.identitas.kepalaSekolah || 'Kepala Sekolah';

  const isGasingStyle = rpp.pedagogicalStyle === 'gasing_bbl_dl';
  const FRIENDLY_RPP_SYNC_LABEL: Record<RppSyncIdClient, string> = {
    STAGE_1_GATE: 'Sinkron LKPD: Bagian A',
    STAGE_2_CONCRETE: 'Sinkron LKPD: Bagian B',
    STAGE_3_ABSTRACT: 'Sinkron LKPD: Bagian C',
    STAGE_4_REFLEX: 'Sinkron LKPD: Bagian D',
    STAGE_5_TRANSFER: 'Sinkron LKPD: Bagian E',
  };
  const FRIENDLY_OBS_LABEL: Record<RppObservasiFormatifRowClient['stageId'], string> = {
    STAGE_1_GATE: 'Bagian A (Pemanasan Cepat)',
    STAGE_2_CONCRETE: 'Bagian B (Eksplorasi Konkret)',
    STAGE_3_ABSTRACT: 'Bagian C (Temukan Polanya)',
    STAGE_4_REFLEX: 'Bagian D (Tantangan 60 Detik)',
  };

  return (
    <div
      className="fixed inset-0 z-[75] bg-slate-950/75 backdrop-blur-[1px] flex flex-col"
      onClick={onClose}
    >
      {/* Top Action Bar */}
      <div
        className="px-4 py-3 bg-slate-900 text-white border-b border-white/10 flex flex-wrap items-center justify-between gap-3 shrink-0"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2">
          <div className="inline-flex bg-slate-800 rounded-lg p-0.5 border border-white/10">
            <button
              type="button"
              onClick={() => setMode('preview')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 ${
                mode === 'preview' ? 'bg-indigo-600 text-white' : 'text-slate-300 hover:text-white'
              }`}
            >
              <Eye className="w-3.5 h-3.5" /> Pratinjau Resmi
            </button>
            <button
              type="button"
              onClick={() => setMode('edit')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 ${
                mode === 'edit' ? 'bg-indigo-600 text-white' : 'text-slate-300 hover:text-white'
              }`}
            >
              <Edit3 className="w-3.5 h-3.5" /> Edit Bagian
            </button>
          </div>
          <span className="hidden md:inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 text-[11px] font-semibold">
            <Clock className="w-3 h-3" /> {totalMenitAktual} Menit ({rpp.identitas.jpCount} JP)
          </span>
          {modelUsed && (
            <span className="hidden lg:inline-flex items-center gap-1 text-[11px] text-slate-400">
              <ShieldCheck className="w-3.5 h-3.5 text-indigo-400" />
              PPA 2025 + BSKAP 046 • {modelUsed}
            </span>
          )}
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
              F4 (Folio)
            </button>
          </div>

          <button
            type="button"
            onClick={handlePrintPdf}
            className="px-3.5 py-1.5 rounded-lg bg-slate-700 hover:bg-slate-600 text-white text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <Printer className="w-3.5 h-3.5" /> Cetak / PDF ({paperSize})
          </button>

          <button
            type="button"
            disabled={savingArchive}
            onClick={handleAttach}
            className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-bold inline-flex items-center gap-1.5"
          >
            <Upload className="w-3.5 h-3.5" />
            {savingArchive ? 'Menyimpan Arsip RPP...' : 'Simpan ke Arsip RPP'}
          </button>

          {onGenerateSyncedLkpd && (
            <button
              type="button"
              disabled={generatingSyncedLkpd}
              onClick={() => onGenerateSyncedLkpd(rpp)}
              className="px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-xs font-bold inline-flex items-center gap-1.5"
              title="Susun LKPD versi siswa + kunci guru yang tersinkron 1-to-1 dengan Bagian A..E RPP ini"
            >
              <Sparkles className="w-3.5 h-3.5" />
              {generatingSyncedLkpd ? 'Menyusun LKPD Sinkron...' : 'Buat LKPD Tersinkron'}
            </button>
          )}

          {onOpenHybridLkpd && (
            <button
              type="button"
              onClick={() => onOpenHybridLkpd(rpp)}
              className="px-3 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold inline-flex items-center gap-1.5"
              title="Salin prompt LKPD standar sekolah untuk dijalankan di Gemini akun belajar.id (Rp 0 kuota API sekolah)"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              LKPD via belajar.id
            </button>
          )}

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

      {/* Main Content Stage */}
      <div
        className="flex-1 overflow-y-auto p-4 sm:p-6 bg-slate-200/90"
        onClick={(e) => e.stopPropagation()}
      >
        {mode === 'edit' ? (
          <div className="max-w-4xl mx-auto bg-white rounded-2xl shadow-lg border border-slate-200 p-6 space-y-5 text-xs">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-sm font-bold text-slate-900">Edit Cepat Komponen RPP Pembelajaran Mendalam</h3>
              <button
                type="button"
                onClick={() => setMode('preview')}
                className="px-3 py-1.5 rounded-lg bg-indigo-600 text-white font-semibold"
              >
                Lihat Pratinjau Resmi
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="md:col-span-2">
                <label className="font-semibold text-slate-700 block mb-1">Judul RPP / Perencanaan Pembelajaran</label>
                <input
                  type="text"
                  value={rpp.judulRpp}
                  onChange={(e) => onChange({ ...rpp, judulRpp: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Asesmen Awal (Diagnostik)</label>
                <textarea
                  rows={2}
                  value={rpp.identifikasi.asesmenAwal}
                  onChange={(e) =>
                    onChange({
                      ...rpp,
                      identifikasi: { ...rpp.identifikasi, asesmenAwal: e.target.value },
                    })
                  }
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Pemahaman Bermakna</label>
                <textarea
                  rows={2}
                  value={rpp.desainPembelajaran.pemahamanBermakna}
                  onChange={(e) =>
                    onChange({
                      ...rpp,
                      desainPembelajaran: { ...rpp.desainPembelajaran, pemahamanBermakna: e.target.value },
                    })
                  }
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
              <div className="md:col-span-2">
                <label className="font-semibold text-slate-700 block mb-1">
                  Tujuan Pembelajaran (1 baris = 1 TP)
                </label>
                <textarea
                  rows={3}
                  value={rpp.desainPembelajaran.tujuanPembelajaran.join('\n')}
                  onChange={(e) =>
                    onChange({
                      ...rpp,
                      desainPembelajaran: {
                        ...rpp.desainPembelajaran,
                        tujuanPembelajaran: e.target.value.split('\n').filter((x) => x.trim()),
                      },
                    })
                  }
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
            </div>

            <div className="space-y-3">
              <p className="font-bold text-slate-800">Langkah Pengalaman Belajar &amp; Alokasi Menit (Total: {totalMenitAktual} menit)</p>
              {rpp.pengalamanBelajar.map((st, idx) => (
                <div key={st.tahap} className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-indigo-900">
                      {idx + 1}. {st.tahap} ({st.prinsip.join(', ')})
                    </span>
                    <label className="flex items-center gap-1.5 font-semibold text-slate-700">
                      Menit:
                      <input
                        type="number"
                        min={5}
                        max={180}
                        value={st.durasiMenit}
                        onChange={(e) => {
                          const nextStages = rpp.pengalamanBelajar.map((s, sIdx) =>
                            sIdx === idx ? { ...s, durasiMenit: Math.max(5, Number(e.target.value) || 5) } : s
                          );
                          onChange({ ...rpp, pengalamanBelajar: nextStages });
                        }}
                        className="w-16 px-2 py-1 border border-slate-300 rounded bg-white text-center"
                      />
                    </label>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                    <div>
                      <label className="text-[11px] font-semibold text-slate-600">Aktivitas Guru (per baris)</label>
                      <textarea
                        rows={2}
                        value={st.aktivitasGuru.join('\n')}
                        onChange={(e) => {
                          const nextStages = rpp.pengalamanBelajar.map((s, sIdx) =>
                            sIdx === idx ? { ...s, aktivitasGuru: e.target.value.split('\n') } : s
                          );
                          onChange({ ...rpp, pengalamanBelajar: nextStages });
                        }}
                        className="w-full mt-0.5 px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] font-semibold text-slate-600">Aktivitas Murid (per baris)</label>
                      <textarea
                        rows={2}
                        value={st.aktivitasMurid.join('\n')}
                        onChange={(e) => {
                          const nextStages = rpp.pengalamanBelajar.map((s, sIdx) =>
                            sIdx === idx ? { ...s, aktivitasMurid: e.target.value.split('\n') } : s
                          );
                          onChange({ ...rpp, pengalamanBelajar: nextStages });
                        }}
                        className="w-full mt-0.5 px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Contoh Soal / Tugas Asesmen (per baris, mendukung $...$ &amp; \ce{'{...}'})</label>
                <textarea
                  rows={3}
                  value={rpp.asesmen.contohSoalAtauTugas.join('\n')}
                  onChange={(e) =>
                    onChange({
                      ...rpp,
                      asesmen: {
                        ...rpp.asesmen,
                        contohSoalAtauTugas: e.target.value.split('\n').filter((x) => x.trim()),
                      },
                    })
                  }
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
              <div className="space-y-2">
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Remedial</label>
                  <input
                    type="text"
                    value={rpp.remedialPengayaan.remedial}
                    onChange={(e) =>
                      onChange({
                        ...rpp,
                        remedialPengayaan: { ...rpp.remedialPengayaan, remedial: e.target.value },
                      })
                    }
                    className="w-full px-3 py-1.5 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Pengayaan</label>
                  <input
                    type="text"
                    value={rpp.remedialPengayaan.pengayaan}
                    onChange={(e) =>
                      onChange({
                        ...rpp,
                        remedialPengayaan: { ...rpp.remedialPengayaan, pengayaan: e.target.value },
                      })
                    }
                    className="w-full px-3 py-1.5 border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
            </div>
          </div>
        ) : (
          /* OFFICIAL CORPORATE PRINTABLE DOCUMENT */
          <div
            ref={docContainerRef}
            className={`mx-auto bg-white shadow-xl border border-slate-300 text-slate-900 p-7 sm:p-10 space-y-5 ${
              paperSize === 'F4' ? 'max-w-[820px]' : 'max-w-[794px]'
            }`}
          >
            <OfficialSchoolLetterhead letterhead={letterhead} />

            {/* Document Title */}
            <div className="text-center border-b border-slate-200 pb-3">
              <p className="text-[11px] font-bold uppercase tracking-widest text-indigo-800">
                {rpp.format === 'rpp_ringkas'
                  ? 'RENCANA PELAKSANAAN PEMBELAJARAN (RPP RINGKAS)'
                  : 'PERENCANAAN PEMBELAJARAN MENDALAM (DEEP LEARNING / MODUL AJAR)'}
              </p>
              <h1 className="text-base sm:text-lg font-extrabold text-slate-900 mt-1">
                {rpp.judulRpp}
              </h1>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Berbasis Permendikdasmen No. 13/2025 • BSKAP No. 046/H/KR/2025 • PPA Revisi Juli 2025
              </p>
            </div>

            {/* Identity Metadata Grid */}
            <table className="w-full text-xs border-collapse border border-slate-300">
              <tbody>
                <tr>
                  <td className="border border-slate-300 bg-slate-50 px-2.5 py-1.5 font-semibold w-[20%]">Satuan Pendidikan</td>
                  <td className="border border-slate-300 px-2.5 py-1.5 w-[30%]">{letterhead.schoolName || rpp.identitas.satuanPendidikan}</td>
                  <td className="border border-slate-300 bg-slate-50 px-2.5 py-1.5 font-semibold w-[20%]">Kelas / Fase</td>
                  <td className="border border-slate-300 px-2.5 py-1.5 w-[30%]">{rpp.identitas.kelas} / Fase {rpp.identitas.fase}</td>
                </tr>
                <tr>
                  <td className="border border-slate-300 bg-slate-50 px-2.5 py-1.5 font-semibold">Mata Pelajaran</td>
                  <td className="border border-slate-300 px-2.5 py-1.5 font-bold">{rpp.identitas.mataPelajaran}</td>
                  <td className="border border-slate-300 bg-slate-50 px-2.5 py-1.5 font-semibold">Semester / TA</td>
                  <td className="border border-slate-300 px-2.5 py-1.5">{rpp.identitas.semester} / {rpp.identitas.tahunPelajaran}</td>
                </tr>
                <tr>
                  <td className="border border-slate-300 bg-slate-50 px-2.5 py-1.5 font-semibold">Guru Pengampu</td>
                  <td className="border border-slate-300 px-2.5 py-1.5">{rpp.identitas.namaGuru}</td>
                  <td className="border border-slate-300 bg-slate-50 px-2.5 py-1.5 font-semibold">Pertemuan / Alokasi</td>
                  <td className="border border-slate-300 px-2.5 py-1.5">{pertemuanLabel} • {rpp.identitas.jpCount} JP ({totalMenitAktual} menit)</td>
                </tr>
                <tr>
                  <td className="border border-slate-300 bg-slate-50 px-2.5 py-1.5 font-semibold">Model Pembelajaran</td>
                  <td className="border border-slate-300 px-2.5 py-1.5" colSpan={3}>
                    {String(rpp.identitas.modelPembelajaranLabel || '').replace(
                      /^GASING\s*[×x]\s*BBL\s*[×x]\s*Deep Learning\s*[•\-–]\s*/i,
                      ''
                    )}
                  </td>
                </tr>
                {rpp.pedagogicalInnovation && rpp.pedagogicalInnovation.mode !== 'none' && (
                  <tr>
                    <td className="border border-slate-300 bg-indigo-50/70 px-2.5 py-1.5 font-semibold text-indigo-950 align-top">
                      Desain Inovasi Guru
                    </td>
                    <td className="border border-slate-300 px-2.5 py-1.5 bg-indigo-50/30" colSpan={3}>
                      <div className="font-semibold text-indigo-950">
                        {rpp.pedagogicalInnovation.mode === 'standalone'
                          ? `Model Mandiri: ${rpp.pedagogicalInnovation.name}`
                          : `Injeksi ke Model Utama: ${rpp.pedagogicalInnovation.name} (${RPP_INNOVATION_TARGET_STAGE_LABELS[rpp.pedagogicalInnovation.targetStage || 'ALL']})`}
                      </div>
                      <div className="text-[11px] text-slate-700 whitespace-pre-line mt-1 leading-relaxed">
                        {rpp.pedagogicalInnovation.designSteps}
                      </div>
                      {rpp.pedagogicalInnovation.mediaOrOutput && (
                        <div className="text-[11px] text-slate-600 mt-1">
                          <strong>Media / Produk Inovasi:</strong> {rpp.pedagogicalInnovation.mediaOrOutput}
                        </div>
                      )}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>

            {/* BLOK 1: IDENTIFIKASI */}
            <section className="space-y-2 avoid-break">
              <h2 className="text-xs font-extrabold uppercase tracking-wide bg-[#1e3a5f] text-white px-3 py-1.5 rounded-t">
                1. Identifikasi (Kesiapan Murid, Materi &amp; Dimensi Profil Lulusan)
              </h2>
              <div className="border border-slate-300 rounded-b p-3 text-xs space-y-2 leading-relaxed">
                <p><strong>Kesiapan Murid:</strong> <ScienceRichText text={rpp.identifikasi.kesiapanMurid} className="inline" /></p>
                <p><strong>Asesmen Awal (Diagnostik):</strong> <ScienceRichText text={rpp.identifikasi.asesmenAwal} className="inline" /></p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-0.5">
                  <div className="p-2 rounded bg-emerald-50/70 border border-emerald-200">
                    <span className="font-bold text-emerald-900 block">Tindak Lanjut (Sudah Siap &gt;60%):</span>
                    <ScienceRichText text={rpp.identifikasi.tindakLanjutSiap} className="text-slate-700" />
                  </div>
                  <div className="p-2 rounded bg-amber-50/70 border border-amber-200">
                    <span className="font-bold text-amber-900 block">Tindak Lanjut (Belum Siap ≤60%):</span>
                    <ScienceRichText text={rpp.identifikasi.tindakLanjutBelumSiap} className="text-slate-700" />
                  </div>
                </div>
                <p><strong>Karakteristik Materi:</strong> <ScienceRichText text={rpp.identifikasi.karakteristikMateri} className="inline" /></p>
                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                  <span className="font-bold text-slate-800 mr-1">Dimensi Profil Lulusan (Permendikdasmen 10 &amp; 13/2025):</span>
                  {rpp.identifikasi.dimensiProfilLulusan.map((d, i) => (
                    <span
                      key={i}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-indigo-50 border border-indigo-200 text-indigo-900 text-[11px] font-semibold"
                    >
                      <CheckCircle2 className="w-3 h-3 text-indigo-600" /> {d}
                    </span>
                  ))}
                </div>
              </div>
            </section>

            {/* BLOK 2: DESAIN PEMBELAJARAN */}
            <section className="space-y-2 avoid-break">
              <h2 className="text-xs font-extrabold uppercase tracking-wide bg-[#1e3a5f] text-white px-3 py-1.5 rounded-t">
                2. Desain Pembelajaran (Backward Design &amp; Kerangka Pembelajaran)
              </h2>
              <div className="border border-slate-300 rounded-b p-3 text-xs space-y-2.5 leading-relaxed">
                <div className="p-2.5 rounded bg-slate-50 border border-slate-200">
                  <strong className="block text-slate-800 mb-0.5">Capaian Pembelajaran (BSKAP No. 046/H/KR/2025 — Fase {rpp.identitas.fase}):</strong>
                  <p className="text-slate-700 whitespace-pre-line">{rpp.desainPembelajaran.capaianPembelajaran}</p>
                </div>
                <div>
                  <strong className="block text-slate-800 mb-1">Tujuan Pembelajaran (TP):</strong>
                  <ol className="list-decimal pl-5 space-y-1">
                    {rpp.desainPembelajaran.tujuanPembelajaran.map((tp, idx) => (
                      <li key={idx}><ScienceRichText text={tp} /></li>
                    ))}
                  </ol>
                </div>
                <p><strong>Pemahaman Bermakna:</strong> <ScienceRichText text={rpp.desainPembelajaran.pemahamanBermakna} className="inline" /></p>
                <div>
                  <strong className="block text-slate-800 mb-0.5">Pertanyaan Pemantik:</strong>
                  <ul className="list-disc pl-5 space-y-0.5">
                    {rpp.desainPembelajaran.pertanyaanPemantik.map((q, idx) => (
                      <li key={idx}><ScienceRichText text={q} /></li>
                    ))}
                  </ul>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                  <div className="p-2 rounded border border-slate-200">
                    <strong className="text-slate-800 block">Praktik Pedagogis:</strong>
                    <ScienceRichText text={rpp.desainPembelajaran.praktikPedagogis} />
                  </div>
                  <div className="p-2 rounded border border-slate-200">
                    <strong className="text-slate-800 block">Kemitraan Pembelajaran:</strong>
                    <ScienceRichText text={rpp.desainPembelajaran.kemitraanPembelajaran} />
                  </div>
                  <div className="p-2 rounded border border-slate-200">
                    <strong className="text-slate-800 block">Lingkungan Pembelajaran:</strong>
                    <ScienceRichText text={rpp.desainPembelajaran.lingkunganPembelajaran} />
                  </div>
                  <div className="p-2 rounded border border-slate-200">
                    <strong className="text-slate-800 block">Pemanfaatan Digital:</strong>
                    <ScienceRichText text={rpp.desainPembelajaran.pemanfaatanDigital} />
                  </div>
                </div>
              </div>
            </section>

            {/* BLOK 3: PENGALAMAN BELAJAR */}
            <section className="space-y-2.5">
              <h2 className="text-xs font-extrabold uppercase tracking-wide bg-[#1e3a5f] text-white px-3 py-1.5 rounded-t">
                3. Pengalaman Belajar (Memahami → Mengaplikasi → Merefleksi)
              </h2>

              {hasMultiMeeting ? (
                <div className="space-y-3">
                  {rpp.pertemuanSesi!.map((sesi) => {
                    const sesiMenit = (sesi.langkahPembelajaran || []).reduce(
                      (acc, st) => acc + Math.max(0, Number(st.durasiMenit || 0)),
                      0
                    );
                    return (
                      <div key={sesi.pertemuanKe} className="border border-slate-300 rounded-lg overflow-hidden">
                        <div className="bg-slate-100 border-b border-slate-300 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                          <div>
                            <div className="font-extrabold text-slate-900">{sesi.judulSesi}</div>
                            <div className="text-[11px] text-slate-700 mt-0.5">
                              <strong>Fokus Kedalaman:</strong>{' '}
                              <ScienceRichText text={sesi.fokusKedalaman} className="inline" />
                            </div>
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                            <span className="px-2 py-0.5 rounded bg-indigo-900 text-white font-bold">
                              {sesi.bagianSinkronLkpd}
                            </span>
                            <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-900 border border-emerald-200 font-semibold">
                              SOLO: {sesi.targetSolo}
                            </span>
                            <span className="px-2 py-0.5 rounded bg-white text-slate-800 border border-slate-300 font-bold">
                              {sesiMenit} menit
                            </span>
                          </div>
                        </div>
                        <table className="w-full text-xs border-collapse">
                          <thead>
                            <tr className="bg-slate-50 text-slate-800">
                              <th className="border-r border-b border-slate-300 px-2.5 py-1.5 text-left w-[18%]">Tahap &amp; Waktu</th>
                              <th className="border-r border-b border-slate-300 px-2.5 py-1.5 text-left w-[41%]">Aktivitas Pendidik</th>
                              <th className="border-b border-slate-300 px-2.5 py-1.5 text-left w-[41%]">Aktivitas Murid</th>
                            </tr>
                          </thead>
                          <tbody>
                            {(sesi.langkahPembelajaran || []).map((step, sIdx) => (
                              <tr key={sIdx} className="align-top border-b last:border-b-0 border-slate-200">
                                <td className="border-r border-slate-300 px-2.5 py-2 bg-slate-50/50">
                                  <div className="font-bold text-slate-900">{step.tahap}</div>
                                  <div className="text-[11px] font-bold text-indigo-700 mt-0.5">{step.durasiMenit} menit</div>
                                </td>
                                <td className="border-r border-slate-300 px-2.5 py-2">
                                  <ul className="list-disc pl-4 space-y-1 leading-relaxed">
                                    {step.aktivitasGuru.map((a, aIdx) => (
                                      <li key={aIdx}><ScienceRichText text={a} /></li>
                                    ))}
                                  </ul>
                                </td>
                                <td className="px-2.5 py-2">
                                  <ul className="list-disc pl-4 space-y-1 leading-relaxed">
                                    {step.aktivitasMurid.map((a, aIdx) => (
                                      <li key={aIdx}><ScienceRichText text={a} /></li>
                                    ))}
                                  </ul>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    );
                  })}
                  <div className="px-3 py-1.5 bg-slate-100 border border-slate-300 rounded text-xs font-bold text-slate-900">
                    Total Alokasi Waktu Modul Ajar: {totalMenitAktual} menit ({rpp.identitas.jpCount} JP • {rpp.pertemuanSesi!.length} Pertemuan)
                  </div>
                </div>
              ) : (
                <table className="w-full text-xs border-collapse border border-slate-300">
                  <thead>
                    <tr className="bg-slate-100 text-slate-900">
                      <th className="border border-slate-300 px-2.5 py-2 text-left w-[22%]">Tahap, Prinsip &amp; Waktu</th>
                      <th className="border border-slate-300 px-2.5 py-2 text-left w-[39%]">Aktivitas Pendidik</th>
                      <th className="border border-slate-300 px-2.5 py-2 text-left w-[39%]">Aktivitas Murid</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rpp.pengalamanBelajar.map((st, idx) => (
                      <tr key={idx} className="align-top">
                        <td className="border border-slate-300 px-2.5 py-2 bg-slate-50/60">
                          {(st.syncLabel || (isGasingStyle && st.syncId)) && (
                            <div className="mb-1">
                              <span className="inline-block text-[10px] font-bold px-1.5 py-0.5 rounded bg-indigo-900 text-white">
                                {st.syncLabel || (st.syncId ? FRIENDLY_RPP_SYNC_LABEL[st.syncId] : '')}
                              </span>
                            </div>
                          )}
                          <div className="font-bold text-slate-900">{st.tahap}</div>
                          {st.namaFaseGasing && (
                            <div className="text-[10px] font-semibold text-slate-700 mt-0.5 leading-snug">
                              {st.namaFaseGasing}
                            </div>
                          )}
                          <div className="text-[11px] font-bold text-indigo-700 mt-0.5">{st.durasiMenit} menit</div>
                          {st.aturanPenilaian && (
                            <div className="text-[10px] text-slate-600 mt-0.5 italic">
                              {st.aturanPenilaian}
                            </div>
                          )}
                          <div className="flex flex-wrap gap-1 mt-1">
                            {st.prinsip.map((pr, pIdx) => (
                              <span key={pIdx} className="text-[10px] px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-800 border border-indigo-200 font-medium">
                                {pr}
                              </span>
                            ))}
                          </div>
                          {st.levelSolo && st.levelSolo !== '-' && (
                            <div className="mt-1 text-[10px] font-semibold text-emerald-800">
                              SOLO: {st.levelSolo}
                            </div>
                          )}
                        </td>
                        <td className="border border-slate-300 px-2.5 py-2">
                          <ul className="list-disc pl-4 space-y-1 leading-relaxed">
                            {st.aktivitasGuru.map((a, aIdx) => (
                              <li key={aIdx}><ScienceRichText text={a} /></li>
                            ))}
                          </ul>
                        </td>
                        <td className="border border-slate-300 px-2.5 py-2">
                          <ul className="list-disc pl-4 space-y-1 leading-relaxed">
                            {st.aktivitasMurid.map((a, aIdx) => (
                              <li key={aIdx}><ScienceRichText text={a} /></li>
                            ))}
                          </ul>
                        </td>
                      </tr>
                    ))}
                    <tr className="bg-slate-100 font-bold">
                      <td className="border border-slate-300 px-2.5 py-1.5" colSpan={3}>
                        Total Alokasi Waktu: {totalMenitAktual} menit ({rpp.identitas.jpCount} JP)
                      </td>
                    </tr>
                  </tbody>
                </table>
              )}

              {/* Diferensiasi */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1 avoid-break text-xs">
                <div className="p-2.5 rounded border border-amber-200 bg-amber-50/40">
                  <strong className="text-amber-900 block mb-0.5">
                    {isGasingStyle ? 'Diferensiasi — Perlu Bimbingan (Kotak Bantuan)' : 'Diferensiasi — Perlu Bimbingan'}
                  </strong>
                  <p className="text-slate-700 leading-relaxed"><ScienceRichText text={rpp.diferensiasi.perluBimbingan} /></p>
                </div>
                <div className="p-2.5 rounded border border-blue-200 bg-blue-50/40">
                  <strong className="text-blue-900 block mb-0.5">Diferensiasi — Cukup</strong>
                  <p className="text-slate-700 leading-relaxed"><ScienceRichText text={rpp.diferensiasi.cukup} /></p>
                </div>
                <div className="p-2.5 rounded border border-emerald-200 bg-emerald-50/40">
                  <strong className="text-emerald-900 block mb-0.5">
                    {isGasingStyle ? 'Diferensiasi — Mahir (Konsultan & Level Bos)' : 'Diferensiasi — Mahir'}
                  </strong>
                  <p className="text-slate-700 leading-relaxed"><ScienceRichText text={rpp.diferensiasi.mahir} /></p>
                </div>
              </div>
            </section>

            {/* BLOK 4: ASESMEN PEMBELAJARAN & RUBRIK KKTP */}
            <section className="space-y-2">
              <h2 className="text-xs font-extrabold uppercase tracking-wide bg-[#1e3a5f] text-white px-3 py-1.5 rounded-t">
                4. Asesmen Pembelajaran &amp; Rubrik KKTP (PPA Revisi 2025)
              </h2>
              <div className="border border-slate-300 rounded-b p-3 text-xs space-y-3 leading-relaxed">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <div className="p-2 rounded bg-slate-50 border border-slate-200">
                    <strong className="block text-slate-800">Assessment as Learning</strong>
                    <ScienceRichText text={rpp.asesmen.assessmentAsLearning} />
                  </div>
                  <div className="p-2 rounded bg-slate-50 border border-slate-200">
                    <strong className="block text-slate-800">Assessment for Learning</strong>
                    <ScienceRichText text={rpp.asesmen.assessmentForLearning} />
                  </div>
                  <div className="p-2 rounded bg-slate-50 border border-slate-200">
                    <strong className="block text-slate-800">Assessment of Learning</strong>
                    <ScienceRichText text={rpp.asesmen.assessmentOfLearning} />
                  </div>
                </div>

                {rpp.asesmen.contohSoalAtauTugas.length > 0 && (
                  <div className="avoid-break">
                    <strong className="block text-slate-800 mb-1">Instrumen / Contoh Butir Tugas Autentik:</strong>
                    <ol className="list-decimal pl-5 space-y-1.5">
                      {rpp.asesmen.contohSoalAtauTugas.map((q, idx) => (
                        <li key={idx}><ScienceRichText text={q} /></li>
                      ))}
                    </ol>
                  </div>
                )}

                {rpp.observasiFormatif && rpp.observasiFormatif.length > 0 && (
                  <div className="avoid-break">
                    <strong className="block text-slate-800 mb-1">
                      Checklist Observasi Formatif Cepat (Bagian A s.d. Bagian D — Non-Grading / Tanpa Skor Rapor):
                    </strong>
                    <table className="w-full text-[11px] border-collapse border border-slate-300">
                      <thead>
                        <tr className="bg-slate-100">
                          <th className="border border-slate-300 px-2 py-1.5 text-left w-[18%]">Tahap / Bagian</th>
                          <th className="border border-slate-300 px-2 py-1.5 text-left w-[22%]">Indikator Proses Berpikir</th>
                          <th className="border border-slate-300 px-2 py-1.5 text-left w-[20%]">Belum Muncul</th>
                          <th className="border border-slate-300 px-2 py-1.5 text-left w-[20%]">Mulai Muncul</th>
                          <th className="border border-slate-300 px-2 py-1.5 text-left w-[20%] bg-emerald-50 text-emerald-900">Konsisten</th>
                        </tr>
                      </thead>
                      <tbody>
                        {rpp.observasiFormatif.map((row, idx) => (
                          <tr key={idx} className="align-top">
                            <td className="border border-slate-300 px-2 py-1.5 font-semibold text-indigo-900">
                              {row.bagianLabel || FRIENDLY_OBS_LABEL[row.stageId] || row.stageId}
                            </td>
                            <td className="border border-slate-300 px-2 py-1.5 font-semibold"><ScienceRichText text={row.indikator} /></td>
                            <td className="border border-slate-300 px-2 py-1.5"><ScienceRichText text={row.belumMuncul} /></td>
                            <td className="border border-slate-300 px-2 py-1.5"><ScienceRichText text={row.mulaiMuncul} /></td>
                            <td className="border border-slate-300 px-2 py-1.5 bg-emerald-50/30"><ScienceRichText text={row.konsisten} /></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                <div className="avoid-break">
                  <strong className="block text-slate-800 mb-1">
                    {isGasingStyle
                      ? 'Rubrik Sumatif Analitik 4 Level (Khusus Bagian E: Misi Dunia Nyata — Grading):'
                      : 'Rubrik Kriteria Ketercapaian Tujuan Pembelajaran (KKTP — 4 Skala):'}
                  </strong>
                  <table className="w-full text-[11px] border-collapse border border-slate-300">
                    <thead>
                      <tr className="bg-slate-100">
                        <th className="border border-slate-300 px-2 py-1.5 text-left w-[20%]">Aspek Kompetensi</th>
                        <th className="border border-slate-300 px-2 py-1.5 text-left w-[20%]">
                          {isGasingStyle ? '1 - Perlu Bimbingan' : 'Baru Memulai'}
                        </th>
                        <th className="border border-slate-300 px-2 py-1.5 text-left w-[20%]">
                          {isGasingStyle ? '2 - Cukup' : 'Berkembang'}
                        </th>
                        <th className="border border-slate-300 px-2 py-1.5 text-left w-[20%] bg-emerald-50 text-emerald-900">
                          {isGasingStyle ? '3 - Baik (Tuntas)' : 'Cakap (Tuntas)'}
                        </th>
                        <th className="border border-slate-300 px-2 py-1.5 text-left w-[20%] bg-indigo-50 text-indigo-900">
                          {isGasingStyle ? '4 - Sangat Baik' : 'Mahir'}
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {rpp.asesmen.rubrikKktp.map((row, idx) => (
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
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 avoid-break">
                  <div className="p-2 rounded border border-slate-200">
                    <strong className="block text-slate-800">Rencana Remedial:</strong>
                    <ScienceRichText text={rpp.remedialPengayaan.remedial} />
                  </div>
                  <div className="p-2 rounded border border-slate-200">
                    <strong className="block text-slate-800">Rencana Pengayaan:</strong>
                    <ScienceRichText text={rpp.remedialPengayaan.pengayaan} />
                  </div>
                </div>
              </div>
            </section>

            {/* Official Signature Block */}
            <div className="pt-6 grid grid-cols-2 gap-8 text-xs avoid-break">
              <div className="text-center">
                <p>Mengetahui,</p>
                <p>Kepala {letterhead.schoolName || rpp.identitas.satuanPendidikan}</p>
                <div className="h-16" />
                <p className="font-bold underline">{effectivePrincipal}</p>
                {letterhead.principalNip && <p className="text-[11px] text-slate-600">NIP. {letterhead.principalNip}</p>}
              </div>
              <div className="text-center">
                <p>{letterhead.cityName ? `${letterhead.cityName}, ` : ''}{formatDateIdLong()}</p>
                <p>Guru Mata Pelajaran</p>
                <div className="h-16" />
                <p className="font-bold underline">{rpp.identitas.namaGuru}</p>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default StructuredRppDocumentModal;
