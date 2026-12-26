import React, { useEffect, useState, useRef } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import {
  X,
  Save,
  Eye,
  Upload,
  Plus,
  Trash2,
  Type,
  MousePointerClick,
  Image as ImageIcon,
  Film,
  Volume2,
  Sparkles,
  Wand2,
  Layers,
  Undo2,
  Redo2,
  Loader2,
  CheckCircle2,
  Globe,
  FileText,
  Lock,
  Unlock,
  AlertCircle,
  FlaskConical,
  Sigma,
  Bold,
  Italic,
  List,
  ListOrdered,
  AlignLeft,
  AlignCenter,
  AlignRight,
  AlignJustify,
  Copy,
  ArrowUp,
  ArrowDown,
} from 'lucide-react';
import {
  BookAsset,
  BookDetail,
  BookPageData,
  InteractiveObject,
  InteractiveObjectType,
  createDefaultObject,
  generateObjectId,
} from './types';
import {
  TEXT_STYLE_PRESETS,
  InlineTextFormatAction,
  applyInlineTextFormat,
  duplicateInteractiveObject,
  shiftObjectLayer,
} from './textFormatUtils';
import { extractPdfPageText, getPdfPageCountFromFile, loadPdfDocument } from './pdfEngine';
import { AVAILABLE_SIMULATIONS } from './simulations';
import { resolveSimulationEmbedUrl, resolveVideoEmbed } from './embedUtils';
import { BookPageSurface } from './BookPageSurface';
import { FlipbookReaderModal } from './FlipbookReaderModal';
import { ScienceFormulaBuilderModal } from './ScienceFormulaBuilderModal';
import { ScienceRichText } from '../shared/ScienceRichText';

interface BookEditorStudioModalProps {
  bookId: string;
  tenantId: string;
  onClose: () => void;
  onSaved?: () => void;
}

