import React, { useEffect, useState } from 'react';
import {
  Sparkles,
  MessageCircle,
  Key,
  ShieldCheck,
  Eye,
  EyeOff,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  Trash2,
  ExternalLink,
  HelpCircle,
  Activity,
  Send,
  Lock,
} from 'lucide-react';
import { useTenant } from '../../foundation/tenant/TenantContext';
import { useVirtualMode } from '../../contexts/VirtualModeContext';

interface SupportedModel {
  id: string;
  label: string;
}

interface IntegrationState {
  tenantId: string;
  schoolName: string;
  ai: {
    provider: string;
    model: string;
    configured: boolean;
    maskedKey: string | null;
    updatedAt: string | null;
    updatedBy: string | null;
  };
  whatsapp: {
    provider: string;
    configured: boolean;
    maskedToken: string | null;
    defaultGroupId: string;
    monthlyParentWaEnabled?: boolean;
    monthlyParentWaLastMonth?: string | null;
    monthlyParentWaLastCount?: number;
    portalBaseUrl?: string;
    updatedAt: string | null;
    updatedBy: string | null;
  };
  usageThisMonth: {
    monthKey: string;
    totalRequests: number;
    successRequests: number;
    byFeature: Record<string, number>;
    byKeySource?: Record<string, number>;
    personalKeyUsersCount?: number;
  };
}

const FEATURE_LABELS: Record<string, string> = {
  analyze_calendar: 'Analisis Kalender Akademik',
  generate_template: 'Pembuatan Template Surat TU',
  ai_ask_teacher: 'AI Guru (RPP & Soal)',
  ai_ask_student: 'AI Tutor Siswa',
  ai_ask_administration: 'AI Tata Usaha',
  ai_ask_curriculum: 'AI Kurikulum',
  ai_ask_finance: 'AI Keuangan',
  ai_ask_analytics: 'AI Analitik Kepala Sekolah',
  teacher_suggest_promes: 'AI Susun Prota & Promes',
  teacher_draft_document: 'AI Draft RPP / LKPD / Materi',
  teacher_draft_student_note: 'AI Catatan & Deskripsi Raport',
};

async function parseJsonSafe(res: Response, fallback: string) {
  const ct = (res.headers.get('content-type') || '').toLowerCase();
  if (!ct.includes('application/json')) {
    throw new Error(
      'Endpoint /api/tenant-integrations belum aktif di server. Restart server Node.js (Ctrl+C lalu jalankan ulang npm run dev / npm start).'
    );
  }
  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.success) {
    throw new Error(json?.error || fallback);
  }
  return json;
}

