import { db } from '../../lib/firebase';
import { Result, ok, fail } from '../core/Result';
import { PlatformModule, ModuleStatus } from './types';
import { PLATFORM_MODULE_CATALOG } from './moduleRegistry';
import { platformAuditService } from '../audit/PlatformAuditService';
import { collection, query, where, getDocs, doc, setDoc } from 'firebase/firestore';

export interface GlobalModuleStatusEntry {
  status: ModuleStatus;
  maintenanceMessage?: string;
  version: string;
}

export class ModuleCatalogService {
  private collectionName = 'platform_modules';

  async getAvailableModules(): Promise<Result<PlatformModule[]>> {
    try {
      const resolved = await this.getResolvedCatalog();
      if (resolved.isFailure) return resolved;
      const available = resolved
        .getValue()
        .filter((m) => m.status === 'ACTIVE' || m.status === 'BETA' || m.status === 'DEPRECATED');
      return ok(available);
    } catch (error: any) {
      return fail(error.message || 'Failed to fetch available modules');
    }
  }

  async getAllModules(): Promise<Result<PlatformModule[]>> {
    try {
      const snap = await getDocs(collection(db, this.collectionName));
      const modules = snap.docs.map((docSnap) => ({ id: docSnap.id, ...docSnap.data() } as PlatformModule));
      return ok(modules);
    } catch (error: any) {
      return fail(error.message || 'Failed to fetch all modules');
    }
  }

  /**
   * Merges canonical SSOT modules from PLATFORM_MODULE_CATALOG with persisted
   * overrides from `platform_modules` so the catalog always reflects all 13 modules
   * even before manual seeding, while honoring any DB-persisted status/version/notes.
   */
  async getResolvedCatalog(): Promise<Result<PlatformModule[]>> {
    try {
      const dbRes = await this.getAllModules();
      const dbModules = dbRes.isSuccess ? dbRes.getValue() : [];
      const dbByCode = new Map<string, PlatformModule>();
      for (const m of dbModules) {
        if (m.code) dbByCode.set(m.code, m);
      }

      const now = Date.now();
      const merged: PlatformModule[] = PLATFORM_MODULE_CATALOG.map((def) => {
        const persisted = dbByCode.get(def.id);
        if (persisted) {
          return {
            ...persisted,
            code: def.id,
            name: persisted.name || def.name,
            description: persisted.description || def.desc,
            category: persisted.category || def.category,
            dependencies: Array.isArray(persisted.dependencies) ? persisted.dependencies : def.dependencies,
            defaultEnabled: typeof persisted.defaultEnabled === 'boolean' ? persisted.defaultEnabled : def.defaultEnabled,
            version: persisted.version || '1.0.0',
            status: persisted.status || 'ACTIVE',
          };
        }
        return {
          id: def.id,
          code: def.id,
          name: def.name,
          description: def.desc,
          category: def.category,
          status: 'ACTIVE',
          version: '1.0.0',
          dependencies: def.dependencies,
          defaultEnabled: def.defaultEnabled,
          createdAt: now,
          updatedAt: now,
        };
      });

      // Preserve any custom modules persisted in DB outside canonical catalog
      const canonicalCodes = new Set(PLATFORM_MODULE_CATALOG.map((d) => d.id));
      for (const m of dbModules) {
        if (m.code && !canonicalCodes.has(m.code)) {
          merged.push(m);
        }
      }

      return ok(merged);
    } catch (error: any) {
      return fail(error.message || 'Failed to resolve module catalog');
    }
  }

  /**
   * Lightweight map of global module status keyed by module code.
   * Safe for EntitlementService / TenantHealthService / TenantListPanel.
   */
  async getGlobalStatusMap(): Promise<Record<string, GlobalModuleStatusEntry>> {
    const map: Record<string, GlobalModuleStatusEntry> = {};
    try {
      const dbRes = await this.getAllModules();
      if (dbRes.isSuccess) {
        for (const m of dbRes.getValue()) {
          if (!m.code) continue;
          map[m.code] = {
            status: m.status || 'ACTIVE',
            maintenanceMessage: m.maintenanceMessage,
            version: m.version || '1.0.0',
          };
        }
      }
    } catch {
      // Graceful fallback: empty map means all modules default to ACTIVE
    }
    return map;
  }

