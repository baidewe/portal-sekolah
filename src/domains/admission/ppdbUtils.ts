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
