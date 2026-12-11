import { db } from '../../lib/firebase';
import { Result, ok, fail } from '../core/Result';
import { TenantSubscription, SubscriptionPlan, TenantEntitlement } from './subscriptionTypes';
import { doc, getDoc, collection, query, where, getDocs } from 'firebase/firestore';
import { SecurityContext } from '../security/types';
import { resolveTenantActiveModules } from '../modules/moduleRegistry';
import { moduleCatalogService, GlobalModuleStatusEntry } from '../modules/ModuleCatalogService';

function applyGlobalModulePolicy(
  rawModules: string[],
  globalStatusMap: Record<string, GlobalModuleStatusEntry>
) {
  const activeModules: string[] = [];
  const maintenanceModules: string[] = [];
  const archivedModules: string[] = [];
  const betaModules: string[] = [];
  const globalModuleMessages: Record<string, string> = {};

  for (const mod of rawModules) {
    const entry = globalStatusMap[mod];
    const status = entry?.status || 'ACTIVE';
    if (entry?.maintenanceMessage) {
      globalModuleMessages[mod] = entry.maintenanceMessage;
    }

    if (status === 'MAINTENANCE') {
      maintenanceModules.push(mod);
    } else if (status === 'ARCHIVED') {
      archivedModules.push(mod);
    } else {
      activeModules.push(mod);
      if (status === 'BETA') {
        betaModules.push(mod);
      }
    }
  }

  return {
    subscribedModules: rawModules,
    activeModules,
    maintenanceModules,
    archivedModules,
    betaModules,
    globalModuleMessages,
  };
}

export class EntitlementService {
  /**
   * Public check for admission entitlement (used by public websites to toggle CTA)
   */
  async getPublicAdmissionStatus(tenantId: string): Promise<Result<boolean>> {
    try {
      const [tenantSnap, subSnap, globalStatusMap] = await Promise.all([
        getDoc(doc(db, 'tenants', tenantId)).catch(() => null),
        getDocs(query(collection(db, 'tenant_subscriptions'), where('tenantId', '==', tenantId))).catch(() => null),
        moduleCatalogService.getGlobalStatusMap(),
      ]);

      const admissionGlobalStatus = globalStatusMap['admission']?.status || 'ACTIVE';
      if (admissionGlobalStatus === 'MAINTENANCE' || admissionGlobalStatus === 'ARCHIVED') {
        return ok(false);
      }

      const tenantData = tenantSnap && tenantSnap.exists() ? tenantSnap.data() : null;
      if (tenantData?.status === 'SUSPENDED' || tenantData?.status === 'ARCHIVED') {
        return ok(false);
      }

      let planIncludedModules: unknown = undefined;
      let planId: string | undefined = undefined;
      if (subSnap && !subSnap.empty) {
        const subscriptions = subSnap.docs.map(d => ({ id: d.id, ...d.data() } as any));
        subscriptions.sort((a, b) => (b.endDate || 0) - (a.endDate || 0));
        const currentSub = subscriptions[0];
        planId = currentSub.planId;
        if (planId) {
          const planDoc = await getDoc(doc(db, 'subscription_plans', planId));
          if (planDoc.exists()) {
            planIncludedModules = planDoc.data().includedModules;
          }
        }
      }

      const rawModules = resolveTenantActiveModules(tenantData, planIncludedModules, planId);
      const { activeModules } = applyGlobalModulePolicy(rawModules, globalStatusMap);
      return ok(activeModules.includes('admission'));
    } catch (error: any) {
      return ok(false);
    }
  }

