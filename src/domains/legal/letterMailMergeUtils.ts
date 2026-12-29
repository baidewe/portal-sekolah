import { formatPermendagri83DocNumber } from './permendagri83Numbering';

export type MailMergeRecipientMode = 'single_manual' | 'students_batch' | 'teachers_batch';
export type MailMergeTujuanStyle = 'parent_of_student' | 'student_direct' | 'teacher_direct';
export type BatchNumberingPolicy = 'shared_single' | 'sequential_per_recipient';

export interface MailMergeRecipient {
  uid: string;
  recipientType: 'student' | 'teacher';
  name: string;
  className?: string;
  nisn?: string;
  nis?: string;
  parentName?: string;
  address?: string;
  birthPlace?: string;
  birthDate?: string;
  gender?: string;
  waNumber?: string;
  waParentNumber?: string;
  nip?: string;
  nuptk?: string;
  email?: string;
  roleLabel?: string;
}

export interface MailMergeLetterItem {
  recipientUid: string;
  recipientType: 'student' | 'teacher';
  recipientName: string;
  className?: string;
  nomor: string;
  sequenceNumber: number;
  tujuan: string;
  content: string;
}

const AUTO_BOUND_FIELD_KEYS = new Set<string>([
  'nama',
  'nama_lengkap',
  'nama_siswa',
  'nama_peserta_didik',
  'nama_murid',
  'siswa',
  'nama_guru',
  'nama_pegawai',
  'nama_ptk',
  'guru',
  'kelas',
  'rombel',
  'kelas_siswa',
  'tingkat_kelas',
  'nisn',
  'nis',
  'nomor_induk',
  'nama_orang_tua',
  'nama_ortu',
  'nama_wali',
  'nama_orang_tua_wali',
  'orang_tua',
  'wali_murid',
  'nama_ayah',
  'nama_ibu',
  'alamat',
  'alamat_siswa',
  'alamat_orang_tua',
  'alamat_rumah',
  'tempat_lahir',
  'tanggal_lahir',
  'tempat_tanggal_lahir',
  'ttl',
  'jenis_kelamin',
  'jk',
  'nip',
  'nuptk',
  'nip_nuptk',
  'jabatan',
  'peran',
  'email',
  'no_hp',
  'no_wa',
  'telepon',
  'nomor_telepon',
]);

