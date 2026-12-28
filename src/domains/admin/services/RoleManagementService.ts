import { doc, getDoc, updateDoc, collection, addDoc, getDocs, query, where } from 'firebase/firestore';
import { db } from '../../../lib/firebase';
import { Result, ok, fail } from '../../../foundation/core/Result';
import { getAllUserPermissions } from '../../../lib/rbac';
import { UserRole } from '../../../contexts/AuthContext';
import { admissionAuditService } from '../../admission/services/AdmissionAuditService';
import { virtualDatabase } from '../../../foundation/sandbox/VirtualDatabase';
import { PLATFORM_ROLE_KEYS } from '../../../foundation/security/platformRoles';
import {
  normalizeRoleList,
  validatePrincipalRoleMutation,
} from '../../../foundation/security/executiveRbac';

export const ASSIGNABLE_SCHOOL_ROLES: Exclude<UserRole, null>[] = [
  'super_admin',
  'admin',
  'curriculum',
  'exam_committee',
  'tu',
  'bendahara',
  'admission_staff',
  'teacher',
  'student',
  'parent',
];

const ASSIGNABLE_SCHOOL_ROLE_SET = new Set<string>(ASSIGNABLE_SCHOOL_ROLES);
const PLATFORM_ROLE_SET = new Set<string>(PLATFORM_ROLE_KEYS as string[]);

const ROLE_LABELS_ID: Record<string, string> = {
  super_admin: 'Admin Sekolah',
  admin: 'Kepala Sekolah',
  curriculum: 'Waka Kurikulum',
  exam_committee: 'Panitia / Operator Ujian',
  tu: 'Tata Usaha',
  bendahara: 'Bendahara',
  admission_staff: 'Panitia PPDB',
  teacher: 'Guru',
  student: 'Siswa',
  parent: 'Orang Tua',
};

export interface UpdateUserAccessParams {
  actorId: string;
  actorEmail?: string;
  tenantId?: string;
  targetUserId: string;
  primaryRole: Exclude<UserRole, null>;
  additionalRoles: Exclude<UserRole, null>[];
  status: 'active' | 'suspended' | 'graduated';
}

export class RoleManagementService {
  private async isAuthorizedRoleManager(actorId: string): Promise<boolean> {
    const actorPerms = await getAllUserPermissions(actorId);
    if (actorPerms.includes('admin:role:manage')) return true;

    let actorDoc: any = null;
    if (virtualDatabase.isActive()) {
      actorDoc = await virtualDatabase.getDoc('users', actorId);
    } else {
      const snap = await getDoc(doc(db, 'users', actorId));
      actorDoc = snap.exists() ? snap.data() : null;
    }
    if (!actorDoc) return false;
    const allRoles = [actorDoc.role, ...(Array.isArray(actorDoc.additionalRoles) ? actorDoc.additionalRoles : [])];
    return allRoles.some((r) => r === 'super_admin' || r === 'platform_admin' || r === 'platform_engineer');
  }

  private async syncTenantMembership(
    targetUserId: string,
    tenantId: string | undefined,
    roles: string[],
    status: 'active' | 'suspended' | 'graduated'
  ): Promise<void> {
    if (!tenantId) return;
    const membershipStatus = status === 'suspended' ? 'SUSPENDED' : 'ACTIVE';
    const permissions = roles.includes('super_admin') || roles.includes('admin') ? ['*'] : ['dashboard:access'];

    if (virtualDatabase.isActive()) {
      const existing = await virtualDatabase.getDocs(
        'tenant_memberships',
        (m: any) => m.userId === targetUserId && m.tenantId === tenantId
      );
      if (existing.length > 0) {
        await virtualDatabase.updateDoc('tenant_memberships', existing[0].id, {
          roles,
          permissions,
          status: membershipStatus,
          updatedAt: Date.now(),
        });
      } else {
        await virtualDatabase.addDoc('tenant_memberships', {
          userId: targetUserId,
          tenantId,
          roles,
          permissions,
          status: membershipStatus,
          joinedAt: Date.now(),
        });
      }
      return;
    }

    const q = query(
      collection(db, 'tenant_memberships'),
      where('userId', '==', targetUserId),
      where('tenantId', '==', tenantId)
    );
    const snap = await getDocs(q);
    if (!snap.empty) {
      await updateDoc(doc(db, 'tenant_memberships', snap.docs[0].id), {
        roles,
        permissions,
        status: membershipStatus,
        updatedAt: Date.now(),
      });
    } else {
      await addDoc(collection(db, 'tenant_memberships'), {
        userId: targetUserId,
        tenantId,
        roles,
        permissions,
        status: membershipStatus,
        joinedAt: Date.now(),
      });
    }
  }

