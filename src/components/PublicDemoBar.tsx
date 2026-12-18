import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ShieldCheck,
  BookOpen,
  Users,
  RotateCcw,
  ArrowRight,
  LogOut,
  Layers,
  X,
  CheckCircle2,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { DEMO_ROLE_ACCOUNTS, type PublicDemoRole } from '../foundation/sandbox/demoSchoolSeed';

const ROLE_BUTTONS: Array<{
  role: PublicDemoRole;
  label: string;
  icon: React.ReactNode;
}> = [
  { role: 'admin', label: 'Kepala Sekolah', icon: <ShieldCheck className="w-3.5 h-3.5" /> },
  { role: 'curriculum', label: 'Waka Kurikulum', icon: <BookOpen className="w-3.5 h-3.5" /> },
  { role: 'teacher', label: 'Guru & Wali Kelas', icon: <Users className="w-3.5 h-3.5" /> },
];

const EXTRA_ROLES = [
  {
    name: 'Tata Usaha (TU)',
    desc: 'Cetak Kartu Pelajar massal dengan template sekolah, arsip legal digital ber-QR, & administrasi surat.',
  },
  {
    name: 'Bendahara / Kasir',
    desc: 'Master tagihan SPP, verifikasi bukti bayar, laporan tunggakan, & ringkasan kas otomatis ke Kepala Sekolah.',
  },
  {
    name: 'Siswa & Alumni',
    desc: 'Kelas Digital (LMS), Buku Interaktif guru, kartu pelajar digital, jadwal, nilai, & tugas titipan piket.',
  },
  {
    name: 'Orang Tua / Wali',
    desc: 'Pantau kehadiran harian anak (termasuk deteksi bolos parsial), progres belajar, dan status pembayaran SPP.',
  },
  {
    name: 'Admin Sekolah',
    desc: 'Pengelolaan peran dinamis, kop surat resmi, BYOK AI, backup terisolasi, & Mode Virtual uji sistem.',
  },
];

export default function PublicDemoBar() {
  const navigate = useNavigate();
  const { isPublicDemo, publicDemoRole, switchPublicDemoRole, resetPublicDemo, exitPublicDemo } = useAuth();
  const [showOtherRolesModal, setShowOtherRolesModal] = useState(false);
  const [busy, setBusy] = useState(false);

  if (!isPublicDemo) return null;

  const handleSwitchRole = async (role: PublicDemoRole) => {
    if (busy || role === publicDemoRole) return;
    setBusy(true);
    try {
      await switchPublicDemoRole(role);
    } finally {
      setBusy(false);
    }
  };

  const handleReset = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await resetPublicDemo();
    } finally {
      setBusy(false);
    }
  };

  const handleRegister = async () => {
    await exitPublicDemo();
    navigate('/subscribe');
  };

  const handleExit = async () => {
    await exitPublicDemo();
    navigate('/');
  };

  return (
    <>
      <div className="bg-slate-900 text-white border-b border-slate-700 sticky top-0 z-40 print:hidden">
        <div className="max-w-[1600px] mx-auto px-3 sm:px-6 lg:px-8 py-2 flex flex-wrap items-center justify-between gap-2">
          {/* Left: Demo indicator + 3 Backbone Role Switcher */}
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              Demo Interaktif
            </span>

            <div className="inline-flex flex-wrap items-center bg-slate-800 p-0.5 rounded-lg border border-slate-700">
              {ROLE_BUTTONS.map((btn) => {
                const active = publicDemoRole === btn.role;
                return (
                  <button
                    key={btn.role}
                    type="button"
                    disabled={busy}
                    onClick={() => handleSwitchRole(btn.role)}
                    title={DEMO_ROLE_ACCOUNTS[btn.role].subtitle}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold transition-colors ${
                      active
                        ? 'bg-blue-600 text-white shadow-sm'
                        : 'text-slate-300 hover:text-white hover:bg-slate-700/70'
                    }`}
                  >
                    {btn.icon}
                    <span>{btn.label}</span>
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => setShowOtherRolesModal(true)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium bg-indigo-500/20 text-indigo-200 hover:bg-indigo-500/30 border border-indigo-400/30 transition-colors"
            >
              <Layers className="w-3.5 h-3.5" />
              <span>+5 Role Lain</span>
            </button>
          </div>

          {/* Right: Reset, Register CTA, Exit */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleReset}
              disabled={busy}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium text-slate-300 hover:text-white hover:bg-slate-800 border border-slate-700 transition-colors"
              title="Reset data demo ke kondisi awal"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span className="hidden md:inline">Reset</span>
            </button>
            <button
              type="button"
              onClick={handleRegister}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold bg-emerald-500 hover:bg-emerald-600 text-slate-950 transition-colors shadow-sm"
            >
              <span>Daftar Sekolah Gratis</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={handleExit}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium text-slate-300 hover:text-rose-200 hover:bg-slate-800 border border-slate-700 transition-colors"
              title="Keluar dari Demo"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Keluar</span>
            </button>
          </div>
        </div>
      </div>

      {/* Modal: 5 Additional Interconnected Roles Available Upon Free Registration */}
      {showOtherRolesModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="bg-white rounded-2xl w-full max-w-xl shadow-2xl border border-gray-100 overflow-hidden">
            <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between">
              <div>
                <h3 className="font-bold text-base">Masih Ada 5 Peran Terhubung Lainnya di EduOS</h3>
                <p className="text-xs text-slate-300 mt-0.5">
                  Demo menampilkan 3 peran inti (KS, Kurikulum, Guru). Saat sekolah mendaftar gratis, seluruh peran aktif &amp; saling sinkron otomatis.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowOtherRolesModal(false)}
                className="text-slate-400 hover:text-white p-1"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-3">
              {EXTRA_ROLES.map((item) => (
                <div
                  key={item.name}
                  className="flex items-start gap-3 p-3 rounded-xl bg-slate-50 border border-slate-100"
                >
                  <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                  <div>
                    <div className="font-bold text-sm text-gray-900">{item.name}</div>
                    <p className="text-xs text-gray-600 mt-0.5 leading-relaxed">{item.desc}</p>
                  </div>
                </div>
              ))}

              <div className="pt-3 flex flex-col sm:flex-row items-center justify-between gap-3 border-t border-gray-100">
                <p className="text-xs text-gray-600">
                  Operasional sekolah lebih <strong>terstruktur, efisien, dan meringankan kerja lembaga</strong> — 100% gratis.
                </p>
                <button
                  type="button"
                  onClick={handleRegister}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-bold transition-colors shrink-0"
                >
                  <span>Daftarkan Sekolah Gratis</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
