import React, { useState, useEffect } from 'react';
import { collection, query, getDocs, updateDoc, doc, where } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { Shield, UserPlus, Search, ShieldAlert, Code, Headphones } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import {
  PLATFORM_ROLE_KEYS,
  isPlatformAdminUser,
  resolvePlatformRole,
} from '../../foundation/security/platformRoles';
import { platformAuditService } from '../../foundation/audit/PlatformAuditService';

interface PlatformUser {
  id: string;
  name: string;
  email: string;
  primaryRole: string;
  additionalRoles: string[];
  platformRole: string; // 'platform_admin' | 'platform_engineer' | 'platform_support' | ''
  photoUrl: string;
}

const PLATFORM_ROLES: string[] = [...PLATFORM_ROLE_KEYS];

function extractPlatformRole(primaryRole?: string | null, additionalRoles?: string[]): string {
  return resolvePlatformRole({ role: primaryRole, additionalRoles }) || '';
}

export default function PlatformTeamPanel() {
  const { profile } = useAuth();
  const isPlatformAdmin = isPlatformAdminUser(profile);

  const [users, setUsers] = useState<PlatformUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  
  const [searchEmail, setSearchEmail] = useState('');
  const [searchResults, setSearchResults] = useState<PlatformUser[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [inviteRole, setInviteRole] = useState<'platform_admin' | 'platform_engineer' | 'platform_support'>('platform_engineer');

  const mapDocToPlatformUser = (docSnap: any): PlatformUser => {
    const data = docSnap.data();
    const primaryRole = data.role || 'user';
    const additionalRoles = Array.isArray(data.additionalRoles) ? data.additionalRoles : [];
    return {
      id: docSnap.id,
      name: data.name || data.displayName || 'Unnamed User',
      email: data.email || '',
      primaryRole,
      additionalRoles,
      platformRole: extractPlatformRole(primaryRole, additionalRoles),
      photoUrl: data.photoUrl || '',
    };
  };

  const loadPlatformTeam = async () => {
    setLoading(true);
    try {
      const usersRef = collection(db, 'users');
      const snapshot = await getDocs(query(usersRef));
      const allUsers = snapshot.docs.map(mapDocToPlatformUser);
      setUsers(allUsers.filter((u) => Boolean(u.platformRole)));
    } catch (err: any) {
      console.error(err);
      setError('Gagal memuat data tim platform.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadPlatformTeam();
  }, []);

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchEmail.trim()) return;
    
    setIsSearching(true);
    try {
      const usersRef = collection(db, 'users');
      const targetEmail = searchEmail.trim().toLowerCase();
      const q = query(usersRef, where('email', '==', searchEmail.trim()));
      const snapshot = await getDocs(q);
      
      let results = snapshot.docs.map(mapDocToPlatformUser);
      if (results.length === 0) {
        // Case-insensitive fallback scan
        const allSnap = await getDocs(query(usersRef));
        results = allSnap.docs
          .map(mapDocToPlatformUser)
          .filter((u) => u.email.toLowerCase().trim() === targetEmail);
      }
      setSearchResults(results);
    } catch (err: any) {
      console.error(err);
      alert('Gagal mencari user.');
    } finally {
      setIsSearching(false);
    }
  };

  const handleUpdateRole = async (targetUser: PlatformUser, newRole: string) => {
    if (!isPlatformAdmin) return;
    
    setUpdatingId(targetUser.id);
    try {
      const isPrimaryPlatformOrRegular =
        PLATFORM_ROLES.includes(targetUser.primaryRole) || targetUser.primaryRole === 'user';

      const cleanedAdditional = targetUser.additionalRoles.filter(
        (r) => !PLATFORM_ROLES.includes(r)
      );

      let updatePayload: Record<string, any>;
      if (isPrimaryPlatformOrRegular) {
        updatePayload = {
          role: newRole,
          additionalRoles: cleanedAdditional,
        };
      } else {
        // Preserve school role (e.g. super_admin / teacher / admin) and manage platform role in additionalRoles
        updatePayload = {
          additionalRoles:
            newRole === 'user'
              ? cleanedAdditional
              : [newRole, ...cleanedAdditional],
        };
      }

      await updateDoc(doc(db, 'users', targetUser.id), updatePayload);
      await platformAuditService.log({
        category: 'TEAM',
        action: newRole === 'user' ? 'PLATFORM_TEAM_REVOKED' : 'PLATFORM_TEAM_ROLE_UPDATED',
        summary:
          newRole === 'user'
            ? `Mencabut akses tim platform dari ${targetUser.name} (${targetUser.email})`
            : `Mengubah peran platform ${targetUser.name} (${targetUser.email}) menjadi ${newRole}`,
        severity: newRole === 'platform_admin' || newRole === 'user' ? 'CRITICAL' : 'WARNING',
        targetId: targetUser.id,
        targetLabel: targetUser.email,
        metadata: { previousRole: targetUser.platformRole || 'none', nextRole: newRole },
      });
      await loadPlatformTeam();
      setSearchResults((prev) =>
        prev.map((u) =>
          u.id === targetUser.id
            ? {
                ...u,
                primaryRole: isPrimaryPlatformOrRegular ? newRole : u.primaryRole,
                additionalRoles: updatePayload.additionalRoles,
                platformRole: newRole === 'user' ? '' : newRole,
              }
            : u
        )
      );
    } catch (err: any) {
      console.error(err);
      alert('Gagal mengupdate role: ' + err.message);
    } finally {
      setUpdatingId(null);
    }
  };

  const RoleBadge = ({ role }: { role: string }) => {
    if (role === 'platform_admin') return <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-xs font-medium bg-neutral-900 text-white"><ShieldAlert className="w-3.5 h-3.5" strokeWidth={1.5} /> Admin platform</span>;
    if (role === 'platform_engineer') return <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-xs font-medium bg-blue-50 text-blue-800 border border-blue-200/80"><Code className="w-3.5 h-3.5" strokeWidth={1.5} /> Teknisi platform</span>;
    if (role === 'platform_support') return <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-xs font-medium bg-emerald-50 text-emerald-800 border border-emerald-200/80"><Headphones className="w-3.5 h-3.5" strokeWidth={1.5} /> Support platform</span>;
    return <span className="inline-flex items-center px-2 py-0.5 rounded-md text-xs font-medium bg-neutral-100 text-neutral-700 border border-neutral-900/[0.08]">Pengguna biasa</span>;
  };

  if (!isPlatformAdmin) {
    return (
      <div className="bg-white rounded-2xl shadow-[0_1px_2px_rgba(0,0,0,0.04)] border border-neutral-900/[0.08] p-8 text-center text-neutral-500">
        <ShieldAlert className="w-10 h-10 text-neutral-400 mx-auto mb-3" strokeWidth={1.5} />
        <h3 className="text-base font-semibold text-neutral-900 mb-1">Akses dibatasi</h3>
        <p className="text-sm">Hanya Platform Admin yang dapat mengelola tim platform.</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-2xl shadow-[0_1px_2px_rgba(0,0,0,0.04)] border border-neutral-900/[0.08] p-6">
        <h3 className="text-base font-semibold text-neutral-900 flex items-center gap-2 mb-4">
          <Shield className="w-4 h-4 text-neutral-500" strokeWidth={1.5} />
          Tim platform (SaaS internal)
        </h3>
        
        {loading ? (
          <div className="space-y-3">
            <div className="h-12 bg-neutral-100 rounded-lg" />
            <div className="h-12 bg-neutral-100 rounded-lg" />
          </div>
        ) : error ? (
          <div className="text-red-600 text-sm">{error}</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-neutral-900/[0.08] text-xs text-neutral-500">
                  <th className="pb-3 font-medium">Nama / email</th>
                  <th className="pb-3 font-medium">Peran platform</th>
                  <th className="pb-3 font-medium text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-900/[0.06]">
                {users.map(u => (
                  <tr key={u.id}>
                    <td className="py-3">
                      <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-full bg-neutral-100 text-neutral-700 border border-neutral-900/[0.08] flex items-center justify-center font-medium text-sm flex-shrink-0 overflow-hidden">
                          {u.photoUrl ? <img src={u.photoUrl} alt="" className="w-8 h-8 object-cover" /> : u.name.charAt(0).toUpperCase()}
                        </div>
                        <div>
                          <div className="font-medium text-neutral-900 text-sm">{u.name}</div>
                          <div className="text-neutral-500 text-xs">
                            {u.email}
                            {!PLATFORM_ROLES.includes(u.primaryRole) && (
                              <span className="ml-2 font-mono text-xs text-neutral-400">
                                ({u.primaryRole})
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="py-3">
                      <RoleBadge role={u.platformRole} />
                    </td>
                    <td className="py-3 text-right">
                      {updatingId === u.id ? (
                         <span className="text-xs text-neutral-500">Memperbarui...</span>
                      ) : (
                        <select 
                          value={u.platformRole}
                          onChange={(e) => handleUpdateRole(u, e.target.value)}
                          className="text-sm border border-neutral-300 rounded-lg px-2.5 py-1.5 text-neutral-800 focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20 bg-white"
                        >
                          <option value="platform_admin">Set sbg Admin Platform</option>
                          <option value="platform_engineer">Set sbg Teknisi Platform</option>
                          <option value="platform_support">Set sbg Support Platform</option>
                          <option value="user">Cabut Akses Platform</option>
                        </select>
                      )}
                    </td>
                  </tr>
                ))}
                {users.length === 0 && (
                  <tr>
                    <td colSpan={3} className="py-6 text-center text-sm text-neutral-500">
                      Belum ada tim platform yang terdaftar.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="bg-white rounded-2xl shadow-[0_1px_2px_rgba(0,0,0,0.04)] border border-neutral-900/[0.08] p-6">
        <h3 className="text-base font-semibold text-neutral-900 flex items-center gap-2 mb-1.5">
          <UserPlus className="w-4 h-4 text-neutral-500" strokeWidth={1.5} />
          Undang atau tambah anggota tim
        </h3>
        <p className="text-sm text-neutral-500 mb-4 max-w-2xl leading-relaxed">
          Cari email pengguna yang sudah pernah login ke sistem melalui halaman SaaS Login. Jika ditemukan, Anda dapat mengangkat mereka menjadi bagian dari Tim Platform tanpa menghapus peran sekolah mereka.
        </p>

        <form onSubmit={handleSearch} className="flex flex-wrap gap-2.5 mb-6">
          <div className="relative flex-1 min-w-[240px] max-w-md">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" strokeWidth={1.5} />
            <input 
              type="email" 
              required
              placeholder="Alamat email"
              value={searchEmail}
              onChange={e => setSearchEmail(e.target.value)}
              className="pl-9 pr-3.5 py-2 w-full border border-neutral-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 text-sm"
            />
          </div>
          <button 
            type="submit" 
            disabled={isSearching}
            className="px-4 py-2 bg-blue-700 text-white rounded-lg text-sm font-medium hover:bg-blue-800 disabled:opacity-50 transition-colors duration-150"
          >
            {isSearching ? 'Mencari...' : 'Cari pengguna'}
          </button>
        </form>

        {searchResults.length > 0 ? (
          <div className="border border-neutral-900/[0.08] rounded-xl overflow-hidden">
            <table className="w-full text-left border-collapse">
              <thead className="bg-neutral-50">
                <tr className="border-b border-neutral-900/[0.08] text-xs text-neutral-500">
                  <th className="px-4 py-3 font-medium">Hasil pencarian</th>
                  <th className="px-4 py-3 font-medium">Status saat ini</th>
                  <th className="px-4 py-3 font-medium text-right">Aksi jabatan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-900/[0.06] bg-white">
                {searchResults.map(u => (
                  <tr key={u.id}>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-full bg-neutral-100 text-neutral-700 border border-neutral-900/[0.08] flex items-center justify-center font-medium text-sm flex-shrink-0 overflow-hidden">
                          {u.photoUrl ? <img src={u.photoUrl} alt="" className="w-8 h-8 object-cover" /> : u.name.charAt(0).toUpperCase()}
                        </div>
                        <div>
                          <div className="font-medium text-neutral-900 text-sm">{u.name}</div>
                          <div className="text-neutral-500 text-xs">{u.email}</div>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <RoleBadge role={u.platformRole} />
                    </td>
                    <td className="px-4 py-3 text-right">
                      {updatingId === u.id ? (
                         <span className="text-xs text-neutral-500">Memperbarui...</span>
                      ) : (
                        <select 
                          value={u.platformRole}
                          onChange={(e) => handleUpdateRole(u, e.target.value)}
                          className="text-sm border border-neutral-300 rounded-lg px-2.5 py-1.5 text-neutral-800 focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20 bg-white"
                        >
                          <option value="" disabled>Pilih jabatan...</option>
                          <option value="platform_admin">Angkat sbg Admin Platform</option>
                          <option value="platform_engineer">Angkat sbg Teknisi Platform</option>
                          <option value="platform_support">Angkat sbg Support Platform</option>
                        </select>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : searchEmail && !isSearching && (
           <div className="bg-neutral-50 border border-neutral-900/[0.08] rounded-xl p-6 text-center">
             <div className="w-10 h-10 bg-white border border-neutral-900/[0.08] rounded-lg flex items-center justify-center mx-auto mb-3">
                <Search className="w-4 h-4 text-neutral-500" strokeWidth={1.5} />
             </div>
             <h4 className="text-neutral-900 font-semibold text-sm mb-1">Pengguna tidak ditemukan</h4>
             <p className="text-neutral-500 text-sm mb-4">Email <strong className="font-medium text-neutral-800">{searchEmail}</strong> belum terdaftar di sistem.</p>
             <div className="flex flex-wrap items-center justify-center gap-2">
               <select
                 value={inviteRole}
                 onChange={(e) => setInviteRole(e.target.value as any)}
                 className="border border-neutral-300 bg-white rounded-lg px-3 py-2 text-sm text-neutral-800"
               >
                 <option value="platform_admin">Admin Platform</option>
                 <option value="platform_engineer">Teknisi Platform</option>
                 <option value="platform_support">Support Platform</option>
               </select>
               <button 
                  type="button"
                  onClick={async () => {
                    try {
                      const { setDoc, doc } = await import('firebase/firestore');
                      await setDoc(doc(db, 'platform_invitations', searchEmail.toLowerCase().trim()), {
                        email: searchEmail.toLowerCase().trim(),
                        role: inviteRole,
                        createdAt: new Date().toISOString()
                      });
                      await platformAuditService.log({
                        category: 'TEAM',
                        action: 'PLATFORM_TEAM_INVITED',
                        summary: `Membuat undangan tim platform (${inviteRole}) untuk ${searchEmail.toLowerCase().trim()}`,
                        severity: 'INFO',
                        targetLabel: searchEmail.toLowerCase().trim(),
                        metadata: { email: searchEmail.toLowerCase().trim(), role: inviteRole },
                      });
                      alert(`Undangan (${inviteRole}) berhasil dibuat. Silakan minta pemilik email ${searchEmail} untuk login.`);
                    } catch (e: any) {
                      alert('Gagal membuat undangan: ' + e.message);
                    }
                  }}
                  className="px-4 py-2 bg-blue-700 text-white rounded-lg text-sm font-medium hover:bg-blue-800 transition-colors duration-150"
               >
                  Kirim undangan pre-register
               </button>
             </div>
           </div>
        )}
      </div>
    </div>
  );
}
