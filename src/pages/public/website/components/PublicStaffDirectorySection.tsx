import React, { useEffect, useMemo, useState } from 'react';
import { GraduationCap, Users, ChevronDown, ChevronUp } from 'lucide-react';
import { TenantPublicProfile } from '../../../../domains/website/types';
import type {
  PublicStaffCategory,
  PublicStaffDirectoryItem,
} from '../../../../domains/website/publicStaffDirectoryUtils';

interface PublicStaffDirectorySectionProps {
  profile: TenantPublicProfile;
  headingFontClass: string;
}

export default function PublicStaffDirectorySection({
  profile,
  headingFontClass,
}: PublicStaffDirectorySectionProps) {
  const [staff, setStaff] = useState<PublicStaffDirectoryItem[]>([]);
  const [enabled, setEnabled] = useState<boolean>(false);
  const [sectionTitle, setSectionTitle] = useState<string>(
    profile.staffDirectoryTitle || 'Pendidik & Tenaga Kependidikan'
  );
  const [sectionSubtitle, setSectionSubtitle] = useState<string>(
    profile.staffDirectorySubtitle ||
      'Mengenal jajaran pimpinan, dewan guru, dan staf yang berdedikasi mendampingi peserta didik.'
  );
  const [loading, setLoading] = useState<boolean>(true);
  const [categoryFilter, setCategoryFilter] = useState<'all' | PublicStaffCategory>('all');
  const [showAll, setShowAll] = useState<boolean>(false);

  useEffect(() => {
    let cancelled = false;
    const loadDirectory = async () => {
      if (!profile.tenantId) {
        setLoading(false);
        return;
      }
      setLoading(true);
      try {
        const res = await fetch(
          `/api/public/school-staff-directory?tenantId=${encodeURIComponent(profile.tenantId)}`
        );
        const json = await res.json().catch(() => null);
        if (!cancelled && res.ok && json?.success) {
          setEnabled(Boolean(json.enabled));
          setStaff(Array.isArray(json.staff) ? json.staff : []);
          if (json.title) setSectionTitle(String(json.title));
          if (json.subtitle) setSectionSubtitle(String(json.subtitle));
        }
      } catch {
        // Silent fail on public homepage so rest of website renders cleanly
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void loadDirectory();
    return () => {
      cancelled = true;
    };
  }, [profile.tenantId]);

  const filteredStaff = useMemo(() => {
    if (categoryFilter === 'all') return staff;
    return staff.filter((s) => s.category === categoryFilter);
  }, [staff, categoryFilter]);

  const displayedStaff = showAll ? filteredStaff : filteredStaff.slice(0, 8);

  if (loading || !enabled || staff.length === 0) {
    return null;
  }

  const countByCat = {
    pimpinan: staff.filter((s) => s.category === 'pimpinan').length,
    guru: staff.filter((s) => s.category === 'guru').length,
    staf: staff.filter((s) => s.category === 'staf').length,
  };

  return (
    <section className="py-20 md:py-28 bg-slate-50/80 border-t border-gray-100">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-12">
          <div className="max-w-2xl">
            <div
              className="inline-flex items-center gap-1.5 text-xs font-bold tracking-widest uppercase mb-3"
              style={{ color: profile.primaryColor }}
            >
              <Users className="w-4 h-4" />
              <span>Profil Sumber Daya Pendidik</span>
            </div>
            <h2
              className={`${headingFontClass} text-3xl md:text-4xl font-extrabold text-gray-900 tracking-tight`}
            >
              {sectionTitle}
            </h2>
            {sectionSubtitle && (
              <p className="text-gray-600 text-base md:text-lg mt-3 leading-relaxed">
                {sectionSubtitle}
              </p>
            )}
          </div>

          {staff.length > 4 && (
            <div className="flex flex-wrap gap-2">
              {(
                [
                  { id: 'all', label: `Semua (${staff.length})` },
                  ...(countByCat.pimpinan > 0
                    ? [{ id: 'pimpinan' as const, label: `Pimpinan (${countByCat.pimpinan})` }]
                    : []),
                  ...(countByCat.guru > 0
                    ? [{ id: 'guru' as const, label: `Dewan Guru (${countByCat.guru})` }]
                    : []),
                  ...(countByCat.staf > 0
                    ? [{ id: 'staf' as const, label: `Staf & TU (${countByCat.staf})` }]
                    : []),
                ]
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setCategoryFilter(tab.id);
                    setShowAll(false);
                  }}
                  className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition-colors border ${
                    categoryFilter === tab.id
                      ? 'text-white border-transparent shadow-sm'
                      : 'bg-white text-gray-700 border-gray-200 hover:border-gray-300'
                  }`}
                  style={
                    categoryFilter === tab.id ? { backgroundColor: profile.primaryColor } : undefined
                  }
                >
                  {tab.label}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
          {displayedStaff.map((member) => (
            <article
              key={member.id}
              className="bg-white rounded-2xl border border-gray-100 shadow-sm hover:shadow-md transition-shadow overflow-hidden flex flex-col"
            >
              <div className="aspect-[4/4] bg-slate-100 relative overflow-hidden">
                {member.photoUrl ? (
                  <img
                    src={member.photoUrl}
                    alt={member.name}
                    loading="lazy"
                    className="w-full h-full object-cover object-top"
                  />
                ) : (
                  <div
                    className="w-full h-full flex items-center justify-center text-4xl font-bold text-white/90"
                    style={{ backgroundColor: `${profile.primaryColor}CC` }}
                  >
                    {member.name.charAt(0).toUpperCase()}
                  </div>
                )}
                <span
                  className="absolute bottom-3 left-3 px-2.5 py-1 rounded-lg text-[11px] font-bold text-white shadow-sm"
                  style={{ backgroundColor: profile.primaryColor }}
                >
                  {member.roleLabel}
                </span>
              </div>

              <div className="p-5 flex-1 flex flex-col">
                <h3 className={`${headingFontClass} text-base font-bold text-gray-900 leading-snug`}>
                  {member.name}
                </h3>
                {member.specialization && (
                  <div className="text-xs font-semibold text-gray-700 mt-1">
                    {member.specialization}
                  </div>
                )}
                {member.education && (
                  <div className="text-xs text-gray-500 mt-1 inline-flex items-center gap-1">
                    <GraduationCap className="w-3.5 h-3.5 shrink-0 text-gray-400" />
                    <span className="truncate">{member.education}</span>
                  </div>
                )}
                {member.bio && (
                  <p className="text-xs text-gray-600 mt-3 leading-relaxed line-clamp-3">
                    {member.bio}
                  </p>
                )}
              </div>
            </article>
          ))}
        </div>

        {filteredStaff.length > 8 && (
          <div className="mt-10 text-center">
            <button
              type="button"
              onClick={() => setShowAll((v) => !v)}
              className="px-6 py-2.5 rounded-xl bg-white border border-gray-200 hover:border-gray-300 text-sm font-semibold text-gray-800 inline-flex items-center gap-2 shadow-sm transition-colors"
            >
              {showAll ? (
                <>
                  <span>Tampilkan Lebih Ringkas</span>
                  <ChevronUp className="w-4 h-4" />
                </>
              ) : (
                <>
                  <span>Lihat Seluruh Pendidik ({filteredStaff.length})</span>
                  <ChevronDown className="w-4 h-4" />
                </>
              )}
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
