import React, { useState, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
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
    { id: 'overview', icon: <Grid className="w-4 h-4 mr-2" />, label: 'Overview', allowedRoles: ['platform_admin', 'platform_support', 'platform_engineer'] },
    { id: 'tenants', icon: <Building className="w-4 h-4 mr-2" />, label: 'Schools / Tenants', allowedRoles: ['platform_admin', 'platform_support', 'platform_engineer'] },
    { id: 'domains', icon: <Globe className="w-4 h-4 mr-2" />, label: 'Custom Domains', allowedRoles: ['platform_admin', 'platform_support'] },
    { id: 'ads', icon: <Megaphone className="w-4 h-4 mr-2" />, label: 'Ads & Sponsors', allowedRoles: ['platform_admin', 'platform_support'] },
    { id: 'subscriptions', icon: <CreditCard className="w-4 h-4 mr-2" />, label: 'Pendaftaran & Aktivasi', allowedRoles: ['platform_admin', 'platform_support'] },
    { id: 'modules', icon: <Settings className="w-4 h-4 mr-2" />, label: 'Modules', allowedRoles: ['platform_admin', 'platform_engineer'] },
    { id: 'curriculum_reg', icon: <BookOpen className="w-4 h-4 mr-2" />, label: 'Regulasi Kurikulum', allowedRoles: ['platform_admin', 'platform_engineer'] },
    { id: 'releases', icon: <Activity className="w-4 h-4 mr-2" />, label: 'Releases', allowedRoles: ['platform_admin', 'platform_engineer'] },
    { id: 'health', icon: <Shield className="w-4 h-4 mr-2" />, label: 'Health', allowedRoles: ['platform_admin', 'platform_engineer'] },
    { id: 'issues', icon: <AlertCircle className="w-4 h-4 mr-2" />, label: 'Issues', allowedRoles: ['platform_admin', 'platform_engineer', 'platform_support'] },
    { id: 'website', icon: <LayoutTemplate className="w-4 h-4 mr-2" />, label: 'Website SaaS', allowedRoles: ['platform_admin', 'platform_support'] },
    { id: 'audit', icon: <FileText className="w-4 h-4 mr-2" />, label: 'Audit', allowedRoles: ['platform_admin', 'platform_support'] },
    { id: 'settings', icon: <Settings className="w-4 h-4 mr-2" />, label: 'Platform Team', allowedRoles: ['platform_admin'] },
  ];

  const allowedTabs = allTabs.filter((tab) => tab.allowedRoles.includes(effectivePlatformRole));
  const safeActiveTab = allowedTabs.some((t) => t.id === activeTab) ? activeTab : (allowedTabs[0]?.id || 'overview');

  return (
    <div className="max-w-7xl mx-auto p-4 sm:p-6 space-y-6">
      <div className="bg-indigo-900 rounded-xl shadow-lg border border-indigo-800 p-6 flex flex-col xl:flex-row xl:items-center justify-between gap-4 text-white">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="text-2xl font-bold flex items-center gap-2">
              <Server className="w-6 h-6 text-indigo-300" />
              EduOS Platform HUB
            </h2>
            <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-indigo-700/80 border border-indigo-500/50 text-indigo-100">
              {PLATFORM_ROLE_LABELS[effectivePlatformRole]}
            </span>
            <Link
              to="/app"
              className="text-xs font-medium px-2.5 py-1 rounded-md bg-white/10 hover:bg-white/20 text-indigo-100 inline-flex items-center gap-1 transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Portal Sekolah
            </Link>
          </div>
          <p className="text-indigo-200 mt-1 text-sm">Control Plane untuk mengelola tenant, subscription, modul, dan rilis aplikasi pusat.</p>
        </div>
        
        <div className="flex items-center space-x-3 w-full xl:w-auto overflow-x-auto pb-2 xl:pb-0">
          <div className="flex bg-indigo-950 p-1 rounded-lg border border-indigo-800 shrink-0">
            {allowedTabs.map(tab => (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`flex items-center px-4 py-2 rounded-md text-sm font-medium transition-colors whitespace-nowrap ${
                  safeActiveTab === tab.id 
                    ? 'bg-indigo-600 text-white shadow-sm' 
                    : 'text-indigo-300 hover:text-white hover:bg-indigo-800'
                }`}
              >
                {tab.icon}
                {tab.label}
              </button>
            ))}
          </div>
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
