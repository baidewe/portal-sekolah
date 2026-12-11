import { Result, ok, fail } from '../core/Result';
import { moduleCatalogService } from './ModuleCatalogService';
import { PLATFORM_MODULE_CATALOG } from './moduleRegistry';

export class ModuleDependencyService {
  async validateDependencies(moduleCode: string, activeModules: string[]): Promise<Result<boolean>> {
    const res = await moduleCatalogService.getModuleByCode(moduleCode);
    const dbMod = res.isSuccess ? res.getValue() : null;
    const registryMod = PLATFORM_MODULE_CATALOG.find((m) => m.id === moduleCode);

    const dependencies = dbMod?.dependencies ?? registryMod?.dependencies;
    if (dependencies === undefined) {
      return fail(`Module "${moduleCode}" tidak terdaftar di katalog`);
    }

    if (dependencies.length === 0) {
      return ok(true);
    }

    const missingDependencies = dependencies.filter((dep) => !activeModules.includes(dep));
    if (missingDependencies.length > 0) {
      return fail(`Dependensi belum aktif: ${missingDependencies.join(', ')}`);
    }

    return ok(true);
  }
}

export const moduleDependencyService = new ModuleDependencyService();
