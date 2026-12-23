import { getAllUserPermissions } from '../../../lib/rbac';
import { usersService } from '../../academic/services';
import { applicantService } from './ApplicantService';
import { admissionWaveService } from './AdmissionWaveService';
import { admissionAuditService } from './AdmissionAuditService';
import { Result, ok, fail } from '../../../foundation/core/Result';
import { ErrorCodes } from '../../../foundation/shared/ErrorCatalog';
import { ApplicantStatus, Applicant } from '../entities/Applicant';
import { SelectApplicantDTO } from '../dto';
import { generatePpdbVoucherCode } from '../ppdbUtils';
import { virtualDatabase } from '../../../foundation/sandbox/VirtualDatabase';

export interface AcceptanceBenefitOptions {
  acceptanceMessage?: string;
  issueVoucher?: boolean;
  voucherTitle?: string;
  voucherValidityDays?: number | null;
}

export function buildAcceptanceBenefitPatch(input: {
  status: ApplicantStatus;
  academicYear?: string;
  acceptanceMessage?: string;
  issueVoucher?: boolean;
  voucherTitle?: string;
  voucherValidityDays?: number | null;
  existingVoucherCode?: string;
  existingVoucherExpiresAt?: number | null;
  now?: number;
}): {
  acceptanceMessage?: string;
  voucherCode?: string;
  voucherTitle?: string;
  voucherExpiresAt?: number | null;
} {
  if (input.status !== ApplicantStatus.SELECTED) {
    return {};
  }

  const cleanMsg = String(input.acceptanceMessage || '').trim();
  const cleanTitle = String(input.voucherTitle || '').trim();
  const patch: {
    acceptanceMessage?: string;
    voucherCode?: string;
    voucherTitle?: string;
    voucherExpiresAt?: number | null;
  } = {};

  if (cleanMsg) {
    patch.acceptanceMessage = cleanMsg;
  }

  if (input.issueVoucher) {
    const now = input.now ?? Date.now();
    patch.voucherCode = input.existingVoucherCode?.trim() || generatePpdbVoucherCode(input.academicYear);
    if (cleanTitle) {
      patch.voucherTitle = cleanTitle;
    }
    if (input.existingVoucherCode?.trim() && input.existingVoucherExpiresAt) {
      patch.voucherExpiresAt = input.existingVoucherExpiresAt;
    } else if (
      typeof input.voucherValidityDays === 'number' &&
      Number.isFinite(input.voucherValidityDays) &&
      input.voucherValidityDays > 0
    ) {
      patch.voucherExpiresAt = now + Math.round(input.voucherValidityDays) * 24 * 60 * 60 * 1000;
    } else {
      patch.voucherExpiresAt = null;
    }
  }

  return patch;
}

export function buildVoucherRedemptionPatch(input: {
  voucherCode?: string | null;
  voucherRedeemedAt?: number | null;
  voucherExpiresAt?: number | null;
  actorName: string;
  now?: number;
}): { ok: boolean; error?: string; patch?: { voucherRedeemedAt: number; voucherRedeemedBy: string } } {
  if (!String(input.voucherCode || '').trim()) {
    return { ok: false, error: 'Pendaftar ini tidak memiliki kupon manfaat aktif.' };
  }
  if (input.voucherRedeemedAt) {
    return { ok: false, error: 'Kupon manfaat ini sudah pernah diambil sebelumnya.' };
  }
  const now = input.now ?? Date.now();
  if (input.voucherExpiresAt && now > input.voucherExpiresAt) {
    return { ok: false, error: 'Kupon manfaat sudah melewati masa berlaku (kedaluwarsa).' };
  }
  return {
    ok: true,
    patch: {
      voucherRedeemedAt: now,
      voucherRedeemedBy: String(input.actorName || 'Petugas TU').trim(),
    },
  };
}

