import React, { createContext, useContext, useEffect, useState, useMemo, useCallback } from 'react';
import { User, onAuthStateChanged } from 'firebase/auth';
import { doc, getDoc, query, collection, where, getDocs } from 'firebase/firestore';
import { auth, db } from '../lib/firebase';
import { getRolePermissions, getAllUserPermissions } from '../lib/rbac';
import { virtualDatabase } from '../foundation/sandbox/VirtualDatabase';
import {
  canImpersonateSandboxPersona,
  canSwitchToRole,
  normalizeRoleList,
} from '../foundation/security/executiveRbac';
import {
  buildDemoSchoolSeed,
  DEMO_ROLE_ACCOUNTS,
  DEMO_SCHOOL_NAME,
  DEMO_TENANT_ID,
  type PublicDemoRole,
} from '../foundation/sandbox/demoSchoolSeed';
import type { CbtCapabilities } from '../domains/cbt/cbtTypes';

export type UserRole = 'admin' | 'teacher' | 'curriculum' | 'exam_committee' | 'student' | 'tu' | 'bendahara' | 'parent' | 'super_admin' | 'applicant' | 'admission_staff' | 'platform_admin' | 'platform_support' | null;

export interface UserProfile {
  uid: string;
  email: string;
  name: string;
  role: UserRole;
  additionalRoles?: UserRole[];
  waNumber?: string;
  waParentNumber?: string;
  nisn?: string;
  nip?: string;
  nuptk?: string;
  academicTitle?: string;
  employmentStatus?: string;
  education?: string;
  specialization?: string;
  bio?: string;
  address?: string;
  birthPlace?: string;
  birthDate?: string;
  gender?: 'L' | 'P' | string;
  signatureUrl?: string;
  showOnPublicWebsite?: boolean;
  photoUrl?: string;
  className?: string; // assigned class for students
  status?: string;
  tenantId?: string;
  points?: number;
  createdAt: number | string;
}

interface AuthContextType {
  user: User | null;
  profile: UserProfile | null;
  realProfile: UserProfile | null;
  isImpersonating: boolean;
  impersonateUser: (uid: string | null) => Promise<void>;
  isPublicDemo: boolean;
  publicDemoRole: PublicDemoRole | null;
  enterPublicDemo: (role?: PublicDemoRole) => Promise<void>;
  switchPublicDemoRole: (role: PublicDemoRole) => Promise<void>;
  resetPublicDemo: () => Promise<void>;
  exitPublicDemo: () => Promise<void>;
  loading: boolean;
  activeRole: UserRole;
  permissions: string[];
  cbtCapabilities: CbtCapabilities | null;
  refreshCbtAccess: (tenantId?: string) => Promise<CbtCapabilities | null>;
  switchRole: (role: UserRole) => void;
  refreshProfile: () => Promise<void>;
  hasPermission: (permission: string) => boolean;
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  profile: null,
  realProfile: null,
  isImpersonating: false,
  impersonateUser: async () => {},
  isPublicDemo: false,
  publicDemoRole: null,
  enterPublicDemo: async () => {},
  switchPublicDemoRole: async () => {},
  resetPublicDemo: async () => {},
  exitPublicDemo: async () => {},
  loading: true,
  activeRole: null,
  permissions: [],
  cbtCapabilities: null,
  refreshCbtAccess: async () => null,
  switchRole: () => {},
  refreshProfile: async () => {},
  hasPermission: () => false,
});

export const useAuth = () => useContext(AuthContext);


