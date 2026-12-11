import { collection, doc, getDoc, getDocs, setDoc, updateDoc } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { Result, ok, fail } from '../core/Result';
import { ALL_MODULE_IDS } from '../modules/moduleRegistry';
import { platformAuditService } from '../audit/PlatformAuditService';
import { virtualDatabase } from '../sandbox/VirtualDatabase';

export const DEFAULT_ADMIN_WA_DISPLAY = '08124990255';

export type RegistrationStatus = 'PENDING' | 'CODE_SENT' | 'ACTIVATED' | 'REJECTED';
export type ServerSharingStatus = 'PENDING' | 'DISCUSSED' | 'CONTRIBUTED' | 'EXEMPT';

export interface SchoolRegistrationRequest {
  id: string;
  schoolName: string;
  schoolLevel: string;
  region: string;
  tenantId: string; // Subdomain / URL slug (e.g. 'binabangsa')
  picName: string;
  picWa: string;
  email: string;
  plan: 'free';
  status: RegistrationStatus;
  activationCode?: string;
  activationCodeExpiresAt?: number;
  activationCodeSentAt?: number;
  activatedAt?: number;
  provisionedTenantId?: string;
  serverSharingStatus?: ServerSharingStatus;
  adminNotes?: string;
  createdAt: number;
  updatedAt?: number;
}

export interface SubmitRegistrationInput {
  schoolName: string;
  schoolLevel: string;
  region: string;
  tenantId: string;
  picName: string;
  picWa: string;
  email: string;
}

export interface ActivationSuccessResult {
  tenantId: string;
  schoolName: string;
  loginUrl: string;
  websiteUrl: string;
}

export function normalizeWaToIntl(raw: string): string {
  const digits = (raw || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('0')) return `62${digits.slice(1)}`;
  if (digits.startsWith('62')) return digits;
  if (digits.startsWith('8')) return `62${digits}`;
  return digits;
}

