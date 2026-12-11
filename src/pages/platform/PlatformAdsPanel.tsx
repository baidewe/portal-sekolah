import React, { useState, useEffect, useMemo } from 'react';
import {
  Megaphone,
  Plus,
  RefreshCw,
  Download,
  Eye,
  MousePointerClick,
  TrendingUp,
  Pause,
  Play,
  Pencil,
  Trash2,
  X,
  Inbox,
  CheckCircle2,
  ExternalLink,
  Sparkles,
} from 'lucide-react';
import {
  AdCampaign,
  AdCampaignStatus,
  AdCategory,
  AdInquiry,
  AdInquiryStatus,
  AdPlacementSlot,
  AdTargetLevel,
  AdTargetRole,
  AD_CATEGORY_LABELS,
  AD_LEVEL_LABELS,
  AD_ROLE_LABELS,
  AD_SLOT_LABELS,
} from '../../foundation/ads/types';
import { platformAdService } from '../../foundation/ads/PlatformAdService';

const STATUS_BADGE: Record<AdCampaignStatus, string> = {
  DRAFT: 'bg-gray-100 text-gray-700 border-gray-200',
  ACTIVE: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  PAUSED: 'bg-amber-100 text-amber-800 border-amber-300',
  ENDED: 'bg-slate-200 text-slate-700 border-slate-300',
};

const INQUIRY_BADGE: Record<AdInquiryStatus, { label: string; cls: string }> = {
  NEW: { label: 'Baru', cls: 'bg-blue-100 text-blue-800 border-blue-200' },
  CONTACTED: { label: 'Dihubungi', cls: 'bg-amber-100 text-amber-800 border-amber-200' },
  APPROVED: { label: 'Disetujui', cls: 'bg-emerald-100 text-emerald-800 border-emerald-200' },
  REJECTED: { label: 'Ditolak', cls: 'bg-red-100 text-red-800 border-red-200' },
};

