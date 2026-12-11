import { Result, ok, fail } from '../../foundation/core/Result';
import { TenantSummary, IPlatformHubService, SaasWebsiteConfig } from './types';
import { db } from '../../lib/firebase';
import { collection, getDocs, doc, getDoc, updateDoc, query, where, addDoc, setDoc } from 'firebase/firestore';
import { virtualDatabase } from '../../foundation/sandbox/VirtualDatabase';
import { PLAN_DEFAULT_MODULES, resolveTenantActiveModules } from '../../foundation/modules/moduleRegistry';
import { platformAuditService } from '../../foundation/audit/PlatformAuditService';

export class PlatformHubService implements IPlatformHubService {
  
  async getAllTenants(): Promise<Result<TenantSummary[]>> {
    try {
      if (virtualDatabase.isActive()) {
        const tenants = await virtualDatabase.getDocs('tenants');
        const subscriptions = await virtualDatabase.getDocs('tenant_subscriptions');
        const plans = await virtualDatabase.getDocs('subscription_plans');
        
        const summaries: TenantSummary[] = tenants.map((t: any) => {
           const sub = subscriptions.find((s: any) => s.tenantId === t.id);
           const plan = sub?.planId ? plans.find((p: any) => p.id === sub.planId) : null;
           return {
             id: t.id,
             name: t.name || 'Unknown',
             code: t.domainPrefix || t.code || t.id,
             status: t.status || 'ACTIVE',
             subscriptionPlan: sub?.planId || 'free',
             subscriptionStatus: sub?.status || 'ACTIVE',
             expiryDate: sub?.endDate || sub?.currentPeriodEnd || 0,
             activeModules: resolveTenantActiveModules(t, plan?.includedModules, sub?.planId || 'free'),
             currentVersion: t.currentVersion || '1.0.0',
             releaseChannel: t.releaseChannel || 'STABLE',
             createdAt: t.createdAt || 0,
             lastActivity: t.updatedAt || 0
           };
        });
        return ok(summaries);
      }

      const [tenantsSnap, subsSnap, plansSnap] = await Promise.all([
        getDocs(collection(db, 'tenants')),
        getDocs(collection(db, 'tenant_subscriptions')),
        getDocs(collection(db, 'subscription_plans')).catch(() => null),
      ]);
      
      const subscriptions = subsSnap.docs.map(d => ({ id: d.id, ...d.data() }));
      const plansById: Record<string, any> = {};
      if (plansSnap) {
        plansSnap.docs.forEach(d => {
          plansById[d.id] = { id: d.id, ...d.data() };
        });
      }
      
      const summaries: TenantSummary[] = tenantsSnap.docs.map(tDoc => {
        const t = tDoc.data();
        const sub: any = subscriptions.find((s: any) => s.tenantId === tDoc.id);
        const plan = sub?.planId ? plansById[sub.planId] : null;
        
        return {
           id: tDoc.id,
           name: t.name || 'Unknown',
           code: t.domainPrefix || t.code || tDoc.id,
           status: t.status || 'ACTIVE',
           subscriptionPlan: sub?.planId || 'free',
           subscriptionStatus: sub?.status || 'ACTIVE',
           expiryDate: sub?.endDate || sub?.currentPeriodEnd || 0,
           activeModules: resolveTenantActiveModules(t, plan?.includedModules, sub?.planId || 'free'),
           currentVersion: t.currentVersion || '1.0.0',
           releaseChannel: t.releaseChannel || 'STABLE',
           createdAt: t.createdAt || 0,
           lastActivity: t.updatedAt || 0
        };
      });
      
      return ok(summaries);
    } catch (e: any) {
      return fail(`Failed to get tenants: ${e.message}`);
    }
  }

  async getTenantDetails(tenantId: string): Promise<Result<TenantSummary>> {
    try {
       // Just reuse getAllTenants for now
       const all = await this.getAllTenants();
       if (all.isFailure) return fail(all.getError());
       
       const tenant = all.getValue().find(t => t.id === tenantId);
       if (!tenant) return fail('Tenant not found');
       
       return ok(tenant);
    } catch (e: any) {
      return fail(e.message);
    }
  }

  async suspendTenant(tenantId: string, reason: string): Promise<Result<void>> {
    try {
      if (virtualDatabase.isActive()) {
        await virtualDatabase.updateDoc('tenants', tenantId, { status: 'SUSPENDED', suspendReason: reason, updatedAt: Date.now() });
        return ok(undefined);
      }
      
      await updateDoc(doc(db, 'tenants', tenantId), {
        status: 'SUSPENDED',
        suspendReason: reason,
        updatedAt: Date.now()
      });
      await platformAuditService.log({
        category: 'TENANT',
        action: 'TENANT_SUSPENDED',
        summary: `Membekukan (suspend) tenant "${tenantId}" — Alasan: ${reason}`,
        severity: 'CRITICAL',
        tenantId,
        targetId: tenantId,
        metadata: { reason },
      });
      return ok(undefined);
    } catch (e: any) {
      return fail(e.message);
    }
  }

