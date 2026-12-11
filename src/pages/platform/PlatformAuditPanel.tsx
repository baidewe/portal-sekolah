import React, { useState, useEffect, useMemo } from 'react';
import {
  FileText,
  Search,
  RefreshCw,
  ShieldAlert,
  AlertTriangle,
  Info,
  Download,
  Eye,
  X,
  Lock,
  Clock,
  User,
} from 'lucide-react';
import {
  AuditCategory,
  AuditSeverity,
  PlatformAuditLog,
  platformAuditService,
} from '../../foundation/audit/PlatformAuditService';

interface PlatformAuditPanelProps {
  tenantId?: string;
  compact?: boolean;
}

const CATEGORY_META: Record<AuditCategory, { label: string; cls: string }> = {
  TENANT: { label: 'Tenant', cls: 'bg-indigo-50 text-indigo-700 border-indigo-200' },
  MODULE: { label: 'Modul', cls: 'bg-blue-50 text-blue-700 border-blue-200' },
  RELEASE: { label: 'Rilis', cls: 'bg-purple-50 text-purple-700 border-purple-200' },
  TEAM: { label: 'Tim Platform', cls: 'bg-fuchsia-50 text-fuchsia-700 border-fuchsia-200' },
  DOMAIN: { label: 'Domain', cls: 'bg-cyan-50 text-cyan-700 border-cyan-200' },
  ISSUE: { label: 'Issue', cls: 'bg-amber-50 text-amber-800 border-amber-200' },
  SUBSCRIPTION: { label: 'Langganan', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  ADS: { label: 'Iklan & Sponsor', cls: 'bg-pink-50 text-pink-700 border-pink-200' },
};

const SEVERITY_META: Record<AuditSeverity, { label: string; cls: string }> = {
  INFO: { label: 'INFO', cls: 'bg-slate-100 text-slate-700 border-slate-200' },
  WARNING: { label: 'WARNING', cls: 'bg-amber-100 text-amber-800 border-amber-300' },
  CRITICAL: { label: 'CRITICAL', cls: 'bg-red-100 text-red-800 border-red-200' },
};

function formatDateTime(ts: number) {
  return new Date(ts).toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export default function PlatformAuditPanel({ tenantId, compact = false }: PlatformAuditPanelProps) {
  const [logs, setLogs] = useState<PlatformAuditLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [severityFilter, setSeverityFilter] = useState<string>('ALL');
  const [selectedLog, setSelectedLog] = useState<PlatformAuditLog | null>(null);

  const loadLogs = async () => {
    setLoading(true);
    setError(null);
    const res = await platformAuditService.getLogs({ tenantId });
    if (res.isFailure) {
      setError(res.getError());
    } else {
      setLogs(res.getValue());
    }
    setLoading(false);
  };

  useEffect(() => {
    loadLogs();
  }, [tenantId]);

  const stats = useMemo(() => {
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);
    const todayTs = startOfToday.getTime();

    return {
      total: logs.length,
      critical: logs.filter((l) => l.severity === 'CRITICAL').length,
      warning: logs.filter((l) => l.severity === 'WARNING').length,
      today: logs.filter((l) => (l.createdAt || 0) >= todayTs).length,
    };
  }, [logs]);

  const filteredLogs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return logs.filter((l) => {
      if (categoryFilter !== 'ALL' && l.category !== categoryFilter) return false;
      if (severityFilter !== 'ALL' && l.severity !== severityFilter) return false;
      if (!q) return true;
      return (
        l.summary.toLowerCase().includes(q) ||
        l.action.toLowerCase().includes(q) ||
        l.actorName.toLowerCase().includes(q) ||
        l.actorEmail.toLowerCase().includes(q) ||
        (l.tenantName || '').toLowerCase().includes(q) ||
        (l.tenantId || '').toLowerCase().includes(q)
      );
    });
  }, [logs, search, categoryFilter, severityFilter]);

  const handleExportCsv = () => {
    if (filteredLogs.length === 0) return;
    const headers = ['Timestamp', 'Severity', 'Category', 'Action', 'Actor Name', 'Actor Email', 'Actor Role', 'Tenant ID', 'Summary'];
    const escape = (val: any) => `"${String(val ?? '').replace(/"/g, '""')}"`;
    const rows = filteredLogs.map((l) =>
      [
        new Date(l.createdAt).toISOString(),
        l.severity,
        l.category,
        l.action,
        l.actorName,
        l.actorEmail,
        l.actorRole,
        l.tenantId || '',
        l.summary,
      ]
        .map(escape)
        .join(',')
    );
    const csv = [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `eduos-platform-audit-${tenantId || 'global'}-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className={`${compact ? 'text-lg' : 'text-xl'} font-bold text-gray-900 flex items-center`}>
            <FileText className="w-5 h-5 mr-2 text-indigo-600" />
            {tenantId ? 'Riwayat Audit Tenant' : 'Platform Audit Trail'}
          </h2>
          <p className="text-sm text-gray-500 mt-0.5">
            Jejak rekam kronologis otomatis setiap perubahan konfigurasi, modul, rilis, dan keamanan platform.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={loadLogs}
            disabled={loading}
            className="px-3.5 py-2 bg-white border border-gray-300 text-gray-700 rounded-lg text-sm font-medium hover:bg-gray-50 flex items-center disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 mr-1.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filteredLogs.length === 0}
            className="px-3.5 py-2 bg-indigo-50 border border-indigo-200 text-indigo-700 rounded-lg text-sm font-medium hover:bg-indigo-100 flex items-center disabled:opacity-50"
          >
            <Download className="w-4 h-4 mr-1.5" />
            Ekspor CSV
          </button>
        </div>
      </div>

      {/* Immutable Notice */}
      {!compact && (
        <div className="flex items-center gap-2.5 px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-600">
          <Lock className="w-4 h-4 text-slate-500 flex-shrink-0" />
          <span>
            Log audit bersifat <strong>immutable (read-only)</strong> — tidak dapat diedit maupun dihapus demi menjaga integritas kepatuhan korporat.
          </span>
        </div>
      )}

      {/* KPI Strip */}
      {!compact && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-sm">
            <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-gray-500">
              <span>Total Log</span>
              <FileText className="w-4 h-4 text-indigo-500" />
            </div>
            <div className="text-2xl font-bold text-gray-900 mt-1">{stats.total}</div>
            <div className="text-xs text-gray-500 mt-1">Aktivitas tercatat</div>
          </div>

          <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-sm">
            <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-gray-500">
              <span>Hari Ini</span>
              <Clock className="w-4 h-4 text-blue-500" />
            </div>
            <div className="text-2xl font-bold text-blue-700 mt-1">{stats.today}</div>
            <div className="text-xs text-gray-500 mt-1">Aksi sejak pukul 00:00</div>
          </div>

          <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-sm">
            <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-gray-500">
              <span>Peringatan</span>
              <AlertTriangle className="w-4 h-4 text-amber-500" />
            </div>
            <div className="text-2xl font-bold text-amber-700 mt-1">{stats.warning}</div>
            <div className="text-xs text-gray-500 mt-1">Perubahan sensitif</div>
          </div>

          <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-sm">
            <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-gray-500">
              <span>Aksi Kritis</span>
              <ShieldAlert className="w-4 h-4 text-red-500" />
            </div>
            <div className="text-2xl font-bold text-red-700 mt-1">{stats.critical}</div>
            <div className="text-xs text-gray-500 mt-1">Suspend, Maintenance, Rollback, Role</div>
          </div>
        </div>
      )}

      {/* Filter & Table */}
      <div className="bg-white border border-gray-200 rounded-xl shadow-sm overflow-hidden">
        <div className="p-4 border-b border-gray-200 bg-gray-50/70 flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari aksi, email aktor, atau nama sekolah..."
              className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-gray-300 rounded-lg focus:outline-none focus:border-indigo-500"
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="text-sm bg-white border border-gray-300 rounded-lg px-3 py-2 focus:outline-none focus:border-indigo-500"
            >
              <option value="ALL">Semua Kategori</option>
              <option value="TENANT">Tenant</option>
              <option value="MODULE">Modul</option>
              <option value="RELEASE">Rilis</option>
              <option value="SUBSCRIPTION">Langganan</option>
              <option value="TEAM">Tim Platform</option>
              <option value="DOMAIN">Domain</option>
              <option value="ISSUE">Issue</option>
              <option value="ADS">Iklan & Sponsor</option>
            </select>
            <select
              value={severityFilter}
              onChange={(e) => setSeverityFilter(e.target.value)}
              className="text-sm bg-white border border-gray-300 rounded-lg px-3 py-2 focus:outline-none focus:border-indigo-500"
            >
              <option value="ALL">Semua Tingkat</option>
              <option value="CRITICAL">CRITICAL</option>
              <option value="WARNING">WARNING</option>
              <option value="INFO">INFO</option>
            </select>
          </div>
        </div>

        {error && (
          <div className="p-4 bg-red-50 text-red-700 text-sm border-b border-red-200">{error}</div>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-gray-50 border-b border-gray-200 text-xs uppercase tracking-wider text-gray-500">
              <tr>
                <th className="px-4 py-3 font-semibold">Waktu</th>
                <th className="px-4 py-3 font-semibold">Aktor</th>
                <th className="px-4 py-3 font-semibold">Kategori & Tingkat</th>
                <th className="px-4 py-3 font-semibold">Ringkasan Aktivitas</th>
                <th className="px-4 py-3 font-semibold text-right">Detail</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {loading ? (
                <tr>
                  <td colSpan={5} className="px-6 py-10 text-center text-gray-500">
                    Memuat log audit platform...
                  </td>
                </tr>
              ) : filteredLogs.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-6 py-10 text-center text-gray-500">
                    {logs.length === 0
                      ? 'Belum ada aktivitas audit yang tercatat. Setiap aksi di Platform HUB akan otomatis direkam di sini.'
                      : 'Tidak ada log audit yang cocok dengan filter.'}
                  </td>
                </tr>
              ) : (
                filteredLogs.map((log) => {
                  const cat = CATEGORY_META[log.category] || { label: log.category, cls: 'bg-gray-100 text-gray-700 border-gray-200' };
                  const sev = SEVERITY_META[log.severity] || SEVERITY_META.INFO;
                  return (
                    <tr key={log.id} className="hover:bg-gray-50/80 transition-colors">
                      <td className="px-4 py-3.5 whitespace-nowrap text-xs text-gray-500 font-mono">
                        {formatDateTime(log.createdAt)}
                      </td>
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <div className="font-medium text-gray-900 text-sm flex items-center gap-1.5">
                          <User className="w-3.5 h-3.5 text-gray-400" />
                          {log.actorName}
                        </div>
                        <div className="text-xs text-gray-500">
                          {log.actorEmail} • <span className="font-medium text-indigo-600">{log.actorRole}</span>
                        </div>
                      </td>
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          <span className={`px-2 py-0.5 rounded text-[11px] font-semibold border ${cat.cls}`}>
                            {cat.label}
                          </span>
                          <span className={`px-2 py-0.5 rounded text-[10px] font-bold border ${sev.cls}`}>
                            {sev.label}
                          </span>
                        </div>
                      </td>
                      <td className="px-4 py-3.5 max-w-md">
                        <div className="text-sm text-gray-900">{log.summary}</div>
                        <div className="text-[11px] font-mono text-gray-400 mt-0.5">
                          {log.action}
                          {log.tenantId && !tenantId ? ` • tenant: ${log.tenantId}` : ''}
                        </div>
                      </td>
                      <td className="px-4 py-3.5 whitespace-nowrap text-right">
                        <button
                          type="button"
                          onClick={() => setSelectedLog(log)}
                          className="px-2.5 py-1 text-xs font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 rounded-lg inline-flex items-center gap-1"
                        >
                          <Eye className="w-3.5 h-3.5" /> Detail
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Detail Modal */}
      {selectedLog && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl border border-gray-200 w-full max-w-xl overflow-hidden">
            <div className="px-6 py-4 bg-gray-50 border-b border-gray-200 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Info className="w-5 h-5 text-indigo-600" />
                <div>
                  <h3 className="font-bold text-gray-900 text-base">Detail Log Audit</h3>
                  <p className="text-xs font-mono text-gray-500">{selectedLog.id}</p>
                </div>
              </div>
              <button type="button" onClick={() => setSelectedLog(null)} className="text-gray-400 hover:text-gray-600">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 space-y-4 text-sm">
              <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl">
                <div className="text-xs font-semibold uppercase tracking-wider text-gray-500">Ringkasan</div>
                <div className="text-gray-900 font-medium mt-1">{selectedLog.summary}</div>
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="p-3 bg-gray-50 rounded-lg border border-gray-100">
                  <span className="text-gray-500 block">Waktu</span>
                  <strong className="text-gray-900 font-mono mt-0.5 block">{formatDateTime(selectedLog.createdAt)}</strong>
                </div>
                <div className="p-3 bg-gray-50 rounded-lg border border-gray-100">
                  <span className="text-gray-500 block">Kode Aksi</span>
                  <strong className="text-gray-900 font-mono mt-0.5 block">{selectedLog.action}</strong>
                </div>
                <div className="p-3 bg-gray-50 rounded-lg border border-gray-100">
                  <span className="text-gray-500 block">Aktor</span>
                  <strong className="text-gray-900 mt-0.5 block">{selectedLog.actorName}</strong>
                  <span className="text-gray-500">{selectedLog.actorEmail} ({selectedLog.actorRole})</span>
                </div>
                <div className="p-3 bg-gray-50 rounded-lg border border-gray-100">
                  <span className="text-gray-500 block">Target / Tenant</span>
                  <strong className="text-gray-900 mt-0.5 block">{selectedLog.tenantName || selectedLog.tenantId || selectedLog.targetLabel || '-'}</strong>
                  {selectedLog.targetId && <span className="font-mono text-gray-500">{selectedLog.targetId}</span>}
                </div>
              </div>

              {selectedLog.metadata && Object.keys(selectedLog.metadata).length > 0 && (
                <div>
                  <div className="text-xs font-semibold uppercase tracking-wider text-gray-500 mb-1.5">Metadata Perubahan</div>
                  <pre className="p-3.5 bg-slate-900 text-slate-100 rounded-xl text-xs font-mono overflow-x-auto max-h-56">
                    {JSON.stringify(selectedLog.metadata, null, 2)}
                  </pre>
                </div>
              )}

              <div className="flex justify-end pt-2">
                <button
                  type="button"
                  onClick={() => setSelectedLog(null)}
                  className="px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50"
                >
                  Tutup
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