function toDateInput(ts?: number): string {
  if (!ts) return '';
  const d = new Date(ts);
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export default function PlatformAdsPanel() {
  const [activeSubTab, setActiveSubTab] = useState<'campaigns' | 'inquiries'>('campaigns');
  const [campaigns, setCampaigns] = useState<AdCampaign[]>([]);
  const [inquiries, setInquiries] = useState<AdInquiry[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [editingCampaign, setEditingCampaign] = useState<Partial<AdCampaign> | null>(null);
  const [showModal, setShowModal] = useState(false);

  const loadData = async () => {
    setLoading(true);
    const [campRes, inqRes] = await Promise.all([
      platformAdService.getAllCampaigns(),
      platformAdService.getAllInquiries(),
    ]);
    if (campRes.isSuccess) setCampaigns(campRes.getValue());
    if (inqRes.isSuccess) setInquiries(inqRes.getValue());
    setLoading(false);
  };

  useEffect(() => {
    loadData();
  }, []);

  const stats = useMemo(() => {
    const activeCount = campaigns.filter((c) => c.status === 'ACTIVE').length;
    const totalImpressions = campaigns.reduce((sum, c) => sum + (Number(c.impressions) || 0), 0);
    const totalClicks = campaigns.reduce((sum, c) => sum + (Number(c.clicks) || 0), 0);
    const avgCtr = totalImpressions > 0 ? ((totalClicks / totalImpressions) * 100).toFixed(2) : '0.00';
    const newInquiries = inquiries.filter((i) => i.status === 'NEW').length;
    return { activeCount, totalImpressions, totalClicks, avgCtr, newInquiries };
  }, [campaigns, inquiries]);

  const handleToggleStatus = async (camp: AdCampaign) => {
    const nextStatus: AdCampaignStatus = camp.status === 'ACTIVE' ? 'PAUSED' : 'ACTIVE';
    setBusyId(camp.id);
    setFeedback(null);
    const res = await platformAdService.updateCampaignStatus(camp.id, nextStatus);
    if (res.isFailure) {
      setFeedback({ type: 'error', text: res.getError() });
    } else {
      setCampaigns((prev) => prev.map((c) => (c.id === camp.id ? { ...c, status: nextStatus } : c)));
      setFeedback({
        type: 'success',
        text: `Kampanye "${camp.sponsorName}" sekarang berstatus ${nextStatus}.`,
      });
    }
    setBusyId(null);
  };

  const handleDelete = async (camp: AdCampaign) => {
    if (!window.confirm(`Hapus permanen kampanye "${camp.sponsorName} — ${camp.headline}"?`)) return;
    setBusyId(camp.id);
    const res = await platformAdService.deleteCampaign(camp.id, camp.sponsorName);
    if (res.isFailure) {
      setFeedback({ type: 'error', text: res.getError() });
    } else {
      setCampaigns((prev) => prev.filter((c) => c.id !== camp.id));
      setFeedback({ type: 'success', text: `Kampanye "${camp.sponsorName}" berhasil dihapus.` });
    }
    setBusyId(null);
  };

  const handleInquiryStatus = async (inq: AdInquiry, status: AdInquiryStatus) => {
    setBusyId(inq.id);
    const res = await platformAdService.updateInquiryStatus(inq.id, status);
    if (res.isFailure) {
      setFeedback({ type: 'error', text: res.getError() });
    } else {
      setInquiries((prev) => prev.map((i) => (i.id === inq.id ? { ...i, status } : i)));
    }
    setBusyId(null);
  };

  const handleCreateFromInquiry = (inq: AdInquiry) => {
    setEditingCampaign({
      sponsorName: inq.organizationName,
      category: inq.category,
      headline: `Program Unggulan dari ${inq.organizationName}`,
      description: inq.notes || `Penawaran khusus untuk siswa, orang tua, dan sekolah mitra EduOS.`,
      ctaText: 'Pelajari Selengkapnya',
      targetUrl: 'https://',
      slots: ['LOGIN_CARD', 'DASHBOARD_BANNER', 'PUBLIC_WEBSITE'],
      targetRoles: ['ALL'],
      targetLevels: ['ALL'],
      targetRegions: [],
      priority: 5,
      status: 'DRAFT',
    });
    setShowModal(true);
  };

  const handleExportReport = () => {
    if (campaigns.length === 0) return;
    const headers = ['Sponsor', 'Kategori', 'Judul', 'Status', 'Slot', 'Target Peran', 'Target Jenjang', 'Wilayah', 'Impressions', 'Clicks', 'CTR (%)'];
    const esc = (v: any) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = campaigns.map((c) => {
      const ctr = c.impressions > 0 ? ((c.clicks / c.impressions) * 100).toFixed(2) : '0.00';
      return [
        c.sponsorName,
        AD_CATEGORY_LABELS[c.category] || c.category,
        c.headline,
        c.status,
        (c.slots || []).join('; '),
        (c.targetRoles || []).join('; '),
        (c.targetLevels || []).join('; '),
        (c.targetRegions || []).length > 0 ? c.targetRegions.join('; ') : 'Nasional',
        c.impressions || 0,
        c.clicks || 0,
        ctr,
      ]
        .map(esc)
        .join(',');
    });
    const csv = [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `eduos-sponsor-report-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-gray-900 flex items-center">
            <Megaphone className="w-6 h-6 mr-2 text-indigo-600" />
            Ads & Education Sponsor Network
          </h2>
          <p className="text-sm text-gray-500 mt-1">
            Kelola sponsor terkurasi (Universitas, Buku, ATK, Bootcamp, Makanan Sehat, Kesehatan & Psikologi Anak) dengan targeting presisi.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={loadData}
            disabled={loading}
            className="px-3.5 py-2 bg-white border border-gray-300 text-gray-700 rounded-lg text-sm font-medium hover:bg-gray-50 flex items-center disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 mr-1.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <button
            type="button"
            onClick={handleExportReport}
            disabled={campaigns.length === 0}
            className="px-3.5 py-2 bg-indigo-50 border border-indigo-200 text-indigo-700 rounded-lg text-sm font-medium hover:bg-indigo-100 flex items-center disabled:opacity-50"
          >
            <Download className="w-4 h-4 mr-1.5" />
            Laporan CSV
          </button>
          <button
            type="button"
            onClick={() => {
              setEditingCampaign(null);
              setShowModal(true);
            }}
            className="px-4 py-2 bg-indigo-600 text-white rounded-lg text-sm font-semibold hover:bg-indigo-700 flex items-center shadow-sm"
          >
            <Plus className="w-4 h-4 mr-1.5" />
            Buat Kampanye Sponsor
          </button>
        </div>
      </div>

      {/* Feedback */}
      {feedback && (
        <div
          className={`flex items-center justify-between px-4 py-3 rounded-xl border text-sm ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-red-50 border-red-200 text-red-800'
          }`}
        >
          <span>{feedback.text}</span>
          <button type="button" onClick={() => setFeedback(null)} className="ml-4 opacity-70 hover:opacity-100">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-gray-500">
            <span>Kampanye Aktif</span>
            <Sparkles className="w-4 h-4 text-emerald-500" />
          </div>
          <div className="text-2xl font-bold text-emerald-700 mt-1">{stats.activeCount}</div>
          <div className="text-xs text-gray-500 mt-1">Dari {campaigns.length} total kampanye</div>
        </div>

        <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-gray-500">
            <span>Total Tayangan</span>
            <Eye className="w-4 h-4 text-blue-500" />
          </div>
          <div className="text-2xl font-bold text-gray-900 mt-1">{stats.totalImpressions.toLocaleString('id-ID')}</div>
          <div className="text-xs text-gray-500 mt-1">Impressions unik per sesi</div>
        </div>

        <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-gray-500">
            <span>Total Klik</span>
            <MousePointerClick className="w-4 h-4 text-indigo-500" />
          </div>
          <div className="text-2xl font-bold text-indigo-700 mt-1">{stats.totalClicks.toLocaleString('id-ID')}</div>
          <div className="text-xs text-gray-500 mt-1">Klik CTA ke situs mitra</div>
        </div>

        <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-gray-500">
            <span>Rata-rata CTR</span>
            <TrendingUp className="w-4 h-4 text-amber-500" />
          </div>
          <div className="text-2xl font-bold text-gray-900 mt-1">{stats.avgCtr}%</div>
          <div className="text-xs text-gray-500 mt-1">Click-Through Rate</div>
        </div>
      </div>

      {/* Sub-tabs */}
      <div className="flex border-b border-gray-200 gap-2">
        <button
          type="button"
          onClick={() => setActiveSubTab('campaigns')}
          className={`px-5 py-2.5 text-sm font-semibold border-b-2 transition-colors flex items-center gap-2 ${
            activeSubTab === 'campaigns'
              ? 'border-indigo-600 text-indigo-600'
              : 'border-transparent text-gray-500 hover:text-gray-700'
          }`}
        >
          <Megaphone className="w-4 h-4" />
          Kampanye Sponsor ({campaigns.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveSubTab('inquiries')}
          className={`px-5 py-2.5 text-sm font-semibold border-b-2 transition-colors flex items-center gap-2 ${
            activeSubTab === 'inquiries'
              ? 'border-indigo-600 text-indigo-600'
              : 'border-transparent text-gray-500 hover:text-gray-700'
          }`}
        >
          <Inbox className="w-4 h-4" />
          Pengajuan Mitra ({inquiries.length})
          {stats.newInquiries > 0 && (
            <span className="px-2 py-0.5 text-[11px] font-bold rounded-full bg-blue-600 text-white">
              {stats.newInquiries} Baru
            </span>
          )}
        </button>
      </div>

      {/* Sub-tab 1: Campaigns */}
      {activeSubTab === 'campaigns' && (
        <div className="bg-white border border-gray-200 rounded-xl shadow-sm overflow-hidden">
          {loading ? (
            <div className="py-10 text-center text-gray-500 text-sm">Memuat kampanye sponsor...</div>
          ) : campaigns.length === 0 ? (
            <div className="py-12 px-6 text-center">
              <Megaphone className="w-10 h-10 text-indigo-300 mx-auto mb-3" />
              <h4 className="font-bold text-gray-900">Belum Ada Kampanye Sponsor</h4>
              <p className="text-sm text-gray-500 mt-1 max-w-md mx-auto">
                Tambahkan kampanye sponsor pertama Anda (Universitas, Penerbit Buku, Makanan Sehat, Kesehatan/Psikologi Anak) untuk mulai menayangkan iklan terkurasi di portal sekolah.
              </p>
              <button
                type="button"
                onClick={() => {
                  setEditingCampaign(null);
                  setShowModal(true);
                }}
                className="mt-4 px-4 py-2 bg-indigo-600 text-white rounded-lg text-sm font-semibold hover:bg-indigo-700 inline-flex items-center"
              >
                <Plus className="w-4 h-4 mr-1.5" /> Buat Kampanye Pertama
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-gray-50 border-b border-gray-200 text-xs uppercase tracking-wider text-gray-500">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Sponsor & Materi</th>
                    <th className="px-4 py-3 font-semibold">Targeting & Slot</th>
                    <th className="px-4 py-3 font-semibold">Performa</th>
                    <th className="px-4 py-3 font-semibold">Status</th>
                    <th className="px-4 py-3 font-semibold text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {campaigns.map((camp) => {
                    const ctr = camp.impressions > 0 ? ((camp.clicks / camp.impressions) * 100).toFixed(2) : '0.00';
                    const isBusy = busyId === camp.id;
                    return (
                      <tr key={camp.id} className="hover:bg-gray-50/70">
                        <td className="px-4 py-4 max-w-sm">
                          <div className="flex items-start gap-3">
                            {camp.imageUrl && (
                              <img
                                src={camp.imageUrl}
                                alt={camp.headline}
                                className="w-12 h-12 rounded-lg object-cover border border-gray-200 flex-shrink-0"
                              />
                            )}
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="font-bold text-gray-900">{camp.sponsorName}</span>
                                <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-100">
                                  {AD_CATEGORY_LABELS[camp.category] || camp.category}
                                </span>
                              </div>
                              <div className="text-sm font-medium text-gray-800 mt-0.5 line-clamp-1">{camp.headline}</div>
                              <a
                                href={camp.targetUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="text-xs text-blue-600 hover:underline inline-flex items-center gap-1 mt-0.5 truncate max-w-xs"
                              >
                                {camp.targetUrl}
                                <ExternalLink className="w-3 h-3 flex-shrink-0" />
                              </a>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-4 text-xs text-gray-600 space-y-1">
                          <div>
                            <strong>Slot:</strong> {(camp.slots || []).map((s) => AD_SLOT_LABELS[s] || s).join(', ')}
                          </div>
                          <div>
                            <strong>Peran:</strong> {(camp.targetRoles || ['ALL']).map((r) => AD_ROLE_LABELS[r] || r).join(', ')}
                          </div>
                          <div>
                            <strong>Jenjang:</strong> {(camp.targetLevels || ['ALL']).map((l) => AD_LEVEL_LABELS[l] || l).join(', ')}
                          </div>
                          <div>
                            <strong>Wilayah:</strong>{' '}
                            {camp.targetRegions && camp.targetRegions.length > 0 ? camp.targetRegions.join(', ') : 'Nasional'}
                          </div>
                        </td>
                        <td className="px-4 py-4 whitespace-nowrap text-xs">
                          <div className="font-semibold text-gray-900">
                            {(camp.impressions || 0).toLocaleString('id-ID')} tayang
                          </div>
                          <div className="text-indigo-700 font-medium">
                            {(camp.clicks || 0).toLocaleString('id-ID')} klik • CTR {ctr}%
                          </div>
                          <div className="text-gray-400 mt-0.5">Prioritas {camp.priority}/10</div>
                        </td>
                        <td className="px-4 py-4 whitespace-nowrap">
                          <span className={`px-2.5 py-1 rounded-full text-xs font-semibold border ${STATUS_BADGE[camp.status] || STATUS_BADGE.DRAFT}`}>
                            {camp.status}
                          </span>
                        </td>
                        <td className="px-4 py-4 whitespace-nowrap text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleToggleStatus(camp)}
                              title={camp.status === 'ACTIVE' ? 'Jeda Kampanye' : 'Aktifkan Kampanye'}
                              className={`px-2.5 py-1.5 text-xs font-semibold rounded-lg border inline-flex items-center gap-1 disabled:opacity-50 ${
                                camp.status === 'ACTIVE'
                                  ? 'text-amber-800 bg-amber-50 hover:bg-amber-100 border-amber-300'
                                  : 'text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border-emerald-200'
                              }`}
                            >
                              {camp.status === 'ACTIVE' ? (
                                <>
                                  <Pause className="w-3.5 h-3.5" /> Jeda
                                </>
                              ) : (
                                <>
                                  <Play className="w-3.5 h-3.5" /> Tayangkan
                                </>
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingCampaign(camp);
                                setShowModal(true);
                              }}
                              className="p-1.5 text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 rounded-lg"
                              title="Edit"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleDelete(camp)}
                              className="p-1.5 text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-lg disabled:opacity-50"
                              title="Hapus"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Sub-tab 2: Sponsor Inquiries */}
      {activeSubTab === 'inquiries' && (
        <div className="bg-white border border-gray-200 rounded-xl shadow-sm overflow-hidden">
          {loading ? (
            <div className="py-10 text-center text-gray-500 text-sm">Memuat pengajuan mitra...</div>
          ) : inquiries.length === 0 ? (
            <div className="py-12 px-6 text-center text-gray-500 text-sm">
              Belum ada pengajuan pemasangan iklan dari halaman publik SaaS.
            </div>
          ) : (
            <div className="divide-y divide-gray-100">
              {inquiries.map((inq) => {
                const badge = INQUIRY_BADGE[inq.status] || INQUIRY_BADGE.NEW;
                return (
                  <div key={inq.id} className="p-5 flex flex-col lg:flex-row lg:items-start justify-between gap-4 hover:bg-gray-50/70">
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-gray-900 text-base">{inq.organizationName}</span>
                        <span className={`px-2 py-0.5 text-[11px] font-semibold rounded-full border ${badge.cls}`}>
                          {badge.label}
                        </span>
                        <span className="px-2 py-0.5 text-[11px] font-semibold rounded bg-indigo-50 text-indigo-700">
                          {AD_CATEGORY_LABELS[inq.category] || inq.category}
                        </span>
                      </div>
                      <div className="text-xs text-gray-600">
                        PIC: <strong>{inq.contactName}</strong> • {inq.email} • {inq.phone}
                      </div>
                      {inq.targetAudience && (
                        <div className="text-xs text-gray-600">
                          Target Audiens: <strong>{inq.targetAudience}</strong>
                        </div>
                      )}
                      {inq.notes && <p className="text-sm text-gray-700 mt-1">{inq.notes}</p>}
                      <div className="text-[11px] text-gray-400">
                        Masuk: {new Date(inq.createdAt).toLocaleString('id-ID')}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <select
                        value={inq.status}
                        disabled={busyId === inq.id}
                        onChange={(e) => handleInquiryStatus(inq, e.target.value as AdInquiryStatus)}
                        className="text-xs border border-gray-300 rounded-lg px-2.5 py-1.5 bg-white font-medium"
                      >
                        <option value="NEW">Baru</option>
                        <option value="CONTACTED">Sudah Dihubungi</option>
                        <option value="APPROVED">Disetujui</option>
                        <option value="REJECTED">Ditolak</option>
                      </select>
                      <button
                        type="button"
                        onClick={() => handleCreateFromInquiry(inq)}
                        className="px-3 py-1.5 text-xs font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 rounded-lg inline-flex items-center gap-1"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" /> Buat Draft Kampanye
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Create / Edit Campaign Modal */}
      {showModal && (
        <CampaignFormModal
          initial={editingCampaign}
          onClose={() => {
            setShowModal(false);
            setEditingCampaign(null);
          }}
          onSaved={() => {
            setShowModal(false);
            setEditingCampaign(null);
            setFeedback({ type: 'success', text: 'Kampanye sponsor berhasil disimpan.' });
            loadData();
          }}
        />
      )}
    </div>
  );
}

function CampaignFormModal({
  initial,
  onClose,
  onSaved,
}: {
  initial: Partial<AdCampaign> | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [sponsorName, setSponsorName] = useState(initial?.sponsorName || '');
  const [category, setCategory] = useState<AdCategory>(initial?.category || 'UNIVERSITAS');
  const [headline, setHeadline] = useState(initial?.headline || '');
  const [description, setDescription] = useState(initial?.description || '');
  const [imageUrl, setImageUrl] = useState(initial?.imageUrl || '');
  const [ctaText, setCtaText] = useState(initial?.ctaText || 'Pelajari Selengkapnya');
  const [targetUrl, setTargetUrl] = useState(initial?.targetUrl || 'https://');
  const [slots, setSlots] = useState<AdPlacementSlot[]>(
    initial?.slots && initial.slots.length > 0 ? initial.slots : ['LOGIN_CARD', 'DASHBOARD_BANNER', 'PUBLIC_WEBSITE']
  );
  const [targetRoles, setTargetRoles] = useState<AdTargetRole[]>(
    initial?.targetRoles && initial.targetRoles.length > 0 ? initial.targetRoles : ['ALL']
  );
  const [targetLevels, setTargetLevels] = useState<AdTargetLevel[]>(
    initial?.targetLevels && initial.targetLevels.length > 0 ? initial.targetLevels : ['ALL']
  );
  const [regionsInput, setRegionsInput] = useState((initial?.targetRegions || []).join(', '));
  const [startDateStr, setStartDateStr] = useState(toDateInput(initial?.startDate));
  const [endDateStr, setEndDateStr] = useState(toDateInput(initial?.endDate));
  const [priority, setPriority] = useState<number>(initial?.priority || 5);
  const [status, setStatus] = useState<AdCampaignStatus>(initial?.status || 'ACTIVE');
  const [saving, setSaving] = useState(false);

  const toggleSlot = (s: AdPlacementSlot) => {
    setSlots((prev) => (prev.includes(s) ? prev.filter((x) => x !== s) : [...prev, s]));
  };

  const toggleRole = (r: AdTargetRole) => {
    if (r === 'ALL') {
      setTargetRoles(['ALL']);
      return;
    }
    setTargetRoles((prev) => {
      const withoutAll = prev.filter((x) => x !== 'ALL');
      const next = withoutAll.includes(r) ? withoutAll.filter((x) => x !== r) : [...withoutAll, r];
      return next.length === 0 ? ['ALL'] : next;
    });
  };

  const toggleLevel = (l: AdTargetLevel) => {
    if (l === 'ALL') {
      setTargetLevels(['ALL']);
      return;
    }
    setTargetLevels((prev) => {
      const withoutAll = prev.filter((x) => x !== 'ALL');
      const next = withoutAll.includes(l) ? withoutAll.filter((x) => x !== l) : [...withoutAll, l];
      return next.length === 0 ? ['ALL'] : next;
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (slots.length === 0) {
      alert('Pilih minimal 1 slot penempatan iklan.');
      return;
    }
    setSaving(true);
    try {
      const res = await platformAdService.saveCampaign({
        id: initial?.id,
        sponsorName,
        category,
        headline,
        description,
        imageUrl,
        ctaText,
        targetUrl,
        slots,
        targetRoles,
        targetLevels,
        targetRegions: regionsInput
          .split(',')
          .map((x) => x.trim())
          .filter(Boolean),
        startDate: startDateStr ? new Date(`${startDateStr}T00:00:00`).getTime() : undefined,
        endDate: endDateStr ? new Date(`${endDateStr}T23:59:59`).getTime() : undefined,
        priority,
        status,
      });
      if (res.isFailure) {
        alert(res.getError());
      } else {
        onSaved();
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-xl border border-gray-200 w-full max-w-3xl max-h-[92vh] overflow-y-auto">
        <div className="px-6 py-4 bg-gray-50 border-b border-gray-200 flex items-center justify-between sticky top-0 z-10">
          <h3 className="font-bold text-gray-900 flex items-center gap-2">
            <Megaphone className="w-5 h-5 text-indigo-600" />
            {initial?.id ? 'Edit Kampanye Sponsor' : 'Buat Kampanye Sponsor Baru'}
          </h3>
          <button type="button" onClick={onClose} className="text-gray-400 hover:text-gray-600">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5 text-sm">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block font-medium text-gray-700 mb-1">Nama Mitra / Pengiklan</label>
              <input
                type="text"
                required
                value={sponsorName}
                onChange={(e) => setSponsorName(e.target.value)}
                placeholder="Contoh: Universitas Brawijaya / Klinik Tumbuh Kembang Anak"
                className="w-full border border-gray-300 rounded-lg px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-medium text-gray-700 mb-1">Kategori Kurasi</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as AdCategory)}
                className="w-full border border-gray-300 rounded-lg px-3 py-2 bg-white"
              >
                {(Object.keys(AD_CATEGORY_LABELS) as AdCategory[]).map((cat) => (
                  <option key={cat} value={cat}>
                    {AD_CATEGORY_LABELS[cat]}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block font-medium text-gray-700 mb-1">Judul Iklan (Headline)</label>
            <input
              type="text"
              required
              value={headline}
              onChange={(e) => setHeadline(e.target.value)}
              placeholder="Contoh: Beasiswa Jalur Prestasi 2026 — Potongan UKT Hingga 100%"
              className="w-full border border-gray-300 rounded-lg px-3 py-2"
            />
          </div>

          <div>
            <label className="block font-medium text-gray-700 mb-1">Deskripsi Singkat</label>
            <textarea
              rows={2}
              required
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Ringkas, informatif, dan bermanfaat bagi siswa/orang tua..."
              className="w-full border border-gray-300 rounded-lg px-3 py-2"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-2">
              <label className="block font-medium text-gray-700 mb-1">URL Tujuan (Landing Page Mitra)</label>
              <input
                type="url"
                required
                value={targetUrl}
                onChange={(e) => setTargetUrl(e.target.value)}
                placeholder="https://mitra.ac.id/beasiswa"
                className="w-full border border-gray-300 rounded-lg px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-medium text-gray-700 mb-1">Teks Tombol CTA</label>
              <input
                type="text"
                required
                value={ctaText}
                onChange={(e) => setCtaText(e.target.value)}
                placeholder="Daftar Sekarang"
                className="w-full border border-gray-300 rounded-lg px-3 py-2"
              />
            </div>
          </div>

          <div>
            <label className="block font-medium text-gray-700 mb-1">URL Gambar / Logo Banner (Opsional)</label>
            <input
              type="url"
              value={imageUrl}
              onChange={(e) => setImageUrl(e.target.value)}
              placeholder="https://.../banner-sponsor.png"
              className="w-full border border-gray-300 rounded-lg px-3 py-2"
            />
          </div>

          {/* Slots */}
          <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-3">
            <div className="font-semibold text-gray-800">Slot Penempatan Iklan</div>
            <div className="flex flex-wrap gap-2">
              {(Object.keys(AD_SLOT_LABELS) as AdPlacementSlot[]).map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => toggleSlot(s)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                    slots.includes(s)
                      ? 'bg-indigo-600 text-white border-indigo-600'
                      : 'bg-white text-gray-700 border-gray-300 hover:bg-gray-100'
                  }`}
                >
                  {AD_SLOT_LABELS[s]}
                </button>
              ))}
            </div>
          </div>

          {/* Targeting: Role & Level */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-2.5">
              <div className="font-semibold text-gray-800">Target Peran Pengguna</div>
              <div className="flex flex-wrap gap-1.5">
                {(Object.keys(AD_ROLE_LABELS) as AdTargetRole[]).map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => toggleRole(r)}
                    className={`px-2.5 py-1 rounded-md text-xs font-medium border ${
                      targetRoles.includes(r)
                        ? 'bg-blue-600 text-white border-blue-600'
                        : 'bg-white text-gray-700 border-gray-300'
                    }`}
                  >
                    {AD_ROLE_LABELS[r]}
                  </button>
                ))}
              </div>
            </div>

            <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-2.5">
              <div className="font-semibold text-gray-800">Target Jenjang & Tingkat Kelas</div>
              <div className="flex flex-wrap gap-1.5">
                {(Object.keys(AD_LEVEL_LABELS) as AdTargetLevel[]).map((l) => (
                  <button
                    key={l}
                    type="button"
                    onClick={() => toggleLevel(l)}
                    className={`px-2.5 py-1 rounded-md text-xs font-medium border ${
                      targetLevels.includes(l)
                        ? 'bg-emerald-600 text-white border-emerald-600'
                        : 'bg-white text-gray-700 border-gray-300'
                    }`}
                  >
                    {AD_LEVEL_LABELS[l]}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Region, Schedule, Priority, Status */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block font-medium text-gray-700 mb-1">
                Target Wilayah (Opsional, pisahkan dengan koma)
              </label>
              <input
                type="text"
                value={regionsInput}
                onChange={(e) => setRegionsInput(e.target.value)}
                placeholder="Kosongkan untuk Nasional, mis: Malang, Jawa Timur"
                className="w-full border border-gray-300 rounded-lg px-3 py-2"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-medium text-gray-700 mb-1">Prioritas (1–10)</label>
                <input
                  type="number"
                  min={1}
                  max={10}
                  value={priority}
                  onChange={(e) => setPriority(Number(e.target.value) || 5)}
                  className="w-full border border-gray-300 rounded-lg px-3 py-2"
                />
              </div>
              <div>
                <label className="block font-medium text-gray-700 mb-1">Status</label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as AdCampaignStatus)}
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 bg-white"
                >
                  <option value="ACTIVE">ACTIVE (Tayang)</option>
                  <option value="DRAFT">DRAFT</option>
                  <option value="PAUSED">PAUSED</option>
                  <option value="ENDED">ENDED</option>
                </select>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block font-medium text-gray-700 mb-1">Tanggal Mulai (Opsional)</label>
              <input
                type="date"
                value={startDateStr}
                onChange={(e) => setStartDateStr(e.target.value)}
                className="w-full border border-gray-300 rounded-lg px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-medium text-gray-700 mb-1">Tanggal Berakhir (Opsional)</label>
              <input
                type="date"
                value={endDateStr}
                onChange={(e) => setEndDateStr(e.target.value)}
                className="w-full border border-gray-300 rounded-lg px-3 py-2"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2.5 pt-3 border-t border-gray-100">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 text-sm font-semibold text-white bg-indigo-600 rounded-lg hover:bg-indigo-700 disabled:opacity-50"
            >
              {saving ? 'Menyimpan...' : 'Simpan Kampanye'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