  private async writeSchoolAuditLog(params: {
    tenantId?: string;
    actorId: string;
    actorEmail?: string;
    action: string;
    detail: string;
  }): Promise<void> {
    if (!params.tenantId) return;
    const now = Date.now();
    const payload = {
      tenantId: params.tenantId,
      action: params.action,
      detail: params.detail,
      user: params.actorEmail || params.actorId,
      actorUid: params.actorId,
      actorEmail: params.actorEmail || params.actorId,
      time: new Date(now).toISOString(),
      timestamp: now,
      status: 'Success',
    };
    try {
      if (virtualDatabase.isActive()) {
        await virtualDatabase.addDoc('audit_logs', payload);
      } else {
        await addDoc(collection(db, 'audit_logs'), payload);
      }
    } catch (err) {
      console.warn('[RoleManagementService] Audit log write skipped:', err);
    }
  }

  async updateUserAccess(params: UpdateUserAccessParams): Promise<Result<void>> {
    const { actorId, actorEmail, tenantId, targetUserId, primaryRole, additionalRoles, status } = params;

    const authorized = await this.isAuthorizedRoleManager(actorId);
    if (!authorized) {
      return fail('Akses ditolak: Hanya Admin Sekolah yang dapat mengelola peran pengguna.');
    }

    if (!ASSIGNABLE_SCHOOL_ROLE_SET.has(String(primaryRole))) {
      return fail(`Peran utama "${primaryRole}" tidak diizinkan untuk dikelola Admin Sekolah.`);
    }

    const invalidExtra = (additionalRoles || []).find((r) => !ASSIGNABLE_SCHOOL_ROLE_SET.has(String(r)));
    if (invalidExtra) {
      return fail(`Peran rangkap "${invalidExtra}" tidak diizinkan untuk dikelola Admin Sekolah.`);
    }

    let userData: any = null;
    if (virtualDatabase.isActive()) {
      userData = await virtualDatabase.getDoc('users', targetUserId);
    } else {
      const targetSnap = await getDoc(doc(db, 'users', targetUserId));
      userData = targetSnap.exists() ? targetSnap.data() : null;
    }

    if (!userData) {
      return fail('Pengguna tidak ditemukan.');
    }

    const existingPlatformExtras = (Array.isArray(userData.additionalRoles) ? userData.additionalRoles : []).filter(
      (r: string) => PLATFORM_ROLE_SET.has(r)
    );
    if (userData.isPlatformAdmin === true || PLATFORM_ROLE_SET.has(String(userData.role || ''))) {
      return fail('Akses ditolak: Akun staf Platform pusat tidak dapat diubah dari panel sekolah.');
    }

    const cleanSchoolExtras = Array.from(
      new Set((additionalRoles || []).filter((r) => r && r !== primaryRole && ASSIGNABLE_SCHOOL_ROLE_SET.has(String(r))))
    );
    const finalAdditionalRoles = [...existingPlatformExtras, ...cleanSchoolExtras];
    const nextHasSuperAdmin = primaryRole === 'super_admin' || cleanSchoolExtras.includes('super_admin');

    // Enterprise Separation of Duties: block pure Admin Sekolah from self-promoting to Kepala Sekolah
    let actorDoc: any = null;
    if (virtualDatabase.isActive()) {
      actorDoc = await virtualDatabase.getDoc('users', actorId);
    } else {
      const actorSnap = await getDoc(doc(db, 'users', actorId));
      actorDoc = actorSnap.exists() ? actorSnap.data() : null;
    }
    const actorRoles = normalizeRoleList(actorDoc?.role, actorDoc?.additionalRoles);
    const prevTargetRoles = normalizeRoleList(userData.role, userData.additionalRoles);
    const nextTargetRoles = normalizeRoleList(primaryRole, finalAdditionalRoles);
    const ksCheck = validatePrincipalRoleMutation({
      actorUid: actorId,
      actorRoles,
      targetUid: targetUserId,
      prevTargetRoles,
      nextTargetRoles,
    });
    if (!ksCheck.allowed) {
      return fail(
        ksCheck.error ||
          'Akses ditolak (Pemisahan Wewenang): Admin Sekolah tidak dapat mengangkat diri sendiri menjadi Kepala Sekolah.'
      );
    }

    // Anti-self-lockout
    if (actorId === targetUserId) {
      if (!nextHasSuperAdmin) {
        return fail('Akses ditolak: Anda tidak dapat mencabut peran Admin Sekolah dari akun Anda sendiri.');
      }
      if (status === 'suspended') {
        return fail('Akses ditolak: Anda tidak dapat menonaktifkan akun Anda sendiri.');
      }
    }

    // Prevent removing/suspending the last active Admin Sekolah
    const prevWasSuperAdmin =
      userData.role === 'super_admin' ||
      (Array.isArray(userData.additionalRoles) && userData.additionalRoles.includes('super_admin'));
    if (prevWasSuperAdmin && (!nextHasSuperAdmin || status === 'suspended')) {
      let allUsers: any[] = [];
      if (virtualDatabase.isActive()) {
        allUsers = await virtualDatabase.getDocs('users');
      } else {
        const snap = await getDocs(collection(db, 'users'));
        allUsers = snap.docs.map((d) => ({ uid: d.id, ...(d.data() as any) }));
      }
      const otherActiveSuperAdmins = allUsers.filter((u) => {
        const uid = u.uid || u.id;
        if (uid === targetUserId) return false;
        if (u.status === 'suspended') return false;
        if (tenantId && u.tenantId && u.tenantId !== tenantId) return false;
        const roles = [u.role, ...(Array.isArray(u.additionalRoles) ? u.additionalRoles : [])];
        return roles.includes('super_admin') && !roles.some((r: string) => PLATFORM_ROLE_SET.has(r));
      });
      if (otherActiveSuperAdmins.length === 0) {
        return fail(
          'Akses ditolak: Minimal harus ada 1 akun Admin Sekolah aktif. Tunjuk Admin Sekolah pengganti terlebih dahulu sebelum mencabut atau menonaktifkan akun ini.'
        );
      }
    }

    const patch = {
      role: primaryRole,
      additionalRoles: finalAdditionalRoles,
      status,
      updatedAt: Date.now(),
    };

    if (virtualDatabase.isActive()) {
      await virtualDatabase.updateDoc('users', targetUserId, patch);
    } else {
      await updateDoc(doc(db, 'users', targetUserId), patch);
    }

    const schoolRolesAll = [primaryRole, ...cleanSchoolExtras];
    await this.syncTenantMembership(targetUserId, tenantId || userData.tenantId, schoolRolesAll, status);

    const prevPrimaryLabel = ROLE_LABELS_ID[userData.role] || userData.role || '-';
    const nextPrimaryLabel = ROLE_LABELS_ID[primaryRole] || primaryRole;
    const extrasLabel =
      cleanSchoolExtras.length > 0 ? cleanSchoolExtras.map((r) => ROLE_LABELS_ID[r] || r).join(', ') : 'Tidak ada';
    const targetName = userData.name || userData.email || targetUserId;

    await this.writeSchoolAuditLog({
      tenantId: tenantId || userData.tenantId,
      actorId,
      actorEmail,
      action: ksCheck.principalGranted
        ? 'PRINCIPAL_ROLE_ASSIGNED'
        : ksCheck.principalRevoked
          ? 'PRINCIPAL_ROLE_REVOKED'
          : status !== (userData.status || 'active')
            ? 'USER_ACCESS_AND_STATUS_UPDATED'
            : 'USER_ROLE_UPDATED',
      detail: `${targetName}: Peran Utama ${prevPrimaryLabel} → ${nextPrimaryLabel} | Rangkap: ${extrasLabel} | Status: ${
        status === 'suspended' ? 'Nonaktif' : status === 'graduated' ? 'Lulus (Alumni)' : 'Aktif'
      }`,
    });

    const hadAdmission =
      userData.role === 'admission_staff' ||
      (Array.isArray(userData.additionalRoles) && userData.additionalRoles.includes('admission_staff'));
    const hasAdmission = schoolRolesAll.includes('admission_staff');
    if (!hadAdmission && hasAdmission) {
      await admissionAuditService.log(targetUserId, 'ROLE_ASSIGNED', actorId, 'Assigned admission_staff role');
    } else if (hadAdmission && !hasAdmission) {
      await admissionAuditService.log(targetUserId, 'ROLE_REVOKED', actorId, 'Revoked admission_staff role');
    }

    return ok(undefined);
  }

