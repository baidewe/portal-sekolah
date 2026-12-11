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
        <RefreshCw className="w-8 h-8 text-indigo-500 animate-spin" />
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
        <div className="bg-white p-6 rounded-xl border border-gray-200 shadow-sm">
          <div className="flex justify-between items-start">
            <div>
              <p className="text-sm font-medium text-gray-500">Total Tenants</p>
              <h3 className="text-3xl font-bold text-gray-900 mt-1">{metrics.totalTenants}</h3>
            </div>
            <div className="bg-blue-50 p-2 rounded-lg text-blue-600">
              <Building className="w-6 h-6" />
            </div>
          </div>
          <div className="mt-4 flex items-center text-sm">
            <span className="text-green-600 font-medium">{metrics.activeTenants} Active</span>
            <span className="mx-2 text-gray-300">|</span>
            <span className="text-orange-600 font-medium">{metrics.suspendedTenants} Suspended</span>
          </div>
        </div>

        {/* Subscription Status */}
        <div className="bg-white p-6 rounded-xl border border-gray-200 shadow-sm">
          <div className="flex justify-between items-start">
            <div>
              <p className="text-sm font-medium text-gray-500">Expiring/Expired</p>
              <h3 className="text-3xl font-bold text-gray-900 mt-1">{metrics.expiringTenants + metrics.expiredTenants}</h3>
            </div>
            <div className="bg-orange-50 p-2 rounded-lg text-orange-600">
              <AlertCircle className="w-6 h-6" />
            </div>
          </div>
          <div className="mt-4 flex items-center text-sm">
            <span className="text-orange-600 font-medium">{metrics.expiringTenants} Expiring</span>
            <span className="mx-2 text-gray-300">|</span>
            <span className="text-red-600 font-medium">{metrics.expiredTenants} Expired</span>
          </div>
        </div>

        {/* Active Modules */}
        <div className="bg-white p-6 rounded-xl border border-gray-200 shadow-sm">
          <div className="flex justify-between items-start">
            <div>
              <p className="text-sm font-medium text-gray-500">Active Modules</p>
              <h3 className="text-3xl font-bold text-gray-900 mt-1">{metrics.activeModules}</h3>
            </div>
            <div className="bg-indigo-50 p-2 rounded-lg text-indigo-600">
              <Box className="w-6 h-6" />
            </div>
          </div>
          <div className="mt-4 flex items-center text-sm">
            <span className="text-gray-500">Across all active tenants</span>
          </div>
        </div>

        {/* System Health */}
        <div className="bg-white p-6 rounded-xl border border-gray-200 shadow-sm">
          <div className="flex justify-between items-start">
            <div>
              <p className="text-sm font-medium text-gray-500">Critical Issues</p>
              <h3 className="text-3xl font-bold text-gray-900 mt-1">{metrics.criticalIssues}</h3>
            </div>
            <div className="bg-red-50 p-2 rounded-lg text-red-600">
              <AlertTriangle className="w-6 h-6" />
            </div>
          </div>
          <div className="mt-4 flex items-center text-sm">
            {latestRelease?.maintenanceMode ? (
              <span className="text-amber-700 font-medium flex items-center">
                <Wrench className="w-4 h-4 mr-1" /> Global Maintenance Aktif
              </span>
            ) : metrics.criticalIssues > 0 ? (
              <span className="text-red-600 font-medium">Requires immediate action</span>
            ) : (
              <span className="text-green-600 font-medium flex items-center">
                <Activity className="w-4 h-4 mr-1" /> Platform Healthy
              </span>
            )}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="bg-white p-6 rounded-xl border border-gray-200 shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-lg font-bold text-gray-900 flex items-center">
              <GitBranch className="w-5 h-5 mr-2 text-indigo-600" /> Platform Version Info
            </h3>
            {latestRelease?.maintenanceMode && (
              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-100 text-amber-800 border border-amber-300">
                <Wrench className="w-3 h-3 mr-1" /> MAINTENANCE
              </span>
            )}
          </div>
          <div className="space-y-4">
            <div className="flex justify-between items-center py-2 border-b border-gray-100">
              <span className="text-gray-500">Release Channel</span>
              <span className="bg-indigo-100 text-indigo-800 px-2.5 py-0.5 rounded-full text-xs font-semibold">
                {latestRelease?.releaseChannel || 'STABLE'}
              </span>
            </div>
            <div className="flex justify-between items-center py-2 border-b border-gray-100">
              <span className="text-gray-500">Platform Version</span>
              <span className="font-mono text-gray-900 font-semibold">
                v{latestRelease?.version || clientVersion}
                {latestRelease?.buildNumber ? (
                  <span className="text-xs text-gray-400 font-normal ml-1.5">(Build #{latestRelease.buildNumber})</span>
                ) : null}
              </span>
            </div>
            <div className="flex justify-between items-center py-2 border-b border-gray-100">
              <span className="text-gray-500">Last Release Date</span>
              <span className="text-gray-900">{releaseDateText}</span>
            </div>
            <div className="flex justify-between items-center py-2">
              <span className="text-gray-500">Tenants Pending Update</span>
              {metrics.tenantsPendingUpdate > 0 ? (
                <span className="font-bold text-orange-600">{metrics.tenantsPendingUpdate} Tenant</span>
              ) : (
                <span className="font-semibold text-emerald-600 inline-flex items-center text-sm">
                  <CheckCircle2 className="w-4 h-4 mr-1" /> 0 Tenant (Semua Terkini)
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="bg-white p-6 rounded-xl border border-gray-200 shadow-sm">
          <h3 className="text-lg font-bold text-gray-900 mb-4 flex items-center">
            <Activity className="w-5 h-5 mr-2 text-green-600" /> Quick Actions
          </h3>
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => onNavigateTab?.('health')}
              className="p-3 border border-gray-200 rounded-lg hover:bg-gray-50 hover:border-indigo-300 text-left transition-colors flex flex-col justify-center"
            >
              <span className="font-medium text-gray-900 block">Trigger Health Check</span>
              <span className="text-xs text-gray-500 mt-1">Run on all active tenants</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigateTab?.('releases')}
              className="p-3 border border-gray-200 rounded-lg hover:bg-gray-50 hover:border-indigo-300 text-left transition-colors flex flex-col justify-center"
            >
              <span className="font-medium text-gray-900 block">Publish New Release</span>
              <span className="text-xs text-gray-500 mt-1">Stage to specific channel</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigateTab?.('modules')}
              className="p-3 border border-gray-200 rounded-lg hover:bg-gray-50 hover:border-indigo-300 text-left transition-colors flex flex-col justify-center"
            >
              <span className="font-medium text-gray-900 block">Manage Modules</span>
              <span className="text-xs text-gray-500 mt-1">Configure global modules</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigateTab?.('audit')}
              className="p-3 border border-gray-200 rounded-lg hover:bg-gray-50 hover:border-indigo-300 text-left transition-colors flex flex-col justify-center"
            >
              <span className="font-medium text-gray-900 block">Audit Logs</span>
              <span className="text-xs text-gray-500 mt-1">View platform activities</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
