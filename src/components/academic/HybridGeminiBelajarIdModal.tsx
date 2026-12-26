import React, { useState } from 'react';
import {
  CheckCircle2,
  ClipboardCopy,
  ExternalLink,
  FileCode2,
  Sparkles,
  X,
  AlertTriangle,
  Loader2,
} from 'lucide-react';

interface HybridGeminiBelajarIdModalProps {
  mode: 'rpp' | 'lkpd';
  titleContext: string;
  promptText: string;
  loadingPrompt?: boolean;
  importing?: boolean;
  errorMessage?: string;
  onImportJson: (rawJsonText: string) => Promise<void> | void;
  onClose: () => void;
}

export const HybridGeminiBelajarIdModal: React.FC<HybridGeminiBelajarIdModalProps> = ({
  mode,
  titleContext,
  promptText,
  loadingPrompt = false,
  importing = false,
  errorMessage = '',
  onImportJson,
  onClose,
}) => {
  const [copied, setCopied] = useState(false);
  const [rawJsonInput, setRawJsonInput] = useState('');
  const [localError, setLocalError] = useState('');

  const docLabel = mode === 'rpp' ? 'RPP / Modul Ajar' : 'LKPD Tersinkron (SVG & Tabel)';

  const handleCopyPrompt = async () => {
    if (!promptText) return;
    try {
      await navigator.clipboard.writeText(promptText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2600);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = promptText;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2600);
    }
  };

  const handleSubmit = async () => {
    setLocalError('');
    if (!rawJsonInput.trim()) {
      setLocalError('Tempel terlebih dahulu seluruh jawaban JSON dari Gemini belajar.id pada kotak di atas.');
      return;
    }
    await onImportJson(rawJsonInput);
  };

  const activeError = localError || errorMessage;

  return (
    <div
      className="fixed inset-0 z-[85] bg-slate-950/75 backdrop-blur-[1px] flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl max-h-[92vh] bg-white rounded-2xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 bg-gradient-to-r from-emerald-700 to-teal-700 text-white flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="p-2 rounded-xl bg-white/15 shrink-0">
              <Sparkles className="w-5 h-5 text-emerald-100" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-bold truncate">
                Mode Hybrid Gemini belajar.id — {docLabel}
              </h3>
              <p className="text-[11px] sm:text-xs text-emerald-100 truncate">
                {titleContext} • Rp 0 Kuota API Sekolah • Validasi Otomatis KaTeX &amp; SVG
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white shrink-0"
            title="Tutup"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* Step 1 */}
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-emerald-700 text-white text-xs font-bold">
                  1
                </span>
                <h4 className="text-sm font-bold text-emerald-950">
                  Salin Prompt Standar Sekolah &amp; Jalankan di Gemini belajar.id
                </h4>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={loadingPrompt || !promptText}
                  onClick={() => void handleCopyPrompt()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white text-xs font-bold shadow-2xs"
                >
                  {copied ? (
                    <>
                      <CheckCircle2 className="w-3.5 h-3.5" /> Prompt Tersalin!
                    </>
                  ) : (
                    <>
                      <ClipboardCopy className="w-3.5 h-3.5" /> Salin Prompt
                    </>
                  )}
                </button>
                <a
                  href="https://gemini.google.com/app"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white hover:bg-emerald-50 text-emerald-800 border border-emerald-300 text-xs font-bold"
                >
                  <ExternalLink className="w-3.5 h-3.5" /> Buka Gemini (belajar.id)
                </a>
              </div>
            </div>

            <p className="text-xs text-emerald-900/90 leading-relaxed">
              Prompt di bawah sudah membawa <strong>CP Verbatim BSKAP 046/2025</strong>, aturan{' '}
              <strong>PPA Revisi 2025</strong>, <strong>EYD V</strong>, format <strong>MIPA v2.0</strong>,
              dan spesifikasi <strong>Diagram SVG + Tabel Observasi</strong>. Tempel di chat Gemini akun{' '}
              <code>@guru.belajar.id</code> Anda (pilih model penalaran tertinggi), lalu salin seluruh jawaban JSON-nya.
            </p>

            {loadingPrompt ? (
              <div className="flex items-center gap-2 text-xs text-emerald-800 py-4 justify-center bg-white rounded-lg border border-emerald-200">
                <Loader2 className="w-4 h-4 animate-spin" /> Menyiapkan prompt terstandar sekolah...
              </div>
            ) : (
              <textarea
                readOnly
                value={promptText}
                rows={5}
                className="w-full rounded-lg border border-emerald-200 bg-white p-2.5 text-[11px] font-mono text-slate-700 leading-relaxed focus:outline-none"
              />
            )}
          </div>

          {/* Step 2 */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-indigo-700 text-white text-xs font-bold">
                2
              </span>
              <h4 className="text-sm font-bold text-slate-900">
                Tempel Hasil Jawaban JSON dari Gemini di Sini
              </h4>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Boleh langsung tempel seluruh balasan Gemini (termasuk tanda <code>```json ... ```</code>).
              Sistem Portal Sekolah akan otomatis mengekstrak JSON, memperbaiki notasi rumus LaTeX, menyaring
              keamanan SVG, dan merender dokumen resmi siap cetak A4/F4.
            </p>
            <textarea
              value={rawJsonInput}
              onChange={(e) => {
                setRawJsonInput(e.target.value);
                if (localError) setLocalError('');
              }}
              rows={8}
              placeholder={'Tempel (Ctrl+V) hasil JSON dari Gemini belajar.id di sini...\nContoh:\n```json\n{\n  "judulRpp": "...",\n  ...\n}\n```'}
              className="w-full rounded-lg border border-slate-300 bg-white p-3 text-xs font-mono text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500"
            />

            {activeError && (
              <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
                <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                <span>{activeError}</span>
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <span className="text-[11px] text-slate-500 inline-flex items-center gap-1.5">
            <FileCode2 className="w-3.5 h-3.5 text-slate-400" />
            Hasil tetap masuk pratinjau resmi, bisa diedit, dicetak A4/F4, dan diarsipkan.
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold"
            >
              Batal
            </button>
            <button
              type="button"
              disabled={importing || loadingPrompt || !rawJsonInput.trim()}
              onClick={() => void handleSubmit()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-bold shadow-2xs"
            >
              {importing ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" /> Memvalidasi &amp; Merender...
                </>
              ) : (
                <>
                  <Sparkles className="w-3.5 h-3.5" /> Proses &amp; Render Dokumen Resmi
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
