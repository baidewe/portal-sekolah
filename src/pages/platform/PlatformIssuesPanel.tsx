import React, { useState, useEffect, useMemo } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  Radar,
  X,
  Clock,
  Info,
  Building2,
} from 'lucide-react';
import {
  IssueCategory,
  IssueStatus,
  Severity,
  TenantIssue,
} from '../../foundation/health/types';
import { platformIssueService } from '../../foundation/health/PlatformIssueService';
import { platformHubService } from '../../domains/platform/services';
import { TenantSummary } from '../../domains/platform/types';
import { useTenant } from '../../foundation/tenant/TenantContext';

interface PlatformIssuesPanelProps {
  tenantId?: string;
  tenantName?: string;
  compact?: boolean;
  onChanged?: () => void;
}

const SEVERITY_META: Record<Severity, { label: string; cls: string }> = {
  CRITICAL: { label: 'CRITICAL', cls: 'bg-red-100 text-red-800 border-red-200' },
  ERROR: { label: 'ERROR', cls: 'bg-rose-100 text-rose-800 border-rose-200' },
  WARNING: { label: 'WARNING', cls: 'bg-amber-100 text-amber-800 border-amber-300' },
  INFO: { label: 'INFO', cls: 'bg-blue-100 text-blue-800 border-blue-200' },
};

