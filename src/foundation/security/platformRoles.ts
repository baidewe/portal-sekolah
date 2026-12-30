export type PlatformRoleKey = 'platform_admin' | 'platform_engineer' | 'platform_support';

export const PLATFORM_ROLE_KEYS: PlatformRoleKey[] = [
  'platform_admin',
  'platform_engineer',
  'platform_support',
];

export const PLATFORM_ROLE_LABELS: Record<PlatformRoleKey, string> = {
  platform_admin: 'Admin Platform',
  platform_engineer: 'Teknisi Platform',
  platform_support: 'Support Platform',
};

export interface RoleBearingProfile {
  role?: string | null;
  additionalRoles?: string[] | null;
  isPlatformAdmin?: boolean;
}

export function getAllProfileRoles(profile?: RoleBearingProfile | null): string[] {
  if (!profile) return [];
  return [
    profile.role,
    ...(Array.isArray(profile.additionalRoles) ? profile.additionalRoles : []),
  ].filter((r): r is string => Boolean(r));
}

/**
 * Resolves a user's effective platform role across primary role and additionalRoles.
 * Priority: explicit activeRole (if it is a valid platform role owned by user)
 * -> platform_admin -> platform_engineer -> platform_support -> null.
 */
export function resolvePlatformRole(
  profile?: RoleBearingProfile | null,
  activeRole?: string | null,
): PlatformRoleKey | null {
  if (profile?.isPlatformAdmin === true && (!activeRole || activeRole === 'platform_admin')) {
    return 'platform_admin';
  }
  const allRoles = getAllProfileRoles(profile);

  if (
    activeRole &&
    PLATFORM_ROLE_KEYS.includes(activeRole as PlatformRoleKey) &&
    allRoles.includes(activeRole)
  ) {
    return activeRole as PlatformRoleKey;
  }

  if (allRoles.includes('platform_admin')) return 'platform_admin';
  if (allRoles.includes('platform_engineer')) return 'platform_engineer';
  if (allRoles.includes('platform_support')) return 'platform_support';
  return null;
}

export function isPlatformAdminUser(profile?: RoleBearingProfile | null): boolean {
  return Boolean(profile?.isPlatformAdmin === true) || resolvePlatformRole(profile) === 'platform_admin';
}

export function isPlatformStaffUser(profile?: RoleBearingProfile | null): boolean {
  return Boolean(profile?.isPlatformAdmin === true) || resolvePlatformRole(profile) !== null;
}
