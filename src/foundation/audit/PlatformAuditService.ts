import { collection, doc, getDoc, getDocs, setDoc } from 'firebase/firestore';
import { auth, db } from '../../lib/firebase';
import { Result, ok, fail } from '../core/Result';
import { resolvePlatformRole, PLATFORM_ROLE_LABELS } from '../security/platformRoles';
import { virtualDatabase } from '../sandbox/VirtualDatabase';

export type AuditCategory =
  | 'TENANT'
  | 'MODULE'
  | 'RELEASE'
  | 'TEAM'
  | 'DOMAIN'
  | 'ISSUE'
  | 'SUBSCRIPTION'
  | 'ADS';

export type AuditSeverity = 'INFO' | 'WARNING' | 'CRITICAL';

export interface PlatformAuditLog {
  id: string;
  category: AuditCategory;
  action: string;
  summary: string;
  severity: AuditSeverity;
  tenantId?: string;
  tenantName?: string;
  targetId?: string;
  targetLabel?: string;
  actorId: string;
  actorName: string;
  actorEmail: string;
  actorRole: string;
  metadata?: Record<string, any>;
  createdAt: number;
}

export interface CreateAuditLogInput {
  category: AuditCategory;
  action: string;
  summary: string;
  severity?: AuditSeverity;
  tenantId?: string;
  tenantName?: string;
  targetId?: string;
  targetLabel?: string;
  metadata?: Record<string, any>;
}

interface ActorCacheEntry {
  uid: string;
  name: string;
  email: string;
  role: string;
  fetchedAt: number;
}

class PlatformAuditService {
  private collectionName = 'platform_audit_logs';
  private actorCache: ActorCacheEntry | null = null;

  private async resolveCurrentActor(): Promise<{
    actorId: string;
    actorName: string;
    actorEmail: string;
    actorRole: string;
  }> {
    const user = auth.currentUser;
    if (!user) {
      return {
        actorId: 'system',
        actorName: 'System',
        actorEmail: '-',
        actorRole: 'System',
      };
    }

    const now = Date.now();
    if (this.actorCache && this.actorCache.uid === user.uid && now - this.actorCache.fetchedAt < 60_000) {
      return {
        actorId: this.actorCache.uid,
        actorName: this.actorCache.name,
        actorEmail: this.actorCache.email,
        actorRole: this.actorCache.role,
      };
    }

    let name = user.displayName || user.email || 'Platform Staff';
    let email = user.email || '-';
    let roleLabel = 'Platform Staff';

    try {
      const snap = await getDoc(doc(db, 'users', user.uid));
      if (snap.exists()) {
        const data = snap.data();
        name = data.name || data.displayName || name;
        email = data.email || email;
        const pRole = resolvePlatformRole(data);
        if (pRole) {
          roleLabel = PLATFORM_ROLE_LABELS[pRole];
        } else if (data.role) {
          roleLabel = String(data.role);
        }
      }
    } catch {
      // fallback to auth user fields
    }

    this.actorCache = { uid: user.uid, name, email, role: roleLabel, fetchedAt: now };
    return {
      actorId: user.uid,
      actorName: name,
      actorEmail: email,
      actorRole: roleLabel,
    };
  }

  /**
   * Appends an immutable audit trail record. Never throws so primary operations are unaffected.
   */
  async log(input: CreateAuditLogInput): Promise<void> {
    try {
      const actor = await this.resolveCurrentActor();
      const now = Date.now();
      const id = `aud_${now}_${Math.random().toString(36).slice(2, 7)}`;

      const record: PlatformAuditLog = {
        id,
        category: input.category,
        action: input.action,
        summary: input.summary,
        severity: input.severity || 'INFO',
        tenantId: input.tenantId,
        tenantName: input.tenantName,
        targetId: input.targetId,
        targetLabel: input.targetLabel,
        actorId: actor.actorId,
        actorName: actor.actorName,
        actorEmail: actor.actorEmail,
        actorRole: actor.actorRole,
        metadata: input.metadata,
        createdAt: now,
      };

      const cleanRecord = JSON.parse(JSON.stringify(record));
      if (virtualDatabase.isActive()) {
        await virtualDatabase.setDoc(this.collectionName, id, cleanRecord);
        return;
      }

      await setDoc(doc(db, this.collectionName, id), cleanRecord);
    } catch (err) {
      console.warn('[PlatformAuditService] Failed to persist audit log:', err);
    }
  }

  async getLogs(options?: {
    tenantId?: string;
    category?: AuditCategory;
    limit?: number;
  }): Promise<Result<PlatformAuditLog[]>> {
    try {
      let logs: PlatformAuditLog[] = [];
      if (virtualDatabase.isActive()) {
        logs = (await virtualDatabase.getDocs(this.collectionName)) as PlatformAuditLog[];
      } else {
        const snap = await getDocs(collection(db, this.collectionName));
        logs = snap.docs.map((d) => ({ id: d.id, ...d.data() } as PlatformAuditLog));
      }

      if (options?.tenantId) {
        logs = logs.filter((l) => l.tenantId === options.tenantId);
      }
      if (options?.category) {
        logs = logs.filter((l) => l.category === options.category);
      }

      logs.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));

      if (options?.limit && options.limit > 0) {
        logs = logs.slice(0, options.limit);
      }

      return ok(logs);
    } catch (err: any) {
      return fail(err?.message || 'Gagal memuat log audit platform');
    }
  }
}

export const platformAuditService = new PlatformAuditService();
