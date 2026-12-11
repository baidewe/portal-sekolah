import { Result, ok, fail } from '../core/Result';
import { 
  PlatformRelease, 
  AppVersionInfo, 
  UpdateAvailability, 
  ReleaseChannel,
  IReleaseRepository,
  ReleaseStatus
} from './types';
import { PlatformReleaseRepositoryImpl } from './PlatformReleaseRepository';
import { configEngine } from '../config/ConfigurationEngine';
import { auth, db } from '../../lib/firebase';
import { doc, getDoc } from 'firebase/firestore';
import { resolvePlatformRole } from '../security/platformRoles';
import { platformAuditService } from '../audit/PlatformAuditService';

export class VersionService {
  private static instance: VersionService;
  private repository: IReleaseRepository;

  private currentVersionInfo: AppVersionInfo = {
    currentVersion: '1.0.0', // Synchronized with ConfigurationEngine
    buildNumber: 1,
    releaseChannel: ReleaseChannel.STABLE,
  };

  private constructor() {
    this.repository = new PlatformReleaseRepositoryImpl();
    
    // Attempt to load from AppConfig if dynamic
    const appConfig = configEngine.getAppConfig();
    if (appConfig?.version) {
      this.currentVersionInfo.currentVersion = appConfig.version;
    }
  }

  public static getInstance(): VersionService {
    if (!VersionService.instance) {
      VersionService.instance = new VersionService();
    }
    return VersionService.instance;
  }

  /**
   * Canonical SSOT authorization check:
   * Only Platform Admin (`platform_admin`) and Platform Engineer (`platform_engineer`)
   * can create, publish, rollback, or toggle maintenance on platform releases.
   */
  private async canManageReleases(): Promise<boolean> {
    const user = auth.currentUser;
    if (!user) return false;
    
    const userDoc = await getDoc(doc(db, 'users', user.uid));
    if (!userDoc.exists()) return false;
    const platformRole = resolvePlatformRole(userDoc.data());
    return platformRole === 'platform_admin' || platformRole === 'platform_engineer';
  }

  public async getCurrentClientVersion(): Promise<Result<AppVersionInfo>> {
    return ok({ ...this.currentVersionInfo });
  }

  public async getAllReleases(): Promise<Result<PlatformRelease[]>> {
    return this.repository.getAllReleases();
  }

  public async getLatestPlatformRelease(channel: ReleaseChannel = this.currentVersionInfo.releaseChannel): Promise<Result<PlatformRelease>> {
    return this.repository.getLatestRelease(channel);
  }

  public async isUpdateAvailable(): Promise<Result<UpdateAvailability>> {
    try {
      const latestResult = await this.getLatestPlatformRelease();
      
      if (!latestResult.isSuccess || !latestResult.getValue()) {
        // No release found, so no update available
        return ok({
          updateAvailable: false,
          forceUpdate: false,
          maintenanceMode: false,
        });
      }

      const latestRelease = latestResult.getValue();
      const currentVerStr = this.currentVersionInfo.currentVersion;
      
      // Simple semver comparison (assuming x.y.z)
      const isNewer = this.compareVersions(latestRelease.version, currentVerStr) > 0;
      const isForceUpdate = this.compareVersions(latestRelease.minimumClientVersion || '1.0.0', currentVerStr) > 0;

      return ok({
        updateAvailable: isNewer,
        forceUpdate: isForceUpdate,
        latestVersion: latestRelease.version,
        releaseNotes: latestRelease.releaseNotes,
        releaseDate: latestRelease.releaseDate || latestRelease.updatedAt || latestRelease.createdAt,
        maintenanceMode: Boolean(latestRelease.maintenanceMode),
        maintenanceMessage: latestRelease.maintenanceMessage,
        migrationRequired: Boolean(latestRelease.migrationRequired),
      });
    } catch (error: any) {
      return fail(`Failed to check for updates: ${error.message}`);
    }
  }

  public async getReleaseNotes(version: string): Promise<Result<string>> {
    const releaseResult = await this.repository.getReleaseByVersion(version);
    if (releaseResult.isSuccess && releaseResult.getValue()) {
      return ok(releaseResult.getValue().releaseNotes);
    }
    return fail(`Release notes for version ${version} not found`);
  }

