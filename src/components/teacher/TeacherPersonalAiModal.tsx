import React, { useEffect, useState, useCallback } from 'react';
import {
  Key,
  Sparkles,
  X,
  Eye,
  EyeOff,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  Trash2,
  ExternalLink,
  HelpCircle,
  ShieldCheck,
} from 'lucide-react';
import { useTenant } from '../../foundation/tenant/TenantContext';
import { useVirtualMode } from '../../contexts/VirtualModeContext';

interface SupportedModel {
  id: string;
  label: string;
}

interface PersonalAiState {
  personalAi: {
    configured: boolean;
    maskedKey: string | null;
    model: string;
    updatedAt: string | null;
  };
  schoolAi: {
    configured: boolean;
    model: string;
  };
  activeSource: 'personal' | 'school' | 'none';
  usageThisMonth: {
    monthKey: string;
    personalRequests: number;
    schoolRequests: number;
  };
}

const DEFAULT_MODELS: SupportedModel[] = [
  { id: 'auto', label: 'Otomatis Pintar (Disarankan — Pro/Flash untuk RPP & LKPD, Flash-Lite untuk ringan)' },
  { id: 'gemini-2.5-pro', label: 'Gemini 2.5 Pro (Penalaran Tertinggi — SVG, HOTS & MIPA)' },
  { id: 'gemini-pro-latest', label: 'Gemini Pro Terbaru (Alias Resmi Google)' },
  { id: 'gemini-2.5-flash', label: 'Gemini 2.5 Flash (Cepat & Akurat)' },
  { id: 'gemini-flash-latest', label: 'Gemini Flash Terbaru (Alias Resmi Google)' },
  { id: 'gemini-2.5-flash-lite', label: 'Gemini 2.5 Flash-Lite (Paling Hemat Kuota)' },
  { id: 'gemini-flash-lite-latest', label: 'Gemini Flash-Lite Terbaru (Alias Resmi Google)' },
];

async function parseJsonSafe(res: Response, fallback: string) {
  const ct = (res.headers.get('content-type') || '').toLowerCase();
  if (!ct.includes('application/json')) {
    throw new Error('Server belum merespons JSON. Muat ulang halaman atau restart server.');
  }
  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.success) {
    throw new Error(json?.error || fallback);
  }
  return json;
}

