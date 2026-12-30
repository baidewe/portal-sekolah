import React, { useEffect, useMemo, useState } from 'react';
import { collection, getDocs } from 'firebase/firestore';
import {
  Users,
  Eye,
  EyeOff,
  ShieldCheck,
  Save,
  Search,
  CheckCircle2,
  Lock,
  ExternalLink,
} from 'lucide-react';
import { db } from '../../../../lib/firebase';
import { useAuth } from '../../../../contexts/AuthContext';
import { useTenant } from '../../../../foundation/tenant/TenantContext';
import { websiteService } from '../../../../domains/website/services/WebsiteService';
import { TenantPublicProfile } from '../../../../domains/website/types';
import { resolveSectionConfig } from '../../../../domains/website/templates/templateRegistry';

interface CmsStaffRow {
  uid: string;
  name: string;
  photoUrl: string;
  roleLabel: string;
  specialization: string;
  education: string;
  bio: string;
  teacherConsented: boolean;
  sortRank: number;
}

const ROLE_META: Record<string, { label: string; rank: number }> = {
  admin: { label: 'Kepala Sekolah', rank: 1 },
  curriculum: { label: 'Waka Kurikulum', rank: 2 },
  teacher: { label: 'Guru Mata Pelajaran', rank: 3 },
  tu: { label: 'Tata Usaha', rank: 4 },
  bendahara: { label: 'Bendahara Sekolah', rank: 5 },
  admission_staff: { label: 'Panitia PPDB', rank: 6 },
};

