import type { LegalDocKind, TeacherLegalDocument } from '../legal/legalDocumentTypes';

export const PTK_STAFF_ROLES = new Set<string>([
  'teacher',
  'curriculum',
  'tu',
  'bendahara',
  'admin',
  'super_admin',
  'admission_staff',
  'exam_committee',
]);

export function isPtkStaffRole(role?: string | null): boolean {
  return Boolean(role && PTK_STAFF_ROLES.has(String(role)));
}

export interface StaffSelfProfileForm {
  name: string;
  photoUrl: string;
  nip: string;
  nuptk: string;
  employmentStatus: string;
  education: string;
  specialization: string;
  waNumber: string;
  birthPlace: string;
  birthDate: string;
  gender: string;
  address: string;
  bio: string;
  signatureUrl: string;
  showOnPublicWebsite: boolean;
}

export const EMPLOYMENT_STATUS_OPTIONS = [
  { value: '', label: '-- Pilih Status Kepegawaian --' },
  { value: 'gty', label: 'GTY (Guru Tetap Yayasan)' },
  { value: 'gtt', label: 'GTT (Guru Tidak Tetap)' },
  { value: 'pty', label: 'PTY (Pegawai Tetap Yayasan)' },
  { value: 'ptt', label: 'PTT (Pegawai Tidak Tetap)' },
  { value: 'pns', label: 'PNS / ASN' },
  { value: 'pppk', label: 'PPPK' },
  { value: 'honorer', label: 'Honorer / Kontrak' },
];

export function extractStaffProfileForm(rawUser: Record<string, any> | null | undefined): StaffSelfProfileForm {
  const u = rawUser || {};
  return {
    name: String(u.name || u.displayName || '').trim(),
    photoUrl: String(u.photoUrl || '').trim(),
    nip: String(u.nip || '').trim(),
    nuptk: String(u.nuptk || '').trim(),
    employmentStatus: String(u.employmentStatus || '').trim(),
    education: String(u.education || '').trim(),
    specialization: String(u.specialization || '').trim(),
    waNumber: String(u.waNumber || u.phone || '').trim(),
    birthPlace: String(u.birthPlace || u.placeOfBirth || '').trim(),
    birthDate: String(u.birthDate || u.dateOfBirth || '').trim(),
    gender: String(u.gender || '').trim(),
    address: String(u.address || u.alamat || '').trim(),
    bio: String(u.bio || '').trim(),
    signatureUrl: String(u.signatureUrl || '').trim(),
    showOnPublicWebsite: u.showOnPublicWebsite !== false,
  };
}

/**
 * Strictly allowlisted self-profile patch for `users/{uid}`.
 * Guarantees PTK can NEVER alter privileged fields (`role`, `additionalRoles`, `status`, `tenantId`, `email`).
 */
export function sanitizeStaffSelfProfilePatch(input: Partial<StaffSelfProfileForm>): Record<string, any> {
  const cleanName = String(input.name || '').trim();
  const patch: Record<string, any> = {
    photoUrl: String(input.photoUrl || '').trim(),
    nip: String(input.nip || '').trim(),
    nuptk: String(input.nuptk || '').trim(),
    employmentStatus: String(input.employmentStatus || '').trim(),
    education: String(input.education || '').trim(),
    specialization: String(input.specialization || '').trim(),
    waNumber: String(input.waNumber || '').trim(),
    birthPlace: String(input.birthPlace || '').trim(),
    birthDate: String(input.birthDate || '').trim(),
    gender: String(input.gender || '').trim(),
    address: String(input.address || '').trim(),
    bio: String(input.bio || '').trim().slice(0, 600),
    signatureUrl: String(input.signatureUrl || '').trim(),
    showOnPublicWebsite: input.showOnPublicWebsite !== false,
    updatedAt: Date.now(),
  };

  if (cleanName.length >= 2) {
    patch.name = cleanName;
  }

  return patch;
}

