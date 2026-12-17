import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, BookOpen, Calendar, Info, Building2, CheckCircle2 } from 'lucide-react';
import { HomeTemplateProps } from './types';

/**
 * Classic Academic Template — Structured, bright, dignified 2-column institutional layout.
 */
export default function ClassicAcademicHome({
  profile,
  basePath,
  isPpdbActive,
  headingFontClass,
  sections,
  news,
  programs,
  facilities,
  loading,
}: HomeTemplateProps) {
  const primary = profile.primaryColor || '#1e3a8a';
  const accent = profile.accentColor || '#2563eb';

  return (
    <div className="bg-white text-slate-900">
      {/* Split 2-Column Formal Hero */}
      <section className="bg-slate-50 border-b border-slate-200 py-16 md:py-24">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
          <div className="lg:col-span-6 space-y-6">
            {(() => {
              const badgeName = (profile.officialName || profile.schoolName || '').trim();
              const norm = (s: string) =>
                s.toLowerCase().replace(/\bsmas\b/g, 'sma').replace(/\bsmps\b/g, 'smp').replace(/[^a-z0-9]/g, '');
              const heroNorm = norm(profile.heroTitle || '');
              const badgeNorm = norm(badgeName);
              const isDuplicateTitle =
                !badgeNorm || heroNorm === badgeNorm || heroNorm.includes(badgeNorm) || badgeNorm.includes(heroNorm);
              if (isDuplicateTitle) return null;
              return (
                <div
                  className="inline-flex items-center gap-2 px-3 py-1 rounded-md text-xs font-bold uppercase tracking-wider border"
                  style={{ color: primary, borderColor: `${primary}35`, backgroundColor: `${primary}0a` }}
                >
                  {badgeName}
                </div>
              );
            })()}
            <h1 className={`${headingFontClass} text-4xl sm:text-5xl font-bold leading-tight text-slate-900`}>
              {profile.heroTitle}
            </h1>
            <p className="text-lg text-slate-600 leading-relaxed">{profile.heroSubtitle}</p>
            <div className="flex flex-wrap gap-3 pt-2">
              {isPpdbActive && (
                <Link
                  to={`${basePath}/ppdb`}
                  className="inline-flex items-center px-6 py-3.5 rounded-lg text-sm font-bold text-white shadow-sm hover:opacity-95 transition-opacity"
                  style={{ backgroundColor: primary }}
                >
                  Info Pendaftaran PPDB
                  <ArrowRight className="w-4 h-4 ml-2" />
                </Link>
              )}
              <Link
                to={`${basePath}/halaman/profil`}
                className="inline-flex items-center px-6 py-3.5 rounded-lg text-sm font-bold border border-slate-300 text-slate-800 bg-white hover:bg-slate-100 transition-colors"
              >
                Profil Sekolah
              </Link>
            </div>
          </div>
          <div className="lg:col-span-6">
            <div className="rounded-2xl overflow-hidden border-4 border-white shadow-2xl aspect-[16/11] bg-slate-200 relative">
              {profile.heroImage ? (
                <img src={profile.heroImage} alt={profile.schoolName} className="w-full h-full object-cover" />
              ) : (
                <div
                  className="w-full h-full flex flex-col items-center justify-center p-8 text-white text-center"
                  style={{ backgroundColor: primary }}
                >
                  {profile.logoUrl && (
                    <img src={profile.logoUrl} alt={profile.shortName} className="h-20 w-auto bg-white rounded-xl p-2 mb-4" />
                  )}
                  <div className={`${headingFontClass} text-2xl font-bold`}>{profile.schoolName}</div>
                  <div className="text-xs opacity-80 mt-1">{profile.address}</div>
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Principal Welcome */}
      {sections.showWelcome && profile.principalWelcome && (
        <section className="py-16 md:py-20 bg-white">
          <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="p-8 md:p-10 rounded-xl border-l-4 bg-slate-50 border border-slate-200" style={{ borderLeftColor: primary }}>
              <span className="text-xs font-bold uppercase tracking-widest" style={{ color: accent }}>
                Sambutan Kepala Sekolah
              </span>
              <blockquote className={`${headingFontClass} text-xl md:text-2xl text-slate-800 leading-relaxed mt-3`}>
                "{profile.principalWelcome}"
              </blockquote>
            </div>
          </div>
        </section>
      )}

      {/* Programs */}
      {sections.showPrograms && !loading && programs.length > 0 && (
        <section className="py-16 md:py-20 bg-slate-50 border-y border-slate-200">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="text-center max-w-2xl mx-auto mb-12">
              <h2 className={`${headingFontClass} text-3xl font-bold text-slate-900`}>Program Pendidikan</h2>
              <p className="text-slate-600 mt-2">Kurikulum terpadu untuk prestasi akademik dan pembentukan karakter.</p>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {programs.map((prog) => (
                <Link
                  key={prog.id}
                  to={`${basePath}/halaman/${prog.slug}`}
                  className="bg-white rounded-xl border border-slate-200 p-6 hover:border-slate-300 hover:shadow-md transition-all flex flex-col"
                >
                  <div className="flex items-center gap-3 mb-3">
                    <div className="w-10 h-10 rounded-lg flex items-center justify-center" style={{ backgroundColor: `${primary}14`, color: primary }}>
                      <BookOpen className="w-5 h-5" />
                    </div>
                    <h3 className={`${headingFontClass} text-lg font-bold text-slate-900`}>{prog.title}</h3>
                  </div>
                  <p className="text-sm text-slate-600 line-clamp-3 flex-grow">
                    {prog.summary || prog.content.replace(/<[^>]+>/g, '').slice(0, 110)}
                  </p>
                  <span className="mt-4 text-xs font-bold inline-flex items-center" style={{ color: primary }}>
                    Baca Detail <ArrowRight className="w-3.5 h-3.5 ml-1" />
                  </span>
                </Link>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* Facilities */}
      {sections.showFacilities && !loading && facilities.length > 0 && (
        <section className="py-16 bg-white">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <h2 className={`${headingFontClass} text-2xl font-bold text-slate-900 mb-6 flex items-center gap-2`}>
              <Building2 className="w-6 h-6" style={{ color: primary }} />
              Fasilitas Penunjang
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {facilities.slice(0, 6).map((fac) => (
                <Link
                  key={fac.id}
                  to={`${basePath}/halaman/${fac.slug}`}
                  className="p-4 rounded-xl border border-slate-200 hover:bg-slate-50 flex items-start gap-3"
                >
                  <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5" style={{ color: primary }} />
                  <div>
                    <div className="font-bold text-slate-900 text-sm">{fac.title}</div>
                    {fac.summary && <p className="text-xs text-slate-500 mt-0.5 line-clamp-2">{fac.summary}</p>}
                  </div>
                </Link>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* News */}
      {sections.showNewsAndEvents && (
        <section className="py-16 md:py-20 bg-white border-t border-slate-200">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="flex items-end justify-between mb-10">
              <div>
                <h2 className={`${headingFontClass} text-3xl font-bold text-slate-900`}>Berita & Informasi Resmi</h2>
                <p className="text-slate-500 text-sm mt-1">Kabar terbaru kegiatan akademik dan kesiswaan.</p>
              </div>
              <Link to={`${basePath}/berita/index`} className="text-sm font-bold inline-flex items-center" style={{ color: primary }}>
                Semua Berita <ArrowRight className="w-4 h-4 ml-1" />
              </Link>
            </div>
            {news.length > 0 ? (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                {news.slice(0, 3).map((item) => (
                  <Link
                    key={item.id}
                    to={`${basePath}/berita/${item.slug}`}
                    className="group border border-slate-200 rounded-xl overflow-hidden hover:shadow-md transition-shadow flex flex-col"
                  >
                    <div className="aspect-[16/10] bg-slate-100 overflow-hidden">
                      {item.featuredImage ? (
                        <img src={item.featuredImage} alt={item.title} className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500" />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-slate-300">
                          <Info className="w-10 h-10" />
                        </div>
                      )}
                    </div>
                    <div className="p-5 flex-1 flex flex-col">
                      <div className="text-xs text-slate-400 flex items-center gap-1 mb-2">
                        <Calendar className="w-3.5 h-3.5" />
                        {new Date(item.publishedAt || item.createdAt).toLocaleDateString('id-ID')}
                      </div>
                      <h3 className={`${headingFontClass} font-bold text-slate-900 text-lg mb-2 line-clamp-2 group-hover:underline`}>
                        {item.title}
                      </h3>
                      <p className="text-xs text-slate-600 line-clamp-2">
                        {item.summary || item.content.replace(/<[^>]+>/g, '').slice(0, 100)}
                      </p>
                    </div>
                  </Link>
                ))}
              </div>
            ) : (
              <div className="p-10 text-center rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-500">
                Belum ada berita dipublikasikan.
              </div>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