  async restoreTenant(tenantId: string): Promise<Result<void>> {
    try {
      if (virtualDatabase.isActive()) {
        await virtualDatabase.updateDoc('tenants', tenantId, { status: 'ACTIVE', suspendReason: null, updatedAt: Date.now() });
        return ok(undefined);
      }
      
      await updateDoc(doc(db, 'tenants', tenantId), {
        status: 'ACTIVE',
        suspendReason: null,
        updatedAt: Date.now()
      });
      await platformAuditService.log({
        category: 'TENANT',
        action: 'TENANT_RESTORED',
        summary: `Mengaktifkan kembali (restore) tenant "${tenantId}"`,
        severity: 'WARNING',
        tenantId,
        targetId: tenantId,
      });
      return ok(undefined);
    } catch (e: any) {
      return fail(e.message);
    }
  }

  async createTenant(data: { name: string; domainPrefix: string; email: string; subscriptionPlan: string }): Promise<Result<string>> {
    try {
      const initialModules =
        PLAN_DEFAULT_MODULES[(data.subscriptionPlan || 'free').toLowerCase()] ||
        PLAN_DEFAULT_MODULES.free;
      const now = Date.now();
      const oneYearMs = 365 * 24 * 60 * 60 * 1000;
      const tenantData = {
        name: data.name,
        domainPrefix: data.domainPrefix,
        email: data.email,
        status: 'ACTIVE',
        currentVersion: '1.0.0',
        releaseChannel: 'STABLE',
        entitlements: initialModules,
        features: initialModules,
        createdAt: now,
        updatedAt: now
      };

      let newTenantId = '';

      if (virtualDatabase.isActive()) {
        newTenantId = 't_' + Math.random().toString(36).substring(2, 9);
        await virtualDatabase.setDoc('tenants', newTenantId, tenantData);
        
        await virtualDatabase.setDoc('tenant_subscriptions', 'sub_' + newTenantId, {
          tenantId: newTenantId,
          planId: data.subscriptionPlan,
          status: 'ACTIVE',
          startDate: now,
          endDate: now + oneYearMs,
          gracePeriodEndDate: now + oneYearMs + 30 * 24 * 60 * 60 * 1000,
          currentPeriodStart: now,
          currentPeriodEnd: now + oneYearMs
        });
        
        return ok(newTenantId);
      }

      const docRef = await addDoc(collection(db, 'tenants'), tenantData);
      newTenantId = docRef.id;

      await setDoc(doc(db, 'tenant_subscriptions', `sub_${newTenantId}`), {
        id: `sub_${newTenantId}`,
        tenantId: newTenantId,
        planId: data.subscriptionPlan,
        status: 'ACTIVE',
        startDate: now,
        endDate: now + oneYearMs,
        gracePeriodEndDate: now + oneYearMs + 30 * 24 * 60 * 60 * 1000,
        currentPeriodStart: now,
        currentPeriodEnd: now + oneYearMs,
        createdAt: now,
        updatedAt: now,
      });

      await platformAuditService.log({
        category: 'TENANT',
        action: 'TENANT_CREATED',
        summary: `Mendaftarkan tenant baru "${data.name}" (${data.domainPrefix}) dengan paket ${data.subscriptionPlan.toUpperCase()}`,
        severity: 'INFO',
        tenantId: newTenantId,
        tenantName: data.name,
        targetId: newTenantId,
        targetLabel: data.name,
        metadata: { domainPrefix: data.domainPrefix, email: data.email, subscriptionPlan: data.subscriptionPlan },
      });

      return ok(newTenantId);
    } catch (e: any) {
      return fail(e.message);
    }
  }

  async updateTenantModules(tenantId: string, modules: string[]): Promise<Result<void>> {
    try {
      const cleanModules = Array.from(new Set(modules.filter(Boolean)));
      const payload = {
        entitlements: cleanModules,
        features: cleanModules,
        updatedAt: Date.now(),
      };
      if (virtualDatabase.isActive()) {
        await virtualDatabase.updateDoc('tenants', tenantId, payload);
        return ok(undefined);
      }
      
      await updateDoc(doc(db, 'tenants', tenantId), payload);
      await platformAuditService.log({
        category: 'MODULE',
        action: 'TENANT_MODULES_UPDATED',
        summary: `Memperbarui daftar modul tenant "${tenantId}" (${cleanModules.length} modul aktif)`,
        severity: 'INFO',
        tenantId,
        targetId: tenantId,
        metadata: { activeModules: cleanModules, count: cleanModules.length },
      });
      return ok(undefined);
    } catch (e: any) {
      return fail(e.message);
    }
  }