export default function TeacherPersonalAiButton() {
  const { activeTenant } = useTenant();
  const { isVirtualMode } = useVirtualMode();
  const tenantId = activeTenant?.id || '';

  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState<PersonalAiState | null>(null);
  const [supportedModels, setSupportedModels] = useState<SupportedModel[]>(DEFAULT_MODELS);
  const [loading, setLoading] = useState(false);

  const [apiKeyInput, setApiKeyInput] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [selectedModel, setSelectedModel] = useState('auto');
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [showGuide, setShowGuide] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const loadStatus = useCallback(async () => {
    if (!tenantId && !isVirtualMode) return;
    setLoading(true);
    try {
      const qs = tenantId ? `?tenantId=${encodeURIComponent(tenantId)}` : '';
      const res = await fetch(`/api/tenant-integrations/personal-ai${qs}`, {
        credentials: 'include',
      });
      const json = await parseJsonSafe(res, 'Gagal memuat status API Key AI.');
      setStatus({
        personalAi: json.personalAi,
        schoolAi: json.schoolAi,
        activeSource: json.activeSource,
        usageThisMonth: json.usageThisMonth,
      });
      if (Array.isArray(json.supportedModels) && json.supportedModels.length > 0) {
        setSupportedModels(json.supportedModels);
      }
      setSelectedModel(json.personalAi?.model || 'auto');
    } catch {
      // keep silent in header button; error shown if modal opened & retried
    } finally {
      setLoading(false);
    }
  }, [tenantId, isVirtualMode]);

  useEffect(() => {
    loadStatus();
  }, [loadStatus]);

  const handleOpen = () => {
    setFeedback(null);
    setOpen(true);
    loadStatus();
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/tenant-integrations/personal-ai', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          tenantId,
          geminiApiKey: apiKeyInput.trim() || undefined,
          model: selectedModel,
        }),
      });
      const json = await parseJsonSafe(res, 'Gagal menyimpan API Key pribadi.');
      setApiKeyInput('');
      setShowKey(false);
      setFeedback({ type: 'success', text: json.message || 'API Key pribadi tersimpan.' });
      await loadStatus();
    } catch (err: any) {
      setFeedback({ type: 'error', text: err.message || 'Gagal menyimpan API Key pribadi.' });
    } finally {
      setSaving(false);
    }
  };

  const handleTest = async () => {
    setTesting(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/tenant-integrations/personal-ai/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          tenantId,
          geminiApiKey: apiKeyInput.trim() || undefined,
          model: selectedModel,
        }),
      });
      const json = await parseJsonSafe(res, 'Tes koneksi API Key pribadi gagal.');
      setFeedback({ type: 'success', text: json.message || 'Koneksi Gemini AI berhasil.' });
    } catch (err: any) {
      setFeedback({ type: 'error', text: err.message || 'Tes koneksi gagal.' });
    } finally {
      setTesting(false);
    }
  };

  const handleDelete = async () => {
    if (!window.confirm('Hapus API Key pribadi Anda dan kembali menggunakan API Key sekolah?')) return;
    setDeleting(true);
    setFeedback(null);
    try {
      const qs = tenantId ? `?tenantId=${encodeURIComponent(tenantId)}` : '';
      const res = await fetch(`/api/tenant-integrations/personal-ai${qs}`, {
        method: 'DELETE',
        credentials: 'include',
      });
      const json = await parseJsonSafe(res, 'Gagal menghapus API Key pribadi.');
      setApiKeyInput('');
      setFeedback({ type: 'success', text: json.message || 'Kembali menggunakan API Key sekolah.' });
      await loadStatus();
    } catch (err: any) {
      setFeedback({ type: 'error', text: err.message || 'Gagal menghapus API Key pribadi.' });
    } finally {
      setDeleting(false);
    }
  };

  const activeSource = status?.activeSource || 'school';
  const pillStyle =
    activeSource === 'personal'
      ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
      : activeSource === 'school'
        ? 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
        : 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100';

  const pillLabel =
    activeSource === 'personal'
      ? 'AI: Key Pribadi'
      : activeSource === 'school'
        ? 'AI: Key Sekolah'
        : 'AI: Pasang Key';

  return (
    <>
      <button
        type="button"
        onClick={handleOpen}
        title="Atur Gemini API Key pribadi Anda (Prioritas 1 sebelum API Key sekolah)"
        className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border text-xs font-semibold transition-colors cursor-pointer shrink-0 ${pillStyle}`}
      >
        {activeSource === 'personal' ? (
          <Key className="w-3.5 h-3.5 text-emerald-600" />
        ) : (
          <Sparkles className="w-3.5 h-3.5 text-indigo-600" />
        )}
        <span>{pillLabel}</span>
      </button>

      {open && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setOpen(false)}
        >
          <div
            className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-lg overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
                  <Key className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900">API Key AI Pribadi (BYOK)</h3>
                  <p className="text-xs text-slate-500">
                    Opsional untuk Prota, Promes, RPP & Catatan Siswa — dienkripsi privat.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100"
                aria-label="Tutup"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Body */}
            <div className="p-5 space-y-4">
              {/* Active Priority Indicator */}
              <div className="grid grid-cols-2 gap-2.5">
                <div
                  className={`rounded-xl border p-3 ${
                    status?.personalAi?.configured
                      ? 'bg-emerald-50/70 border-emerald-200'
                      : 'bg-slate-50 border-slate-200'
                  }`}
                >
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                      Prioritas 1
                    </span>
                    {status?.personalAi?.configured && (
                      <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-emerald-600 text-white">
                        Aktif
                      </span>
                    )}
                  </div>
                  <p className="text-sm font-semibold text-slate-900">Key Pribadi Anda</p>
                  <p className="text-xs text-slate-500 mt-0.5 font-mono truncate">
                    {status?.personalAi?.configured ? status.personalAi.maskedKey : 'Belum dipasang'}
                  </p>
                </div>

                <div
                  className={`rounded-xl border p-3 ${
                    activeSource === 'school'
                      ? 'bg-indigo-50/70 border-indigo-200'
                      : 'bg-slate-50 border-slate-200'
                  }`}
                >
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                      Prioritas 2 (Fallback)
                    </span>
                    {activeSource === 'school' && (
                      <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-indigo-600 text-white">
                        Aktif
                      </span>
                    )}
                  </div>
                  <p className="text-sm font-semibold text-slate-900">Key Sekolah</p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {status?.schoolAi?.configured ? 'Tersedia otomatis' : 'Belum diatur Admin'}
                  </p>
                </div>
              </div>

              {feedback && (
                <div
                  className={`rounded-xl px-3.5 py-2.5 text-xs flex items-start gap-2 border ${
                    feedback.type === 'success'
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                      : 'bg-red-50 border-red-200 text-red-700'
                  }`}
                >
                  {feedback.type === 'success' ? (
                    <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-red-500" />
                  )}
                  <span>{feedback.text}</span>
                </div>
              )}

              <form onSubmit={handleSave} className="space-y-3.5">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-semibold text-slate-700">
                      Gemini API Key Pribadi
                    </label>
                    <button
                      type="button"
                      onClick={() => setShowGuide((v) => !v)}
                      className="text-xs text-indigo-600 hover:text-indigo-700 font-medium inline-flex items-center gap-1"
                    >
                      <HelpCircle className="w-3.5 h-3.5" />
                      <span>Cara dapat key gratis?</span>
                    </button>
                  </div>
                  <div className="relative">
                    <input
                      type={showKey ? 'text' : 'password'}
                      value={apiKeyInput}
                      onChange={(e) => setApiKeyInput(e.target.value)}
                      placeholder={
                        status?.personalAi?.configured
                          ? 'Kosongkan jika hanya mengganti model, atau tempel key baru...'
                          : 'Tempel Gemini API Key (AIza...)'
                      }
                      autoComplete="off"
                      className="w-full rounded-xl border border-slate-300 pl-3.5 pr-10 py-2.5 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                    />
                    <button
                      type="button"
                      onClick={() => setShowKey((v) => !v)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-1"
                      aria-label={showKey ? 'Sembunyikan API Key' : 'Tampilkan API Key'}
                    >
                      {showKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                {showGuide && (
                  <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 text-xs text-slate-600 space-y-1.5">
                    <p className="font-semibold text-slate-800">Langkah Membuat API Key Gratis:</p>
                    <ol className="list-decimal list-inside space-y-1">
                      <li>
                        Buka{' '}
                        <a
                          href="https://aistudio.google.com/apikey"
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-indigo-600 underline inline-flex items-center gap-0.5 font-medium"
                        >
                          Google AI Studio <ExternalLink className="w-3 h-3" />
                        </a>{' '}
                        dan login dengan akun <strong>belajar.id</strong> (atau akun{' '}
                        <strong>Gmail pribadi</strong> jika AI Studio dibatasi admin domain pusat).
                      </li>
                      <li>
                        Klik <strong>Create API key</strong> lalu salin kode yang diawali{' '}
                        <code className="bg-white px-1 rounded border border-slate-200">AIza...</code>
                      </li>
                      <li>Tempel di kolom atas, klik <strong>Tes Koneksi</strong>, lalu <strong>Simpan</strong>.</li>
                    </ol>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Pilihan Model Gemini
                  </label>
                  <select
                    value={selectedModel}
                    onChange={(e) => setSelectedModel(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                  >
                    {supportedModels.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleTest}
                      disabled={testing || saving || deleting || (!apiKeyInput.trim() && !status?.personalAi?.configured)}
                      className="px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 inline-flex items-center gap-1.5"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${testing ? 'animate-spin' : ''}`} />
                      <span>{testing ? 'Menguji...' : 'Tes Koneksi'}</span>
                    </button>

                    {status?.personalAi?.configured && (
                      <button
                        type="button"
                        onClick={handleDelete}
                        disabled={deleting || saving || testing}
                        className="px-3 py-2 rounded-xl border border-red-200 text-xs font-semibold text-red-600 hover:bg-red-50 disabled:opacity-50 inline-flex items-center gap-1.5"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Hapus</span>
                      </button>
                    )}
                  </div>

                  <button
                    type="submit"
                    disabled={saving || testing || deleting || (!apiKeyInput.trim() && !status?.personalAi?.configured)}
                    className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700 disabled:opacity-50"
                  >
                    {saving ? 'Menyimpan...' : 'Simpan Key Pribadi'}
                  </button>
                </div>
              </form>

              {/* Privacy & Monthly Personal Counter */}
              <div className="flex items-center justify-between text-[11px] text-slate-500 pt-1">
                <span className="inline-flex items-center gap-1">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                  Terenkripsi AES-256-GCM · Admin tidak dapat melihat key Anda
                </span>
                {status?.usageThisMonth && !loading && (
                  <span className="font-medium text-slate-600">
                    Bulan ini: {status.usageThisMonth.personalRequests} pribadi ·{' '}
                    {status.usageThisMonth.schoolRequests} sekolah
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
