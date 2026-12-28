/**
 * Enterprise Zero-Trust Separation-of-Duties Policy (Principal vs School Admin & Platform)
 *
 * Governance rules:
 * 1. `super_admin` (Admin Sekolah / Operator IT) manages technical configuration,
 *    users, website, academic periods, backups, and non-executive troubleshooting.
 * 2. `admin` / `principal` (Kepala Sekolah) EXCLUSIVELY owns executive analytics,
 *    teacher performance rankings (IPKG), anonymous student reflections, academic
 *    supervisions, principal AI coaching reports, and principal legal/e-sign decisions.
 * 3. Neither `super_admin` (Admin Sekolah) nor `platform_admin`/`platform_engineer`
 *    receives automatic access to Kepala Sekolah data or Portal KS.
 *    ONLY an account explicitly holding `admin` or `principal` may access Principal
 *    dashboards, executive APIs, confidential collections, or Principal Sandbox personas.
 * 4. Schools where the Principal legitimately also acts as Admin are supported cleanly:
 *    simply hold explicit `admin` + `super_admin` roles on that account.
 */

export const PRINCIPAL_EXECUTIVE_ROLE_KEYS = ['admin', 'principal'] as const;

export const PRINCIPAL_EXECUTIVE_ROLE_SET = new Set<string>(PRINCIPAL_EXECUTIVE_ROLE_KEYS);

export const PLATFORM_STAFF_ROLE_SET = new Set<string>([
  'platform_admin',
  'platform_engineer',
  'platform_support',
]);

/**
 * Collections containing confidential Principal / executive evaluation data that
 * MUST NOT be cloned into Sandbox snapshots or read by non-Principal operators.
 */
export const PRINCIPAL_SENSITIVE_COLLECTIONS = [
  'lesson_reflections',
  'supervisions',
  'supervision_sessions',
  'supervision_evidences',
  'supervision_follow_ups',
  'principal_ai_reports',
  'teacher_legal_docs',
  'school_legal_vault',
] as const;

export const PRINCIPAL_SENSITIVE_COLLECTION_SET = new Set<string>(
  PRINCIPAL_SENSITIVE_COLLECTIONS
);

export function normalizeRoleList(
  primaryRole?: string | null,
  additionalRoles?: readonly (string | null | undefined)[] | null
): string[] {
  const out = new Set<string>();
  const p = String(primaryRole || '').trim();
  if (p) out.add(p);
  if (Array.isArray(additionalRoles)) {
    for (const r of additionalRoles) {
      const s = String(r || '').trim();
      if (s) out.add(s);
    }
  }
  return Array.from(out);
}

/**
 * Returns true ONLY if the user explicitly holds Kepala Sekolah (`admin` / `principal`).
 * Pure `super_admin`, `platform_admin`, and `platform_engineer` all return FALSE (Zero-Trust).
 */
export function hasPrincipalRole(roles: Iterable<string>): boolean {
  for (const r of roles) {
    const clean = String(r || '').trim();
    if (clean === 'admin' || clean === 'principal') return true;
  }
  return false;
}

/**
 * Strict alias for `hasPrincipalRole` — kept for clarity across executive RBAC callers.
 */
export function isExplicitPrincipalOrPlatform(roles: Iterable<string>): boolean {
  return hasPrincipalRole(roles);
}

/**
 * Determines whether a logged-in operator with `realRoles` is permitted to switch
 * their active UI role to `targetRole`.
 *
 * - Switching to `admin` / `principal` (Kepala Sekolah) is STRICTLY allowed ONLY if
 *   the user explicitly holds `admin` or `principal` in `realRoles`.
 * - Pure `super_admin` (Admin Sekolah) may switch to operational school roles
 *   (super_admin, curriculum, tu, bendahara, admission_staff, teacher, student, parent),
 *   NEVER to `admin`/`principal` (Kepala Sekolah) or `platform_*`.
 * - Regular staff with multi-role (`additionalRoles`): ONLY roles they explicitly hold.
 */
