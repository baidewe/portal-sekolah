export interface PpdbTenantSettings {
  id?: string;
  tenantId: string;
  committeeWaPhone: string;
  committeeName?: string;
  defaultVoucherTitle?: string;
  defaultAcceptanceMessage?: string;
  defaultVoucherValidityDays?: number | null;
  updatedAt?: number;
  updatedBy?: string;
}

const VOUCHER_CHARSET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

/**
 * PPDB always recruits for the NEXT academic year.
 * - If activeAcademicYear is known (e.g. "2026/2027"), target is "2027/2028".
 * - Otherwise, follow the Indonesian Jul-Jun academic calendar:
 *   Jul-Dec (month >= 6): currently inside Y/(Y+1) -> PPDB target is (Y+1)/(Y+2).
 *   Jan-Jun (month < 6): currently inside (Y-1)/Y -> PPDB target is Y/(Y+1).
 */
export function computeNextPpdbAcademicYear(
  activeAcademicYear?: string | null,
  now: Date = new Date()
): string {
  const cleaned = String(activeAcademicYear || '').trim();
  const match = cleaned.match(/^(\d{4})\s*\/\s*(\d{4})$/);
  if (match) {
    const startYear = Number(match[1]);
    if (Number.isFinite(startYear) && startYear >= 2000 && startYear <= 2100) {
      return `${startYear + 1}/${startYear + 2}`;
    }
  }

  const year = now.getFullYear();
  const month = now.getMonth(); // 0 = Jan, 6 = Jul, 11 = Dec
  const targetStart = month >= 6 ? year + 1 : year;
  return `${targetStart}/${targetStart + 1}`;
}

export function getPpdbTargetStartYear(
  academicYear?: string | null,
  now: Date = new Date()
): number {
  const cleaned = String(academicYear || '').trim();
  const match = cleaned.match(/^(\d{4})\s*\/\s*(\d{4})$/);
  if (match) {
    const startYear = Number(match[1]);
    if (Number.isFinite(startYear) && startYear >= 2000 && startYear <= 2100) {
      return startYear;
    }
  }
  const computed = computeNextPpdbAcademicYear(null, now);
  return Number(computed.split('/')[0]);
}

/**
 * Replaces any embedded YYYY/YYYY academic year token inside a wave name
 * (e.g. "Gelombang 1 PPDB 2026/2027" -> "Gelombang 1 PPDB 2027/2028").
 * Preserves custom names without an embedded year string.
 */
export function syncWaveNameAcademicYear(
  waveName: string | null | undefined,
  targetAcademicYear: string
): string {
  const cleanTarget = String(targetAcademicYear || '').trim();
  const cleanName = String(waveName || '').trim();
  if (!cleanName) {
    return cleanTarget ? `Gelombang 1 PPDB ${cleanTarget}` : 'Gelombang 1 PPDB';
  }
  if (!cleanTarget) return cleanName;
  if (/\d{4}\s*\/\s*\d{4}/.test(cleanName)) {
    return cleanName.replace(/\d{4}\s*\/\s*\d{4}/g, cleanTarget);
  }
  return cleanName;
}

/**
 * Resolves the effective PPDB target academic year and wave display name.
 * PPDB always recruits for AT LEAST the next academic year relative to the
 * school's running academic year (never the currently running or past year),
 * and automatically reconciles any stale embedded year inside `waveName`.
 */
export function resolveEffectivePpdbWaveDisplay(input: {
  waveName?: string | null;
  waveAcademicYear?: string | null;
  activeAcademicYear?: string | null;
  now?: Date;
}): {
  effectiveAcademicYear: string;
  effectiveWaveName: string;
  minTargetAcademicYear: string;
  wasAdjusted: boolean;
} {
  const now = input.now || new Date();
  const minTargetAcademicYear = computeNextPpdbAcademicYear(input.activeAcademicYear, now);
  const minStartYear = getPpdbTargetStartYear(minTargetAcademicYear, now);

  const rawWaveYear = String(input.waveAcademicYear || '').trim().replace(/\s+/g, '');
  const yearMatch = rawWaveYear.match(/^(\d{4})\/(\d{4})$/);
  const waveStartYear = yearMatch ? Number(yearMatch[1]) : NaN;

  const effectiveAcademicYear =
    Number.isFinite(waveStartYear) && waveStartYear >= minStartYear
      ? rawWaveYear
      : minTargetAcademicYear;

  const rawWaveName = String(input.waveName || '').trim();
  const effectiveWaveName = syncWaveNameAcademicYear(rawWaveName, effectiveAcademicYear);

  const wasAdjusted =
    effectiveAcademicYear !== rawWaveYear ||
    (Boolean(rawWaveName) && effectiveWaveName !== rawWaveName);

  return {
    effectiveAcademicYear,
    effectiveWaveName,
    minTargetAcademicYear,
    wasAdjusted,
  };
}

