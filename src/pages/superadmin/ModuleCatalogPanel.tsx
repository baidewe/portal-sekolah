import React, { useState, useEffect, useMemo } from 'react';
import {
  Package,
  RefreshCw,
  Search,
  AlertTriangle,
  CheckCircle2,
  FlaskConical,
  Wrench,
  Archive,
  Database,
  Building2,
  ShieldCheck,
  X,
  MessageSquare,
} from 'lucide-react';
import { moduleCatalogService } from '../../foundation/modules/ModuleCatalogService';
import { PlatformModule, ModuleStatus } from '../../foundation/modules/types';
import { platformHubService } from '../../domains/platform/services';
import { TenantSummary } from '../../domains/platform/types';
import { useAuth } from '../../contexts/AuthContext';
import { resolvePlatformRole } from '../../foundation/security/platformRoles';

const STATUS_META: Record<
  ModuleStatus,
  { label: string; badgeClass: string; desc: string }
> = {
  ACTIVE: {
    label: 'ACTIVE',
    badgeClass: 'bg-emerald-100 text-emerald-800 border-emerald-200',
    desc: 'Aktif & dapat diakses sesuai langganan tenant',
  },
  BETA: {
    label: 'BETA',
    badgeClass: 'bg-blue-100 text-blue-800 border-blue-200',
    desc: 'Tahap uji coba, tetap dapat diakses tenant',
  },
  MAINTENANCE: {
    label: 'MAINTENANCE',
    badgeClass: 'bg-amber-100 text-amber-800 border-amber-300',
    desc: 'Dijeda sementara secara global di semua sekolah',
  },
  DEPRECATED: {
    label: 'DEPRECATED',
    badgeClass: 'bg-orange-100 text-orange-800 border-orange-200',
    desc: 'Akan dihentikan, masih dapat diakses sementara',
  },
  ARCHIVED: {
    label: 'ARCHIVED',
    badgeClass: 'bg-slate-200 text-slate-700 border-slate-300',
    desc: 'Dihentikan permanen secara global',
  },
};

const CATEGORY_LABELS: Record<string, string> = {
  core: 'Core',
  academic: 'Akademik',
  operations: 'Operasional',
  growth: 'Growth',
};

interface PendingStatusChange {
  module: PlatformModule;
  nextStatus: ModuleStatus;
  maintenanceMessage: string;
}