export function computeStaffProfileCompleteness(form: StaffSelfProfileForm): {
  filled: number;
  total: number;
  percent: number;
  missingLabels: string[];
} {
  const checks: Array<{ label: string; ok: boolean }> = [
    { label: 'Nama Lengkap', ok: form.name.trim().length >= 2 },
    { label: 'Foto Profil', ok: Boolean(form.photoUrl.trim()) },
    { label: 'NIP / NIY / NUPTK', ok: Boolean(form.nip.trim() || form.nuptk.trim()) },
    { label: 'Status Kepegawaian', ok: Boolean(form.employmentStatus.trim()) },
    { label: 'Pendidikan Terakhir', ok: Boolean(form.education.trim()) },
    { label: 'Bidang Studi / Keahlian', ok: Boolean(form.specialization.trim()) },
    { label: 'No. WhatsApp', ok: Boolean(form.waNumber.trim()) },
    { label: 'Alamat', ok: Boolean(form.address.trim()) },
  ];
  const filled = checks.filter((c) => c.ok).length;
  const total = checks.length;
  const percent = Math.round((filled / total) * 100);
  return {
    filled,
    total,
    percent,
    missingLabels: checks.filter((c) => !c.ok).map((c) => c.label),
  };
}

export type TimelineFilterCategory = 'all' | 'sk_akademik' | 'surat_tugas' | 'sk_kepegawaian' | 'sertifikat';

export interface PtkTimelineYearGroup {
  yearLabel: string;
  sortKey: number;
  items: TeacherLegalDocument[];
}

export interface PtkCareerTimelineSummary {
  totalRecords: number;
  officialAssignmentsCount: number;
  teachingSkCount: number;
  dutyLettersCount: number;
  externalSkCount: number;
  verifiedCertificatesCount: number;
  totalTrainingHours: number;
  revokedCount: number;
  uniqueSubjects: string[];
  uniqueHomeroomClasses: string[];
  yearSpanLabel: string;
  groups: PtkTimelineYearGroup[];
  allVisibleDocs: TeacherLegalDocument[];
}

function classifyKindCategory(kind: LegalDocKind): TimelineFilterCategory {
  if (kind === 'SK_TUGAS_MENGAJAR' || kind === 'SK_WALI_KELAS') return 'sk_akademik';
  if (kind === 'SURAT_TUGAS') return 'surat_tugas';
  if (kind === 'SK_YAYASAN' || kind === 'SK_DINAS') return 'sk_kepegawaian';
  if (kind === 'SERTIFIKAT_PELATIHAN') return 'sertifikat';
  return 'sk_kepegawaian';
}