export default function TenantIntegrationsPanel() {
  const { activeTenant } = useTenant();
  const { isVirtualMode } = useVirtualMode();
  const [integration, setIntegration] = useState<IntegrationState | null>(null);
  const tenantId = activeTenant?.id || integration?.tenantId || '';

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [supportedModels, setSupportedModels] = useState<SupportedModel[]>([
    { id: 'auto', label: 'Otomatis Pintar (Disarankan — Pro/Flash untuk RPP & LKPD, Flash-Lite untuk ringan)' },
    { id: 'gemini-2.5-pro', label: 'Gemini 2.5 Pro (Penalaran Tertinggi — SVG, HOTS & MIPA Presisi)' },
    { id: 'gemini-pro-latest', label: 'Gemini Pro Terbaru (Alias Resmi Google)' },
    { id: 'gemini-2.5-flash', label: 'Gemini 2.5 Flash (Cepat & Akurat — Seimbang)' },
    { id: 'gemini-flash-latest', label: 'Gemini Flash Terbaru (Alias Resmi Google)' },
    { id: 'gemini-2.5-flash-lite', label: 'Gemini 2.5 Flash-Lite (Paling Hemat Kuota)' },
    { id: 'gemini-flash-lite-latest', label: 'Gemini Flash-Lite Terbaru (Alias Resmi Google)' },
  ]);

  // AI form states
  const [geminiApiKey, setGeminiApiKey] = useState('');
  const [showGeminiKey, setShowGeminiKey] = useState(false);
  const [selectedModel, setSelectedModel] = useState('auto');
  const [savingAi, setSavingAi] = useState(false);
  const [testingAi, setTestingAi] = useState(false);
  const [aiFeedback, setAiFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [showAiGuide, setShowAiGuide] = useState(false);

  // WhatsApp form states
  const [fonnteToken, setFonnteToken] = useState('');
  const [showFonnteToken, setShowFonnteToken] = useState(false);
  const [defaultGroupId, setDefaultGroupId] = useState('');
  const [monthlyParentWaEnabled, setMonthlyParentWaEnabled] = useState(false);
  const [portalBaseUrl, setPortalBaseUrl] = useState('');
  const [waTestTarget, setWaTestTarget] = useState('');
  const [savingWa, setSavingWa] = useState(false);
  const [testingWa, setTestingWa] = useState(false);
  const [waFeedback, setWaFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [showWaGuide, setShowWaGuide] = useState(false);
  const [monthlyPreview, setMonthlyPreview] = useState<{
    monthLabel: string;
    portalUrl: string;
    totalStudents: number;
    matchedParentCount: number;
    sampleMessage: string;
  } | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [dispatchingMonthly, setDispatchingMonthly] = useState(false);

  const loadIntegration = async () => {
    if (!tenantId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setLoadError('');
    try {
      const res = await fetch(`/api/tenant-integrations?tenantId=${encodeURIComponent(tenantId)}`, {
        credentials: 'include',
      });
      const json = await parseJsonSafe(res, 'Gagal memuat integrasi sekolah.');
      setIntegration(json.integration);
      if (Array.isArray(json.supportedModels) && json.supportedModels.length > 0) {
        setSupportedModels(json.supportedModels);
      }
      setSelectedModel(json.integration?.ai?.model || 'auto');
      setDefaultGroupId(json.integration?.whatsapp?.defaultGroupId || '');
      setMonthlyParentWaEnabled(Boolean(json.integration?.whatsapp?.monthlyParentWaEnabled));
      setPortalBaseUrl(json.integration?.whatsapp?.portalBaseUrl || '');
    } catch (err: any) {
      setLoadError(err.message || 'Gagal memuat status integrasi.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadIntegration();
  }, [tenantId]);

  const handleSaveAi = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tenantId) {
      setAiFeedback({
        type: 'error',
        text: 'Identitas sekolah (tenantId) belum termuat. Klik tombol segarkan di kanan atas atau muat ulang halaman.',
      });
      return;
    }
    if (isVirtualMode) {
      setAiFeedback({
        type: 'error',
        text: 'Mode Virtual sedang aktif sehingga penyimpanan kunci ke brankas MySQL diblokir otomatis demi keamanan. Matikan Mode Virtual (Kembali ke Live) untuk menyimpan API Key secara permanen.',
      });
      return;
    }
    const cleanKey = geminiApiKey.replace(/['"\s]/g, '').trim();
    setSavingAi(true);
    setAiFeedback(null);
    try {
      const res = await fetch('/api/tenant-integrations/ai', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          tenantId,
          geminiApiKey: cleanKey || undefined,
          model: selectedModel,
        }),
      });
      const json = await parseJsonSafe(res, 'Gagal menyimpan konfigurasi AI.');
      setGeminiApiKey('');
      setShowGeminiKey(false);
      setAiFeedback({ type: 'success', text: json.message || 'Gemini API Key tersimpan terenkripsi.' });
      await loadIntegration();
    } catch (err: any) {
      setAiFeedback({ type: 'error', text: err.message || 'Gagal menyimpan Gemini API Key.' });
    } finally {
      setSavingAi(false);
    }
  };

  const handleTestAi = async () => {
    if (!tenantId) {
      setAiFeedback({
        type: 'error',
        text: 'Identitas sekolah (tenantId) belum termuat. Klik tombol segarkan di kanan atas atau muat ulang halaman.',
      });
      return;
    }
    const cleanKey = geminiApiKey.replace(/['"\s]/g, '').trim();
    if (!cleanKey && !integration?.ai.configured) {
      setAiFeedback({
        type: 'error',
        text: 'Tempelkan Gemini API Key (diawali AIza...) di kolom input terlebih dahulu sebelum menguji koneksi.',
      });
      return;
    }
    setTestingAi(true);
    setAiFeedback(null);
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 28000);
    try {
      const res = await fetch('/api/tenant-integrations/ai/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        signal: controller.signal,
        body: JSON.stringify({
          tenantId,
          geminiApiKey: cleanKey || undefined,
          model: selectedModel,
        }),
      });
      const json = await parseJsonSafe(res, 'Tes koneksi Gemini gagal.');
      setAiFeedback({ type: 'success', text: json.message || 'Koneksi Gemini AI berhasil!' });
    } catch (err: any) {
      const msg =
        err?.name === 'AbortError'
          ? 'Tes koneksi timeout (>28 detik). Pastikan server lokal berjalan dan terhubung ke internet.'
          : err?.message || 'Tes koneksi Gemini gagal.';
      setAiFeedback({ type: 'error', text: msg });
    } finally {
      window.clearTimeout(timer);
      setTestingAi(false);
    }
  };

  const handleDisconnectAi = async () => {
    if (!tenantId) return;
    if (!window.confirm('Putuskan Gemini API Key sekolah ini? Seluruh fitur AI akan nonaktif sementara hingga kunci baru dipasang.')) {
      return;
    }
    setSavingAi(true);
    setAiFeedback(null);
    try {
      const res = await fetch(`/api/tenant-integrations/ai?tenantId=${encodeURIComponent(tenantId)}`, {
        method: 'DELETE',
        credentials: 'include',
      });
      const json = await parseJsonSafe(res, 'Gagal memutus integrasi AI.');
      setAiFeedback({ type: 'success', text: json.message });
      await loadIntegration();
    } catch (err: any) {
      setAiFeedback({ type: 'error', text: err.message || 'Gagal memutus integrasi AI.' });
    } finally {
      setSavingAi(false);
    }
  };

  const handleSaveWa = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tenantId) return;
    setSavingWa(true);
    setWaFeedback(null);
    try {
      const res = await fetch('/api/tenant-integrations/whatsapp', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          tenantId,
          fonnteToken: fonnteToken.trim() || undefined,
          defaultGroupId: defaultGroupId.trim(),
          monthlyParentWaEnabled,
          portalBaseUrl: portalBaseUrl.trim(),
        }),
      });
      const json = await parseJsonSafe(res, 'Gagal menyimpan konfigurasi WhatsApp.');
      setFonnteToken('');
      setShowFonnteToken(false);
      setWaFeedback({ type: 'success', text: json.message });
      await loadIntegration();
    } catch (err: any) {
      setWaFeedback({ type: 'error', text: err.message || 'Gagal menyimpan konfigurasi WhatsApp.' });
    } finally {
      setSavingWa(false);
    }
  };

  const handleTestWa = async () => {
    if (!tenantId) return;
    setTestingWa(true);
    setWaFeedback(null);
    try {
      const res = await fetch('/api/tenant-integrations/whatsapp/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          tenantId,
          fonnteToken: fonnteToken.trim() || undefined,
          target: waTestTarget.trim() || defaultGroupId.trim() || undefined,
        }),
      });
      const json = await parseJsonSafe(res, 'Tes pengiriman WhatsApp gagal.');
      setWaFeedback({ type: 'success', text: json.message });
    } catch (err: any) {
      setWaFeedback({ type: 'error', text: err.message || 'Tes pengiriman WhatsApp gagal.' });
    } finally {
      setTestingWa(false);
    }
  };

  const handleDisconnectWa = async () => {
    if (!tenantId) return;
    if (!window.confirm('Putuskan integrasi WhatsApp Fonnte sekolah ini?')) return;
    setSavingWa(true);
    setWaFeedback(null);
    try {
      const res = await fetch(`/api/tenant-integrations/whatsapp?tenantId=${encodeURIComponent(tenantId)}`, {
        method: 'DELETE',
        credentials: 'include',
      });
      const json = await parseJsonSafe(res, 'Gagal memutus integrasi WhatsApp.');
      setDefaultGroupId('');
      setMonthlyParentWaEnabled(false);
      setWaFeedback({ type: 'success', text: json.message });
      await loadIntegration();
    } catch (err: any) {
      setWaFeedback({ type: 'error', text: err.message || 'Gagal memutus integrasi WhatsApp.' });
    } finally {
      setSavingWa(false);
    }
  };

  const handleLoadMonthlyPreview = async () => {
    if (!tenantId) return;
    setLoadingPreview(true);
    setWaFeedback(null);
    try {
      const res = await fetch('/api/tenant-integrations/whatsapp/monthly-preview', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ tenantId, portalBaseUrl: portalBaseUrl.trim() || undefined }),
      });
      const json = await parseJsonSafe(res, 'Gagal memuat pratinjau pesan bulanan.');
      setMonthlyPreview(json.preview);
    } catch (err: any) {
      setWaFeedback({ type: 'error', text: err.message });
    } finally {
      setLoadingPreview(false);
    }
  };

  const handleDispatchMonthlyNow = async () => {
    if (!tenantId) return;
    if (!window.confirm('Kirim ringkasan performa 1 bulan via WhatsApp ke seluruh orang tua yang nomor WA-nya terdaftar sekarang?')) {
      return;
    }
    setDispatchingMonthly(true);
    setWaFeedback(null);
    try {
      const res = await fetch('/api/tenant-integrations/whatsapp/monthly-dispatch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ tenantId }),
      });
      const json = await parseJsonSafe(res, 'Gagal mengirim ringkasan bulanan.');
      setWaFeedback({ type: 'success', text: json.message });
      await loadIntegration();
    } catch (err: any) {
      setWaFeedback({ type: 'error', text: err.message });
    } finally {
      setDispatchingMonthly(false);
    }
  };

  return (
    <div className="space-y-6 lg:col-span-2">
      {/* SECURITY OVERVIEW HEADER */}
      <div className="bg-gradient-to-r from-indigo-950 via-slate-900 to-blue-950 rounded-2xl p-6 text-white shadow-sm">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-xl bg-indigo-500/20 border border-indigo-400/30">
                <Key className="w-5 h-5 text-indigo-300" />
              </div>
              <div>
                <h3 className="text-lg font-bold tracking-tight">Integrasi AI &amp; WhatsApp Sekolah (BYOK)</h3>
                <p className="text-xs text-slate-300">
                  Admin Sekolah cukup menghubungkan 1 kali — seluruh guru, kurikulum, TU, kepala sekolah, dan siswa di <strong>{activeTenant?.name || 'sekolah ini'}</strong> otomatis dapat memakai fitur AI &amp; notifikasi WA secara mandiri.
                </p>
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2 self-start md:self-auto">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-full bg-emerald-500/20 border border-emerald-400/30 text-emerald-200 whitespace-nowrap">
              <Lock className="w-3.5 h-3.5" /> Brankas AES-256-GCM
            </span>
            <button
              type="button"
              onClick={loadIntegration}
              disabled={loading}
              className="p-2 rounded-lg bg-white/10 hover:bg-white/20 text-white transition-colors disabled:opacity-50"
              title="Segarkan status integrasi"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>
      </div>

      {isVirtualMode && (
        <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-xs sm:text-sm text-amber-900 flex items-start gap-2.5">
          <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
          <div>
            <strong>Mode Virtual Sedang Aktif:</strong> Tombol <strong>Tes Koneksi AI</strong> tetap menguji API Key secara langsung ke Google Gemini, namun untuk <strong>Simpan Kunci AI</strong> secara permanen ke brankas MySQL sekolah, silakan klik <strong>Kembali ke Live</strong> terlebih dahulu.
          </div>
        </div>
      )}

      {loadError && (
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-sm text-rose-800 flex items-start gap-2.5">
          <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
          <span>{loadError}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* CARD 1: GOOGLE GEMINI AI (BYOK) */}
        <div className="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden flex flex-col">
          <div className="p-5 border-b border-gray-100 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="p-2.5 rounded-xl bg-indigo-50 text-indigo-600 border border-indigo-100">
                <Sparkles className="w-5 h-5" />
              </div>
              <div>
                <h4 className="font-bold text-gray-900">Google Gemini AI (BYOK)</h4>
                <p className="text-xs text-gray-500">Analisis Kalender, Template Surat TU, Asisten Guru &amp; Modul AI</p>
              </div>
            </div>
            <span
              className={`px-2.5 py-1 rounded-full text-xs font-bold whitespace-nowrap ${
                integration?.ai.configured
                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                  : 'bg-amber-50 text-amber-700 border border-amber-200'
              }`}
            >
              {integration?.ai.configured ? 'Terhubung' : 'Belum Diatur'}
            </span>
          </div>

          <form onSubmit={handleSaveAi} className="p-5 space-y-4 flex-1 flex flex-col justify-between">
            <div className="space-y-4">
              {integration?.ai.configured && (
                <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200 text-xs text-emerald-900 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                    <div className="truncate">
                      <span className="font-semibold">Kunci aktif:</span>{' '}
                      <code className="font-mono bg-white px-1.5 py-0.5 rounded border border-emerald-200">
                        {integration.ai.maskedKey}
                      </code>
                      {integration.ai.updatedAt && (
                        <div className="text-[11px] text-emerald-700 mt-0.5">
                          Diperbarui {new Date(integration.ai.updatedAt).toLocaleString('id-ID')} oleh {integration.ai.updatedBy}
                        </div>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleDisconnectAi}
                    disabled={savingAi}
                    className="inline-flex items-center gap-1 text-rose-600 hover:text-rose-800 font-semibold px-2 py-1 rounded hover:bg-rose-50 shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> Putus
                  </button>
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1.5">
                  Gemini API Key Sekolah {integration?.ai.configured ? '(Kosongkan jika hanya ganti model)' : ''}
                </label>
                <div className="relative">
                  <input
                    type={showGeminiKey ? 'text' : 'password'}
                    value={geminiApiKey}
                    onChange={(e) => setGeminiApiKey(e.target.value)}
                    placeholder={integration?.ai.configured ? 'Masukkan API Key baru untuk mengganti...' : 'AIzaSy...'}
                    autoComplete="off"
                    className="w-full border border-gray-300 rounded-xl pl-3.5 pr-10 py-2.5 text-sm font-mono focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowGeminiKey((v) => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                    tabIndex={-1}
                  >
                    {showGeminiKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1.5">
                  Model Gemini Pilihan
                </label>
                <select
                  value={selectedModel}
                  onChange={(e) => setSelectedModel(e.target.value)}
                  className="w-full border border-gray-300 rounded-xl px-3.5 py-2.5 text-sm bg-white focus:ring-2 focus:ring-indigo-500 outline-none"
                >
                  {supportedModels.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </div>

              {/* COLLAPSIBLE 3-STEP GUIDE */}
              <div className="border border-slate-200 rounded-xl overflow-hidden">
                <button
                  type="button"
                  onClick={() => setShowAiGuide((v) => !v)}
                  className="w-full px-3.5 py-2.5 bg-slate-50 hover:bg-slate-100 flex items-center justify-between text-xs font-semibold text-slate-700 transition-colors"
                >
                  <span className="flex items-center gap-1.5">
                    <HelpCircle className="w-4 h-4 text-indigo-600" />
                    Cara Mendapatkan Gemini API Key Gratis (3 Langkah)
                  </span>
                  <span>{showAiGuide ? 'Tutup' : 'Lihat Panduan'}</span>
                </button>
                {showAiGuide && (
                  <div className="p-3.5 text-xs text-slate-600 space-y-2 bg-white border-t border-slate-200">
                    <ol className="list-decimal pl-4 space-y-1.5">
                      <li>
                        Buka{' '}
                        <a
                          href="https://aistudio.google.com/app/apikey"
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-indigo-600 font-semibold hover:underline inline-flex items-center gap-0.5"
                        >
                          Google AI Studio <ExternalLink className="w-3 h-3" />
                        </a>{' '}
                        dan login memakai akun Google resmi sekolah.
                      </li>
                      <li>Klik tombol <strong>Create API Key</strong> (tersedia kuota gratis / Free Tier tanpa kartu kredit).</li>
                      <li>Salin kode yang diawali <code className="font-mono bg-slate-100 px-1 rounded">AIza...</code>, tempel di kolom di atas, klik <strong>Tes Koneksi</strong>, lalu klik <strong>Simpan</strong>.</li>
                    </ol>
                  </div>
                )}
              </div>

              {/* MONTHLY USAGE SUMMARY */}
              {integration?.usageThisMonth && (
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-slate-700 flex items-center gap-1.5">
                      <Activity className="w-3.5 h-3.5 text-indigo-600" />
                      Pemakaian AI Bulan {integration.usageThisMonth.monthKey}
                    </span>
                    <span className="font-bold text-indigo-700">
                      {integration.usageThisMonth.totalRequests} permintaan
                    </span>
                  </div>
                  {Object.keys(integration.usageThisMonth.byFeature).length > 0 ? (
                    <div className="flex flex-wrap gap-1.5">
                      {Object.entries(integration.usageThisMonth.byFeature).map(([feat, count]) => (
                        <span
                          key={feat}
                          className="text-[11px] bg-white border border-slate-200 px-2 py-0.5 rounded-md text-slate-700"
                        >
                          {FEATURE_LABELS[feat] || feat}: <strong>{count}</strong>
                        </span>
                      ))}
                    </div>
                  ) : (
                    <p className="text-[11px] text-slate-500">Belum ada permintaan AI pada bulan ini.</p>
                  )}
                  {(Number(integration.usageThisMonth.personalKeyUsersCount || 0) > 0 ||
                    Number(integration.usageThisMonth.byKeySource?.personal || 0) > 0) && (
                    <div className="pt-1.5 border-t border-slate-200/80 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
                      <span>
                        Key Pribadi Guru aktif:{' '}
                        <strong className="text-emerald-700">
                          {integration.usageThisMonth.personalKeyUsersCount || 0} guru
                        </strong>
                      </span>
                      <span>
                        Kuota Pribadi: <strong>{integration.usageThisMonth.byKeySource?.personal || 0}</strong> ·
                        Kuota Sekolah:{' '}
                        <strong>
                          {(integration.usageThisMonth.byKeySource?.school || 0) +
                            (integration.usageThisMonth.byKeySource?.school_fallback || 0)}
                        </strong>
                      </span>
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="pt-4 border-t border-gray-100 space-y-3">
              {aiFeedback && (
                <div
                  className={`p-3 rounded-xl border text-xs font-medium flex items-start gap-2 ${
                    aiFeedback.type === 'success'
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                      : 'bg-rose-50 border-rose-200 text-rose-800'
                  }`}
                >
                  {aiFeedback.type === 'success' ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  )}
                  <span>{aiFeedback.text}</span>
                </div>
              )}
              <div className="flex flex-wrap gap-2.5">
                <button
                  type="button"
                  onClick={handleTestAi}
                  disabled={testingAi || (!geminiApiKey.trim() && !integration?.ai.configured)}
                  className="flex-1 bg-white border border-indigo-300 text-indigo-700 hover:bg-indigo-50 disabled:opacity-50 font-semibold px-4 py-2.5 rounded-xl text-sm transition-colors flex items-center justify-center gap-2 cursor-pointer"
                >
                  {testingAi ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                  <span>{testingAi ? 'Menguji...' : 'Tes Koneksi AI'}</span>
                </button>
                <button
                  type="submit"
                  disabled={savingAi || (!geminiApiKey.trim() && !integration?.ai.configured)}
                  className="flex-1 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-bold px-4 py-2.5 rounded-xl text-sm shadow-sm transition-colors flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Lock className="w-4 h-4" />
                  <span>{savingAi ? 'Menyimpan...' : 'Simpan Kunci AI'}</span>
                </button>
              </div>
            </div>
          </form>
        </div>

        {/* CARD 2: WHATSAPP GATEWAY — FONNTE (BYOK) */}
        <div className="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden flex flex-col">
          <div className="p-5 border-b border-gray-100 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="p-2.5 rounded-xl bg-emerald-50 text-emerald-600 border border-emerald-100">
                <MessageCircle className="w-5 h-5" />
              </div>
              <div>
                <h4 className="font-bold text-gray-900">WhatsApp Gateway — Fonnte (BYOK)</h4>
                <p className="text-xs text-gray-500">Laporan absensi guru otomatis &amp; notifikasi WhatsApp sekolah</p>
              </div>
            </div>
            <span
              className={`px-2.5 py-1 rounded-full text-xs font-bold whitespace-nowrap ${
                integration?.whatsapp.configured
                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                  : 'bg-amber-50 text-amber-700 border border-amber-200'
              }`}
            >
              {integration?.whatsapp.configured ? 'Terhubung' : 'Belum Diatur'}
            </span>
          </div>

          <form onSubmit={handleSaveWa} className="p-5 space-y-4 flex-1 flex flex-col justify-between">
            <div className="space-y-4">
              {integration?.whatsapp.configured && (
                <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200 text-xs text-emerald-900 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                    <div className="truncate">
                      <span className="font-semibold">Token aktif:</span>{' '}
                      <code className="font-mono bg-white px-1.5 py-0.5 rounded border border-emerald-200">
                        {integration.whatsapp.maskedToken}
                      </code>
                      {integration.whatsapp.updatedAt && (
                        <div className="text-[11px] text-emerald-700 mt-0.5">
                          Diperbarui {new Date(integration.whatsapp.updatedAt).toLocaleString('id-ID')} oleh {integration.whatsapp.updatedBy}
                        </div>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleDisconnectWa}
                    disabled={savingWa}
                    className="inline-flex items-center gap-1 text-rose-600 hover:text-rose-800 font-semibold px-2 py-1 rounded hover:bg-rose-50 shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> Putus
                  </button>
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1.5">
                  Token Device Fonnte {integration?.whatsapp.configured ? '(Kosongkan jika hanya ubah grup)' : ''}
                </label>
                <div className="relative">
                  <input
                    type={showFonnteToken ? 'text' : 'password'}
                    value={fonnteToken}
                    onChange={(e) => setFonnteToken(e.target.value)}
                    placeholder={integration?.whatsapp.configured ? 'Masukkan Token baru untuk mengganti...' : 'Tempel Token Fonnte sekolah...'}
                    autoComplete="off"
                    className="w-full border border-gray-300 rounded-xl pl-3.5 pr-10 py-2.5 text-sm font-mono focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowFonnteToken((v) => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                    tabIndex={-1}
                  >
                    {showFonnteToken ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1.5">
                  Nomor WA / ID Grup Laporan Default
                </label>
                <input
                  type="text"
                  value={defaultGroupId}
                  onChange={(e) => setDefaultGroupId(e.target.value)}
                  placeholder="Contoh: 1203630xxxx@g.us atau 6281234567890"
                  className="w-full border border-gray-300 rounded-xl px-3.5 py-2.5 text-sm font-mono focus:ring-2 focus:ring-emerald-500 outline-none"
                />
                <p className="text-[11px] text-gray-500 mt-1">
                  Tujuan bawaan saat guru mengirim laporan absensi harian ke grup sekolah.
                </p>
              </div>

              {/* SCHEDULED MONTHLY PARENT PERFORMANCE WA (1ST OF EVERY MONTH) */}
              <div className="p-3.5 rounded-xl bg-emerald-50/50 border border-emerald-200 space-y-3">
                <label className="flex items-start gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={monthlyParentWaEnabled}
                    onChange={(e) => setMonthlyParentWaEnabled(e.target.checked)}
                    className="mt-1 rounded text-emerald-600 focus:ring-emerald-500"
                  />
                  <div className="text-xs">
                    <div className="font-bold text-emerald-950">
                      Jadwal WA Otomatis Orang Tua (Setiap Tanggal 1 Tiap Bulan)
                    </div>
                    <p className="text-emerald-800 mt-0.5">
                      Mengirim teks singkat berisi <strong>% performa 1 bulan siswa</strong> beserta <strong>tautan langsung ke Portal Orang Tua</strong> agar rincian absensi, nilai &amp; catatan guru dilihat di web.
                    </p>
                  </div>
                </label>

                <div>
                  <label className="block text-[11px] font-bold text-emerald-900 mb-1">
                    URL Portal Orang Tua di Pesan WA (Opsional)
                  </label>
                  <input
                    type="text"
                    value={portalBaseUrl}
                    onChange={(e) => setPortalBaseUrl(e.target.value)}
                    placeholder="Otomatis dari domain/subdomain sekolah (misal: https://sekolah.sch.id/login)"
                    className="w-full border border-emerald-200 rounded-lg px-3 py-1.5 text-xs bg-white focus:ring-2 focus:ring-emerald-500 outline-none"
                  />
                </div>

                {integration?.whatsapp.monthlyParentWaLastMonth && (
                  <div className="text-[11px] text-emerald-800">
                    Pengiriman bulanan terakhir: <strong>{integration.whatsapp.monthlyParentWaLastMonth}</strong> ({integration.whatsapp.monthlyParentWaLastCount} wali murid).
                  </div>
                )}

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={handleLoadMonthlyPreview}
                    disabled={loadingPreview}
                    className="text-xs font-semibold px-3 py-1.5 rounded-lg bg-white border border-emerald-300 text-emerald-800 hover:bg-emerald-50 disabled:opacity-50"
                  >
                    {loadingPreview ? 'Menyusun Pratinjau...' : 'Pratinjau Pesan Bulanan'}
                  </button>
                  {integration?.whatsapp.configured && (
                    <button
                      type="button"
                      onClick={handleDispatchMonthlyNow}
                      disabled={dispatchingMonthly}
                      className="text-xs font-semibold px-3 py-1.5 rounded-lg bg-emerald-700 text-white hover:bg-emerald-800 disabled:opacity-50"
                    >
                      {dispatchingMonthly ? 'Mengirim...' : 'Kirim Ringkasan Sekarang'}
                    </button>
                  )}
                </div>

                {monthlyPreview && (
                  <div className="bg-white border border-emerald-200 rounded-lg p-3 space-y-1.5 text-xs">
                    <div className="flex justify-between text-[11px] text-gray-500">
                      <span>Periode: <strong>{monthlyPreview.monthLabel}</strong></span>
                      <span>Target WA Orang Tua: <strong>{monthlyPreview.matchedParentCount}/{monthlyPreview.totalStudents} siswa</strong></span>
                    </div>
                    <pre className="whitespace-pre-wrap font-sans text-xs text-gray-800 bg-slate-50 p-2.5 rounded border border-slate-200">
                      {monthlyPreview.sampleMessage}
                    </pre>
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1.5">
                  Nomor WA Tujuan Tes (Opsional)
                </label>
                <input
                  type="text"
                  value={waTestTarget}
                  onChange={(e) => setWaTestTarget(e.target.value)}
                  placeholder="Kosongkan untuk memakai ID Grup Default di atas"
                  className="w-full border border-gray-300 rounded-xl px-3.5 py-2 text-sm focus:ring-2 focus:ring-emerald-500 outline-none"
                />
              </div>

              {waFeedback && (
                <div
                  className={`p-3 rounded-xl border text-xs font-medium flex items-start gap-2 ${
                    waFeedback.type === 'success'
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                      : 'bg-rose-50 border-rose-200 text-rose-800'
                  }`}
                >
                  {waFeedback.type === 'success' ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  )}
                  <span>{waFeedback.text}</span>
                </div>
              )}

              <div className="border border-slate-200 rounded-xl overflow-hidden">
                <button
                  type="button"
                  onClick={() => setShowWaGuide((v) => !v)}
                  className="w-full px-3.5 py-2.5 bg-slate-50 hover:bg-slate-100 flex items-center justify-between text-xs font-semibold text-slate-700 transition-colors"
                >
                  <span className="flex items-center gap-1.5">
                    <HelpCircle className="w-4 h-4 text-emerald-600" />
                    Cara Menghubungkan WhatsApp Gateway Fonnte
                  </span>
                  <span>{showWaGuide ? 'Tutup' : 'Lihat Panduan'}</span>
                </button>
                {showWaGuide && (
                  <div className="p-3.5 text-xs text-slate-600 space-y-2 bg-white border-t border-slate-200">
                    <ol className="list-decimal pl-4 space-y-1.5">
                      <li>
                        Daftar/login di{' '}
                        <a
                          href="https://fonnte.com"
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-emerald-600 font-semibold hover:underline inline-flex items-center gap-0.5"
                        >
                          fonnte.com <ExternalLink className="w-3 h-3" />
                        </a>{' '}
                        lalu hubungkan nomor WhatsApp resmi sekolah (scan QR).
                      </li>
                      <li>Buka menu <strong>Device → Token</strong>, lalu salin Token device sekolah Anda.</li>
                      <li>Tempel Token &amp; ID Grup Laporan di form atas, lalu klik <strong>Tes Kirim WA</strong> &amp; <strong>Simpan</strong>.</li>
                    </ol>
                  </div>
                )}
              </div>
            </div>

            <div className="pt-4 border-t border-gray-100 flex flex-wrap gap-2.5">
              <button
                type="button"
                onClick={handleTestWa}
                disabled={testingWa || (!fonnteToken.trim() && !integration?.whatsapp.configured)}
                className="flex-1 bg-white border border-emerald-300 text-emerald-700 hover:bg-emerald-50 disabled:opacity-50 font-semibold px-4 py-2.5 rounded-xl text-sm transition-colors flex items-center justify-center gap-2"
              >
                {testingWa ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                <span>{testingWa ? 'Mengirim...' : 'Tes Kirim WA'}</span>
              </button>
              <button
                type="submit"
                disabled={savingWa || (!fonnteToken.trim() && !integration?.whatsapp.configured)}
                className="flex-1 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-bold px-4 py-2.5 rounded-xl text-sm shadow-sm transition-colors flex items-center justify-center gap-2"
              >
                <Lock className="w-4 h-4" />
                <span>{savingWa ? 'Menyimpan...' : 'Simpan Kunci WA'}</span>
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
