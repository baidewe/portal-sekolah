import React, { useState, useMemo } from 'react';
import {
  CheckCircle2,
  Circle,
  ChevronDown,
  ChevronUp,
  Sparkles,
  RefreshCw,
  ArrowRight,
  AlertTriangle,
  EyeOff,
  Eye,
  ListChecks,
} from 'lucide-react';
import { useOnboarding } from '../../contexts/OnboardingContext';
import { useAuth, UserRole } from '../../contexts/AuthContext';
import { OnboardingStage, ReadinessItem } from '../../domains/onboarding/types';

interface SetupChecklistWidgetProps {
  currentRole: 'super_admin' | 'admin' | 'curriculum' | 'tu' | 'bendahara';
  onNavigateTab?: (tabId: string) => void;
  supportedTabs?: string[];
}

const ROLE_NAMES: Record<string, string> = {
  super_admin: 'Admin Sekolah',
  admin: 'Kepala Sekolah',
  curriculum: 'Waka Kurikulum',
  tu: 'Tata Usaha (TU)',
  bendahara: 'Bendahara',
};

const STAGE_ORDER: OnboardingStage[] = ['foundation', 'academic', 'admin_tu', 'finance'];

export default function SetupChecklistWidget({
  currentRole,
  onNavigateTab,
  supportedTabs,
}: SetupChecklistWidgetProps) {
  const { readiness, loading, openWizard, refreshReadiness, dismissChecklist } = useOnboarding();
  const { profile, switchRole, isPublicDemo } = useAuth();

  const isAdminRole = currentRole === 'super_admin' || currentRole === 'admin';
  const [filterMode, setFilterMode] = useState<'my_role' | 'all'>(isAdminRole ? 'all' : 'my_role');
  const [collapsed, setCollapsed] = useState<boolean>(false);
  const [refreshing, setRefreshing] = useState<boolean>(false);

  const itemsById = useMemo(() => {
    const map: Record<string, ReadinessItem> = {};
    (readiness?.items || []).forEach((item) => {
      map[item.id] = item;
    });
    return map;
  }, [readiness?.items]);

  const roleItems = useMemo(() => {
    if (!readiness) return [];
    return readiness.items.filter((item) => item.roles.includes(currentRole));
  }, [readiness, currentRole]);

  const visibleItems = useMemo(() => {
    if (!readiness) return [];
    return filterMode === 'all' ? readiness.items : roleItems;
  }, [readiness, filterMode, roleItems]);

  const groupedStages = useMemo(() => {
    const groups: { stage: OnboardingStage; label: string; items: ReadinessItem[] }[] = [];
    for (const stage of STAGE_ORDER) {
      const stageItems = visibleItems.filter((i) => i.stage === stage);
      if (stageItems.length > 0) {
        groups.push({
          stage,
          label: stageItems[0].stageLabel,
          items: stageItems,
        });
      }
    }
    return groups;
  }, [visibleItems]);

  if (isPublicDemo || !readiness || (loading && readiness.items.length === 0)) {
    return null;
  }

  const isDismissed = Boolean(readiness.onboardingState?.checklistDismissed);
  const isAllComplete = readiness.completionPercent === 100;
  const roleCompleted = roleItems.filter((i) => i.completed).length;

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await refreshReadiness();
    } finally {
      setRefreshing(false);
    }
  };

  const handleItemAction = (item: ReadinessItem) => {
    const canNavInCurrentDashboard =
      item.targetRole === currentRole &&
      Boolean(item.targetTab) &&
      Boolean(onNavigateTab) &&
      (!supportedTabs || supportedTabs.includes(item.targetTab!));

    if (canNavInCurrentDashboard && item.targetTab && onNavigateTab) {
      onNavigateTab(item.targetTab);
      return;
    }

    if (item.openWizardStep && isAdminRole) {
      openWizard(item.openWizardStep);
      return;
    }

    // Super Admin (or single operator with multi-role) can switch directly to the owner role
    const canSwitchToTarget =
      item.targetRole &&
      (profile?.role === 'super_admin' ||
        (profile?.additionalRoles || []).includes(item.targetRole as UserRole));

    if (canSwitchToTarget && item.targetRole) {
      switchRole(item.targetRole as UserRole);
    }
  };

  // Compact pill when dismissed
  if (isDismissed) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-2 bg-white border border-gray-200 rounded-xl px-4 py-2.5 shadow-xs">
        <div className="flex items-center gap-2 text-xs text-gray-600">
          <ListChecks className="w-4 h-4 text-blue-600" />
          <span>
            Kesiapan Portal Sekolah:{' '}
            <strong className="text-gray-900">
              {readiness.completionPercent}% ({readiness.completedCount}/{readiness.totalCount})
            </strong>
          </span>
        </div>
        <div className="flex items-center gap-2">
          {isAdminRole && (
            <button
              type="button"
              onClick={() => openWizard(1)}
              className="text-xs font-semibold text-blue-600 hover:text-blue-700 bg-blue-50 px-2.5 py-1 rounded-lg inline-flex items-center gap-1"
            >
              <Sparkles className="w-3.5 h-3.5" />
              Wizard Awal
            </button>
          )}
          <button
            type="button"
            onClick={() => dismissChecklist(false)}
            className="text-xs font-medium text-gray-600 hover:text-gray-900 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg hover:bg-gray-100"
          >
            <Eye className="w-3.5 h-3.5" />
            Tampilkan Checklist
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-white rounded-2xl shadow-sm border border-blue-100 overflow-hidden">
      {/* Top Bar */}
      <div className="bg-gradient-to-r from-slate-50 via-blue-50/60 to-indigo-50/50 px-5 py-4 border-b border-blue-100/80">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div
              className={`w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 ${
                isAllComplete
                  ? 'bg-emerald-100 text-emerald-700'
                  : 'bg-blue-600 text-white shadow-sm'
              }`}
            >
              {isAllComplete ? (
                <CheckCircle2 className="w-5 h-5" />
              ) : (
                <ListChecks className="w-5 h-5" />
              )}
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm sm:text-base font-bold text-gray-900">
                  Panduan Persiapan Portal Sekolah
                </h3>
                <span
                  className={`text-xs font-bold px-2.5 py-0.5 rounded-full ${
                    isAllComplete
                      ? 'bg-emerald-100 text-emerald-800'
                      : 'bg-blue-100 text-blue-800'
                  }`}
                >
                  {readiness.completionPercent}% Siap ({readiness.completedCount}/{readiness.totalCount})
                </span>
              </div>
              <p className="text-xs text-gray-600 mt-0.5">
                {isAllComplete
                  ? 'Seluruh data dasar operasional lintas role sudah siap digunakan.'
                  : `Tugas ${ROLE_NAMES[currentRole]}: ${roleCompleted} dari ${roleItems.length} item selesai. Lengkapi bertahap sesuai urutan ketergantungan.`}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isAdminRole && (
              <button
                type="button"
                onClick={() => openWizard(1)}
                className="text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 px-3 py-1.5 rounded-lg inline-flex items-center gap-1.5 shadow-xs transition-colors"
              >
                <Sparkles className="w-3.5 h-3.5" />
                Wizard Awal (Tahap A)
              </button>
            )}
            <button
              type="button"
              onClick={handleRefresh}
              disabled={refreshing}
              className="text-xs font-medium text-gray-600 hover:text-gray-900 bg-white border border-gray-200 px-2.5 py-1.5 rounded-lg inline-flex items-center gap-1"
              title="Perbarui status kesiapan"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              Refresh
            </button>
            <button
              type="button"
              onClick={() => dismissChecklist(true)}
              className="text-xs font-medium text-gray-500 hover:text-gray-800 bg-white border border-gray-200 px-2.5 py-1.5 rounded-lg inline-flex items-center gap-1"
              title="Sembunyikan checklist"
            >
              <EyeOff className="w-3.5 h-3.5" />
              Sembunyikan
            </button>
            <button
              type="button"
              onClick={() => setCollapsed((c) => !c)}
              className="p-1.5 text-gray-500 hover:text-gray-800 bg-white border border-gray-200 rounded-lg"
              aria-label={collapsed ? 'Buka checklist' : 'Tutup checklist'}
            >
              {collapsed ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {/* Progress Bar */}
        <div className="mt-3 w-full bg-gray-200/80 rounded-full h-2 overflow-hidden">
          <div
            className={`h-2 rounded-full transition-all duration-500 ${
              isAllComplete ? 'bg-emerald-500' : 'bg-blue-600'
            }`}
            style={{ width: `${readiness.completionPercent}%` }}
          />
        </div>
      </div>

      {/* Checklist Body */}
      {!collapsed && (
        <div className="p-5 space-y-4">
          {/* Filter Pills */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex bg-gray-100 p-1 rounded-lg text-xs font-semibold">
              <button
                type="button"
                onClick={() => setFilterMode('my_role')}
                className={`px-3 py-1 rounded-md transition-colors ${
                  filterMode === 'my_role'
                    ? 'bg-white text-blue-700 shadow-xs'
                    : 'text-gray-600 hover:text-gray-900'
                }`}
              >
                Fokus {ROLE_NAMES[currentRole]} ({roleCompleted}/{roleItems.length})
              </button>
              <button
                type="button"
                onClick={() => setFilterMode('all')}
                className={`px-3 py-1 rounded-md transition-colors ${
                  filterMode === 'all'
                    ? 'bg-white text-blue-700 shadow-xs'
                    : 'text-gray-600 hover:text-gray-900'
                }`}
              >
                Semua Tahap Sekolah ({readiness.completedCount}/{readiness.totalCount})
              </button>
            </div>
            {readiness.onboardingState?.managementMode && (
              <span className="text-[11px] text-gray-500">
                Mode Pengelolaan:{' '}
                <strong className="text-gray-700">
                  {readiness.onboardingState.managementMode === 'delegated_team'
                    ? 'Tim Inti Terpisah'
                    : 'Operator Tunggal'}
                </strong>
              </span>
            )}
          </div>

          {/* Stages & Items */}
          <div className="space-y-4">
            {groupedStages.map((group) => (
              <div key={group.stage} className="space-y-2">
                <div className="text-xs font-bold uppercase tracking-wider text-gray-500">
                  {group.label}
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                  {group.items.map((item) => {
                    const missingDeps = (item.dependencyIds || [])
                      .map((depId) => itemsById[depId])
                      .filter((dep) => dep && !dep.completed);

                    const canDirectNavigate =
                      item.targetRole === currentRole &&
                      Boolean(item.targetTab) &&
                      Boolean(onNavigateTab) &&
                      (!supportedTabs || supportedTabs.includes(item.targetTab!));

                    const canOpenWizard = Boolean(item.openWizardStep && isAdminRole);
                    const canSwitchRole =
                      Boolean(item.targetRole) &&
                      (profile?.role === 'super_admin' ||
                        (profile?.additionalRoles || []).includes(item.targetRole as UserRole));

                    const hasAction = canDirectNavigate || canOpenWizard || canSwitchRole;

                    return (
                      <div
                        key={item.id}
                        className={`p-3.5 rounded-xl border transition-all flex items-start justify-between gap-3 ${
                          item.completed
                            ? 'bg-emerald-50/40 border-emerald-200/80'
                            : missingDeps.length > 0
                              ? 'bg-amber-50/30 border-amber-200/70'
                              : 'bg-white border-gray-200 hover:border-blue-300'
                        }`}
                      >
                        <div className="flex items-start gap-2.5 min-w-0">
                          {item.completed ? (
                            <CheckCircle2 className="w-5 h-5 text-emerald-600 flex-shrink-0 mt-0.5" />
                          ) : (
                            <Circle className="w-5 h-5 text-gray-300 flex-shrink-0 mt-0.5" />
                          )}
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span
                                className={`text-sm font-bold ${
                                  item.completed ? 'text-emerald-950' : 'text-gray-900'
                                }`}
                              >
                                {item.title}
                              </span>
                              {item.countLabel && (
                                <span
                                  className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${
                                    item.completed
                                      ? 'bg-emerald-100 text-emerald-800'
                                      : 'bg-gray-100 text-gray-600'
                                  }`}
                                >
                                  {item.countLabel}
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-gray-500 mt-0.5 leading-relaxed">
                              {item.description}
                            </p>
                            {!item.completed && missingDeps.length > 0 && (
                              <div className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-medium text-amber-800 bg-amber-100/80 px-2 py-0.5 rounded-md">
                                <AlertTriangle className="w-3 h-3 flex-shrink-0" />
                                <span>
                                  Lengkapi dulu: {missingDeps.map((d) => d.title).join(', ')}
                                </span>
                              </div>
                            )}
                          </div>
                        </div>

                        <div className="flex-shrink-0">
                          {hasAction ? (
                            <button
                              type="button"
                              onClick={() => handleItemAction(item)}
                              className={`text-xs font-semibold px-2.5 py-1.5 rounded-lg inline-flex items-center gap-1 whitespace-nowrap transition-colors ${
                                item.completed
                                  ? 'text-emerald-700 hover:bg-emerald-100'
                                  : 'text-blue-700 bg-blue-50 hover:bg-blue-100'
                              }`}
                            >
                              {item.completed ? 'Lihat' : item.actionLabel || 'Lengkapi'}
                              <ArrowRight className="w-3.5 h-3.5" />
                            </button>
                          ) : (
                            <span className="text-[11px] font-medium text-gray-400 whitespace-nowrap">
                              {item.targetRole ? ROLE_NAMES[item.targetRole] || item.targetRole : ''}
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
