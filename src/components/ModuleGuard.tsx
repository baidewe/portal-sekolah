import React from 'react';
import { useTenant } from '../foundation/tenant/TenantContext';
import { PLATFORM_MODULE_CATALOG } from '../foundation/modules/moduleRegistry';

interface ModuleGuardProps {
  moduleCode: string;
  children: React.ReactNode;
  fallback?: React.ReactNode;
}

export function ModuleGuard({ moduleCode, children, fallback }: ModuleGuardProps) {
  const { entitlement, loading } = useTenant();

  if (loading) return null;

  const moduleDef = PLATFORM_MODULE_CATALOG.find((m) => m.id === moduleCode);
  const moduleLabel = moduleDef ? `${moduleDef.name} (${moduleCode})` : moduleCode;

  const isGlobalMaintenance = entitlement?.maintenanceModules?.includes(moduleCode) ?? false;
  const isGlobalArchived = entitlement?.archivedModules?.includes(moduleCode) ?? false;
  const hasAccess = entitlement?.activeModules?.includes(moduleCode) ?? false;

  if (!hasAccess) {
    if (fallback) return <>{fallback}</>;

    if (isGlobalMaintenance) {
      const customNote = entitlement?.globalModuleMessages?.[moduleCode];
      return (
        <div className="p-8 flex flex-col items-center justify-center text-center bg-amber-50/70 rounded-xl border border-amber-200 my-8 max-w-2xl mx-auto">
          <div className="w-16 h-16 bg-amber-100 text-amber-600 rounded-full flex items-center justify-center mb-4">
            <svg className="w-8 h-8" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"
              />
            </svg>
          </div>
          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-100 text-amber-800 mb-2">
            PEMELIHARAAN SISTEM PUSAT
          </span>
          <h3 className="text-lg font-bold text-gray-900 mb-2">Modul Sedang Dalam Pemeliharaan</h3>
          <p className="text-gray-600 max-w-md text-sm leading-relaxed">
            Modul <strong>{moduleLabel}</strong> sedang dalam pemeliharaan atau pembaruan oleh Tim Platform EduOS.
          </p>
          {customNote && (
            <div className="mt-3 px-4 py-2.5 bg-white border border-amber-200 rounded-lg text-sm text-amber-900 max-w-md">
              {customNote}
            </div>
          )}
          <p className="text-xs text-gray-500 mt-4">
            Data dan paket langganan sekolah Anda tetap aman. Akses akan otomatis pulih setelah pemeliharaan selesai.
          </p>
        </div>
      );
    }

    if (isGlobalArchived) {
      return (
        <div className="p-8 flex flex-col items-center justify-center text-center bg-slate-50 rounded-xl border border-slate-200 my-8 max-w-2xl mx-auto">
          <div className="w-16 h-16 bg-slate-200 text-slate-600 rounded-full flex items-center justify-center mb-4">
            <svg className="w-8 h-8" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M5 8h14M5 8a2 2 0 110-4h14a2 2 0 110 4M5 8v10a2 2 0 002 2h10a2 2 0 002-2V8m-9 4h4"
              />
            </svg>
          </div>
          <h3 className="text-lg font-bold text-gray-900 mb-2">Modul Diarsipkan</h3>
          <p className="text-gray-500 max-w-md text-sm">
            Modul <strong>{moduleLabel}</strong> telah dihentikan atau diarsipkan secara global oleh Platform EduOS.
            Silakan hubungi Administrator Platform untuk informasi lebih lanjut.
          </p>
        </div>
      );
    }

    return (
      <div className="p-8 flex flex-col items-center justify-center text-center bg-gray-50 rounded-xl border border-gray-100 my-8 max-w-2xl mx-auto">
        <div className="w-16 h-16 bg-red-50 text-red-500 rounded-full flex items-center justify-center mb-4">
          <svg className="w-8 h-8" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
          </svg>
        </div>
        <h3 className="text-lg font-bold text-gray-900 mb-2">Modul Tidak Tersedia</h3>
        <p className="text-gray-500 max-w-md text-sm">
          Modul <strong>{moduleLabel}</strong> belum diaktifkan atau tidak termasuk dalam paket langganan saat ini.
          Silakan hubungi Administrator Platform untuk informasi lebih lanjut.
        </p>
      </div>
    );
  }

  return <>{children}</>;
}
