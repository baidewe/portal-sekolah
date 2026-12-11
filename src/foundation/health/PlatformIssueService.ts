import { collection, doc, getDoc, getDocs, setDoc, updateDoc } from 'firebase/firestore';
import { auth, db } from '../../lib/firebase';
import { Result, ok, fail } from '../core/Result';
import { IssueCategory, IssueStatus, Severity, TenantIssue } from './types';
import { SecurityContext } from '../security/types';
import { platformHubService } from '../../domains/platform/services';
import { tenantHealthService } from './TenantHealthService';
import { platformAuditService } from '../audit/PlatformAuditService';
import { virtualDatabase } from '../sandbox/VirtualDatabase';

export interface CreateManualIssueInput {
  tenantId: string;
  tenantName?: string;
  title: string;
  category: IssueCategory;
  severity: Severity;
  message: string;
}

export interface AutoScanSummary {
  scannedTenants: number;
  created: number;
  autoResolved: number;
  activeDetected: number;
}

class PlatformIssueService {
  private collectionName = 'tenant_issues';

  async getAllIssues(filter?: {
    tenantId?: string;
    status?: IssueStatus;
  }): Promise<Result<TenantIssue[]>> {
    try {
      let list: TenantIssue[] = [];
      if (virtualDatabase.isActive()) {
        list = (await virtualDatabase.getDocs(this.collectionName)) as TenantIssue[];
      } else {
        const snap = await getDocs(collection(db, this.collectionName));
        list = snap.docs.map((d) => ({ id: d.id, ...d.data() } as TenantIssue));
      }

      if (filter?.tenantId) {
        list = list.filter((i) => i.tenantId === filter.tenantId);
      }
      if (filter?.status) {
        list = list.filter((i) => i.status === filter.status);
      }

      list.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
      return ok(list);
    } catch (err: any) {
      return fail(err?.message || 'Gagal memuat daftar issue');
    }
  }

  async getOpenCounts(): Promise<{
    openTotal: number;
    criticalOpen: number;
    byTenant: Record<string, number>;
  }> {
    const res = await this.getAllIssues();
    if (res.isFailure) return { openTotal: 0, criticalOpen: 0, byTenant: {} };
    let openTotal = 0;
    let criticalOpen = 0;
    const byTenant: Record<string, number> = {};

    for (const issue of res.getValue()) {
      if (issue.status === 'OPEN' || issue.status === 'ACKNOWLEDGED') {
        openTotal++;
        byTenant[issue.tenantId] = (byTenant[issue.tenantId] || 0) + 1;
        if (issue.severity === 'CRITICAL' || issue.severity === 'ERROR') {
          criticalOpen++;
        }
      }
    }
    return { openTotal, criticalOpen, byTenant };
  }

  async createManualIssue(input: CreateManualIssueInput): Promise<Result<TenantIssue>> {
    try {
      const now = Date.now();
      const id = `iss_${now}_${Math.random().toString(36).slice(2, 6)}`;
      const currentUser = auth.currentUser;

      let creatorName = currentUser?.displayName || currentUser?.email || 'Platform Staff';
      if (currentUser) {
        try {
          const uSnap = await getDoc(doc(db, 'users', currentUser.uid));
          if (uSnap.exists() && uSnap.data().name) {
            creatorName = uSnap.data().name;
          }
        } catch {
          // ignore
        }
      }

      const issue: TenantIssue = {
        id,
        tenantId: input.tenantId,
        tenantName: input.tenantName,
        title: input.title.trim(),
        category: input.category,
        severity: input.severity,
        message: input.message.trim(),
        status: 'OPEN',
        source: 'MANUAL',
        createdBy: currentUser?.uid || 'system',
        createdByName: creatorName,
        createdAt: now,
        updatedAt: now,
      };

      const clean = JSON.parse(JSON.stringify(issue));
      if (virtualDatabase.isActive()) {
        await virtualDatabase.setDoc(this.collectionName, id, clean);
      } else {
        await setDoc(doc(db, this.collectionName, id), clean);
      }

      await platformAuditService.log({
        category: 'ISSUE',
        action: 'ISSUE_CREATED',
        summary: `Mencatat issue [${input.severity}] "${issue.title}" untuk tenant ${input.tenantName || input.tenantId}`,
        severity: input.severity === 'CRITICAL' ? 'CRITICAL' : input.severity === 'ERROR' ? 'WARNING' : 'INFO',
        tenantId: input.tenantId,
        tenantName: input.tenantName,
        targetId: id,
        targetLabel: issue.title,
        metadata: { category: input.category, severity: input.severity },
      });

      return ok(issue);
    } catch (err: any) {
      return fail(err?.message || 'Gagal mencatat issue baru');
    }
  }