export const BookEditorStudioModal: React.FC<BookEditorStudioModalProps> = ({
  bookId,
  tenantId,
  onClose,
  onSaved,
}) => {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploadingAsset, setUploadingAsset] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const [book, setBook] = useState<BookDetail | null>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [status, setStatus] = useState<'draft' | 'published'>('draft');
  const [grantAlumniAccess, setGrantAlumniAccess] = useState(false);
  const [pdfUrl, setPdfUrl] = useState('');
  const [showEntitlementsModal, setShowEntitlementsModal] = useState(false);
  const [entitlementsData, setEntitlementsData] = useState<any | null>(null);
  const [loadingEntitlements, setLoadingEntitlements] = useState(false);
  const [grantingRoom, setGrantingRoom] = useState(false);
  const [pages, setPages] = useState<BookPageData[]>([]);
  const [assets, setAssets] = useState<BookAsset[]>([]);
  const [pdfDoc, setPdfDoc] = useState<PDFDocumentProxy | null>(null);

  const [activePageNum, setActivePageNum] = useState(1);
  const [selectedObjId, setSelectedObjId] = useState<string | null>(null);
  const [rightTab, setRightTab] = useState<'props' | 'ai'>('props');
  const [showPreview, setShowPreview] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [formulaModal, setFormulaModal] = useState<{
    open: boolean;
    mode: 'formula' | 'insert_inline';
    targetField?: 'text' | 'popupContent';
    initialLatex?: string;
    initialCaption?: string;
  }>({ open: false, mode: 'formula' });

  // Undo / Redo snapshots for pages
  const [history, setHistory] = useState<BookPageData[][]>([]);
  const [historyIdx, setHistoryIdx] = useState(-1);

  // AI Authoring State (Pure BYOK)
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiAnalysis, setAiAnalysis] = useState<any | null>(null);
  const [aiRecommendations, setAiRecommendations] = useState<any[]>([]);
  const [aiPrompt, setAiPrompt] = useState('');
  const [manualPageText, setManualPageText] = useState('');

  const pdfInputRef = useRef<HTMLInputElement | null>(null);
  const mediaInputRef = useRef<HTMLInputElement | null>(null);
  const textEditorRef = useRef<HTMLTextAreaElement | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 3200);
  };

  const pushPages = (nextPages: BookPageData[]) => {
    setPages(nextPages);
    setDirty(true);
    setHistory((prev) => {
      const sliced = prev.slice(0, historyIdx + 1);
      const updated = [...sliced, nextPages].slice(-25);
      setHistoryIdx(updated.length - 1);
      return updated;
    });
  };

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch(
          `/api/lms/books/${encodeURIComponent(bookId)}?tenantId=${encodeURIComponent(tenantId)}`,
          { credentials: 'include' }
        );
        const json = await res.json().catch(() => null);
        if (!res.ok || !json?.success) {
          throw new Error(json?.error || 'Gagal memuat buku interaktif.');
        }
        if (!active) return;
        setBook(json.book);
        setTitle(json.book.title || '');
        setDescription(json.book.description || '');
        setStatus(json.book.status === 'published' ? 'published' : 'draft');
        setGrantAlumniAccess(Boolean(json.book.grantAlumniAccess));
        setPdfUrl(json.book.pdfUrl || '');
        const loadedPages: BookPageData[] = Array.isArray(json.pages) && json.pages.length > 0
          ? json.pages
          : [{ id: `pg_${bookId}_1`, pageNumber: 1, width: 800, height: 1131, objects: [] }];
        setPages(loadedPages);
        setHistory([loadedPages]);
        setHistoryIdx(0);
        setAssets(Array.isArray(json.assets) ? json.assets : []);

        if (json.book.pdfUrl) {
          loadPdfDocument(json.book.pdfUrl)
            .then((doc) => { if (active) setPdfDoc(doc); })
            .catch(() => {});
        }
      } catch (err: any) {
        if (active) setError(err.message || 'Gagal membuka editor.');
      } finally {
        if (active) setLoading(false);
      }
    };
    load();
    return () => { active = false; };
  }, [bookId, tenantId]);

  const currentPage = pages.find((p) => p.pageNumber === activePageNum) || pages[0];
  const selectedObj = currentPage?.objects.find((o) => o.id === selectedObjId) || null;

  const updateCurrentPageObjects = (updater: (objs: InteractiveObject[]) => InteractiveObject[]) => {
    if (!currentPage) return;
    const next = pages.map((p) =>
      p.pageNumber === currentPage.pageNumber ? { ...p, objects: updater(p.objects || []) } : p
    );
    pushPages(next);
  };

  const handleAddObject = (type: InteractiveObjectType, overrides?: Partial<InteractiveObject>) => {
    const maxZ = (currentPage?.objects || []).reduce((m, o) => Math.max(m, o.zIndex || 10), 10);
    const obj = createDefaultObject(type, { zIndex: maxZ + 1, ...overrides });
    updateCurrentPageObjects((objs) => [...objs, obj]);
    setSelectedObjId(obj.id);
    setRightTab('props');
  };

  const handleUpdateObject = (id: string, patch: Partial<InteractiveObject>) => {
    if (!currentPage) return;
    // Live drag updates don't spam undo stack; mutate pages directly and mark dirty
    setPages((prev) =>
      prev.map((p) =>
        p.pageNumber === currentPage.pageNumber
          ? {
              ...p,
              objects: p.objects.map((o) =>
                o.id === id
                  ? {
                      ...o,
                      ...patch,
                      data: patch.data ? { ...(o.data || {}), ...patch.data } : o.data,
                      config: patch.config ? { ...(o.config || {}), ...patch.config } : o.config,
                    }
                  : o
              ),
            }
          : p
      )
    );
    setDirty(true);
  };

  const handleDeleteObject = (id: string) => {
    updateCurrentPageObjects((objs) => objs.filter((o) => o.id !== id));
    if (selectedObjId === id) setSelectedObjId(null);
  };

  const handleDuplicateObject = (id: string) => {
    const target = currentPage?.objects.find((o) => o.id === id);
    if (!target) return;
    const maxZ = (currentPage?.objects || []).reduce((m, o) => Math.max(m, o.zIndex || 10), 10);
    const cloned = duplicateInteractiveObject(target, maxZ);
    updateCurrentPageObjects((objs) => [...objs, cloned]);
    setSelectedObjId(cloned.id);
    showToast('Objek berhasil diduplikat.');
  };

  const handleShiftObjectLayer = (id: string, direction: 'forward' | 'backward') => {
    updateCurrentPageObjects((objs) => shiftObjectLayer(objs, id, direction));
  };

  const handleApplyInlineTextFormat = (action: InlineTextFormatAction) => {
    if (!selectedObj || selectedObj.type !== 'text') return;
    const currentText = selectedObj.data?.text || '';
    const el = textEditorRef.current;
    const start = el ? el.selectionStart ?? currentText.length : currentText.length;
    const end = el ? el.selectionEnd ?? currentText.length : currentText.length;
    const { nextText, nextSelectionStart, nextSelectionEnd } = applyInlineTextFormat(
      currentText,
      start,
      end,
      action
    );
    handleUpdateObject(selectedObj.id, { data: { text: nextText } });
    requestAnimationFrame(() => {
      if (textEditorRef.current) {
        textEditorRef.current.focus();
        textEditorRef.current.setSelectionRange(nextSelectionStart, nextSelectionEnd);
      }
    });
  };

  const handleAddBlankPage = () => {
    const nextNum = pages.length + 1;
    const nextPages: BookPageData[] = [
      ...pages,
      { id: `pg_${Date.now()}_${nextNum}`, pageNumber: nextNum, width: 800, height: 1131, objects: [] },
    ];
    pushPages(nextPages);
    setActivePageNum(nextNum);
    setSelectedObjId(null);
  };

  const handleUndo = () => {
    if (historyIdx <= 0) return;
    const nextIdx = historyIdx - 1;
    setHistoryIdx(nextIdx);
    setPages(history[nextIdx]);
    setDirty(true);
  };

  const handleRedo = () => {
    if (historyIdx >= history.length - 1) return;
    const nextIdx = historyIdx + 1;
    setHistoryIdx(nextIdx);
    setPages(history[nextIdx]);
    setDirty(true);
  };

  const handleSave = async (overrideStatus?: 'draft' | 'published') => {
    setSaving(true);
    try {
      const targetStatus = overrideStatus ?? status;
      const res = await fetch(`/api/lms/books/${encodeURIComponent(bookId)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          tenantId,
          title: title.trim() || 'Buku Interaktif',
          description,
          pdfUrl: pdfUrl || null,
          pageCount: pages.length,
          status: targetStatus,
          grantAlumniAccess,
          pages,
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        throw new Error(json?.error || 'Gagal menyimpan buku.');
      }
      setStatus(targetStatus);
      setDirty(false);
      onSaved?.();
      showToast(
        overrideStatus === 'published'
          ? 'Buku berhasil diterbitkan ke Materi Kelas Siswa!'
          : overrideStatus === 'draft'
            ? 'Buku dikembalikan ke status Draf.'
            : 'Perubahan buku tersimpan.'
      );
    } catch (err: any) {
      alert(err.message || 'Gagal menyimpan.');
    } finally {
      setSaving(false);
    }
  };

  const handlePdfUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingAsset(true);
    try {
      let detectedPages = 1;
      try {
        detectedPages = await getPdfPageCountFromFile(file);
      } catch {
        detectedPages = 1;
      }

      const fd = new FormData();
      fd.append('file', file);
      fd.append('tenantId', tenantId);
      fd.append('pageCount', String(detectedPages));

      const res = await fetch(`/api/lms/books/${encodeURIComponent(bookId)}/upload-asset`, {
        method: 'POST',
        credentials: 'include',
        body: fd,
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        throw new Error(json?.error || 'Gagal mengunggah PDF.');
      }

      const newUrl = json.asset.url;
      setPdfUrl(newUrl);
      setAssets((prev) => [json.asset, ...prev]);

      // Expand pages array to match PDF page count while preserving existing objects
      const existingByNum = new Map<number, BookPageData>();
      pages.forEach((p) => existingByNum.set(p.pageNumber, p));
      const rebuilt: BookPageData[] = [];
      for (let i = 1; i <= detectedPages; i++) {
        rebuilt.push(
          existingByNum.get(i) || {
            id: `pg_pdf_${Date.now()}_${i}`,
            pageNumber: i,
            width: 800,
            height: 1131,
            objects: [],
          }
        );
      }
      pushPages(rebuilt);
      setActivePageNum(1);

      const doc = await loadPdfDocument(newUrl);
      setPdfDoc(doc);
      showToast(`PDF berhasil diunggah (${detectedPages} halaman).`);
    } catch (err: any) {
      alert(err.message || 'Gagal mengunggah PDF.');
    } finally {
      setUploadingAsset(false);
      e.target.value = '';
    }
  };

  const handleMediaUploadForSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !selectedObj) return;
    setUploadingAsset(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('tenantId', tenantId);
      const res = await fetch(`/api/lms/books/${encodeURIComponent(bookId)}/upload-asset`, {
        method: 'POST',
        credentials: 'include',
        body: fd,
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) throw new Error(json?.error || 'Gagal mengunggah media.');
      setAssets((prev) => [json.asset, ...prev]);
      handleUpdateObject(selectedObj.id, { data: { url: json.asset.url, title: file.name } });
      showToast('Berkas media berhasil dipasang ke objek.');
    } catch (err: any) {
      alert(err.message || 'Gagal mengunggah berkas.');
    } finally {
      setUploadingAsset(false);
      e.target.value = '';
    }
  };

  // Pure-BYOK AI Authoring Handler
  const runAiAssist = async (action: 'analyze_page' | 'recommend_interactive' | 'generate_object') => {
    setAiLoading(true);
    setAiError(null);
    try {
      let pageText = manualPageText.trim();
      if (!pageText && pdfDoc) {
        pageText = await extractPdfPageText(pdfDoc, activePageNum);
      }
      const res = await fetch(`/api/lms/books/${encodeURIComponent(bookId)}/ai-assist`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          tenantId,
          action,
          pageNumber: activePageNum,
          pageText,
          prompt: aiPrompt,
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        throw new Error(json?.error || 'Asisten AI belum dapat memproses permintaan.');
      }

      if (action === 'analyze_page') {
        setAiAnalysis(json.result);
      } else if (action === 'recommend_interactive') {
        setAiRecommendations(Array.isArray(json.result?.recommendations) ? json.result.recommendations : []);
      } else if (action === 'generate_object' && json.result?.object) {
        const t = json.result.object;
        const allowed: InteractiveObjectType[] = ['text', 'formula', 'button', 'canvas', 'simulation_iframe'];
        const objType: InteractiveObjectType = allowed.includes(t.type) ? t.type : 'text';
        handleAddObject(objType, {
          id: generateObjectId(),
          x: Number(t.x ?? 12),
          y: Number(t.y ?? 16),
          width: Number(t.width ?? 38),
          height: Number(t.height ?? 18),
          component: objType === 'canvas' ? (t.component === 'physics.wave' ? 'physics.wave' : 'physics.newton') : undefined,
          data: t.data || {},
        });
        setAiPrompt('');
        showToast(json.result.explanation || 'Objek AI berhasil ditambahkan ke halaman!');
      }
    } catch (err: any) {
      setAiError(err.message || 'Gagal menghubungi AI Gateway.');
    } finally {
      setAiLoading(false);
    }
  };

  const loadEntitlements = async () => {
    setLoadingEntitlements(true);
    try {
      const res = await fetch(
        `/api/lms/books/${encodeURIComponent(bookId)}/entitlements?tenantId=${encodeURIComponent(tenantId)}`,
        { credentials: 'include' }
      );
      const json = await res.json().catch(() => null);
      if (res.ok && json?.success) setEntitlementsData(json);
    } finally {
      setLoadingEntitlements(false);
    }
  };

  const handleEntitlementAction = async (action: 'grant_room' | 'grant_user' | 'revoke_user', userId?: string) => {
    setGrantingRoom(true);
    try {
      const res = await fetch(`/api/lms/books/${encodeURIComponent(bookId)}/entitlements`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ tenantId, action, userId }),
      });
      const json = await res.json().catch(() => null);
      if (res.ok && json?.success) {
        showToast(json.message || 'Lisensi diperbarui.');
        await loadEntitlements();
      } else {
        alert(json?.error || 'Gagal memperbarui lisensi.');
      }
    } finally {
      setGrantingRoom(false);
    }
  };

  const applyAiRecommendation = (rec: any) => {
    const tpl = rec?.objectTemplate;
    if (!tpl) return;
    const allowed: InteractiveObjectType[] = ['text', 'formula', 'button', 'canvas', 'simulation_iframe'];
    const objType: InteractiveObjectType = allowed.includes(tpl.type) ? tpl.type : 'text';
    handleAddObject(objType, {
      id: generateObjectId(),
      x: Math.max(4, Math.min(60, Number(tpl.x ?? 12))),
      y: Math.max(4, Math.min(72, Number(tpl.y ?? 16))),
      width: Math.max(18, Math.min(75, Number(tpl.width ?? 36))),
      height: Math.max(8, Math.min(50, Number(tpl.height ?? 18))),
      component: objType === 'canvas' ? (tpl.component === 'physics.wave' ? 'physics.wave' : 'physics.newton') : undefined,
      data: tpl.data || { text: rec.title, label: rec.title },
    });
    showToast(`Objek "${rec.title}" dipasang di Halaman ${activePageNum}.`);
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-100 flex flex-col">
      {/* Top Studio Header */}
      <div className="h-14 px-4 bg-white border-b border-slate-200 flex items-center justify-between gap-3 shrink-0 shadow-xs">
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <div className="w-8 h-8 rounded-lg bg-indigo-600 text-white flex items-center justify-center shrink-0">
            <Layers className="w-4 h-4" />
          </div>
          <input
            type="text"
            value={title}
            onChange={(e) => { setTitle(e.target.value); setDirty(true); }}
            placeholder="Judul Buku Interaktif..."
            className="font-bold text-slate-900 text-sm bg-transparent border-b border-transparent hover:border-slate-300 focus:border-indigo-500 focus:outline-none px-1 py-0.5 min-w-0 flex-1 max-w-sm"
          />
          <span
            className={`px-2 py-0.5 rounded-full text-[11px] font-semibold shrink-0 ${
              status === 'published'
                ? 'bg-emerald-100 text-emerald-700'
                : !book?.roomId
                  ? 'bg-violet-100 text-violet-800'
                  : 'bg-amber-100 text-amber-800'
            }`}
          >
            {status === 'published' ? 'Terbit di Kelas' : !book?.roomId ? 'Draf Mandiri' : 'Draf Kelas'}
          </span>
          {dirty && <span className="text-[11px] text-slate-400 hidden md:inline">• Belum disimpan</span>}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <input
            ref={pdfInputRef}
            type="file"
            accept="application/pdf"
            className="hidden"
            onChange={handlePdfUpload}
          />
          <button
            type="button"
            disabled={uploadingAsset}
            onClick={() => pdfInputRef.current?.click()}
            className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold flex items-center gap-1.5"
          >
            {uploadingAsset ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
            {pdfUrl ? 'Ganti PDF' : 'Unggah PDF'}
          </button>

          <div className="hidden sm:flex items-center border border-slate-200 rounded-lg overflow-hidden">
            <button
              type="button"
              onClick={handleUndo}
              disabled={historyIdx <= 0}
              className="p-1.5 bg-white hover:bg-slate-50 disabled:opacity-40 text-slate-700"
              title="Undo"
            >
              <Undo2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={handleRedo}
              disabled={historyIdx >= history.length - 1}
              className="p-1.5 bg-white hover:bg-slate-50 disabled:opacity-40 text-slate-700 border-l border-slate-200"
              title="Redo"
            >
              <Redo2 className="w-3.5 h-3.5" />
            </button>
          </div>

          <button
            type="button"
            onClick={async () => {
              if (dirty) await handleSave();
              setShowPreview(true);
            }}
            className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-900 text-white text-xs font-semibold flex items-center gap-1.5"
          >
            <Eye className="w-3.5 h-3.5" /> Pratinjau
          </button>

          <button
            type="button"
            disabled={saving}
            onClick={() => handleSave()}
            className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-semibold flex items-center gap-1.5"
          >
            {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
            Simpan
          </button>

          {book?.roomId ? (
            <button
              type="button"
              disabled={saving}
              onClick={() => handleSave(status === 'published' ? 'draft' : 'published')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 ${
                status === 'published'
                  ? 'bg-amber-100 hover:bg-amber-200 text-amber-900'
                  : 'bg-emerald-600 hover:bg-emerald-700 text-white'
              }`}
            >
              <Globe className="w-3.5 h-3.5" />
              {status === 'published' ? 'Tarik Draf' : 'Terbitkan ke Kelas'}
            </button>
          ) : (
            <span
              className="hidden lg:inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-violet-50 border border-violet-200 text-[11px] font-medium text-violet-800"
              title="Setelah jadwal KBM aktif, klik 'Pasang ke Kelas' pada daftar Perpustakaan Buku Anda."
            >
              Simpan Draf Mandiri
            </span>
          )}

          <button
            type="button"
            onClick={() => {
              if (dirty && !window.confirm('Ada perubahan belum disimpan. Tutup studio editor?')) return;
              onClose();
            }}
            className="p-1.5 rounded-lg hover:bg-red-50 text-slate-500 hover:text-red-600"
            title="Tutup Studio"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>

      {toast && (
        <div className="fixed bottom-5 right-5 z-[70] bg-slate-900 text-white px-4 py-2.5 rounded-xl shadow-xl text-xs font-semibold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-400" />
          {toast}
        </div>
      )}

      {loading ? (
        <div className="flex-1 flex items-center justify-center">
          <Loader2 className="w-8 h-8 animate-spin text-indigo-600" />
        </div>
      ) : error ? (
        <div className="flex-1 flex items-center justify-center p-6">
          <div className="bg-red-50 border border-red-200 text-red-700 px-6 py-4 rounded-xl text-sm">
            {error}
          </div>
        </div>
      ) : (
        <div className="flex-1 flex min-h-0 overflow-hidden">
          {/* LEFT SIDEBAR: Pages & Object Palette */}
          <div className="w-60 bg-white border-r border-slate-200 flex flex-col shrink-0 overflow-y-auto">
            <div className="p-3 border-b border-slate-100">
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-2">
                Tambah Objek Interaktif
              </p>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => handleAddObject('text')}
                  className="p-2 rounded-lg border border-slate-200 hover:border-indigo-400 hover:bg-indigo-50 text-xs font-medium text-slate-700 flex flex-col items-center gap-1"
                >
                  <Type className="w-4 h-4 text-indigo-600" /> Catatan
                </button>
                <button
                  type="button"
                  onClick={() => {
                    handleAddObject('formula');
                    setFormulaModal({
                      open: true,
                      mode: 'formula',
                      initialLatex: '\\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}',
                      initialCaption: 'Rumus Persamaan Kuadrat',
                    });
                  }}
                  className="p-2 rounded-lg border border-indigo-200 bg-indigo-50/60 hover:bg-indigo-100 text-xs font-semibold text-indigo-900 flex flex-col items-center gap-1"
                >
                  <Sigma className="w-4 h-4 text-indigo-600" /> Rumus Sains
                </button>
                <button
                  type="button"
                  onClick={() => handleAddObject('button')}
                  className="p-2 rounded-lg border border-slate-200 hover:border-indigo-400 hover:bg-indigo-50 text-xs font-medium text-slate-700 flex flex-col items-center gap-1"
                >
                  <MousePointerClick className="w-4 h-4 text-violet-600" /> Tombol
                </button>
                <button
                  type="button"
                  onClick={() => handleAddObject('image')}
                  className="p-2 rounded-lg border border-slate-200 hover:border-indigo-400 hover:bg-indigo-50 text-xs font-medium text-slate-700 flex flex-col items-center gap-1"
                >
                  <ImageIcon className="w-4 h-4 text-sky-600" /> Gambar
                </button>
                <button
                  type="button"
                  onClick={() => handleAddObject('video')}
                  className="p-2 rounded-lg border border-slate-200 hover:border-indigo-400 hover:bg-indigo-50 text-xs font-medium text-slate-700 flex flex-col items-center gap-1"
                >
                  <Film className="w-4 h-4 text-rose-600" /> Video Embed
                </button>
                <button
                  type="button"
                  onClick={() => handleAddObject('audio')}
                  className="p-2 rounded-lg border border-slate-200 hover:border-indigo-400 hover:bg-indigo-50 text-xs font-medium text-slate-700 flex flex-col items-center gap-1"
                >
                  <Volume2 className="w-4 h-4 text-amber-600" /> Audio
                </button>
                <button
                  type="button"
                  onClick={() =>
                    handleAddObject('canvas', {
                      component: 'physics.newton',
                      data: { title: 'Simulasi Gravitasi & Tumbukan' },
                    })
                  }
                  className="p-2 rounded-lg border border-indigo-200 bg-indigo-50/50 hover:bg-indigo-100 text-xs font-medium text-indigo-800 flex flex-col items-center gap-1"
                >
                  <FlaskConical className="w-4 h-4 text-indigo-600" /> Sim. Newton
                </button>
              </div>
              <div className="mt-1.5 space-y-1.5">
                <button
                  type="button"
                  onClick={() =>
                    handleAddObject('canvas', {
                      component: 'physics.wave',
                      config: { amplitude: 55, frequency: 0.035, speed: 0.06 },
                      data: { title: 'Simulasi Gelombang Sinus' },
                    })
                  }
                  className="w-full px-2.5 py-1.5 rounded-lg border border-indigo-200 bg-indigo-50/40 hover:bg-indigo-100 text-[11px] font-semibold text-indigo-800 flex items-center gap-1.5"
                >
                  <Sparkles className="w-3.5 h-3.5 text-indigo-600" /> + Simulasi Gelombang
                </button>
                <button
                  type="button"
                  onClick={() =>
                    handleAddObject('simulation_iframe', {
                      data: {
                        title: 'Lab EduOS: Jangka Sorong & Mikrometer',
                        src: '/simulations/precision-measurement.html',
                      },
                    })
                  }
                  className="w-full px-2.5 py-1.5 rounded-lg border border-emerald-200 bg-emerald-50/50 hover:bg-emerald-100 text-[11px] font-semibold text-emerald-800 flex items-center gap-1.5"
                >
                  <FlaskConical className="w-3.5 h-3.5 text-emerald-600" /> + Lab Jangka Sorong
                </button>
                <button
                  type="button"
                  onClick={() =>
                    handleAddObject('simulation_iframe', {
                      data: {
                        title: 'MolView 3D: Molekul Air (H2O) & Ikatan Kovalen',
                        src: 'https://embed.molview.org/v1/?mode=balls&smiles=O',
                      },
                    })
                  }
                  className="w-full px-2.5 py-1.5 rounded-lg border border-emerald-200 bg-emerald-50/70 hover:bg-emerald-100 text-[11px] font-semibold text-emerald-900 flex items-center gap-1.5"
                >
                  <FlaskConical className="w-3.5 h-3.5 text-emerald-600" /> + Lab Kimia 3D / PhET
                </button>
                <button
                  type="button"
                  onClick={() =>
                    handleAddObject('simulation_iframe', {
                      data: {
                        title: 'PhET Lab: Rangkaian Listrik DC & Hukum Ohm',
                        src: 'https://phet.colorado.edu/sims/html/circuit-construction-kit-dc-virtual-lab/latest/circuit-construction-kit-dc-virtual-lab_all.html?locale=in',
                      },
                    })
                  }
                  className="w-full px-2.5 py-1.5 rounded-lg border border-teal-200 bg-teal-50/60 hover:bg-teal-100 text-[11px] font-semibold text-teal-800 flex items-center gap-1.5"
                >
                  <Globe className="w-3.5 h-3.5 text-teal-600" /> + Lab PhET / Desmos / GeoGebra
                </button>
              </div>
            </div>

            {/* Page Switcher */}
            <div className="p-3 flex-1">
              <div className="flex items-center justify-between mb-2">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  Halaman ({pages.length})
                </p>
                <button
                  type="button"
                  onClick={handleAddBlankPage}
                  className="text-[11px] font-semibold text-indigo-600 hover:underline flex items-center gap-0.5"
                >
                  <Plus className="w-3 h-3" /> Tambah
                </button>
              </div>
              <div className="space-y-1.5">
                {pages.map((p) => (
                  <button
                    key={p.pageNumber}
                    type="button"
                    onClick={() => {
                      setActivePageNum(p.pageNumber);
                      setSelectedObjId(null);
                    }}
                    className={`w-full px-3 py-2 rounded-lg text-left text-xs flex items-center justify-between border transition ${
                      activePageNum === p.pageNumber
                        ? 'border-indigo-500 bg-indigo-50 text-indigo-900 font-bold'
                        : 'border-slate-200 hover:bg-slate-50 text-slate-700'
                    }`}
                  >
                    <span className="flex items-center gap-1.5">
                      <FileText className="w-3.5 h-3.5 opacity-60" />
                      Halaman {p.pageNumber}
                    </span>
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-white border border-slate-200 text-slate-500">
                      {p.objects.length} obj
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* CENTER STAGE: Visual Page Canvas */}
          <div className="flex-1 overflow-auto p-6 flex flex-col items-center bg-slate-200/70">
            {currentPage && (
              <BookPageSurface
                page={currentPage}
                pdfDoc={pdfDoc}
                mode="editor"
                widthPx={640}
                selectedObjectId={selectedObjId}
                onSelectObject={setSelectedObjId}
                onUpdateObject={handleUpdateObject}
              />
            )}
            <p className="mt-3 text-[11px] text-slate-500">
              Klik objek untuk mengedit properti • Seret untuk memindahkan • Tarik titik biru di sudut kanan-bawah untuk mengubah ukuran
            </p>
          </div>

          {/* RIGHT SIDEBAR: Properties & Pure-BYOK AI Assistant */}
          <div className="w-80 bg-white border-l border-slate-200 flex flex-col shrink-0">
            <div className="grid grid-cols-2 border-b border-slate-200 shrink-0">
              <button
                type="button"
                onClick={() => setRightTab('props')}
                className={`py-2.5 text-xs font-bold border-b-2 transition ${
                  rightTab === 'props'
                    ? 'border-indigo-600 text-indigo-700 bg-indigo-50/40'
                    : 'border-transparent text-slate-500 hover:text-slate-700'
                }`}
              >
                Properti Objek
              </button>
              <button
                type="button"
                onClick={() => setRightTab('ai')}
                className={`py-2.5 text-xs font-bold border-b-2 transition flex items-center justify-center gap-1 ${
                  rightTab === 'ai'
                    ? 'border-violet-600 text-violet-700 bg-violet-50/50'
                    : 'border-transparent text-slate-500 hover:text-slate-700'
                }`}
              >
                <Wand2 className="w-3.5 h-3.5" /> Asisten AI (BYOK)
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              {rightTab === 'props' ? (
                !selectedObj ? (
                  <div className="space-y-4">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Deskripsi Buku
                      </label>
                      <textarea
                        rows={3}
                        value={description}
                        onChange={(e) => { setDescription(e.target.value); setDirty(true); }}
                        placeholder="Ringkasan singkat materi buku interaktif ini..."
                        className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>

                    {/* ALUMNI & LICENSE CONTROLS (Creator Economy Foundation) */}
                    <div className="p-3.5 rounded-xl bg-violet-50/70 border border-violet-200 space-y-2.5">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-violet-900">
                        Hak Akses Alumni &amp; Lisensi
                      </p>
                      <label className="flex items-start gap-2 text-xs text-slate-700 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={grantAlumniAccess}
                          onChange={(e) => {
                            setGrantAlumniAccess(e.target.checked);
                            setDirty(true);
                          }}
                          className="mt-0.5 rounded accent-violet-600"
                        />
                        <span>
                          Berikan lisensi baca permanen (tetap bisa dibaca setelah lulus) bagi siswa kelas yang mengakses buku ini.
                        </span>
                      </label>
                      <button
                        type="button"
                        onClick={() => {
                          setShowEntitlementsModal(true);
                          loadEntitlements();
                        }}
                        className="w-full py-2 rounded-lg bg-white hover:bg-violet-100 text-violet-800 border border-violet-300 text-xs font-bold transition"
                      >
                        Kelola Penerima Lisensi Buku
                      </button>
                    </div>

                    <div className="p-4 rounded-xl bg-slate-50 border border-dashed border-slate-200 text-center text-xs text-slate-500">
                      Pilih objek pada kanvas atau klik tombol di panel kiri untuk menambahkan elemen interaktif.
                    </div>
                  </div>
                ) : (
                  <div className="space-y-3.5">
                    <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                      <span className="text-xs font-bold text-slate-800 uppercase">
                        Objek: {selectedObj.type}
                      </span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleShiftObjectLayer(selectedObj.id, 'forward')}
                          className="p-1.5 rounded hover:bg-slate-100 text-slate-600"
                          title="Naikkan Layer (Ke Depan)"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleShiftObjectLayer(selectedObj.id, 'backward')}
                          className="p-1.5 rounded hover:bg-slate-100 text-slate-600"
                          title="Turunkan Layer (Ke Belakang)"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDuplicateObject(selectedObj.id)}
                          className="p-1.5 rounded hover:bg-indigo-50 text-indigo-600"
                          title="Duplikat Objek"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleUpdateObject(selectedObj.id, { locked: !selectedObj.locked })}
                          className="p-1.5 rounded hover:bg-slate-100 text-slate-600"
                          title={selectedObj.locked ? 'Buka Kunci' : 'Kunci Posisi'}
                        >
                          {selectedObj.locked ? <Lock className="w-3.5 h-3.5 text-amber-600" /> : <Unlock className="w-3.5 h-3.5" />}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteObject(selectedObj.id)}
                          className="p-1.5 rounded hover:bg-red-50 text-red-600"
                          title="Hapus Objek"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {/* Coordinates */}
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="text-[11px] text-slate-500">X (%)</label>
                        <input
                          type="number"
                          value={selectedObj.x}
                          onChange={(e) => handleUpdateObject(selectedObj.id, { x: Number(e.target.value) })}
                          className="w-full px-2 py-1 text-xs border border-slate-300 rounded-md"
                        />
                      </div>
                      <div>
                        <label className="text-[11px] text-slate-500">Y (%)</label>
                        <input
                          type="number"
                          value={selectedObj.y}
                          onChange={(e) => handleUpdateObject(selectedObj.id, { y: Number(e.target.value) })}
                          className="w-full px-2 py-1 text-xs border border-slate-300 rounded-md"
                        />
                      </div>
                      <div>
                        <label className="text-[11px] text-slate-500">Lebar (%)</label>
                        <input
                          type="number"
                          value={selectedObj.width}
                          onChange={(e) => handleUpdateObject(selectedObj.id, { width: Math.max(8, Number(e.target.value)) })}
                          className="w-full px-2 py-1 text-xs border border-slate-300 rounded-md"
                        />
                      </div>
                      <div>
                        <label className="text-[11px] text-slate-500">Tinggi (%)</label>
                        <input
                          type="number"
                          value={selectedObj.height}
                          onChange={(e) => handleUpdateObject(selectedObj.id, { height: Math.max(5, Number(e.target.value)) })}
                          className="w-full px-2 py-1 text-xs border border-slate-300 rounded-md"
                        />
                      </div>
                    </div>

                    {/* Type-specific properties */}
                    {selectedObj.type === 'formula' && (
                      <div className="space-y-3">
                        <button
                          type="button"
                          onClick={() =>
                            setFormulaModal({
                              open: true,
                              mode: 'formula',
                              initialLatex: selectedObj.data?.latex || '',
                              initialCaption: selectedObj.data?.caption || '',
                            })
                          }
                          className="w-full py-2 px-3 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold flex items-center justify-center gap-1.5 shadow-xs"
                        >
                          <Sigma className="w-3.5 h-3.5" />
                          Buka Keypad Visual Sains
                        </button>
                        <div>
                          <label className="text-[11px] font-semibold text-slate-700">
                            Persamaan (LaTeX / <code>\ce{'{...}'}</code>)
                          </label>
                          <textarea
                            rows={3}
                            value={selectedObj.data?.latex || ''}
                            onChange={(e) => handleUpdateObject(selectedObj.id, { data: { latex: e.target.value } })}
                            className="w-full mt-1 px-2.5 py-2 text-xs font-mono border border-slate-300 rounded-lg"
                          />
                        </div>
                        <div>
                          <label className="text-[11px] font-semibold text-slate-700">Keterangan (Opsional)</label>
                          <input
                            type="text"
                            value={selectedObj.data?.caption || ''}
                            onChange={(e) => handleUpdateObject(selectedObj.id, { data: { caption: e.target.value } })}
                            placeholder="Contoh: Hukum II Newton"
                            className="w-full mt-1 px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                          />
                        </div>
                        <div>
                          <div className="flex items-center justify-between text-[11px] text-slate-600 mb-1">
                            <span className="font-semibold">Ukuran Rumus</span>
                            <span className="font-mono">{selectedObj.data?.fontSize || 17}px</span>
                          </div>
                          <input
                            type="range"
                            min={12}
                            max={32}
                            value={selectedObj.data?.fontSize || 17}
                            onChange={(e) =>
                              handleUpdateObject(selectedObj.id, { data: { fontSize: Number(e.target.value) } })
                            }
                            className="w-full accent-indigo-600"
                          />
                        </div>
                        <div>
                          <label className="text-[11px] font-semibold text-slate-700 block mb-1">Gaya Kartu</label>
                          <div className="grid grid-cols-2 gap-1.5">
                            {(
                              [
                                { id: 'academic', label: 'Kartu Resmi' },
                                { id: 'amber', label: 'Sorotan' },
                                { id: 'transparent', label: 'Transparan' },
                                { id: 'dark', label: 'Papan Gelap' },
                              ] as const
                            ).map((t) => (
                              <button
                                key={t.id}
                                type="button"
                                onClick={() =>
                                  handleUpdateObject(selectedObj.id, { data: { formulaTheme: t.id } })
                                }
                                className={`px-2 py-1.5 rounded-lg text-[11px] font-semibold border transition ${
                                  (selectedObj.data?.formulaTheme || 'academic') === t.id
                                    ? 'border-indigo-600 bg-indigo-50 text-indigo-800'
                                    : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                                }`}
                              >
                                {t.label}
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>
                    )}

                    {selectedObj.type === 'text' && (
                      <div className="space-y-3">
                        {/* 1-Click Style Presets */}
                        <div>
                          <label className="text-[11px] font-semibold text-slate-700 block mb-1">
                            Preset Gaya Teks
                          </label>
                          <div className="flex flex-wrap gap-1.5">
                            {TEXT_STYLE_PRESETS.map((preset) => (
                              <button
                                key={preset.id}
                                type="button"
                                onClick={() =>
                                  handleUpdateObject(selectedObj.id, { data: { ...preset.data } })
                                }
                                className="px-2 py-1 rounded-md border border-slate-200 bg-slate-50 hover:bg-indigo-50 hover:border-indigo-300 text-[11px] font-medium text-slate-700 transition"
                              >
                                {preset.label}
                              </button>
                            ))}
                          </div>
                        </div>

                        {/* Text Editor + Formatting Toolbar */}
                        <div>
                          <div className="flex items-center justify-between mb-1">
                            <label className="text-[11px] font-semibold text-slate-700">Isi Teks / Catatan</label>
                            <button
                              type="button"
                              onClick={() =>
                                setFormulaModal({
                                  open: true,
                                  mode: 'insert_inline',
                                  targetField: 'text',
                                  initialLatex: '',
                                })
                              }
                              className="text-[11px] font-semibold text-indigo-600 hover:text-indigo-800 inline-flex items-center gap-1"
                            >
                              <Sigma className="w-3 h-3" /> + Rumus Sains
                            </button>
                          </div>

                          <div className="flex items-center gap-1 mb-1.5 p-1 rounded-lg bg-slate-100 border border-slate-200">
                            <button
                              type="button"
                              onClick={() => handleApplyInlineTextFormat('bold')}
                              className="p-1.5 rounded hover:bg-white text-slate-700"
                              title="Tebal (**teks**)"
                            >
                              <Bold className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleApplyInlineTextFormat('italic')}
                              className="p-1.5 rounded hover:bg-white text-slate-700"
                              title="Miring (*teks*)"
                            >
                              <Italic className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleApplyInlineTextFormat('bullet')}
                              className="p-1.5 rounded hover:bg-white text-slate-700"
                              title="Daftar Poin (•)"
                            >
                              <List className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleApplyInlineTextFormat('numbered')}
                              className="p-1.5 rounded hover:bg-white text-slate-700"
                              title="Daftar Bernomor (1. 2. 3.)"
                            >
                              <ListOrdered className="w-3.5 h-3.5" />
                            </button>
                            <div className="h-4 w-px bg-slate-300 mx-0.5" />
                            {(
                              [
                                { id: 'left', icon: AlignLeft, label: 'Rata Kiri' },
                                { id: 'center', icon: AlignCenter, label: 'Rata Tengah' },
                                { id: 'right', icon: AlignRight, label: 'Rata Kanan' },
                                { id: 'justify', icon: AlignJustify, label: 'Rata Kiri-Kanan' },
                              ] as const
                            ).map((al) => {
                              const Icon = al.icon;
                              const active = (selectedObj.data?.textAlign || 'left') === al.id;
                              return (
                                <button
                                  key={al.id}
                                  type="button"
                                  onClick={() =>
                                    handleUpdateObject(selectedObj.id, { data: { textAlign: al.id } })
                                  }
                                  className={`p-1.5 rounded ${
                                    active
                                      ? 'bg-indigo-600 text-white shadow-2xs'
                                      : 'hover:bg-white text-slate-700'
                                  }`}
                                  title={al.label}
                                >
                                  <Icon className="w-3.5 h-3.5" />
                                </button>
                              );
                            })}
                          </div>

                          <textarea
                            ref={textEditorRef}
                            rows={6}
                            dir={selectedObj.data?.textDir || (selectedObj.data?.fontFamily === 'arabic' ? 'rtl' : 'ltr')}
                            value={selectedObj.data?.text || ''}
                            onChange={(e) => handleUpdateObject(selectedObj.id, { data: { text: e.target.value } })}
                            placeholder="Tulis teks materi, poin ringkasan, atau rumus inline $...$ di sini..."
                            className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                          />
                        </div>

                        {/* Font Size Slider */}
                        <div>
                          <div className="flex items-center justify-between text-[11px] text-slate-600 mb-1">
                            <span className="font-semibold">Ukuran Huruf</span>
                            <span className="font-mono font-bold text-slate-800">
                              {selectedObj.data?.fontSize || 13}px
                            </span>
                          </div>
                          <input
                            type="range"
                            min={10}
                            max={42}
                            value={selectedObj.data?.fontSize || 13}
                            onChange={(e) =>
                              handleUpdateObject(selectedObj.id, { data: { fontSize: Number(e.target.value) } })
                            }
                            className="w-full accent-indigo-600"
                          />
                        </div>

                        {/* Font Family, Weight, Line Height */}
                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <label className="text-[11px] text-slate-600 block mb-0.5">Jenis Huruf</label>
                            <select
                              value={selectedObj.data?.fontFamily || 'sans'}
                              onChange={(e) => {
                                const fam = e.target.value as 'sans' | 'serif' | 'mono' | 'arabic';
                                handleUpdateObject(selectedObj.id, {
                                  data: {
                                    fontFamily: fam,
                                    textDir: fam === 'arabic' ? 'rtl' : 'ltr',
                                    ...(fam === 'arabic' ? { textAlign: 'right' } : {}),
                                  },
                                });
                              }}
                              className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
                            >
                              <option value="sans">Sans (Modern)</option>
                              <option value="serif">Serif (Buku Cetak)</option>
                              <option value="mono">Monospace (Kode)</option>
                              <option value="arabic">Arab / RTL</option>
                            </select>
                          </div>
                          <div>
                            <label className="text-[11px] text-slate-600 block mb-0.5">Ketebalan</label>
                            <select
                              value={selectedObj.data?.fontWeight || 'medium'}
                              onChange={(e) =>
                                handleUpdateObject(selectedObj.id, {
                                  data: { fontWeight: e.target.value as 'normal' | 'medium' | 'semibold' | 'bold' },
                                })
                              }
                              className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
                            >
                              <option value="normal">Normal</option>
                              <option value="medium">Medium</option>
                              <option value="semibold">Semi Tebal</option>
                              <option value="bold">Tebal (Bold)</option>
                            </select>
                          </div>
                          <div>
                            <label className="text-[11px] text-slate-600 block mb-0.5">Jarak Baris</label>
                            <select
                              value={selectedObj.data?.lineHeight || 'normal'}
                              onChange={(e) =>
                                handleUpdateObject(selectedObj.id, {
                                  data: { lineHeight: e.target.value as 'tight' | 'normal' | 'relaxed' },
                                })
                              }
                              className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
                            >
                              <option value="tight">Rapat</option>
                              <option value="normal">Normal</option>
                              <option value="relaxed">Lega</option>
                            </select>
                          </div>
                          <div>
                            <label className="text-[11px] text-slate-600 block mb-0.5">Gaya Bingkai</label>
                            <select
                              value={selectedObj.data?.borderStyle || (selectedObj.data?.bgTransparent ? 'none' : 'subtle')}
                              onChange={(e) =>
                                handleUpdateObject(selectedObj.id, {
                                  data: { borderStyle: e.target.value as 'subtle' | 'solid' | 'accent-left' | 'none' },
                                })
                              }
                              className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
                            >
                              <option value="none">Tanpa Bingkai</option>
                              <option value="subtle">Tipis Halus</option>
                              <option value="solid">Bingkai Tegas</option>
                              <option value="accent-left">Aksen Garis Kiri</option>
                            </select>
                          </div>
                        </div>

                        {/* Background Transparency & Colors */}
                        <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer pt-0.5">
                          <input
                            type="checkbox"
                            checked={Boolean(selectedObj.data?.bgTransparent)}
                            onChange={(e) =>
                              handleUpdateObject(selectedObj.id, {
                                data: {
                                  bgTransparent: e.target.checked,
                                  ...(e.target.checked ? { borderStyle: 'none' } : {}),
                                },
                              })
                            }
                            className="rounded accent-indigo-600"
                          />
                          <span>Latar Transparan (menyatu di atas halaman PDF)</span>
                        </label>

                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <label className="text-[11px] text-slate-600">Warna Latar</label>
                            <input
                              type="color"
                              disabled={Boolean(selectedObj.data?.bgTransparent)}
                              value={selectedObj.data?.bgColor || '#eef2ff'}
                              onChange={(e) =>
                                handleUpdateObject(selectedObj.id, {
                                  data: { bgColor: e.target.value, bgTransparent: false },
                                })
                              }
                              className="w-full h-8 rounded cursor-pointer border border-slate-200 disabled:opacity-40"
                            />
                          </div>
                          <div>
                            <label className="text-[11px] text-slate-600">Warna Teks</label>
                            <input
                              type="color"
                              value={selectedObj.data?.textColor || '#1e1b4b'}
                              onChange={(e) => handleUpdateObject(selectedObj.id, { data: { textColor: e.target.value } })}
                              className="w-full h-8 rounded cursor-pointer border border-slate-200"
                            />
                          </div>
                        </div>
                      </div>
                    )}

                    {selectedObj.type === 'button' && (
                      <>
                        <div>
                          <label className="text-[11px] font-semibold text-slate-700">Label Tombol</label>
                          <input
                            type="text"
                            value={selectedObj.data?.label || ''}
                            onChange={(e) => handleUpdateObject(selectedObj.id, { data: { label: e.target.value } })}
                            className="w-full mt-1 px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                          />
                        </div>
                        <div>
                          <label className="text-[11px] font-semibold text-slate-700">Aksi Saat Diklik</label>
                          <select
                            value={selectedObj.data?.actionType || 'popup'}
                            onChange={(e) =>
                              handleUpdateObject(selectedObj.id, {
                                data: { actionType: e.target.value as 'popup' | 'link' | 'jump_page' },
                              })
                            }
                            className="w-full mt-1 px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                          >
                            <option value="popup">Buka Popup Penjelasan / Mini-Kuis</option>
                            <option value="jump_page">Loncat ke Halaman Tertentu</option>
                            <option value="link">Buka Tautan Web (URL)</option>
                          </select>
                        </div>
                        {(selectedObj.data?.actionType || 'popup') === 'popup' && (
                          <>
                            <div>
                              <label className="text-[11px] font-semibold text-slate-700">Judul Popup</label>
                              <input
                                type="text"
                                value={selectedObj.data?.popupTitle || ''}
                                onChange={(e) => handleUpdateObject(selectedObj.id, { data: { popupTitle: e.target.value } })}
                                className="w-full mt-1 px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                              />
                            </div>
                            <div>
                              <div className="flex items-center justify-between">
                                <label className="text-[11px] font-semibold text-slate-700">Isi Penjelasan / Pembahasan</label>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setFormulaModal({
                                      open: true,
                                      mode: 'insert_inline',
                                      targetField: 'popupContent',
                                      initialLatex: '',
                                    })
                                  }
                                  className="text-[11px] font-semibold text-indigo-600 hover:text-indigo-800 inline-flex items-center gap-1"
                                >
                                  <Sigma className="w-3 h-3" /> + Rumus
                                </button>
                              </div>
                              <textarea
                                rows={4}
                                value={selectedObj.data?.popupContent || ''}
                                onChange={(e) => handleUpdateObject(selectedObj.id, { data: { popupContent: e.target.value } })}
                                className="w-full mt-1 px-2.5 py-2 text-xs border border-slate-300 rounded-lg"
                              />
                            </div>
                          </>
                        )}
                        {selectedObj.data?.actionType === 'jump_page' && (
                          <div>
                            <label className="text-[11px] font-semibold text-slate-700">Nomor Halaman Tujuan</label>
                            <input
                              type="number"
                              min={1}
                              max={pages.length}
                              value={selectedObj.data?.targetPage || 1}
                              onChange={(e) => handleUpdateObject(selectedObj.id, { data: { targetPage: Number(e.target.value) } })}
                              className="w-full mt-1 px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                            />
                          </div>
                        )}
                        {selectedObj.data?.actionType === 'link' && (
                          <div>
                            <label className="text-[11px] font-semibold text-slate-700">URL Tujuan (https://...)</label>
                            <input
                              type="url"
                              value={selectedObj.data?.targetUrl || ''}
                              onChange={(e) => handleUpdateObject(selectedObj.id, { data: { targetUrl: e.target.value } })}
                              className="w-full mt-1 px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                            />
                          </div>
                        )}
                      </>
                    )}

                    {selectedObj.type === 'video' && (
                      <div className="space-y-2.5">
                        <div>
                          <label className="text-[11px] font-semibold text-slate-700">Judul Video</label>
                          <input
                            type="text"
                            value={selectedObj.data?.title || ''}
                            onChange={(e) => handleUpdateObject(selectedObj.id, { data: { title: e.target.value } })}
                            placeholder="Contoh: Penjelasan Hukum II Newton"
                            className="w-full mt-1 px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                          />
                        </div>
                        <div>
                          <label className="text-[11px] font-semibold text-slate-700">
                            Link Video Embed (YouTube / Google Drive / Vimeo)
                          </label>
                          <input
                            type="url"
                            value={selectedObj.data?.url || ''}
                            onChange={(e) => handleUpdateObject(selectedObj.id, { data: { url: e.target.value } })}
                            placeholder="https://youtu.be/... atau https://drive.google.com/file/d/..."
                            className="w-full mt-1 px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                          />
                          {selectedObj.data?.url ? (
                            (() => {
                              const resolved = resolveVideoEmbed(selectedObj.data.url);
                              return resolved ? (
                                <p className="mt-1 text-[11px] font-semibold text-emerald-700 flex items-center gap-1">
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  Terdeteksi: {resolved.providerLabel} (Siap Diputar)
                                </p>
                              ) : (
                                <p className="mt-1 text-[11px] font-medium text-red-600">
                                  URL belum didukung. Gunakan tautan YouTube, Google Drive, atau Vimeo.
                                </p>
                              );
                            })()
                          ) : null}
                        </div>
                        <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-100 text-[11px] text-rose-800 leading-relaxed">
                          <strong>Tips Hemat Server:</strong> Unggah video ke YouTube (setel <em>Unlisted / Tidak Publik</em>) atau Google Drive (<em>Siapa saja yang memiliki link</em>), lalu tempel tautannya di sini agar pemutaran cepat &amp; tidak memakan ruang server sekolah.
                        </div>
                      </div>
                    )}

                    {(selectedObj.type === 'image' || selectedObj.type === 'audio') && (
                      <div className="space-y-2.5">
                        <input
                          ref={mediaInputRef}
                          type="file"
                          accept={
                            selectedObj.type === 'image'
                              ? 'image/png,image/jpeg,image/webp,image/gif'
                              : 'audio/mpeg,audio/wav,audio/ogg,audio/webm'
                          }
                          className="hidden"
                          onChange={handleMediaUploadForSelected}
                        />
                        <button
                          type="button"
                          disabled={uploadingAsset}
                          onClick={() => mediaInputRef.current?.click()}
                          className="w-full py-2 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 text-xs font-semibold flex items-center justify-center gap-1.5"
                        >
                          {uploadingAsset ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                          Unggah File {selectedObj.type.toUpperCase()}
                        </button>
                        <div>
                          <label className="text-[11px] text-slate-600">Atau Tempel URL Media</label>
                          <input
                            type="text"
                            value={selectedObj.data?.url || ''}
                            onChange={(e) => handleUpdateObject(selectedObj.id, { data: { url: e.target.value } })}
                            placeholder="/uploads/... atau https://..."
                            className="w-full mt-1 px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                          />
                        </div>
                        {assets.filter((a) => a.type === selectedObj.type).length > 0 && (
                          <div>
                            <p className="text-[11px] font-semibold text-slate-600 mb-1">Aset Buku Tersimpan:</p>
                            <div className="space-y-1 max-h-28 overflow-y-auto">
                              {assets
                                .filter((a) => a.type === selectedObj.type)
                                .map((a) => (
                                  <button
                                    key={a.id}
                                    type="button"
                                    onClick={() => handleUpdateObject(selectedObj.id, { data: { url: a.url, title: a.name } })}
                                    className="w-full text-left px-2 py-1 rounded bg-slate-50 hover:bg-indigo-50 text-[11px] truncate border border-slate-200"
                                  >
                                    {a.name}
                                  </button>
                                ))}
                            </div>
                          </div>
                        )}
                      </div>
                    )}

                    {(selectedObj.type === 'canvas' || selectedObj.type === 'simulation_iframe') && (
                      <div className="space-y-2.5">
                        <div>
                          <label className="text-[11px] font-semibold text-slate-700">Judul Widget Simulasi</label>
                          <input
                            type="text"
                            value={selectedObj.data?.title || ''}
                            onChange={(e) => handleUpdateObject(selectedObj.id, { data: { title: e.target.value } })}
                            className="w-full mt-1 px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                          />
                        </div>
                        {selectedObj.type === 'canvas' && (
                          <div>
                            <label className="text-[11px] font-semibold text-slate-700">Jenis Simulasi</label>
                            <select
                              value={selectedObj.component || 'physics.newton'}
                              onChange={(e) => handleUpdateObject(selectedObj.id, { component: e.target.value })}
                              className="w-full mt-1 px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                            >
                              {AVAILABLE_SIMULATIONS.filter((s) => s.kind === 'canvas').map((s) => (
                                <option key={s.id} value={s.id}>{s.label}</option>
                              ))}
                            </select>
                          </div>
                        )}
                        {selectedObj.type === 'simulation_iframe' && (
                          <div className="space-y-2.5">
                            <div>
                              <label className="text-[11px] font-semibold text-slate-700">
                                Pilih Katalog Lab Virtual (Gratis)
                              </label>
                              <select
                                value={selectedObj.data?.src || '/simulations/precision-measurement.html'}
                                onChange={(e) => {
                                  const picked = AVAILABLE_SIMULATIONS.find(
                                    (s) => s.kind === 'simulation_iframe' && s.src === e.target.value
                                  );
                                  handleUpdateObject(selectedObj.id, {
                                    data: {
                                      src: e.target.value,
                                      title: picked ? picked.label : selectedObj.data?.title,
                                    },
                                  });
                                }}
                                className="w-full mt-1 px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                              >
                                {AVAILABLE_SIMULATIONS.filter((s) => s.kind === 'simulation_iframe').map((s) => (
                                  <option key={s.id} value={s.src}>
                                    [{s.subject}] {s.label}
                                  </option>
                                ))}
                                {!AVAILABLE_SIMULATIONS.some(
                                  (s) => s.kind === 'simulation_iframe' && s.src === selectedObj.data?.src
                                ) && (
                                  <option value={selectedObj.data?.src || ''}>
                                    URL Kustom (PhET / MolView / GeoGebra / Desmos)
                                  </option>
                                )}
                              </select>
                            </div>
                            <div>
                              <label className="text-[11px] font-semibold text-slate-700">
                                Atau Tempel Link Simulasi Resmi
                              </label>
                              <input
                                type="url"
                                value={selectedObj.data?.src || ''}
                                onChange={(e) => handleUpdateObject(selectedObj.id, { data: { src: e.target.value } })}
                                placeholder="https://phet.colorado.edu/... / molview.org / geogebra.org / desmos.com"
                                className="w-full mt-1 px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                              />
                              {selectedObj.data?.src ? (
                                (() => {
                                  const resolved = resolveSimulationEmbedUrl(selectedObj.data.src);
                                  return resolved ? (
                                    <p className="mt-1 text-[11px] font-semibold text-emerald-700 flex items-center gap-1">
                                      <CheckCircle2 className="w-3.5 h-3.5" />
                                      Terverifikasi: {resolved.providerLabel}
                                    </p>
                                  ) : (
                                    <p className="mt-1 text-[11px] font-medium text-red-600">
                                      Domain tidak diizinkan demi keamanan. Gunakan PhET Colorado, MolView 3D, GeoGebra, Desmos, atau Lab Lokal EduOS.
                                    </p>
                                  );
                                })()
                              ) : null}
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )
              ) : (
                /* PURE-BYOK AI AUTHORING PANEL */
                <div className="space-y-4">
                  <div className="p-3 rounded-xl bg-violet-50 border border-violet-200 text-xs text-violet-900">
                    <p className="font-bold flex items-center gap-1.5 mb-1">
                      <Sparkles className="w-3.5 h-3.5 text-violet-600" />
                      Asisten AI Buku (Pure BYOK)
                    </p>
                    <p className="text-[11px] text-violet-700 leading-relaxed">
                      Menggunakan Gemini API Key milik sekolah. Teks halaman {activePageNum} PDF otomatis dibaca oleh AI.
                    </p>
                  </div>

                  <div>
                    <label className="text-[11px] font-semibold text-slate-600">
                      Catatan Konteks Halaman (Opsional jika kanvas kosong)
                    </label>
                    <textarea
                      rows={2}
                      value={manualPageText}
                      onChange={(e) => setManualPageText(e.target.value)}
                      placeholder="Kosongkan untuk auto-ekstrak teks dari PDF halaman aktif..."
                      className="w-full mt-1 px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      disabled={aiLoading}
                      onClick={() => runAiAssist('analyze_page')}
                      className="px-2.5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-[11px] font-semibold"
                    >
                      Analisis Halaman
                    </button>
                    <button
                      type="button"
                      disabled={aiLoading}
                      onClick={() => runAiAssist('recommend_interactive')}
                      className="px-2.5 py-2 rounded-lg bg-violet-600 hover:bg-violet-700 disabled:opacity-50 text-white text-[11px] font-semibold"
                    >
                      Ide Interaktif
                    </button>
                  </div>

                  {/* Direct Prompt Generator */}
                  <div className="pt-2 border-t border-slate-100 space-y-2">
                    <label className="text-[11px] font-bold text-slate-700">
                      Buat Objek Interaktif dari Instruksi
                    </label>
                    <textarea
                      rows={2}
                      value={aiPrompt}
                      onChange={(e) => setAiPrompt(e.target.value)}
                      placeholder="Contoh: Buatkan tombol popup latihan 2 soal + pembahasan materi halaman ini"
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                    />
                    <button
                      type="button"
                      disabled={aiLoading || !aiPrompt.trim()}
                      onClick={() => runAiAssist('generate_object')}
                      className="w-full py-2 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-xs font-semibold flex items-center justify-center gap-1.5"
                    >
                      {aiLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Wand2 className="w-3.5 h-3.5" />}
                      Generate &amp; Pasang di Halaman {activePageNum}
                    </button>
                  </div>

                  {aiError && (
                    <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs flex items-start gap-2">
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>{aiError}</span>
                    </div>
                  )}

                  {aiAnalysis && (
                    <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-slate-800">Hasil Analisis Halaman</span>
                        {aiAnalysis.difficulty && (
                          <span className="px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-700 text-[10px] font-semibold">
                            {aiAnalysis.difficulty}
                          </span>
                        )}
                      </div>
                      <ScienceRichText text={aiAnalysis.summary} className="text-slate-600 leading-relaxed" />
                      {Array.isArray(aiAnalysis.keyConcepts) && aiAnalysis.keyConcepts.length > 0 && (
                        <div className="flex flex-wrap gap-1">
                          {aiAnalysis.keyConcepts.map((c: string, idx: number) => (
                            <span key={idx} className="px-2 py-0.5 rounded bg-white border border-slate-200 text-[10px] font-medium text-slate-700">
                              {c}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {aiRecommendations.length > 0 && (
                    <div className="space-y-2">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                        Rekomendasi Siap Pasang ({aiRecommendations.length})
                      </p>
                      {aiRecommendations.map((rec, idx) => (
                        <div key={idx} className="p-3 rounded-xl bg-white border border-violet-200 shadow-2xs space-y-1.5">
                          <p className="text-xs font-bold text-slate-800">{rec.title}</p>
                          <ScienceRichText text={rec.reason} className="text-[11px] text-slate-600" />
                          <button
                            type="button"
                            onClick={() => applyAiRecommendation(rec)}
                            className="w-full py-1.5 rounded-lg bg-violet-50 hover:bg-violet-100 text-violet-700 text-[11px] font-bold border border-violet-200"
                          >
                            + Pasang ke Halaman {activePageNum}
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {showPreview && (
        <FlipbookReaderModal
          bookId={bookId}
          tenantId={tenantId}
          viewAs="teacher"
          onClose={() => setShowPreview(false)}
        />
      )}

      {showEntitlementsModal && (
        <div
          className="fixed inset-0 z-[70] bg-black/60 flex items-center justify-center p-4"
          onClick={() => setShowEntitlementsModal(false)}
        >
          <div
            className="bg-white rounded-2xl shadow-2xl max-w-lg w-full max-h-[82vh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h3 className="font-bold text-slate-900 text-sm">Penerima Lisensi Permanen Buku</h3>
                <p className="text-[11px] text-slate-500">
                  Hanya siswa/alumni di daftar aktif di bawah ini yang dapat membuka buku setelah lulus.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowEntitlementsModal(false)}
                className="p-1 rounded-lg hover:bg-slate-100 text-slate-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 overflow-y-auto space-y-4">
              {book?.roomId && (
                <button
                  type="button"
                  disabled={grantingRoom}
                  onClick={() => handleEntitlementAction('grant_room')}
                  className="w-full py-2.5 px-4 rounded-xl bg-violet-600 hover:bg-violet-700 disabled:opacity-50 text-white text-xs font-bold"
                >
                  {grantingRoom
                    ? 'Memproses...'
                    : `Berikan Lisensi ke Semua Siswa Aktif Kelas ${entitlementsData?.roomClassName || book.className || ''}`}
                </button>
              )}

              {loadingEntitlements ? (
                <div className="py-8 flex justify-center">
                  <Loader2 className="w-6 h-6 animate-spin text-violet-600" />
                </div>
              ) : !entitlementsData?.entitlements?.length ? (
                <div className="p-6 text-center text-xs text-slate-500 bg-slate-50 rounded-xl border border-dashed border-slate-200">
                  Belum ada siswa atau alumni yang diberi lisensi baca permanen untuk buku ini.
                </div>
              ) : (
                <div className="space-y-2">
                  {entitlementsData.entitlements.map((e: any) => (
                    <div
                      key={e.id}
                      className="flex items-center justify-between gap-2 p-3 rounded-xl border border-slate-200 bg-slate-50/50"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-slate-900 truncate flex items-center gap-1.5">
                          <span>{e.userName}</span>
                          {e.userStatus === 'graduated' && (
                            <span className="px-1.5 py-0.5 rounded bg-violet-100 text-violet-800 text-[10px] font-semibold">
                              Alumni
                            </span>
                          )}
                        </p>
                        <p className="text-[11px] text-slate-500 truncate">
                          {e.userEmail} • {e.grantType === 'purchased' ? 'Dibeli' : 'Lisensi Kelas'}
                        </p>
                      </div>
                      {e.status === 'active' ? (
                        <button
                          type="button"
                          disabled={grantingRoom}
                          onClick={() => handleEntitlementAction('revoke_user', e.userId)}
                          className="px-2.5 py-1 rounded-lg bg-red-50 hover:bg-red-100 text-red-700 text-[11px] font-semibold shrink-0"
                        >
                          Cabut
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={grantingRoom}
                          onClick={() => handleEntitlementAction('grant_user', e.userId)}
                          className="px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-[11px] font-semibold shrink-0"
                        >
                          Aktifkan
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
      <ScienceFormulaBuilderModal
        isOpen={formulaModal.open}
        mode={formulaModal.mode}
        initialLatex={formulaModal.initialLatex}
        initialCaption={formulaModal.initialCaption}
        onClose={() => setFormulaModal((prev) => ({ ...prev, open: false }))}
        onApply={({ latex, caption, displayMode }) => {
          if (!selectedObj) return;
          if (formulaModal.mode === 'formula') {
            handleUpdateObject(selectedObj.id, {
              data: { latex, caption: caption || '' },
            });
          } else {
            const wrapped = displayMode ? `\n$$${latex}$$\n` : ` $${latex}$ `;
            if (formulaModal.targetField === 'popupContent') {
              const prevText = selectedObj.data?.popupContent || '';
              handleUpdateObject(selectedObj.id, {
                data: { popupContent: prevText + wrapped },
              });
            } else {
              const prevText = selectedObj.data?.text || '';
              handleUpdateObject(selectedObj.id, {
                data: { text: prevText + wrapped },
              });
            }
          }
        }}
      />
    </div>
  );
};

export default BookEditorStudioModal;