export function sanitizeTenantSlug(raw: string): string {
  return (raw || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

function generateCodeSegment(len = 4): string {
  // Omit confusing characters (0, O, 1, I, L)
  const chars = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
  let out = '';
  for (let i = 0; i < len; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

class SchoolRegistrationService {
  private requestsCol = 'subscription_requests';
  private settingsCol = 'platform_settings';
  private settingsDocId = 'registration_config';

  async getAdminWhatsApp(): Promise<string> {
    try {
      if (virtualDatabase.isActive()) {
        const cfg = await virtualDatabase.getDoc(this.settingsCol, this.settingsDocId);
        return cfg?.adminWa || DEFAULT_ADMIN_WA_DISPLAY;
      }
      const snap = await getDoc(doc(db, this.settingsCol, this.settingsDocId));
      if (snap.exists() && snap.data().adminWa) {
        return String(snap.data().adminWa);
      }
    } catch {
      // fallback
    }
    return DEFAULT_ADMIN_WA_DISPLAY;
  }

  async saveAdminWhatsApp(adminWa: string): Promise<Result<void>> {
    try {
      const clean = adminWa.trim();
      if (normalizeWaToIntl(clean).length < 10) {
        return fail('Nomor WhatsApp Admin tidak valid (minimal 10 digit).');
      }
      const payload = { adminWa: clean, updatedAt: Date.now() };
      if (virtualDatabase.isActive()) {
        await virtualDatabase.setDoc(this.settingsCol, this.settingsDocId, payload);
      } else {
        await setDoc(doc(db, this.settingsCol, this.settingsDocId), payload, { merge: true });
      }
      await platformAuditService.log({
        category: 'SUBSCRIPTION',
        action: 'ADMIN_WA_UPDATED',
        summary: `Memperbarui nomor WhatsApp Admin Pendaftaran EduOS menjadi ${clean}`,
        severity: 'INFO',
        metadata: { adminWa: clean },
      });
      return ok(undefined);
    } catch (err: any) {
      return fail(err?.message || 'Gagal menyimpan nomor WhatsApp Admin');
    }
  }

  async submitRegistration(input: SubmitRegistrationInput): Promise<Result<SchoolRegistrationRequest>> {
    try {
      const slug = sanitizeTenantSlug(input.tenantId);
      if (slug.length < 3) {
        return fail('Kode URL sekolah minimal 3 karakter (huruf kecil, angka, atau tanda hubung).');
      }
      const waIntl = normalizeWaToIntl(input.picWa);
      if (waIntl.length < 10) {
        return fail('Masukkan nomor WhatsApp aktif yang valid (contoh: 0812xxxxxxxx).');
      }
      const emailLower = input.email.trim().toLowerCase();
      if (!emailLower.includes('@')) {
        return fail('Masukkan alamat email Google Admin Sekolah yang valid.');
      }

      // Check collision against existing tenants
      if (!virtualDatabase.isActive()) {
        const existingTenant = await getDoc(doc(db, 'tenants', slug));
        if (existingTenant.exists()) {
          return fail(`Kode URL "/s/${slug}" sudah digunakan sekolah lain. Silakan pilih kode URL lain.`);
        }
        const profilesSnap = await getDocs(collection(db, 'tenant_public_profiles'));
        const usedSubdomain = profilesSnap.docs.some(
          (d) => (d.data()?.domainMappings?.subdomain || '').toLowerCase() === slug
        );
        if (usedSubdomain) {
          return fail(`Kode URL "/s/${slug}" sudah terdaftar. Silakan gunakan kode URL lain.`);
        }
      }

      const now = Date.now();
      const id = `reg_${now}_${Math.random().toString(36).slice(2, 6)}`;
      const record: SchoolRegistrationRequest = {
        id,
        schoolName: input.schoolName.trim(),
        schoolLevel: input.schoolLevel || 'SMA',
        region: input.region.trim(),
        tenantId: slug,
        picName: input.picName.trim(),
        picWa: input.picWa.trim(),
        email: emailLower,
        plan: 'free',
        status: 'PENDING',
        serverSharingStatus: 'PENDING',
        createdAt: now,
        updatedAt: now,
      };

      const clean = JSON.parse(JSON.stringify(record));
      if (virtualDatabase.isActive()) {
        await virtualDatabase.setDoc(this.requestsCol, id, clean);
      } else {
        await setDoc(doc(db, this.requestsCol, id), clean);
      }

      return ok(record);
    } catch (err: any) {
      return fail(err?.message || 'Gagal mengirim pendaftaran sekolah');
    }
  }

  async getAllRegistrations(): Promise<Result<SchoolRegistrationRequest[]>> {
    try {
      let list: SchoolRegistrationRequest[] = [];
      if (virtualDatabase.isActive()) {
        list = (await virtualDatabase.getDocs(this.requestsCol)) as SchoolRegistrationRequest[];
      } else {
        const snap = await getDocs(collection(db, this.requestsCol));
        list = snap.docs.map((d) => {
          const data = d.data() as any;
          return {
            id: d.id,
            schoolName: data.schoolName || '-',
            schoolLevel: data.schoolLevel || 'SMA',
            region: data.region || '-',
            tenantId: data.tenantId || '',
            picName: data.picName || '-',
            picWa: data.picWa || '',
            email: data.email || '',
            plan: 'free',
            status: (data.status as RegistrationStatus) || 'PENDING',
            activationCode: data.activationCode,
            activationCodeExpiresAt: data.activationCodeExpiresAt,
            activationCodeSentAt: data.activationCodeSentAt,
            activatedAt: data.activatedAt,
            provisionedTenantId: data.provisionedTenantId,
            serverSharingStatus: data.serverSharingStatus || 'PENDING',
            adminNotes: data.adminNotes,
            createdAt: data.createdAt || 0,
            updatedAt: data.updatedAt,
          };
        });
      }
      list.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
      return ok(list);
    } catch (err: any) {
      return fail(err?.message || 'Gagal memuat daftar pendaftaran sekolah');
    }
  }

  buildActivationWaLink(req: SchoolRegistrationRequest, origin?: string): string {
    const intlWa = normalizeWaToIntl(req.picWa);
    const baseUrl = origin || (typeof window !== 'undefined' ? window.location.origin : '');
    const activateUrl = `${baseUrl}/activate?email=${encodeURIComponent(req.email)}&code=${encodeURIComponent(req.activationCode || '')}`;

    const message = [
      `Assalamu'alaikum / Halo Bapak/Ibu ${req.picName || 'Admin'},`,
      '',
      `Terima kasih telah mendaftarkan *${req.schoolName}* di *EduOS Portal Sekolah* (100% Gratis Seluruh 13 Modul).`,
      '',
      `Berikut adalah *Kode Aktivasi Portal Sekolah* Anda:`,
      `🔑 Kode Aktivasi: *${req.activationCode}*`,
      `📧 Email Admin: ${req.email}`,
      `🌐 Link Aktivasi: ${activateUrl}`,
      '',
      `Kode berlaku selama 7 hari. Sebelum/sesudah aktivasi, mari kita koordinasi singkat di sini untuk pendampingan setup awal serta informasi program gotong-royong *sharing biaya sewa server bersama* bagi sekolah perintis.`,
      '',
      `Salam hangat,`,
      `Tim EduOS Platform`,
    ].join('\n');

    return `https://wa.me/${intlWa}?text=${encodeURIComponent(message)}`;
  }

  buildSchoolToAdminWaLink(adminWa: string, req: SchoolRegistrationRequest): string {
    const intlAdminWa = normalizeWaToIntl(adminWa || DEFAULT_ADMIN_WA_DISPLAY);
    const message = [
      `Halo Admin EduOS,`,
      `Saya *${req.picName}* dari *${req.schoolName}* (${req.schoolLevel} - ${req.region}).`,
      `Kami baru saja mendaftar portal sekolah gratis dengan kode URL */s/${req.tenantId}* dan email *${req.email}*.`,
      `Mohon bantuan verifikasi & pengiriman Kode Aktivasi serta informasi setup awalnya. Terima kasih!`,
    ].join('\n');
    return `https://wa.me/${intlAdminWa}?text=${encodeURIComponent(message)}`;
  }

  async generateActivationCode(requestId: string): Promise<Result<SchoolRegistrationRequest>> {
    try {
      const snap = virtualDatabase.isActive()
        ? null
        : await getDoc(doc(db, this.requestsCol, requestId));
      const existing = virtualDatabase.isActive()
        ? ((await virtualDatabase.getDoc(this.requestsCol, requestId)) as SchoolRegistrationRequest | null)
        : snap && snap.exists()
          ? ({ id: snap.id, ...snap.data() } as SchoolRegistrationRequest)
          : null;

      if (!existing) return fail('Data pendaftaran tidak ditemukan.');
      if (existing.status === 'ACTIVATED') return fail('Sekolah ini sudah aktif.');

      const prefix = sanitizeTenantSlug(existing.tenantId || existing.schoolName)
        .replace(/[^a-z0-9]/g, '')
        .slice(0, 4)
        .toUpperCase() || 'SCHL';
      const code = `EDU-${generateCodeSegment(4)}-${prefix}`;
      const now = Date.now();
      const sevenDaysMs = 7 * 24 * 60 * 60 * 1000;

      const patch: Partial<SchoolRegistrationRequest> = {
        status: 'CODE_SENT',
        activationCode: code,
        activationCodeSentAt: now,
        activationCodeExpiresAt: now + sevenDaysMs,
        updatedAt: now,
      };

      const cleanPatch = JSON.parse(JSON.stringify(patch));
      if (virtualDatabase.isActive()) {
        await virtualDatabase.updateDoc(this.requestsCol, requestId, cleanPatch);
      } else {
        await updateDoc(doc(db, this.requestsCol, requestId), cleanPatch);
      }

      const updated: SchoolRegistrationRequest = { ...existing, ...patch };
      await platformAuditService.log({
        category: 'SUBSCRIPTION',
        action: 'ACTIVATION_CODE_GENERATED',
        summary: `Membuat kode aktivasi WA untuk "${existing.schoolName}" (PIC: ${existing.picName}, WA: ${existing.picWa})`,
        severity: 'INFO',
        targetId: requestId,
        targetLabel: existing.schoolName,
        metadata: { tenantSlug: existing.tenantId, email: existing.email },
      });

      return ok(updated);
    } catch (err: any) {
      return fail(err?.message || 'Gagal membuat kode aktivasi');
    }
  }

  async updateRequestMeta(
    requestId: string,
    updates: {
      status?: RegistrationStatus;
      serverSharingStatus?: ServerSharingStatus;
      adminNotes?: string;
    }
  ): Promise<Result<void>> {
    try {
      const cleanPatch = JSON.parse(
        JSON.stringify({
          ...updates,
          updatedAt: Date.now(),
        })
      );
      if (virtualDatabase.isActive()) {
        await virtualDatabase.updateDoc(this.requestsCol, requestId, cleanPatch);
      } else {
        await updateDoc(doc(db, this.requestsCol, requestId), cleanPatch);
      }
      if (updates.status === 'REJECTED') {
        await platformAuditService.log({
          category: 'SUBSCRIPTION',
          action: 'REGISTRATION_REJECTED',
          summary: `Menolak pengajuan pendaftaran sekolah "${requestId}"`,
          severity: 'WARNING',
          targetId: requestId,
          metadata: { adminNotes: updates.adminNotes },
        });
      }
      return ok(undefined);
    } catch (err: any) {
      return fail(err?.message || 'Gagal memperbarui data pendaftaran');
    }
  }

  /**
   * Provisions all required tenant documents atomically/idempotently so the new school
   * is immediately reachable at `/s/<slug>`, `/s/<slug>/login`, and auto-claims Admin Sekolah on Google sign-in.
   */
  private async provisionSchoolTenant(req: SchoolRegistrationRequest): Promise<ActivationSuccessResult> {
    const now = Date.now();
    const slug = sanitizeTenantSlug(req.tenantId);
    const emailLower = req.email.trim().toLowerCase();
    const tenYearsMs = 10 * 365 * 24 * 60 * 60 * 1000;

    const tenantDoc = {
      id: slug,
      code: slug.toUpperCase(),
      domainPrefix: slug,
      name: req.schoolName,
      schoolLevel: req.schoolLevel || 'SMA',
      region: req.region || '',
      picName: req.picName || '',
      picWa: req.picWa || '',
      email: emailLower,
      status: 'ACTIVE',
      timezone: 'Asia/Jakarta',
      locale: 'id-ID',
      currentVersion: '1.0.0',
      releaseChannel: 'STABLE',
      entitlements: [...ALL_MODULE_IDS],
      features: [...ALL_MODULE_IDS],
      branding: {
        logoUrl: '/logo.png',
        primaryColor: '#2563eb',
      },
      createdAt: now,
      updatedAt: now,
    };

    const publicProfileDoc = {
      id: slug,
      tenantId: slug,
      schoolName: req.schoolName,
      officialName: req.schoolName,
      shortName: req.schoolName.slice(0, 24),
      logoUrl: '/logo.png',
      faviconUrl: '/logo.png',
      themeTemplate: req.schoolLevel === 'SD' ? 'bright-elementary' : 'prestige-academy',
      fontStyle: req.schoolLevel === 'SD' ? 'friendly-rounded' : 'editorial-serif',
      primaryColor: req.schoolLevel === 'SD' ? '#0284c7' : '#0f2744',
      secondaryColor: '#16355c',
      accentColor: req.schoolLevel === 'SD' ? '#f59e0b' : '#d99b26',
      heroTitle: req.schoolName,
      heroSubtitle: `Portal Digital Resmi ${req.schoolName} — Diberdayakan oleh EduOS`,
      address: req.region || 'Indonesia',
      phone: req.picWa || '',
      email: emailLower,
      socialLinks: {},
      domainMappings: {
        subdomain: slug,
        status: 'ACTIVE',
        verifiedAt: now,
      },
      seoConfig: {
        title: `${req.schoolName} — Portal Sekolah`,
        description: `Website & Portal Sekolah resmi ${req.schoolName}`,
        keywords: `${req.schoolName}, Portal Sekolah, PPDB, EduOS`,
      },
      published: true,
      createdAt: now,
      updatedAt: now,
    };

    const schoolProfileDoc = {
      id: slug,
      tenantId: slug,
      schoolName: req.schoolName,
      officialCode: slug.toUpperCase(),
      address: req.region || '',
      contact: {
        email: emailLower,
        phone: req.picWa || '',
      },
      createdAt: now,
      updatedAt: now,
    };

    const subDoc = {
      id: `sub_${slug}`,
      tenantId: slug,
      planId: 'free',
      status: 'ACTIVE',
      startDate: now,
      endDate: now + tenYearsMs,
      gracePeriodEndDate: now + tenYearsMs + 30 * 24 * 60 * 60 * 1000,
      autoRenew: true,
      createdAt: now,
      updatedAt: now,
    };

    // Pending Admin Sekolah auto-claim when PIC logs in with Google
    const adminInviteDoc = {
      email: emailLower,
      tenantId: slug,
      schoolName: req.schoolName,
      picName: req.picName || 'Admin Sekolah',
      picWa: req.picWa || '',
      role: 'super_admin',
      createdAt: now,
    };

    if (virtualDatabase.isActive()) {
      await virtualDatabase.setDoc('tenants', slug, tenantDoc);
      await virtualDatabase.setDoc('tenant_public_profiles', slug, publicProfileDoc);
      await virtualDatabase.setDoc('school_profiles', slug, schoolProfileDoc);
      await virtualDatabase.setDoc('tenant_subscriptions', `sub_${slug}`, subDoc);
      await virtualDatabase.setDoc('tenant_admin_invitations', emailLower, adminInviteDoc);
    } else {
      await Promise.all([
        setDoc(doc(db, 'tenants', slug), tenantDoc),
        setDoc(doc(db, 'tenant_public_profiles', slug), publicProfileDoc),
        setDoc(doc(db, 'school_profiles', slug), schoolProfileDoc),
        setDoc(doc(db, 'tenant_subscriptions', `sub_${slug}`), subDoc),
        setDoc(doc(db, 'tenant_admin_invitations', emailLower), adminInviteDoc),
      ]);
    }

    return {
      tenantId: slug,
      schoolName: req.schoolName,
      loginUrl: `/s/${slug}/login`,
      websiteUrl: `/s/${slug}`,
    };
  }

  /**
   * Public self-activation by the school using Email + WA Activation Code.
   */
  async activateByCode(email: string, activationCode: string): Promise<Result<ActivationSuccessResult>> {
    try {
      const targetEmail = email.trim().toLowerCase();
      const targetCode = activationCode.trim().toUpperCase();
      if (!targetEmail || !targetCode) {
        return fail('Masukkan Email Admin dan Kode Aktivasi.');
      }

      const allRes = await this.getAllRegistrations();
      if (allRes.isFailure) return fail(allRes.getError());

      const match = allRes.getValue().find(
        (r) =>
          (r.email || '').trim().toLowerCase() === targetEmail &&
          (r.activationCode || '').trim().toUpperCase() === targetCode
      );

      if (!match) {
        return fail('Kombinasi Email Admin dan Kode Aktivasi tidak ditemukan. Periksa kembali pesan WhatsApp dari Admin EduOS.');
      }

      if (match.status === 'REJECTED') {
        return fail('Pendaftaran ini telah dibatalkan/ditolak. Hubungi Admin EduOS melalui WhatsApp.');
      }

      if (match.status === 'ACTIVATED' && match.provisionedTenantId) {
        return ok({
          tenantId: match.provisionedTenantId,
          schoolName: match.schoolName,
          loginUrl: `/s/${match.provisionedTenantId}/login`,
          websiteUrl: `/s/${match.provisionedTenantId}`,
        });
      }

      if (match.activationCodeExpiresAt && Date.now() > match.activationCodeExpiresAt) {
        return fail('Kode aktivasi sudah kedaluwarsa (lebih dari 7 hari). Silakan minta kode baru ke Admin EduOS via WhatsApp.');
      }

      const provisioned = await this.provisionSchoolTenant(match);

      const now = Date.now();
      const patch = {
        status: 'ACTIVATED' as RegistrationStatus,
        activatedAt: now,
        provisionedTenantId: provisioned.tenantId,
        updatedAt: now,
      };
      if (virtualDatabase.isActive()) {
        await virtualDatabase.updateDoc(this.requestsCol, match.id, patch);
      } else {
        await updateDoc(doc(db, this.requestsCol, match.id), patch);
      }

      await platformAuditService.log({
        category: 'TENANT',
        action: 'SCHOOL_ACTIVATED_BY_CODE',
        summary: `Sekolah "${match.schoolName}" (/s/${provisioned.tenantId}) berhasil diaktifkan menggunakan Kode Aktivasi WA`,
        severity: 'INFO',
        tenantId: provisioned.tenantId,
        tenantName: match.schoolName,
        targetId: match.id,
        metadata: { email: match.email, picWa: match.picWa },
      });

      return ok(provisioned);
    } catch (err: any) {
      return fail(err?.message || 'Gagal mengaktifkan portal sekolah');
    }
  }

  /**
   * Direct 1-click activation from Platform HUB by Platform Admin.
   */
  async activateDirectlyByAdmin(requestId: string): Promise<Result<ActivationSuccessResult>> {
    try {
      const allRes = await this.getAllRegistrations();
      if (allRes.isFailure) return fail(allRes.getError());
      const req = allRes.getValue().find((r) => r.id === requestId);
      if (!req) return fail('Data pendaftaran tidak ditemukan.');
      if (req.status === 'ACTIVATED') return fail('Sekolah ini sudah aktif.');

      const provisioned = await this.provisionSchoolTenant(req);
      const now = Date.now();
      const patch = {
        status: 'ACTIVATED' as RegistrationStatus,
        activatedAt: now,
        provisionedTenantId: provisioned.tenantId,
        updatedAt: now,
      };
      if (virtualDatabase.isActive()) {
        await virtualDatabase.updateDoc(this.requestsCol, req.id, patch);
      } else {
        await updateDoc(doc(db, this.requestsCol, req.id), patch);
      }

      await platformAuditService.log({
        category: 'TENANT',
        action: 'SCHOOL_ACTIVATED_BY_ADMIN',
        summary: `Mengaktifkan langsung sekolah "${req.schoolName}" (/s/${provisioned.tenantId}) dari Platform HUB`,
        severity: 'INFO',
        tenantId: provisioned.tenantId,
        tenantName: req.schoolName,
        targetId: req.id,
        metadata: { email: req.email, picWa: req.picWa },
      });

      return ok(provisioned);
    } catch (err: any) {
      return fail(err?.message || 'Gagal mengaktifkan sekolah secara langsung');
    }
  }
}

export const schoolRegistrationService = new SchoolRegistrationService();