  async updateIssueStatus(
    issueId: string,
    nextStatus: IssueStatus,
    resolutionNote?: string
  ): Promise<Result<TenantIssue>> {
    try {
      const now = Date.now();
      const currentUser = auth.currentUser;
      const patch: Partial<TenantIssue> = {
        status: nextStatus,
        updatedAt: now,
        ...(nextStatus === 'RESOLVED' || nextStatus === 'DISMISSED'
          ? {
              resolvedAt: now,
              resolvedBy: currentUser?.email || currentUser?.uid || 'system',
              resolutionNote: resolutionNote?.trim() || undefined,
            }
          : {
              resolvedAt: undefined,
            }),
      };

      const cleanPatch = JSON.parse(JSON.stringify(patch));
      let updated: TenantIssue | null = null;

      if (virtualDatabase.isActive()) {
        await virtualDatabase.updateDoc(this.collectionName, issueId, cleanPatch);
        updated = (await virtualDatabase.getDoc(this.collectionName, issueId)) as TenantIssue;
      } else {
        const ref = doc(db, this.collectionName, issueId);
        await updateDoc(ref, cleanPatch);
        const snap = await getDoc(ref);
        if (snap.exists()) {
          updated = { id: snap.id, ...snap.data() } as TenantIssue;
        }
      }

      if (!updated) return fail('Issue tidak ditemukan');

      await platformAuditService.log({
        category: 'ISSUE',
        action: `ISSUE_${nextStatus}`,
        summary: `Mengubah status issue "${updated.title || updated.message.slice(0, 50)}" menjadi ${nextStatus}`,
        severity: 'INFO',
        tenantId: updated.tenantId,
        tenantName: updated.tenantName,
        targetId: updated.id,
        targetLabel: updated.title || updated.id,
        metadata: { nextStatus, resolutionNote: resolutionNote?.trim() || undefined },
      });

      return ok(updated);
    } catch (err: any) {
      return fail(err?.message || 'Gagal memperbarui status issue');
    }
  }