export function generatePpdbVoucherCode(
  targetAcademicYear?: string | null,
  randomToken?: string
): string {
  const startYear = getPpdbTargetStartYear(targetAcademicYear);
  const yy = String(startYear).slice(-2);

  if (randomToken && randomToken.trim()) {
    const cleanToken = randomToken
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '')
      .slice(0, 8);
    if (cleanToken.length >= 4) {
      return `KPN-${yy}-${cleanToken}`;
    }
  }

  let suffix = '';
  const gCrypto = typeof globalThis !== 'undefined' ? (globalThis as any).crypto : undefined;
  if (gCrypto && typeof gCrypto.getRandomValues === 'function') {
    const bytes = new Uint8Array(6);
    gCrypto.getRandomValues(bytes);
    for (let i = 0; i < 6; i++) {
      suffix += VOUCHER_CHARSET[bytes[i] % VOUCHER_CHARSET.length];
    }
  } else {
    for (let i = 0; i < 6; i++) {
      suffix += VOUCHER_CHARSET[Math.floor(Math.random() * VOUCHER_CHARSET.length)];
    }
  }
  return `KPN-${yy}-${suffix}`;
}

export function normalizeWaPhoneToIntl(raw: string | null | undefined): string {
  const digits = String(raw || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('62')) return digits;
  if (digits.startsWith('0')) return `62${digits.slice(1)}`;
  if (digits.startsWith('8')) return `62${digits}`;
  return digits;
}

export function buildWhatsAppFallbackUrl(phone: string | null | undefined, message: string): string {
  const intl = normalizeWaPhoneToIntl(phone);
  if (intl.length < 10 || intl.length > 16) return '';
  return `https://wa.me/${intl}?text=${encodeURIComponent(message)}`;
}

export function buildPpdbStatusCheckUrl(
  origin: string,
  basePath: string,
  registrationNumber: string
): string {
  const cleanOrigin = String(origin || '').trim().replace(/\/+$/, '');
  const cleanBase = String(basePath || '').trim().replace(/\/+$/, '');
  const prefix = cleanBase && cleanBase.startsWith('/') ? cleanBase : '';
  const path = `${prefix}/ppdb`;
  const reg = encodeURIComponent(String(registrationNumber || '').trim());
  if (!cleanOrigin) return `${path}?reg=${reg}`;
  return `${cleanOrigin}${path}?reg=${reg}`;
}

export function formatDateIdShort(timestamp: number): string {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Jakarta',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).formatToParts(new Date(timestamp));
  const day = parts.find((p) => p.type === 'day')?.value || '01';
  const month = parts.find((p) => p.type === 'month')?.value || '01';
  const year = parts.find((p) => p.type === 'year')?.value || '2027';
  return `${day}/${month}/${year}`;
}

export function formatPpdbStudentRegistrationWa(input: {
  schoolName: string;
  fullName: string;
  registrationNumber: string;
  academicYear: string;
  statusCheckUrl: string;
}): string {
  return [
    `*PENDAFTARAN PPDB BERHASIL*`,
    `${input.schoolName} — Tahun Ajaran ${input.academicYear}`,
    ``,
    `Halo *${input.fullName}*, formulir dan berkas pendaftaran Anda telah kami terima.`,
    ``,
    `*Nomor Unik Pendaftaran:* ${input.registrationNumber}`,
    ``,
    `Simpan nomor ini untuk memantau hasil verifikasi & pengumuman kelulusan melalui link berikut:`,
    input.statusCheckUrl,
    ``,
    `Terima kasih.`,
  ].join('\n');
}

export function formatPpdbCommitteeNewApplicantWa(input: {
  schoolName: string;
  fullName: string;
  schoolOrigin: string;
  applicantType: string;
  phone: string;
  registrationNumber: string;
  academicYear: string;
}): string {
  return [
    `*PENDAFTAR PPDB BARU*`,
    `${input.schoolName} (TA ${input.academicYear})`,
    ``,
    `• No. Registrasi: *${input.registrationNumber}*`,
    `• Nama: *${input.fullName}*`,
    `• Asal Sekolah: ${input.schoolOrigin}`,
    `• Jalur: ${input.applicantType}`,
    `• No. HP/WA: ${input.phone}`,
    ``,
    `Silakan buka Dashboard Panitia PPDB untuk memeriksa berkas KK & KTP calon siswa.`,
  ].join('\n');
}

