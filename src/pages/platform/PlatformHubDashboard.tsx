import React, { useState, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { useTenant } from '../../foundation/tenant/TenantContext';
import { Shield, Building, Server, Settings, Activity, FileText, Grid, CreditCard, AlertCircle, Globe, LayoutTemplate, ArrowLeft, Megaphone, BookOpen } from 'lucide-react';
import TenantListPanel from './TenantListPanel';
import PlatformReleasePanel from '../superadmin/PlatformReleasePanel';
import ModuleCatalogPanel from '../superadmin/ModuleCatalogPanel';
import PlatformHealthSummary from './PlatformHealthSummary';
import PlatformOverviewPanel from './PlatformOverviewPanel';
import PlatformDomainsPanel from './PlatformDomainsPanel';
import SaasWebsitePanel from './SaasWebsitePanel';
import PlatformTeamPanel from './PlatformTeamPanel';
import PlatformIssuesPanel from './PlatformIssuesPanel';
import PlatformAuditPanel from './PlatformAuditPanel';
import PlatformAdsPanel from './PlatformAdsPanel';
import PlatformRegistrationsPanel from './PlatformRegistrationsPanel';
import PlatformCurriculumRegPanel from './PlatformCurriculumRegPanel';
import {
  PlatformRoleKey,
  PLATFORM_ROLE_LABELS,
  resolvePlatformRole,
} from '../../foundation/security/platformRoles';

export default function PlatformHubDashboard() {
  const { profile, activeRole, hasPermission } = useAuth();
  const { activeTenant, memberships } = useTenant();
  const hasSchoolMembership = Boolean(activeTenant && memberships.length > 0);

  // Resolve effective platform role via canonical SSOT helper
  const effectivePlatformRole = useMemo<PlatformRoleKey | null>(() => {
    const resolved = resolvePlatformRole(profile, activeRole);
    if (resolved) return resolved;
    if (hasPermission('platform:access')) return 'platform_admin';
    return null;
  }, [profile, activeRole, hasPermission]);

  const [activeTab, setActiveTab] = useState('overview');

  if (!effectivePlatformRole) {
    return (
      <div className="flex justify-center items-center h-64 text-red-600 font-bold">
        Akses Ditolak: Halaman ini memerlukan permission Platform HUB.
      </div>
    );
  }

  const allTabs: { id: string; icon: React.ReactNode; label: string; allowedRoles: PlatformRoleKey[] }[] = [
    { id: 'overview', icon: <Grid className="w-4 h-4 shrink-0" strokeWidth={1.5} />, label: 'Overview', allowedRoles: ['platform_admin', 'platform_support', 'platform_engineer'] },
    { id: 'tenants', icon: <Building className="w-4 h-4 shrink-0" strokeWidth={1.5} />, label: 'Schools / Tenants', allowedRoles: ['platform_admin', 'platform_support', 'platform_engineer'] },
    { id: 'domains', icon: <Globe className="w-4 h-4 shrink-0" strokeWidth={1.5} />, label: 'Custom Domains', allowedRoles: ['platform_admin', 'platform_support'] },
    { id: 'ads', icon: <Megaphone className="w-4 h-4 shrink-0" strokeWidth={1.5} />, label: 'Ads & Sponsors', allowedRoles: ['platform_admin', 'platform_support'] },
    { id: 'subscriptions', icon: <CreditCard className="w-4 h-4 shrink-0" strokeWidth={1.5} />, label: 'Pendaftaran & Aktivasi', allowedRoles: ['platform_admin', 'platform_support'] },
    { id: 'modules', icon: <Settings className="w-4 h-4 shrink-0" strokeWidth={1.5} />, label: 'Modules', allowedRoles: ['platform_admin', 'platform_engineer'] },
    { id: 'curriculum_reg', icon: <BookOpen className="w-4 h-4 shrink-0" strokeWidth={1.5} />, label: 'Regulasi Kurikulum', allowedRoles: ['platform_admin', 'platform_engineer'] },
    { id: 'releases', icon: <Activity className="w-4 h-4 shrink-0" strokeWidth={1.5} />, label: 'Releases', allowedRoles: ['platform_admin', 'platform_engineer'] },
    { id: 'health', icon: <Shield className="w-4 h-4 shrink-0" strokeWidth={1.5} />, label: 'Health', allowedRoles: ['platform_admin', 'platform_engineer'] },
    { id: 'issues', icon: <AlertCircle className="w-4 h-4 shrink-0" strokeWidth={1.5} />, label: 'Issues', allowedRoles: ['platform_admin', 'platform_engineer', 'platform_support'] },
    { id: 'website', icon: <LayoutTemplate className="w-4 h-4 shrink-0" strokeWidth={1.5} />, label: 'Website SaaS', allowedRoles: ['platform_admin', 'platform_support'] },
    { id: 'audit', icon: <FileText className="w-4 h-4 shrink-0" strokeWidth={1.5} />, label: 'Audit', allowedRoles: ['platform_admin', 'platform_support'] },
    { id: 'settings', icon: <Settings className="w-4 h-4 shrink-0" strokeWidth={1.5} />, label: 'Platform Team', allowedRoles: ['platform_admin'] },
  ];

  const allowedTabs = allTabs.filter((tab) => tab.allowedRoles.includes(effectivePlatformRole));
  const safeActiveTab = allowedTabs.some((t) => t.id === activeTab) ? activeTab : (allowedTabs[0]?.id || 'overview');

  return (
    <div className="max-w-7xl mx-auto p-4 sm:p-6 space-y-6">
      <div className="bg-white rounded-2xl shadow-[0_1px_2px_rgba(0,0,0,0.04)] border border-neutral-900/[0.08] overflow-hidden">
        <div className="px-6 py-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="w-9 h-9 rounded-lg bg-neutral-100 border border-neutral-900/[0.08] text-neutral-700 flex items-center justify-center shrink-0">
                <Server className="w-[18px] h-[18px]" strokeWidth={1.5} />
              </div>
              <h2 className="text-xl sm:text-2xl font-semibold tracking-[-0.015em] text-neutral-900">
                EduOS Platform HUB
              </h2>
              <span className="text-xs font-medium px-2 py-0.5 rounded-md bg-neutral-100 border border-neutral-900/[0.08] text-neutral-700">
                {PLATFORM_ROLE_LABELS[effectivePlatformRole]}
              </span>
            </div>
            <p className="text-neutral-500 mt-1.5 text-sm">
              Control plane untuk mengelola tenant, langganan, modul, dan rilis aplikasi pusat
            </p>
          </div>

          {hasSchoolMembership ? (
            <Link
              to="/app"
              title={`Masuk ke portal sekolah tempat akun Anda terdaftar resmi (${activeTenant?.name || 'Sekolah Anda'})`}
              className="self-start sm:self-center text-xs sm:text-sm font-medium px-3 py-1.5 rounded-lg bg-white hover:bg-neutral-50 border border-neutral-900/[0.1] text-neutral-700 hover:text-neutral-900 inline-flex items-center gap-1.5 transition-colors duration-150 shrink-0"
            >
              <ArrowLeft className="w-4 h-4 text-neutral-500" strokeWidth={1.5} />
              <span>Portal {activeTenant?.name ? activeTenant.name : 'sekolah'}</span>
            </Link>
          ) : (
            <span
              title="Akun ini khusus Control Plane SaaS (tidak memiliki akses ke data internal sekolah pelanggan)."
              className="self-start sm:self-center text-xs font-medium px-3 py-1.5 rounded-lg bg-neutral-50 border border-neutral-900/[0.08] text-neutral-500 inline-flex items-center gap-1.5 shrink-0"
            >
              <Shield className="w-3.5 h-3.5 text-neutral-400" strokeWidth={1.5} />
              <span>Isolasi Platform (SaaS)</span>
            </span>
          )}
        </div>

        <div className="px-4 sm:px-6 py-2.5 bg-neutral-50/80 border-t border-neutral-900/[0.06]">
          <nav className="flex items-center gap-1 overflow-x-auto lg:flex-wrap lg:overflow-visible" aria-label="Navigasi Platform HUB">
            {allowedTabs.map(tab => (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs sm:text-[13px] font-medium transition-colors duration-150 whitespace-nowrap ${
                  safeActiveTab === tab.id
                    ? 'bg-neutral-900 text-white'
                    : 'text-neutral-600 hover:text-neutral-900 hover:bg-neutral-200/60'
                }`}
              >
                <span className={safeActiveTab === tab.id ? 'text-white/90' : 'text-neutral-500'}>
                  {tab.icon}
                </span>
                <span>{tab.label}</span>
              </button>
            ))}
          </nav>
        </div>
      </div>

      {safeActiveTab === 'overview' && (
        <PlatformOverviewPanel
          onNavigateTab={(tabId) => {
            if (allowedTabs.some((t) => t.id === tabId)) {
              setActiveTab(tabId);
            }
          }}
        />
      )}
      {safeActiveTab === 'tenants' && <TenantListPanel />}
      {safeActiveTab === 'domains' && <PlatformDomainsPanel />}
      {safeActiveTab === 'ads' && <PlatformAdsPanel />}
      {safeActiveTab === 'subscriptions' && <PlatformRegistrationsPanel />}
      {safeActiveTab === 'modules' && <ModuleCatalogPanel />}
      {safeActiveTab === 'curriculum_reg' && <PlatformCurriculumRegPanel />}
      {safeActiveTab === 'releases' && <PlatformReleasePanel />}
      {safeActiveTab === 'health' && <PlatformHealthSummary />}
      {safeActiveTab === 'issues' && <PlatformIssuesPanel />}
      {safeActiveTab === 'website' && <SaasWebsitePanel />}
      {safeActiveTab === 'audit' && <PlatformAuditPanel />}
      {safeActiveTab === 'settings' && (
        <PlatformTeamPanel />
      )}
    </div>
  );
}
