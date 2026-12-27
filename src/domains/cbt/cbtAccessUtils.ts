import type { CbtCapabilities, CbtDelegationLevel } from './cbtTypes';

export interface ActiveDelegationInput {
  delegationLevel: CbtDelegationLevel;
  isActive: boolean;
  expiresAt?: number | null;
}

/**
 * Checks whether a CBT delegation record is currently active and not expired.
 */
export function isDelegationEffective(
  delegation?: ActiveDelegationInput | null,
  nowMs = Date.now()
): boolean {
  if (!delegation || !delegation.isActive) return false;
  if (
    typeof delegation.expiresAt === 'number' &&
    delegation.expiresAt > 0 &&
    nowMs > delegation.expiresAt
  ) {
    return false;
  }
  return true;
}

/**
 * Resolves fine-grained CBT & Exam Management capabilities from a user's school roles
 * and optional Waka Kurikulum delegation record (`cbt_delegations`).
 *
 * Enterprise Least-Privilege Matrix:
 * - Waka Kurikulum (`curriculum`), Admin Sekolah (`super_admin`), Kepala Sekolah (`admin`/`principal`),
 *   Platform Admin/Engineer -> Full exam & delegation control.
 * - Panitia Ujian (`COMMITTEE` delegation or permanent `exam_committee` role) ->
 *   Full operational exam management (rooms, schedules, cards, sessions, tokens, proctoring, bank review),
 *   WITHOUT delegating to others and WITHOUT access to daily KBM/user admin/principal portals.
 * - Operator CBT (`OPERATOR` delegation) ->
 *   Field operations only (sync/print exam cards, rotate tokens, open/close sessions, proctor/reset all rooms),
 *   CANNOT edit/delete exam rooms, schedules, session rules, or question bank items.
 * - Teacher / Supervisor / Student -> No global exam management; supervisors retain scoped token/proctor
 *   authority strictly on their assigned `supervisorUid` sessions.
 */
export function resolveCbtCapabilities(params: {
  schoolRoles: Iterable<string>;
  delegation?: ActiveDelegationInput | null;
  nowMs?: number;
}): CbtCapabilities {
  const roleSet = new Set(
    Array.from(params.schoolRoles, (r) => String(r || '').trim()).filter(Boolean)
  );
  const now = typeof params.nowMs === 'number' ? params.nowMs : Date.now();

  const isCoreExamOwner =
    roleSet.has('curriculum') ||
    roleSet.has('super_admin') ||
    roleSet.has('school_admin') ||
    roleSet.has('admin') ||
    roleSet.has('principal') ||
    roleSet.has('platform_admin') ||
    roleSet.has('platform_engineer');

  const hasValidDelegation = isDelegationEffective(params.delegation, now);
  const delegationLevel: CbtDelegationLevel | null = hasValidDelegation
    ? params.delegation!.delegationLevel
    : roleSet.has('exam_committee')
      ? 'COMMITTEE'
      : null;

  const isCommittee = delegationLevel === 'COMMITTEE';
  const isOperator = delegationLevel === 'OPERATOR';

  if (isCoreExamOwner) {
    const label = roleSet.has('curriculum')
      ? 'Waka Kurikulum'
      : roleSet.has('admin') || roleSet.has('principal')
        ? 'Kepala Sekolah'
        : 'Admin Sekolah';
    return {
      canManageDelegations: true,
      canManageRoomsAndSchedules: true,
      canSyncAndPrintCredentials: true,
      canConfigureSessions: true,
      canControlTokensAndStatus: true,
      canProctorAllRooms: true,
      canReviewAllQuestionBanks: true,
      hasActiveDelegation: hasValidDelegation,
      delegationLevel,
      delegationExpiresAt: hasValidDelegation ? params.delegation?.expiresAt ?? null : null,
      effectiveExamRoleLabel: label,
    };
  }

  if (isCommittee) {
    return {
      canManageDelegations: false,
      canManageRoomsAndSchedules: true,
      canSyncAndPrintCredentials: true,
      canConfigureSessions: true,
      canControlTokensAndStatus: true,
      canProctorAllRooms: true,
      canReviewAllQuestionBanks: true,
      hasActiveDelegation: true,
      delegationLevel: 'COMMITTEE',
      delegationExpiresAt: hasValidDelegation ? params.delegation?.expiresAt ?? null : null,
      effectiveExamRoleLabel: 'Panitia Ujian (Akses Penuh Ujian)',
    };
  }

  if (isOperator) {
    return {
      canManageDelegations: false,
      canManageRoomsAndSchedules: false,
      canSyncAndPrintCredentials: true,
      canConfigureSessions: false,
      canControlTokensAndStatus: true,
      canProctorAllRooms: true,
      canReviewAllQuestionBanks: false,
      hasActiveDelegation: true,
      delegationLevel: 'OPERATOR',
      delegationExpiresAt: params.delegation?.expiresAt ?? null,
      effectiveExamRoleLabel: 'Operator CBT (Token, Kartu & Proktor)',
    };
  }

  return {
    canManageDelegations: false,
    canManageRoomsAndSchedules: false,
    canSyncAndPrintCredentials: false,
    canConfigureSessions: false,
    canControlTokensAndStatus: false,
    canProctorAllRooms: false,
    canReviewAllQuestionBanks: false,
    hasActiveDelegation: false,
    delegationLevel: null,
    delegationExpiresAt: null,
    effectiveExamRoleLabel: roleSet.has('teacher') ? 'Guru Mapel / Pengawas' : 'Peserta',
  };
}