  async assignRole(actorId: string, targetUserId: string, role: UserRole): Promise<Result<void>> {
    if (!role || !ASSIGNABLE_SCHOOL_ROLE_SET.has(String(role))) {
      return fail('Peran tidak valid untuk dikelola Admin Sekolah.');
    }
    const authorized = await this.isAuthorizedRoleManager(actorId);
    if (!authorized) {
      return fail('Akses ditolak: Hanya Admin Sekolah yang dapat mengelola peran pengguna.');
    }

    let userData: any = null;
    if (virtualDatabase.isActive()) {
      userData = await virtualDatabase.getDoc('users', targetUserId);
    } else {
      const targetUserDoc = await getDoc(doc(db, 'users', targetUserId));
      if (targetUserDoc.exists()) userData = targetUserDoc.data();
    }

    if (!userData) return fail('Pengguna tidak ditemukan.');

    let additionalRoles = Array.isArray(userData.additionalRoles) ? [...userData.additionalRoles] : [];
    if (userData.role === role || additionalRoles.includes(role)) {
      return ok(undefined);
    }

    let actorDoc: any = null;
    if (virtualDatabase.isActive()) {
      actorDoc = await virtualDatabase.getDoc('users', actorId);
    } else {
      const actorSnap = await getDoc(doc(db, 'users', actorId));
      actorDoc = actorSnap.exists() ? actorSnap.data() : null;
    }
    const ksCheck = validatePrincipalRoleMutation({
      actorUid: actorId,
      actorRoles: normalizeRoleList(actorDoc?.role, actorDoc?.additionalRoles),
      targetUid: targetUserId,
      prevTargetRoles: normalizeRoleList(userData.role, additionalRoles),
      nextTargetRoles: normalizeRoleList(userData.role, [...additionalRoles, role]),
    });
    if (!ksCheck.allowed) {
      return fail(ksCheck.error || 'Akses ditolak (Pemisahan Wewenang).');
    }

    additionalRoles = [...additionalRoles, role];
    if (virtualDatabase.isActive()) {
      await virtualDatabase.updateDoc('users', targetUserId, { additionalRoles, updatedAt: Date.now() });
    } else {
      await updateDoc(doc(db, 'users', targetUserId), { additionalRoles, updatedAt: Date.now() });
    }

    if (role === 'admission_staff') {
      await admissionAuditService.log(targetUserId, 'ROLE_ASSIGNED', actorId, 'Assigned admission_staff role');
    }

    return ok(undefined);
  }

