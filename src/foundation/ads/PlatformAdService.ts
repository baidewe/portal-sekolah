import { collection, deleteDoc, doc, getDoc, getDocs, setDoc, updateDoc } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { Result, ok, fail } from '../core/Result';
import { virtualDatabase } from '../sandbox/VirtualDatabase';
import { platformAuditService } from '../audit/PlatformAuditService';
import {
  AdCampaign,
  AdCampaignStatus,
  AdInquiry,
  AdInquiryStatus,
  AdMatchContext,
  AdTargetLevel,
  AdTargetRole,
} from './types';

function normalizeRoleForAds(role?: string | null): AdTargetRole {
  if (!role) return 'public';
  const r = role.toLowerCase();
  if (r === 'student') return 'student';
  if (r === 'parent') return 'parent';
  if (r === 'teacher') return 'teacher';
  if (r === 'public' || r === 'applicant') return 'public';
  return 'admin';
}

function detectAudienceLevels(className?: string | null, schoolName?: string | null): Set<AdTargetLevel> {
  const levels = new Set<AdTargetLevel>();
  const cls = (className || '').toUpperCase().trim();
  const school = (schoolName || '').toUpperCase().trim();

  if (/\bXII\b|^12\b|^XII[-_\s]?/.test(cls)) levels.add('KELAS_XII');
  else if (/\bXI\b|^11\b|^XI[-_\s]?/.test(cls)) levels.add('KELAS_XI');
  else if (/\bX\b|^10\b|^X[-_\s]?/.test(cls)) levels.add('KELAS_X');

  if (/\bSMK\b/.test(school)) levels.add('SMK');
  else if (/\bSMA\b|\bSMAS\b|\bSMAN\b|\bMA\b|\bMAN\b/.test(school)) levels.add('SMA');
  else if (/\bSMP\b|\bSMPN\b|\bMTS\b/.test(school)) levels.add('SMP');
  else if (/\bSD\b|\bSDN\b|\bMI\b|\bMIN\b/.test(school)) levels.add('SD');

  return levels;
}

class PlatformAdService {
  private campaignsCol = 'platform_ad_campaigns';
  private inquiriesCol = 'platform_ad_inquiries';
  private activeCache: { fetchedAt: number; data: AdCampaign[] } | null = null;

  private invalidateCache() {
    this.activeCache = null;
  }

  async getAllCampaigns(): Promise<Result<AdCampaign[]>> {
    try {
      let list: AdCampaign[] = [];
      if (virtualDatabase.isActive()) {
        list = (await virtualDatabase.getDocs(this.campaignsCol)) as AdCampaign[];
      } else {
        const snap = await getDocs(collection(db, this.campaignsCol));
        list = snap.docs.map((d) => ({ id: d.id, ...d.data() } as AdCampaign));
      }
      list.sort((a, b) => (b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0));
      return ok(list);
    } catch (err: any) {
      return fail(err?.message || 'Gagal memuat kampanye iklan');
    }
  }

  /**
   * Cached active campaigns fetch for fast, lightweight slot rendering across school portals.
   */
  private async getActiveCampaignsCached(): Promise<AdCampaign[]> {
    const now = Date.now();
    if (this.activeCache && now - this.activeCache.fetchedAt < 60_000) {
      return this.activeCache.data;
    }
    const res = await this.getAllCampaigns();
    if (res.isFailure) return [];
    const active = res.getValue().filter((c) => c.status === 'ACTIVE');
    this.activeCache = { fetchedAt: now, data: active };
    return active;
  }

  /**
   * Resolves the best matching curated sponsor campaign for a given placement slot and user/school context.
   */
  async resolveMatchingCampaign(context: AdMatchContext): Promise<AdCampaign | null> {
    if (context.adExempt) return null;

    const active = await this.getActiveCampaignsCached();
    if (active.length === 0) return null;

    const now = Date.now();
    const userRole = normalizeRoleForAds(context.role);
    const detectedLevels = detectAudienceLevels(context.className, context.schoolName);
    const regionHaystack = `${context.schoolAddress || ''} ${context.schoolName || ''}`.toLowerCase();

    const matching = active.filter((c) => {
      if (!Array.isArray(c.slots) || !c.slots.includes(context.slot)) return false;
      if (c.startDate && now < c.startDate) return false;
      if (c.endDate && now > c.endDate) return false;

      // Role check
      const roles: AdTargetRole[] =
        Array.isArray(c.targetRoles) && c.targetRoles.length > 0 ? c.targetRoles : ['ALL'];
      if (!roles.includes('ALL') && !roles.includes(userRole)) return false;

      // Level / Grade check
      const levels: AdTargetLevel[] =
        Array.isArray(c.targetLevels) && c.targetLevels.length > 0 ? c.targetLevels : ['ALL'];
      if (!levels.includes('ALL')) {
        const hasMatch = levels.some((lvl) => detectedLevels.has(lvl));
        if (!hasMatch) return false;
      }

      // Region check
      const regions = Array.isArray(c.targetRegions)
        ? c.targetRegions.map((r) => r.trim().toLowerCase()).filter(Boolean)
        : [];
      if (regions.length > 0) {
        const regionMatched = regions.some((kw) => regionHaystack.includes(kw));
        if (!regionMatched) return false;
      }

      return true;
    });

    if (matching.length === 0) return null;
    if (matching.length === 1) return matching[0];

    // Weighted random selection by campaign priority (1-10) for fair sponsor rotation
    const totalWeight = matching.reduce((sum, c) => sum + Math.max(1, Number(c.priority) || 1), 0);
    let pick = Math.random() * totalWeight;
    for (const c of matching) {
      pick -= Math.max(1, Number(c.priority) || 1);
      if (pick <= 0) return c;
    }
    return matching[0];
  }

