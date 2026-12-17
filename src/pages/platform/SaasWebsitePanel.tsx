import React, { useState, useEffect } from 'react';
import { platformHubService } from '../../domains/platform/services';
import {
  SaasWebsiteConfig,
  SaasFeature,
  DEFAULT_SAAS_WEBSITE_CONFIG,
} from '../../domains/platform/types';
import { Save, Plus, Trash2, Layout, AlertCircle, ExternalLink, RotateCcw, CheckCircle2 } from 'lucide-react';

export default function SaasWebsitePanel() {
  const [config, setConfig] = useState<SaasWebsiteConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  useEffect(() => {
    fetchConfig();
  }, []);

  const fetchConfig = async () => {
    setLoading(true);
    const result = await platformHubService.getSaasWebsiteConfig();
    if (result.isSuccess) {
      const loaded = result.getValue();
      setConfig({
        ...DEFAULT_SAAS_WEBSITE_CONFIG,
        ...loaded,
        hero: { ...DEFAULT_SAAS_WEBSITE_CONFIG.hero, ...(loaded.hero || {}) },
        features: Array.isArray(loaded.features) && loaded.features.length > 0
          ? loaded.features
          : DEFAULT_SAAS_WEBSITE_CONFIG.features,
        pricing: [], // 100% Free model — legacy paid plans disabled
      });
    } else {
      setConfig({ ...DEFAULT_SAAS_WEBSITE_CONFIG, updatedAt: Date.now() });
    }
    setLoading(false);
  };

  const handleSave = async () => {
    if (!config) return;
    setSaving(true);
    setError('');
    setSuccess('');

    const payload: SaasWebsiteConfig = {
      ...config,
      pricing: [], // Enforce 100% free model on save
      updatedAt: Date.now(),
    };

    const result = await platformHubService.updateSaasWebsiteConfig(payload);
    if (result.isSuccess) {
      setSuccess('Konfigurasi Landing Page SaaS (100% Gratis) berhasil disimpan & langsung aktif di halaman depan.');
      setTimeout(() => setSuccess(''), 4000);
    } else {
      setError((result as any).getError() || 'Gagal menyimpan konfigurasi website SaaS.');
    }
    setSaving(false);
  };

  const handleResetDefault = () => {
    if (!window.confirm('Reset isi Hero & Keunggulan ke template default EduOS 100% Gratis?')) return;
    setConfig({ ...DEFAULT_SAAS_WEBSITE_CONFIG, updatedAt: Date.now() });
  };

  const updateHero = (field: keyof SaasWebsiteConfig['hero'], value: string) => {
    if (!config) return;
    setConfig({ ...config, hero: { ...config.hero, [field]: value } });
  };

  const addFeature = () => {
    if (!config) return;
    setConfig({
      ...config,
      features: [
        ...config.features,
        { id: `f_${Date.now()}`, title: 'Keunggulan Baru', desc: 'Deskripsi singkat manfaat bagi sekolah.', icon: '✨' },
      ],
    });
  };

  const updateFeature = (id: string, field: keyof SaasFeature, value: string) => {
    if (!config) return;
    setConfig({
      ...config,
      features: config.features.map((f) => (f.id === id ? { ...f, [field]: value } : f)),
    });
  };

  const removeFeature = (id: string) => {
    if (!config) return;
    setConfig({
      ...config,
      features: config.features.filter((f) => f.id !== id),
    });
  };

  if (loading || !config) {
    return (
      <div className="p-8 text-center text-gray-500">Memuat konfigurasi Website SaaS...</div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header Bar */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h2 className="text-xl font-bold text-gray-900 flex items-center gap-2">
            <Layout className="w-5 h-5 text-indigo-600" />
            CMS Landing Page SaaS (100% Gratis)
          </h2>
          <p className="text-sm text-gray-500 mt-1">
            Kelola tampilan halaman depan publik EduOS (<code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">/</code>) yang disinkronkan otomatis.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <a
            href="/"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white border border-gray-300 hover:bg-gray-50 text-gray-700 text-xs font-semibold"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            Lihat Landing Page Publik
          </a>
          <button
            type="button"
            onClick={handleResetDefault}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset Default
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="inline-flex items-center gap-2 bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 rounded-lg text-xs font-bold shadow-xs disabled:opacity-50"
          >
            <Save className="w-4 h-4" />
            {saving ? 'Menyimpan...' : 'Simpan Perubahan'}
          </button>
        </div>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-700 p-4 rounded-xl flex items-center gap-2 text-sm">
          <AlertCircle className="w-5 h-5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {success && (
        <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 p-4 rounded-xl flex items-center gap-2 text-sm font-medium">
          <CheckCircle2 className="w-5 h-5 shrink-0 text-emerald-600" />
          <span>{success}</span>
        </div>
      )}

      {/* Hero Section */}
      <div className="bg-white rounded-xl border border-gray-200 shadow-xs overflow-hidden">
        <div className="bg-gray-50 px-6 py-4 border-b border-gray-200">
          <h3 className="font-semibold text-gray-900">Hero Section (Bagian Utama Atas)</h3>
        </div>
        <div className="p-6 space-y-4">
          <div>
            <label className="block text-xs font-semibold text-gray-700 mb-1">
              Headline Utama (Mendukung tag HTML highlight seperti &lt;span class="text-blue-600"&gt;100% Gratis&lt;/span&gt;)
            </label>
            <input
              type="text"
              value={config.hero.headline}
              onChange={(e) => updateHero('headline', e.target.value)}
              className="w-full border border-gray-300 rounded-lg px-3.5 py-2 text-sm focus:ring-2 focus:ring-indigo-500 outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-gray-700 mb-1">Subheadline / Deskripsi Singkat</label>
            <textarea
              value={config.hero.subheadline}
              onChange={(e) => updateHero('subheadline', e.target.value)}
              rows={3}
              className="w-full border border-gray-300 rounded-lg px-3.5 py-2 text-sm focus:ring-2 focus:ring-indigo-500 outline-none"
            />
          </div>
          <div className="grid md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">Teks Tombol Utama (CTA)</label>
              <input
                type="text"
                value={config.hero.ctaText}
                onChange={(e) => updateHero('ctaText', e.target.value)}
                className="w-full border border-gray-300 rounded-lg px-3.5 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">Link Tujuan CTA</label>
              <input
                type="text"
                value={config.hero.ctaLink}
                onChange={(e) => updateHero('ctaLink', e.target.value)}
                className="w-full border border-gray-300 rounded-lg px-3.5 py-2 text-sm font-mono"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Features Section */}
      <div className="bg-white rounded-xl border border-gray-200 shadow-xs overflow-hidden">
        <div className="bg-gray-50 px-6 py-4 border-b border-gray-200 flex justify-between items-center">
          <h3 className="font-semibold text-gray-900">Kartu Keunggulan EduOS ({config.features.length})</h3>
          <button
            type="button"
            onClick={addFeature}
            className="text-xs flex items-center text-indigo-600 hover:text-indigo-700 font-bold"
          >
            <Plus className="w-4 h-4 mr-1" /> Tambah Keunggulan
          </button>
        </div>
        <div className="p-6">
          <div className="grid md:grid-cols-3 gap-5">
            {config.features.map((f) => (
              <div key={f.id} className="border border-gray-200 rounded-xl p-4 relative bg-gray-50/70">
                <button
                  type="button"
                  onClick={() => removeFeature(f.id)}
                  className="absolute top-3 right-3 text-rose-500 hover:text-rose-700"
                  title="Hapus kartu"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
                <div className="space-y-3 mt-1">
                  <div className="grid grid-cols-4 gap-2">
                    <div className="col-span-1">
                      <label className="block text-[11px] font-semibold text-gray-500 mb-1">Ikon</label>
                      <input
                        type="text"
                        value={f.icon}
                        onChange={(e) => updateFeature(f.id, 'icon', e.target.value)}
                        className="w-full border border-gray-300 rounded-md px-2 py-1.5 text-center bg-white"
                      />
                    </div>
                    <div className="col-span-3">
                      <label className="block text-[11px] font-semibold text-gray-500 mb-1">Judul Keunggulan</label>
                      <input
                        type="text"
                        value={f.title}
                        onChange={(e) => updateFeature(f.id, 'title', e.target.value)}
                        className="w-full border border-gray-300 rounded-md px-2.5 py-1.5 text-sm font-semibold bg-white"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-gray-500 mb-1">Deskripsi</label>
                    <textarea
                      value={f.desc}
                      onChange={(e) => updateFeature(f.id, 'desc', e.target.value)}
                      rows={3}
                      className="w-full border border-gray-300 rounded-md px-2.5 py-1.5 text-xs bg-white leading-relaxed"
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