export default function StaffDirectoryCmsTab() {
  const { hasPermission } = useAuth();
  const { activeTenant, securityContext } = useTenant();
  const tenantId = activeTenant?.id || 'default';
  const canManage = hasPermission('website:manage');

  const [siteProfile, setSiteProfile] = useState<TenantPublicProfile | null>(null);
  const [showTeachers, setShowTeachers] = useState<boolean>(true);
  const [title, setTitle] = useState<string>('Pendidik & Tenaga Kependidikan');
  const [subtitle, setSubtitle] = useState<string>(
    'Mengenal jajaran pimpinan, dewan guru, dan staf yang berdedikasi mendampingi peserta didik.'
  );
  const [hiddenUids, setHiddenUids] = useState<string[]>([]);
  const [staffRows, setStaffRows] = useState<CmsStaffRow[]>([]);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(true);
  const [saving, setSaving] = useState<boolean>(false);
  const [savedNotice, setSavedNotice] = useState<string>('');

  const loadData = async () => {
    if (!activeTenant) return;
    setLoading(true);
    try {
      const [profileRes, usersSnap] = await Promise.all([
        websiteService.getTenantProfile(activeTenant.id),
        getDocs(collection(db, 'users')).catch(() => null),
      ]);

      if (profileRes.isSuccess) {
        const tp = profileRes.getValue();
        setSiteProfile(tp);
        const sc = resolveSectionConfig(tp);
        setShowTeachers(sc.showTeachers);
        setTitle(tp.staffDirectoryTitle || 'Pendidik & Tenaga Kependidikan');
        setSubtitle(
          tp.staffDirectorySubtitle ||
            'Mengenal jajaran pimpinan, dewan guru, dan staf yang berdedikasi mendampingi peserta didik.'
        );
        setHiddenUids(Array.isArray(tp.hiddenStaffUids) ? tp.hiddenStaffUids.map(String) : []);
      }

      const rows: CmsStaffRow[] = [];
      if (usersSnap) {
        usersSnap.docs.forEach((d) => {
          const u = d.data() as any;
          const uid = String(u.uid || d.id);
          if (tenantId && tenantId !== 'default' && u.tenantId && String(u.tenantId) !== tenantId) {
            return;
          }
          const status = String(u.status || 'active').toLowerCase();
          if (status === 'inactive' || status === 'suspended' || status === 'deleted' || u.isVirtual === true) {
            return;
          }
          const roleCandidates = [
            String(u.role || ''),
            ...(Array.isArray(u.additionalRoles) ? u.additionalRoles.map(String) : []),
          ].filter(Boolean);
          const matched = roleCandidates
            .map((r) => ROLE_META[r])
            .filter(Boolean)
            .sort((a, b) => a.rank - b.rank)[0];
          if (!matched) return;

          const name = String(u.name || u.displayName || '').trim();
          if (!name) return;

          rows.push({
            uid,
            name,
            photoUrl: String(u.photoUrl || '').trim(),
            roleLabel: matched.label,
            specialization: String(u.specialization || '').trim(),
            education: String(u.education || '').trim(),
            bio: String(u.bio || '').trim(),
            teacherConsented: u.showOnPublicWebsite !== false,
            sortRank: matched.rank,
          });
        });
      }

      rows.sort((a, b) => {
        if (a.sortRank !== b.sortRank) return a.sortRank - b.sortRank;
        return a.name.localeCompare(b.name, 'id');
      });
      setStaffRows(rows);
    } catch (err) {
      console.error('[StaffDirectoryCmsTab] load error:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTenant?.id]);

  const hiddenSet = useMemo(() => new Set(hiddenUids), [hiddenUids]);

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return staffRows;
    return staffRows.filter(
      (r) =>
        r.name.toLowerCase().includes(q) ||
        r.roleLabel.toLowerCase().includes(q) ||
        r.specialization.toLowerCase().includes(q) ||
        r.education.toLowerCase().includes(q)
    );
  }, [staffRows, searchQuery]);

  const visibleOnPublicCount = useMemo(() => {
    if (!showTeachers) return 0;
    return staffRows.filter((r) => r.teacherConsented && !hiddenSet.has(r.uid)).length;
  }, [staffRows, hiddenSet, showTeachers]);

  const toggleStaffVisibility = (uid: string) => {
    if (!canManage) return;
    setHiddenUids((prev) =>
      prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid]
    );
  };

  const handleSave = async () => {
    if (!securityContext || !activeTenant || !canManage) return;
    setSaving(true);
    setSavedNotice('');
    try {
      const nextSectionConfig = {
        ...resolveSectionConfig(siteProfile),
        showTeachers,
      };
      const patch = {
        sectionConfig: nextSectionConfig,
        staffDirectoryTitle: title.trim() || 'Pendidik & Tenaga Kependidikan',
        staffDirectorySubtitle: subtitle.trim(),
        hiddenStaffUids: hiddenUids,
      };
      const res = await websiteService.updateTenantProfile(securityContext, patch);
      if (res.isSuccess) {
        setSiteProfile((prev) => (prev ? { ...prev, ...patch } : prev));
        setSavedNotice('Pengaturan Direktori Pendidik website publik berhasil disimpan.');
        window.setTimeout(() => setSavedNotice(''), 4000);
      } else {
        alert('Gagal menyimpan pengaturan direktori: ' + (res as any).getError?.());
      }
    } catch (err) {
      console.error(err);
      alert('Terjadi kesalahan saat menyimpan pengaturan direktori.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="bg-white rounded-xl border border-gray-100 p-8 text-center text-sm text-gray-500">
        Memuat data Direktori Pendidik &amp; PTK...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Master Control & Heading Settings */}
      <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-gray-100 pb-4">
          <div>
            <h3 className="text-lg font-bold text-gray-900 flex items-center gap-2">
              <Users className="w-5 h-5 text-blue-600" />
              Direktori Pendidik &amp; Tenaga Kependidikan (Otomatis dari Profil PTK)
            </h3>
            <p className="text-xs text-gray-500 mt-1">
              Terhubung langsung ke profil mandiri Guru &amp; Staf dengan <strong>Kontrol Ganda</strong> (Izin PTK + Kurasi Sekolah). Data sensitif seperti email, WA, NIP/NUPTK, alamat, dan tanda tangan tidak pernah diekspos ke publik.
            </p>
          </div>
          {activeTenant && (
            <a
              href={`/school/${activeTenant.id}`}
              target="_blank"
              rel="noreferrer"
              className="px-3 py-1.5 rounded-lg border border-gray-200 text-xs font-semibold text-gray-700 hover:bg-gray-50 inline-flex items-center gap-1.5"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>Lihat di Website</span>
            </a>
          )}
        </div>

        {/* Privacy & Live Count Banner */}
        <div className="p-3.5 rounded-xl bg-emerald-50/70 border border-emerald-200 flex flex-wrap items-center justify-between gap-2 text-xs text-emerald-900">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>
              <strong>{visibleOnPublicCount} dari {staffRows.length} PTK</strong> aktif tampil di website publik sekolah (Zero-PII: hanya Nama, Pasfoto, Peran, Bidang Studi, Pendidikan &amp; Bio singkat).
            </span>
          </div>
          <label className="inline-flex items-center gap-2 font-bold cursor-pointer bg-white px-3 py-1.5 rounded-lg border border-emerald-200">
            <input
              type="checkbox"
              disabled={!canManage}
              checked={showTeachers}
              onChange={(e) => setShowTeachers(e.target.checked)}
              className="rounded text-blue-600 focus:ring-blue-500"
            />
            <span>Aktifkan Seksi di Beranda Website</span>
          </label>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
          <div>
            <label className="block text-xs font-semibold text-gray-700 mb-1">
              Judul Seksi Direktori di Website
            </label>
            <input
              type="text"
              disabled={!canManage}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Pendidik & Tenaga Kependidikan"
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 outline-none disabled:bg-gray-50"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-gray-700 mb-1">
              Subjudul Singkat
            </label>
            <input
              type="text"
              disabled={!canManage}
              value={subtitle}
              onChange={(e) => setSubtitle(e.target.value)}
              placeholder="Mengenal jajaran pimpinan, dewan guru, dan staf sekolah..."
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 outline-none disabled:bg-gray-50"
            />
          </div>
        </div>

        {savedNotice && (
          <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            <span>{savedNotice}</span>
          </div>
        )}

        {canManage && (
          <div className="flex justify-end">
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSave()}
              className="px-5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-bold inline-flex items-center gap-2 disabled:opacity-50"
            >
              <Save className="w-4 h-4" />
              <span>{saving ? 'Menyimpan...' : 'Simpan Pengaturan Direktori'}</span>
            </button>
          </div>
        )}
      </div>

      {/* Curated PTK Table */}
      <div className="bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden">
        <div className="p-4 border-b border-gray-100 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h4 className="font-bold text-gray-900 text-sm">Daftar PTK &amp; Kurasi Tampilan Publik</h4>
            <p className="text-xs text-gray-500">
              Jika guru mematikan izin di profil pribadinya, sekolah tidak dapat memaksa menampilkannya.
            </p>
          </div>
          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari nama, peran, bidang studi..."
              className="w-full pl-9 pr-3 py-1.5 border border-gray-300 rounded-lg text-xs outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-gray-50 border-b border-gray-200 text-xs text-gray-600">
              <tr>
                <th className="px-4 py-3 font-semibold">Pendidik / Staf</th>
                <th className="px-4 py-3 font-semibold">Peran &amp; Bidang Studi</th>
                <th className="px-4 py-3 font-semibold">Izin Pribadi PTK</th>
                <th className="px-4 py-3 font-semibold text-right">Kurasi CMS Sekolah</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 text-xs">
              {filteredRows.map((row) => {
                const isHiddenByCms = hiddenSet.has(row.uid);
                const isPublished = showTeachers && row.teacherConsented && !isHiddenByCms;
                return (
                  <tr key={row.uid} className="hover:bg-gray-50/70">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <div className="w-9 h-11 rounded-lg overflow-hidden bg-gray-100 border border-gray-200 flex items-center justify-center font-bold text-gray-500 shrink-0">
                          {row.photoUrl ? (
                            <img src={row.photoUrl} alt={row.name} className="w-full h-full object-cover" />
                          ) : (
                            row.name.charAt(0).toUpperCase()
                          )}
                        </div>
                        <div>
                          <div className="font-bold text-gray-900 text-sm">{row.name}</div>
                          <div className="text-gray-500">{row.education || 'Pendidikan belum diisi'}</div>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-gray-800">{row.roleLabel}</div>
                      <div className="text-gray-500">{row.specialization || '-'}</div>
                    </td>
                    <td className="px-4 py-3">
                      {row.teacherConsented ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 font-semibold">
                          <CheckCircle2 className="w-3 h-3" /> Mengizinkan
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-gray-100 border border-gray-200 text-gray-600 font-semibold">
                          <Lock className="w-3 h-3" /> Privat (Menolak)
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {!row.teacherConsented ? (
                        <span className="text-gray-400 italic">Tidak tampil (izin privat)</span>
                      ) : (
                        <button
                          type="button"
                          disabled={!canManage}
                          onClick={() => toggleStaffVisibility(row.uid)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 border transition-colors disabled:opacity-50 ${
                            isHiddenByCms
                              ? 'bg-gray-50 text-gray-600 border-gray-300 hover:bg-gray-100'
                              : isPublished
                                ? 'bg-blue-50 text-blue-700 border-blue-200 hover:bg-blue-100'
                                : 'bg-amber-50 text-amber-800 border-amber-200'
                          }`}
                        >
                          {isHiddenByCms ? (
                            <>
                              <EyeOff className="w-3.5 h-3.5" /> Disembunyikan CMS
                            </>
                          ) : (
                            <>
                              <Eye className="w-3.5 h-3.5" /> {showTeachers ? 'Tampil di Web' : 'Siap Tampil (Seksi Off)'}
                            </>
                          )}
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
              {filteredRows.length === 0 && (
                <tr>
                  <td colSpan={4} className="px-4 py-8 text-center text-gray-500">
                    Belum ada data PTK ditemukan.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