  async updateTenantVersion(tenantId: string, version: string, releaseChannel?: string): Promise<Result<void>> {
    try {
      const payload: Record<string, any> = {
        currentVersion: version.replace(/^v/i, '').trim(),
        updatedAt: Date.now(),
      };
      if (releaseChannel) {
        payload.releaseChannel = releaseChannel;
      }
      if (virtualDatabase.isActive()) {
        await virtualDatabase.updateDoc('tenants', tenantId, payload);
        return ok(undefined);
      }
      await updateDoc(doc(db, 'tenants', tenantId), payload);
      await platformAuditService.log({
        category: 'RELEASE',
        action: 'TENANT_VERSION_SYNCED',
        summary: `Menyinkronkan versi tenant "${tenantId}" ke v${payload.currentVersion}`,
        severity: 'INFO',
        tenantId,
        targetId: tenantId,
        metadata: { currentVersion: payload.currentVersion, releaseChannel },
      });
      return ok(undefined);
    } catch (e: any) {
      return fail(e.message);
    }
  }

  async updateTenantSubscription(tenantId: string, planId: string): Promise<Result<void>> {
    try {
      const now = Date.now();
      const oneYearMs = 365 * 24 * 60 * 60 * 1000;
      if (virtualDatabase.isActive()) {
        const subs = await virtualDatabase.getDocs('tenant_subscriptions');
        const sub = subs.find((s: any) => s.tenantId === tenantId);
        if (sub) {
          await virtualDatabase.updateDoc('tenant_subscriptions', sub.id, { planId, updatedAt: now });
        }
        return ok(undefined);
      }
      
      const q = query(collection(db, 'tenant_subscriptions'), where('tenantId', '==', tenantId));
      const subsSnap = await getDocs(q);
      if (!subsSnap.empty) {
        await updateDoc(subsSnap.docs[0].ref, { planId, updatedAt: now });
      } else {
        await setDoc(doc(db, 'tenant_subscriptions', `sub_${tenantId}`), {
          id: `sub_${tenantId}`,
          tenantId,
          planId,
          status: 'ACTIVE',
          startDate: now,
          endDate: now + oneYearMs,
          gracePeriodEndDate: now + oneYearMs + 30 * 24 * 60 * 60 * 1000,
          createdAt: now,
          updatedAt: now,
        });
      }
      await platformAuditService.log({
        category: 'SUBSCRIPTION',
        action: 'TENANT_SUBSCRIPTION_UPDATED',
        summary: `Mengubah paket langganan tenant "${tenantId}" ke ${planId.toUpperCase()}`,
        severity: 'WARNING',
        tenantId,
        targetId: tenantId,
        metadata: { planId },
      });
      return ok(undefined);
    } catch (e: any) {
      return fail(e.message);
    }
  }

  async getSaasWebsiteConfig(): Promise<Result<SaasWebsiteConfig>> {
    try {
      if (virtualDatabase.isActive()) {
        const config = await virtualDatabase.getDoc('platform_settings', 'saas_website');
        if (config) return ok(config as SaasWebsiteConfig);
        return fail('Config not found in virtual database');
      }

      const docRef = doc(db, 'platform_settings', 'saas_website');
      const docSnap = await getDoc(docRef);
      if (docSnap.exists()) {
        return ok(docSnap.data() as SaasWebsiteConfig);
      }
      return fail('SaaS Website Config not found');
    } catch (e: any) {
      return fail(e.message);
    }
  }

  async updateSaasWebsiteConfig(config: Partial<SaasWebsiteConfig>): Promise<Result<void>> {
    try {
      if (virtualDatabase.isActive()) {
        const current = await virtualDatabase.getDoc('platform_settings', 'saas_website');
        if (current) {
           await virtualDatabase.updateDoc('platform_settings', 'saas_website', { ...config, updatedAt: Date.now() });
        } else {
           await virtualDatabase.setDoc('platform_settings', 'saas_website', { ...config, updatedAt: Date.now() });
        }
        return ok(undefined);
      }

      const docRef = doc(db, 'platform_settings', 'saas_website');
      await setDoc(docRef, { ...config, updatedAt: Date.now() }, { merge: true });
      return ok(undefined);
    } catch (e: any) {
      return fail(e.message);
    }
  }
}

export const platformHubService = new PlatformHubService();
