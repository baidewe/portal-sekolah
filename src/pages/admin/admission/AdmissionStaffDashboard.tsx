import React from 'react';
import { ClipboardList } from 'lucide-react';
import AdmissionAdminPanel from './AdmissionAdminPanel';

export default function AdmissionStaffDashboard() {
  return (
    <div className="space-y-6 flex flex-col">
      <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
        <div className="bg-gradient-to-r from-emerald-700 to-teal-700 p-6 md:p-8 text-white">
          <div className="flex items-center gap-3 mb-2">
            <div className="w-10 h-10 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
              <ClipboardList className="w-6 h-6 text-white" />
            </div>
            <h2 className="text-2xl md:text-3xl font-bold">Dashboard Panitia PPDB</h2>
          </div>
          <p className="text-emerald-50 text-sm md:text-base">
            Verifikasi berkas calon siswa, pengelolaan seleksi, dan konfirmasi kupon manfaat penerimaan.
          </p>
        </div>
      </div>

      <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-5 md:p-6">
        <AdmissionAdminPanel hideHeader />
      </div>
    </div>
  );
}