  async revokeRole(actorId: string, targetUserId: string, role: UserRole): Promise<Result<void>> {
    const authorized = await this.isAuthorizedRoleManager(actorId);
    if (!authorized) {
      return fail('Akses ditolak: Hanya Admin Sekolah yang dapat mengelola peran pengguna.');
    }

    if (actorId === targetUserId && role === 'super_admin') {
      return fail('Akses ditolak: Anda tidak dapat mencabut peran Admin Sekolah Anda sendiri.');
    }

    let userData: any = null;
    if (virtualDatabase.isActive()) {
      userData = await virtualDatabase.getDoc('users', targetUserId);
    } else {
      const targetUserDoc = await getDoc(doc(db, 'users', targetUserId));
      if (targetUserDoc.exists()) userData = targetUserDoc.data();
    }

    if (!userData) return fail('Pengguna tidak ditemukan.');

    if (userData.role === role) {
      return fail('Akses ditolak: Ubah Peran Utama terlebih dahulu untuk mengganti jabatan pokok pengguna.');
    }

    const additionalRoles = (Array.isArray(userData.additionalRoles) ? userData.additionalRoles : []).filter(
      (r: string) => r !== role
    );

    if (virtualDatabase.isActive()) {
      await virtualDatabase.updateDoc('users', targetUserId, { additionalRoles, updatedAt: Date.now() });
    } else {
      await updateDoc(doc(db, 'users', targetUserId), { additionalRoles, updatedAt: Date.now() });
    }

    if (role === 'admission_staff') {
      await admissionAuditService.log(targetUserId, 'ROLE_REVOKED', actorId, 'Revoked admission_staff role');
    }

    return ok(undefined);
  }