export function formatPpdbCommitteeRevisionWa(input: {
  schoolName: string;
  fullName: string;
  registrationNumber: string;
  updatedDocs: string[];
}): string {
  return [
    `*REVISI BERKAS PPDB DITERIMA*`,
    `${input.schoolName}`,
    ``,
    `Calon siswa *${input.fullName}* (${input.registrationNumber}) telah mengunggah ulang berkas revisi: *${input.updatedDocs.join(', ')}*.`,
    ``,
    `Silakan periksa kembali di Dashboard Panitia PPDB.`,
  ].join('\n');
}

export function formatPpdbStatusUpdateWa(input: {
  schoolName: string;
  fullName: string;
  registrationNumber: string;
  status: string;
  statusCheckUrl: string;
  adminNotes?: string;
  acceptanceMessage?: string;
  voucherCode?: string;
  voucherTitle?: string;
  voucherExpiresAt?: number | null;
}): string {
  const statusUpper = String(input.status || '').toUpperCase();
  const lines: string[] = [];

  if (statusUpper === 'VERIFIED') {
    lines.push(`*BERKAS PPDB TERVERIFIKASI*`);
    lines.push(input.schoolName);
    lines.push('');
    lines.push(
      `Halo *${input.fullName}* (${input.registrationNumber}), berkas pendaftaran Anda telah diperiksa dan dinyatakan *LENGKAP & TERVERIFIKASI*.`
    );
    if (input.adminNotes?.trim()) {
      lines.push('');
      lines.push(`*Catatan Panitia:* ${input.adminNotes.trim()}`);
    }
    lines.push('');
    lines.push(`Pantau hasil seleksi melalui link berikut:`);
    lines.push(input.statusCheckUrl);
    return lines.join('\n');
  }

  if (statusUpper === 'DOCUMENT_REVISION') {
    lines.push(`*PERBAIKAN BERKAS PPDB DIPERLUKAN*`);
    lines.push(input.schoolName);
    lines.push('');
    lines.push(
      `Halo *${input.fullName}* (${input.registrationNumber}), Panitia PPDB meminta perbaikan berkas Anda.`
    );
    if (input.adminNotes?.trim()) {
      lines.push('');
      lines.push(`*Catatan Perbaikan:* ${input.adminNotes.trim()}`);
    }
    lines.push('');
    lines.push(`Silakan unggah ulang berkas melalui link Cek Status berikut:`);
    lines.push(input.statusCheckUrl);
    return lines.join('\n');
  }

  if (statusUpper === 'SELECTED' || statusUpper === 'ENROLLED') {
    lines.push(`*SELAMAT! ANDA DITERIMA — PPDB ${input.schoolName}*`);
    lines.push('');
    lines.push(
      `Selamat *${input.fullName}* (${input.registrationNumber}), Anda dinyatakan *DITERIMA* di ${input.schoolName}.`
    );
    if (input.acceptanceMessage?.trim()) {
      lines.push('');
      lines.push(`*Pesan Khusus Panitia:*`);
      lines.push(input.acceptanceMessage.trim());
    }
    if (input.voucherCode?.trim()) {
      lines.push('');
      lines.push(`*KUPON MANFAAT PENERIMAAN*`);
      if (input.voucherTitle?.trim()) {
        lines.push(`• Manfaat: *${input.voucherTitle.trim()}*`);
      }
      lines.push(`• Kode Kupon: *${input.voucherCode.trim()}*`);
      if (input.voucherExpiresAt) {
        lines.push(`• Berlaku s/d: ${formatDateIdShort(input.voucherExpiresAt)}`);
      }
      lines.push(`Tunjukkan kode kupon atau Kartu Kupon Digital di link berikut ke TU/Panitia sekolah.`);
    }
    lines.push('');
    lines.push(`Lihat & cetak Bukti Diterima di sini:`);
    lines.push(input.statusCheckUrl);
    return lines.join('\n');
  }

  if (statusUpper === 'WAITLISTED') {
    lines.push(`*STATUS CADANGAN PPDB — ${input.schoolName}*`);
    lines.push('');
    lines.push(
      `Halo *${input.fullName}* (${input.registrationNumber}), saat ini Anda berada di daftar *CADANGAN*.`
    );
    if (input.adminNotes?.trim()) {
      lines.push('');
      lines.push(`*Catatan Panitia:* ${input.adminNotes.trim()}`);
    }
    lines.push('');
    lines.push(`Pantau pembaruan status Anda di:`);
    lines.push(input.statusCheckUrl);
    return lines.join('\n');
  }

  lines.push(`*INFORMASI HASIL PPDB — ${input.schoolName}*`);
  lines.push('');
  lines.push(
    `Halo *${input.fullName}* (${input.registrationNumber}), status pendaftaran Anda telah diperbarui.`
  );
  if (input.adminNotes?.trim()) {
    lines.push('');
    lines.push(`*Catatan Panitia:* ${input.adminNotes.trim()}`);
  }
  lines.push('');
  lines.push(`Cek detail status Anda di:`);
  lines.push(input.statusCheckUrl);
  return lines.join('\n');
}