export function normalizeTemplateVarKey(rawKey: string): string {
  return String(rawKey || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

/**
 * Returns true if the template variable can be automatically populated from the relational
 * student / parent / teacher database record for each selected recipient.
 */
export function isDatabaseBoundVariable(
  varKey: string,
  recipientType: 'student' | 'teacher'
): boolean {
  const norm = normalizeTemplateVarKey(varKey);
  if (!AUTO_BOUND_FIELD_KEYS.has(norm)) return false;

  if (recipientType === 'student') {
    if (['nama_guru', 'nama_pegawai', 'nama_ptk', 'guru', 'nip', 'nuptk', 'nip_nuptk'].includes(norm)) {
      return false;
    }
    return true;
  }

  // teacher / staff
  if (
    [
      'nama_siswa',
      'nama_peserta_didik',
      'nama_murid',
      'siswa',
      'kelas',
      'rombel',
      'kelas_siswa',
      'tingkat_kelas',
      'nisn',
      'nis',
      'nomor_induk',
      'nama_orang_tua',
      'nama_ortu',
      'nama_wali',
      'nama_orang_tua_wali',
      'orang_tua',
      'wali_murid',
      'nama_ayah',
      'nama_ibu',
    ].includes(norm)
  ) {
    return false;
  }
  return true;
}

/**
 * Resolves a single template variable value from a relational recipient database record.
 */
export function resolveRecipientVariableValue(
  varKey: string,
  recipient: MailMergeRecipient
): string | null {
  if (!isDatabaseBoundVariable(varKey, recipient.recipientType)) return null;
  const norm = normalizeTemplateVarKey(varKey);

  switch (norm) {
    case 'nama':
    case 'nama_lengkap':
    case 'nama_siswa':
    case 'nama_peserta_didik':
    case 'nama_murid':
    case 'siswa':
    case 'nama_guru':
    case 'nama_pegawai':
    case 'nama_ptk':
    case 'guru':
      return recipient.name || '-';

    case 'kelas':
    case 'rombel':
    case 'kelas_siswa':
    case 'tingkat_kelas':
      return recipient.className || '-';

    case 'nisn':
      return recipient.nisn || '-';

    case 'nis':
    case 'nomor_induk':
      return recipient.nis || recipient.nisn || '-';

    case 'nama_orang_tua':
    case 'nama_ortu':
    case 'nama_wali':
    case 'nama_orang_tua_wali':
    case 'orang_tua':
    case 'wali_murid':
    case 'nama_ayah':
    case 'nama_ibu':
      return recipient.parentName || `Orang Tua / Wali dari ${recipient.name}`;

    case 'alamat':
    case 'alamat_siswa':
    case 'alamat_orang_tua':
    case 'alamat_rumah':
      return recipient.address || '-';

    case 'tempat_lahir':
      return recipient.birthPlace || '-';

    case 'tanggal_lahir':
      return recipient.birthDate || '-';

    case 'tempat_tanggal_lahir':
    case 'ttl':
      if (recipient.birthPlace && recipient.birthDate) {
        return `${recipient.birthPlace}, ${recipient.birthDate}`;
      }
      return recipient.birthPlace || recipient.birthDate || '-';

    case 'jenis_kelamin':
    case 'jk':
      return recipient.gender || '-';

    case 'nip':
    case 'nip_nuptk':
      return recipient.nip || recipient.nuptk || '-';

    case 'nuptk':
      return recipient.nuptk || recipient.nip || '-';

    case 'jabatan':
    case 'peran':
      return recipient.roleLabel || (recipient.recipientType === 'teacher' ? 'Guru / Staf Sekolah' : 'Peserta Didik');

    case 'email':
      return recipient.email || '-';

    case 'no_hp':
    case 'no_wa':
    case 'telepon':
    case 'nomor_telepon':
      return recipient.waParentNumber || recipient.waNumber || '-';

    default:
      return null;
  }
}

export function formatRecipientTujuanLine(
  recipient: MailMergeRecipient,
  style: MailMergeTujuanStyle
): string {
  if (style === 'parent_of_student') {
    const classSuffix = recipient.className ? ` (Kelas ${recipient.className})` : '';
    const parentNote = recipient.parentName ? ` — Bpk/Ibu ${recipient.parentName}` : '';
    return `Orang Tua / Wali dari ${recipient.name}${classSuffix}${parentNote}`;
  }
  if (style === 'teacher_direct') {
    const roleSuffix = recipient.roleLabel ? ` (${recipient.roleLabel})` : '';
    return `Bpk/Ibu ${recipient.name}${roleSuffix}`;
  }
  // student_direct
  return recipient.className ? `${recipient.name} (Kelas ${recipient.className})` : recipient.name;
}

/**
 * Recommends the default Permendagri 83 batch numbering policy based on document infix:
 * - UND (Undangan) / SE (Surat Edaran) -> 1 shared number for all recipients
 * - SKET / ST / SK / SP / SU -> sequential unique number per recipient
 */
export function resolveDefaultBatchNumberingPolicy(docTypeInfix: string): BatchNumberingPolicy {
  const clean = String(docTypeInfix || '').trim().toUpperCase();
  if (clean === 'UND' || clean === 'SE') {
    return 'shared_single';
  }
  return 'sequential_per_recipient';
}

export function normalizeUserDocToMailMergeRecipient(
  rawUser: Record<string, any>,
  recipientType: 'student' | 'teacher',
  linkedParentName?: string
): MailMergeRecipient {
  const uid = String(rawUser.uid || rawUser.id || '');
  const name = String(rawUser.name || rawUser.displayName || rawUser.email || uid).trim();
  const className = String(rawUser.className || rawUser.kelas || '').trim();
  const parentName = String(
    rawUser.fatherName ||
      rawUser.parentName ||
      rawUser.motherName ||
      rawUser.guardianName ||
      linkedParentName ||
      ''
  ).trim();

  const roleMap: Record<string, string> = {
    teacher: 'Guru Mata Pelajaran',
    curriculum: 'Waka Kurikulum',
    tu: 'Staf Tata Usaha',
    bendahara: 'Bendahara Sekolah',
    admin: 'Kepala Sekolah',
    super_admin: 'Admin Sekolah',
    admission_staff: 'Panitia PPDB',
  };

  return {
    uid,
    recipientType,
    name,
    className: className || undefined,
    nisn: rawUser.nisn ? String(rawUser.nisn).trim() : undefined,
    nis: rawUser.nis ? String(rawUser.nis).trim() : undefined,
    parentName: parentName || undefined,
    address: rawUser.address || rawUser.alamat ? String(rawUser.address || rawUser.alamat).trim() : undefined,
    birthPlace: rawUser.birthPlace ? String(rawUser.birthPlace).trim() : undefined,
    birthDate: rawUser.birthDate ? String(rawUser.birthDate).trim() : undefined,
    gender: rawUser.gender ? String(rawUser.gender).trim() : undefined,
    waNumber: rawUser.waNumber ? String(rawUser.waNumber).trim() : undefined,
    waParentNumber: rawUser.waParentNumber ? String(rawUser.waParentNumber).trim() : undefined,
    nip: rawUser.nip ? String(rawUser.nip).trim() : undefined,
    nuptk: rawUser.nuptk ? String(rawUser.nuptk).trim() : undefined,
    email: rawUser.email ? String(rawUser.email).trim() : undefined,
    roleLabel: roleMap[String(rawUser.role || '')] || (recipientType === 'teacher' ? 'Guru / Staf' : 'Siswa'),
  };
}

/**
 * Generates resolved Mail Merge letter items for a batch of recipients using either:
 * - `shared_single`: 1 Permendagri 83 number shared across all recipients (e.g., Undangan Raport)
 * - `sequential_per_recipient`: continuous unique sequence per recipient (e.g., SKET PIP)
 */
export function buildMailMergeBatchItems(params: {
  templateContent: string;
  sharedVariables: Record<string, string>;
  recipients: MailMergeRecipient[];
  tujuanStyle: MailMergeTujuanStyle;
  numberingPolicy: BatchNumberingPolicy;
  classificationCode: string;
  docTypeInfix: string;
  schoolShortCode: string;
  issuedDate: string;
  startSequenceNumber: number;
  customSingleDocNumber?: string;
}): {
  items: MailMergeLetterItem[];
  highestSequenceUsed: number;
  numberRangeLabel: string;
} {
  const baseSeq = Math.max(1, Math.floor(Number(params.startSequenceNumber) || 1));
  const rawTemplate = String(params.templateContent || '');
  const placeholderMatches = rawTemplate.match(/\{\{([^}]+)\}\}/g) || [];
  const uniquePlaceholders = Array.from(new Set(placeholderMatches.map((m) => m.replace(/[{}]/g, ''))));

  const items: MailMergeLetterItem[] = [];

  params.recipients.forEach((recipient, idx) => {
    const seqNum = params.numberingPolicy === 'shared_single' ? baseSeq : baseSeq + idx;
    const nomor =
      params.numberingPolicy === 'shared_single' && params.customSingleDocNumber?.trim()
        ? params.customSingleDocNumber.trim()
        : formatPermendagri83DocNumber({
            classificationCode: params.classificationCode,
            sequenceNumber: seqNum,
            infix: params.docTypeInfix,
            schoolShortCode: params.schoolShortCode,
            issuedDate: params.issuedDate,
          });

    let mergedContent = rawTemplate;
    for (const rawKey of uniquePlaceholders) {
      const autoVal = resolveRecipientVariableValue(rawKey, recipient);
      const finalVal =
        autoVal !== null && autoVal !== ''
          ? autoVal
          : String(params.sharedVariables[rawKey] ?? '').trim();
      const escapedKey = rawKey.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      mergedContent = mergedContent.replace(new RegExp(`\\{\\{${escapedKey}\\}\\}`, 'g'), finalVal);
    }

    items.push({
      recipientUid: recipient.uid,
      recipientType: recipient.recipientType,
      recipientName: recipient.name,
      className: recipient.className,
      nomor,
      sequenceNumber: seqNum,
      tujuan: formatRecipientTujuanLine(recipient, params.tujuanStyle),
      content: mergedContent,
    });
  });

  const highestSequenceUsed =
    items.length === 0
      ? Math.max(0, baseSeq - 1)
      : params.numberingPolicy === 'shared_single'
        ? baseSeq
        : baseSeq + items.length - 1;

  const numberRangeLabel =
    items.length === 0
      ? '-'
      : params.numberingPolicy === 'shared_single' || items.length === 1
        ? items[0].nomor
        : `${items[0].nomor} s.d. #${String(highestSequenceUsed).padStart(3, '0')}`;

  return {
    items,
    highestSequenceUsed,
    numberRangeLabel,
  };
}