  async saveCampaign(
    input: Omit<AdCampaign, 'id' | 'impressions' | 'clicks' | 'createdAt' | 'updatedAt'> & { id?: string }
  ): Promise<Result<AdCampaign>> {
    try {
      const now = Date.now();
      const isEdit = Boolean(input.id);
      const id = input.id || `ad_${now}_${Math.random().toString(36).slice(2, 6)}`;

      let existing: AdCampaign | null = null;
      if (isEdit) {
        if (virtualDatabase.isActive()) {
          existing = (await virtualDatabase.getDoc(this.campaignsCol, id)) as AdCampaign | null;
        } else {
          const snap = await getDoc(doc(db, this.campaignsCol, id));
          if (snap.exists()) existing = { id: snap.id, ...snap.data() } as AdCampaign;
        }
      }

      const payload: AdCampaign = {
        id,
        sponsorName: input.sponsorName.trim(),
        category: input.category,
        headline: input.headline.trim(),
        description: input.description.trim(),
        imageUrl: input.imageUrl?.trim() || undefined,
        ctaText: input.ctaText.trim() || 'Pelajari Selengkapnya',
        targetUrl: input.targetUrl.trim(),
        slots: input.slots.length > 0 ? input.slots : ['DASHBOARD_BANNER'],
        targetRoles: input.targetRoles.length > 0 ? input.targetRoles : ['ALL'],
        targetLevels: input.targetLevels.length > 0 ? input.targetLevels : ['ALL'],
        targetRegions: input.targetRegions.map((r) => r.trim()).filter(Boolean),
        startDate: input.startDate || undefined,
        endDate: input.endDate || undefined,
        priority: Math.min(10, Math.max(1, Number(input.priority) || 5)),
        status: input.status || 'DRAFT',
        impressions: existing?.impressions || 0,
        clicks: existing?.clicks || 0,
        createdAt: existing?.createdAt || now,
        updatedAt: now,
      };

      const clean = JSON.parse(JSON.stringify(payload));
      if (virtualDatabase.isActive()) {
        await virtualDatabase.setDoc(this.campaignsCol, id, clean);
      } else {
        await setDoc(doc(db, this.campaignsCol, id), clean);
      }

      this.invalidateCache();
      await platformAuditService.log({
        category: 'ADS',
        action: isEdit ? 'AD_CAMPAIGN_UPDATED' : 'AD_CAMPAIGN_CREATED',
        summary: `${isEdit ? 'Memperbarui' : 'Membuat'} kampanye sponsor "${payload.sponsorName}" — ${payload.headline} (${payload.status})`,
        severity: 'INFO',
        targetId: id,
        targetLabel: payload.sponsorName,
        metadata: { category: payload.category, status: payload.status, slots: payload.slots },
      });

      return ok(payload);
    } catch (err: any) {
      return fail(err?.message || 'Gagal menyimpan kampanye iklan');
    }
  }

  async updateCampaignStatus(id: string, status: AdCampaignStatus): Promise<Result<void>> {
    try {
      const now = Date.now();
      if (virtualDatabase.isActive()) {
        await virtualDatabase.updateDoc(this.campaignsCol, id, { status, updatedAt: now });
      } else {
        await updateDoc(doc(db, this.campaignsCol, id), { status, updatedAt: now });
      }
      this.invalidateCache();
      await platformAuditService.log({
        category: 'ADS',
        action: 'AD_CAMPAIGN_STATUS_UPDATED',
        summary: `Mengubah status kampanye iklan "${id}" menjadi ${status}`,
        severity: 'INFO',
        targetId: id,
        metadata: { status },
      });
      return ok(undefined);
    } catch (err: any) {
      return fail(err?.message || 'Gagal mengubah status kampanye');
    }
  }

