import React, { useState } from 'react';
import { useAuth, UserRole } from '../contexts/AuthContext';
import { useVirtualMode } from '../contexts/VirtualModeContext';
import { useTenant } from '../foundation/tenant/TenantContext';
import { useOnboarding } from '../contexts/OnboardingContext';
import { LogOut, ChevronDown, UserSquare2, Users, Menu, X } from 'lucide-react';
import { auth } from "../lib/firebase";
import GlobalPeriodContextBar from './GlobalPeriodContextBar';
import VirtualModeBanner from './VirtualModeBanner';
import PublicDemoBar from './PublicDemoBar';
import { DEMO_SCHOOL_LOGO_SVG, DEMO_SCHOOL_NAME } from '../foundation/sandbox/demoSchoolSeed';

import UpdatePrompt from './UpdatePrompt';
import SponsoredAdSlot from './ads/SponsoredAdSlot';
import NotificationBellMenu, { unregisterCurrentDeviceToken } from './notifications/NotificationBellMenu';

export default function Layout({ children }: { children: React.ReactNode }) {
  const { profile, realProfile, isImpersonating, isPublicDemo, impersonateUser, activeRole, switchRole } = useAuth();
  const { isVirtualMode } = useVirtualMode();
  const { activeTenant } = useTenant();
  const { readiness } = useOnboarding();
  const [isRoleDropdownOpen, setIsRoleDropdownOpen] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  const displaySchoolName = isPublicDemo
    ? DEMO_SCHOOL_NAME
    : readiness?.existingData?.schoolName ||
      activeTenant?.name ||
      'SMAS ISLAM DIPONEGORO WAGIR';
  const displaySchoolLogo = isPublicDemo
    ? DEMO_SCHOOL_LOGO_SVG
    : readiness?.existingData?.logoUrl || '/logo.png';

  const handleLogout = async () => {
    await unregisterCurrentDeviceToken();
    auth.signOut();
  };

  const getRoleLabel = (role: UserRole) => {
    switch (role) {
      case 'student': return 'Siswa';
      case 'teacher': return 'Guru';
      case 'curriculum': return 'Kurikulum';
      case 'admin': return 'Kepala Sekolah';
      case 'tu': return 'Tata Usaha';
      case 'bendahara': return 'Bendahara / Kasir';
      case 'super_admin': return 'Admin Sekolah';
      case 'admission_staff': return 'Panitia PPDB';
      case 'platform_admin': return 'Platform Admin';
      case 'platform_support': return 'Platform Support';
      default: return 'User';
    }
  };

  const allRoles: { id: UserRole, label: string }[] = [
    { id: 'platform_admin', label: 'Platform Admin' },
    { id: 'platform_support', label: 'Platform Support' },
    { id: 'super_admin', label: 'Admin Sekolah' },
    { id: 'admin', label: 'Kepala Sekolah' },
    { id: 'curriculum', label: 'Kurikulum' },
    { id: 'tu', label: 'Tata Usaha' },
    { id: 'admission_staff', label: 'Panitia PPDB' },
    { id: 'bendahara', label: 'Bendahara / Kasir' },
    { id: 'teacher', label: 'Guru' },
    { id: 'student', label: 'Siswa' },
    { id: 'parent', label: 'Orang Tua' },
  ];
  
  const isDevMode = import.meta.env.DEV;
  const effectiveOperator = realProfile || profile;
  const isSuperAdmin = effectiveOperator?.role === 'super_admin';
  const isTestModeAllowed = isSuperAdmin && (isDevMode || isVirtualMode);
  const isRoleSwitchAllowed =
    !isPublicDemo &&
    (isSuperAdmin || Boolean(effectiveOperator?.additionalRoles && effectiveOperator.additionalRoles.length > 0));

  const availableRoles = isSuperAdmin
    ? allRoles.filter((r) => r.id !== 'platform_admin' && r.id !== 'platform_support')
    : allRoles.filter(
        (r) =>
          r.id === effectiveOperator?.role ||
          (effectiveOperator?.additionalRoles && effectiveOperator.additionalRoles.includes(r.id))
      );


  return (
    <div className="min-h-screen bg-[#F8FAF9] text-slate-800 flex flex-col overflow-x-hidden print:bg-white print:min-h-0">
      {isPublicDemo ? <PublicDemoBar /> : <VirtualModeBanner />}
      <nav className={`bg-white/95 backdrop-blur-sm border-b border-slate-200 sticky ${isPublicDemo ? 'top-[49px]' : 'top-0'} z-30 print:hidden`}>
        <div className="max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex justify-between items-center h-16 gap-3">
            <div className="flex items-center min-w-0">
              {/* Logo Sekolah */}
              <div className="h-10 w-10 bg-emerald-50/70 rounded-xl p-1 border border-emerald-100 flex items-center justify-center overflow-hidden flex-shrink-0">
                <img src={displaySchoolLogo} alt={`Logo ${displaySchoolName}`} className="h-full w-full object-contain" onError={(e) => { e.currentTarget.src = 'https://ui-avatars.com/api/?name=S+M+A&background=ecfdf5&color=047857&font-size=0.4'; }} />
              </div>
              <div className="ml-3 flex flex-col justify-center min-w-0">
                <span className="font-bold text-slate-800 text-base sm:text-lg leading-tight truncate max-w-[190px] sm:max-w-xs md:max-w-md lg:max-w-none">{displaySchoolName}</span>
                <span className="inline-flex items-center text-[11px] text-emerald-700 font-semibold tracking-wide uppercase mt-0.5">{getRoleLabel(activeRole)}</span>
              </div>
            </div>
            
            <div className="hidden sm:flex sm:items-center sm:space-x-3">
              {isRoleSwitchAllowed && (
                <div className="relative">
                  <button 
                    onClick={() => setIsRoleDropdownOpen(!isRoleDropdownOpen)}
                    className="flex items-center space-x-2 bg-emerald-50 hover:bg-emerald-100/80 text-emerald-800 min-h-[40px] px-3.5 py-2 rounded-lg border border-emerald-200 transition-colors mr-1"
                  >
                    <UserSquare2 className="w-4 h-4 text-emerald-700" />
                    <span className="text-sm font-medium">{isTestModeAllowed ? 'Test Mode' : 'Mode'}: {getRoleLabel(activeRole)}</span>
                    <ChevronDown className="w-4 h-4 text-emerald-700" />
                  </button>
                  
                  {isRoleDropdownOpen && (
                    <div className="absolute right-0 mt-2 w-60 bg-white rounded-xl shadow-sm border border-slate-200 py-1.5 z-50">
                      {isVirtualMode && isSuperAdmin && (
                        <div className="px-3 py-2 border-b border-slate-100 bg-emerald-50/50 space-y-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setIsRoleDropdownOpen(false);
                              window.dispatchEvent(new CustomEvent('open-virtual-persona-picker'));
                            }}
                            className="w-full flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold transition-colors"
                          >
                            <Users className="w-3.5 h-3.5" />
                            <span>{isImpersonating ? 'Ganti Akun Uji...' : 'Pilih Akun Uji Spesifik...'}</span>
                          </button>
                          {isImpersonating && (
                            <button
                              type="button"
                              onClick={() => {
                                impersonateUser(null);
                                setIsRoleDropdownOpen(false);
                              }}
                              className="w-full text-center text-[11px] font-semibold text-amber-800 hover:underline"
                            >
                              Reset ke Akun Admin Asli
                            </button>
                          )}
                        </div>
                      )}
                      <div className="px-4 py-2 text-[11px] font-semibold text-slate-500 uppercase tracking-wider border-b border-slate-100">
                        {isTestModeAllowed ? 'Switch Role (Test)' : 'Ganti Peran'}
                      </div>
                      {availableRoles.map(role => (
                        <button
                          key={role.id}
                          onClick={() => {
                            switchRole(role.id);
                            setIsRoleDropdownOpen(false);
                          }}
                          className={`w-full text-left px-4 py-2 text-sm transition-colors ${
                            activeRole === role.id ? 'bg-emerald-50 text-emerald-800 font-semibold' : 'text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          {role.label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
              <NotificationBellMenu />
              <div className="text-right">
                <div className="text-sm font-semibold text-slate-800 flex items-center justify-end gap-1.5">
                  {isImpersonating && (
                    <span className="px-1.5 py-0.5 rounded-md bg-amber-100 text-amber-900 border border-amber-200 text-[10px] font-bold uppercase tracking-wide">
                      Akun Uji
                    </span>
                  )}
                  <span>{profile?.name}</span>
                </div>
                <div className="text-xs text-slate-500">
                  {isImpersonating
                    ? `${profile?.email || profile?.uid} • Operator: ${realProfile?.name}`
                    : profile?.email}
                </div>
              </div>
              <div className="h-9 w-9 rounded-full overflow-hidden bg-emerald-100 flex items-center justify-center text-emerald-800 font-bold uppercase border border-emerald-200">
                {profile?.photoUrl ? (
                  <img src={profile.photoUrl} alt={profile.name} className="h-full w-full object-cover" />
                ) : (
                  profile?.name?.charAt(0) || 'U'
                )}
              </div>
              {!isPublicDemo && (
              <button
                onClick={handleLogout}
                className="ml-2 p-2.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors"
                title="Keluar"
              >
                <LogOut className="h-5 w-5" />
              </button>
              )}
            </div>

            <div className="flex items-center sm:hidden space-x-2">
              <NotificationBellMenu />
              <button
                onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
                aria-label="Toggle Menu"
                className="p-2.5 min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-slate-600 hover:text-emerald-800 hover:bg-emerald-50 border border-slate-200 focus:outline-none focus:ring-2 focus:ring-emerald-600/30"
              >
                {isMobileMenuOpen ? (
                  <X className="block h-5 w-5" aria-hidden="true" />
                ) : (
                  <Menu className="block h-5 w-5" aria-hidden="true" />
                )}
              </button>
            </div>
          </div>
        </div>

        {/* Mobile menu */}
        {isMobileMenuOpen && (
          <div className="sm:hidden border-t border-slate-200 bg-white">
            <div className="pt-4 pb-3 px-4 flex items-center">
              <div className="flex-shrink-0">
                <div className="h-10 w-10 rounded-full overflow-hidden bg-emerald-100 border border-emerald-200 flex items-center justify-center text-emerald-800 font-bold uppercase text-lg">
                  {profile?.photoUrl ? (
                    <img src={profile.photoUrl} alt={profile.name} className="h-full w-full object-cover" />
                  ) : (
                    profile?.name?.charAt(0) || 'U'
                  )}
                </div>
              </div>
              <div className="ml-3 min-w-0">
                <div className="text-sm font-semibold text-slate-800 truncate">{profile?.name}</div>
                <div className="text-xs text-slate-500 truncate">{profile?.email}</div>
              </div>
            </div>
            
              {isRoleSwitchAllowed && (
              <div className="px-4 py-3 border-t border-slate-100 space-y-2.5">
                {isVirtualMode && isSuperAdmin && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setIsMobileMenuOpen(false);
                        window.dispatchEvent(new CustomEvent('open-virtual-persona-picker'));
                      }}
                      className="flex-1 flex items-center justify-center gap-1.5 min-h-[40px] px-3 py-2 rounded-lg bg-emerald-700 text-white text-xs font-semibold"
                    >
                      <Users className="w-3.5 h-3.5" />
                      <span>{isImpersonating ? 'Ganti Akun Uji Sandbox' : 'Pilih Akun Uji Sandbox'}</span>
                    </button>
                    {isImpersonating && (
                      <button
                        type="button"
                        onClick={() => {
                          impersonateUser(null);
                          setIsMobileMenuOpen(false);
                        }}
                        className="min-h-[40px] px-3 py-2 rounded-lg bg-amber-100 text-amber-900 text-xs font-semibold border border-amber-300"
                      >
                        Reset
                      </button>
                    )}
                  </div>
                )}
                <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider mb-2">{isTestModeAllowed ? 'Switch Role (Test)' : 'Ganti Peran'}</p>
                <div className="grid grid-cols-2 gap-2">
                  {availableRoles.map(role => (
                    <button
                      key={role.id}
                      onClick={() => {
                        switchRole(role.id);
                        setIsMobileMenuOpen(false);
                      }}
                      className={`text-left px-3 py-2.5 text-sm rounded-lg transition-colors ${
                        activeRole === role.id ? 'bg-emerald-50 text-emerald-800 font-semibold border border-emerald-200' : 'bg-slate-50 text-slate-700 border border-slate-200'
                      }`}
                    >
                      {role.label}
                    </button>
                  ))}
                </div>
              </div>
            )}
            <div className="mt-2 space-y-1 pb-3 px-3 border-t border-slate-100 pt-2">
              <button
                onClick={handleLogout}
                className="flex items-center w-full min-h-[42px] px-3 py-2.5 rounded-lg text-sm font-semibold text-rose-600 hover:bg-rose-50"
              >
                <LogOut className="mr-3 h-5 w-5" />
                Keluar
              </button>
            </div>
          </div>
        )}
      </nav>
      <GlobalPeriodContextBar />
      <main className="flex-1 w-full max-w-[1600px] mx-auto px-3 sm:px-6 lg:px-8 py-5 sm:py-8 print:p-0 print:m-0 print:max-w-none">
        {children}
        <SponsoredAdSlot
          slot="DASHBOARD_BANNER"
          role={activeRole}
          className={(profile as any)?.className}
          schoolName={displaySchoolName}
          schoolAddress={readiness?.existingData?.address}
          adExempt={Boolean((activeTenant as any)?.adExempt)}
          wrapperClassName="mt-8"
        />
      </main>
      <UpdatePrompt />
    </div>
  );
}
