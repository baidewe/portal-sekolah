import React, { useState, useEffect, useMemo } from 'react';
import {
  Plus,
  UploadCloud,
  RotateCcw,
  AlertTriangle,
  CheckCircle2,
  Database,
  X,
  Wrench,
  Eye,
  RefreshCw,
  GitBranch,
  ShieldCheck,
  Calendar,
} from 'lucide-react';
import {
  PlatformRelease,
  ReleaseStatus,
  ReleaseChannel,
  TenantApplicabilityScope,
} from '../../foundation/release/types';
import { versionService } from '../../foundation/release/VersionService';
import { useAuth } from '../../contexts/AuthContext';
import { resolvePlatformRole } from '../../foundation/security/platformRoles';

function formatDateID(ts?: number) {
  if (!ts) return '-';
  return new Date(ts).toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function formatDateTimeID(ts?: number) {
  if (!ts) return '-';
  return new Date(ts).toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function PlatformReleasePanel() {
  const { profile } = useAuth();
  const platformRole = resolvePlatformRole(profile);
  const canManage = platformRole === 'platform_admin' || platformRole === 'platform_engineer';

  const [releases, setReleases] = useState<PlatformRelease[]>([]);
  const [clientVersion, setClientVersion] = useState<string>('1.0.0');
  const [loading, setLoading] = useState(true);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [selectedDetail, setSelectedDetail] = useState<PlatformRelease | null>(null);
  const [maintenanceTarget, setMaintenanceTarget] = useState<{
    release: PlatformRelease;
    nextEnabled: boolean;
    message: string;
  } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const loadReleases = async () => {
    setLoading(true);
    setError(null);
    try {
      const [result, clientRes] = await Promise.all([
        versionService.getAllReleases(),
        versionService.getCurrentClientVersion(),
      ]);

      if (result.isFailure) {
        setError(result.getError() || 'Gagal memuat release');
      } else {
        setReleases(result.getValue());
      }
      if (clientRes.isSuccess) {
        setClientVersion(clientRes.getValue().currentVersion);
      }
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadReleases();
  }, []);

  const latestStable = useMemo(() => {
    return releases
      .filter((r) => r.releaseChannel === ReleaseChannel.STABLE && r.status === ReleaseStatus.RELEASED)
      .sort((a, b) => (b.releaseDate || b.updatedAt || b.createdAt) - (a.releaseDate || a.updatedAt || a.createdAt))[0];
  }, [releases]);

  const maxBuildNumber = useMemo(() => {
    return releases.reduce((max, r) => Math.max(max, Number(r.buildNumber) || 0), 0);
  }, [releases]);

  const getStatusBadge = (status: ReleaseStatus) => {
    switch (status) {
      case ReleaseStatus.DRAFT:
        return <span className="px-2.5 py-0.5 bg-gray-100 text-gray-700 border border-gray-200 text-xs font-semibold rounded-full">Draft</span>;
      case ReleaseStatus.TESTING:
        return <span className="px-2.5 py-0.5 bg-yellow-100 text-yellow-800 border border-yellow-200 text-xs font-semibold rounded-full">Testing</span>;
      case ReleaseStatus.STAGED:
        return <span className="px-2.5 py-0.5 bg-blue-100 text-blue-800 border border-blue-200 text-xs font-semibold rounded-full">Staged</span>;
      case ReleaseStatus.RELEASED:
        return <span className="px-2.5 py-0.5 bg-emerald-100 text-emerald-800 border border-emerald-200 text-xs font-semibold rounded-full">Released</span>;
      case ReleaseStatus.ROLLED_BACK:
        return <span className="px-2.5 py-0.5 bg-red-100 text-red-800 border border-red-200 text-xs font-semibold rounded-full">Rolled Back</span>;
      case ReleaseStatus.ARCHIVED:
        return <span className="px-2.5 py-0.5 bg-slate-100 text-slate-700 border border-slate-200 text-xs font-semibold rounded-full">Archived</span>;
    }
  };

  const getChannelBadge = (channel: ReleaseChannel) => {
    switch (channel) {
      case ReleaseChannel.STABLE:
        return <span className="px-2 py-0.5 bg-indigo-50 text-indigo-700 border border-indigo-200 text-xs font-semibold rounded">STABLE</span>;
      case ReleaseChannel.BETA:
        return <span className="px-2 py-0.5 bg-sky-50 text-sky-700 border border-sky-200 text-xs font-semibold rounded">BETA</span>;
      case ReleaseChannel.INTERNAL:
        return <span className="px-2 py-0.5 bg-purple-50 text-purple-700 border border-purple-200 text-xs font-semibold rounded">INTERNAL</span>;
    }
  };

  const handlePublish = async (release: PlatformRelease) => {
    if (!canManage) return;
    if (!window.confirm(`Publikasikan rilis v${release.version} (${release.releaseChannel}) ke semua tenant?`)) return;
    setBusyId(release.id);
    setFeedback(null);
    try {
      const res = await versionService.publishRelease(release.id);
      if (res.isFailure) {
        setFeedback({ type: 'error', text: res.getError() });
      } else {
        setFeedback({ type: 'success', text: `Rilis v${release.version} berhasil dipublikasikan.` });
        await loadReleases();
      }
    } catch (e: any) {
      setFeedback({ type: 'error', text: e.message });
    } finally {
      setBusyId(null);
    }
  };

  const handleRollback = async (release: PlatformRelease) => {
    if (!canManage) return;
    if (!window.confirm(`Yakin melakukan rollback pada rilis v${release.version}? Rilis stabil sebelumnya akan kembali menjadi versi aktif.`)) return;
    setBusyId(release.id);
    setFeedback(null);
    try {
      const res = await versionService.rollbackRelease(release.id);
      if (res.isFailure) {
        setFeedback({ type: 'error', text: res.getError() });
      } else {
        setFeedback({ type: 'success', text: `Rilis v${release.version} berhasil di-rollback.` });
        await loadReleases();
      }
    } catch (e: any) {
      setFeedback({ type: 'error', text: e.message });
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmMaintenance = async () => {
    if (!maintenanceTarget || !canManage) return;
    const { release, nextEnabled, message } = maintenanceTarget;
    setBusyId(release.id);
    setFeedback(null);
    try {
      const res = await versionService.toggleReleaseMaintenance(release.id, nextEnabled, message);
      if (res.isFailure) {
        setFeedback({ type: 'error', text: res.getError() });
      } else {
        setFeedback({
          type: 'success',
          text: nextEnabled
            ? `Global Maintenance Mode DIAKTIFKAN pada rilis v${release.version}. Pengguna sekolah akan melihat layar pemeliharaan.`
            : `Global Maintenance Mode DINONAKTIFKAN. Portal sekolah kembali beroperasi normal.`,
        });
        await loadReleases();
      }
    } catch (e: any) {
      setFeedback({ type: 'error', text: e.message });
    } finally {
      setBusyId(null);
      setMaintenanceTarget(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-gray-900 flex items-center">
            <UploadCloud className="w-6 h-6 mr-2 text-indigo-600" />
            Platform Release & Update Management
          </h2>
          <p className="text-sm text-gray-500 mt-1">
            Registri versi resmi EduOS, catatan pembaruan (changelog), notifikasi update klien, dan kendali Global Maintenance Mode.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={loadReleases}
            disabled={loading}
            className="px-3.5 py-2 bg-white border border-gray-300 text-gray-700 rounded-lg text-sm font-medium hover:bg-gray-50 flex items-center disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 mr-1.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          {canManage && (
            <button
              type="button"
              onClick={() => setShowCreateModal(true)}
              className="px-4 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 flex items-center text-sm font-medium shadow-sm"
            >
              <Plus className="w-4 h-4 mr-1.5" />
              Create Release
            </button>
          )}
        </div>
      </div>

      {/* Role Notice */}
      {!canManage && (
        <div className="flex items-center gap-2.5 px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-700">
          <ShieldCheck className="w-4 h-4 text-slate-500 flex-shrink-0" />
          <span>
            Mode Lihat Saja — Hanya <strong>Admin Platform</strong> dan <strong>Teknisi Platform</strong> yang dapat membuat, mempublikasikan, atau mengubah status rilis.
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
          <button type="button" onClick={() => setFeedback(null)} className="ml-4 opacity-70 hover:opacity-100">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Summary KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-gray-500">Rilis Aktif (STABLE)</span>
            <GitBranch className="w-4 h-4 text-indigo-500" />
          </div>
          <div className="text-2xl font-bold text-gray-900 mt-1 font-mono">
            {latestStable ? `v${latestStable.version}` : 'Belum Ada'}
          </div>
          <div className="text-xs text-gray-500 mt-1">
            {latestStable ? `Build #${latestStable.buildNumber} • ${formatDateID(latestStable.releaseDate || latestStable.createdAt)}` : 'Buat & publish rilis pertama'}
          </div>
        </div>

        <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-gray-500">Versi Build Klien</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-500" />
          </div>
          <div className="text-2xl font-bold text-gray-900 mt-1 font-mono">v{clientVersion}</div>
          <div className="text-xs text-gray-500 mt-1">Versi bundle aplikasi berjalan</div>
        </div>

        <div className={`border rounded-xl p-4 shadow-sm ${latestStable?.maintenanceMode ? 'bg-amber-50 border-amber-300' : 'bg-white border-gray-200'}`}>
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-gray-500">Global Maintenance</span>
            <Wrench className={`w-4 h-4 ${latestStable?.maintenanceMode ? 'text-amber-600' : 'text-gray-400'}`} />
          </div>
          <div className={`text-xl font-bold mt-1 ${latestStable?.maintenanceMode ? 'text-amber-800' : 'text-emerald-700'}`}>
            {latestStable?.maintenanceMode ? 'MAINTENANCE AKTIF' : 'NORMAL'}
          </div>
          <div className="text-xs text-gray-500 mt-1">
            {latestStable?.maintenanceMode ? 'Portal sekolah sedang ditahan' : 'Semua sekolah dapat mengakses'}
          </div>
        </div>

        <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-gray-500">Total Rilis</span>
            <Calendar className="w-4 h-4 text-blue-500" />
          </div>
          <div className="text-2xl font-bold text-gray-900 mt-1">{releases.length}</div>
          <div className="text-xs text-gray-500 mt-1">Riwayat rilis di database</div>
        </div>
      </div>

      {/* Main Table Card */}
      <div className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden">
        <div className="p-5">
          {error && (
            <div className="mb-4 p-4 bg-red-50 border-l-4 border-red-500 text-red-700 text-sm">
              {error}
            </div>
          )}

          {loading ? (
            <div className="text-center py-10 text-gray-500">Memuat data releases...</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-gray-200">
                <thead className="bg-gray-50">
                  <tr>
                    <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Version</th>
                    <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Channel</th>
                    <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Status</th>
                    <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Rollout & Flags</th>
                    <th className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Tanggal</th>
                    <th className="px-4 py-3 text-right text-xs font-semibold text-gray-500 uppercase">Actions</th>
                  </tr>
                </thead>
                <tbody className="bg-white divide-y divide-gray-100">
                  {releases.map((release) => {
                    const isLatestActive = latestStable?.id === release.id;
                    const isBusy = busyId === release.id;
                    return (
                      <tr key={release.id} className={release.maintenanceMode ? 'bg-amber-50/40' : 'hover:bg-gray-50/70'}>
                        <td className="px-4 py-4 whitespace-nowrap">
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-bold font-mono text-gray-900">v{release.version}</span>
                            {isLatestActive && (
                              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 border border-emerald-200">
                                AKTIF
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-gray-500 mt-0.5">
                            Build #{release.buildNumber} • Min klien v{release.minimumClientVersion || '1.0.0'}
                          </div>
                        </td>
                        <td className="px-4 py-4 whitespace-nowrap">
                          {getChannelBadge(release.releaseChannel)}
                        </td>
                        <td className="px-4 py-4 whitespace-nowrap">
                          {getStatusBadge(release.status)}
                        </td>
                        <td className="px-4 py-4">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-xs font-medium text-gray-700 bg-gray-100 px-2 py-0.5 rounded">
                              {release.applicabilityScope}
                            </span>
                            {release.maintenanceMode && (
                              <span className="inline-flex items-center text-[11px] font-semibold bg-amber-100 text-amber-800 border border-amber-300 px-2 py-0.5 rounded">
                                <Wrench className="w-3 h-3 mr-1" /> Maintenance
                              </span>
                            )}
                            {release.migrationRequired && (
                              <span className="inline-flex items-center text-[11px] font-semibold bg-orange-100 text-orange-800 border border-orange-200 px-2 py-0.5 rounded">
                                <Database className="w-3 h-3 mr-1" /> Migration
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-4 whitespace-nowrap text-sm text-gray-500">
                          {formatDateID(release.releaseDate || release.createdAt)}
                        </td>
                        <td className="px-4 py-4 whitespace-nowrap text-right text-sm font-medium">
                          <div className="inline-flex items-center justify-end gap-2">
                            {canManage && (release.status === ReleaseStatus.DRAFT || release.status === ReleaseStatus.STAGED || release.status === ReleaseStatus.TESTING) && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handlePublish(release)}
                                className="px-2.5 py-1 text-xs font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg disabled:opacity-50"
                              >
                                Publish
                              </button>
                            )}

                            {canManage && release.status === ReleaseStatus.RELEASED && (
                              <>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() =>
                                    setMaintenanceTarget({
                                      release,
                                      nextEnabled: !release.maintenanceMode,
                                      message: release.maintenanceMessage || '',
                                    })
                                  }
                                  className={`px-2.5 py-1 text-xs font-semibold rounded-lg border disabled:opacity-50 ${
                                    release.maintenanceMode
                                      ? 'text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border-emerald-300'
                                      : 'text-amber-800 bg-amber-50 hover:bg-amber-100 border-amber-300'
                                  }`}
                                >
                                  {release.maintenanceMode ? 'Selesai Maintenance' : 'Maintenance'}
                                </button>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => handleRollback(release)}
                                  className="px-2.5 py-1 text-xs font-semibold text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-lg inline-flex items-center gap-1 disabled:opacity-50"
                                >
                                  <RotateCcw className="w-3 h-3" /> Rollback
                                </button>
                              </>
                            )}

                            <button
                              type="button"
                              onClick={() => setSelectedDetail(release)}
                              className="px-2.5 py-1 text-xs font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 rounded-lg inline-flex items-center gap-1"
                            >
                              <Eye className="w-3 h-3" /> Detail
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                  {releases.length === 0 && (
                    <tr>
                      <td colSpan={6} className="px-4 py-10 text-center text-gray-500">
                        Belum ada release platform yang tercatat. Klik <strong>Create Release</strong> untuk mencatat rilis pertama.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Create Release Modal */}
      {showCreateModal && (
        <CreateReleaseModal
          suggestedBuildNumber={maxBuildNumber + 1}
          suggestedVersion={latestStable ? bumpPatch(latestStable.version) : '1.0.0'}
          onClose={() => setShowCreateModal(false)}
          onSuccess={() => {
            setShowCreateModal(false);
            setFeedback({ type: 'success', text: 'Rilis baru berhasil dibuat.' });
            loadReleases();
          }}
        />
      )}

      {/* Detail Modal */}
      {selectedDetail && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-2xl shadow-xl border border-gray-200 w-full max-w-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-gray-100 bg-gray-50 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <GitBranch className="w-5 h-5 text-indigo-600" />
                <div>
                  <h3 className="font-bold text-gray-900">Detail Rilis v{selectedDetail.version}</h3>
                  <p className="text-xs text-gray-500">Build #{selectedDetail.buildNumber} • ID: {selectedDetail.id}</p>
                </div>
              </div>
              <button type="button" onClick={() => setSelectedDetail(null)} className="text-gray-400 hover:text-gray-600">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 space-y-4 text-sm">
              <div className="grid grid-cols-2 gap-3">
                <div className="p-3 bg-gray-50 rounded-lg border border-gray-100">
                  <div className="text-xs text-gray-500">Channel</div>
                  <div className="mt-1">{getChannelBadge(selectedDetail.releaseChannel)}</div>
                </div>
                <div className="p-3 bg-gray-50 rounded-lg border border-gray-100">
                  <div className="text-xs text-gray-500">Status</div>
                  <div className="mt-1">{getStatusBadge(selectedDetail.status)}</div>
                </div>
                <div className="p-3 bg-gray-50 rounded-lg border border-gray-100">
                  <div className="text-xs text-gray-500">Minimum Client Version</div>
                  <div className="mt-1 font-mono font-semibold text-gray-900">v{selectedDetail.minimumClientVersion || '1.0.0'}</div>
                </div>
                <div className="p-3 bg-gray-50 rounded-lg border border-gray-100">
                  <div className="text-xs text-gray-500">Target Scope</div>
                  <div className="mt-1 font-semibold text-gray-900">{selectedDetail.applicabilityScope}</div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs text-gray-600">
                <div>Dibuat: <strong className="text-gray-900">{formatDateTimeID(selectedDetail.createdAt)}</strong></div>
                <div>Dipublikasikan: <strong className="text-gray-900">{formatDateTimeID(selectedDetail.releaseDate)}</strong></div>
              </div>

              {selectedDetail.maintenanceMode && (
                <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900">
                  <div className="font-semibold flex items-center gap-1.5 text-amber-800">
                    <Wrench className="w-4 h-4" /> Global Maintenance Mode Aktif
                  </div>
                  <p className="text-xs mt-1">
                    {selectedDetail.maintenanceMessage || 'Tidak ada pesan kustom (pesan pemeliharaan default ditampilkan ke sekolah).'}
                  </p>
                </div>
              )}

              <div>
                <div className="text-xs font-semibold uppercase tracking-wider text-gray-500 mb-1.5">Release Notes / Changelog</div>
                <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl whitespace-pre-wrap text-gray-800 leading-relaxed max-h-56 overflow-y-auto">
                  {selectedDetail.releaseNotes || 'Tidak ada catatan rilis.'}
                </div>
              </div>

              <div className="flex justify-end pt-2">
                <button
                  type="button"
                  onClick={() => setSelectedDetail(null)}
                  className="px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50"
                >
                  Tutup
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Maintenance Toggle Confirmation Modal */}
      {maintenanceTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-2xl shadow-xl border border-gray-200 w-full max-w-lg overflow-hidden">
            <div className={`px-6 py-4 border-b flex items-center justify-between ${maintenanceTarget.nextEnabled ? 'bg-amber-50 border-amber-200' : 'bg-emerald-50 border-emerald-200'}`}>
              <div className="flex items-center gap-2">
                <Wrench className={`w-5 h-5 ${maintenanceTarget.nextEnabled ? 'text-amber-600' : 'text-emerald-600'}`} />
                <h3 className="font-bold text-gray-900">
                  {maintenanceTarget.nextEnabled
                    ? `Aktifkan Global Maintenance (v${maintenanceTarget.release.version})`
                    : `Nonaktifkan Global Maintenance (v${maintenanceTarget.release.version})`}
                </h3>
              </div>
              <button type="button" onClick={() => setMaintenanceTarget(null)} className="text-gray-400 hover:text-gray-600">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 space-y-4">
              <div className="flex items-start gap-3 p-3.5 rounded-xl bg-gray-50 border border-gray-200 text-sm text-gray-700">
                <AlertTriangle className="w-5 h-5 text-amber-500 flex-shrink-0 mt-0.5" />
                <div>
                  {maintenanceTarget.nextEnabled ? (
                    <>
                      Seluruh pengguna sekolah di <code>/app</code> akan ditahan sementara di layar <strong>Pemeliharaan Sistem EduOS</strong>.
                      <p className="text-xs text-gray-500 mt-1">
                        Admin Platform, Teknisi, dan Support tetap dapat mengakses <code>/platform</code> dan meninjau portal sekolah.
                      </p>
                    </>
                  ) : (
                    <>
                      Layar pemeliharaan global akan dicabut dan seluruh portal sekolah langsung kembali beroperasi normal.
                    </>
                  )}
                </div>
              </div>

              {maintenanceTarget.nextEnabled && (
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1.5">
                    Pesan Pemeliharaan untuk Seluruh Sekolah (Opsional)
                  </label>
                  <textarea
                    rows={3}
                    value={maintenanceTarget.message}
                    onChange={(e) => setMaintenanceTarget({ ...maintenanceTarget, message: e.target.value })}
                    placeholder="Contoh: Sedang dilakukan pembaruan sistem EduOS dan migrasi database. Estimasi selesai pukul 22.00 WIB."
                    className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                </div>
              )}

              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setMaintenanceTarget(null)}
                  className="px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={busyId === maintenanceTarget.release.id}
                  onClick={handleConfirmMaintenance}
                  className={`px-4 py-2 text-sm font-semibold text-white rounded-lg shadow-sm disabled:opacity-50 ${
                    maintenanceTarget.nextEnabled ? 'bg-amber-600 hover:bg-amber-700' : 'bg-emerald-600 hover:bg-emerald-700'
                  }`}
                >
                  {busyId === maintenanceTarget.release.id
                    ? 'Menyimpan...'
                    : maintenanceTarget.nextEnabled
                      ? 'Aktifkan Maintenance Global'
                      : 'Selesaikan Maintenance'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function bumpPatch(version: string): string {
  const parts = version.replace(/^v/i, '').split('.').map((n) => Number(n) || 0);
  while (parts.length < 3) parts.push(0);
  parts[2] += 1;
  return parts.slice(0, 3).join('.');
}

function CreateReleaseModal({
  suggestedBuildNumber,
  suggestedVersion,
  onClose,
  onSuccess,
}: {
  suggestedBuildNumber: number;
  suggestedVersion: string;
  onClose: () => void;
  onSuccess: () => void;
}) {
  const [formData, setFormData] = useState({
    version: suggestedVersion,
    buildNumber: suggestedBuildNumber,
    releaseChannel: ReleaseChannel.STABLE,
    status: ReleaseStatus.DRAFT,
    releaseNotes: '',
    minimumClientVersion: '1.0.0',
    applicabilityScope: TenantApplicabilityScope.GLOBAL,
    migrationRequired: false,
    maintenanceMode: false,
    maintenanceMessage: '',
  });
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      const res = await versionService.createRelease(formData);
      if (res.isFailure) {
        alert(res.getError());
      } else {
        onSuccess();
      }
    } catch (err: any) {
      alert(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-2xl max-h-[90vh] overflow-y-auto">
        <div className="px-6 py-4 border-b border-gray-100 flex justify-between items-center sticky top-0 bg-white">
          <h3 className="text-lg font-semibold text-gray-900 flex items-center">
            <UploadCloud className="w-5 h-5 mr-2 text-indigo-500" />
            Create New Release
          </h3>
          <button type="button" onClick={onClose} className="text-gray-400 hover:text-gray-600">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Version (SemVer)</label>
              <input
                type="text"
                required
                className="w-full rounded-lg border-gray-300 border p-2 text-sm font-mono"
                value={formData.version}
                onChange={(e) => setFormData({ ...formData, version: e.target.value })}
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Build Number</label>
              <input
                type="number"
                min={1}
                required
                className="w-full rounded-lg border-gray-300 border p-2 text-sm"
                value={formData.buildNumber}
                onChange={(e) => setFormData({ ...formData, buildNumber: parseInt(e.target.value, 10) || 1 })}
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Status Awal</label>
              <select
                className="w-full rounded-lg border-gray-300 border p-2 text-sm"
                value={formData.status}
                onChange={(e) => setFormData({ ...formData, status: e.target.value as ReleaseStatus })}
              >
                <option value={ReleaseStatus.DRAFT}>Draft (Simpan Dulu)</option>
                <option value={ReleaseStatus.STAGED}>Staged (Siap Rilis)</option>
                <option value={ReleaseStatus.RELEASED}>Released (Langsung Aktif)</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Release Channel</label>
              <select
                className="w-full rounded-lg border-gray-300 border p-2 text-sm"
                value={formData.releaseChannel}
                onChange={(e) => setFormData({ ...formData, releaseChannel: e.target.value as ReleaseChannel })}
              >
                <option value={ReleaseChannel.STABLE}>Stable</option>
                <option value={ReleaseChannel.BETA}>Beta / Staged</option>
                <option value={ReleaseChannel.INTERNAL}>Internal Testing</option>
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Target Tenant Scope</label>
              <select
                className="w-full rounded-lg border-gray-300 border p-2 text-sm"
                value={formData.applicabilityScope}
                onChange={(e) => setFormData({ ...formData, applicabilityScope: e.target.value as TenantApplicabilityScope })}
              >
                <option value={TenantApplicabilityScope.GLOBAL}>Global (All Tenants)</option>
                <option value={TenantApplicabilityScope.TENANT}>Selected Tenants (Staged)</option>
                <option value={TenantApplicabilityScope.PLAN}>By Plan (Enterprise Only)</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Minimum Client Version (Forces Update)</label>
            <input
              type="text"
              required
              className="w-full rounded-lg border-gray-300 border p-2 text-sm font-mono"
              value={formData.minimumClientVersion}
              onChange={(e) => setFormData({ ...formData, minimumClientVersion: e.target.value })}
            />
            <p className="text-xs text-gray-500 mt-1">
              Browser klien dengan versi di bawah angka ini akan menampilkan tombol update wajib.
            </p>
          </div>

          <div className="bg-orange-50 p-4 rounded-xl border border-orange-200 space-y-3">
            <h4 className="text-sm font-semibold text-orange-800 flex items-center">
              <Database className="w-4 h-4 mr-2" />
              Migration & Maintenance
            </h4>
            <label className="flex items-center">
              <input
                type="checkbox"
                className="rounded border-gray-300 text-orange-600 focus:ring-orange-500"
                checked={formData.migrationRequired}
                onChange={(e) => setFormData({ ...formData, migrationRequired: e.target.checked })}
              />
              <span className="ml-2 text-sm text-gray-700">Release ini membutuhkan Data Migration</span>
            </label>
            <label className="flex items-center">
              <input
                type="checkbox"
                className="rounded border-gray-300 text-orange-600 focus:ring-orange-500"
                checked={formData.maintenanceMode}
                onChange={(e) => setFormData({ ...formData, maintenanceMode: e.target.checked })}
              />
              <span className="ml-2 text-sm text-gray-700">Aktifkan Global Maintenance Mode saat rilis ini aktif</span>
            </label>
            {formData.maintenanceMode && (
              <textarea
                rows={2}
                value={formData.maintenanceMessage}
                onChange={(e) => setFormData({ ...formData, maintenanceMessage: e.target.value })}
                placeholder="Pesan pemeliharaan yang ditampilkan ke seluruh sekolah (opsional)..."
                className="w-full rounded-lg border-orange-300 border p-2 text-sm bg-white"
              />
            )}
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Release Notes / Changelog</label>
            <textarea
              rows={4}
              required
              className="w-full rounded-lg border-gray-300 border p-2 text-sm"
              value={formData.releaseNotes}
              onChange={(e) => setFormData({ ...formData, releaseNotes: e.target.value })}
              placeholder="Jelaskan fitur baru, perbaikan bug, dan peningkatan performa..."
            />
          </div>

          <div className="flex justify-end space-x-3 pt-4 border-t border-gray-100">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={loading}
              className="px-4 py-2 text-sm font-medium text-white bg-indigo-600 rounded-lg hover:bg-indigo-700 disabled:opacity-50"
            >
              {loading ? 'Menyimpan...' : 'Simpan Release'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