  /**
   * Scans real tenant health across all tenants (or a single tenant) and synchronizes
   * deduplicated AUTO_SCAN issues into `tenant_issues`.
   */
  async runAutoHealthScan(
    context: SecurityContext,
    targetTenantId?: string
  ): Promise<Result<AutoScanSummary>> {
    try {
      const tenantsRes = await platformHubService.getAllTenants();
      if (tenantsRes.isFailure) return fail(tenantsRes.getError());

      const allTenants = tenantsRes.getValue();
      const scopeTenants = targetTenantId
        ? allTenants.filter((t) => t.id === targetTenantId)
        : allTenants;

      const existingRes = await this.getAllIssues(targetTenantId ? { tenantId: targetTenantId } : undefined);
      const existingIssues = existingRes.isSuccess ? existingRes.getValue() : [];
      const openByFingerprint = new Map<string, TenantIssue>();
      for (const iss of existingIssues) {
        if (iss.source === 'AUTO_SCAN' && iss.fingerprint && (iss.status === 'OPEN' || iss.status === 'ACKNOWLEDGED')) {
          openByFingerprint.set(iss.fingerprint, iss);
        }
      }

      const detectedFingerprints = new Set<string>();
      const detectedPayloads: Array<{
        fingerprint: string;
        tenantId: string;
        tenantName: string;
        title: string;
        category: IssueCategory;
        severity: Severity;
        message: string;
      }> = [];

      for (const tenant of scopeTenants) {
        if (tenant.status === 'SUSPENDED') {
          const fp = `${tenant.id}:TENANT_SUSPENDED`;
          detectedFingerprints.add(fp);
          detectedPayloads.push({
            fingerprint: fp,
            tenantId: tenant.id,
            tenantName: tenant.name,
            title: 'Tenant Dalam Status Suspended',
            category: 'OPERATIONAL',
            severity: 'CRITICAL',
            message: `Sekolah ${tenant.name} saat ini dibekukan (SUSPENDED) dan tidak dapat diakses pengguna sekolah.`,
          });
        }

        const healthRes = await tenantHealthService.getTenantHealth(tenant.id, context);
        if (healthRes.isFailure) continue;
        const health = healthRes.getValue();

        if (health.subscriptionStatus === 'EXPIRED' || health.subscriptionStatus === 'SUSPENDED') {
          const fp = `${tenant.id}:SUBSCRIPTION_${health.subscriptionStatus}`;
          detectedFingerprints.add(fp);
          detectedPayloads.push({
            fingerprint: fp,
            tenantId: tenant.id,
            tenantName: tenant.name,
            title: `Langganan ${health.subscriptionStatus}`,
            category: 'SUBSCRIPTION',
            severity: 'CRITICAL',
            message: `Status langganan ${tenant.name} adalah ${health.subscriptionStatus}. Portal beroperasi dalam mode read-only.`,
          });
        } else if (health.subscriptionStatus === 'EXPIRING') {
          const fp = `${tenant.id}:SUBSCRIPTION_EXPIRING`;
          detectedFingerprints.add(fp);
          detectedPayloads.push({
            fingerprint: fp,
            tenantId: tenant.id,
            tenantName: tenant.name,
            title: 'Langganan Segera Berakhir',
            category: 'SUBSCRIPTION',
            severity: 'WARNING',
            message: `Masa berlaku langganan ${tenant.name} akan segera berakhir. Perlu tindak lanjut perpanjangan.`,
          });
        }

        if (health.configurationStatus.status !== 'READY') {
          const fp = `${tenant.id}:CONFIG_INCOMPLETE`;
          detectedFingerprints.add(fp);
          detectedPayloads.push({
            fingerprint: fp,
            tenantId: tenant.id,
            tenantName: tenant.name,
            title: 'Konfigurasi Dasar Tenant Belum Lengkap',
            category: 'CONFIGURATION',
            severity: 'WARNING',
            message: `Pengaturan wajib belum lengkap pada ${tenant.name}: ${health.configurationStatus.missingRequiredSettings.join(', ') || 'periksa profil tenant'}.`,
          });
        }

        for (const mod of health.moduleHealth) {
          if (mod.status === 'BLOCKED') {
            const fp = `${tenant.id}:MODULE_BLOCKED:${mod.moduleCode}`;
            detectedFingerprints.add(fp);
            detectedPayloads.push({
              fingerprint: fp,
              tenantId: tenant.id,
              tenantName: tenant.name,
              title: `Modul "${mod.moduleCode}" Terblokir`,
              category: 'MODULE',
              severity: 'ERROR',
              message: mod.note || mod.missingDependencies.join('; ') || `Modul ${mod.moduleCode} gagal validasi dependensi.`,
            });
          } else if (mod.status === 'MAINTENANCE') {
            const fp = `${tenant.id}:MODULE_MAINTENANCE:${mod.moduleCode}`;
            detectedFingerprints.add(fp);
            detectedPayloads.push({
              fingerprint: fp,
              tenantId: tenant.id,
              tenantName: tenant.name,
              title: `Modul "${mod.moduleCode}" Dalam Maintenance Global`,
              category: 'MODULE',
              severity: 'WARNING',
              message: mod.note || `Modul ${mod.moduleCode} sedang dijeda sementara dari kontrol modul global.`,
            });
          }
        }

        if (health.releaseHealth.status === 'MIGRATION_REQUIRED') {
          const fp = `${tenant.id}:RELEASE_MIGRATION_REQUIRED`;
          detectedFingerprints.add(fp);
          detectedPayloads.push({
            fingerprint: fp,
            tenantId: tenant.id,
            tenantName: tenant.name,
            title: 'Pembaruan Wajib Diperlukan',
            category: 'RELEASE',
            severity: 'ERROR',
            message: `Versi tenant (v${health.releaseHealth.currentVersion}) berada di bawah versi minimum rilis aktif.`,
          });
        } else if (health.releaseHealth.status === 'UPDATE_AVAILABLE') {
          const fp = `${tenant.id}:RELEASE_UPDATE_AVAILABLE`;
          detectedFingerprints.add(fp);
          detectedPayloads.push({
            fingerprint: fp,
            tenantId: tenant.id,
            tenantName: tenant.name,
            title: 'Versi Rilis Baru Tersedia',
            category: 'RELEASE',
            severity: 'INFO',
            message: `Tenant ${tenant.name} masih di v${health.releaseHealth.currentVersion}, tersedia rilis platform terbaru.`,
          });
        }
      }

      const now = Date.now();
      let created = 0;
      let autoResolved = 0;

      // Create new detected auto-scan issues if not already open
      for (const item of detectedPayloads) {
        if (openByFingerprint.has(item.fingerprint)) continue;
        const id = `iss_auto_${now}_${Math.random().toString(36).slice(2, 6)}`;
        const issueDoc: TenantIssue = {
          id,
          tenantId: item.tenantId,
          tenantName: item.tenantName,
          title: item.title,
          category: item.category,
          severity: item.severity,
          message: item.message,
          status: 'OPEN',
          source: 'AUTO_SCAN',
          fingerprint: item.fingerprint,
          createdBy: 'system',
          createdByName: 'Auto Health Scanner',
          createdAt: now,
          updatedAt: now,
        };
        const clean = JSON.parse(JSON.stringify(issueDoc));
        if (virtualDatabase.isActive()) {
          await virtualDatabase.setDoc(this.collectionName, id, clean);
        } else {
          await setDoc(doc(db, this.collectionName, id), clean);
        }
        created++;
      }

      // Auto-resolve stale AUTO_SCAN issues that are no longer detected
      for (const [fp, existing] of openByFingerprint.entries()) {
        if (!detectedFingerprints.has(fp)) {
          const patch = {
            status: 'RESOLVED' as IssueStatus,
            resolvedAt: now,
            resolvedBy: 'Auto Health Scanner',
            resolutionNote: 'Kondisi tenant terdeteksi kembali normal saat pemindaian ulang.',
            updatedAt: now,
          };
          if (virtualDatabase.isActive()) {
            await virtualDatabase.updateDoc(this.collectionName, existing.id, patch);
          } else {
            await updateDoc(doc(db, this.collectionName, existing.id), patch);
          }
          autoResolved++;
        }
      }

      await platformAuditService.log({
        category: 'ISSUE',
        action: 'HEALTH_AUTO_SCAN_COMPLETED',
        summary: `Menjalankan pemindaian kesehatan ${scopeTenants.length} tenant: ${created} issue baru, ${autoResolved} otomatis selesai`,
        severity: 'INFO',
        tenantId: targetTenantId,
        metadata: { scannedTenants: scopeTenants.length, created, autoResolved, activeDetected: detectedPayloads.length },
      });

      return ok({
        scannedTenants: scopeTenants.length,
        created,
        autoResolved,
        activeDetected: detectedPayloads.length,
      });
    } catch (err: any) {
      return fail(err?.message || 'Gagal menjalankan pemindaian kesehatan tenant');
    }
  }
}

export const platformIssueService = new PlatformIssueService();