class AdmissionSelectionService {
  async manuallySelectApplicant(
    applicantId: string,
    actorId: string,
    status: ApplicantStatus.SELECTED | ApplicantStatus.NOT_SELECTED | ApplicantStatus.WAITLISTED,
    notes?: string,
    overrideQuota: boolean = false,
    acceptanceOptions?: AcceptanceBenefitOptions
  ): Promise<Result<void>> {
    // 1. Authorization Validation
    const permissions = await getAllUserPermissions(actorId);
    if (!permissions.includes('admission:select') && actorId !== 'super_admin') {
      const adminUserRes = await usersService.getByIdResult(actorId);
      const role = adminUserRes.isSuccess ? adminUserRes.getValue()?.role : null;
      if (!['super_admin', 'admin', 'tu', 'admission_staff', 'platform_admin'].includes(String(role || ''))) {
         return fail('Akses ditolak: Anda tidak memiliki izin untuk melakukan seleksi.');
      }
    }

    // 1b. Get Applicant
    const appRes = await applicantService.getById(applicantId);
    if (!appRes) return fail(ErrorCodes.NOT_FOUND);
    if (
      ![
        ApplicantStatus.VERIFIED,
        ApplicantStatus.WAITLISTED,
        ApplicantStatus.SELECTED,
        ApplicantStatus.NOT_SELECTED,
      ].includes(appRes.status)
    ) {
       return fail('Hanya pendaftar yang sudah diverifikasi yang dapat diseleksi.');
    }

    // 2. Check Quota if Selected (skip blocking if waveId is DEFAULT/missing for direct public registrations)
    if (status === ApplicantStatus.SELECTED && !overrideQuota && appRes.waveId && appRes.waveId !== 'DEFAULT') {
      const waveRes = await admissionWaveService.getById(appRes.waveId);
      if (waveRes && waveRes.quota > 0) {
        const waveApplicantsRes = await applicantService.getByFieldResult('waveId', appRes.waveId);
        if (waveApplicantsRes.isFailure) return fail(waveApplicantsRes.getError()!);
        const selectedCount = waveApplicantsRes
          .getValue()!
          .filter((a) => a.status === ApplicantStatus.SELECTED && a.id !== applicantId).length;
        
        if (selectedCount >= waveRes.quota) {
          return fail('Kuota gelombang sudah penuh. Gunakan override quota jika diperlukan.');
        }
      }
    }

    // 3. Build optional acceptance message & 1-per-student voucher patch
    const benefitPatch = buildAcceptanceBenefitPatch({
      status,
      academicYear: appRes.academicYear,
      acceptanceMessage: acceptanceOptions?.acceptanceMessage,
      issueVoucher: acceptanceOptions?.issueVoucher,
      voucherTitle: acceptanceOptions?.voucherTitle,
      voucherValidityDays: acceptanceOptions?.voucherValidityDays,
      existingVoucherCode: appRes.voucherCode,
      existingVoucherExpiresAt: appRes.voucherExpiresAt,
    });

    const dto: SelectApplicantDTO = {
      status,
      selectedBy: actorId,
      adminNotes: notes || appRes.adminNotes,
      internalNotes: notes,
      ...benefitPatch,
    };
    
    const updateRes = await applicantService.selectApplicant(applicantId, dto);
    if (updateRes.isFailure) return fail(updateRes.getError()!);

    // 4. Audit Trail
    const actionName =
      status === ApplicantStatus.SELECTED
        ? 'SELECTED'
        : status === ApplicantStatus.WAITLISTED
          ? 'WAITLISTED'
          : 'NOT_SELECTED';
    let auditReason = notes || '';
    if (benefitPatch.voucherCode) {
      auditReason = `${auditReason ? `${auditReason} | ` : ''}Kupon diterbitkan: ${benefitPatch.voucherCode}`;
    }
    if (overrideQuota) auditReason = '[OVERRIDE QUOTA] ' + auditReason;
    
    await admissionAuditService.log(applicantId, actionName, actorId, auditReason);

    return ok(undefined);
  }

  async redeemAcceptanceVoucher(
    applicantId: string,
    actorId: string,
    actorName: string,
    tenantId?: string
  ): Promise<Result<{ voucherRedeemedAt: number; voucherRedeemedBy: string }>> {
    // In Live MySQL mode, delegate to atomic server-side transaction (SELECT ... FOR UPDATE)
    if (!virtualDatabase.isActive() && typeof fetch === 'function') {
      const appRes = await applicantService.getById(applicantId);
      const resolvedTenantId = tenantId || appRes?.tenantId || '';
      if (!resolvedTenantId) return fail('Identitas sekolah tidak ditemukan.');
      try {
        const resp = await fetch('/api/ppdb/redeem-voucher', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({ tenantId: resolvedTenantId, applicantId, actorName }),
        });
        const json = await resp.json().catch(() => null);
        if (!resp.ok || !json?.success) {
          return fail(json?.error || 'Gagal menandai pengambilan kupon.');
        }
        return ok({
          voucherRedeemedAt: json.voucherRedeemedAt,
          voucherRedeemedBy: json.voucherRedeemedBy,
        });
      } catch (err: any) {
        return fail(err?.message || 'Gagal menghubungi server untuk pengambilan kupon.');
      }
    }

