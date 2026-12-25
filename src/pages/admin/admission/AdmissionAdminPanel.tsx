import React, { useState, useEffect } from 'react';
import { PermissionGuard } from '../../../components/PermissionGuard';
import ApplicantListTab from './ApplicantListTab';
import SelectionConfigTab from './SelectionConfigTab';
import AdminDashboardTab from './AdminDashboardTab';

export default function AdmissionAdminPanel({ hideHeader = false }: { hideHeader?: boolean } = {}) {
  const [activeTab, setActiveTab] = useState<'dashboard' | 'list' | 'selection'>('dashboard');

  return (
    <div className="space-y-6">
      {!hideHeader && (
        <div className="flex justify-between items-center">
          <h2 className="text-xl sm:text-2xl font-bold text-slate-800 tracking-tight">Dashboard PPDB (Panitia)</h2>
        </div>
      )}

      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <nav className="flex overflow-x-auto no-scrollbar border-b border-slate-200">
          <button
            onClick={() => setActiveTab('dashboard')}
            className={`whitespace-nowrap py-3.5 px-5 border-b-2 font-semibold text-sm transition-colors ${
              activeTab === 'dashboard'
                ? 'border-emerald-700 text-emerald-800 bg-emerald-50/40'
                : 'border-transparent text-slate-500 hover:text-slate-800 hover:bg-slate-50'
            }`}
          >
            Ringkasan
          </button>
          <button
            onClick={() => setActiveTab('list')}
            className={`whitespace-nowrap py-3.5 px-5 border-b-2 font-semibold text-sm transition-colors ${
              activeTab === 'list'
                ? 'border-emerald-700 text-emerald-800 bg-emerald-50/40'
                : 'border-transparent text-slate-500 hover:text-slate-800 hover:bg-slate-50'
            }`}
          >
            Daftar Calon Siswa
          </button>
          <PermissionGuard permission="admission:select">
            <button
              onClick={() => setActiveTab('selection')}
              className={`whitespace-nowrap py-3.5 px-5 border-b-2 font-semibold text-sm transition-colors ${
                activeTab === 'selection'
                  ? 'border-emerald-700 text-emerald-800 bg-emerald-50/40'
                  : 'border-transparent text-slate-500 hover:text-slate-800 hover:bg-slate-50'
              }`}
            >
              Konfigurasi & Seleksi
            </button>
          </PermissionGuard>
        </nav>
      </div>

      <div className="mt-6">
        {activeTab === 'dashboard' && <AdminDashboardTab />}
        {activeTab === 'list' && <ApplicantListTab />}
        {activeTab === 'selection' && (
          <PermissionGuard permission="admission:select" fallback={<div>Akses Ditolak</div>}>
            <SelectionConfigTab />
          </PermissionGuard>
        )}
      </div>
    </div>
  );
}
