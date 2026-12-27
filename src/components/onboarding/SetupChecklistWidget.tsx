import React, { useState, useMemo } from 'react';
import {
  CheckCircle2,
  Circle,
  ChevronDown,
  ChevronUp,
  SlidersHorizontal,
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

  // Compact bar when dismissed
  if (isDismissed) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-2 bg-white border border-neutral-900/[0.08] rounded-xl px-4 py-2.5 shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
        <div className="flex items-center gap-2 text-xs sm:text-sm text-neutral-600">
          <ListChecks className="w-4 h-4 text-neutral-500 shrink-0" strokeWidth={1.5} />
          <span>
            Kesiapan portal sekolah:{' '}
            <span className="font-mono tabular-nums font-medium text-neutral-900">
              {readiness.completionPercent}% ({readiness.completedCount}/{readiness.totalCount})
            </span>
          </span>
        </div>
        <div className="flex items-center gap-2">
          {isAdminRole && (
            <button
              type="button"
              onClick={() => openWizard(1)}
              className="text-xs font-medium text-blue-700 hover:bg-blue-50 bg-white border border-blue-200/80 px-2.5 py-1.5 rounded-lg inline-flex items-center gap-1.5 transition-colors duration-150"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" strokeWidth={1.5} />
              Wizard awal
            </button>
          )}
          <button
            type="button"
            onClick={() => dismissChecklist(false)}
            className="text-xs font-medium text-neutral-600 hover:text-neutral-900 inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg hover:bg-neutral-100 transition-colors duration-150"
          >
            <Eye className="w-3.5 h-3.5 text-neutral-500" strokeWidth={1.5} />
            Tampilkan checklist
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-white rounded-2xl shadow-[0_1px_2px_rgba(0,0,0,0.04)] border border-neutral-900/[0.08] overflow-hidden">
      {/* Top Bar */}
      <div className="bg-neutral-50/80 px-5 py-4 border-b border-neutral-900/[0.08]">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div
              className={`w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 border ${
                isAllComplete
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200/80'
                  : 'bg-white text-neutral-800 border-neutral-900/[0.08]'
              }`}
            >
              {isAllComplete ? (
                <CheckCircle2 className="w-[18px] h-[18px]" strokeWidth={1.5} />
              ) : (
                <ListChecks className="w-[18px] h-[18px]" strokeWidth={1.5} />
              )}
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm sm:text-base font-semibold text-neutral-900">
                  Panduan persiapan portal sekolah
                </h3>
                <span
                  className={`font-mono tabular-nums text-xs font-medium px-2 py-0.5 rounded-md border ${
                    isAllComplete
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200/80'
                      : 'bg-blue-50 text-blue-700 border-blue-200/80'
                  }`}
                >
                  {readiness.completionPercent}% ({readiness.completedCount}/{readiness.totalCount})
                </span>
              </div>
              <p className="text-xs text-neutral-600 mt-1">
                {isAllComplete
                  ? 'Seluruh data dasar operasional lintas peran sudah siap digunakan.'
                  : `Tugas ${ROLE_NAMES[currentRole]}: ${roleCompleted} dari ${roleItems.length} item selesai. Lengkapi bertahap sesuai urutan ketergantungan.`}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isAdminRole && (
              <button
                type="button"
                onClick={() => openWizard(1)}
                className="text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 px-3 py-1.5 rounded-lg inline-flex items-center gap-1.5 transition-colors duration-150"
              >
                <SlidersHorizontal className="w-3.5 h-3.5" strokeWidth={1.5} />
                Wizard awal (Tahap A)
              </button>
            )}
            <button
              type="button"
              onClick={handleRefresh}
              disabled={refreshing}
              className="text-xs font-medium text-neutral-700 hover:text-neutral-900 bg-white hover:bg-neutral-50 border border-neutral-900/[0.1] px-2.5 py-1.5 rounded-lg inline-flex items-center gap-1.5 transition-colors duration-150"
              title="Perbarui status kesiapan"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-neutral-500 ${refreshing ? 'animate-spin' : ''}`} strokeWidth={1.5} />
              Perbarui
            </button>
            <button
              type="button"
              onClick={() => dismissChecklist(true)}
              className="text-xs font-medium text-neutral-600 hover:text-neutral-900 bg-white hover:bg-neutral-50 border border-neutral-900/[0.1] px-2.5 py-1.5 rounded-lg inline-flex items-center gap-1.5 transition-colors duration-150"
              title="Sembunyikan checklist"
            >
              <EyeOff className="w-3.5 h-3.5 text-neutral-500" strokeWidth={1.5} />
              Sembunyikan
            </button>
            <button
              type="button"
              onClick={() => setCollapsed((c) => !c)}
              className="p-1.5 text-neutral-500 hover:text-neutral-900 bg-white hover:bg-neutral-50 border border-neutral-900/[0.1] rounded-lg transition-colors duration-150"
              aria-label={collapsed ? 'Buka checklist' : 'Tutup checklist'}
            >
              {collapsed ? <ChevronDown className="w-4 h-4" strokeWidth={1.5} /> : <ChevronUp className="w-4 h-4" strokeWidth={1.5} />}
            </button>
          </div>
        </div>

        {/* Progress Bar */}
        <div className="mt-3 w-full bg-neutral-200/80 rounded-full h-1.5 overflow-hidden">
          <div
            className={`h-1.5 rounded-full transition-[width] duration-300 ${
              isAllComplete ? 'bg-emerald-600' : 'bg-blue-700'
            }`}
            style={{ width: `${readiness.completionPercent}%` }}
          />
        </div>
      </div>

      {/* Checklist Body */}
      {!collapsed && (
        <div className="p-5 space-y-5">
          {/* Filter Controls */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex bg-neutral-100 p-1 rounded-lg border border-neutral-900/[0.06] text-xs font-medium">
              <button
                type="button"
                onClick={() => setFilterMode('my_role')}
                className={`px-3 py-1 rounded-md transition-colors duration-150 ${
                  filterMode === 'my_role'
                    ? 'bg-white text-neutral-900 shadow-[0_1px_2px_rgba(0,0,0,0.05)]'
                    : 'text-neutral-600 hover:text-neutral-900'
                }`}
              >
                Fokus {ROLE_NAMES[currentRole]}{' '}
                <span className="font-mono tabular-nums text-neutral-500">({roleCompleted}/{roleItems.length})</span>
              </button>
              <button
                type="button"
                onClick={() => setFilterMode('all')}
                className={`px-3 py-1 rounded-md transition-colors duration-150 ${
                  filterMode === 'all'
                    ? 'bg-white text-neutral-900 shadow-[0_1px_2px_rgba(0,0,0,0.05)]'
                    : 'text-neutral-600 hover:text-neutral-900'
                }`}
              >
                Semua tahap sekolah{' '}
                <span className="font-mono tabular-nums text-neutral-500">({readiness.completedCount}/{readiness.totalCount})</span>
              </button>
            </div>
            {readiness.onboardingState?.managementMode && (
              <span className="text-xs text-neutral-500">
                Mode pengelolaan:{' '}
                <strong className="font-medium text-neutral-800">
                  {readiness.onboardingState.managementMode === 'delegated_team'
                    ? 'Tim inti terpisah'
                    : 'Operator tunggal'}
                </strong>
              </span>
            )}
          </div>

          {/* Stages & Items */}
          <div className="space-y-4">
            {groupedStages.map((group) => (
              <div key={group.stage} className="space-y-2">
                <div className="text-xs font-medium text-neutral-500">
                  {group.label}
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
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
                        className={`p-3.5 rounded-xl border transition-colors duration-150 flex items-start justify-between gap-3 ${
                          item.completed
                            ? 'bg-emerald-50/35 border-emerald-200/70'
                            : missingDeps.length > 0
                              ? 'bg-amber-50/35 border-amber-200/70'
                              : 'bg-white border-neutral-900/[0.08] hover:border-neutral-900/[0.18]'
                        }`}
                      >
                        <div className="flex items-start gap-2.5 min-w-0">
                          {item.completed ? (
                            <CheckCircle2 className="w-[18px] h-[18px] text-emerald-600 flex-shrink-0 mt-0.5" strokeWidth={1.5} />
                          ) : (
                            <Circle className="w-[18px] h-[18px] text-neutral-300 flex-shrink-0 mt-0.5" strokeWidth={1.5} />
                          )}
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span
                                className={`text-sm font-medium ${
                                  item.completed ? 'text-emerald-950' : 'text-neutral-900'
                                }`}
                              >
                                {item.title}
                              </span>
                              {item.countLabel && (
                                <span
                                  className={`font-mono tabular-nums text-xs px-1.5 py-0.5 rounded-md ${
                                    item.completed
                                      ? 'bg-emerald-100/80 text-emerald-800'
                                      : 'bg-neutral-100 text-neutral-600'
                                  }`}
                                >
                                  {item.countLabel}
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-neutral-600 mt-0.5 leading-relaxed">
                              {item.description}
                            </p>
                            {!item.completed && missingDeps.length > 0 && (
                              <div className="mt-1.5 inline-flex items-center gap-1.5 text-xs font-medium text-amber-800 bg-amber-100/70 px-2 py-0.5 rounded-md">
                                <AlertTriangle className="w-3.5 h-3.5 flex-shrink-0" strokeWidth={1.5} />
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
                              className={`text-xs font-medium px-2.5 py-1.5 rounded-lg inline-flex items-center gap-1 whitespace-nowrap transition-colors duration-150 ${
                                item.completed
                                  ? 'text-emerald-700 hover:bg-emerald-100/70'
                                  : 'text-blue-700 bg-blue-50 hover:bg-blue-100/80'
                              }`}
                            >
                              {item.completed ? 'Lihat' : item.actionLabel || 'Lengkapi'}
                              <ArrowRight className="w-3.5 h-3.5" strokeWidth={1.5} />
                            </button>
                          ) : (
                            <span className="text-xs font-medium text-neutral-500 whitespace-nowrap">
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