export default function ModuleCatalogPanel() {
  const { profile } = useAuth();
  const platformRole = resolvePlatformRole(profile);
  const canManage = platformRole === 'platform_admin' || platformRole === 'platform_engineer';

  const [modules, setModules] = useState<PlatformModule[]>([]);
  const [persistedCodes, setPersistedCodes] = useState<Set<string>>(new Set());
  const [tenants, setTenants] = useState<TenantSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [savingCode, setSavingCode] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');

  const [pendingChange, setPendingChange] = useState<PendingStatusChange | null>(null);

  const loadData = async () => {
    setLoading(true);
    setFeedback(null);
    try {
      const [resolvedRes, rawDbRes, tenantsRes] = await Promise.all([
        moduleCatalogService.getResolvedCatalog(),
        moduleCatalogService.getAllModules(),
        platformHubService.getAllTenants(),
      ]);

      if (resolvedRes.isSuccess) {
        setModules(resolvedRes.getValue());
      }
      if (rawDbRes.isSuccess) {
        setPersistedCodes(new Set(rawDbRes.getValue().map((m) => m.code)));
      }
      if (tenantsRes.isSuccess) {
        setTenants(tenantsRes.getValue());
      }
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Gagal memuat katalog modul.' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const activeTenants = useMemo(
    () => tenants.filter((t) => t.status === 'ACTIVE'),
    [tenants]
  );

  const adoptionByModule = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const t of activeTenants) {
      for (const mod of t.activeModules || []) {
        counts[mod] = (counts[mod] || 0) + 1;
      }
    }
    return counts;
  }, [activeTenants]);

  const stats = useMemo(() => {
    const total = modules.length;
    const active = modules.filter((m) => m.status === 'ACTIVE').length;
    const beta = modules.filter((m) => m.status === 'BETA').length;
    const maintenanceOrStopped = modules.filter(
      (m) => m.status === 'MAINTENANCE' || m.status === 'DEPRECATED' || m.status === 'ARCHIVED'
    ).length;
    const unsynced = modules.filter((m) => !persistedCodes.has(m.code)).length;
    return { total, active, beta, maintenanceOrStopped, unsynced };
  }, [modules, persistedCodes]);

  const filteredModules = useMemo(() => {
    const q = search.trim().toLowerCase();
    return modules.filter((m) => {
      if (categoryFilter !== 'ALL' && (m.category || 'core') !== categoryFilter) return false;
      if (statusFilter !== 'ALL' && m.status !== statusFilter) return false;
      if (!q) return true;
      return (
        m.name.toLowerCase().includes(q) ||
        m.code.toLowerCase().includes(q) ||
        m.description.toLowerCase().includes(q)
      );
    });
  }, [modules, search, categoryFilter, statusFilter]);

  const handleSyncCatalog = async () => {
    if (!canManage || syncing) return;
    setSyncing(true);
    setFeedback(null);
    try {
      const res = await moduleCatalogService.seedInitialModules();
      if (res.isFailure) {
        setFeedback({ type: 'error', text: res.getError() });
      } else {
        const { created, existing, total } = res.getValue();
        setFeedback({
          type: 'success',
          text:
            created > 0
              ? `Sinkronisasi selesai: ${created} modul baru disimpan ke database (${total} total).`
              : `Seluruh ${existing} modul katalog sudah tersimpan di database.`,
        });
        await loadData();
      }
    } finally {
      setSyncing(false);
    }
  };

  const commitStatusChange = async (
    mod: PlatformModule,
    nextStatus: ModuleStatus,
    maintenanceMessage?: string
  ) => {
    setSavingCode(mod.code);
    setFeedback(null);
    try {
      const res = await moduleCatalogService.updateModuleGlobalConfig(mod.code, {
        status: nextStatus,
        maintenanceMessage,
      });
      if (res.isFailure) {
        setFeedback({ type: 'error', text: res.getError() });
      } else {
        const updated = res.getValue();
        setModules((prev) => prev.map((m) => (m.code === mod.code ? updated : m)));
        setPersistedCodes((prev) => new Set(prev).add(mod.code));
        setFeedback({
          type: 'success',
          text: `Status global modul "${mod.name}" diperbarui menjadi ${nextStatus}.`,
        });
      }
    } finally {
      setSavingCode(null);
      setPendingChange(null);
    }
  };

  const handleStatusSelect = (mod: PlatformModule, nextStatus: ModuleStatus) => {
    if (!canManage || mod.status === nextStatus) return;
    if (nextStatus === 'MAINTENANCE' || nextStatus === 'ARCHIVED') {
      setPendingChange({
        module: mod,
        nextStatus,
        maintenanceMessage:
          nextStatus === 'MAINTENANCE'
            ? mod.maintenanceMessage || ''
            : '',
      });
      return;
    }
    commitStatusChange(mod, nextStatus, '');
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-gray-900 flex items-center">
            <Package className="w-6 h-6 mr-2 text-indigo-600" />
            Global Module Control Plane
          </h2>
          <p className="text-sm text-gray-500 mt-1">
            Kontrol siklus hidup modul EduOS secara terpusat. Mode <span className="font-semibold text-amber-700">MAINTENANCE</span> menjeda akses di semua sekolah tanpa menghapus paket langganan tenant.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={loadData}
            disabled={loading}
            className="px-3.5 py-2 bg-white border border-gray-300 text-gray-700 rounded-lg text-sm font-medium hover:bg-gray-50 flex items-center disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 mr-1.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          {canManage && (
            <button
              type="button"
              onClick={handleSyncCatalog}
              disabled={syncing || loading}
              className={`px-4 py-2 rounded-lg text-sm font-medium flex items-center shadow-sm transition-colors disabled:opacity-50 ${
                stats.unsynced > 0
                  ? 'bg-indigo-600 text-white hover:bg-indigo-700'
                  : 'bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100'
              }`}
            >
              <Database className="w-4 h-4 mr-1.5" />
              {syncing
                ? 'Menyinkronkan...'
                : stats.unsynced > 0
                  ? `Sinkronkan ke DB (${stats.unsynced} belum tersimpan)`
                  : `Katalog Tersinkron (${stats.total}/${stats.total})`}
            </button>
          )}
        </div>
      </div>

      {/* Role notice for Support */}
      {!canManage && (
        <div className="flex items-center gap-2.5 px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-700">
          <ShieldCheck className="w-4 h-4 text-slate-500 flex-shrink-0" />
          <span>
            Mode Lihat Saja — Hanya <strong>Admin Platform</strong> dan <strong>Teknisi Platform</strong> yang dapat mengubah status modul global.
          </span>
        </div>
      )}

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
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="ml-4 opacity-70 hover:opacity-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Summary KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-gray-500">Total Modul</span>
            <Package className="w-4 h-4 text-indigo-500" />
          </div>
          <div className="text-2xl font-bold text-gray-900 mt-1">{stats.total}</div>
          <div className="text-xs text-gray-500 mt-1">
            {stats.total - stats.unsynced}/{stats.total} tersimpan di DB
          </div>
        </div>

        <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-gray-500">Active Global</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-500" />
          </div>
          <div className="text-2xl font-bold text-emerald-700 mt-1">{stats.active}</div>
          <div className="text-xs text-gray-500 mt-1">Berjalan normal untuk tenant</div>
        </div>

        <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-gray-500">Beta / Uji Coba</span>
            <FlaskConical className="w-4 h-4 text-blue-500" />
          </div>
          <div className="text-2xl font-bold text-blue-700 mt-1">{stats.beta}</div>
          <div className="text-xs text-gray-500 mt-1">Aktif dengan label beta</div>
        </div>

        <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-gray-500">Maintenance / Nonaktif</span>
            <Wrench className="w-4 h-4 text-amber-500" />
          </div>
          <div className="text-2xl font-bold text-amber-700 mt-1">{stats.maintenanceOrStopped}</div>
          <div className="text-xs text-gray-500 mt-1">Maintenance, Deprecated, Archived</div>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white border border-gray-200 rounded-xl shadow-sm overflow-hidden">
        <div className="p-4 border-b border-gray-200 bg-gray-50/70 flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nama, kode, atau deskripsi modul..."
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
              <option value="core">Core</option>
              <option value="academic">Akademik</option>
              <option value="operations">Operasional</option>
              <option value="growth">Growth</option>
            </select>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="text-sm bg-white border border-gray-300 rounded-lg px-3 py-2 focus:outline-none focus:border-indigo-500"
            >
              <option value="ALL">Semua Status</option>
              <option value="ACTIVE">ACTIVE</option>
              <option value="BETA">BETA</option>
              <option value="MAINTENANCE">MAINTENANCE</option>
              <option value="DEPRECATED">DEPRECATED</option>
              <option value="ARCHIVED">ARCHIVED</option>
            </select>
          </div>
        </div>

        {/* Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-gray-50 border-b border-gray-200 text-gray-600 text-xs uppercase tracking-wider">
              <tr>
                <th className="px-5 py-3.5 font-semibold">Modul</th>
                <th className="px-5 py-3.5 font-semibold">Adopsi Tenant</th>
                <th className="px-5 py-3.5 font-semibold">Dependensi</th>
                <th className="px-5 py-3.5 font-semibold">Versi</th>
                <th className="px-5 py-3.5 font-semibold text-right">Kontrol Status Global</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {loading ? (
                <tr>
                  <td colSpan={5} className="px-6 py-10 text-center text-gray-500">
                    Memuat katalog modul global...
                  </td>
                </tr>
              ) : filteredModules.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-6 py-10 text-center text-gray-500">
                    Tidak ada modul yang sesuai dengan filter.
                  </td>
                </tr>
              ) : (
                filteredModules.map((mod) => {
                  const adopted = adoptionByModule[mod.code] || 0;
                  const totalActive = activeTenants.length;
                  const pct = totalActive > 0 ? Math.round((adopted / totalActive) * 100) : 0;
                  const isPersisted = persistedCodes.has(mod.code);
                  const isSaving = savingCode === mod.code;
                  const meta = STATUS_META[mod.status] || STATUS_META.ACTIVE;

                  return (
                    <tr
                      key={mod.code}
                      className={`hover:bg-gray-50/80 transition-colors ${
                        mod.status === 'MAINTENANCE' ? 'bg-amber-50/30' : mod.status === 'ARCHIVED' ? 'bg-slate-50/60' : ''
                      }`}
                    >
                      <td className="px-5 py-4 max-w-md">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-bold text-gray-900">{mod.name}</span>
                          <span className="font-mono text-[11px] font-semibold px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-100">
                            {mod.code}
                          </span>
                          {mod.category && (
                            <span className="text-[11px] px-1.5 py-0.5 rounded bg-gray-100 text-gray-600">
                              {CATEGORY_LABELS[mod.category] || mod.category}
                            </span>
                          )}
                          {!isPersisted && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-200">
                              Default SSOT
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-gray-500 mt-1 leading-relaxed">{mod.description}</p>
                        {mod.status === 'MAINTENANCE' && mod.maintenanceMessage && (
                          <div className="mt-2 inline-flex items-start gap-1.5 text-xs bg-amber-100/70 text-amber-900 px-2.5 py-1.5 rounded-lg border border-amber-200">
                            <MessageSquare className="w-3.5 h-3.5 mt-0.5 flex-shrink-0 text-amber-700" />
                            <span>{mod.maintenanceMessage}</span>
                          </div>
                        )}
                      </td>

                      <td className="px-5 py-4 whitespace-nowrap">
                        <div className="flex items-center gap-1.5 text-sm font-medium text-gray-800">
                          <Building2 className="w-3.5 h-3.5 text-gray-400" />
                          <span>
                            {adopted} / {totalActive} sekolah
                          </span>
                        </div>
                        <div className="w-28 h-1.5 bg-gray-100 rounded-full overflow-hidden mt-1.5">
                          <div
                            className="h-full bg-indigo-500 rounded-full transition-all"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </td>

                      <td className="px-5 py-4">
                        {mod.dependencies.length > 0 ? (
                          <div className="flex flex-wrap gap-1">
                            {mod.dependencies.map((dep) => (
                              <span
                                key={dep}
                                className="font-mono text-[11px] px-2 py-0.5 rounded bg-gray-100 text-gray-700"
                              >
                                {dep}
                              </span>
                            ))}
                          </div>
                        ) : (
                          <span className="text-xs text-gray-400">Mandiri</span>
                        )}
                      </td>

                      <td className="px-5 py-4 whitespace-nowrap font-mono text-xs text-gray-600">
                        v{mod.version}
                      </td>

                      <td className="px-5 py-4 whitespace-nowrap text-right">
                        {canManage ? (
                          <div className="inline-flex items-center justify-end gap-2">
                            {mod.status === 'MAINTENANCE' && (
                              <button
                                type="button"
                                disabled={isSaving}
                                onClick={() =>
                                  setPendingChange({
                                    module: mod,
                                    nextStatus: 'MAINTENANCE',
                                    maintenanceMessage: mod.maintenanceMessage || '',
                                  })
                                }
                                title="Edit pesan pemeliharaan"
                                className="px-2 py-1.5 text-xs font-medium text-amber-800 bg-amber-100 hover:bg-amber-200 rounded-lg border border-amber-300 transition-colors"
                              >
                                Pesan
                              </button>
                            )}
                            <select
                              value={mod.status}
                              disabled={isSaving}
                              onChange={(e) => handleStatusSelect(mod, e.target.value as ModuleStatus)}
                              aria-label={`Status global modul ${mod.name}`}
                              className={`text-xs font-semibold px-2.5 py-1.5 rounded-lg border cursor-pointer focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:opacity-50 ${meta.badgeClass}`}
                            >
                              <option value="ACTIVE">ACTIVE</option>
                              <option value="BETA">BETA</option>
                              <option value="MAINTENANCE">MAINTENANCE</option>
                              <option value="DEPRECATED">DEPRECATED</option>
                              <option value="ARCHIVED">ARCHIVED</option>
                            </select>
                          </div>
                        ) : (
                          <span
                            className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold border ${meta.badgeClass}`}
                          >
                            {meta.label}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Confirmation Modal for MAINTENANCE / ARCHIVED */}
      {pendingChange && (
        <div className="fixed inset-0 bg-gray-900/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl border border-gray-200 w-full max-w-lg overflow-hidden">
            <div
              className={`px-6 py-4 border-b flex items-center justify-between ${
                pendingChange.nextStatus === 'MAINTENANCE'
                  ? 'bg-amber-50 border-amber-200'
                  : 'bg-red-50 border-red-200'
              }`}
            >
              <div className="flex items-center gap-2.5">
                {pendingChange.nextStatus === 'MAINTENANCE' ? (
                  <Wrench className="w-5 h-5 text-amber-600" />
                ) : (
                  <Archive className="w-5 h-5 text-red-600" />
                )}
                <h3 className="font-bold text-gray-900">
                  {pendingChange.nextStatus === 'MAINTENANCE'
                    ? `Aktifkan Mode Maintenance: ${pendingChange.module.name}`
                    : `Arsipkan Modul Global: ${pendingChange.module.name}`}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setPendingChange(null)}
                className="text-gray-400 hover:text-gray-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-4">
              <div className="flex items-start gap-3 p-3.5 rounded-xl bg-gray-50 border border-gray-200 text-sm text-gray-700">
                <AlertTriangle className="w-5 h-5 text-amber-500 flex-shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <p>
                    Perubahan ini berdampak langsung ke{' '}
                    <strong>{adoptionByModule[pendingChange.module.code] || 0} sekolah aktif</strong> yang menggunakan modul{' '}
                    <span className="font-mono font-semibold">{pendingChange.module.code}</span>.
                  </p>
                  <p className="text-xs text-gray-500">
                    Konfigurasi paket langganan & toggle per-sekolah <strong>tidak akan dihapus</strong>. Saat status dikembalikan ke{' '}
                    <strong>ACTIVE</strong>, akses sekolah otomatis pulih.
                  </p>
                </div>
              </div>

              {pendingChange.nextStatus === 'MAINTENANCE' && (
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1.5">
                    Pesan Pemeliharaan untuk Sekolah (Opsional)
                  </label>
                  <textarea
                    rows={3}
                    value={pendingChange.maintenanceMessage}
                    onChange={(e) =>
                      setPendingChange({ ...pendingChange, maintenanceMessage: e.target.value })
                    }
                    placeholder="Contoh: Sedang dilakukan pembaruan fitur kalender akademik AI. Estimasi selesai pukul 21.00 WIB."
                    className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500 focus:border-amber-500"
                  />
                  <p className="text-xs text-gray-500 mt-1">
                    Pesan ini akan tampil langsung pada layar pemeliharaan di portal sekolah.
                  </p>
                </div>
              )}

              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setPendingChange(null)}
                  className="px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={savingCode === pendingChange.module.code}
                  onClick={() =>
                    commitStatusChange(
                      pendingChange.module,
                      pendingChange.nextStatus,
                      pendingChange.maintenanceMessage
                    )
                  }
                  className={`px-4 py-2 text-sm font-semibold text-white rounded-lg shadow-sm disabled:opacity-50 ${
                    pendingChange.nextStatus === 'MAINTENANCE'
                      ? 'bg-amber-600 hover:bg-amber-700'
                      : 'bg-red-600 hover:bg-red-700'
                  }`}
                >
                  {savingCode === pendingChange.module.code
                    ? 'Menyimpan...'
                    : pendingChange.nextStatus === 'MAINTENANCE'
                      ? 'Simpan & Aktifkan Maintenance'
                      : 'Konfirmasi Arsipkan Global'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
