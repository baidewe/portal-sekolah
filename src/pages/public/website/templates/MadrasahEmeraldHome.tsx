import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, BookOpen, Calendar, Info, Sparkles } from 'lucide-react';
import { HomeTemplateProps } from './types';

/**
 * Madrasah & Sekolah Islam Template — Serene emerald & warm gold motif with framed welcome card.
 */
export default function MadrasahEmeraldHome({
  profile,
  basePath,
  isPpdbActive,
  headingFontClass,
  sections,
  news,
  programs,
  events,
  loading,
}: HomeTemplateProps) {
  const primary = profile.primaryColor || '#065f46';
  const accent = profile.accentColor || '#d97706';

  return (
    <div className="bg-[#f7faf8] text-slate-900">
      {/* Centered Graceful Hero with Geometric Subtle Pattern */}
      <section
        className="relative overflow-hidden md:py-32 text-white"
        style={{ backgroundColor: primary }}
      >
        {profile.heroImage && (
          <>
            <div className="md:hidden relative w-full" style={{ backgroundColor: primary }}>
              <img
                src={profile.heroImage}
                alt={profile.schoolName}
                className="w-full h-auto block object-contain"
              />
              <div
                className="pointer-events-none absolute inset-x-0 bottom-0 h-8"
                style={{ background: `linear-gradient(to top, ${primary}, transparent)` }}
              />
            </div>
            <img
              src={profile.heroImage}
              alt={profile.schoolName}
              className="hidden md:block absolute inset-0 w-full h-full object-cover opacity-25"
            />
          </>
        )}
        <div
          className="absolute inset-0 opacity-15 pointer-events-none"
          style={{
            backgroundImage:
              'radial-gradient(circle at 2px 2px, rgba(255,255,255,0.45) 1px, transparent 0)',
            backgroundSize: '28px 28px',
          }}
        />
        <div className={`relative z-10 max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 text-center ${profile.heroImage ? 'pt-6 pb-16 sm:py-12 sm:pb-20' : 'py-16 sm:py-24'} md:py-0`}>
          {profile.logoUrl && (
            <div className="w-20 h-20 mx-auto mb-6 rounded-2xl bg-white/95 p-2 shadow-lg flex items-center justify-center">
              <img src={profile.logoUrl} alt={profile.shortName} className="w-full h-full object-contain" />
            </div>
          )}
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
                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full text-xs font-bold tracking-wider uppercase mb-5"
                style={{ backgroundColor: `${accent}30`, color: '#fef3c7', border: `1px solid ${accent}80` }}
              >
                <Sparkles className="w-3.5 h-3.5" />
                {badgeName}
              </div>
            );
          })()}
          <h1 className={`${headingFontClass} text-4xl sm:text-5xl md:text-6xl font-bold leading-tight mb-6`}>
            {profile.heroTitle}
          </h1>
          <p className="text-lg md:text-xl text-emerald-50/90 max-w-2xl mx-auto leading-relaxed mb-10">
            {profile.heroSubtitle}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-4">
            {isPpdbActive && (
              <Link
                to={`${basePath}/ppdb`}
                className="px-8 py-3.5 rounded-full font-bold text-sm text-white shadow-lg transition-transform hover:scale-[1.02]"
                style={{ backgroundColor: accent }}
              >
                Daftar PPDB Online
              </Link>
            )}
            <Link
              to={`${basePath}/halaman/profil`}
              className="px-8 py-3.5 rounded-full font-bold text-sm bg-white/15 text-white border border-white/30 hover:bg-white/25 transition-colors"
            >
              Profil & Visi Misi
            </Link>
          </div>
        </div>
      </section>

      {/* Framed Welcome Card */}
      {sections.showWelcome && profile.principalWelcome && (
        <section className="py-16 md:py-20 -mt-10 relative z-20">
          <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
            <div
              className="bg-white rounded-2xl shadow-lg p-8 md:p-12 text-center border-t-4 border border-emerald-100"
              style={{ borderTopColor: accent }}
            >
              <span className="text-xs font-bold uppercase tracking-[0.2em]" style={{ color: primary }}>
                Sambutan Kepala Sekolah / Madrasah
              </span>
              <blockquote className={`${headingFontClass} text-xl md:text-2xl text-slate-800 leading-relaxed mt-4 italic`}>
                "{profile.principalWelcome}"
              </blockquote>
            </div>
          </div>
        </section>
      )}

      {/* Programs */}
      {sections.showPrograms && !loading && programs.length > 0 && (
        <section className="py-16 md:py-20">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="text-center max-w-2xl mx-auto mb-12">
              <span className="text-xs font-bold uppercase tracking-[0.2em]" style={{ color: accent }}>
                Pendidikan & Pembinaan
              </span>
              <h2 className={`${headingFontClass} text-3xl md:text-4xl font-bold mt-2`} style={{ color: primary }}>
                Program Unggulan
              </h2>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
              {programs.map((prog) => (
                <Link
                  key={prog.id}
                  to={`${basePath}/halaman/${prog.slug}`}
                  className="bg-white rounded-2xl p-6 border border-emerald-100 shadow-sm hover:shadow-md transition-all flex flex-col"
                >
                  <div
                    className="w-12 h-12 rounded-xl flex items-center justify-center mb-4"
                    style={{ backgroundColor: `${primary}14`, color: primary }}
                  >
                    <BookOpen className="w-6 h-6" />
                  </div>
                  <h3 className={`${headingFontClass} text-lg font-bold text-slate-900 mb-2`}>{prog.title}</h3>
                  <p className="text-sm text-slate-600 line-clamp-3 flex-grow">
                    {prog.summary || prog.content.replace(/<[^>]+>/g, '').slice(0, 100)}
                  </p>
                  <span className="mt-4 text-xs font-bold inline-flex items-center" style={{ color: accent }}>
                    Pelajari <ArrowRight className="w-3.5 h-3.5 ml-1" />
                  </span>
                </Link>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* News & Agenda */}
      {sections.showNewsAndEvents && (
        <section className="py-16 md:py-20 bg-white border-t border-emerald-100">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="flex items-end justify-between mb-10">
              <div>
                <h2 className={`${headingFontClass} text-3xl font-bold`} style={{ color: primary }}>
                  Warta & Kegiatan Sekolah
                </h2>
                <p className="text-slate-500 text-sm mt-1">Dokumentasi kegiatan, prestasi santri/siswa, dan informasi resmi.</p>
              </div>
              <Link to={`${basePath}/berita/index`} className="text-sm font-bold inline-flex items-center" style={{ color: primary }}>
                Lihat Semua <ArrowRight className="w-4 h-4 ml-1" />
              </Link>
            </div>
            {news.length > 0 ? (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-7">
                {news.slice(0, 3).map((item) => (
                  <Link
                    key={item.id}
                    to={`${basePath}/berita/${item.slug}`}
                    className="group bg-[#f7faf8] rounded-2xl overflow-hidden border border-emerald-100 hover:shadow-md transition-all flex flex-col"
                  >
                    <div className="aspect-[4/3] bg-emerald-50 overflow-hidden">
                      {item.featuredImage ? (
                        <img src={item.featuredImage} alt={item.title} className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500" />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-emerald-200">
                          <Info className="w-10 h-10" />
                        </div>
                      )}
                    </div>
                    <div className="p-5 flex-1 flex flex-col">
                      <div className="text-xs text-slate-500 flex items-center gap-1 mb-2">
                        <Calendar className="w-3.5 h-3.5" style={{ color: accent }} />
                        {new Date(item.publishedAt || item.createdAt).toLocaleDateString('id-ID')}
                      </div>
                      <h3 className={`${headingFontClass} font-bold text-slate-900 text-lg mb-2 line-clamp-2`}>{item.title}</h3>
                      <p className="text-xs text-slate-600 line-clamp-2">
                        {item.summary || item.content.replace(/<[^>]+>/g, '').slice(0, 100)}
                      </p>
                    </div>
                  </Link>
                ))}
              </div>
            ) : (
              <div className="p-10 rounded-2xl bg-[#f7faf8] border border-emerald-100 text-center text-sm text-slate-500">
                Belum ada berita dipublikasikan.{events.length > 0 ? ` (${events.length} agenda tersedia di menu Acara)` : ''}
              </div>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