export interface AdmissionStaffWaRecipient {
  uid: string;
  name: string;
  email: string;
  waNumber: string;
  normalizedWa: string;
  hasValidWa: boolean;
}

function isActiveStaffUserStatus(status: unknown): boolean {
  const st = String(status || '').trim().toUpperCase();
  return st === '' || st === 'ACTIVE';
}

function isBlockedMembershipStatus(status: unknown): boolean {
  const st = String(status || '').trim().toUpperCase();
  return st !== '' && st !== 'ACTIVE';
}

function hasAdmissionStaffRole(roles: unknown[]): boolean {
  return roles.some((r) => String(r || '').trim() === 'admission_staff');
}

function isValidIntlWa(intl: string): boolean {
  return intl.length >= 10 && intl.length <= 16;
}

/**
 * Resolves all active `admission_staff` (Panitia PPDB) members for a specific tenant
 * from `users` and `tenant_memberships`, strictly enforcing tenant isolation,
 * authoritative ACTIVE membership roles, and allowlist ACTIVE status checks.
 */
export function collectAdmissionStaffWaRecipients(input: {
  targetTenantId: string;
  users: Array<Record<string, any>>;
  memberships?: Array<Record<string, any>>;
}): AdmissionStaffWaRecipient[] {
  const targetTenant = String(input.targetTenantId || '').trim().toLowerCase();
  if (!targetTenant) return [];

  const usersById = new Map<string, Record<string, any>>();
  const usersByEmail = new Map<string, Record<string, any>>();
  for (const u of input.users || []) {
    if (!u || typeof u !== 'object') continue;
    const uid = String(u.uid || u.id || '').trim();
    const email = String(u.email || '').trim().toLowerCase();
    if (uid) usersById.set(uid, u);
    if (email) usersByEmail.set(email, u);
  }

  const blockedUserIds = new Set<string>();
  const blockedEmails = new Set<string>();
  const authMembershipStaffByUid = new Map<string, boolean>();
  const authMembershipStaffByEmail = new Map<string, boolean>();
  const tenantMemberships: Array<Record<string, any>> = [];

  for (const m of input.memberships || []) {
    if (!m || typeof m !== 'object') continue;
    if (String(m.tenantId || '').trim().toLowerCase() !== targetTenant) continue;
    tenantMemberships.push(m);
    const mUid = String(m.userId || '').trim();
    const mEmail = String(m.email || '').trim().toLowerCase();

    if (isBlockedMembershipStatus(m.status)) {
      if (mUid) blockedUserIds.add(mUid);
      if (mEmail) blockedEmails.add(mEmail);
      continue;
    }

    if (String(m.status || '').trim().toUpperCase() === 'ACTIVE') {
      const explicitRoles = [m.role, ...(Array.isArray(m.roles) ? m.roles : [])]
        .map((r) => String(r || '').trim())
        .filter(Boolean);
      if (explicitRoles.length > 0) {
        const hasStaff = explicitRoles.includes('admission_staff');
        if (mUid) authMembershipStaffByUid.set(mUid, Boolean(authMembershipStaffByUid.get(mUid)) || hasStaff);
        if (mEmail) authMembershipStaffByEmail.set(mEmail, Boolean(authMembershipStaffByEmail.get(mEmail)) || hasStaff);
      }
    }
  }

  const collected = new Map<string, AdmissionStaffWaRecipient>();
  const seenEmails = new Set<string>();

  const registerRecipient = (u: Record<string, any> | null, fallback?: Record<string, any>) => {
    const uid = String(u?.uid || u?.id || fallback?.userId || '').trim();
    const email = String(u?.email || fallback?.email || '').trim().toLowerCase();
    const dedupKey = uid || email;
    if (!dedupKey || collected.has(dedupKey) || (email && seenEmails.has(email))) return;
    if ((uid && blockedUserIds.has(uid)) || (email && blockedEmails.has(email))) return;
    if (u && !isActiveStaffUserStatus(u.status)) return;

    const rawWa = String(u?.waNumber || u?.phone || fallback?.waNumber || fallback?.phone || '').trim();
    const intl = normalizeWaPhoneToIntl(rawWa);
    const valid = isValidIntlWa(intl);
    const name = String(u?.name || u?.displayName || fallback?.name || email || uid || 'Panitia PPDB').trim();

    collected.set(dedupKey, {
      uid: uid || dedupKey,
      name,
      email,
      waNumber: rawWa,
      normalizedWa: valid ? intl : '',
      hasValidWa: valid,
    });
    if (email) seenEmails.add(email);
  };

  for (const u of input.users || []) {
    if (!u || typeof u !== 'object') continue;
    if (String(u.tenantId || '').trim().toLowerCase() !== targetTenant) continue;
    if (!isActiveStaffUserStatus(u.status)) continue;

    const uid = String(u.uid || u.id || '').trim();
    const email = String(u.email || '').trim().toLowerCase();
    const hasAuthoritativeMembership =
      (uid && authMembershipStaffByUid.has(uid)) || (email && authMembershipStaffByEmail.has(email));
    if (hasAuthoritativeMembership) {
      const allowedByMembership =
        (uid && authMembershipStaffByUid.get(uid) === true) ||
        (email && authMembershipStaffByEmail.get(email) === true);
      if (!allowedByMembership) continue;
    }

    const roles = [u.role, ...(Array.isArray(u.additionalRoles) ? u.additionalRoles : [])];
    if (hasAdmissionStaffRole(roles)) {
      registerRecipient(u);
    }
  }

  for (const m of tenantMemberships) {
    if (String(m.status || '').trim().toUpperCase() !== 'ACTIVE') continue;
    const roles = [m.role, ...(Array.isArray(m.roles) ? m.roles : [])];
    if (!hasAdmissionStaffRole(roles)) continue;

    const mUid = String(m.userId || '').trim();
    const mEmail = String(m.email || '').trim().toLowerCase();
    const matchedUser = (mUid ? usersById.get(mUid) : undefined) || (mEmail ? usersByEmail.get(mEmail) : undefined) || null;
    registerRecipient(matchedUser, m);
  }

  return Array.from(collected.values()).sort((a, b) =>
    a.name.localeCompare(b.name, 'id', { sensitivity: 'base' })
  );
}