  async updatePrimaryRole(actorId: string, targetUserId: string, newRole: UserRole): Promise<Result<void>> {
    if (!newRole || !ASSIGNABLE_SCHOOL_ROLE_SET.has(String(newRole))) {
      return fail('Peran utama tidak valid untuk dikelola Admin Sekolah.');
    }
    const authorized = await this.isAuthorizedRoleManager(actorId);
    if (!authorized) {
      return fail('Akses ditolak: Hanya Admin Sekolah yang dapat mengelola peran pengguna.');
    }

    if (actorId === targetUserId && newRole !== 'super_admin') {
      return fail('Akses ditolak: Anda tidak dapat menghapus peran Admin Sekolah utama Anda sendiri.');
    }

    if (virtualDatabase.isActive()) {
      const exists = await virtualDatabase.getDoc('users', targetUserId);
      if (!exists) return fail('Pengguna tidak ditemukan.');
      await virtualDatabase.updateDoc('users', targetUserId, { role: newRole, updatedAt: Date.now() });
    } else {
      const targetUserRef = doc(db, 'users', targetUserId);
      const targetUserDoc = await getDoc(targetUserRef);
      if (!targetUserDoc.exists()) return fail('Pengguna tidak ditemukan.');
      await updateDoc(targetUserRef, { role: newRole, updatedAt: Date.now() });
    }

    return ok(undefined);
  }

  async getRolePermissions(roleId: string): Promise<string[]> {
    if (virtualDatabase.isActive()) {
      const items = await virtualDatabase.getDocs('role_permissions', (item) => item.roleId === roleId);
      return items.map((doc) => doc.permissionId);
    }
    const rolePermsQuery = query(collection(db, 'role_permissions'), where('roleId', '==', roleId));
    const rolePermsSnap = await getDocs(rolePermsQuery);
    return rolePermsSnap.docs.map((doc) => doc.data().permissionId);
  }

  async assignPermissionToRole(actorId: string, roleId: string, permissionId: string): Promise<Result<void>> {
    const authorized = await this.isAuthorizedRoleManager(actorId);
    if (!authorized) {
      return fail('Akses ditolak: Hanya Admin Sekolah yang dapat mengelola permission.');
    }

    if (virtualDatabase.isActive()) {
      const existing = await virtualDatabase.getDocs(
        'role_permissions',
        (item) => item.roleId === roleId && item.permissionId === permissionId
      );
      if (existing.length === 0) {
        await virtualDatabase.addDoc('role_permissions', { roleId, permissionId, createdAt: Date.now() });
        await admissionAuditService.log(roleId, 'PERMISSION_CHANGED', actorId, `Granted ${permissionId} to ${roleId}`);
      }
      return ok(undefined);
    }

    const rolePermsQuery = query(
      collection(db, 'role_permissions'),
      where('roleId', '==', roleId),
      where('permissionId', '==', permissionId)
    );
    const rolePermsSnap = await getDocs(rolePermsQuery);
    if (rolePermsSnap.empty) {
      await addDoc(collection(db, 'role_permissions'), { roleId, permissionId, createdAt: Date.now() });
      await admissionAuditService.log(roleId, 'PERMISSION_CHANGED', actorId, `Granted ${permissionId} to ${roleId}`);
    }

    return ok(undefined);
  }

  async revokePermissionFromRole(actorId: string, roleId: string, permissionId: string): Promise<Result<void>> {
    const authorized = await this.isAuthorizedRoleManager(actorId);
    if (!authorized) {
      return fail('Akses ditolak: Hanya Admin Sekolah yang dapat mengelola permission.');
    }
    if (roleId === 'super_admin') {
      return fail('Akses ditolak: Tidak dapat mencabut permission dari Admin Sekolah.');
    }

    if (virtualDatabase.isActive()) {
      const rolePermsSnap = await virtualDatabase.getDocs(
        'role_permissions',
        (item) => item.roleId === roleId && item.permissionId === permissionId
      );
      for (const item of rolePermsSnap) {
        await virtualDatabase.deleteDoc('role_permissions', item.id);
      }
      if (rolePermsSnap.length > 0) {
        await admissionAuditService.log(roleId, 'PERMISSION_CHANGED', actorId, `Revoked ${permissionId} from ${roleId}`);
      }
      return ok(undefined);
    }

    const { deleteDoc } = await import('firebase/firestore');
    const rolePermsQuery = query(
      collection(db, 'role_permissions'),
      where('roleId', '==', roleId),
      where('permissionId', '==', permissionId)
    );
    const rolePermsSnap = await getDocs(rolePermsQuery);
    if (!rolePermsSnap.empty) {
      await Promise.all(rolePermsSnap.docs.map((d) => deleteDoc(doc(db, 'role_permissions', d.id))));
      await admissionAuditService.log(roleId, 'PERMISSION_CHANGED', actorId, `Revoked ${permissionId} from ${roleId}`);
    }

    return ok(undefined);
  }
}

export const roleManagementService = new RoleManagementService();
