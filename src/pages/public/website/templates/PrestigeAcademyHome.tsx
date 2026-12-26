import React from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BookOpen,
  Building2,
  Calendar,
  GraduationCap,
  Info,
  Megaphone,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { HomeTemplateProps } from './types';

/**
 * Prestige Editorial Template — Inspired by leading independent-school websites
 * such as The Walker School (deep navy & warm gold editorial hierarchy, full-bleed
 * hero, 4-pillar quick-access bar, mission quote with gold accent, signature academic
 * cards, news + upcoming events split layout, and admissions CTA band).
 */
export default function PrestigeAcademyHome({
  profile,
  basePath,
  isPpdbActive,
  headingFontClass,
  sections,
  news,
  programs,
  events,
  announcements,
  facilities,
  loading,
}: HomeTemplateProps) {
  const primary = profile.primaryColor || '#0f2744';
  const accent = profile.accentColor || '#d99b26';
  const calendarItems = [...events, ...announcements].slice(0, 4);

  const pillars = [
    {
      title: 'Profil & Visi Misi',
      desc: 'Mengenal nilai dan tradisi keunggulan sekolah',
      to: `${basePath}/halaman/profil`,
      icon: ShieldCheck,
    },
    {
      title: 'Program Akademik',
      desc: 'Kurikulum unggul & pembinaan karakter',
      to: `${basePath}/halaman/program`,
      icon: BookOpen,
    },
    {
      title: 'Fasilitas Kampus',
      desc: 'Lingkungan belajar modern dan inspiratif',
      to: `${basePath}/halaman/fasilitas`,
      icon: Building2,
    },
    {
      title: isPpdbActive ? 'Pendaftaran PPDB' : 'Portal Warga Sekolah',
      desc: isPpdbActive ? 'Bergabung menjadi bagian dari keluarga besar kami' : 'Masuk untuk siswa, orang tua, dan guru',
      to: isPpdbActive ? `${basePath}/ppdb` : `${basePath}/login`,
      icon: GraduationCap,
    },
  ];

  return (
    <div className="bg-[#faf9f6] text-slate-900">
      {/* 1. Full-Bleed Cinematic Editorial Hero */}
      <section
        className="relative overflow-hidden md:flex md:items-center md:min-h-[680px]"
        style={{ backgroundColor: primary }}
      >
        {profile.heroImage ? (
          <>
            {/* Mobile (< md): Banner utuh tanpa terpotong */}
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

            {/* Desktop (>= md): Full-bleed background */}
            <div className="hidden md:block absolute inset-0 z-0">
              <img
                src={profile.heroImage}
                alt={profile.schoolName}
                className="w-full h-full object-cover opacity-45"
              />
              <div
                className="absolute inset-0"
                style={{
                  background: `linear-gradient(105deg, ${primary}eb 0%, ${primary}b8 50%, ${primary}66 100%)`,
                }}
              />
            </div>
          </>
        ) : (
          <div
            className="absolute inset-0 z-0 opacity-20"
            style={{
              backgroundImage:
                'radial-gradient(circle at 80% 25%, rgba(255,255,255,0.35) 0%, transparent 45%), radial-gradient(circle at 15% 85%, rgba(255,255,255,0.2) 0%, transparent 40%)',
            }}
          />
        )}

        <div className={`relative z-10 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 w-full ${profile.heroImage ? 'pt-6 pb-20 sm:py-12 sm:pb-24' : 'py-16 pb-24'} md:py-24 md:pb-32`}>
          <div className="max-w-3xl">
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
                  className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full text-xs font-bold uppercase tracking-[0.18em] mb-6 border"
                  style={{
                    backgroundColor: `${accent}24`,
                    borderColor: `${accent}88`,
                    color: '#fffbeb',
                  }}
                >
                  <Sparkles className="w-3.5 h-3.5" style={{ color: accent }} />
                  {badgeName}
                </div>
              );
            })()}

            <h1
              className={`${headingFontClass} text-4xl sm:text-5xl md:text-6xl font-bold text-white leading-[1.08] tracking-tight mb-6`}
            >
              {profile.heroTitle}
            </h1>

            <div className="w-20 h-1 mb-6 rounded-full" style={{ backgroundColor: accent }} />

            <p className="text-lg md:text-xl text-slate-200 leading-relaxed max-w-2xl mb-10 font-light">
              {profile.heroSubtitle}
            </p>

            <div className="flex flex-col sm:flex-row gap-4 sm:items-center">
              {isPpdbActive && (
                <Link
                  to={`${basePath}/ppdb`}
                  className="inline-flex items-center justify-center px-8 py-4 rounded-md font-bold text-sm uppercase tracking-wider text-slate-950 shadow-lg transition-transform hover:-translate-y-0.5"
                  style={{ backgroundColor: accent }}
                >
                  Daftar PPDB Sekarang
                  <ArrowRight className="ml-2 w-4 h-4" />
                </Link>
              )}
              <Link
                to={`${basePath}/halaman/profil`}
                className="inline-flex items-center justify-center px-8 py-4 rounded-md font-bold text-sm uppercase tracking-wider text-white border border-white/40 bg-white/10 backdrop-blur-sm hover:bg-white/20 transition-colors"
              >
                Jelajahi Sekolah Kami
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* 2. Floating 4-Pillar Quick-Access Strip */}
      <section className="relative z-20 -mt-14 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 bg-white rounded-xl shadow-xl border border-slate-200/80 divide-y sm:divide-y-0 sm:divide-x divide-slate-100 overflow-hidden">
          {pillars.map((pillar, idx) => {
            const Icon = pillar.icon;
            return (
              <Link
                key={idx}
                to={pillar.to}
                className="group p-6 flex items-start gap-4 hover:bg-slate-50 transition-colors"
              >
                <div
                  className="w-11 h-11 rounded-lg flex items-center justify-center shrink-0 transition-transform group-hover:scale-105"
                  style={{ backgroundColor: `${primary}12`, color: primary }}
                >
                  <Icon className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <div className="font-bold text-slate-900 text-sm flex items-center gap-1 group-hover:underline">
                    {pillar.title}
                    <ArrowRight className="w-3.5 h-3.5 opacity-0 -translate-x-1 group-hover:opacity-100 group-hover:translate-x-0 transition-all" style={{ color: accent }} />
                  </div>
                  <p className="text-xs text-slate-500 mt-1 leading-relaxed">{pillar.desc}</p>
                </div>
              </Link>
            );
          })}
        </div>
      </section>

      {/* 3. Editorial Mission / Principal Welcome Statement */}
      {sections.showWelcome && profile.principalWelcome && (
        <section className="py-20 md:py-28">
          <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="grid grid-cols-1 md:grid-cols-12 gap-8 items-center">
              <div className="md:col-span-4 md:border-r md:pr-8 border-slate-200">
                <span
                  className="text-xs font-bold uppercase tracking-[0.2em] block mb-2"
                  style={{ color: accent }}
                >
                  Sambutan Pimpinan
                </span>
                <h2 className={`${headingFontClass} text-3xl font-bold leading-tight`} style={{ color: primary }}>
                  Tradisi Unggul, Karakter Mulia
                </h2>
                <div className="w-12 h-1 mt-4 rounded-full" style={{ backgroundColor: accent }} />
              </div>
              <div className="md:col-span-8">
                <blockquote className={`${headingFontClass} text-xl md:text-2xl text-slate-700 leading-relaxed italic`}>
                  "{profile.principalWelcome}"
                </blockquote>
                <div className="mt-5 text-xs font-semibold uppercase tracking-widest text-slate-500">
                  — {profile.schoolName}
                </div>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* 4. Signature Academic Programs */}
      {sections.showPrograms && !loading && programs.length > 0 && (
        <section className="py-20 bg-white border-y border-slate-200/70">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="flex flex-col md:flex-row md:items-end justify-between mb-12 gap-4">
              <div>
                <span className="text-xs font-bold uppercase tracking-[0.2em]" style={{ color: accent }}>
                  Akademik & Pembinaan
                </span>
                <h2 className={`${headingFontClass} text-3xl md:text-4xl font-bold mt-2`} style={{ color: primary }}>
                  Program Unggulan Kami
                </h2>
              </div>
              <Link
                to={`${basePath}/halaman/program`}
                className="text-xs font-bold uppercase tracking-wider inline-flex items-center gap-1.5 hover:underline"
                style={{ color: primary }}
              >
                Lihat Semua Program <ArrowRight className="w-4 h-4" />
              </Link>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
              {programs.map((prog) => (
                <Link
                  key={prog.id}
                  to={`${basePath}/halaman/${prog.slug}`}
                  className="group bg-[#faf9f6] rounded-xl overflow-hidden border border-slate-200/80 hover:shadow-xl transition-all duration-300 flex flex-col"
                >
                  <div className="h-44 overflow-hidden relative" style={{ backgroundColor: `${primary}10` }}>
                    {prog.featuredImage ? (
                      <img
                        src={prog.featuredImage}
                        alt={prog.title}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center">
                        <BookOpen className="w-10 h-10 opacity-30" style={{ color: primary }} />
                      </div>
                    )}
                    <div className="h-1 w-full absolute bottom-0 left-0" style={{ backgroundColor: accent }} />
                  </div>
                  <div className="p-6 flex flex-col flex-grow">
                    <h3 className={`${headingFontClass} text-xl font-bold text-slate-900 mb-2 group-hover:underline`}>
                      {prog.title}
                    </h3>
                    <p className="text-sm text-slate-600 line-clamp-3 leading-relaxed flex-grow">
                      {prog.summary || prog.content.replace(/<[^>]+>/g, '').slice(0, 110)}
                    </p>
                    <span
                      className="mt-5 text-xs font-bold uppercase tracking-wider inline-flex items-center gap-1"
                      style={{ color: primary }}
                    >
                      Selengkapnya <ArrowRight className="w-3.5 h-3.5" />
                    </span>
                  </div>
                </Link>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* 5. Facilities Strip (when available) */}
      {sections.showFacilities && !loading && facilities.length > 0 && (
        <section className="py-16 bg-[#faf9f6]">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="flex items-end justify-between mb-10">
              <div>
                <span className="text-xs font-bold uppercase tracking-[0.2em]" style={{ color: accent }}>
                  Kehidupan Kampus
                </span>
                <h2 className={`${headingFontClass} text-3xl font-bold mt-1`} style={{ color: primary }}>
                  Fasilitas Sekolah
                </h2>
              </div>
              <Link
                to={`${basePath}/halaman/fasilitas`}
                className="text-xs font-bold uppercase tracking-wider inline-flex items-center gap-1 hover:underline"
                style={{ color: primary }}
              >
                Semua Fasilitas <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {facilities.slice(0, 3).map((fac) => (
                <Link
                  key={fac.id}
                  to={`${basePath}/halaman/${fac.slug}`}
                  className="group relative rounded-xl overflow-hidden aspect-[16/10] bg-slate-900 shadow-md"
                >
                  {fac.featuredImage && (
                    <img
                      src={fac.featuredImage}
                      alt={fac.title}
                      className="w-full h-full object-cover opacity-80 group-hover:scale-105 transition-transform duration-500"
                    />
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-900/30 to-transparent p-6 flex flex-col justify-end">
                    <h3 className={`${headingFontClass} text-xl font-bold text-white`}>{fac.title}</h3>
                    {fac.summary && <p className="text-xs text-slate-200 mt-1 line-clamp-2">{fac.summary}</p>}
                  </div>
                </Link>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* 6. Editorial News & Upcoming Events Split Band */}
      {sections.showNewsAndEvents && (
        <section className="py-20 bg-white border-t border-slate-200/70">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-10">
              {/* Left 8 cols: News Stories */}
              <div className="lg:col-span-8">
                <div className="flex items-end justify-between mb-8 border-b border-slate-200 pb-4">
                  <div>
                    <span className="text-xs font-bold uppercase tracking-[0.2em]" style={{ color: accent }}>
                      Kabar Sekolah
                    </span>
                    <h2 className={`${headingFontClass} text-3xl font-bold mt-1`} style={{ color: primary }}>
                      Berita & Cerita Terbaru
                    </h2>
                  </div>
                  <Link
                    to={`${basePath}/berita/index`}
                    className="text-xs font-bold uppercase tracking-wider inline-flex items-center gap-1 hover:underline"
                    style={{ color: primary }}
                  >
                    Semua Berita <ArrowRight className="w-4 h-4" />
                  </Link>
                </div>

                {loading ? (
                  <div className="py-12 text-center text-slate-400 text-sm">Memuat informasi...</div>
                ) : news.length > 0 ? (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    {news.slice(0, 4).map((item) => (
                      <Link
                        key={item.id}
                        to={`${basePath}/berita/${item.slug}`}
                        className="group flex flex-col bg-[#faf9f6] rounded-xl overflow-hidden border border-slate-200/80 hover:shadow-lg transition-shadow"
                      >
                        <div className="aspect-[16/10] bg-slate-100 overflow-hidden relative">
                          {item.featuredImage ? (
                            <img
                              src={item.featuredImage}
                              alt={item.title}
                              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                            />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center text-slate-300">
                              <Info className="w-10 h-10" />
                            </div>
                          )}
                        </div>
                        <div className="p-5 flex-1 flex flex-col">
                          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5 mb-2">
                            <Calendar className="w-3.5 h-3.5" style={{ color: accent }} />
                            {new Date(item.publishedAt || item.createdAt).toLocaleDateString('id-ID', {
                              day: '2-digit',
                              month: 'long',
                              year: 'numeric',
                            })}
                          </div>
                          <h3 className={`${headingFontClass} text-lg font-bold text-slate-900 mb-2 line-clamp-2 group-hover:underline`}>
                            {item.title}
                          </h3>
                          <p className="text-xs text-slate-600 line-clamp-2 leading-relaxed">
                            {item.summary || item.content.replace(/<[^>]+>/g, '').slice(0, 110)}
                          </p>
                        </div>
                      </Link>
                    ))}
                  </div>
                ) : (
                  <div className="py-14 text-center bg-[#faf9f6] rounded-xl border border-slate-200 text-slate-500 text-sm">
                    Belum ada berita dipublikasikan.
                  </div>
                )}
              </div>

              {/* Right 4 cols: Upcoming Events & Announcements */}
              <div className="lg:col-span-4">
                <div className="flex items-end justify-between mb-8 border-b border-slate-200 pb-4">
                  <div>
                    <span className="text-xs font-bold uppercase tracking-[0.2em]" style={{ color: accent }}>
                      Agenda & Info
                    </span>
                    <h2 className={`${headingFontClass} text-2xl font-bold mt-1`} style={{ color: primary }}>
                      Acara & Pengumuman
                    </h2>
                  </div>
                  <Link
                    to={`${basePath}/acara`}
                    className="text-xs font-bold uppercase tracking-wider hover:underline"
                    style={{ color: primary }}
                  >
                    Semua
                  </Link>
                </div>

                <div className="space-y-4">
                  {calendarItems.length > 0 ? (
                    calendarItems.map((ev) => {
                      const d = new Date(ev.publishedAt || ev.createdAt);
                      const isAnnouncement = ev.type === 'ANNOUNCEMENT';
                      return (
                        <Link
                          key={ev.id}
                          to={`${basePath}/${isAnnouncement ? 'pengumuman' : 'acara'}/${ev.slug}`}
                          className="group flex items-start gap-4 p-4 rounded-xl bg-[#faf9f6] border border-slate-200/80 hover:border-slate-300 transition-colors"
                        >
                          <div
                            className="w-14 h-14 rounded-lg flex flex-col items-center justify-center shrink-0 text-white"
                            style={{ backgroundColor: isAnnouncement ? accent : primary }}
                          >
                            {isAnnouncement ? (
                              <Megaphone className="w-5 h-5" />
                            ) : (
                              <>
                                <span className="text-[10px] font-bold uppercase leading-none">
                                  {d.toLocaleDateString('id-ID', { month: 'short' })}
                                </span>
                                <span className="text-lg font-extrabold leading-tight">{d.getDate()}</span>
                              </>
                            )}
                          </div>
                          <div className="min-w-0">
                            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                              {isAnnouncement ? 'Pengumuman' : 'Agenda Sekolah'}
                            </span>
                            <h4 className="text-sm font-bold text-slate-900 line-clamp-2 group-hover:underline mt-0.5">
                              {ev.title}
                            </h4>
                          </div>
                        </Link>
                      );
                    })
                  ) : (
                    <div className="p-6 rounded-xl bg-[#faf9f6] border border-slate-200 text-center text-xs text-slate-500">
                      Belum ada agenda atau pengumuman terbaru.
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* 7. Prestige Admissions Call-to-Action Band */}
      {sections.showAdmissionsCta && (
        <section className="py-20 text-white relative overflow-hidden" style={{ backgroundColor: primary }}>
          <div
            className="absolute inset-0 opacity-15"
            style={{
              backgroundImage: `radial-gradient(circle at 20% 50%, ${accent}, transparent 55%)`,
            }}
          />
          <div className="relative z-10 max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
            <span
              className="text-xs font-bold uppercase tracking-[0.25em] block mb-3"
              style={{ color: accent }}
            >
              Penerimaan Peserta Didik Baru
            </span>
            <h2 className={`${headingFontClass} text-3xl md:text-4xl font-bold mb-4`}>
              Siap Menjadi Bagian dari {profile.schoolName}?
            </h2>
            <p className="text-slate-200 text-base md:text-lg max-w-2xl mx-auto mb-8">
              Pelajari program pendidikan kami, kunjungi lingkungan sekolah, atau mulai pendaftaran secara daring melalui portal resmi kami.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-4">
              {isPpdbActive && (
                <Link
                  to={`${basePath}/ppdb`}
                  className="px-8 py-3.5 rounded-md font-bold text-sm uppercase tracking-wider text-slate-950 shadow-lg hover:opacity-95 transition-opacity"
                  style={{ backgroundColor: accent }}
                >
                  Daftar PPDB Online
                </Link>
              )}
              <Link
                to={`${basePath}/login`}
                className="px-8 py-3.5 rounded-md font-bold text-sm uppercase tracking-wider text-white border border-white/40 hover:bg-white/10 transition-colors"
              >
                Portal Warga Sekolah
              </Link>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