    // Virtual Sandbox mode fallback
    const appRes = await applicantService.getById(applicantId);
    if (!appRes) return fail(ErrorCodes.NOT_FOUND);

    const check = buildVoucherRedemptionPatch({
      voucherCode: appRes.voucherCode,
      voucherRedeemedAt: appRes.voucherRedeemedAt,
      voucherExpiresAt: appRes.voucherExpiresAt,
      actorName,
    });
    if (!check.ok || !check.patch) {
      return fail(check.error || 'Gagal menandai pengambilan kupon.');
    }

    const updateRes = await applicantService.updateResult(applicantId, {
      ...check.patch,
      updatedAt: Date.now(),
    });
    if (updateRes.isFailure) return fail(updateRes.getError()!);

    await admissionAuditService.log(
      applicantId,
      'VOUCHER_REDEEMED',
      actorId,
      `Kupon ${appRes.voucherCode} (${appRes.voucherTitle || 'Manfaat Penerimaan'}) diserahkan oleh ${check.patch.voucherRedeemedBy}.`
    );

    return ok(check.patch);
  }

  async runRuleBasedSelection(waveId: string, actorId: string): Promise<Result<void>> {
    // 1. Authorization Validation
    const permissions = await getAllUserPermissions(actorId);
    if (!permissions.includes('admission:select') && actorId !== 'super_admin') {
      const adminUserRes = await usersService.getByIdResult(actorId);
      if (adminUserRes.isFailure || adminUserRes.getValue()?.role !== 'super_admin') {
         return fail('Akses ditolak: Anda tidak memiliki izin untuk menjalankan engine seleksi.');
      }
    }

    const waveRes = await admissionWaveService.getById(waveId);
    if (!waveRes) return fail(ErrorCodes.NOT_FOUND);
    
    if (!waveRes.selectionConfig || waveRes.selectionConfig.method !== 'RULE_BASED') {
      return fail('Gelombang ini tidak menggunakan metode seleksi RULE_BASED');
    }

    const quota = waveRes.quota;

    // Get all VERIFIED applicants for this wave
    const waveApplicantsRes = await applicantService.getByFieldResult('waveId', waveId);
    if (waveApplicantsRes.isFailure) return fail(waveApplicantsRes.getError()!);
    const verifiedApplicants = waveApplicantsRes.getValue()!.filter(a => a.status === ApplicantStatus.VERIFIED);

    // In a real scenario, evaluate minimumCriteria and sort by priorityCriteria.
    // For now, we just sort them by created date as a fallback priority.
    const sorted = [...verifiedApplicants].sort((a, b) => a.createdAt - b.createdAt);

    let selectedCount = 0;
    
    for (const applicant of sorted) {
      let finalStatus = ApplicantStatus.NOT_SELECTED;
      
      if (selectedCount < quota) {
         finalStatus = ApplicantStatus.SELECTED;
         selectedCount++;
      } else {
         finalStatus = ApplicantStatus.WAITLISTED; // Waitlist if quota full
      }

      const dto: SelectApplicantDTO = {
        status: finalStatus as any, // bypassing strict type if WAITLISTED is not in SelectApplicantDTO
        selectedBy: actorId,
        internalNotes: 'Auto-selection by RULE_BASED engine'
      };

      // update manually to support WAITLISTED if not in DTO
      await applicantService.updateResult(applicant.id!, {
         status: finalStatus,
         selectedBy: actorId,
         internalNotes: 'Auto-selection by RULE_BASED engine',
         updatedAt: Date.now()
      });
      
      const actionName = finalStatus === ApplicantStatus.SELECTED ? 'SELECTED' : (finalStatus === ApplicantStatus.WAITLISTED ? 'WAITLISTED' : 'NOT_SELECTED');
      await admissionAuditService.log(applicant.id!, actionName, actorId, 'Auto-selected');
    }

    return ok(undefined);
  }
}

export const admissionSelectionService = new AdmissionSelectionService();
