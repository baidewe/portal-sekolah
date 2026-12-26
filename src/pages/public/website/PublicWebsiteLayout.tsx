import React, { useEffect, useState } from 'react';
import { Outlet, Link, useLocation } from 'react-router-dom';
import { TenantPublicProfile } from '../../../domains/website/types';
import { Menu, X, Facebook, Instagram, Twitter, Youtube, Mail, Phone, Globe, ArrowRight, MapPin } from 'lucide-react';
import SponsoredAdSlot from '../../../components/ads/SponsoredAdSlot';
import { entitlementService } from '../../../foundation/tenant/EntitlementService';
import {
  getHeadingFontClass,
  resolveFontStyle,
  resolveTemplateId,
} from '../../../domains/website/templates/templateRegistry';

export default function PublicWebsiteLayout({ profile }: { profile: TenantPublicProfile }) {
  const location = useLocation();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [isPpdbActive, setIsPpdbActive] = useState<boolean>(true);

  const basePath = location.pathname.startsWith('/s/')
    ? `/s/${location.pathname.split('/')[2]}`
    : location.pathname.startsWith('/school/')
      ? `/school/${location.pathname.split('/')[2]}`
      : '';

  const templateId = resolveTemplateId(profile);
  const headingFontClass = getHeadingFontClass(resolveFontStyle(profile));
  const isPrestige = templateId === 'prestige-academy';
  const isClassic = templateId === 'classic-academic';
  const isBright = templateId === 'bright-elementary';
  const isMadrasah = templateId === 'madrasah-emerald';

  const primary = profile.primaryColor || (isPrestige ? '#0f2744' : '#1d4ed8');
  const accent = profile.accentColor || (isPrestige ? '#d99b26' : '#10b981');

  useEffect(() => {
    document.documentElement.style.setProperty('--color-primary', primary);
    document.documentElement.style.setProperty('--color-secondary', profile.secondaryColor);
    document.documentElement.style.setProperty('--color-accent', accent);

    if (profile.seoConfig?.title) {
      document.title = profile.seoConfig.title;
    }

    entitlementService.getPublicAdmissionStatus(profile.tenantId).then((res) => {
      if (res.isSuccess) setIsPpdbActive(res.getValue());
    });

    const handleScroll = () => {
      setScrolled(window.scrollY > 20);
    };
    window.addEventListener('scroll', handleScroll);
    return () => window.removeEventListener('scroll', handleScroll);
  }, [profile, primary, accent]);

  useEffect(() => {
    setMobileMenuOpen(false);
  }, [location.pathname]);

  const navLinks = [
    { name: 'Beranda', path: `${basePath}/` },
    { name: 'Profil', path: `${basePath}/halaman/profil` },
    { name: 'Program', path: `${basePath}/halaman/program` },
    { name: 'Fasilitas', path: `${basePath}/halaman/fasilitas` },
    { name: 'Berita', path: `${basePath}/berita/index` },
    { name: 'Acara', path: `${basePath}/acara` },
    ...(isPpdbActive ? [{ name: 'PPDB', path: `${basePath}/ppdb` }] : []),
  ];

  return (
    <div className="min-h-screen flex flex-col font-sans bg-gray-50/30">
      {/* Utility Top Bar for Prestige Editorial (Walker School style) & Classic Academic */}
      {(isPrestige || isClassic) && (
        <div
          className="text-xs text-white/90 py-2 border-b border-white/10"
          style={{ backgroundColor: primary }}
        >
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-4">
              {profile.phone && (
                <a href={`tel:${profile.phone}`} className="inline-flex items-center gap-1 hover:text-white">
                  <Phone className="w-3 h-3" style={{ color: accent }} />
                  {profile.phone}
                </a>
              )}
              {profile.email && (
                <a href={`mailto:${profile.email}`} className="hidden sm:inline-flex items-center gap-1 hover:text-white">
                  <Mail className="w-3 h-3" style={{ color: accent }} />
                  {profile.email}
                </a>
              )}
              {profile.address && (
                <span
                  className="hidden lg:inline-flex items-center gap-1 text-white/80 max-w-md xl:max-w-xl truncate"
                  title={profile.address}
                >
                  <MapPin className="w-3 h-3 shrink-0" style={{ color: accent }} />
                  {profile.address}
                </span>
              )}
            </div>
            <div className="flex items-center gap-4 font-semibold tracking-wide">
              <Link to={`${basePath}/pengumuman`} className="hover:text-white transition-colors">
                Pengumuman
              </Link>
              <Link to={`${basePath}/acara`} className="hover:text-white transition-colors">
                Kalender
              </Link>
              <Link
                to={`${basePath}/login`}
                className="hidden lg:inline-block px-2.5 py-0.5 rounded text-[11px] font-bold"
                style={{ backgroundColor: `${accent}30`, color: '#fffbeb', border: `1px solid ${accent}80` }}
              >
                Portal Login
              </Link>
            </div>
          </div>
        </div>
      )}

      {/* Main Sticky Header */}
      <header
        className={`sticky top-0 z-50 transition-all duration-300 ${scrolled ? 'bg-white/95 backdrop-blur-md shadow-md py-0' : 'bg-white shadow-sm py-1'}`}
        style={{
          borderBottomColor: isPrestige || isMadrasah ? accent : primary,
          borderBottomWidth: isPrestige ? '3px' : '4px',
        }}
      >
        <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8">
          <div className="flex justify-between h-16 sm:h-20 items-center gap-2.5 sm:gap-4">
            <Link to={basePath || '/'} className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1 lg:flex-none lg:shrink-0 group">
              {profile.logoUrl ? (
                <img src={profile.logoUrl} alt={profile.shortName} className="h-9 sm:h-11 w-auto object-contain shrink-0 transition-transform group-hover:scale-105" />
              ) : (
                <div
                  className={`h-9 w-9 sm:h-11 sm:w-11 shrink-0 ${isBright ? 'rounded-2xl' : 'rounded-xl'} flex items-center justify-center text-white text-sm sm:text-lg font-bold shadow-sm`}
                  style={{ backgroundColor: primary }}
                >
                  {profile.shortName.substring(0, 2)}
                </div>
              )}
              {(() => {
                const mainName = (profile.schoolName || profile.officialName || 'Portal Sekolah').trim();
                const subName = (profile.officialName || '').trim();
                const norm = (s: string) => s.toLowerCase().replace(/\bsmas\b/g, 'sma').replace(/[^a-z0-9]/g, '');
                const showSubName = Boolean(subName && norm(subName) !== norm(mainName));
                return (
                  <div className="min-w-0 max-w-[200px] sm:max-w-[260px] lg:max-w-[240px] xl:max-w-[340px]">
                    <span className={`${headingFontClass} block text-xs sm:text-sm xl:text-base font-extrabold text-gray-900 leading-tight sm:leading-snug tracking-tight line-clamp-2`}>
                      {mainName}
                    </span>
                    {showSubName && (
                      <p className="hidden sm:block text-[10px] xl:text-[11px] text-gray-500 font-semibold tracking-wider uppercase leading-tight mt-0.5 truncate">
                        {subName}
                      </p>
                    )}
                  </div>
                );
              })()}
            </Link>

            <nav className="hidden lg:flex items-center space-x-4 xl:space-x-6 shrink-0">
              {navLinks.map((link, idx) => {
                const isActive = location.pathname === link.path;
                return (
                  <Link
                    key={idx}
                    to={link.path}
                    className={`whitespace-nowrap font-semibold transition-colors ${
                      isBright
                        ? `text-sm px-3 py-1.5 rounded-full ${isActive ? 'bg-sky-100 text-sky-900' : 'text-gray-600 hover:bg-sky-50'}`
                        : isPrestige
                          ? `uppercase text-xs tracking-wider ${isActive ? 'text-gray-950 font-bold' : 'text-gray-600 hover:text-gray-950'}`
                          : `text-sm ${isActive ? 'text-gray-900' : 'text-gray-500 hover:text-gray-900'}`
                    }`}
                  >
                    {link.name}
                  </Link>
                );
              })}
              <div className="pl-4 border-l border-gray-200 flex items-center gap-2 shrink-0">
                {isPrestige && isPpdbActive && (
                  <Link
                    to={`${basePath}/ppdb`}
                    className="whitespace-nowrap inline-flex items-center px-3.5 py-2 text-xs font-bold uppercase tracking-wider text-slate-950 rounded-md shadow-sm hover:opacity-95 transition-all"
                    style={{ backgroundColor: accent }}
                  >
                    Daftar PPDB
                  </Link>
                )}
                <Link
                  to={`${basePath}/login`}
                  className={`whitespace-nowrap inline-flex items-center px-4 py-2 text-sm font-bold text-white ${isBright ? 'rounded-full' : isPrestige ? 'rounded-md text-xs uppercase tracking-wider' : 'rounded-lg'} shadow-sm hover:shadow-md transition-all active:scale-95`}
                  style={{ backgroundColor: primary }}
                >
                  Portal Login
                  <ArrowRight className="w-3.5 h-3.5 ml-1.5" />
                </Link>
              </div>
            </nav>

            <div className="flex items-center lg:hidden space-x-2 sm:space-x-3 shrink-0">
              <Link
                to={`${basePath}/login`}
                className={`px-3.5 sm:px-4 py-2 text-xs font-bold text-white whitespace-nowrap ${isBright ? 'rounded-full' : 'rounded-lg'} shadow-sm`}
                style={{ backgroundColor: primary }}
              >
                Login
              </Link>
              <button
                type="button"
                className="text-gray-600 hover:text-gray-900 p-2 -mr-2 focus:outline-none rounded-lg hover:bg-gray-100 transition-colors"
                onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
                aria-expanded={mobileMenuOpen}
              >
                <span className="sr-only">Buka menu utama</span>
                {mobileMenuOpen ? <X className="h-6 w-6" /> : <Menu className="h-6 w-6" />}
              </button>
            </div>
          </div>
        </div>

        {mobileMenuOpen && (
          <div className="lg:hidden bg-white border-b border-gray-100 absolute w-full shadow-xl shadow-gray-900/5">
            <div className="px-4 pt-2 pb-6 space-y-1">
              {navLinks.map((link, idx) => (
                <Link
                  key={idx}
                  to={link.path}
                  className={`block px-4 py-3 rounded-lg text-base font-semibold ${location.pathname === link.path ? 'bg-gray-50 text-gray-900' : 'text-gray-600 hover:bg-gray-50 hover:text-gray-900'}`}
                >
                  {link.name}
                </Link>
              ))}
            </div>
          </div>
        )}
      </header>

      <main className="flex-grow">
        <Outlet context={{ profile, basePath, isPpdbActive }} />
      </main>

      <SponsoredAdSlot
        slot="PUBLIC_WEBSITE"
        role="public"
        schoolName={profile.schoolName}
        schoolAddress={profile.address}
      />

      <footer
        className="text-gray-300 pt-16 pb-10 border-t-4"
        style={{
          backgroundColor: isPrestige || isMadrasah ? primary : '#111827',
          borderTopColor: isPrestige || isMadrasah ? accent : primary,
        }}
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-1 md:grid-cols-12 gap-12 lg:gap-16">
          <div className="md:col-span-5 lg:col-span-4">
            <div className="flex items-center space-x-4 mb-6">
              {profile.logoUrl && <img src={profile.logoUrl} alt={profile.shortName} className="h-12 w-auto bg-white rounded-lg p-1.5" />}
              <div>
                <h3 className={`${headingFontClass} text-2xl font-extrabold text-white tracking-tight`}>{profile.schoolName}</h3>
                <p className="text-xs text-white/70 font-medium uppercase tracking-wider mt-1">{profile.officialName}</p>
              </div>
            </div>
            <p className="text-white/75 mb-8 leading-relaxed max-w-sm text-sm">{profile.address}</p>
            <div className="flex space-x-5">
              {profile.socialLinks?.facebook && <a href={profile.socialLinks.facebook} target="_blank" rel="noreferrer" className="text-white/60 hover:text-white transition-colors"><Facebook className="w-5 h-5" /></a>}
              {profile.socialLinks?.instagram && <a href={profile.socialLinks.instagram} target="_blank" rel="noreferrer" className="text-white/60 hover:text-white transition-colors"><Instagram className="w-5 h-5" /></a>}
              {profile.socialLinks?.twitter && <a href={profile.socialLinks.twitter} target="_blank" rel="noreferrer" className="text-white/60 hover:text-white transition-colors"><Twitter className="w-5 h-5" /></a>}
              {profile.socialLinks?.youtube && <a href={profile.socialLinks.youtube} target="_blank" rel="noreferrer" className="text-white/60 hover:text-white transition-colors"><Youtube className="w-5 h-5" /></a>}
            </div>
          </div>

          <div className="md:col-span-3 lg:col-span-4">
            <h4 className="font-bold text-base uppercase tracking-wider mb-6 text-white">Tautan Cepat</h4>
            <ul className="space-y-3.5 text-sm text-white/80">
              <li><Link to={`${basePath}/`} className="hover:text-white font-medium transition-colors">Beranda</Link></li>
              <li><Link to={`${basePath}/halaman/profil`} className="hover:text-white font-medium transition-colors">Profil Sekolah</Link></li>
              {isPpdbActive && <li><Link to={`${basePath}/ppdb`} className="hover:text-white font-medium transition-colors">Pendaftaran PPDB</Link></li>}
              <li><Link to={`${basePath}/login`} className="hover:text-white font-medium transition-colors">Portal Warga Sekolah</Link></li>
            </ul>
          </div>

          <div className="md:col-span-4 lg:col-span-4">
            <h4 className="font-bold text-base uppercase tracking-wider mb-6 text-white">Hubungi Kami</h4>
            <ul className="space-y-4 text-sm text-white/80">
              {profile.phone && (
                <li className="flex items-start">
                  <Phone className="w-4 h-4 mr-3 mt-1 shrink-0" style={{ color: accent }} />
                  <a href={`tel:${profile.phone}`} className="hover:text-white font-medium transition-colors">{profile.phone}</a>
                </li>
              )}
              {profile.email && (
                <li className="flex items-start">
                  <Mail className="w-4 h-4 mr-3 mt-1 shrink-0" style={{ color: accent }} />
                  <a href={`mailto:${profile.email}`} className="hover:text-white font-medium transition-colors break-all">{profile.email}</a>
                </li>
              )}
              {profile.website && (
                <li className="flex items-start">
                  <Globe className="w-4 h-4 mr-3 mt-1 shrink-0" style={{ color: accent }} />
                  <a href={profile.website} target="_blank" rel="noreferrer" className="hover:text-white font-medium transition-colors break-all">{profile.website}</a>
                </li>
              )}
            </ul>
          </div>
        </div>
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mt-14 pt-6 border-t border-white/15 flex flex-col md:flex-row justify-between items-center text-white/60 text-xs font-medium">
          <p>&copy; {new Date().getFullYear()} {profile.officialName}. Hak Cipta Dilindungi.</p>
          <p className="mt-2 md:mt-0">Diberdayakan oleh EduOS Platform</p>
        </div>
      </footer>
    </div>
  );
}
