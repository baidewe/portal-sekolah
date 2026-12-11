import React, { useEffect, useState, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { versionService } from '../foundation/release/VersionService';
import { UpdateAvailability } from '../foundation/release/types';
import { DownloadCloud, X, Wrench, RefreshCw, ShieldAlert } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { isPlatformStaffUser } from '../foundation/security/platformRoles';

export default function UpdatePrompt() {
  const { profile } = useAuth();
  const isPlatformStaff = isPlatformStaffUser(profile);

  const [updateStatus, setUpdateStatus] = useState<UpdateAvailability | null>(null);
  const [dismissed, setDismissed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [rechecking, setRechecking] = useState(false);

  const checkUpdate = useCallback(async (isManual = false) => {
    if (isManual) setRechecking(true);
    try {
      const result = await versionService.isUpdateAvailable();
      if (result.isSuccess) {
        setUpdateStatus(result.getValue());
      }
    } catch (error) {
      console.error('Failed to check for updates', error);
    } finally {
      setLoading(false);
      if (isManual) setRechecking(false);
    }
  }, []);

  useEffect(() => {
    checkUpdate(false);

    // Check every 2 minutes so maintenance toggles & new releases propagate promptly
    const interval = setInterval(() => checkUpdate(false), 2 * 60 * 1000);
    return () => clearInterval(interval);
  }, [checkUpdate]);

  const handleUpdate = () => {
    window.location.reload();
  };

  if (loading || !updateStatus) {
    return null;
  }

  // 1. Global Maintenance Mode (blocking screen for school users; non-blocking alert for Platform Staff)
  if (updateStatus.maintenanceMode) {
    if (!isPlatformStaff) {
      return (
        <div className="fixed inset-0 z-[100] bg-slate-900/85 backdrop-blur-sm flex items-center justify-center p-4 print:hidden">
          <div className="bg-white rounded-2xl shadow-2xl border border-amber-200 max-w-lg w-full p-8 text-center">
            <div className="w-16 h-16 bg-amber-100 text-amber-600 rounded-full flex items-center justify-center mx-auto mb-4">
              <Wrench className="w-8 h-8" />
            </div>
            <span className="inline-flex items-center px-3 py-1 rounded-full text-xs font-bold bg-amber-100 text-amber-800 mb-3">
              PEMELIHARAAN SISTEM PUSAT {updateStatus.latestVersion ? `• v${updateStatus.latestVersion}` : ''}
            </span>
            <h2 className="text-xl font-bold text-gray-900 mb-2">
              Portal Sekolah Sedang Dalam Pemeliharaan
            </h2>
            <p className="text-sm text-gray-600 leading-relaxed">
              Tim Platform EduOS sedang melakukan pembaruan atau pemeliharaan sistem untuk meningkatkan stabilitas dan keamanan layanan.
            </p>
            {updateStatus.maintenanceMessage && (
              <div className="mt-4 p-3.5 bg-amber-50 border border-amber-200 rounded-xl text-sm text-amber-900 text-left">
                {updateStatus.maintenanceMessage}
              </div>
            )}
            <p className="text-xs text-gray-500 mt-4">
              Seluruh data sekolah Anda aman. Silakan coba muat ulang beberapa saat lagi.
            </p>
            <div className="mt-6 flex justify-center">
              <button
                type="button"
                disabled={rechecking}
                onClick={() => checkUpdate(true)}
                className="inline-flex items-center px-5 py-2.5 bg-indigo-600 text-white rounded-xl text-sm font-semibold hover:bg-indigo-700 disabled:opacity-50 shadow-sm"
              >
                <RefreshCw className={`w-4 h-4 mr-2 ${rechecking ? 'animate-spin' : ''}`} />
                {rechecking ? 'Memeriksa...' : 'Cek Status Kembali'}
              </button>
            </div>
          </div>
        </div>
      );
    }

    // Platform Staff bypass banner (allows verifying /app safely during maintenance)
    return (
      <div className="fixed bottom-4 left-4 z-50 bg-amber-50 border border-amber-300 rounded-xl shadow-lg px-4 py-3 max-w-md print:hidden">
        <div className="flex items-start gap-2.5">
          <ShieldAlert className="w-5 h-5 text-amber-600 flex-shrink-0 mt-0.5" />
          <div className="text-xs text-amber-900 space-y-1">
            <div className="font-bold text-amber-800">
              GLOBAL MAINTENANCE AKTIF (Mode Staf Platform)
            </div>
            <p>
              Pengguna sekolah sedang ditahan di layar pemeliharaan. Anda tetap dapat meninjau portal ini.
            </p>
            <Link
              to="/platform"
              className="inline-block font-semibold text-indigo-700 hover:text-indigo-900 underline pt-0.5"
            >
              Kelola di Platform HUB → Releases
            </Link>
          </div>
        </div>
      </div>
    );
  }

  // 2. Version Update Prompt
  if (!updateStatus.updateAvailable || dismissed) {
    return null;
  }

  return (
    <div className="fixed bottom-4 right-4 z-50 bg-white border border-indigo-200 rounded-xl shadow-xl p-4 max-w-sm w-full print:hidden">
      <div className="flex items-start justify-between">
        <div className="flex items-center space-x-2.5 text-indigo-600">
          <DownloadCloud className="w-5 h-5" />
          <h3 className="font-bold text-sm text-gray-900">Versi Baru EduOS Tersedia</h3>
        </div>
        {!updateStatus.forceUpdate && (
          <button
            type="button"
            onClick={() => setDismissed(true)}
            className="text-gray-400 hover:text-gray-600 p-1"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      <div className="mt-2 text-sm text-gray-600">
        <p>
          Platform telah diperbarui ke versi <strong className="font-mono text-indigo-700">v{updateStatus.latestVersion}</strong>.
        </p>
        {updateStatus.releaseNotes && (
          <div className="mt-2 text-xs bg-slate-50 border border-slate-200 p-2.5 rounded-lg max-h-28 overflow-y-auto whitespace-pre-wrap text-gray-700">
            {updateStatus.releaseNotes}
          </div>
        )}
      </div>

      <div className="mt-4 flex justify-end space-x-2">
        {!updateStatus.forceUpdate && (
          <button
            type="button"
            onClick={() => setDismissed(true)}
            className="px-3.5 py-1.5 text-xs font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50"
          >
            Nanti
          </button>
        )}
        <button
          type="button"
          onClick={handleUpdate}
          className="px-3.5 py-1.5 text-xs font-semibold text-white bg-indigo-600 rounded-lg hover:bg-indigo-700"
        >
          {updateStatus.forceUpdate ? 'Update Sekarang (Wajib)' : 'Muat Ulang & Update'}
        </button>
      </div>
    </div>
  );
}