  async getModuleByCode(code: string): Promise<Result<PlatformModule | null>> {
    try {
      const q = query(collection(db, this.collectionName), where('code', '==', code));
      const snap = await getDocs(q);
      if (snap.empty) return ok(null);
      return ok({ id: snap.docs[0].id, ...snap.docs[0].data() } as PlatformModule);
    } catch (error: any) {
      return fail(error.message || 'Failed to fetch module');
    }
  }

  /**
   * Updates (or creates) a module's global status, version, or maintenance notice in `platform_modules`.
   */
  async updateModuleGlobalConfig(
    code: string,
    updates: {
      status?: ModuleStatus;
      maintenanceMessage?: string;
      version?: string;
    }
  ): Promise<Result<PlatformModule>> {
    try {
      const existingRes = await this.getModuleByCode(code);
      const existing = existingRes.isSuccess ? existingRes.getValue() : null;
      const canonical = PLATFORM_MODULE_CATALOG.find((d) => d.id === code);

      if (!existing && !canonical) {
        return fail(`Modul "${code}" tidak dikenal di katalog.`);
      }

      const now = Date.now();
      const targetId = existing?.id || code;
      const nextStatus: ModuleStatus = updates.status ?? existing?.status ?? 'ACTIVE';
      const nextMessage =
        nextStatus === 'MAINTENANCE'
          ? (updates.maintenanceMessage !== undefined ? updates.maintenanceMessage.trim() : existing?.maintenanceMessage || '')
          : '';

      const payload: PlatformModule = {
        id: targetId,
        code,
        name: existing?.name || canonical!.name,
        description: existing?.description || canonical!.desc,
        category: existing?.category || canonical?.category,
        status: nextStatus,
        maintenanceMessage: nextMessage || undefined,
        version: updates.version?.trim() || existing?.version || '1.0.0',
        minPlatformVersion: existing?.minPlatformVersion,
        dependencies: existing?.dependencies || canonical?.dependencies || [],
        defaultEnabled: existing?.defaultEnabled ?? canonical?.defaultEnabled ?? true,
        createdAt: existing?.createdAt || now,
        updatedAt: now,
      };

      // Clean undefined keys before persisting
      const cleanPayload = JSON.parse(JSON.stringify(payload));
      await setDoc(doc(db, this.collectionName, targetId), cleanPayload);
      await platformAuditService.log({
        category: 'MODULE',
        action: 'GLOBAL_MODULE_UPDATED',
        summary: `Mengubah status modul global "${payload.name}" (${code}) menjadi ${nextStatus}`,
        severity: nextStatus === 'MAINTENANCE' || nextStatus === 'ARCHIVED' ? 'CRITICAL' : 'INFO',
        targetId: code,
        targetLabel: payload.name,
        metadata: {
          previousStatus: existing?.status || 'ACTIVE',
          nextStatus,
          maintenanceMessage: nextMessage || undefined,
          version: payload.version,
        },
      });
      return ok(payload);
    } catch (error: any) {
      return fail(error.message || 'Gagal memperbarui konfigurasi modul global');
    }
  }

  /**
   * Idempotent sync of all canonical SSOT modules into `platform_modules` using deterministic doc IDs.
   * Never overwrites existing status or maintenance notes of already-persisted modules.
   */
  async seedInitialModules(): Promise<Result<{ created: number; existing: number; total: number }>> {
    try {
      const dbRes = await this.getAllModules();
      const existingByCode = new Set(
        (dbRes.isSuccess ? dbRes.getValue() : []).map((m) => m.code)
      );

      let created = 0;
      let existing = 0;
      const now = Date.now();

      for (const def of PLATFORM_MODULE_CATALOG) {
        if (existingByCode.has(def.id)) {
          existing++;
          continue;
        }
        const data: PlatformModule = {
          id: def.id,
          code: def.id,
          name: def.name,
          description: def.desc,
          category: def.category,
          status: 'ACTIVE',
          version: '1.0.0',
          dependencies: def.dependencies,
          defaultEnabled: def.defaultEnabled,
          createdAt: now,
          updatedAt: now,
        };
        await setDoc(doc(db, this.collectionName, def.id), data);
        created++;
      }

      return ok({ created, existing, total: PLATFORM_MODULE_CATALOG.length });
    } catch (error: any) {
      return fail(error.message || 'Gagal menyinkronkan modul katalog');
    }
  }
}

export const moduleCatalogService = new ModuleCatalogService();