  async deleteCampaign(id: string, sponsorName?: string): Promise<Result<void>> {
    try {
      if (virtualDatabase.isActive()) {
        await virtualDatabase.deleteDoc(this.campaignsCol, id);
      } else {
        await deleteDoc(doc(db, this.campaignsCol, id));
      }
      this.invalidateCache();
      await platformAuditService.log({
        category: 'ADS',
        action: 'AD_CAMPAIGN_DELETED',
        summary: `Menghapus kampanye iklan "${sponsorName || id}"`,
        severity: 'WARNING',
        targetId: id,
        targetLabel: sponsorName || id,
      });
      return ok(undefined);
    } catch (err: any) {
      return fail(err?.message || 'Gagal menghapus kampanye');
    }
  }

  /**
   * Session-deduplicated impression tracking (counts at most once per campaign+slot per browser session).
   */
  async recordImpression(campaignId: string, slot: string): Promise<void> {
    try {
      const key = `eduos_ad_imp_${campaignId}_${slot}`;
      if (typeof sessionStorage !== 'undefined') {
        if (sessionStorage.getItem(key)) return;
        sessionStorage.setItem(key, '1');
      }
      if (virtualDatabase.isActive()) return;

      const ref = doc(db, this.campaignsCol, campaignId);
      const snap = await getDoc(ref);
      if (!snap.exists()) return;
      const current = Number(snap.data().impressions) || 0;
      await updateDoc(ref, { impressions: current + 1 });
    } catch {
      // Never disrupt UX for analytics errors
    }
  }

  async recordClick(campaignId: string): Promise<void> {
    try {
      if (virtualDatabase.isActive()) return;
      const ref = doc(db, this.campaignsCol, campaignId);
      const snap = await getDoc(ref);
      if (!snap.exists()) return;
      const current = Number(snap.data().clicks) || 0;
      await updateDoc(ref, { clicks: current + 1 });
    } catch {
      // Never disrupt UX
    }
  }

  // --- Sponsor / Advertiser Inquiries ---

  async submitAdInquiry(
    input: Omit<AdInquiry, 'id' | 'status' | 'createdAt' | 'updatedAt'>
  ): Promise<Result<AdInquiry>> {
    try {
      const now = Date.now();
      const id = `adinq_${now}_${Math.random().toString(36).slice(2, 6)}`;
      const record: AdInquiry = {
        id,
        organizationName: input.organizationName.trim(),
        contactName: input.contactName.trim(),
        email: input.email.trim(),
        phone: input.phone.trim(),
        category: input.category,
        targetAudience: input.targetAudience.trim(),
        notes: input.notes.trim(),
        status: 'NEW',
        createdAt: now,
        updatedAt: now,
      };
      const clean = JSON.parse(JSON.stringify(record));
      if (virtualDatabase.isActive()) {
        await virtualDatabase.setDoc(this.inquiriesCol, id, clean);
      } else {
        await setDoc(doc(db, this.inquiriesCol, id), clean);
      }
      return ok(record);
    } catch (err: any) {
      return fail(err?.message || 'Gagal mengirim pengajuan sponsor');
    }
  }

  async getAllInquiries(): Promise<Result<AdInquiry[]>> {
    try {
      let list: AdInquiry[] = [];
      if (virtualDatabase.isActive()) {
        list = (await virtualDatabase.getDocs(this.inquiriesCol)) as AdInquiry[];
      } else {
        const snap = await getDocs(collection(db, this.inquiriesCol));
        list = snap.docs.map((d) => ({ id: d.id, ...d.data() } as AdInquiry));
      }
      list.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
      return ok(list);
    } catch (err: any) {
      return fail(err?.message || 'Gagal memuat pengajuan sponsor');
    }
  }

  async updateInquiryStatus(id: string, status: AdInquiryStatus): Promise<Result<void>> {
    try {
      const now = Date.now();
      if (virtualDatabase.isActive()) {
        await virtualDatabase.updateDoc(this.inquiriesCol, id, { status, updatedAt: now });
      } else {
        await updateDoc(doc(db, this.inquiriesCol, id), { status, updatedAt: now });
      }
      await platformAuditService.log({
        category: 'ADS',
        action: 'AD_INQUIRY_STATUS_UPDATED',
        summary: `Mengubah status pengajuan mitra iklan "${id}" menjadi ${status}`,
        severity: 'INFO',
        targetId: id,
        metadata: { status },
      });
      return ok(undefined);
    } catch (err: any) {
      return fail(err?.message || 'Gagal memperbarui status pengajuan');
    }
  }
}

export const platformAdService = new PlatformAdService();
