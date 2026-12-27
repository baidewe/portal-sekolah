import React, { useState, useEffect } from 'react';
import {
  Building,
  Activity,
  RefreshCw,
  AlertTriangle,
  AlertCircle,
  Box,
  GitBranch,
  Wrench,
  CheckCircle2,
} from 'lucide-react';
import { collection, getDocs } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { useVirtualMode } from '../../contexts/VirtualModeContext';
import { resolveTenantActiveModules } from '../../foundation/modules/moduleRegistry';
import { moduleCatalogService } from '../../foundation/modules/ModuleCatalogService';
import { versionService } from '../../foundation/release/VersionService';
import { PlatformRelease, ReleaseChannel } from '../../foundation/release/types';
import { platformIssueService } from '../../foundation/health/PlatformIssueService';

interface PlatformOverviewPanelProps {
  onNavigateTab?: (tabId: string) => void;
}

export default function PlatformOverviewPanel({ onNavigateTab }: PlatformOverviewPanelProps) {
  const { isVirtualMode, vTenants } = useVirtualMode();
  const [metrics, setMetrics] = useState({
    totalTenants: 0,
    activeTenants: 0,
    expiringTenants: 0,
    expiredTenants: 0,
    suspendedTenants: 0,
    activeModules: 0,
    criticalIssues: 0,
    tenantsPendingUpdate: 0,
  });
  const [latestRelease, setLatestRelease] = useState<PlatformRelease | null>(null);
  const [clientVersion, setClientVersion] = useState<string>('1.0.0');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchMetrics();
  }, [isVirtualMode]);

  const fetchMetrics = async () => {
    setLoading(true);
    try {
      const [releaseRes, clientRes, issueCounts] = await Promise.all([
        versionService.getLatestPlatformRelease(ReleaseChannel.STABLE),
        versionService.getCurrentClientVersion(),
        platformIssueService.getOpenCounts(),
      ]);

      const activeRelease = releaseRes.isSuccess ? releaseRes.getValue() : null;
      const fallbackVer = clientRes.isSuccess ? clientRes.getValue().currentVersion : '1.0.0';
      setLatestRelease(activeRelease);
      setClientVersion(fallbackVer);
      const targetVersion = activeRelease?.version || fallbackVer;

      if (isVirtualMode) {
        const total = vTenants.length;
        const active = vTenants.filter((t) => t.status === 'ACTIVE').length;
        const suspended = vTenants.filter((t) => t.status === 'SUSPENDED').length;
        const pendingUpdate = vTenants.filter(
          (t) =>
            t.status === 'ACTIVE' &&
            versionService.compareVersions(targetVersion, (t as any).currentVersion || '1.0.0') > 0
        ).length;
        setMetrics({
          totalTenants: total,
          activeTenants: active,
          expiringTenants: 0,
          expiredTenants: 0,
          suspendedTenants: suspended,
          activeModules: vTenants.reduce((sum, t: any) => sum + (t.activeModules?.length || 0), 0),
          criticalIssues: issueCounts.criticalOpen,
          tenantsPendingUpdate: pendingUpdate,
        });
      } else {
        const [snap, subsSnap, plansSnap, globalStatusMap] = await Promise.all([
          getDocs(collection(db, 'tenants')),
          getDocs(collection(db, 'tenant_subscriptions')).catch(() => null),
          getDocs(collection(db, 'subscription_plans')).catch(() => null),
          moduleCatalogService.getGlobalStatusMap(),
        ]);

        const subsByTenant: Record<string, any> = {};
        subsSnap?.docs.forEach((d) => {
          const s = d.data();
          if (s.tenantId) {
            const existing = subsByTenant[s.tenantId];
            if (!existing || (s.endDate || 0) > (existing.endDate || 0)) {
              subsByTenant[s.tenantId] = s;
            }
          }
        });
        const plansById: Record<string, any> = {};
        plansSnap?.docs.forEach((d) => {
          plansById[d.id] = d.data();
        });

        const now = Date.now();
        const thirtyDaysMs = 30 * 24 * 60 * 60 * 1000;

        let total = 0;
        let active = 0;
        let suspended = 0;
        let expiring = 0;
        let expired = 0;
        let totalActiveModules = 0;
        let pendingUpdate = 0;

        snap.forEach((docSnap) => {
          const t = docSnap.data();
          total++;
          const sub = subsByTenant[docSnap.id];
          if (sub) {
            if (sub.status === 'EXPIRED' || (sub.endDate && sub.endDate < now)) {
              expired++;
            } else if (sub.status === 'EXPIRING' || (sub.endDate && sub.endDate - now <= thirtyDaysMs)) {
              expiring++;
            }
          }

          if (t.status === 'ACTIVE') {
            active++;
            const plan = sub?.planId ? plansById[sub.planId] : null;
            const rawMods = resolveTenantActiveModules(t, plan?.includedModules, sub?.planId);
            const effectiveMods = rawMods.filter((code) => {
              const st = globalStatusMap[code]?.status || 'ACTIVE';
              return st !== 'MAINTENANCE' && st !== 'ARCHIVED';
            });
            totalActiveModules += effectiveMods.length;

            const tenantVer = t.currentVersion || '1.0.0';
            if (versionService.compareVersions(targetVersion, tenantVer) > 0) {
              pendingUpdate++;
            }
          }
          if (t.status === 'SUSPENDED') suspended++;
        });

        setMetrics({
          totalTenants: total,
          activeTenants: active,
          expiringTenants: expiring,
          expiredTenants: expired,
          suspendedTenants: suspended,
          activeModules: totalActiveModules,
          criticalIssues: issueCounts.criticalOpen,
          tenantsPendingUpdate: pendingUpdate,
        });
      }
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="flex justify-center p-10">
        <RefreshCw className="w-6 h-6 text-neutral-400 animate-spin" strokeWidth={1.5} />
      </div>
    );
  }

  const releaseDateText = latestRelease
    ? new Date(latestRelease.releaseDate || latestRelease.createdAt).toLocaleDateString('id-ID', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      })
    : 'Belum ada rilis tercatat';

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Total Tenants */}
        <div className="bg-white p-5 rounded-xl border border-neutral-900/[0.08] shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-neutral-500">Total tenants</p>
            <Building className="w-4 h-4 text-neutral-400" strokeWidth={1.5} />
          </div>
          <div className="font-mono tabular-nums text-3xl font-medium text-neutral-900 mt-2">
            {metrics.totalTenants}
          </div>
          <div className="mt-3 flex items-center text-xs font-mono tabular-nums">
            <span className="text-emerald-700 font-medium">{metrics.activeTenants} aktif</span>
            <span className="mx-2 text-neutral-300">/</span>
            <span className="text-amber-700 font-medium">{metrics.suspendedTenants} ditangguhkan</span>
          </div>
        </div>

        {/* Subscription Status */}
        <div className="bg-white p-5 rounded-xl border border-neutral-900/[0.08] shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-neutral-500">Langganan berakhir</p>
            <AlertCircle className="w-4 h-4 text-neutral-400" strokeWidth={1.5} />
          </div>
          <div className="font-mono tabular-nums text-3xl font-medium text-neutral-900 mt-2">
            {metrics.expiringTenants + metrics.expiredTenants}
          </div>
          <div className="mt-3 flex items-center text-xs font-mono tabular-nums">
            <span className="text-amber-700 font-medium">{metrics.expiringTenants} segera habis</span>
            <span className="mx-2 text-neutral-300">/</span>
            <span className="text-red-700 font-medium">{metrics.expiredTenants} kedaluwarsa</span>
          </div>
        </div>

        {/* Active Modules */}
        <div className="bg-white p-5 rounded-xl border border-neutral-900/[0.08] shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-neutral-500">Modul aktif</p>
            <Box className="w-4 h-4 text-neutral-400" strokeWidth={1.5} />
          </div>
          <div className="font-mono tabular-nums text-3xl font-medium text-neutral-900 mt-2">
            {metrics.activeModules}
          </div>
          <div className="mt-3 text-xs text-neutral-500">
            Total di seluruh tenant aktif
          </div>
        </div>

        {/* System Health */}
        <div className="bg-white p-5 rounded-xl border border-neutral-900/[0.08] shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-neutral-500">Isu kritis</p>
            <AlertTriangle className="w-4 h-4 text-neutral-400" strokeWidth={1.5} />
          </div>
          <div className="font-mono tabular-nums text-3xl font-medium text-neutral-900 mt-2">
            {metrics.criticalIssues}
          </div>
          <div className="mt-3 flex items-center text-xs">
            {latestRelease?.maintenanceMode ? (
              <span className="text-amber-800 font-medium inline-flex items-center gap-1.5">
                <Wrench className="w-3.5 h-3.5" strokeWidth={1.5} /> Maintenance global aktif
              </span>
            ) : metrics.criticalIssues > 0 ? (
              <span className="text-red-700 font-medium">Perlu tindakan segera</span>
            ) : (
              <span className="text-emerald-700 font-medium inline-flex items-center gap-1.5">
                <Activity className="w-3.5 h-3.5" strokeWidth={1.5} /> Platform sehat
              </span>
            )}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="bg-white p-6 rounded-2xl border border-neutral-900/[0.08] shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-base font-semibold text-neutral-900 flex items-center gap-2">
              <GitBranch className="w-4 h-4 text-neutral-500" strokeWidth={1.5} />
              Informasi versi platform
            </h3>
            {latestRelease?.maintenanceMode && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-medium bg-amber-50 text-amber-800 border border-amber-300/80">
                <Wrench className="w-3.5 h-3.5" strokeWidth={1.5} /> Maintenance
              </span>
            )}
          </div>
          <div className="divide-y divide-neutral-900/[0.06] text-sm">
            <div className="flex justify-between items-center py-2.5">
              <span className="text-neutral-500">Release channel</span>
              <span className="font-mono text-xs font-medium bg-neutral-100 text-neutral-800 border border-neutral-900/[0.08] px-2 py-0.5 rounded-md">
                {latestRelease?.releaseChannel || 'STABLE'}
              </span>
            </div>
            <div className="flex justify-between items-center py-2.5">
              <span className="text-neutral-500">Versi platform</span>
              <span className="font-mono tabular-nums text-neutral-900 font-medium">
                v{latestRelease?.version || clientVersion}
                {latestRelease?.buildNumber ? (
                  <span className="text-xs text-neutral-500 font-normal ml-1.5">(Build #{latestRelease.buildNumber})</span>
                ) : null}
              </span>
            </div>
            <div className="flex justify-between items-center py-2.5">
              <span className="text-neutral-500">Tanggal rilis terakhir</span>
              <span className="font-mono tabular-nums text-neutral-900 text-xs sm:text-sm">{releaseDateText}</span>
            </div>
            <div className="flex justify-between items-center py-2.5">
              <span className="text-neutral-500">Tenant menunggu pembaruan</span>
              {metrics.tenantsPendingUpdate > 0 ? (
                <span className="font-mono tabular-nums font-medium text-amber-700">{metrics.tenantsPendingUpdate} tenant</span>
              ) : (
                <span className="font-medium text-emerald-700 inline-flex items-center gap-1.5 text-xs sm:text-sm">
                  <CheckCircle2 className="w-4 h-4" strokeWidth={1.5} />
                  <span className="font-mono tabular-nums">0</span> tenant (semua terkini)
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="bg-white p-6 rounded-2xl border border-neutral-900/[0.08] shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
          <h3 className="text-base font-semibold text-neutral-900 mb-4 flex items-center gap-2">
            <Activity className="w-4 h-4 text-neutral-500" strokeWidth={1.5} />
            Aksi cepat
          </h3>
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => onNavigateTab?.('health')}
              className="p-3.5 border border-neutral-900/[0.08] rounded-xl hover:bg-neutral-50 hover:border-neutral-900/[0.18] text-left transition-colors duration-150 flex flex-col justify-center"
            >
              <span className="font-medium text-sm text-neutral-900 block">Cek kesehatan tenant</span>
              <span className="text-xs text-neutral-500 mt-1">Jalankan di semua tenant aktif</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigateTab?.('releases')}
              className="p-3.5 border border-neutral-900/[0.08] rounded-xl hover:bg-neutral-50 hover:border-neutral-900/[0.18] text-left transition-colors duration-150 flex flex-col justify-center"
            >
              <span className="font-medium text-sm text-neutral-900 block">Terbitkan rilis baru</span>
              <span className="text-xs text-neutral-500 mt-1">Atur target release channel</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigateTab?.('modules')}
              className="p-3.5 border border-neutral-900/[0.08] rounded-xl hover:bg-neutral-50 hover:border-neutral-900/[0.18] text-left transition-colors duration-150 flex flex-col justify-center"
            >
              <span className="font-medium text-sm text-neutral-900 block">Kelola modul</span>
              <span className="text-xs text-neutral-500 mt-1">Konfigurasi katalog modul global</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigateTab?.('audit')}
              className="p-3.5 border border-neutral-900/[0.08] rounded-xl hover:bg-neutral-50 hover:border-neutral-900/[0.18] text-left transition-colors duration-150 flex flex-col justify-center"
            >
              <span className="font-medium text-sm text-neutral-900 block">Log audit</span>
              <span className="text-xs text-neutral-500 mt-1">Tinjau aktivitas platform</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
