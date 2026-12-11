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
    if (role === 'platform_admin') return <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-purple-100 text-purple-800"><ShieldAlert className="w-3 h-3 mr-1"/> Admin Platform</span>;
    if (role === 'platform_engineer') return <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-blue-100 text-blue-800"><Code className="w-3 h-3 mr-1"/> Teknisi Platform</span>;
    if (role === 'platform_support') return <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-green-100 text-green-800"><Headphones className="w-3 h-3 mr-1"/> Support Platform</span>;
    return <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-gray-100 text-gray-800">Regular User</span>;
  };

  if (!isPlatformAdmin) {
    return (
      <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-8 text-center text-gray-500">
        <ShieldAlert className="w-12 h-12 text-red-300 mx-auto mb-4" />
        <h3 className="text-lg font-medium text-gray-900 mb-2">Akses Dibatasi</h3>
        <p>Hanya Platform Admin yang dapat mengelola tim platform.</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
        <h3 className="text-lg font-bold text-gray-900 flex items-center mb-4">
          <Shield className="w-5 h-5 text-indigo-600 mr-2" />
          Tim Platform (SaaS Internal)
        </h3>
        
        {loading ? (
          <div className="animate-pulse space-y-4">
            <div className="h-12 bg-gray-100 rounded-lg"></div>
            <div className="h-12 bg-gray-100 rounded-lg"></div>
          </div>
        ) : error ? (
          <div className="text-red-500 text-sm">{error}</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-gray-200 text-sm text-gray-500">
                  <th className="pb-3 font-medium">Nama / Email</th>
                  <th className="pb-3 font-medium">Role Platform</th>
                  <th className="pb-3 font-medium text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {users.map(u => (
                  <tr key={u.id}>
                    <td className="py-3">
                      <div className="flex items-center">
                        <div className="w-8 h-8 rounded-full bg-indigo-100 text-indigo-700 flex items-center justify-center font-bold mr-3 flex-shrink-0">
                          {u.photoUrl ? <img src={u.photoUrl} alt="" className="w-8 h-8 rounded-full" /> : u.name.charAt(0).toUpperCase()}
                        </div>
                        <div>
                          <div className="font-medium text-gray-900 text-sm">{u.name}</div>
                          <div className="text-gray-500 text-xs">
                            {u.email}
                            {!PLATFORM_ROLES.includes(u.primaryRole) && (
                              <span className="ml-2 text-[11px] text-gray-400">
                                (Role sekolah: {u.primaryRole})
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
                         <span className="text-xs text-indigo-500">Updating...</span>
                      ) : (
                        <select 
                          value={u.platformRole}
                          onChange={(e) => handleUpdateRole(u, e.target.value)}
                          className="text-sm border border-gray-300 rounded-md px-2 py-1 shadow-sm focus:border-indigo-500 focus:ring-indigo-500 bg-white"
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
                    <td colSpan={3} className="py-6 text-center text-sm text-gray-500">
                      Belum ada tim platform yang terdaftar.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
        <h3 className="text-lg font-bold text-gray-900 flex items-center mb-2">
          <UserPlus className="w-5 h-5 text-indigo-600 mr-2" />
          Undang / Tambah Anggota Tim
        </h3>
        <p className="text-sm text-gray-500 mb-4">
          Cari email pengguna yang sudah pernah login ke sistem (melalui halaman SaaS Login). Jika ditemukan, Anda dapat mengangkat mereka menjadi bagian dari Tim Platform tanpa menghapus role sekolah mereka.
        </p>

        <form onSubmit={handleSearch} className="flex gap-3 mb-6">
          <div className="relative flex-1 max-w-md">
            <Search className="w-5 h-5 absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400" />
            <input 
              type="email" 
              required
              placeholder="Masukkan alamat email lengkap..."
              value={searchEmail}
              onChange={e => setSearchEmail(e.target.value)}
              className="pl-10 pr-4 py-2 w-full border border-gray-300 rounded-lg focus:ring-indigo-500 focus:border-indigo-500 text-sm"
            />
          </div>
          <button 
            type="submit" 
            disabled={isSearching}
            className="px-4 py-2 bg-indigo-600 text-white rounded-lg text-sm font-medium hover:bg-indigo-700 disabled:opacity-50"
          >
            {isSearching ? 'Mencari...' : 'Cari Pengguna'}
          </button>
        </form>

        {searchResults.length > 0 ? (
          <div className="border border-gray-200 rounded-lg overflow-hidden">
            <table className="w-full text-left border-collapse">
              <thead className="bg-gray-50">
                <tr className="border-b border-gray-200 text-xs text-gray-500 uppercase tracking-wider">
                  <th className="px-4 py-3 font-medium">Hasil Pencarian</th>
                  <th className="px-4 py-3 font-medium">Status Saat Ini</th>
                  <th className="px-4 py-3 font-medium text-right">Aksi Angkat Jabatan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 bg-white">
                {searchResults.map(u => (
                  <tr key={u.id}>
                    <td className="px-4 py-3">
                      <div className="flex items-center">
                        <div className="w-8 h-8 rounded-full bg-gray-100 text-gray-700 flex items-center justify-center font-bold mr-3 flex-shrink-0">
                          {u.photoUrl ? <img src={u.photoUrl} alt="" className="w-8 h-8 rounded-full" /> : u.name.charAt(0).toUpperCase()}
                        </div>
                        <div>
                          <div className="font-medium text-gray-900 text-sm">{u.name}</div>
                          <div className="text-gray-500 text-xs">{u.email}</div>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <RoleBadge role={u.platformRole} />
                    </td>
                    <td className="px-4 py-3 text-right">
                      {updatingId === u.id ? (
                         <span className="text-xs text-indigo-500">Updating...</span>
                      ) : (
                        <select 
                          value={u.platformRole}
                          onChange={(e) => handleUpdateRole(u, e.target.value)}
                          className="text-sm border border-gray-300 rounded-md px-2 py-1 shadow-sm focus:border-indigo-500 focus:ring-indigo-500 bg-white"
                        >
                          <option value="" disabled>Pilih Jabatan...</option>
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
           <div className="bg-gray-50 border border-gray-200 rounded-lg p-6 text-center">
             <div className="w-12 h-12 bg-gray-200 rounded-full flex items-center justify-center mx-auto mb-3">
                <Search className="w-6 h-6 text-gray-500" />
             </div>
             <h4 className="text-gray-900 font-medium mb-1">Pengguna Tidak Ditemukan</h4>
             <p className="text-gray-500 text-sm mb-4">Email <strong>{searchEmail}</strong> belum pernah terdaftar di sistem sama sekali.</p>
             <div className="flex flex-wrap items-center justify-center gap-2">
               <select
                 value={inviteRole}
                 onChange={(e) => setInviteRole(e.target.value as any)}
                 className="border border-gray-300 bg-white rounded-lg px-3 py-2 text-sm"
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
                      alert(`Undangan (${inviteRole}) berhasil dibuat! Silakan minta pemilik email ${searchEmail} untuk login.`);
                    } catch (e: any) {
                      alert('Gagal membuat undangan: ' + e.message);
                    }
                  }}
                  className="px-4 py-2 bg-indigo-100 text-indigo-700 rounded-lg text-sm font-medium hover:bg-indigo-200"
               >
                  Kirim Undangan Otomatis (Pre-Register)
               </button>
             </div>
           </div>
        )}
      </div>
    </div>
  );
}
