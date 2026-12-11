import React, { useState, useEffect } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { KeyRound, CheckCircle2, ArrowRight, Globe, MessageCircle } from 'lucide-react';
import {
  ActivationSuccessResult,
  DEFAULT_ADMIN_WA_DISPLAY,
  normalizeWaToIntl,
  schoolRegistrationService,
} from '../../../foundation/registration/SchoolRegistrationService';

export default function ActivateSchool() {
  const [searchParams] = useSearchParams();
  const [email, setEmail] = useState(searchParams.get('email') || '');
  const [code, setCode] = useState(searchParams.get('code') || '');
  const [adminWa, setAdminWa] = useState(DEFAULT_ADMIN_WA_DISPLAY);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activated, setActivated] = useState<ActivationSuccessResult | null>(null);

  useEffect(() => {
    schoolRegistrationService.getAdminWhatsApp().then(setAdminWa);
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await schoolRegistrationService.activateByCode(email, code);
      if (res.isFailure) {
        setError(res.getError());
      } else {
        setActivated(res.getValue());
      }
    } catch (err: any) {
      setError(err?.message || 'Gagal memverifikasi kode aktivasi.');
    } finally {
      setLoading(false);
    }
  };

  if (activated) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col justify-center items-center py-12 px-4 sm:px-6 lg:px-8 font-sans">
        <div className="max-w-lg w-full bg-white p-8 sm:p-10 rounded-2xl shadow-sm border border-gray-200 text-center space-y-6">
          <div className="w-16 h-16 bg-emerald-100 text-emerald-600 rounded-full flex items-center justify-center mx-auto">
            <CheckCircle2 className="w-9 h-9" />
          </div>
          <div>
            <span className="inline-flex items-center px-3 py-1 rounded-full text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 mb-3">
              PORTAL SEKOLAH AKTIF
            </span>
            <h2 className="text-2xl font-extrabold text-gray-900">
              Selamat! {activated.schoolName} Sudah Aktif
            </h2>
            <p className="text-sm text-gray-600 mt-2 leading-relaxed">
              Seluruh 13 modul EduOS sudah siap digunakan. Silakan login menggunakan akun Google <strong>{email}</strong> untuk langsung masuk sebagai <strong>Admin Sekolah</strong> dan memulai Setup Awal.
            </p>
          </div>

          <div className="space-y-3 pt-2">
            <Link
              to={activated.loginUrl}
              className="w-full inline-flex items-center justify-center gap-2 py-3 px-5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-bold shadow-sm transition-colors"
            >
              Masuk Portal Sekolah Sekarang
              <ArrowRight className="w-4 h-4" />
            </Link>
            <Link
              to={activated.websiteUrl}
              className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-5 rounded-xl bg-slate-50 hover:bg-slate-100 text-gray-700 border border-gray-200 text-sm font-semibold transition-colors"
            >
              <Globe className="w-4 h-4" />
              Lihat Website Publik ({activated.websiteUrl})
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-center items-center py-12 px-4 sm:px-6 lg:px-8 font-sans">
      <div className="max-w-md w-full bg-white p-8 sm:p-10 rounded-2xl shadow-sm border border-gray-200 space-y-6">
        <div className="text-center">
          <Link to="/" className="inline-flex items-center space-x-2 mb-5">
            <div className="w-10 h-10 bg-indigo-600 rounded-xl flex items-center justify-center shadow-sm">
              <KeyRound className="w-5 h-5 text-white" />
            </div>
            <span className="text-2xl font-bold tracking-tight text-gray-900">
              Edu<span className="text-indigo-600">OS</span>
            </span>
          </Link>
          <h2 className="text-2xl font-extrabold text-gray-900">Aktivasi Portal Sekolah</h2>
          <p className="text-sm text-gray-500 mt-1.5">
            Masukkan Email Admin Sekolah dan <strong>Kode Aktivasi</strong> yang dikirim oleh Admin EduOS melalui WhatsApp.
          </p>
        </div>

        {error && (
          <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="email" className="block text-sm font-medium text-gray-700">
              Email Google Admin Sekolah
            </label>
            <input
              id="email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="admin@sekolah.sch.id"
              className="mt-1 block w-full px-4 py-2.5 border border-gray-300 rounded-xl text-sm focus:ring-indigo-500 focus:border-indigo-500"
            />
          </div>

          <div>
            <label htmlFor="code" className="block text-sm font-medium text-gray-700">
              Kode Aktivasi WhatsApp
            </label>
            <input
              id="code"
              type="text"
              required
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              placeholder="Contoh: EDU-7K4P-BINA"
              className="mt-1 block w-full px-4 py-3 border border-gray-300 rounded-xl text-base font-mono font-bold tracking-wider text-center uppercase focus:ring-indigo-500 focus:border-indigo-500"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-3 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-bold shadow-sm disabled:opacity-50 transition-colors"
          >
            {loading ? 'Memverifikasi & Menyiapkan Portal...' : 'Aktifkan Portal Sekolah'}
          </button>
        </form>

        <div className="pt-4 border-t border-gray-100 text-center space-y-2 text-xs text-gray-500">
          <p>Belum menerima kode aktivasi atau butuh bantuan?</p>
          <a
            href={`https://wa.me/${normalizeWaToIntl(adminWa)}?text=${encodeURIComponent('Halo Admin EduOS, saya butuh bantuan terkait Kode Aktivasi Portal Sekolah.')}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 text-emerald-700 font-semibold hover:underline"
          >
            <MessageCircle className="w-4 h-4" />
            Hubungi Admin EduOS via WhatsApp ({adminWa})
          </a>
          <div className="pt-1">
            <Link to="/subscribe" className="text-blue-600 hover:underline font-medium">
              Belum mendaftar? Daftar Sekolah Gratis &rarr;
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
