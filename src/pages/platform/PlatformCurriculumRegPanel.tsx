import React, { useState, useEffect, useMemo } from 'react';
import {
  BookOpen,
  Upload,
  FileJson,
  Download,
  RotateCcw,
  Save,
  CheckCircle2,
  AlertCircle,
  Search,
  ChevronDown,
  ChevronUp,
  Plus,
  Trash2,
  History,
  ShieldCheck,
  Loader2,
  FileText,
} from 'lucide-react';
import {
  PlatformRegulationBundle,
  RegulationPhase,
  RegulationSubjectEntry,
  parseBskapPdfTextToCatalog,
  normalizeRawCatalogArray,
} from '../../domains/curriculum/regulationParserUtils';
import { extractFullTextFromPdfFile } from '../../lib/pdfTextExtractor';

interface RegulationVersionSummary {
  versionId: string;
  regulationCode: string;
  regulationTitle: string;
  effectiveYear: string;
  notes?: string;
  subjectCount: number;
  updatedAt: number;
  updatedBy: string;
}

const PHASE_OPTIONS: RegulationPhase[] = ['A', 'B', 'C', 'D', 'E', 'F'];

export default function PlatformCurriculumRegPanel() {
  const [loading, setLoading] = useState(true);
  const [publishing, setPublishing] = useState(false);
  const [rollingBackId, setRollingBackId] = useState<string | null>(null);
  const [extractingPdf, setExtractingPdf] = useState(false);
  const [pdfProgress, setPdfProgress] = useState('');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error' | 'info'; text: string } | null>(null);

  const [activeBundle, setActiveBundle] = useState<PlatformRegulationBundle | null>(null);
  const [versions, setVersions] = useState<RegulationVersionSummary[]>([]);
  const [builtinSummary, setBuiltinSummary] = useState<RegulationVersionSummary | null>(null);

  // Editable draft state
  const [regulationCode, setRegulationCode] = useState('');
  const [regulationTitle, setRegulationTitle] = useState('');
  const [effectiveYear, setEffectiveYear] = useState('');
  const [notes, setNotes] = useState('');
  const [dimensionsText, setDimensionsText] = useState('');
  const [principlesText, setPrinciplesText] = useState('');
  const [modulRulesText, setModulRulesText] = useState('');
  const [raportRulesText, setRaportRulesText] = useState('');
  const [draftCatalog, setDraftCatalog] = useState<RegulationSubjectEntry[]>([]);

  // Catalog browser & manual add
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedKey, setExpandedKey] = useState<string | null>(null);
  const [showAddSubject, setShowAddSubject] = useState(false);
  const [newCode, setNewCode] = useState('');
  const [newSubjectName, setNewSubjectName] = useState('');
  const [newPhase, setNewPhase] = useState<RegulationPhase>('E');
  const [newElementName, setNewElementName] = useState('');
  const [newCpText, setNewCpText] = useState('');

  const hydrateDraftFromBundle = (bundle: PlatformRegulationBundle) => {
    setRegulationCode(bundle.regulationCode || '');
    setRegulationTitle(bundle.regulationTitle || '');
    setEffectiveYear(bundle.effectiveYear || '');
    setNotes(bundle.notes || '');
    setDimensionsText((bundle.graduateProfileDimensions || []).join('\n'));
    setPrinciplesText((bundle.deepLearningPrinciples || []).join('\n'));
    setModulRulesText((bundle.mandatoryModulAjarRules || []).join('\n'));
    setRaportRulesText((bundle.mandatoryRaportRules || []).join('\n'));
    setDraftCatalog(Array.isArray(bundle.catalog) ? bundle.catalog : []);
  };

  const fetchRegulations = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/curriculum-kb/platform/regulations', { credentials: 'include' });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setFeedback({ type: 'error', text: json.error || 'Gagal memuat regulasi kurikulum platform.' });
      } else {
        setActiveBundle(json.active);
        setVersions(Array.isArray(json.versions) ? json.versions : []);
        setBuiltinSummary(json.builtinSummary || null);
        if (json.active) hydrateDraftFromBundle(json.active);
      }
    } catch (err) {
      console.error('Error loading platform curriculum regulations:', err);
      setFeedback({ type: 'error', text: 'Gagal terhubung ke server untuk memuat regulasi kurikulum.' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchRegulations();
  }, []);

  const handleUploadPdf = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.pdf') && file.type !== 'application/pdf') {
      setFeedback({ type: 'error', text: 'File harus berformat PDF.' });
      return;
    }

    setExtractingPdf(true);
    setPdfProgress('Membuka PDF di browser...');
    setFeedback(null);

    try {
      const { text, numPages } = await extractFullTextFromPdfFile(file, (cur, total) => {
        if (cur === 1 || cur === total || cur % 10 === 0) {
          setPdfProgress(`Mengekstrak teks halaman ${cur} / ${total} (diproses di browser, 0% beban cPanel)...`);
        }
      });

      setPdfProgress(`Memparsing struktur Capaian Pembelajaran (${numPages} halaman)...`);
      const parsed = parseBskapPdfTextToCatalog(text);

      if (parsed.detectedRegulationCode) {
        setRegulationCode(parsed.detectedRegulationCode);
      }

      if (parsed.catalog.length > 0) {
        setDraftCatalog(parsed.catalog);
        setFeedback({
          type: 'success',
          text: `Berhasil mengekstrak ${parsed.catalog.length} mata pelajaran dari ${numPages} halaman PDF${
            parsed.detectedRegulationCode ? ` (${parsed.detectedRegulationCode})` : ''
          }. Silakan tinjau katalog di bawah lalu klik "Terbitkan ke Seluruh Sekolah".`,
        });
      } else {
        setFeedback({
          type: 'info',
          text:
            parsed.warnings[0] ||
            `Teks dari ${numPages} halaman PDF terbaca, namun pola judul BSKAP tidak cocok otomatis. Gunakan Import JSON atau tambah mapel manual.`,
        });
      }
    } catch (err: any) {
      console.error('PDF parse error:', err);
      setFeedback({ type: 'error', text: err?.message || 'Gagal mengekstrak PDF di browser.' });
    } finally {
      setExtractingPdf(false);
      setPdfProgress('');
    }
  };

  const handleImportJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setFeedback(null);
    try {
      const rawText = await file.text();
      const parsed = JSON.parse(rawText);

      if (Array.isArray(parsed)) {
        const catalog = normalizeRawCatalogArray(parsed);
        if (catalog.length === 0) {
          setFeedback({ type: 'error', text: 'File JSON array tidak memiliki mata pelajaran CP yang valid.' });
          return;
        }
        setDraftCatalog(catalog);
        setFeedback({
          type: 'success',
          text: `Berhasil memuat ${catalog.length} mata pelajaran dari file JSON katalog. Lengkapi metadata regulasi di bawah lalu klik Terbitkan.`,
        });
      } else if (parsed && typeof parsed === 'object') {
        const catalog = normalizeRawCatalogArray(parsed.catalog || parsed.subjects);
        if (catalog.length === 0) {
          setFeedback({ type: 'error', text: 'File JSON tidak mengandung array "catalog" yang valid.' });
          return;
        }
        if (parsed.regulationCode) setRegulationCode(String(parsed.regulationCode));
        if (parsed.regulationTitle) setRegulationTitle(String(parsed.regulationTitle));
        if (parsed.effectiveYear) setEffectiveYear(String(parsed.effectiveYear));
        if (parsed.notes) setNotes(String(parsed.notes));
        if (Array.isArray(parsed.graduateProfileDimensions)) setDimensionsText(parsed.graduateProfileDimensions.join('\n'));
        if (Array.isArray(parsed.deepLearningPrinciples)) setPrinciplesText(parsed.deepLearningPrinciples.join('\n'));
        if (Array.isArray(parsed.mandatoryModulAjarRules)) setModulRulesText(parsed.mandatoryModulAjarRules.join('\n'));
        if (Array.isArray(parsed.mandatoryRaportRules)) setRaportRulesText(parsed.mandatoryRaportRules.join('\n'));
        setDraftCatalog(catalog);
        setFeedback({
          type: 'success',
          text: `Berhasil memuat paket regulasi "${parsed.regulationCode || file.name}" (${catalog.length} mapel). Tinjau lalu klik Terbitkan.`,
        });
      } else {
        setFeedback({ type: 'error', text: 'Struktur JSON tidak dikenali.' });
      }
    } catch (err: any) {
      setFeedback({ type: 'error', text: `File JSON tidak valid: ${err?.message || 'parse error'}` });
    }
  };

  const handleExportJson = () => {
    const payload = {
      regulationCode,
      regulationTitle,
      effectiveYear,
      notes,
      graduateProfileDimensions: dimensionsText.split('\n').map((s) => s.trim()).filter(Boolean),
      deepLearningPrinciples: principlesText.split('\n').map((s) => s.trim()).filter(Boolean),
      mandatoryModulAjarRules: modulRulesText.split('\n').map((s) => s.trim()).filter(Boolean),
      mandatoryRaportRules: raportRulesText.split('\n').map((s) => s.trim()).filter(Boolean),
      catalog: draftCatalog,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const safeSlug = (regulationCode || 'regulasi-kurikulum').toLowerCase().replace(/[^a-z0-9]+/g, '-');
    a.download = `${safeSlug}-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleAddManualSubject = () => {
    const cleanName = newSubjectName.trim();
    const cleanCp = newCpText.trim();
    if (!cleanName || !cleanCp) {
      setFeedback({ type: 'error', text: 'Nama mata pelajaran dan teks Capaian Pembelajaran wajib diisi.' });
      return;
    }
    const elemName = newElementName.trim() || 'Capaian Pembelajaran';
    const existingIdx = draftCatalog.findIndex(
      (s) => s.subjectName.toLowerCase() === cleanName.toLowerCase()
    );

    if (existingIdx >= 0) {
      const updated = [...draftCatalog];
      const target = { ...updated[existingIdx], phases: { ...updated[existingIdx].phases } };
      const prevPhase = target.phases[newPhase];
      const nextDetails = [
        ...(prevPhase?.elementDetails || []),
        { element: elemName, text: cleanCp },
      ];
      const nextElements = Array.from(new Set(nextDetails.map((d) => d.element)));
      target.phases[newPhase] = {
        elements: nextElements,
        coreScope: nextElements,
        cpSummary: nextDetails.map((d) => `${d.element}: ${d.text}`).join(' '),
        elementDetails: nextDetails,
      };
      updated[existingIdx] = target;
      setDraftCatalog(updated);
    } else {
      const code = newCode.trim() || `CUSTOM-${draftCatalog.length + 1}`;
      const normalized = normalizeRawCatalogArray([
        {
          code,
          subjectName: cleanName,
          phases: {
            [newPhase]: {
              elements: [elemName],
              elementDetails: [{ element: elemName, text: cleanCp }],
            },
          },
        },
      ]);
      if (normalized.length > 0) {
        setDraftCatalog([...draftCatalog, normalized[0]]);
      }
    }

    setNewCode('');
    setNewSubjectName('');
    setNewElementName('');
    setNewCpText('');
    setShowAddSubject(false);
    setFeedback({ type: 'info', text: `Mapel "${cleanName}" (Fase ${newPhase}) ditambahkan ke draf. Klik "Terbitkan ke Seluruh Sekolah" untuk mengaktifkan.` });
  };

  const handlePublish = async () => {
    if (!regulationCode.trim() || !regulationTitle.trim()) {
      setFeedback({ type: 'error', text: 'Kode Regulasi dan Judul Regulasi wajib diisi.' });
      return;
    }
    if (draftCatalog.length === 0) {
      setFeedback({ type: 'error', text: 'Katalog CP tidak boleh kosong.' });
      return;
    }
    if (
      !window.confirm(
        `Terbitkan regulasi "${regulationCode.trim()}" (${draftCatalog.length} mata pelajaran) sebagai standar nasional aktif untuk SELURUH sekolah di platform?\n\nVersi sebelumnya tetap tersimpan di Riwayat Versi dan bisa di-rollback kapan saja.`
      )
    ) {
      return;
    }

    setPublishing(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/curriculum-kb/platform/regulations/publish', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          regulationCode: regulationCode.trim(),
          regulationTitle: regulationTitle.trim(),
          effectiveYear: effectiveYear.trim(),
          notes: notes.trim(),
          graduateProfileDimensions: dimensionsText.split('\n').map((s) => s.trim()).filter(Boolean),
          deepLearningPrinciples: principlesText.split('\n').map((s) => s.trim()).filter(Boolean),
          mandatoryModulAjarRules: modulRulesText.split('\n').map((s) => s.trim()).filter(Boolean),
          mandatoryRaportRules: raportRulesText.split('\n').map((s) => s.trim()).filter(Boolean),
          catalog: draftCatalog,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setFeedback({ type: 'error', text: json.error || 'Gagal menerbitkan regulasi kurikulum.' });
      } else {
        setFeedback({
          type: 'success',
          text: `Regulasi "${json.active?.regulationCode}" berhasil diterbitkan dan langsung aktif untuk seluruh sekolah tanpa perlu restart server!`,
        });
        await fetchRegulations();
      }
    } catch (err) {
      console.error('Publish regulation error:', err);
      setFeedback({ type: 'error', text: 'Gagal terhubung ke server saat menerbitkan regulasi.' });
    } finally {
      setPublishing(false);
    }
  };

  const handleRollback = async (versionId: string, label: string) => {
    if (!window.confirm(`Aktifkan kembali (Rollback) regulasi nasional ke "${label}" untuk seluruh sekolah?`)) {
      return;
    }
    setRollingBackId(versionId);
    setFeedback(null);
    try {
      const res = await fetch('/api/curriculum-kb/platform/regulations/rollback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ versionId }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setFeedback({ type: 'error', text: json.error || 'Gagal melakukan rollback regulasi.' });
      } else {
        setFeedback({
          type: 'success',
          text: `Berhasil mengaktifkan regulasi "${json.active?.regulationCode}" untuk seluruh sekolah.`,
        });
        await fetchRegulations();
      }
    } catch {
      setFeedback({ type: 'error', text: 'Gagal menghubungi server untuk rollback.' });
    } finally {
      setRollingBackId(null);
    }
  };

  const filteredCatalog = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return draftCatalog;
    return draftCatalog.filter(
      (item) =>
        item.subjectName.toLowerCase().includes(q) ||
        String(item.code || '').toLowerCase().includes(q) ||
        item.aliases.some((a) => a.toLowerCase().includes(q))
    );
  }, [draftCatalog, searchQuery]);

  if (loading) {
    return (
      <div className="bg-white rounded-xl border border-gray-200 p-12 text-center">
        <Loader2 className="w-8 h-8 animate-spin text-indigo-600 mx-auto mb-3" />
        <p className="text-sm text-gray-500">Memuat Regulasi Kurikulum Nasional Platform...</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Active Status Header */}
      <div className="bg-white rounded-xl border border-indigo-200 shadow-sm p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-indigo-600" />
            <h3 className="text-lg font-bold text-gray-900">Control Plane Regulasi Kurikulum &amp; BSKAP Nasional (Tier-1)</h3>
            <span className={`px-2.5 py-0.5 text-xs font-bold rounded-full ${activeBundle?.isBuiltin ? 'bg-slate-100 text-slate-700' : 'bg-emerald-100 text-emerald-800'}`}>
              {activeBundle?.isBuiltin ? 'BAWAAN SISTEM' : 'VERSI PLATFORM AKTIF'}
            </span>
          </div>
          <p className="text-sm text-gray-600">
            Aktif saat ini: <strong>{activeBundle?.regulationCode}</strong> — {activeBundle?.regulationTitle} ({activeBundle?.catalog.length || 0} mapel).
          </p>
          <p className="text-xs text-gray-500">
            Pembaruan yang diterbitkan di sini langsung menyuplai seluruh sekolah (tenant) — baik panel Kurikulum maupun AI Guru (Prota/Promes, RPP/Modul Ajar, dan Raport) tanpa rebuild cPanel.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleExportJson}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-gray-300 bg-white hover:bg-gray-50 text-gray-700 text-xs font-bold cursor-pointer"
          >
            <Download className="w-4 h-4" />
            Ekspor JSON
          </button>
          <button
            type="button"
            onClick={handlePublish}
            disabled={publishing || extractingPdf}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-sm disabled:opacity-50 cursor-pointer"
          >
            {publishing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            {publishing ? 'Menerbitkan...' : 'Terbitkan ke Seluruh Sekolah'}
          </button>
        </div>
      </div>

      {feedback && (
        <div
          className={`p-4 rounded-xl border text-sm flex items-start gap-2.5 ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : feedback.type === 'info'
                ? 'bg-blue-50 border-blue-200 text-blue-800'
                : 'bg-red-50 border-red-200 text-red-800'
          }`}
        >
          {feedback.type === 'success' ? (
            <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5 text-emerald-600" />
          ) : (
            <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Import Tools: PDF Client-Side Extractor & JSON Import */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bg-indigo-50/60 border border-indigo-200 rounded-xl p-5 space-y-3">
          <div className="flex items-center gap-2 text-indigo-900 font-bold text-sm">
            <FileText className="w-4 h-4 text-indigo-600" />
            <span>Olah PDF Regulasi / BSKAP Baru (Client-Side)</span>
          </div>
          <p className="text-xs text-indigo-900/80 leading-relaxed">
            Unggah file PDF KepKa BSKAP / Capaian Pembelajaran baru. Ekstraksi teks dilakukan <strong>100% di browser Anda</strong> (0% beban CPU/RAM server cPanel) lalu diparsing otomatis menjadi katalog mapel &amp; fase JSON.
          </p>
          <label className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer shadow-sm">
            {extractingPdf ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
            <span>{extractingPdf ? 'Memproses PDF...' : 'Pilih File PDF BSKAP / CP'}</span>
            <input type="file" accept="application/pdf,.pdf" className="hidden" disabled={extractingPdf} onChange={handleUploadPdf} />
          </label>
          {pdfProgress && <p className="text-xs font-medium text-indigo-700">{pdfProgress}</p>}
        </div>

        <div className="bg-emerald-50/60 border border-emerald-200 rounded-xl p-5 space-y-3">
          <div className="flex items-center gap-2 text-emerald-900 font-bold text-sm">
            <FileJson className="w-4 h-4 text-emerald-600" />
            <span>Impor Paket JSON Kurikulum</span>
          </div>
          <p className="text-xs text-emerald-900/80 leading-relaxed">
            Punya file JSON hasil olahan atau backup (format paket lengkap maupun format array <code>bskap046OfficialCp.json</code>)? Unggah langsung di sini untuk mengisi draf katalog dalam 1 detik.
          </p>
          <label className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer shadow-sm">
            <FileJson className="w-4 h-4" />
            <span>Pilih File JSON Regulasi</span>
            <input type="file" accept="application/json,.json" className="hidden" onChange={handleImportJson} />
          </label>
        </div>
      </div>

      {/* Metadata & Mandatory Rules Editor */}
      <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-6 space-y-5">
        <h4 className="font-bold text-gray-900 border-b border-gray-100 pb-3">1. Metadata &amp; Aturan Nasional Aktif</h4>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-bold text-gray-700 mb-1">Nomor / Kode Regulasi *</label>
            <input
              type="text"
              value={regulationCode}
              onChange={(e) => setRegulationCode(e.target.value)}
              placeholder="Misal: BSKAP No. 046/H/KR/2025"
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm outline-none focus:border-indigo-500"
            />
          </div>
          <div className="md:col-span-2">
            <label className="block text-xs font-bold text-gray-700 mb-1">Judul / Nama Kerangka Kurikulum *</label>
            <input
              type="text"
              value={regulationTitle}
              onChange={(e) => setRegulationTitle(e.target.value)}
              placeholder="Misal: Kurikulum Merdeka — Pembelajaran Mendalam (BSKAP 046/2025)"
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm outline-none focus:border-indigo-500"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-gray-700 mb-1">Tahun Berlaku</label>
            <input
              type="text"
              value={effectiveYear}
              onChange={(e) => setEffectiveYear(e.target.value)}
              placeholder="2026/2027"
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm outline-none focus:border-indigo-500"
            />
          </div>
          <div className="md:col-span-2">
            <label className="block text-xs font-bold text-gray-700 mb-1">Catatan Rilis Regulasi (Opsional)</label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Ringkasan perubahan regulasi ini..."
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm outline-none focus:border-indigo-500"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-bold text-gray-700 mb-1">Dimensi Profil Lulusan (1 baris = 1 dimensi)</label>
            <textarea
              rows={4}
              value={dimensionsText}
              onChange={(e) => setDimensionsText(e.target.value)}
              className="w-full border border-gray-300 rounded-lg p-2.5 text-xs font-mono outline-none focus:border-indigo-500"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-gray-700 mb-1">Prinsip Pembelajaran / Deep Learning (1 baris = 1 prinsip)</label>
            <textarea
              rows={4}
              value={principlesText}
              onChange={(e) => setPrinciplesText(e.target.value)}
              className="w-full border border-gray-300 rounded-lg p-2.5 text-xs font-mono outline-none focus:border-indigo-500"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-gray-700 mb-1">Aturan Wajib Modul Ajar / RPP (1 baris = 1 aturan)</label>
            <textarea
              rows={4}
              value={modulRulesText}
              onChange={(e) => setModulRulesText(e.target.value)}
              className="w-full border border-gray-300 rounded-lg p-2.5 text-xs outline-none focus:border-indigo-500"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-gray-700 mb-1">Aturan Wajib Deskripsi Raport (1 baris = 1 aturan)</label>
            <textarea
              rows={4}
              value={raportRulesText}
              onChange={(e) => setRaportRulesText(e.target.value)}
              className="w-full border border-gray-300 rounded-lg p-2.5 text-xs outline-none focus:border-indigo-500"
            />
          </div>
        </div>
      </div>

      {/* Catalog Preview & Editor */}
      <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-6 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-gray-100 pb-3">
          <div className="flex items-center gap-2">
            <BookOpen className="w-5 h-5 text-indigo-600" />
            <div>
              <h4 className="font-bold text-gray-900">2. Pratinjau &amp; Editor Katalog CP ({draftCatalog.length} Mata Pelajaran)</h4>
              <p className="text-xs text-gray-500">Periksa hasil ekstraksi PDF/JSON, tambah mapel baru, atau hapus mapel yang tidak relevan sebelum diterbitkan.</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari mapel / kode..."
                className="pl-9 pr-3 py-1.5 text-xs border border-gray-300 rounded-lg outline-none focus:border-indigo-500"
              />
            </div>
            <button
              type="button"
              onClick={() => setShowAddSubject((prev) => !prev)}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Tambah Mapel / Fase
            </button>
          </div>
        </div>

        {showAddSubject && (
          <div className="bg-emerald-50/60 border border-emerald-200 rounded-xl p-4 space-y-3">
            <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">Kode (Opsional)</label>
                <input
                  type="text"
                  value={newCode}
                  onChange={(e) => setNewCode(e.target.value)}
                  placeholder="Misal: XXIX"
                  className="w-full border border-gray-300 rounded-lg px-3 py-1.5 text-xs bg-white"
                />
              </div>
              <div className="md:col-span-2">
                <label className="block text-xs font-semibold text-gray-700 mb-1">Nama Mata Pelajaran *</label>
                <input
                  type="text"
                  value={newSubjectName}
                  onChange={(e) => setNewSubjectName(e.target.value)}
                  placeholder="Misal: Koding dan Kecerdasan Artifisial"
                  className="w-full border border-gray-300 rounded-lg px-3 py-1.5 text-xs bg-white"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">Fase *</label>
                <select
                  value={newPhase}
                  onChange={(e) => setNewPhase(e.target.value as RegulationPhase)}
                  className="w-full border border-gray-300 rounded-lg px-3 py-1.5 text-xs bg-white"
                >
                  {PHASE_OPTIONS.map((p) => (
                    <option key={p} value={p}>Fase {p}</option>
                  ))}
                </select>
              </div>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">Nama Elemen</label>
                <input
                  type="text"
                  value={newElementName}
                  onChange={(e) => setNewElementName(e.target.value)}
                  placeholder="Misal: Pemahaman Konsep"
                  className="w-full border border-gray-300 rounded-lg px-3 py-1.5 text-xs bg-white"
                />
              </div>
              <div className="md:col-span-2">
                <label className="block text-xs font-semibold text-gray-700 mb-1">Teks Capaian Pembelajaran *</label>
                <textarea
                  rows={2}
                  value={newCpText}
                  onChange={(e) => setNewCpText(e.target.value)}
                  placeholder="Tempel rumusan CP resmi untuk fase ini..."
                  className="w-full border border-gray-300 rounded-lg px-3 py-1.5 text-xs bg-white"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowAddSubject(false)} className="px-3 py-1.5 text-xs text-gray-600 hover:underline">
                Batal
              </button>
              <button
                type="button"
                onClick={handleAddManualSubject}
                className="px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
              >
                Simpan ke Draf
              </button>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 max-h-[420px] overflow-y-auto pr-1">
          {filteredCatalog.map((entry) => {
            const isOpen = expandedKey === entry.subjectKey;
            const phaseKeys = Object.keys(entry.phases) as RegulationPhase[];
            return (
              <div key={entry.subjectKey} className="border border-gray-200 rounded-xl overflow-hidden bg-white">
                <div className="flex items-center justify-between px-3.5 py-2.5 bg-gray-50">
                  <button
                    type="button"
                    onClick={() => setExpandedKey(isOpen ? null : entry.subjectKey)}
                    className="flex-1 text-left flex items-center justify-between gap-2"
                  >
                    <div>
                      <div className="text-xs font-bold text-gray-900">
                        <span className="font-mono text-indigo-700 mr-1.5">[{entry.code}]</span>
                        {entry.subjectName}
                      </div>
                      <div className="flex flex-wrap gap-1 mt-1">
                        {phaseKeys.map((ph) => (
                          <span key={ph} className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-700">
                            Fase {ph}
                          </span>
                        ))}
                      </div>
                    </div>
                    {isOpen ? <ChevronUp className="w-4 h-4 text-gray-400 shrink-0" /> : <ChevronDown className="w-4 h-4 text-gray-400 shrink-0" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => setDraftCatalog((prev) => prev.filter((item) => item.subjectKey !== entry.subjectKey))}
                    title="Hapus mapel dari draf"
                    className="ml-2 p-1 text-red-500 hover:bg-red-50 rounded"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
                {isOpen && (
                  <div className="p-3 space-y-2 border-t border-gray-100 text-xs max-h-60 overflow-y-auto">
                    {phaseKeys.map((ph) => {
                      const spec = entry.phases[ph];
                      if (!spec) return null;
                      return (
                        <div key={ph} className="bg-slate-50 rounded-lg p-2.5 border border-slate-200/70 space-y-1">
                          <div className="font-bold text-indigo-800">Fase {ph} ({(spec.elementDetails || []).length} elemen)</div>
                          {(spec.elementDetails || []).map((el, i) => (
                            <div key={i} className="text-[11px] text-slate-700">
                              <strong>{el.element}:</strong> {el.text}
                            </div>
                          ))}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Version History & 1-Click Rollback */}
      <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-6 space-y-4">
        <div className="flex items-center justify-between border-b border-gray-100 pb-3">
          <div className="flex items-center gap-2">
            <History className="w-5 h-5 text-slate-600" />
            <div>
              <h4 className="font-bold text-gray-900">3. Riwayat Versi &amp; Rollback Cepat</h4>
              <p className="text-xs text-gray-500">Kembalikan regulasi nasional ke versi sebelumnya atau ke BSKAP bawaan sistem kapan saja.</p>
            </div>
          </div>
          {builtinSummary && !activeBundle?.isBuiltin && (
            <button
              type="button"
              onClick={() => handleRollback('builtin', builtinSummary.regulationCode)}
              disabled={rollingBackId !== null}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 text-xs font-bold cursor-pointer disabled:opacity-50"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset ke Bawaan ({builtinSummary.regulationCode})
            </button>
          )}
        </div>

        {versions.length === 0 ? (
          <p className="text-xs text-gray-500 italic">
            Belum ada versi regulasi kustom yang diterbitkan. Saat ini seluruh sekolah memakai standar bawaan ({builtinSummary?.regulationCode || 'BSKAP No. 046/H/KR/2025'}).
          </p>
        ) : (
          <div className="divide-y divide-gray-100 border border-gray-200 rounded-xl overflow-hidden">
            {versions.map((ver) => {
              const isCurrent = activeBundle?.versionId === ver.versionId && !activeBundle?.isBuiltin;
              return (
                <div key={ver.versionId} className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white hover:bg-gray-50">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-sm text-gray-900">{ver.regulationCode}</span>
                      <span className="text-xs px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 font-semibold">
                        {ver.subjectCount} mapel • {ver.effectiveYear}
                      </span>
                      {isCurrent && (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
                          SEDANG AKTIF
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-gray-600 mt-0.5">{ver.regulationTitle}</p>
                    <p className="text-[11px] text-gray-400 mt-0.5">
                      Diterbitkan {new Date(ver.updatedAt).toLocaleString('id-ID')} oleh {ver.updatedBy}
                      {ver.notes ? ` • ${ver.notes}` : ''}
                    </p>
                  </div>
                  {!isCurrent && (
                    <button
                      type="button"
                      onClick={() => handleRollback(ver.versionId, ver.regulationCode)}
                      disabled={rollingBackId !== null}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-800 text-xs font-bold shrink-0 cursor-pointer disabled:opacity-50"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      {rollingBackId === ver.versionId ? 'Mengaktifkan...' : 'Aktifkan Versi Ini'}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