const STATUS_META: Record<IssueStatus, { label: string; cls: string }> = {
  OPEN: { label: 'Open', cls: 'bg-red-50 text-red-700 border-red-200' },
  ACKNOWLEDGED: { label: 'Ditangani', cls: 'bg-amber-50 text-amber-800 border-amber-200' },
  RESOLVED: { label: 'Selesai', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  DISMISSED: { label: 'Diabaikan', cls: 'bg-slate-100 text-slate-600 border-slate-200' },
};

function formatDateTime(ts?: number) {
  if (!ts) return '-';
  return new Date(ts).toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function PlatformIssuesPanel({
  tenantId,
  tenantName,
  compact = false,
  onChanged,
}: PlatformIssuesPanelProps) {
  const { securityContext } = useTenant();

  const [issues, setIssues] = useState<TenantIssue[]>([]);
  const [tenants, setTenants] = useState<TenantSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [scanning, setScanning] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('ACTIVE'); // ACTIVE = OPEN + ACKNOWLEDGED
  const [severityFilter, setSeverityFilter] = useState<string>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');

  const [showCreateModal, setShowCreateModal] = useState(false);
  const [resolveTarget, setResolveTarget] = useState<{
    issue: TenantIssue;
    nextStatus: 'RESOLVED' | 'DISMISSED';
    note: string;
  } | null>(null);

  const loadData = async () => {
    setLoading(true);
    try {
      const [issuesRes, tenantsRes] = await Promise.all([
        platformIssueService.getAllIssues({ tenantId }),
        tenantId ? Promise.resolve(null) : platformHubService.getAllTenants(),
      ]);

      if (issuesRes.isFailure) {
        setFeedback({ type: 'error', text: issuesRes.getError() });
      } else {
        setIssues(issuesRes.getValue());
      }
      if (tenantsRes && tenantsRes.isSuccess) {
        setTenants(tenantsRes.getValue());
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [tenantId]);

  const tenantNameMap = useMemo(() => {
    const map: Record<string, string> = {};
    for (const t of tenants) map[t.id] = t.name;
    if (tenantId && tenantName) map[tenantId] = tenantName;
    return map;
  }, [tenants, tenantId, tenantName]);

  const stats = useMemo(() => {
    const open = issues.filter((i) => i.status === 'OPEN').length;
    const acknowledged = issues.filter((i) => i.status === 'ACKNOWLEDGED').length;
    const critical = issues.filter(
      (i) => (i.status === 'OPEN' || i.status === 'ACKNOWLEDGED') && (i.severity === 'CRITICAL' || i.severity === 'ERROR')
    ).length;
    const resolved = issues.filter((i) => i.status === 'RESOLVED').length;
    return { open, acknowledged, critical, resolved };
  }, [issues]);

  const filteredIssues = useMemo(() => {
    const q = search.trim().toLowerCase();
    return issues.filter((i) => {
      if (statusFilter === 'ACTIVE' && i.status !== 'OPEN' && i.status !== 'ACKNOWLEDGED') return false;
      if (statusFilter !== 'ALL' && statusFilter !== 'ACTIVE' && i.status !== statusFilter) return false;
      if (severityFilter !== 'ALL' && i.severity !== severityFilter) return false;
      if (categoryFilter !== 'ALL' && i.category !== categoryFilter) return false;
      if (!q) return true;
      const tName = i.tenantName || tenantNameMap[i.tenantId] || i.tenantId;
      return (
        (i.title || '').toLowerCase().includes(q) ||
        i.message.toLowerCase().includes(q) ||
        tName.toLowerCase().includes(q) ||
        i.category.toLowerCase().includes(q)
      );
    });
  }, [issues, statusFilter, severityFilter, categoryFilter, search, tenantNameMap]);

  const handleAutoScan = async () => {
    if (!securityContext || scanning) return;
    setScanning(true);
    setFeedback(null);
    try {
      const res = await platformIssueService.runAutoHealthScan(securityContext, tenantId);
      if (res.isFailure) {
        setFeedback({ type: 'error', text: res.getError() });
      } else {
        const s = res.getValue();
        setFeedback({
          type: 'success',
          text:
            s.created === 0 && s.autoResolved === 0
              ? `Pemindaian selesai (${s.scannedTenants} sekolah diperiksa): Tidak ada issue baru terdeteksi (${s.activeDetected} aktif).`
              : `Pemindaian selesai (${s.scannedTenants} sekolah): ${s.created} issue baru terdeteksi, ${s.autoResolved} otomatis ditandai selesai.`,
        });
        await loadData();
        onChanged?.();
      }
    } finally {
      setScanning(false);
    }
  };

  const handleQuickStatus = async (issue: TenantIssue, nextStatus: IssueStatus, note?: string) => {
    setBusyId(issue.id);
    setFeedback(null);
    try {
      const res = await platformIssueService.updateIssueStatus(issue.id, nextStatus, note);
      if (res.isFailure) {
        setFeedback({ type: 'error', text: res.getError() });
      } else {
        const updated = res.getValue();
        setIssues((prev) => prev.map((i) => (i.id === issue.id ? updated : i)));
        setFeedback({
          type: 'success',
          text: `Status issue "${issue.title || issue.id}" diperbarui menjadi ${STATUS_META[nextStatus].label}.`,
        });
        onChanged?.();
      }
    } finally {
      setBusyId(null);
      setResolveTarget(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className={`${compact ? 'text-lg' : 'text-xl'} font-bold text-gray-900 flex items-center`}>
            <AlertCircle className="w-5 h-5 mr-2 text-indigo-600" />
            {tenantId ? 'Daftar Issue & Tiket Kendala Tenant' : 'Platform Issues & Incident Center'}
          </h2>
          <p className="text-sm text-gray-500 mt-0.5">
            Pantau temuan kesehatan otomatis serta catat & tindak lanjuti tiket kendala sekolah antar tim Support dan Teknisi.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleAutoScan}
            disabled={scanning || !securityContext}
            className="px-3.5 py-2 bg-amber-50 border border-amber-300 text-amber-800 rounded-lg text-sm font-semibold hover:bg-amber-100 flex items-center disabled:opacity-50"
          >
            <Radar className={`w-4 h-4 mr-1.5 ${scanning ? 'animate-spin' : ''}`} />
            {scanning ? 'Memindai...' : 'Scan Kesehatan Tenant'}
          </button>
          <button
            type="button"
            onClick={() => setShowCreateModal(true)}
            className="px-3.5 py-2 bg-indigo-600 text-white rounded-lg text-sm font-medium hover:bg-indigo-700 flex items-center shadow-sm"
          >
            <Plus className="w-4 h-4 mr-1.5" />
            Catat Issue
          </button>
        </div>
      </div>

      {/* Feedback Banner */}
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

      {/* KPI Strip */}
      {!compact && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-sm">
            <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-gray-500">
              <span>Issue Terbuka</span>
              <AlertCircle className="w-4 h-4 text-red-500" />
            </div>
            <div className="text-2xl font-bold text-gray-900 mt-1">{stats.open}</div>
            <div className="text-xs text-gray-500 mt-1">Menunggu ditangani</div>
          </div>

          <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-sm">
            <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-gray-500">
              <span>Kritis / Error Aktif</span>
              <ShieldAlert className="w-4 h-4 text-rose-600" />
            </div>
            <div className="text-2xl font-bold text-rose-700 mt-1">{stats.critical}</div>
            <div className="text-xs text-gray-500 mt-1">Prioritas tinggi</div>
          </div>

          <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-sm">
            <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-gray-500">
              <span>Sedang Ditangani</span>
              <Clock className="w-4 h-4 text-amber-500" />
            </div>
            <div className="text-2xl font-bold text-amber-700 mt-1">{stats.acknowledged}</div>
            <div className="text-xs text-gray-500 mt-1">Dalam proses teknisi</div>
          </div>

          <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-sm">
            <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-gray-500">
              <span>Terselesaikan</span>
              <CheckCircle2 className="w-4 h-4 text-emerald-500" />
            </div>
            <div className="text-2xl font-bold text-emerald-700 mt-1">{stats.resolved}</div>
            <div className="text-xs text-gray-500 mt-1">Riwayat penyelesaian</div>
          </div>
        </div>
      )}

      {/* Filter & List */}
      <div className="bg-white border border-gray-200 rounded-xl shadow-sm overflow-hidden">
        <div className="p-4 border-b border-gray-200 bg-gray-50/70 flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari judul, deskripsi, atau sekolah..."
              className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-gray-300 rounded-lg focus:outline-none focus:border-indigo-500"
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="text-sm bg-white border border-gray-300 rounded-lg px-3 py-2 focus:outline-none focus:border-indigo-500"
            >
              <option value="ACTIVE">Aktif (Open & Ditangani)</option>
              <option value="ALL">Semua Status</option>
              <option value="OPEN">Open</option>
              <option value="ACKNOWLEDGED">Ditangani</option>
              <option value="RESOLVED">Selesai</option>
              <option value="DISMISSED">Diabaikan</option>
            </select>
            <select
              value={severityFilter}
              onChange={(e) => setSeverityFilter(e.target.value)}
              className="text-sm bg-white border border-gray-300 rounded-lg px-3 py-2 focus:outline-none focus:border-indigo-500"
            >
              <option value="ALL">Semua Severity</option>
              <option value="CRITICAL">CRITICAL</option>
              <option value="ERROR">ERROR</option>
              <option value="WARNING">WARNING</option>
              <option value="INFO">INFO</option>
            </select>
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="text-sm bg-white border border-gray-300 rounded-lg px-3 py-2 focus:outline-none focus:border-indigo-500"
            >
              <option value="ALL">Semua Kategori</option>
              <option value="SUBSCRIPTION">SUBSCRIPTION</option>
              <option value="MODULE">MODULE</option>
              <option value="RELEASE">RELEASE</option>
              <option value="CONFIGURATION">CONFIGURATION</option>
              <option value="OPERATIONAL">OPERATIONAL</option>
              <option value="SECURITY">SECURITY</option>
            </select>
            <button
              type="button"
              onClick={loadData}
              disabled={loading}
              title="Refresh"
              className="p-2 bg-white border border-gray-300 text-gray-600 rounded-lg hover:bg-gray-50 disabled:opacity-50"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        <div className="divide-y divide-gray-100">
          {loading ? (
            <div className="py-10 text-center text-gray-500 text-sm">Memuat daftar issue...</div>
          ) : filteredIssues.length === 0 ? (
            <div className="py-12 px-6 text-center">
              <CheckCircle2 className="w-10 h-10 text-emerald-400 mx-auto mb-2.5" />
              <h4 className="font-semibold text-gray-900">
                {statusFilter === 'ACTIVE' ? 'Tidak Ada Issue Aktif' : 'Belum Ada Data Issue'}
              </h4>
              <p className="text-sm text-gray-500 mt-1 max-w-md mx-auto">
                {statusFilter === 'ACTIVE'
                  ? 'Semua tenant dalam kondisi sehat. Anda dapat menekan "Scan Kesehatan Tenant" untuk pemeriksaan menyeluruh atau "Catat Issue" untuk laporan manual.'
                  : 'Tidak ada issue yang cocok dengan filter saat ini.'}
              </p>
            </div>
          ) : (
            filteredIssues.map((issue) => {
              const sev = SEVERITY_META[issue.severity] || SEVERITY_META.INFO;
              const st = STATUS_META[issue.status] || STATUS_META.OPEN;
              const isBusy = busyId === issue.id;
              const displayTenant = issue.tenantName || tenantNameMap[issue.tenantId] || issue.tenantId;

              return (
                <div key={issue.id} className="p-5 hover:bg-gray-50/70 transition-colors">
                  <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                    <div className="space-y-1.5 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className={`px-2 py-0.5 text-[11px] font-bold rounded border ${sev.cls}`}>
                          {sev.label}
                        </span>
                        <span className={`px-2 py-0.5 text-[11px] font-semibold rounded-full border ${st.cls}`}>
                          {st.label}
                        </span>
                        <span className="px-2 py-0.5 text-[11px] font-mono rounded bg-gray-100 text-gray-700">
                          {issue.category}
                        </span>
                        {issue.source === 'AUTO_SCAN' ? (
                          <span className="px-2 py-0.5 text-[10px] font-semibold rounded bg-indigo-50 text-indigo-700 border border-indigo-100">
                            AUTO SCAN
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 text-[10px] font-semibold rounded bg-slate-100 text-slate-600">
                            MANUAL
                          </span>
                        )}
                      </div>

                      <h4 className="font-bold text-gray-900 text-base">
                        {issue.title || issue.message}
                      </h4>
                      {issue.title && (
                        <p className="text-sm text-gray-600 leading-relaxed">{issue.message}</p>
                      )}

                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-gray-500 pt-1">
                        {!tenantId && (
                          <span className="inline-flex items-center font-medium text-gray-700">
                            <Building2 className="w-3.5 h-3.5 mr-1 text-indigo-500" />
                            {displayTenant}
                          </span>
                        )}
                        <span>Dilaporkan: {formatDateTime(issue.createdAt)}</span>
                        {issue.createdByName && <span>Oleh: {issue.createdByName}</span>}
                        {issue.resolvedAt && <span>Selesai: {formatDateTime(issue.resolvedAt)}</span>}
                      </div>

                      {issue.resolutionNote && (
                        <div className="mt-2 p-2.5 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-900">
                          <strong>Catatan Penyelesaian:</strong> {issue.resolutionNote}
                        </div>
                      )}
                    </div>

                    {/* Actions */}
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {issue.status === 'OPEN' && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleQuickStatus(issue, 'ACKNOWLEDGED')}
                          className="px-3 py-1.5 text-xs font-semibold text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-300 rounded-lg disabled:opacity-50"
                        >
                          Tangani
                        </button>
                      )}
                      {(issue.status === 'OPEN' || issue.status === 'ACKNOWLEDGED') && (
                        <>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => setResolveTarget({ issue, nextStatus: 'RESOLVED', note: '' })}
                            className="px-3 py-1.5 text-xs font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg disabled:opacity-50"
                          >
                            Selesaikan
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => setResolveTarget({ issue, nextStatus: 'DISMISSED', note: '' })}
                            className="px-3 py-1.5 text-xs font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-lg disabled:opacity-50"
                          >
                            Abaikan
                          </button>
                        </>
                      )}
                      {(issue.status === 'RESOLVED' || issue.status === 'DISMISSED') && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleQuickStatus(issue, 'OPEN')}
                          className="px-3 py-1.5 text-xs font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 rounded-lg disabled:opacity-50"
                        >
                          Buka Kembali
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Create Manual Issue Modal */}
      {showCreateModal && (
        <CreateIssueModal
          fixedTenantId={tenantId}
          fixedTenantName={tenantName}
          tenants={tenants}
          onClose={() => setShowCreateModal(false)}
          onCreated={() => {
            setShowCreateModal(false);
            setFeedback({ type: 'success', text: 'Issue baru berhasil dicatat.' });
            loadData();
            onChanged?.();
          }}
        />
      )}

      {/* Resolve / Dismiss Modal */}
      {resolveTarget && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl border border-gray-200 w-full max-w-md overflow-hidden">
            <div className="px-6 py-4 bg-gray-50 border-b border-gray-200 flex items-center justify-between">
              <h3 className="font-bold text-gray-900">
                {resolveTarget.nextStatus === 'RESOLVED' ? 'Selesaikan Issue' : 'Abaikan Issue'}
              </h3>
              <button type="button" onClick={() => setResolveTarget(null)} className="text-gray-400 hover:text-gray-600">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 space-y-4">
              <p className="text-sm text-gray-700 font-medium">
                {resolveTarget.issue.title || resolveTarget.issue.message}
              </p>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1.5">
                  Catatan Penyelesaian / Alasan (Opsional)
                </label>
                <textarea
                  rows={3}
                  value={resolveTarget.note}
                  onChange={(e) => setResolveTarget({ ...resolveTarget, note: e.target.value })}
                  placeholder="Contoh: Modul dependensi sudah diaktifkan kembali dan diverifikasi bersama admin sekolah."
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setResolveTarget(null)}
                  className="px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={busyId === resolveTarget.issue.id}
                  onClick={() => handleQuickStatus(resolveTarget.issue, resolveTarget.nextStatus, resolveTarget.note)}
                  className={`px-4 py-2 text-sm font-semibold text-white rounded-lg disabled:opacity-50 ${
                    resolveTarget.nextStatus === 'RESOLVED' ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-slate-700 hover:bg-slate-800'
                  }`}
                >
                  {busyId === resolveTarget.issue.id ? 'Menyimpan...' : 'Simpan'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function CreateIssueModal({
  fixedTenantId,
  fixedTenantName,
  tenants,
  onClose,
  onCreated,
}: {
  fixedTenantId?: string;
  fixedTenantName?: string;
  tenants: TenantSummary[];
  onClose: () => void;
  onCreated: () => void;
}) {
  const [selectedTenantId, setSelectedTenantId] = useState(fixedTenantId || tenants[0]?.id || '');
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<IssueCategory>('OPERATIONAL');
  const [severity, setSeverity] = useState<Severity>('WARNING');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTenantId) {
      alert('Pilih tenant sekolah terlebih dahulu.');
      return;
    }
    setSubmitting(true);
    try {
      const targetTenantName =
        fixedTenantName || tenants.find((t) => t.id === selectedTenantId)?.name || selectedTenantId;
      const res = await platformIssueService.createManualIssue({
        tenantId: selectedTenantId,
        tenantName: targetTenantName,
        title,
        category,
        severity,
        message,
      });
      if (res.isFailure) {
        alert(res.getError());
      } else {
        onCreated();
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-xl border border-gray-200 w-full max-w-lg overflow-hidden">
        <div className="px-6 py-4 bg-gray-50 border-b border-gray-200 flex items-center justify-between">
          <h3 className="font-bold text-gray-900 flex items-center gap-2">
            <AlertTriangle className="w-5 h-5 text-indigo-600" />
            Catat Issue / Tiket Kendala Baru
          </h3>
          <button type="button" onClick={onClose} className="text-gray-400 hover:text-gray-600">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {!fixedTenantId && (
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Sekolah / Tenant</label>
              <select
                required
                value={selectedTenantId}
                onChange={(e) => setSelectedTenantId(e.target.value)}
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-indigo-500"
              >
                <option value="" disabled>Pilih Sekolah...</option>
                {tenants.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} ({t.code})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Judul Kendala</label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Contoh: Kendala sinkronisasi jadwal atau akses modul SPP"
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-indigo-500"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Kategori</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as IssueCategory)}
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-indigo-500"
              >
                <option value="OPERATIONAL">OPERATIONAL</option>
                <option value="MODULE">MODULE</option>
                <option value="SUBSCRIPTION">SUBSCRIPTION</option>
                <option value="CONFIGURATION">CONFIGURATION</option>
                <option value="RELEASE">RELEASE</option>
                <option value="SECURITY">SECURITY</option>
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Severity</label>
              <select
                value={severity}
                onChange={(e) => setSeverity(e.target.value as Severity)}
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-indigo-500"
              >
                <option value="INFO">INFO</option>
                <option value="WARNING">WARNING</option>
                <option value="ERROR">ERROR</option>
                <option value="CRITICAL">CRITICAL</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Deskripsi Detail</label>
            <textarea
              rows={4}
              required
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Jelaskan kronologi kendala yang dilaporkan sekolah atau ditemukan tim support..."
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-indigo-500"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-gray-100">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 text-sm font-semibold text-white bg-indigo-600 rounded-lg hover:bg-indigo-700 disabled:opacity-50"
            >
              {submitting ? 'Menyimpan...' : 'Simpan Issue'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
