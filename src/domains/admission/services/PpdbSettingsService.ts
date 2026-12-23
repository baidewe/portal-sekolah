import { doc, getDoc, setDoc } from 'firebase/firestore';
import { db } from '../../../lib/firebase';
import { Result, ok, fail } from '../../../foundation/core/Result';
import { PpdbTenantSettings } from '../ppdbUtils';

class PpdbSettingsService {
  async getByTenant(tenantId: string): Promise<Result<PpdbTenantSettings | null>> {
    if (!tenantId) return fail('Identitas sekolah tidak valid.');
    try {
      const snap = await getDoc(doc(db, 'ppdb_settings', tenantId));
      if (!snap.exists()) return ok(null);
      return ok({ id: snap.id, ...(snap.data() as PpdbTenantSettings), tenantId });
    } catch (err: any) {
      return fail(err?.message || 'Gagal memuat pengaturan PPDB.');
    }
  }

  async saveForTenant(
    tenantId: string,
    payload: Omit<PpdbTenantSettings, 'id' | 'tenantId' | 'updatedAt'>,
    actorId?: string
  ): Promise<Result<PpdbTenantSettings>> {
    if (!tenantId) return fail('Identitas sekolah tidak valid.');
    try {
      const now = Date.now();
      const validityRaw = payload.defaultVoucherValidityDays;
      const cleanValidity =
        typeof validityRaw === 'number' && Number.isFinite(validityRaw) && validityRaw > 0
          ? Math.min(365, Math.round(validityRaw))
          : null;

      const docData: PpdbTenantSettings = {
        id: tenantId,
        tenantId,
        committeeWaPhone: String(payload.committeeWaPhone || '').trim(),
        committeeName: String(payload.committeeName || '').trim(),
        defaultVoucherTitle: String(payload.defaultVoucherTitle || '').trim(),
        defaultAcceptanceMessage: String(payload.defaultAcceptanceMessage || '').trim(),
        defaultVoucherValidityDays: cleanValidity,
        updatedAt: now,
        updatedBy: actorId || '',
      };

      await setDoc(doc(db, 'ppdb_settings', tenantId), docData, { merge: true });
      return ok(docData);
    } catch (err: any) {
      return fail(err?.message || 'Gagal menyimpan pengaturan PPDB.');
    }
  }
}

export const ppdbSettingsService = new PpdbSettingsService();