  public async createRelease(releaseData: Partial<PlatformRelease>): Promise<Result<PlatformRelease>> {
    const allowed = await this.canManageReleases();
    if (!allowed) {
      return fail('UNAUTHORIZED: Hanya Admin Platform atau Teknisi Platform yang dapat membuat rilis.');
    }

    const now = Date.now();
    const status = releaseData.status || ReleaseStatus.DRAFT;
    const newRelease: PlatformRelease = {
      id: `rel_${now}`,
      version: releaseData.version?.trim() || '1.0.0',
      buildNumber: releaseData.buildNumber || 1,
      status,
      releaseDate: status === ReleaseStatus.RELEASED ? now : undefined,
      releaseChannel: releaseData.releaseChannel || ReleaseChannel.STABLE,
      releaseNotes: releaseData.releaseNotes?.trim() || '',
      minimumClientVersion: releaseData.minimumClientVersion?.trim() || '1.0.0',
      applicabilityScope: releaseData.applicabilityScope || ('GLOBAL' as any),
      maintenanceMode: Boolean(releaseData.maintenanceMode),
      maintenanceMessage: releaseData.maintenanceMessage?.trim() || undefined,
      migrationRequired: Boolean(releaseData.migrationRequired),
      createdAt: now,
      createdBy: auth.currentUser?.uid || 'system',
      updatedAt: now,
      updatedBy: auth.currentUser?.uid || 'system',
    };

    const result = await this.repository.createRelease(newRelease);
    if (result.isSuccess) {
      await platformAuditService.log({
        category: 'RELEASE',
        action: 'RELEASE_CREATED',
        summary: `Membuat rilis v${newRelease.version} (Build #${newRelease.buildNumber}, ${newRelease.releaseChannel}, status: ${newRelease.status})`,
        severity: newRelease.status === ReleaseStatus.RELEASED ? 'WARNING' : 'INFO',
        targetId: newRelease.id,
        targetLabel: `v${newRelease.version}`,
        metadata: {
          version: newRelease.version,
          buildNumber: newRelease.buildNumber,
          channel: newRelease.releaseChannel,
          status: newRelease.status,
          maintenanceMode: newRelease.maintenanceMode,
        },
      });
    }
    return result;
  }

  public async publishRelease(id: string): Promise<Result<PlatformRelease>> {
    const allowed = await this.canManageReleases();
    if (!allowed) {
      return fail('UNAUTHORIZED: Hanya Admin Platform atau Teknisi Platform yang dapat mempublikasikan rilis.');
    }
    const result = await this.repository.updateReleaseStatus(id, ReleaseStatus.RELEASED, auth.currentUser?.uid || 'system');
    if (result.isSuccess) {
      const rel = result.getValue();
      await platformAuditService.log({
        category: 'RELEASE',
        action: 'RELEASE_PUBLISHED',
        summary: `Mempublikasikan rilis v${rel.version} (${rel.releaseChannel}) ke seluruh tenant`,
        severity: 'WARNING',
        targetId: rel.id,
        targetLabel: `v${rel.version}`,
        metadata: { version: rel.version, channel: rel.releaseChannel },
      });
    }
    return result;
  }

  public async rollbackRelease(id: string): Promise<Result<PlatformRelease>> {
    const allowed = await this.canManageReleases();
    if (!allowed) {
      return fail('UNAUTHORIZED: Hanya Admin Platform atau Teknisi Platform yang dapat melakukan rollback rilis.');
    }
    const result = await this.repository.updateReleaseStatus(id, ReleaseStatus.ROLLED_BACK, auth.currentUser?.uid || 'system');
    if (result.isSuccess) {
      const rel = result.getValue();
      await platformAuditService.log({
        category: 'RELEASE',
        action: 'RELEASE_ROLLED_BACK',
        summary: `Melakukan rollback rilis v${rel.version} (${rel.releaseChannel})`,
        severity: 'CRITICAL',
        targetId: rel.id,
        targetLabel: `v${rel.version}`,
        metadata: { version: rel.version, channel: rel.releaseChannel },
      });
    }
    return result;
  }

  public async toggleReleaseMaintenance(
    id: string,
    maintenanceMode: boolean,
    maintenanceMessage?: string
  ): Promise<Result<PlatformRelease>> {
    const allowed = await this.canManageReleases();
    if (!allowed) {
      return fail('UNAUTHORIZED: Hanya Admin Platform atau Teknisi Platform yang dapat mengubah Maintenance Mode.');
    }
    const result = await this.repository.updateRelease(id, {
      maintenanceMode,
      maintenanceMessage: maintenanceMode ? (maintenanceMessage?.trim() || '') : '',
      updatedBy: auth.currentUser?.uid || 'system',
      updatedAt: Date.now(),
    });
    if (result.isSuccess) {
      const rel = result.getValue();
      await platformAuditService.log({
        category: 'RELEASE',
        action: maintenanceMode ? 'GLOBAL_MAINTENANCE_ENABLED' : 'GLOBAL_MAINTENANCE_DISABLED',
        summary: maintenanceMode
          ? `Mengaktifkan Global Maintenance Mode pada rilis v${rel.version}`
          : `Menonaktifkan Global Maintenance Mode pada rilis v${rel.version}`,
        severity: maintenanceMode ? 'CRITICAL' : 'WARNING',
        targetId: rel.id,
        targetLabel: `v${rel.version}`,
        metadata: { maintenanceMode, maintenanceMessage: maintenanceMessage || undefined },
      });
    }
    return result;
  }

  /**
   * Returns 1 if v1 > v2, -1 if v1 < v2, 0 if equal
   */
  public compareVersions(v1: string, v2: string): number {
    const clean = (v: string) => (v || '0.0.0').replace(/^v/i, '').split('.').map((n) => Number(n) || 0);
    const parts1 = clean(v1);
    const parts2 = clean(v2);
    
    for (let i = 0; i < Math.max(parts1.length, parts2.length); i++) {
      const p1 = parts1[i] || 0;
      const p2 = parts2[i] || 0;
      if (p1 > p2) return 1;
      if (p1 < p2) return -1;
    }
    return 0;
  }
}

export const versionService = VersionService.getInstance();
