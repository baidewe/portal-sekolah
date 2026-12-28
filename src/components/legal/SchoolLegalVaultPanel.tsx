import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  Clock,
  Download,
  Edit3,
  Eye,
  FileImage,
  FileText,
  Lock,
  Plus,
  Printer,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  Unlock,
  Upload,
  X,
} from 'lucide-react';
import { useVirtualMode } from '../../contexts/VirtualModeContext';
import {
  computeCoreLegalChecklist,
  computeVaultExpiryState,
  formatFileSizeCompact,
  SCHOOL_LEGAL_CATEGORIES,
  SCHOOL_LEGAL_CATEGORY_MAP,
  type SchoolLegalCategory,
  type SchoolLegalVaultDoc,
} from '../../domains/legal/schoolLegalVaultUtils';

interface SchoolLegalVaultPanelProps {
  tenantId: string;
  mode: 'principal' | 'tu';
  schoolName?: string;
}

export default function SchoolLegalVaultPanel({
  tenantId,
  mode,
  schoolName,
}: SchoolLegalVaultPanelProps) {
  const { isVirtualMode } = useVirtualMode();
  const isPrincipalMode = mode === 'principal';

  const [docs, setDocs] = useState<SchoolLegalVaultDoc[]>([]);
  const [canManage, setCanManage] = useState<boolean>(isPrincipalMode);
  const [loading, setLoading] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [noticeMsg, setNoticeMsg] = useState<string>('');
  const [busyId, setBusyId] = useState<string | null>(null);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [filterCategory, setFilterCategory] = useState<string>('ALL');
  const [filterScope, setFilterScope] = useState<'ALL' | 'SECRET' | 'TU_SHARED' | 'ALERT'>('ALL');

  // Upload / Edit Modal state (Principal only)
  const [showFormModal, setShowFormModal] = useState(false);
  const [editingDoc, setEditingDoc] = useState<SchoolLegalVaultDoc | null>(null);
  const [formCategory, setFormCategory] = useState<SchoolLegalCategory>('KEMENKUMHAM');
  const [formTitle, setFormTitle] = useState('');
  const [formDocNumber, setFormDocNumber] = useState('');
  const [formIssuer, setFormIssuer] = useState('');
  const [formIssuedDate, setFormIssuedDate] = useState('');
  const [formIsPermanent, setFormIsPermanent] = useState(true);
  const [formExpiresAt, setFormExpiresAt] = useState('');
  const [formNotes, setFormNotes] = useState('');
  const [formAllowTuRead, setFormAllowTuRead] = useState(false);
  const [formFile, setFormFile] = useState<File | null>(null);
  const [savingForm, setSavingForm] = useState(false);
  const [formError, setFormError] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Preview Modal state
  const [previewDoc, setPreviewDoc] = useState<SchoolLegalVaultDoc | null>(null);
  const [printingId, setPrintingId] = useState<string | null>(null);

  const flashNotice = (msg: string) => {
    setNoticeMsg(msg);
    window.setTimeout(() => setNoticeMsg(''), 4500);
  };

  const getFileEndpointUrl = useCallback(
    (docId: string, download = false) => {
      const params = new URLSearchParams();
      if (tenantId) params.set('tenantId', tenantId);
      if (download) params.set('download', '1');
      return `/api/legal-vault/docs/${encodeURIComponent(docId)}/file?${params.toString()}`;
    },
    [tenantId]
  );

  const loadDocs = useCallback(async () => {
    if (isVirtualMode) {
      setLoading(false);
      setDocs([]);
      return;
    }
    setLoading(true);
    setErrorMsg('');
    try {
      const params = new URLSearchParams();
      if (tenantId) params.set('tenantId', tenantId);
      if (!isPrincipalMode) params.set('scope', 'tu');
      const qs = params.toString() ? `?${params.toString()}` : '';
      const res = await fetch(`/api/legal-vault/docs${qs}`, { credentials: 'include' });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        setErrorMsg(json?.error || 'Gagal memuat Brankas Legalitas Sekolah.');
        setDocs([]);
        return;
      }
      setDocs(Array.isArray(json.docs) ? json.docs : []);
      setCanManage(Boolean(json.canManage) && isPrincipalMode);
    } catch {
      setErrorMsg('Koneksi ke server gagal saat memuat dokumen legal sekolah.');
    } finally {
      setLoading(false);
    }
  }, [isVirtualMode, tenantId, isPrincipalMode]);

  useEffect(() => {
    void loadDocs();
  }, [loadDocs]);

  const checklist = useMemo(() => computeCoreLegalChecklist(docs), [docs]);

  const filteredDocs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return docs.filter((d) => {
      if (filterCategory !== 'ALL' && d.category !== filterCategory) return false;
      if (filterScope === 'SECRET' && d.allowTuRead) return false;
      if (filterScope === 'TU_SHARED' && !d.allowTuRead) return false;
      if (filterScope === 'ALERT') {
        const exp = computeVaultExpiryState(d);
        if (exp.status !== 'EXPIRING_SOON' && exp.status !== 'EXPIRED') return false;
      }
      if (!q) return true;
      const catLabel = SCHOOL_LEGAL_CATEGORY_MAP[d.category]?.label || d.category;
      return [d.title, d.docNumber, d.issuer, d.notes, d.fileName, catLabel]
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [docs, filterCategory, filterScope, searchQuery]);

  const openCreateModal = (presetCategory?: SchoolLegalCategory) => {
    const cat = presetCategory || 'KEMENKUMHAM';
    const meta = SCHOOL_LEGAL_CATEGORY_MAP[cat];
    setEditingDoc(null);
    setFormCategory(cat);
    setFormTitle('');
    setFormDocNumber('');
    setFormIssuer('');
    setFormIssuedDate('');
    setFormIsPermanent(meta?.defaultPermanent ?? true);
    setFormExpiresAt('');
    setFormNotes('');
    setFormAllowTuRead(false);
    setFormFile(null);
    setFormError('');
    if (fileInputRef.current) fileInputRef.current.value = '';
    setShowFormModal(true);
  };

  const openEditModal = (item: SchoolLegalVaultDoc) => {
    setEditingDoc(item);
    setFormCategory(item.category);
    setFormTitle(item.title);
    setFormDocNumber(item.docNumber);
    setFormIssuer(item.issuer);
    setFormIssuedDate(item.issuedDate);
    setFormIsPermanent(item.isPermanent);
    setFormExpiresAt(item.expiresAt);
    setFormNotes(item.notes);
    setFormAllowTuRead(item.allowTuRead);
    setFormFile(null);
    setFormError('');
    if (fileInputRef.current) fileInputRef.current.value = '';
    setShowFormModal(true);
  };

  const handleCategoryChange = (nextCat: SchoolLegalCategory) => {
    setFormCategory(nextCat);
    if (!editingDoc) {
      const meta = SCHOOL_LEGAL_CATEGORY_MAP[nextCat];
      if (meta) {
        setFormIsPermanent(meta.defaultPermanent);
        if (meta.defaultPermanent) setFormExpiresAt('');
      }
    }
  };

  const handleSubmitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage) return;
    setFormError('');

    if (!formTitle.trim()) {
      setFormError('Judul dokumen wajib diisi.');
      return;
    }
    if (!editingDoc && !formFile) {
      setFormError('Pilih berkas scan/PDF (PDF, JPG, PNG, atau WEBP) terlebih dahulu.');
      return;
    }
    if (formFile && formFile.size > 15 * 1024 * 1024) {
      setFormError('Ukuran berkas melebihi batas maksimal 15 MB.');
      return;
    }

    setSavingForm(true);
    try {
      const fd = new FormData();
      if (tenantId) fd.append('tenantId', tenantId);
      fd.append('category', formCategory);
      fd.append('title', formTitle.trim());
      fd.append('docNumber', formDocNumber.trim());
      fd.append('issuer', formIssuer.trim());
      fd.append('issuedDate', formIssuedDate.trim());
      fd.append('isPermanent', formIsPermanent ? 'true' : 'false');
      fd.append('expiresAt', formIsPermanent ? '' : formExpiresAt.trim());
      fd.append('notes', formNotes.trim());
      fd.append('allowTuRead', formAllowTuRead ? 'true' : 'false');
      if (formFile) {
        fd.append('file', formFile);
      }

      const url = editingDoc
        ? `/api/legal-vault/docs/${encodeURIComponent(editingDoc.id)}`
        : '/api/legal-vault/docs';
      const method = editingDoc ? 'PUT' : 'POST';

      const res = await fetch(url, {
        method,
        credentials: 'include',
        body: fd,
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        setFormError(json?.error || 'Gagal menyimpan dokumen legal sekolah.');
        return;
      }

      setShowFormModal(false);
      flashNotice(
        editingDoc
          ? `Dokumen "${formTitle.trim()}" berhasil diperbarui.`
          : `Dokumen "${formTitle.trim()}" berhasil diarsipkan di Brankas Privat Sekolah.`
      );
      await loadDocs();
    } catch {
      setFormError('Terjadi kesalahan jaringan saat mengunggah dokumen.');
    } finally {
      setSavingForm(false);
    }
  };

  const handleToggleTuAccess = async (item: SchoolLegalVaultDoc) => {
    if (!canManage) return;
    const nextAllow = !item.allowTuRead;
    setBusyId(item.id);
    try {
      const res = await fetch(`/api/legal-vault/docs/${encodeURIComponent(item.id)}/tu-access`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ tenantId, allowTuRead: nextAllow }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        window.alert(json?.error || 'Gagal mengubah izin akses TU.');
        return;
      }
      setDocs((prev) =>
        prev.map((d) => (d.id === item.id ? { ...d, allowTuRead: nextAllow } : d))
      );
      flashNotice(
        nextAllow
          ? `Staf TU kini diizinkan melihat & mencetak "${item.title}".`
          : `Izin TU dicabut — "${item.title}" kembali berstatus Rahasia Khusus KS.`
      );
    } catch {
      window.alert('Gagal menghubungi server.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteDoc = async (item: SchoolLegalVaultDoc) => {
    if (!canManage) return;
    if (
      !window.confirm(
        `Hapus permanen dokumen "${item.title}" beserta berkas fisiknya dari Brankas Legal Sekolah?`
      )
    ) {
      return;
    }
    setBusyId(item.id);
    try {
      const qs = tenantId ? `?tenantId=${encodeURIComponent(tenantId)}` : '';
      const res = await fetch(`/api/legal-vault/docs/${encodeURIComponent(item.id)}${qs}`, {
        method: 'DELETE',
        credentials: 'include',
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        window.alert(json?.error || 'Gagal menghapus dokumen.');
        return;
      }
      setDocs((prev) => prev.filter((d) => d.id !== item.id));
      if (previewDoc?.id === item.id) setPreviewDoc(null);
      flashNotice(`Dokumen "${item.title}" telah dihapus dari Brankas Legal Sekolah.`);
    } catch {
      window.alert('Gagal menghubungi server.');
    } finally {
      setBusyId(null);
    }
  };

  const handlePrintDocument = async (item: SchoolLegalVaultDoc) => {
    setPrintingId(item.id);
    try {
      const res = await fetch(getFileEndpointUrl(item.id, false), { credentials: 'include' });
      if (!res.ok) {
        window.alert('Gagal membuka dokumen untuk dicetak. Pastikan Anda memiliki izin akses.');
        return;
      }
      const blob = await res.blob();
      const blobUrl = URL.createObjectURL(blob);

      if (item.fileMime.startsWith('image/')) {
        const win = window.open('', '_blank', 'width=900,height=1100');
        if (!win) {
          URL.revokeObjectURL(blobUrl);
          window.alert('Pop-up diblokir browser. Izinkan pop-up untuk mencetak dokumen.');
          return;
        }
        const safeTitle = item.title.replace(/[<>&"]/g, '');
        win.document.write(`<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <title>${safeTitle}</title>
    <style>
      @page { margin: 10mm; }
      body { margin: 0; display: flex; align-items: center; justify-content: center; min-height: 100vh; background: #fff; }
      img { max-width: 100%; max-height: 100vh; object-fit: contain; }
    </style>
  </head>
  <body>
    <img src="${blobUrl}" alt="${safeTitle}" onload="setTimeout(function(){ window.focus(); window.print(); }, 250);" />
  </body>
</html>`);
        win.document.close();
        win.onafterprint = () => {
          URL.revokeObjectURL(blobUrl);
        };
      } else {
        // PDF: print cleanly via hidden iframe with safe fallback to new tab
        const iframe = document.createElement('iframe');
        iframe.style.position = 'fixed';
        iframe.style.right = '0';
        iframe.style.bottom = '0';
        iframe.style.width = '0';
        iframe.style.height = '0';
        iframe.style.border = '0';
        iframe.src = blobUrl;
        iframe.onload = () => {
          window.setTimeout(() => {
            try {
              iframe.contentWindow?.focus();
              iframe.contentWindow?.print();
            } catch {
              window.open(blobUrl, '_blank');
            }
            window.setTimeout(() => {
              if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
              URL.revokeObjectURL(blobUrl);
            }, 60_000);
          }, 300);
        };
        document.body.appendChild(iframe);
      }
    } catch {
      window.alert('Terjadi kesalahan saat menyiapkan cetak dokumen.');
    } finally {
      setPrintingId(null);
    }
  };

  const formatIdDate = (iso?: string) => {
    if (!iso) return '-';
    const match = iso.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!match) return iso;
    const d = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
    return d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
  };

  if (isVirtualMode) {
    return (
      <div className="bg-white rounded-2xl border border-neutral-200 p-8 text-center space-y-3">
        <div className="w-11 h-11 rounded-xl bg-amber-50 border border-amber-200 text-amber-700 flex items-center justify-center mx-auto">
          <Lock className="w-5 h-5" strokeWidth={1.5} />
        </div>
        <h4 className="text-base font-semibold text-neutral-900">
          Brankas Legalitas Sekolah Dinonaktifkan pada Mode Sandbox
        </h4>
        <p className="text-xs text-neutral-600 max-w-md mx-auto leading-relaxed">
          Demi keamanan dokumen rahasia lembaga (SK Kemenkumham, NPSN, IOS, Sertifikat Tanah, dan Akreditasi),
          berkas legal institusi tidak pernah disalin ke Mode Virtual (Sandbox). Nonaktifkan Sandbox untuk mengakses
          Brankas Legal Live.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Top Vault Header & Stats */}
      <div className="bg-white rounded-2xl border border-neutral-200/90 p-5 shadow-[0_1px_2px_rgba(0,0,0,0.03)] space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 text-xs font-medium text-neutral-600">
              <Building2 className="w-4 h-4 text-blue-700" strokeWidth={1.5} />
              <span>
                {canManage
                  ? 'Brankas Privat Kepala Sekolah · Penyimpanan Terproteksi Sesi (Non-Publik)'
                  : 'Akses Baca & Cetak Staf TU · Berdasarkan Izin Kepala Sekolah'}
              </span>
            </div>
            <h4 className="text-lg font-semibold text-neutral-900">
              Brankas Legalitas Institusi {schoolName ? `— ${schoolName}` : 'Sekolah'}
            </h4>
            <p className="text-xs text-neutral-500 max-w-2xl leading-relaxed">
              {canManage
                ? 'Arsipkan SK Kemenkumham, Akta Yayasan, NPSN, Izin Operasional (IOS), Sertifikat Akreditasi, Status Tanah, dan NPWP secara aman. Atur izin Lihat & Cetak untuk Staf TU per dokumen.'
                : 'Menampilkan dokumen legalitas sekolah yang telah diizinkan oleh Kepala Sekolah untuk keperluan administrasi, akreditasi, atau cetak resmi.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void loadDocs()}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-neutral-200 bg-white hover:bg-neutral-50 text-xs font-medium text-neutral-700 transition-colors"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} strokeWidth={1.5} />
              <span>Muat Ulang</span>
            </button>
            {canManage && (
              <button
                type="button"
                onClick={() => openCreateModal()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-medium transition-colors"
              >
                <Plus className="w-4 h-4" strokeWidth={1.75} />
                <span>Unggah Dokumen Legal</span>
              </button>
            )}
          </div>
        </div>

        {/* Summary Counters */}
        {canManage && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
            <div className="rounded-xl border border-neutral-200/80 bg-neutral-50/70 px-3.5 py-2.5">
              <div className="text-[11px] font-medium text-neutral-500">Kelengkapan Inti</div>
              <div className="font-mono tabular-nums text-lg font-semibold text-neutral-900 mt-0.5">
                {checklist.completedCount}/{checklist.totalCoreCount}
              </div>
            </div>
            <div className="rounded-xl border border-neutral-200/80 bg-neutral-50/70 px-3.5 py-2.5">
              <div className="text-[11px] font-medium text-neutral-500">Total Dokumen Terarsip</div>
              <div className="font-mono tabular-nums text-lg font-semibold text-neutral-900 mt-0.5">
                {docs.length}
              </div>
            </div>
            <div
              className={`rounded-xl border px-3.5 py-2.5 ${
                checklist.expiredCount > 0
                  ? 'border-red-200 bg-red-50/70'
                  : checklist.expiringCount > 0
                    ? 'border-amber-200 bg-amber-50/70'
                    : 'border-neutral-200/80 bg-neutral-50/70'
              }`}
            >
              <div className="text-[11px] font-medium text-neutral-600">Masa Berlaku Perlu Cek</div>
              <div
                className={`font-mono tabular-nums text-lg font-semibold mt-0.5 ${
                  checklist.expiredCount > 0
                    ? 'text-red-700'
                    : checklist.expiringCount > 0
                      ? 'text-amber-700'
                      : 'text-emerald-700'
                }`}
              >
                {checklist.expiringCount + checklist.expiredCount}
              </div>
            </div>
            <div className="rounded-xl border border-neutral-200/80 bg-neutral-50/70 px-3.5 py-2.5">
              <div className="text-[11px] font-medium text-neutral-500">Diizinkan ke Staf TU</div>
              <div className="font-mono tabular-nums text-lg font-semibold text-blue-700 mt-0.5">
                {checklist.tuSharedCount}
              </div>
            </div>
          </div>
        )}

        {/* Core 7 Institutional Documents Checklist (Principal Only) */}
        {canManage && (
          <div className="pt-3 border-t border-neutral-100">
            <div className="text-xs font-medium text-neutral-600 mb-2">
              Checklist Dokumen Wajib Institusi (klik item kosong untuk langsung mengunggah):
            </div>
            <div className="flex flex-wrap gap-2">
              {checklist.items.map((item) => (
                <button
                  key={item.category}
                  type="button"
                  onClick={() => {
                    if (item.hasDocument) {
                      setFilterCategory((prev) => (prev === item.category ? 'ALL' : item.category));
                    } else {
                      openCreateModal(item.category);
                    }
                  }}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                    item.hasExpiringOrExpired
                      ? 'bg-amber-50 border-amber-300 text-amber-900 hover:bg-amber-100'
                      : item.hasDocument
                        ? 'bg-emerald-50/80 border-emerald-200 text-emerald-800 hover:bg-emerald-100'
                        : 'bg-white border-dashed border-neutral-300 text-neutral-600 hover:border-blue-400 hover:text-blue-700'
                  } ${filterCategory === item.category ? 'ring-2 ring-blue-500/40' : ''}`}
                  title={item.label}
                >
                  {item.hasExpiringOrExpired ? (
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" strokeWidth={1.75} />
                  ) : item.hasDocument ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" strokeWidth={1.75} />
                  ) : (
                    <Plus className="w-3.5 h-3.5 text-neutral-400 shrink-0" strokeWidth={1.75} />
                  )}
                  <span>{item.shortLabel}</span>
                  {item.count > 0 && (
                    <span className="font-mono text-[11px] opacity-80">({item.count})</span>
                  )}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Feedback banners */}
      {noticeMsg && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-medium flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" strokeWidth={1.75} />
          <span>{noticeMsg}</span>
        </div>
      )}
      {errorMsg && (
        <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs font-medium flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" strokeWidth={1.75} />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Filter & Search Toolbar */}
      <div className="bg-white rounded-2xl border border-neutral-200/90 p-4 space-y-4 shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
        <div className="flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" strokeWidth={1.5} />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari judul, nomor SK, instansi penerbit..."
              className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-neutral-200 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={filterCategory}
              onChange={(e) => setFilterCategory(e.target.value)}
              className="px-3 py-2 text-xs rounded-lg border border-neutral-200 bg-white text-neutral-700 font-medium focus:outline-none focus:ring-2 focus:ring-blue-500/30"
            >
              <option value="ALL">Semua Kategori</option>
              {SCHOOL_LEGAL_CATEGORIES.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.shortLabel}
                </option>
              ))}
            </select>

            {canManage && (
              <select
                value={filterScope}
                onChange={(e) => setFilterScope(e.target.value as any)}
                className="px-3 py-2 text-xs rounded-lg border border-neutral-200 bg-white text-neutral-700 font-medium focus:outline-none focus:ring-2 focus:ring-blue-500/30"
              >
                <option value="ALL">Semua Status &amp; Izin</option>
                <option value="SECRET">Khusus KS (Rahasia)</option>
                <option value="TU_SHARED">Diizinkan ke TU</option>
                <option value="ALERT">Akan Habis / Kedaluwarsa</option>
              </select>
            )}
          </div>
        </div>

        {/* Document List */}
        {loading ? (
          <div className="py-12 text-center text-xs text-neutral-500">
            Memuat dokumen brankas legalitas sekolah...
          </div>
        ) : filteredDocs.length === 0 ? (
          <div className="py-12 px-4 text-center border border-dashed border-neutral-200 rounded-xl bg-neutral-50/50 space-y-2">
            <ShieldCheck className="w-8 h-8 text-neutral-300 mx-auto" strokeWidth={1.5} />
            <p className="text-sm font-medium text-neutral-700">
              {docs.length === 0
                ? canManage
                  ? 'Belum ada dokumen legalitas sekolah yang diunggah'
                  : 'Belum ada dokumen legal sekolah yang diizinkan Kepala Sekolah untuk TU'
                : 'Tidak ada dokumen yang cocok dengan filter pencarian'}
            </p>
            <p className="text-xs text-neutral-500 max-w-md mx-auto">
              {docs.length === 0 && canManage
                ? 'Mulai unggah scan PDF/foto SK Kemenkumham, NPSN, Izin Operasional (IOS), Sertifikat Akreditasi, atau Status Tanah.'
                : docs.length === 0
                  ? 'Minta Kepala Sekolah mengaktifkan izin "Lihat & Cetak TU" pada dokumen yang diperlukan.'
                  : 'Coba ubah kata kunci atau pilih "Semua Kategori".'}
            </p>
          </div>
        ) : (
          <div className="divide-y divide-neutral-100 border border-neutral-200/80 rounded-xl overflow-hidden">
            {filteredDocs.map((item) => {
              const catMeta = SCHOOL_LEGAL_CATEGORY_MAP[item.category];
              const expiry = computeVaultExpiryState(item);
              const isPdf = item.fileMime === 'application/pdf';
              const isBusy = busyId === item.id;

              const expiryBadgeClass =
                expiry.status === 'EXPIRED'
                  ? 'bg-red-50 text-red-700 border-red-200'
                  : expiry.status === 'EXPIRING_SOON'
                    ? 'bg-amber-50 text-amber-800 border-amber-200'
                    : expiry.status === 'PERMANENT'
                      ? 'bg-neutral-100 text-neutral-700 border-neutral-200'
                      : expiry.status === 'ACTIVE'
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        : 'bg-neutral-50 text-neutral-500 border-neutral-200';

              return (
                <div
                  key={item.id}
                  className="p-4 bg-white hover:bg-neutral-50/60 transition-colors flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                >
                  <div className="flex items-start gap-3.5 min-w-0 flex-1">
                    <div
                      className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${
                        isPdf
                          ? 'bg-red-50/70 border-red-200/80 text-red-700'
                          : 'bg-blue-50/70 border-blue-200/80 text-blue-700'
                      }`}
                    >
                      {isPdf ? (
                        <FileText className="w-5 h-5" strokeWidth={1.5} />
                      ) : (
                        <FileImage className="w-5 h-5" strokeWidth={1.5} />
                      )}
                    </div>

                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="px-2 py-0.5 rounded-md bg-blue-50 border border-blue-200/80 text-blue-800 text-[11px] font-medium">
                          {catMeta?.shortLabel || item.category}
                        </span>
                        <span className={`px-2 py-0.5 rounded-md border text-[11px] font-medium ${expiryBadgeClass}`}>
                          {expiry.label}
                        </span>
                        {!canManage && (
                          <span className="px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-medium">
                            Izin KS: Lihat &amp; Cetak
                          </span>
                        )}
                      </div>

                      <h5 className="text-sm font-semibold text-neutral-900 leading-snug">{item.title}</h5>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-neutral-500">
                        {item.docNumber && (
                          <span>
                            No: <strong className="font-mono text-neutral-700">{item.docNumber}</strong>
                          </span>
                        )}
                        {item.issuer && <span>Penerbit: {item.issuer}</span>}
                        {item.issuedDate && <span>Terbit: {formatIdDate(item.issuedDate)}</span>}
                        {!item.isPermanent && item.expiresAt && (
                          <span className="inline-flex items-center gap-1">
                            <Clock className="w-3 h-3" strokeWidth={1.5} />
                            Berlaku s.d. {formatIdDate(item.expiresAt)}
                          </span>
                        )}
                        <span className="font-mono text-[11px] text-neutral-400">
                          {item.fileName} ({formatFileSizeCompact(item.fileSize)})
                        </span>
                      </div>

                      {item.notes && (
                        <p className="text-xs text-neutral-600 bg-neutral-50 border border-neutral-200/70 rounded-lg px-2.5 py-1.5 mt-1">
                          {item.notes}
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Right Actions & TU Access Toggle */}
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {canManage && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleToggleTuAccess(item)}
                        title={
                          item.allowTuRead
                            ? 'Klik untuk mencabut izin TU (kembali Khusus KS)'
                            : 'Klik untuk mengizinkan Staf TU melihat & mencetak dokumen ini'
                        }
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors ${
                          item.allowTuRead
                            ? 'bg-emerald-50 border-emerald-300 text-emerald-800 hover:bg-emerald-100'
                            : 'bg-neutral-50 border-neutral-200 text-neutral-700 hover:bg-neutral-100'
                        }`}
                      >
                        {item.allowTuRead ? (
                          <>
                            <Unlock className="w-3.5 h-3.5 text-emerald-600" strokeWidth={1.75} />
                            <span>Izin TU: Aktif</span>
                          </>
                        ) : (
                          <>
                            <Lock className="w-3.5 h-3.5 text-neutral-500" strokeWidth={1.75} />
                            <span>Khusus KS</span>
                          </>
                        )}
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => setPreviewDoc(item)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-neutral-200 bg-white hover:bg-neutral-50 text-xs font-medium text-neutral-700 transition-colors"
                    >
                      <Eye className="w-3.5 h-3.5" strokeWidth={1.5} />
                      <span>Lihat</span>
                    </button>

                    <button
                      type="button"
                      disabled={printingId === item.id}
                      onClick={() => void handlePrintDocument(item)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-blue-200 bg-blue-50/70 hover:bg-blue-100/80 text-xs font-medium text-blue-800 transition-colors"
                    >
                      <Printer className="w-3.5 h-3.5" strokeWidth={1.5} />
                      <span>{printingId === item.id ? 'Menyiapkan...' : 'Cetak'}</span>
                    </button>

                    <a
                      href={getFileEndpointUrl(item.id, true)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-neutral-200 bg-white hover:bg-neutral-50 text-xs font-medium text-neutral-700 transition-colors"
                    >
                      <Download className="w-3.5 h-3.5" strokeWidth={1.5} />
                      <span>Unduh</span>
                    </a>

                    {canManage && (
                      <>
                        <button
                          type="button"
                          onClick={() => openEditModal(item)}
                          className="p-1.5 rounded-lg border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-600 hover:text-blue-700 transition-colors"
                          title="Edit Metadata / Ganti File"
                        >
                          <Edit3 className="w-3.5 h-3.5" strokeWidth={1.5} />
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleDeleteDoc(item)}
                          className="p-1.5 rounded-lg border border-neutral-200 bg-white hover:bg-red-50 text-neutral-500 hover:text-red-700 hover:border-red-200 transition-colors"
                          title="Hapus Dokumen"
                        >
                          <Trash2 className="w-3.5 h-3.5" strokeWidth={1.5} />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* =================================================================
          MODAL: UPLOAD / EDIT DOCUMENT (PRINCIPAL ONLY)
         ================================================================= */}
      {showFormModal && canManage && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-neutral-200 shadow-xl w-full max-w-xl max-h-[90vh] overflow-y-auto">
            <div className="px-5 py-4 border-b border-neutral-200 flex items-center justify-between">
              <div>
                <h4 className="text-base font-semibold text-neutral-900">
                  {editingDoc ? 'Perbarui Dokumen Legal Sekolah' : 'Unggah Dokumen Legalitas Sekolah'}
                </h4>
                <p className="text-xs text-neutral-500 mt-0.5">
                  Berkas disimpan di brankas privat server (tidak dapat diakses tanpa login &amp; izin KS).
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowFormModal(false)}
                className="p-1.5 rounded-lg text-neutral-400 hover:text-neutral-700 hover:bg-neutral-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmitForm} className="p-5 space-y-4">
              {formError && (
                <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800 font-medium">
                  {formError}
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-neutral-700 mb-1">
                  Kategori Dokumen Legal *
                </label>
                <select
                  value={formCategory}
                  onChange={(e) => handleCategoryChange(e.target.value as SchoolLegalCategory)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-neutral-300 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                >
                  {SCHOOL_LEGAL_CATEGORIES.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.label}
                    </option>
                  ))}
                </select>
                <p className="text-[11px] text-neutral-500 mt-1">
                  {SCHOOL_LEGAL_CATEGORY_MAP[formCategory]?.description}
                </p>
              </div>

              <div>
                <label className="block text-xs font-medium text-neutral-700 mb-1">
                  Judul Dokumen *
                </label>
                <input
                  type="text"
                  required
                  value={formTitle}
                  onChange={(e) => setFormTitle(e.target.value)}
                  placeholder="Mis. SK Kemenkumham Yayasan / Sertifikat Akreditasi A / SHM Tanah Sekolah"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-neutral-300 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-neutral-700 mb-1">
                    Nomor SK / Sertifikat
                  </label>
                  <input
                    type="text"
                    value={formDocNumber}
                    onChange={(e) => setFormDocNumber(e.target.value)}
                    placeholder="Mis. AHU-001234.AH.01.04"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-neutral-300 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-neutral-700 mb-1">
                    Instansi Penerbit
                  </label>
                  <input
                    type="text"
                    value={formIssuer}
                    onChange={(e) => setFormIssuer(e.target.value)}
                    placeholder="Mis. Kemenkumham RI / BAN-S/M / BPN"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-neutral-300 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-start">
                <div>
                  <label className="block text-xs font-medium text-neutral-700 mb-1">
                    Tanggal Terbit / Penetapan
                  </label>
                  <input
                    type="date"
                    value={formIssuedDate}
                    onChange={(e) => setFormIssuedDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-neutral-300 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-neutral-700 mb-1">
                    Masa Berlaku Dokumen
                  </label>
                  <label className="flex items-center gap-2 text-xs text-neutral-700 mb-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={formIsPermanent}
                      onChange={(e) => {
                        setFormIsPermanent(e.target.checked);
                        if (e.target.checked) setFormExpiresAt('');
                      }}
                      className="rounded border-neutral-300 text-blue-600 focus:ring-blue-500"
                    />
                    <span>Berlaku permanen / seumur hidup</span>
                  </label>
                  {!formIsPermanent && (
                    <input
                      type="date"
                      value={formExpiresAt}
                      onChange={(e) => setFormExpiresAt(e.target.value)}
                      className="w-full px-3 py-2 text-sm rounded-lg border border-neutral-300 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                    />
                  )}
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-neutral-700 mb-1">
                  Catatan / Lokasi Berkas Fisik (Opsional)
                </label>
                <textarea
                  rows={2}
                  value={formNotes}
                  onChange={(e) => setFormNotes(e.target.value)}
                  placeholder="Mis. Berkas asli tersimpan di brankas kantor KS map biru..."
                  className="w-full px-3 py-2 text-sm rounded-lg border border-neutral-300 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                />
              </div>

              {/* File Upload */}
              <div>
                <label className="block text-xs font-medium text-neutral-700 mb-1">
                  Berkas Scan / PDF {editingDoc ? '(Kosongkan jika tidak mengganti file)' : '*'}
                </label>
                <div className="border border-dashed border-neutral-300 rounded-xl p-3.5 bg-neutral-50/70">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp"
                    onChange={(e) => setFormFile(e.target.files?.[0] || null)}
                    className="block w-full text-xs text-neutral-600 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-medium file:bg-blue-50 file:text-blue-700 hover:file:bg-blue-100"
                  />
                  <p className="text-[11px] text-neutral-500 mt-1.5">
                    Format didukung: PDF, JPG, PNG, WEBP · Maksimal 15 MB.
                    {editingDoc && (
                      <span className="block text-neutral-600 mt-0.5">
                        File saat ini: <strong className="font-mono">{editingDoc.fileName}</strong>
                      </span>
                    )}
                  </p>
                </div>
              </div>

              {/* TU Read & Print Permission Toggle */}
              <div className="p-3.5 rounded-xl border border-neutral-200 bg-neutral-50/80">
                <label className="flex items-start gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formAllowTuRead}
                    onChange={(e) => setFormAllowTuRead(e.target.checked)}
                    className="mt-0.5 rounded border-neutral-300 text-blue-600 focus:ring-blue-500"
                  />
                  <div className="text-xs">
                    <div className="font-semibold text-neutral-800">
                      Izinkan Staf TU Melihat &amp; Mencetak Dokumen Ini
                    </div>
                    <p className="text-neutral-500 mt-0.5 leading-relaxed">
                      Jika tidak dicentang, dokumen bersifat <strong>Rahasia Khusus Kepala Sekolah</strong>.
                      Aktifkan hanya untuk dokumen administrasi yang perlu dilihat/dicetak TU (mis. NPSN, IOS,
                      Sertifikat Akreditasi).
                    </p>
                  </div>
                </label>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-neutral-100">
                <button
                  type="button"
                  onClick={() => setShowFormModal(false)}
                  className="px-4 py-2 rounded-lg border border-neutral-200 bg-white hover:bg-neutral-50 text-xs font-medium text-neutral-700"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingForm}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white text-xs font-medium"
                >
                  <Upload className="w-3.5 h-3.5" strokeWidth={1.75} />
                  <span>{savingForm ? 'Menyimpan...' : editingDoc ? 'Simpan Perubahan' : 'Simpan ke Brankas'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* =================================================================
          MODAL: SECURE INLINE PREVIEW & PRINT (KS + AUTHORIZED TU)
         ================================================================= */}
      {previewDoc && (
        <div className="fixed inset-0 z-50 bg-black/65 flex items-center justify-center p-3 sm:p-6">
          <div className="bg-white rounded-2xl border border-neutral-200 shadow-2xl w-full max-w-5xl h-[88vh] flex flex-col overflow-hidden">
            <div className="px-5 py-3.5 border-b border-neutral-200 flex flex-wrap items-center justify-between gap-3 bg-neutral-50">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="px-2 py-0.5 rounded bg-blue-100 text-blue-800 text-[11px] font-medium">
                    {SCHOOL_LEGAL_CATEGORY_MAP[previewDoc.category]?.shortLabel || previewDoc.category}
                  </span>
                  <h4 className="text-sm font-semibold text-neutral-900 truncate">{previewDoc.title}</h4>
                </div>
                <p className="text-xs text-neutral-500 mt-0.5 truncate">
                  {previewDoc.docNumber ? `No: ${previewDoc.docNumber} · ` : ''}
                  {previewDoc.issuer ? `${previewDoc.issuer} · ` : ''}
                  {previewDoc.fileName}
                </p>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={printingId === previewDoc.id}
                  onClick={() => void handlePrintDocument(previewDoc)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-medium"
                >
                  <Printer className="w-3.5 h-3.5" strokeWidth={1.5} />
                  <span>{printingId === previewDoc.id ? 'Menyiapkan...' : 'Cetak'}</span>
                </button>
                <a
                  href={getFileEndpointUrl(previewDoc.id, true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-neutral-300 bg-white hover:bg-neutral-50 text-xs font-medium text-neutral-700"
                >
                  <Download className="w-3.5 h-3.5" strokeWidth={1.5} />
                  <span>Unduh</span>
                </a>
                <button
                  type="button"
                  onClick={() => setPreviewDoc(null)}
                  className="p-1.5 rounded-lg text-neutral-500 hover:text-neutral-900 hover:bg-neutral-200/70"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 bg-neutral-100 overflow-auto flex items-center justify-center p-2 sm:p-4">
              {previewDoc.fileMime.startsWith('image/') ? (
                <img
                  src={getFileEndpointUrl(previewDoc.id, false)}
                  alt={previewDoc.title}
                  className="max-w-full max-h-full object-contain rounded-lg shadow-sm bg-white"
                />
              ) : (
                <iframe
                  src={getFileEndpointUrl(previewDoc.id, false)}
                  title={previewDoc.title}
                  className="w-full h-full rounded-lg bg-white border border-neutral-200"
                />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