export const AuthProvider = ({ children }: { children: React.ReactNode }) => {
  const [user, setUser] = useState<User | null>(null);
  const [realProfile, setRealProfile] = useState<UserProfile | null>(null);
  const [simProfile, setSimProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [realActiveRole, setRealActiveRole] = useState<UserRole>(null);
  const [simActiveRole, setSimActiveRole] = useState<UserRole>(null);
  const [publicDemoRole, setPublicDemoRole] = useState<PublicDemoRole | null>(null);
  const [permissions, setPermissions] = useState<string[]>([]);
  const [cbtCapabilities, setCbtCapabilities] = useState<CbtCapabilities | null>(null);

  const refreshCbtAccess = useCallback(async (tenantId?: string): Promise<CbtCapabilities | null> => {
    if (virtualDatabase.isActive() || virtualDatabase.isPublicDemo()) {
      return null;
    }
    try {
      const qs = tenantId ? `?tenantId=${encodeURIComponent(tenantId)}` : '';
      const res = await fetch(`/api/cbt/my-access${qs}`, { credentials: 'include' });
      const json = await res.json().catch(() => null);
      if (res.ok && json?.success && json.capabilities) {
        setCbtCapabilities(json.capabilities as CbtCapabilities);
        return json.capabilities as CbtCapabilities;
      }
    } catch {
      // ignore network/non-auth errors
    }
    return null;
  }, []);

  const enterPublicDemo = useCallback(async (role: PublicDemoRole = 'admin') => {
    const account = DEMO_ROLE_ACCOUNTS[role] || DEMO_ROLE_ACCOUNTS.admin;
    const seed = buildDemoSchoolSeed(new Date());
    await virtualDatabase.enterPublicDemo(seed, DEMO_TENANT_ID, DEMO_SCHOOL_NAME, account.uid);
    setPublicDemoRole(account.role);
  }, []);

  const switchPublicDemoRole = useCallback(async (role: PublicDemoRole) => {
    const account = DEMO_ROLE_ACCOUNTS[role];
    if (!account) return;
    if (!virtualDatabase.isPublicDemo()) {
      await enterPublicDemo(role);
      return;
    }
    await virtualDatabase.setImpersonatedUid(account.uid);
    setPublicDemoRole(account.role);
  }, [enterPublicDemo]);

  const resetPublicDemo = useCallback(async () => {
    const currentRole = publicDemoRole || 'admin';
    await enterPublicDemo(currentRole);
  }, [publicDemoRole, enterPublicDemo]);

  const exitPublicDemo = useCallback(async () => {
    setPublicDemoRole(null);
    await virtualDatabase.exitPublicDemo();
  }, []);

  // Strict Security Rule: Virtual Persona Impersonation is ONLY active when
  // 1) Virtual Mode (Zero-Leak Sandbox) is ON, AND
  // 2) The authenticated real user is 'super_admin' (Admin Sekolah).
  const syncSandboxPersona = useCallback(() => {
    const canImpersonate = virtualDatabase.isActive() && realProfile?.role === 'super_admin';
    if (!canImpersonate) {
      setSimProfile(null);
      setSimActiveRole(null);
      return;
    }
    const rawSim = virtualDatabase.getImpersonatedUser();
    if (!rawSim || (rawSim.uid && rawSim.uid === realProfile?.uid)) {
      setSimProfile(null);
      setSimActiveRole(null);
      return;
    }
    const realRoles = normalizeRoleList(realProfile?.role, realProfile?.additionalRoles);
    const targetRoles = normalizeRoleList(rawSim.role, rawSim.additionalRoles);
    if (!canImpersonateSandboxPersona(realRoles, targetRoles)) {
      void virtualDatabase.setImpersonatedUid(null);
      setSimProfile(null);
      setSimActiveRole(null);
      return;
    }
    const normalized: UserProfile = {
      uid: String(rawSim.uid || rawSim.id || ''),
      email: String(rawSim.email || ''),
      name: String(rawSim.name || rawSim.displayName || 'Akun Uji Sandbox'),
      role: (rawSim.role as UserRole) || 'student',
      additionalRoles: Array.isArray(rawSim.additionalRoles) ? rawSim.additionalRoles : undefined,
      waNumber: rawSim.waNumber,
      waParentNumber: rawSim.waParentNumber,
      nisn: rawSim.nisn || rawSim.nis,
      photoUrl: rawSim.photoUrl,
      className: rawSim.className,
      status: rawSim.status,
      tenantId: rawSim.tenantId,
      points: rawSim.points,
      createdAt: rawSim.createdAt || Date.now(),
    };
    setSimProfile((prev) => {
      if (!prev || prev.uid !== normalized.uid) {
        setSimActiveRole(normalized.role);
      }
      return normalized;
    });
  }, [realProfile]);

  useEffect(() => {
    virtualDatabase.setFallbackRealActor(
      realProfile
        ? {
            uid: realProfile.uid,
            name: realProfile.name,
            email: realProfile.email,
            role: String(realProfile.role || ''),
            additionalRoles: Array.isArray(realProfile.additionalRoles)
              ? realProfile.additionalRoles.filter(Boolean).map(String)
              : [],
            className: String(realProfile.className || ''),
            status: String(realProfile.status || 'active'),
          }
        : null
    );
    syncSandboxPersona();
    const unsub = virtualDatabase.subscribe(() => {
      syncSandboxPersona();
    });
    return () => unsub();
  }, [realProfile, syncSandboxPersona]);

  const isPublicDemo = Boolean(publicDemoRole && virtualDatabase.isPublicDemo());

  useEffect(() => {
    if (!user || !realProfile || isPublicDemo) {
      setCbtCapabilities(null);
      return;
    }
    if (realProfile.role === 'student' || realProfile.role === 'parent' || realProfile.role === 'applicant') {
      setCbtCapabilities(null);
      return;
    }
    void refreshCbtAccess(realProfile.tenantId);
  }, [user?.uid, realProfile?.uid, realProfile?.tenantId, realProfile?.role, isPublicDemo, refreshCbtAccess]);

  const demoAccount = publicDemoRole ? DEMO_ROLE_ACCOUNTS[publicDemoRole] : null;
  const demoProfile: UserProfile | null = useMemo(
    () =>
      isPublicDemo && demoAccount
        ? {
            uid: demoAccount.uid,
            email: demoAccount.email,
            name: demoAccount.name,
            role: demoAccount.role,
            status: 'active',
            tenantId: DEMO_TENANT_ID,
            createdAt: Date.now(),
          }
        : null,
    [isPublicDemo, demoAccount]
  );
  const demoUser: User | null = useMemo(
    () =>
      isPublicDemo && demoAccount
        ? ({
            uid: demoAccount.uid,
            email: demoAccount.email,
            displayName: demoAccount.name,
          } as User)
        : null,
    [isPublicDemo, demoAccount]
  );

  const isImpersonating = Boolean(!isPublicDemo && simProfile && virtualDatabase.isActive() && realProfile?.role === 'super_admin');
  const effectiveUser = isPublicDemo ? demoUser : user;
  const profile = isPublicDemo ? demoProfile : isImpersonating ? simProfile : realProfile;
  const activeRole = isPublicDemo ? (demoAccount?.role || null) : isImpersonating ? (simActiveRole || simProfile?.role || null) : realActiveRole;
  const effectiveLoading = isPublicDemo ? false : loading;

  // Keep RBAC permissions strictly aligned with the effective (simulated or real) profile & role
  useEffect(() => {
    let cancelled = false;
    async function loadEffectivePermissions() {
      if (!profile || !activeRole) {
        if (!cancelled) setPermissions([]);
        return;
      }
      const [rolePerms, allUserPerms] = await Promise.all([
        getRolePermissions(activeRole),
        getAllUserPermissions(profile.uid),
      ]);
      if (!cancelled) {
        setPermissions(Array.from(new Set([...rolePerms, ...allUserPerms])));
      }
    }
    loadEffectivePermissions();
    return () => {
      cancelled = true;
    };
  }, [profile?.uid, activeRole]);

  const impersonateUser = useCallback(
    async (uid: string | null) => {
      if (!virtualDatabase.isActive() || realProfile?.role !== 'super_admin') {
        await virtualDatabase.setImpersonatedUid(null);
        setSimProfile(null);
        setSimActiveRole(null);
        return;
      }
      if (!uid || uid === realProfile.uid) {
        await virtualDatabase.setImpersonatedUid(null);
        setSimProfile(null);
        setSimActiveRole(null);
        return;
      }
      const targetUser = await virtualDatabase.getDoc('users', uid);
      const realRoles = normalizeRoleList(realProfile.role, realProfile.additionalRoles);
      const targetRoles = normalizeRoleList(targetUser?.role, targetUser?.additionalRoles);
      if (!canImpersonateSandboxPersona(realRoles, targetRoles)) {
        console.warn('[RBAC] Blocked unauthorized Sandbox impersonation of Principal/Platform account.');
        return;
      }
      await virtualDatabase.setImpersonatedUid(uid);
      syncSandboxPersona();
    },
    [realProfile, syncSandboxPersona]
  );

  const switchRole = async (role: UserRole) => {
    const realRoles = normalizeRoleList(realProfile?.role, realProfile?.additionalRoles);
    if (cbtCapabilities?.hasActiveDelegation) {
      realRoles.push('exam_committee');
    }
    const isRealSuperAdmin = realProfile?.role === 'super_admin';

    // If currently simulating a specific sandbox persona:
    // - If the requested role belongs to the simulated user (primary or additionalRoles) and isn't super_admin/admin (for pure super_admin), switch within that persona.
    // - Otherwise, automatically exit persona simulation and switch real Admin's activeRole if permitted by enterprise RBAC.
    if (isImpersonating && simProfile) {
      const simHasRole =
        role !== 'super_admin' &&
        (role === simProfile.role || (simProfile.additionalRoles && simProfile.additionalRoles.includes(role)));
      if (simHasRole && canSwitchToRole(realRoles, role)) {
        setSimActiveRole(role);
        return;
      }
      if (isRealSuperAdmin && canSwitchToRole(realRoles, role)) {
        await virtualDatabase.setImpersonatedUid(null);
        setSimProfile(null);
        setSimActiveRole(null);
        setRealActiveRole(role);
        localStorage.setItem(`activeRole_${user?.uid}`, role || '');
        return;
      }
    }

    if (!canSwitchToRole(realRoles, role)) {
      console.error('Unauthorized role switch attempt (Enterprise Separation of Duties):', role);
      return;
    }
    setRealActiveRole(role);
    localStorage.setItem(`activeRole_${user?.uid}`, role || '');
  };

  const hasPermission = (permission: string) => {
    if (profile?.role === 'super_admin') return true;
    if (profile?.role === 'platform_admin' && permission.startsWith('platform:')) return true;
    return permissions.includes(permission);
  };

  const refreshProfile = async () => {
    if (!user) return;
    try {
      let data: UserProfile | null = null;
      const docRef = doc(db, 'users', user.uid);
      const docSnap = await getDoc(docRef);
      
      if (docSnap.exists()) {
        data = { ...docSnap.data(), uid: docSnap.id } as UserProfile;
      } else {
        const q = query(collection(db, 'users'), where('authUid', '==', user.uid));
        const qSnap = await getDocs(q);
        if (!qSnap.empty) {
          data = { ...qSnap.docs[0].data(), uid: qSnap.docs[0].id } as UserProfile;
        }
      }

      if (data) {
        setRealProfile(data);
        
        // Restore active role strictly if permitted by Enterprise RBAC (prevents cached 'admin' for pure super_admin)
        const savedRole = localStorage.getItem(`activeRole_${user.uid}`) as UserRole;
        const userRoles = normalizeRoleList(data.role, data.additionalRoles);
        let finalRole = data.role;
        if (savedRole && canSwitchToRole(userRoles, savedRole)) {
          finalRole = savedRole;
        } else if (savedRole && savedRole !== data.role) {
          localStorage.setItem(`activeRole_${user.uid}`, data.role || '');
        }
        
        setRealActiveRole(finalRole);
      } else {
        setRealProfile(null);
        setRealActiveRole(null);
        setPermissions([]);
      }
    } catch (error) {
      console.error("Error fetching user profile", error);
    }
  };

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      if (currentUser) {
        setLoading(true); // Ensure loading is true while fetching profile to prevent race conditions
      }
      setUser(currentUser);
      if (currentUser) {
        try {
          let data: UserProfile | null = null;
          const docRef = doc(db, 'users', currentUser.uid);
          const docSnap = await getDoc(docRef);
          
          if (docSnap.exists()) {
            data = { ...docSnap.data(), uid: docSnap.id } as UserProfile;
          } else {
            // Coba cari apakah ada undangan platform (pre-register)
            if (currentUser.email) {
               const invRef = doc(db, 'platform_invitations', currentUser.email.toLowerCase().trim());
               const invSnap = await getDoc(invRef);
               
               if (invSnap.exists()) {
                  const invData = invSnap.data();
                  data = {
                    uid: currentUser.uid,
                    authUid: currentUser.uid,
                    name: currentUser.displayName || 'Platform User',
                    email: currentUser.email,
                    photoUrl: currentUser.photoURL || '',
                    role: invData.role || 'platform_engineer',
                    waNumber: '',
                    createdAt: new Date().toISOString()
                  } as UserProfile;
                  
                  // Create the user profile
                  const { setDoc, deleteDoc } = await import('firebase/firestore');
                  await setDoc(docRef, data);
                  // Remove invitation
                  await deleteDoc(invRef);
               }
            }

            if (!data) {
              // Coba cari apakah ada akun offline yang sudah diklaim menggunakan authUid ini
              const q = query(collection(db, 'users'), where('authUid', '==', currentUser.uid));
              const qSnap = await getDocs(q);
              if (!qSnap.empty) {
                data = { ...qSnap.docs[0].data(), uid: qSnap.docs[0].id } as UserProfile;
              }
            }
          }

          // Auto-claim pending tenant admin invitation (created after school WA activation)
          if (currentUser.email) {
            try {
              const emailKey = currentUser.email.toLowerCase().trim();
              const tenantInvRef = doc(db, 'tenant_admin_invitations', emailKey);
              const tenantInvSnap = await getDoc(tenantInvRef);
              if (tenantInvSnap.exists()) {
                const inv = tenantInvSnap.data();
                const { setDoc, deleteDoc } = await import('firebase/firestore');
                const now = Date.now();
                const targetUid = data?.uid || currentUser.uid;

                if (!data) {
                  data = {
                    uid: currentUser.uid,
                    authUid: currentUser.uid,
                    name: currentUser.displayName || inv.picName || 'Admin Sekolah',
                    email: currentUser.email,
                    photoUrl: currentUser.photoURL || '',
                    role: 'super_admin',
                    waNumber: inv.picWa || '',
                    createdAt: new Date().toISOString(),
                  } as UserProfile;
                  await setDoc(docRef, data);
                }

                if (inv.tenantId) {
                  const membershipId = `${inv.tenantId}_${targetUid}`;
                  await setDoc(doc(db, 'tenant_memberships', membershipId), {
                    id: membershipId,
                    userId: targetUid,
                    tenantId: inv.tenantId,
                    roles: ['super_admin'],
                    permissions: ['*'],
                    status: 'ACTIVE',
                    createdAt: now,
                    updatedAt: now,
                  });
                }

                await deleteDoc(tenantInvRef);
              }
            } catch (claimErr) {
              console.warn('Tenant admin invitation claim skipped:', claimErr);
            }
          }

          if (data) {
            setRealProfile(data);
            
            // Restore active role strictly if permitted by Enterprise RBAC (prevents cached 'admin' for pure super_admin)
            const savedRole = localStorage.getItem(`activeRole_${currentUser.uid}`) as UserRole;
            const userRoles = normalizeRoleList(data.role, data.additionalRoles);
            let finalRole = data.role;
            if (savedRole && canSwitchToRole(userRoles, savedRole)) {
              finalRole = savedRole;
            } else if (savedRole && savedRole !== data.role) {
              localStorage.setItem(`activeRole_${currentUser.uid}`, data.role || '');
            }
            
            setRealActiveRole(finalRole);
          } else {
            setRealProfile(null);
            setRealActiveRole(null);
            setPermissions([]);
          }
        } catch (error) {
          console.error("Error fetching profile", error);
          setRealProfile(null);
          setRealActiveRole(null);
          setPermissions([]);
        }
      } else {
        setRealProfile(null);
        setRealActiveRole(null);
        setSimProfile(null);
        setSimActiveRole(null);
        setPermissions([]);
      }
      setLoading(false);
    });
    return unsubscribe;
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user: effectiveUser,
        profile,
        realProfile,
        isImpersonating,
        impersonateUser,
        isPublicDemo,
        publicDemoRole,
        enterPublicDemo,
        switchPublicDemoRole,
        resetPublicDemo,
        exitPublicDemo,
        loading: effectiveLoading,
        activeRole,
        permissions,
        cbtCapabilities,
        refreshCbtAccess,
        switchRole,
        refreshProfile,
        hasPermission,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};
