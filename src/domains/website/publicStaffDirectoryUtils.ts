export type PublicStaffCategory = 'pimpinan' | 'guru' | 'staf';

export interface PublicStaffDirectoryItem {
  id: string;
  name: string;
  photoUrl: string;
  roleLabel: string;
  category: PublicStaffCategory;
  specialization: string;
  education: string;
  bio: string;
  sortRank: number;
}

const PUBLIC_STAFF_ROLE_CONFIG: Record<
  string,
  { label: string; category: PublicStaffCategory; rank: number }
> = {
  admin: { label: 'Kepala Sekolah', category: 'pimpinan', rank: 1 },
  curriculum: { label: 'Waka Kurikulum', category: 'pimpinan', rank: 2 },
  teacher: { label: 'Guru Mata Pelajaran', category: 'guru', rank: 3 },
  tu: { label: 'Tata Usaha', category: 'staf', rank: 4 },
  bendahara: { label: 'Bendahara Sekolah', category: 'staf', rank: 5 },
  admission_staff: { label: 'Panitia PPDB', category: 'staf', rank: 6 },
};

const EXCLUDED_ROLES = new Set<string>([
  'student',
  'parent',
  'applicant',
  'platform_admin',
  'platform_support',
  'super_admin',
]);

function resolveBestPublicStaffRole(
  rawUser: Record<string, any>
): { label: string; category: PublicStaffCategory; rank: number } | null {
  const candidates = [
    String(rawUser.role || '').trim(),
    ...(Array.isArray(rawUser.additionalRoles)
      ? rawUser.additionalRoles.map((r: any) => String(r || '').trim())
      : []),
  ].filter(Boolean);

  // Exclude pure platform/student/parent accounts unless they explicitly hold a school PTK role
  const matched = candidates
    .map((r) => PUBLIC_STAFF_ROLE_CONFIG[r])
    .filter(Boolean)
    .sort((a, b) => a.rank - b.rank);

  if (matched.length > 0) return matched[0];

  if (candidates.every((r) => EXCLUDED_ROLES.has(r))) {
    return null;
  }
  return null;
}

/**
 * Builds a strictly Zero-PII public staff directory list from raw `users` records.
 * Respects DOUBLE CONSENT:
 * 1) Individual PTK consent (`showOnPublicWebsite !== false`), AND
 * 2) School CMS curation (`!hiddenStaffUids.includes(uid)`).
 *
 * NEVER outputs email, waNumber, nip, nuptk, nik, address, birthDate, or signatureUrl.
 */
export function buildPublicStaffDirectory(params: {
  rawUsers: Array<Record<string, any>>;
  tenantId: string;
  hiddenStaffUids?: string[];
  sectionEnabled?: boolean;
}): PublicStaffDirectoryItem[] {
  if (params.sectionEnabled === false) return [];

  const tid = String(params.tenantId || '').trim();
  const hiddenSet = new Set((params.hiddenStaffUids || []).map((id) => String(id)));

  const items: PublicStaffDirectoryItem[] = [];

  for (const raw of params.rawUsers || []) {
    if (!raw || typeof raw !== 'object') continue;
    const uid = String(raw.uid || raw.id || '').trim();
    if (!uid) continue;

    // Tenant isolation
    if (tid && tid !== 'default' && raw.tenantId && String(raw.tenantId) !== tid) {
      continue;
    }

    // Skip inactive / suspended / virtual test accounts
    const status = String(raw.status || 'active').toLowerCase();
    if (status === 'inactive' || status === 'suspended' || status === 'deleted' || raw.isVirtual === true) {
      continue;
    }

    // Double consent gate: teacher privacy opt-out ALWAYS wins
    if (raw.showOnPublicWebsite === false) continue;
    if (hiddenSet.has(uid)) continue;

    const roleInfo = resolveBestPublicStaffRole(raw);
    if (!roleInfo) continue;

    const name = String(raw.name || raw.displayName || '').trim();
    if (!name || name.length < 2) continue;

    // Strictly whitelisted public fields ONLY (Zero-PII Leak)
    items.push({
      id: uid,
      name,
      photoUrl: String(raw.photoUrl || '').trim(),
      roleLabel: roleInfo.label,
      category: roleInfo.category,
      specialization: String(raw.specialization || '').trim(),
      education: String(raw.education || '').trim(),
      bio: String(raw.bio || '').trim().slice(0, 220),
      sortRank: roleInfo.rank,
    });
  }

  return items.sort((a, b) => {
    if (a.sortRank !== b.sortRank) return a.sortRank - b.sortRank;
    return a.name.localeCompare(b.name, 'id');
  });
}
