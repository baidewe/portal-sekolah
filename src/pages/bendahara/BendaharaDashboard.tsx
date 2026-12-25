import React, { useState } from 'react';
import { CreditCard, History, CheckSquare, FileText, ClipboardList, Calendar } from 'lucide-react';
import MasterTagihanPanel from './MasterTagihanPanel';
import PersetujuanPembayaranPanel from './PersetujuanPembayaranPanel';
import RiwayatPembayaranPanel from './RiwayatPembayaranPanel';
import LaporanTunggakanPanel from './LaporanTunggakanPanel';
import FinancePeriodPanel from './FinancePeriodPanel';
import SetupChecklistWidget from '../../components/onboarding/SetupChecklistWidget';

export default function BendaharaDashboard() {
  const [activeTab, setActiveTab] = useState<'persetujuan' | 'riwayat' | 'master' | 'laporan' | 'period'>('persetujuan');

  const tabs = [
    { id: 'persetujuan', label: 'Persetujuan Pembayaran', icon: CheckSquare },
    { id: 'riwayat', label: 'Riwayat Pembayaran', icon: History },
    { id: 'master', label: 'Master Tagihan', icon: ClipboardList },
    { id: 'laporan', label: 'Laporan Tunggakan', icon: FileText },
    { id: 'period', label: 'Periode Keuangan', icon: Calendar },
  ];

  return (
    <div className="max-w-7xl mx-auto space-y-5 sm:space-y-6">
      <div className="bg-white rounded-xl shadow-none sm:shadow-sm border border-slate-200 p-5 sm:p-7 relative overflow-hidden">
        <div className="absolute top-0 right-0 p-6 opacity-5 pointer-events-none text-emerald-700">
          <CreditCard className="w-28 h-28" />
        </div>
        
        <div className="relative z-10">
          <div className="flex items-center space-x-3 mb-2">
            <span className="bg-emerald-50 text-emerald-800 border border-emerald-200 text-xs font-bold px-3 py-1 rounded-full uppercase tracking-wider">Bendahara / Kasir</span>
          </div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-800 mb-1.5 tracking-tight">Manajemen Keuangan</h1>
          <p className="text-slate-500 text-sm max-w-2xl">Kelola persetujuan tagihan dari siswa, kelola master tagihan, dan pantau rekap tunggakan siswa.</p>
        </div>
      </div>

      <SetupChecklistWidget
        currentRole="bendahara"
        onNavigateTab={(tab) => setActiveTab(tab as any)}
        supportedTabs={['persetujuan', 'riwayat', 'master', 'laporan', 'period']}
      />

      <div className="bg-white rounded-xl shadow-none sm:shadow-sm border border-slate-200 overflow-hidden">
        <div className="flex border-b border-slate-200 overflow-x-auto no-scrollbar">
          {tabs.map(tab => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id as any)}
              className={`flex items-center px-4 sm:px-5 py-3.5 text-sm font-semibold border-b-2 whitespace-nowrap transition-colors ${
                activeTab === tab.id
                  ? 'border-emerald-700 text-emerald-800 bg-emerald-50/40'
                  : 'border-transparent text-slate-500 hover:text-slate-800 hover:bg-slate-50'
              }`}
            >
              <tab.icon className="w-4 h-4 mr-2" />
              {tab.label}
            </button>
          ))}
        </div>

        <div className="p-4 sm:p-6">
          {activeTab === 'persetujuan' && <PersetujuanPembayaranPanel />}
          {activeTab === 'riwayat' && <RiwayatPembayaranPanel />}
          {activeTab === 'master' && <MasterTagihanPanel />}
          {activeTab === 'laporan' && <LaporanTunggakanPanel />}
          {activeTab === 'period' && <FinancePeriodPanel />}
        </div>
      </div>
    </div>
  );
}