export function matchesTimelineFilter(
  doc: TeacherLegalDocument,
  category: TimelineFilterCategory,
  searchQuery?: string
): boolean {
  if (category !== 'all' && classifyKindCategory(doc.kind) !== category) {
    return false;
  }
  const q = String(searchQuery || '').trim().toLowerCase();
  if (!q) return true;
  const subjectsText = (doc.teachingAssignments || []).map((a) => `${a.subject} ${a.className}`).join(' ');
  return [
    doc.title,
    doc.docNumber,
    doc.academicYear,
    doc.semester,
    doc.issuerLabel,
    doc.homeroomClass,
    doc.taskLocation,
    doc.taskPeriod,
    doc.trainingOrganizer,
    doc.contentText,
    subjectsText,
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase()
    .includes(q);
}

function extractNumericYear(doc: TeacherLegalDocument): number {
  const fromAy = String(doc.academicYear || '').match(/(20\d{2}|19\d{2})/);
  if (fromAy) return Number(fromAy[1]);
  const fromDate = String(doc.issuedDate || '').match(/(20\d{2}|19\d{2})/);
  if (fromDate) return Number(fromDate[1]);
  const fromTraining = String(doc.trainingYear || '').match(/(20\d{2}|19\d{2})/);
  if (fromTraining) return Number(fromTraining[1]);
  return new Date(doc.createdAt || Date.now()).getFullYear();
}

function resolveGroupLabel(doc: TeacherLegalDocument): string {
  const ay = String(doc.academicYear || '').trim();
  if (ay && ay !== '-' && /\d{4}/.test(ay)) {
    return ay.startsWith('TA ') ? ay : `TA ${ay}`;
  }
  const yr = extractNumericYear(doc);
  return `Tahun ${yr}`;
}

/**
 * Builds the chronological PTK Career & Official Assignment Timeline directly from `teacher_legal_docs`
 * (single source of truth with Principal / TU SK generation & E-Sign).
 *
 * Visibility rule (strict RBAC):
 * - Official SK / Surat Tugas (`APP_GENERATED` / `TU_UPLOAD`): shown once finalized (`SIGNED`, `VERIFIED`, `REVOKED`)
 *   so internal unpublished drafts never appear in a teacher's historical record.
 * - Teacher self-uploaded certificates (`TEACHER_UPLOAD`): shown when `VERIFIED` or `PENDING_VERIFY`.
 */
export function buildPtkAssignmentTimeline(docs: TeacherLegalDocument[]): PtkCareerTimelineSummary {
  const visible = (docs || []).filter((d) => {
    if (d.origin === 'TEACHER_UPLOAD') {
      return d.status === 'VERIFIED' || d.status === 'PENDING_VERIFY';
    }
    return d.status === 'SIGNED' || d.status === 'VERIFIED' || d.status === 'REVOKED';
  });

  const sorted = [...visible].sort((a, b) => {
    const aTime = a.issuedDate ? Date.parse(a.issuedDate) : Number(a.signedAt || a.createdAt || 0);
    const bTime = b.issuedDate ? Date.parse(b.issuedDate) : Number(b.signedAt || b.createdAt || 0);
    return (Number.isFinite(bTime) ? bTime : 0) - (Number.isFinite(aTime) ? aTime : 0);
  });

  const groupMap = new Map<string, PtkTimelineYearGroup>();
  const subjectSet = new Set<string>();
  const homeroomSet = new Set<string>();
  const yearsFound: number[] = [];

  let teachingSkCount = 0;
  let dutyLettersCount = 0;
  let externalSkCount = 0;
  let verifiedCertificatesCount = 0;
  let totalTrainingHours = 0;
  let revokedCount = 0;

  for (const item of sorted) {
    const label = resolveGroupLabel(item);
    const sortKey = extractNumericYear(item);
    if (sortKey > 1990 && sortKey < 2100) yearsFound.push(sortKey);

    if (!groupMap.has(label)) {
      groupMap.set(label, { yearLabel: label, sortKey, items: [] });
    }
    groupMap.get(label)!.items.push(item);

    if (item.status === 'REVOKED') {
      revokedCount++;
    } else if (item.kind === 'SK_TUGAS_MENGAJAR' || item.kind === 'SK_WALI_KELAS') {
      teachingSkCount++;
    } else if (item.kind === 'SURAT_TUGAS') {
      dutyLettersCount++;
    } else if (item.kind === 'SERTIFIKAT_PELATIHAN') {
      if (item.status === 'VERIFIED') {
        verifiedCertificatesCount++;
        totalTrainingHours += Number(item.trainingHours || 0);
      }
    } else {
      externalSkCount++;
    }

    if (item.status !== 'REVOKED') {
      if (Array.isArray(item.teachingAssignments)) {
        item.teachingAssignments.forEach((row) => {
          if (row.subject?.trim()) subjectSet.add(row.subject.trim());
        });
      }
      if (item.homeroomClass?.trim()) {
        homeroomSet.add(item.homeroomClass.trim());
      }
    }
  }

  const groups = Array.from(groupMap.values()).sort((a, b) => b.sortKey - a.sortKey);
  const minYr = yearsFound.length > 0 ? Math.min(...yearsFound) : null;
  const maxYr = yearsFound.length > 0 ? Math.max(...yearsFound) : null;
  const yearSpanLabel =
    minYr && maxYr ? (minYr === maxYr ? `${minYr}` : `${minYr} – ${maxYr}`) : '-';

  return {
    totalRecords: sorted.length,
    officialAssignmentsCount: teachingSkCount + dutyLettersCount + externalSkCount,
    teachingSkCount,
    dutyLettersCount,
    externalSkCount,
    verifiedCertificatesCount,
    totalTrainingHours,
    revokedCount,
    uniqueSubjects: Array.from(subjectSet).sort((a, b) => a.localeCompare(b, 'id')),
    uniqueHomeroomClasses: Array.from(homeroomSet).sort((a, b) =>
      a.localeCompare(b, 'id', { numeric: true })
    ),
    yearSpanLabel,
    groups,
    allVisibleDocs: sorted,
  };
}