export function canSwitchToRole(
  realRoles: Iterable<string>,
  targetRole?: string | null
): boolean {
  const target = String(targetRole || '').trim();
  if (!target) return false;

  const roleSet = new Set(Array.from(realRoles, (r) => String(r || '').trim()).filter(Boolean));
  if (roleSet.size === 0) return false;

  // Explicit possession of the role is always allowed
  if (roleSet.has(target)) return true;

  // Zero-Trust: Principal (`admin`/`principal`) can NEVER be entered via role-switching unless explicitly held
  if (target === 'admin' || target === 'principal') return false;

  // Platform roles can NEVER be entered via school switcher unless explicitly held
  if (PLATFORM_STAFF_ROLE_SET.has(target)) return false;

  // School Admin (`super_admin`) or Platform engineering staff may switch to non-executive operational roles
  if (
    roleSet.has('super_admin') ||
    roleSet.has('platform_admin') ||
    roleSet.has('platform_engineer')
  ) {
    return true;
  }

  return false;
}

/**
 * Determines whether a Sandbox operator (`realRoles`) is allowed to impersonate
 * a target account holding `targetRoles` inside Virtual Mode (Sandbox).
 * Non-Principal operators CANNOT impersonate Kepala Sekolah (`admin`/`principal`) accounts.
 */
export function canImpersonateSandboxPersona(
  realRoles: Iterable<string>,
  targetRoles: Iterable<string>
): boolean {
  const actorSet = new Set(Array.from(realRoles, (r) => String(r || '').trim()).filter(Boolean));
  const targetSet = new Set(Array.from(targetRoles, (r) => String(r || '').trim()).filter(Boolean));

  const isPlatformActor = actorSet.has('platform_admin') || actorSet.has('platform_engineer');
  if (!actorSet.has('super_admin') && !isPlatformActor) {
    return false;
  }

  // Nobody non-platform may impersonate platform staff
  if (!isPlatformActor) {
    for (const r of targetSet) {
      if (PLATFORM_STAFF_ROLE_SET.has(r)) return false;
    }
  }

  // Zero-Trust: non-Principal operators may NEVER impersonate a Principal account in Sandbox
  if (!hasPrincipalRole(actorSet) && hasPrincipalRole(targetSet)) {
    return false;
  }

  return true;
}

export interface PrincipalRoleMutationCheck {
  allowed: boolean;
  error?: string;
  principalGranted: boolean;
  principalRevoked: boolean;
}

/**
 * Validates role mutations involving `admin` / `principal` (Kepala Sekolah):
 * 1. Prevents non-Principal `super_admin` from self-promoting their own account to Kepala Sekolah.
 * 2. Flags `principalGranted` / `principalRevoked` so callers can emit high-priority
 *    audit logs and security alerts to active Principal accounts.
 */
export function validatePrincipalRoleMutation(params: {
  actorUid: string;
  actorRoles: Iterable<string>;
  targetUid: string;
  prevTargetRoles: Iterable<string>;
  nextTargetRoles: Iterable<string>;
}): PrincipalRoleMutationCheck {
  const actorSet = new Set(
    Array.from(params.actorRoles, (r) => String(r || '').trim()).filter(Boolean)
  );
  const prevSet = new Set(
    Array.from(params.prevTargetRoles, (r) => String(r || '').trim()).filter(Boolean)
  );
  const nextSet = new Set(
    Array.from(params.nextTargetRoles, (r) => String(r || '').trim()).filter(Boolean)
  );

  const prevHadPrincipal = hasPrincipalRole(prevSet);
  const nextHasPrincipal = hasPrincipalRole(nextSet);
  const principalGranted = !prevHadPrincipal && nextHasPrincipal;
  const principalRevoked = prevHadPrincipal && !nextHasPrincipal;

  const isSelf = String(params.actorUid || '') === String(params.targetUid || '');
  const actorIsPlatform = actorSet.has('platform_admin') || actorSet.has('platform_engineer');
  const actorAlreadyPrincipal = hasPrincipalRole(actorSet);

  // Enterprise Separation of Duties: pure super_admin cannot self-promote to Kepala Sekolah
  if (isSelf && principalGranted && !actorIsPlatform && !actorAlreadyPrincipal) {
    return {
      allowed: false,
      error:
        'Akses ditolak (Pemisahan Wewenang): Admin Sekolah tidak diizinkan menambahkan peran Kepala Sekolah ke akunnya sendiri.',
      principalGranted: false,
      principalRevoked: false,
    };
  }

  return {
    allowed: true,
    principalGranted,
    principalRevoked,
  };
}
