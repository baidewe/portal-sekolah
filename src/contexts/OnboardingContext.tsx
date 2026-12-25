import React, { createContext, useContext, useState, useEffect, useCallback, ReactNode } from 'react';
import { useAuth } from './AuthContext';
import { useTenant } from '../foundation/tenant/TenantContext';
import { usePeriod } from './PeriodContext';
import { onboardingService } from '../domains/onboarding/onboardingService';
import { SchoolReadinessSnapshot } from '../domains/onboarding/types';

interface OnboardingContextType {
  readiness: SchoolReadinessSnapshot | null;
  loading: boolean;
  isWizardOpen: boolean;
  wizardInitialStep: number;
  openWizard: (step?: number) => void;
  closeWizard: () => void;
  refreshReadiness: () => Promise<void>;
  syncReadiness: () => Promise<void>;
  dismissChecklist: (dismissed: boolean) => Promise<void>;
}

const OnboardingContext = createContext<OnboardingContextType>({
  readiness: null,
  loading: false,
  isWizardOpen: false,
  wizardInitialStep: 1,
  openWizard: () => {},
  closeWizard: () => {},
  refreshReadiness: async () => {},
  syncReadiness: async () => {},
  dismissChecklist: async () => {},
});

export function OnboardingProvider({ children }: { children: ReactNode }) {
  const { profile, activeRole } = useAuth();
  const { activeTenant, loading: tenantLoading } = useTenant();
  const { refreshPeriod } = usePeriod();

  const [readiness, setReadiness] = useState<SchoolReadinessSnapshot | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [manualWizardOpen, setManualWizardOpen] = useState<boolean>(false);
  const [wizardInitialStep, setWizardInitialStep] = useState<number>(1);
  const [sessionSkipped, setSessionSkipped] = useState<boolean>(false);

  const canRunWizard = activeRole === 'admin' || activeRole === 'super_admin';
  const isManagementRole = ['super_admin', 'admin', 'curriculum', 'tu', 'bendahara'].includes(
    String(activeRole || ''),
  );

  const refreshReadiness = useCallback(async () => {
    if (!profile) {
      setReadiness(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const snapshot = await onboardingService.getSchoolReadiness(
        activeTenant?.id || null,
        activeTenant?.name || null,
        { lightweight: !isManagementRole },
      );
      setReadiness(snapshot);
    } catch (error) {
      console.error('[OnboardingProvider] Failed to evaluate school readiness:', error);
    } finally {
      setLoading(false);
    }
  }, [profile, activeTenant?.id, activeTenant?.name, isManagementRole]);

  useEffect(() => {
    if (!tenantLoading && profile) {
      refreshReadiness();
    }
  }, [tenantLoading, profile?.uid, activeTenant?.id, activeRole, refreshReadiness]);

  const openWizard = useCallback((step = 1) => {
    setWizardInitialStep(step);
    setManualWizardOpen(true);
  }, []);

  const closeWizard = useCallback(() => {
    setManualWizardOpen(false);
    setSessionSkipped(true);
  }, []);

  const dismissChecklist = useCallback(
    async (dismissed: boolean) => {
      await onboardingService.setChecklistDismissed(activeTenant?.id || null, dismissed);
      setReadiness((prev) =>
        prev
          ? {
              ...prev,
              onboardingState: {
                ...(prev.onboardingState || {
                  tenantId: prev.tenantKey,
                  completed: prev.isFoundationReady,
                }),
                checklistDismissed: dismissed,
              },
            }
          : prev,
      );
    },
    [activeTenant?.id],
  );

  const handleWizardCompleted = useCallback(async () => {
    setManualWizardOpen(false);
    await refreshPeriod();
    await refreshReadiness();
  }, [refreshPeriod, refreshReadiness]);

  const isWizardOpen =
    manualWizardOpen ||
    Boolean(canRunWizard && !loading && readiness?.shouldShowWizard && !sessionSkipped);

  return (
    <OnboardingContext.Provider
      value={{
        readiness,
        loading,
        isWizardOpen,
        wizardInitialStep,
        openWizard,
        closeWizard,
        refreshReadiness: handleWizardCompleted,
        syncReadiness: refreshReadiness,
        dismissChecklist,
      }}
    >
      {children}
    </OnboardingContext.Provider>
  );
}

export function useOnboarding() {
  return useContext(OnboardingContext);
}