  /**
   * Evaluates the entitlement status for a given tenant using the canonical SSOT:
   * tenant.entitlements (explicit Platform HUB toggles) -> tenant.features -> plan.includedModules,
   * then intersected with Global Module Control Plane status (`platform_modules`).
   */
  async getTenantEntitlement(tenantId: string, context: SecurityContext): Promise<Result<TenantEntitlement>> {
    // Basic context validation
    if (!context.isPlatformAdmin && context.tenantId !== tenantId) {
      return fail('Unauthorized: Cannot access entitlement for a different tenant.');
    }

    try {
      const [tenantSnap, subSnap, globalStatusMap] = await Promise.all([
        getDoc(doc(db, 'tenants', tenantId)).catch(() => null),
        getDocs(query(collection(db, 'tenant_subscriptions'), where('tenantId', '==', tenantId))),
        moduleCatalogService.getGlobalStatusMap(),
      ]);

      const tenantData = tenantSnap && tenantSnap.exists() ? tenantSnap.data() : null;
      const isTenantSuspended = tenantData?.status === 'SUSPENDED' || tenantData?.status === 'ARCHIVED';

      if (subSnap.empty) {
        // Legacy tenant without subscription: still respects explicit tenant.entitlements / features if present
        const rawModules = resolveTenantActiveModules(tenantData, undefined, 'enterprise');
        const resolved = applyGlobalModulePolicy(rawModules, globalStatusMap);
        return ok({
          tenantId,
          isSubscriptionActive: !isTenantSuspended,
          isReadOnly: isTenantSuspended,
          ...resolved,
          isLegacy: true,
        });
      }

      const subscriptions = subSnap.docs.map(d => ({ id: d.id, ...d.data() } as any as TenantSubscription));
      subscriptions.sort((a, b) => (b.endDate || 0) - (a.endDate || 0));
      const currentSub = subscriptions[0];

      // Fetch the associated Plan
      const planDoc = currentSub.planId ? await getDoc(doc(db, 'subscription_plans', currentSub.planId)) : null;
      let plan: SubscriptionPlan | undefined;
      if (planDoc && planDoc.exists()) {
        plan = { id: planDoc.id, ...planDoc.data() } as SubscriptionPlan;
      }

      const rawModules = resolveTenantActiveModules(tenantData, plan?.includedModules, currentSub.planId);
      const resolved = applyGlobalModulePolicy(rawModules, globalStatusMap);

      const now = Date.now();
      let isSubscriptionActive = false;
      let isReadOnly = false;

      if (isTenantSuspended) {
        isSubscriptionActive = false;
        isReadOnly = true;
      } else {
        switch (currentSub.status) {
          case 'ACTIVE':
          case 'TRIAL':
            if (currentSub.gracePeriodEndDate && now > currentSub.gracePeriodEndDate) {
              isSubscriptionActive = false;
              isReadOnly = true;
            } else {
              isSubscriptionActive = true;
              isReadOnly = false;
            }
            break;
          case 'EXPIRING':
            if (currentSub.gracePeriodEndDate && now > currentSub.gracePeriodEndDate) {
              isSubscriptionActive = false;
              isReadOnly = true;
            } else {
              isSubscriptionActive = true;
              isReadOnly = false;
            }
            break;
          case 'EXPIRED':
          case 'SUSPENDED':
          case 'CANCELLED':
          case 'ARCHIVED':
          default:
            isSubscriptionActive = false;
            isReadOnly = true;
            break;
        }
      }

      return ok({
        tenantId,
        isSubscriptionActive,
        isReadOnly,
        ...resolved,
        plan,
        subscription: currentSub,
        isLegacy: false,
      });
    } catch (error: any) {
      console.error("Error evaluating entitlement:", error);
      return fail(error.message || 'Failed to evaluate entitlement.');
    }
  }

  async hasModuleAccess(tenantId: string, module: string, context: SecurityContext): Promise<Result<boolean>> {
    const entitlementRes = await this.getTenantEntitlement(tenantId, context);
    if (entitlementRes.isFailure) return fail(entitlementRes.getError());

    return ok(entitlementRes.getValue().activeModules.includes(module));
  }

  async isReadOnly(tenantId: string, context: SecurityContext): Promise<Result<boolean>> {
    const entitlementRes = await this.getTenantEntitlement(tenantId, context);
    if (entitlementRes.isFailure) return fail(entitlementRes.getError());

    return ok(entitlementRes.getValue().isReadOnly);
  }
}

export const entitlementService = new EntitlementService();
