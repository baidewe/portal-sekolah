import { Result, ok, fail } from '../../../foundation/core/Result';
import { applicantService } from './ApplicantService';

export interface BulkConvertResult {
  convertedCount: number;
  skippedCount: number;
  failedCount: number;
  studentUid?: string;
  results: Array<{
    applicantId: string;
    fullName?: string;
    ok: boolean;
    studentUid?: string;
    skipped?: boolean;
    error?: string;
  }>;
}

class AdmissionConversionService {
  async confirmReRegistration(tenantId: string, applicantId: string): Promise<Result<void>> {
    try {
      const resp = await fetch('/api/ppdb/confirm-reregistration', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ tenantId, applicantId }),
      });
      const json = await resp.json().catch(() => null);
      if (!resp.ok || !json?.success) {
        return fail(json?.error || 'Gagal mengonfirmasi daftar ulang.');
      }
      return ok(undefined);
    } catch (err: any) {
      return fail(err?.message || 'Gagal menghubungi server untuk konfirmasi daftar ulang.');
    }
  }

  async convertApplicantToStudent(
    applicantId: string,
    _actorId: string,
    options?: { tenantId?: string; className?: string; autoCompleteReRegistration?: boolean }
  ): Promise<Result<string>> {
    let tenantId = String(options?.tenantId || '').trim();
    if (!tenantId) {
      const appRes = await applicantService.getById(applicantId);
      tenantId = String(appRes?.tenantId || '').trim();
    }
    if (!tenantId) {
      return fail('Identitas sekolah (tenantId) tidak ditemukan untuk pendaftar ini.');
    }

    const bulkRes = await this.convertApplicantsToStudents(tenantId, [applicantId], {
      className: options?.className,
      autoCompleteReRegistration: options?.autoCompleteReRegistration,
    });
    if (bulkRes.isFailure) return fail(bulkRes.getError()!);
    const val = bulkRes.getValue()!;
    return ok(val.studentUid || val.results[0]?.studentUid || applicantId);
  }

  async convertApplicantsToStudents(
    tenantId: string,
    applicantIds: string[],
    options?: { className?: string; autoCompleteReRegistration?: boolean }
  ): Promise<Result<BulkConvertResult>> {
    try {
      const resp = await fetch('/api/ppdb/convert-to-student', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          tenantId,
          applicantIds,
          className: options?.className || '',
          autoCompleteReRegistration: Boolean(options?.autoCompleteReRegistration),
        }),
      });
      const json = await resp.json().catch(() => null);
      if (!resp.ok || !json?.success) {
        return fail(json?.error || 'Gagal mengonversi pendaftar menjadi siswa.');
      }
      return ok({
        convertedCount: Number(json.convertedCount || 0),
        skippedCount: Number(json.skippedCount || 0),
        failedCount: Number(json.failedCount || 0),
        studentUid: json.studentUid,
        results: Array.isArray(json.results) ? json.results : [],
      });
    } catch (err: any) {
      return fail(err?.message || 'Gagal menghubungi server untuk konversi siswa.');
    }
  }

  async withdrawApplicant(params: {
    tenantId: string;
    applicantId: string;
    reason: string;
    studentDataAction: 'delete' | 'deactivate';
  }): Promise<Result<{ studentAction: string; voidedVoucher: boolean }>> {
    try {
      const resp = await fetch('/api/ppdb/withdraw', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(params),
      });
      const json = await resp.json().catch(() => null);
      if (!resp.ok || !json?.success) {
        return fail(json?.error || 'Gagal memproses pembatalan / pengunduran diri.');
      }
      return ok({
        studentAction: String(json.studentAction || 'none'),
        voidedVoucher: Boolean(json.voidedVoucher),
      });
    } catch (err: any) {
      return fail(err?.message || 'Gagal menghubungi server untuk pembatalan pendaftar.');
    }
  }

  async deleteApplicant(tenantId: string, applicantId: string): Promise<Result<void>> {
    try {
      const resp = await fetch('/api/ppdb/delete-applicant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ tenantId, applicantId }),
      });
      const json = await resp.json().catch(() => null);
      if (!resp.ok || !json?.success) {
        return fail(json?.error || 'Gagal menghapus data pendaftar.');
      }
      return ok(undefined);
    } catch (err: any) {
      return fail(err?.message || 'Gagal menghubungi server untuk penghapusan pendaftar.');
    }
  }
}

export const admissionConversionService = new AdmissionConversionService();
