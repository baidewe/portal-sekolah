import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, BookOpen, Calendar, Info, Smile, Sparkles } from 'lucide-react';
import { HomeTemplateProps } from './types';

/**
 * Bright Elementary Template — Warm, rounded, friendly aesthetic ideal for SD / MI.
 */
export default function BrightElementaryHome({
  profile,
  basePath,
  isPpdbActive,
  headingFontClass,
  sections,
  news,
  programs,
  loading,
}: HomeTemplateProps) {
  const primary = profile.primaryColor || '#0284c7';
  const accent = profile.accentColor || '#f59e0b';

  return (
    <div className="bg-sky-50/40 text-slate-900">
      {/* Cheerful Rounded Hero */}
      <section className="py-12 md:py-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div
            className="rounded-3xl p-8 md:p-14 text-white shadow-xl relative overflow-hidden grid grid-cols-1 lg:grid-cols-12 gap-8 items-center"
            style={{
              background: `linear-gradient(135deg, ${primary} 0%, ${primary}dd 65%, ${accent}cc 100%)`,
            }}
          >
            <div className="lg:col-span-7 space-y-5 relative z-10">
              {(() => {
                const badgeName = (profile.shortName || profile.schoolName || '').trim();
                const norm = (s: string) =>
                  s.toLowerCase().replace(/\bsmas\b/g, 'sma').replace(/\bsmps\b/g, 'smp').replace(/[^a-z0-9]/g, '');
                const heroNorm = norm(profile.heroTitle || '');
                const badgeNorm = norm(badgeName);
                const isDuplicate =
                  !badgeNorm || heroNorm === badgeNorm || heroNorm.includes(badgeNorm) || badgeNorm.includes(heroNorm);
                if (isDuplicate) return null;
                return (
                  <span className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-white/20 text-white text-xs font-bold backdrop-blur-sm">
                    <Smile className="w-4 h-4" />
                    Belajar Ceria di {badgeName}
                  </span>
                );
              })()}
              <h1 className={`${headingFontClass} text-3xl sm:text-5xl font-extrabold leading-tight`}>
                {profile.heroTitle}
              </h1>
              <p className="text-base sm:text-lg text-white/90 leading-relaxed max-w-xl">
                {profile.heroSubtitle}
              </p>
              <div className="flex flex-wrap gap-3 pt-2">
                {isPpdbActive && (
                  <Link
                    to={`${basePath}/ppdb`}
                    className="inline-flex items-center px-6 py-3.5 rounded-full font-bold text-sm text-slate-900 bg-white shadow-md hover:scale-[1.02] transition-transform"
                  >
                    Daftar Siswa Baru
                    <ArrowRight className="w-4 h-4 ml-2" />
                  </Link>
                )}
                <Link
                  to={`${basePath}/halaman/profil`}
                  className="inline-flex items-center px-6 py-3.5 rounded-full font-bold text-sm text-white bg-white/20 border border-white/30 hover:bg-white/30 transition-colors"
                >
                  Kenali Sekolah Kami
                </Link>
              </div>
            </div>

            <div className="lg:col-span-5 relative z-10">
              <div className="rounded-3xl overflow-hidden border-4 border-white/80 shadow-lg aspect-[4/3] bg-white/20">
                {profile.heroImage ? (
                  <img src={profile.heroImage} alt={profile.schoolName} className="w-full h-full object-cover" />
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center">
                    <Sparkles className="w-12 h-12 text-white/90 mb-2" />
                    <div className="font-extrabold text-xl">{profile.schoolName}</div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Friendly Welcome */}
      {sections.showWelcome && profile.principalWelcome && (
        <section className="py-10">
          <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="bg-white rounded-3xl p-8 md:p-10 shadow-sm border-2 border-sky-100 text-center">
              <span
                className="inline-block px-3.5 py-1 rounded-full text-xs font-bold mb-3"
                style={{ backgroundColor: `${accent}22`, color: primary }}
              >
                Pesan Hangat Kepala Sekolah
              </span>
              <p className="text-lg md:text-xl text-slate-700 leading-relaxed font-medium">
                "{profile.principalWelcome}"
              </p>
            </div>
          </div>
        </section>
      )}

      {/* Programs */}
      {sections.showPrograms && !loading && programs.length > 0 && (
        <section className="py-14">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="text-center mb-10">
              <h2 className={`${headingFontClass} text-3xl font-extrabold text-slate-900`}>Kegiatan & Program Seru</h2>
              <p className="text-slate-600 mt-1">Mengembangkan potensi, kreativitas, dan akhlak buah hati Anda.</p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
              {programs.map((prog, idx) => {
                const palette = [primary, accent, '#10b981', '#8b5cf6'][idx % 4];
                return (
                  <Link
                    key={prog.id}
                    to={`${basePath}/halaman/${prog.slug}`}
                    className="bg-white rounded-3xl p-6 shadow-sm border-2 border-slate-100 hover:border-sky-200 hover:-translate-y-1 transition-all flex flex-col"
                  >
                    <div
                      className="w-12 h-12 rounded-2xl flex items-center justify-center mb-4 text-white"
                      style={{ backgroundColor: palette }}
                    >
                      <BookOpen className="w-6 h-6" />
                    </div>
                    <h3 className="text-lg font-extrabold text-slate-900 mb-2">{prog.title}</h3>
                    <p className="text-sm text-slate-600 line-clamp-3 flex-grow">
                      {prog.summary || prog.content.replace(/<[^>]+>/g, '').slice(0, 100)}
                    </p>
                    <span className="mt-4 text-xs font-bold inline-flex items-center" style={{ color: palette }}>
                      Lihat Kegiatan <ArrowRight className="w-3.5 h-3.5 ml-1" />
                    </span>
                  </Link>
                );
              })}
            </div>
          </div>
        </section>
      )}

      {/* News */}
      {sections.showNewsAndEvents && (
        <section className="py-14 bg-white border-t border-sky-100">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="flex items-end justify-between mb-8">
              <div>
                <h2 className={`${headingFontClass} text-3xl font-extrabold text-slate-900`}>Kabar & Foto Kegiatan</h2>
                <p className="text-slate-500 text-sm mt-1">Informasi terbaru untuk orang tua dan siswa.</p>
              </div>
              <Link to={`${basePath}/berita/index`} className="text-sm font-bold inline-flex items-center" style={{ color: primary }}>
                Semua Kabar <ArrowRight className="w-4 h-4 ml-1" />
              </Link>
            </div>
            {news.length > 0 ? (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                {news.slice(0, 3).map((item) => (
                  <Link
                    key={item.id}
                    to={`${basePath}/berita/${item.slug}`}
                    className="group bg-sky-50/40 rounded-3xl overflow-hidden border-2 border-sky-100 hover:shadow-md transition-all flex flex-col"
                  >
                    <div className="aspect-[4/3] bg-sky-100 overflow-hidden">
                      {item.featuredImage ? (
                        <img src={item.featuredImage} alt={item.title} className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500" />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-sky-300">
                          <Info className="w-10 h-10" />
                        </div>
                      )}
                    </div>
                    <div className="p-5 flex-1 flex flex-col">
                      <div className="text-xs text-slate-500 flex items-center gap-1 mb-2">
                        <Calendar className="w-3.5 h-3.5" style={{ color: accent }} />
                        {new Date(item.publishedAt || item.createdAt).toLocaleDateString('id-ID')}
                      </div>
                      <h3 className="font-extrabold text-slate-900 text-lg mb-2 line-clamp-2">{item.title}</h3>
                      <p className="text-xs text-slate-600 line-clamp-2">
                        {item.summary || item.content.replace(/<[^>]+>/g, '').slice(0, 100)}
                      </p>
                    </div>
                  </Link>
                ))}
              </div>
            ) : (
              <div className="p-10 rounded-3xl bg-sky-50/50 border border-sky-100 text-center text-sm text-slate-500">
                Belum ada berita terbaru.
              </div>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