/**
 * Builds deduplicated WA targets for all active `admission_staff` plus optional
 * hotline number (bounded to maxRecipients, reserving a slot for a configured hotline),
 * falling back to `defaultGroupId` only when no personal or hotline WA number is available.
 */
export function buildPpdbCommitteeWaTargets(input: {
  recipients: AdmissionStaffWaRecipient[];
  hotlineWaPhone?: string | null;
  defaultGroupId?: string | null;
  maxRecipients?: number;
}): { targets: string[]; primaryFallbackPhone: string } {
  const rawMax = input.maxRecipients;
  const max =
    typeof rawMax === 'number' && Number.isFinite(rawMax) && rawMax >= 1
      ? Math.min(50, Math.floor(rawMax))
      : 10;

  const seenStaff = new Set<string>();
  const allStaffValid: string[] = [];
  for (const r of input.recipients || []) {
    if (!r.hasValidWa || !isValidIntlWa(r.normalizedWa)) continue;
    if (seenStaff.has(r.normalizedWa)) continue;
    seenStaff.add(r.normalizedWa);
    allStaffValid.push(r.normalizedWa);
  }

  const rawHotline = String(input.hotlineWaPhone || '').trim();
  const intlHotline = normalizeWaPhoneToIntl(rawHotline);
  const hasValidHotline = isValidIntlWa(intlHotline);

  const hotlineInTopStaff = hasValidHotline && allStaffValid.slice(0, max).includes(intlHotline);
  const staffLimit = hasValidHotline && !hotlineInTopStaff ? Math.max(0, max - 1) : max;
  const uniqueTargets = allStaffValid.slice(0, staffLimit);
  if (hasValidHotline && !hotlineInTopStaff && uniqueTargets.length < max) {
    uniqueTargets.push(intlHotline);
  }

  const cleanGroup = String(input.defaultGroupId || '').trim();
  const targets = uniqueTargets.length > 0 ? uniqueTargets : cleanGroup ? [cleanGroup] : [];

  const firstStaffWithWa = (input.recipients || []).find(
    (r) => r.hasValidWa && isValidIntlWa(r.normalizedWa)
  );
  const primaryFallbackPhone = hasValidHotline
    ? rawHotline
    : firstStaffWithWa
      ? firstStaffWithWa.waNumber || firstStaffWithWa.normalizedWa
      : '';

  return { targets, primaryFallbackPhone };
}
