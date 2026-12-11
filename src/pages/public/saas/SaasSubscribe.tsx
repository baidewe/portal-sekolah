import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, Sparkles, MessageCircle, KeyRound, Phone, User } from 'lucide-react';
import {
  DEFAULT_ADMIN_WA_DISPLAY,
  SchoolRegistrationRequest,
  schoolRegistrationService,
} from '../../../foundation/registration/SchoolRegistrationService';

export default function SaasSubscribe() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [adminWa, setAdminWa] = useState<string>(DEFAULT_ADMIN_WA_DISPLAY);
  const [submitted, setSubmitted] = useState<SchoolRegistrationRequest | null>(null);

  const [formData, setFormData] = useState({
    schoolName: '',
    schoolLevel: 'SMA',
    region: '',
    tenantId: '',
    picName: '',
    picWa: '',
    email: '',
  });

  useEffect(() => {
    schoolRegistrationService.getAdminWhatsApp().then(setAdminWa);
  }, []);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    const { name, value } = e.target;
    setFormData({
      ...formData,
      [name]: name === 'tenantId' ? value.toLowerCase().replace(/[^a-z0-9-]/g, '') : value,
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await schoolRegistrationService.submitRegistration(formData);
      if (res.isFailure) {
        setError(res.getError());
      } else {
        setSubmitted(res.getValue());
      }
    } catch (err: any) {
      setError(err?.message || 'Terjadi kesalahan. Silakan coba lagi.');
    } finally {
      setLoading(false);
    }
  };

  if (submitted) {
    const waAdminLink = schoolRegistrationService.buildSchoolToAdminWaLink(adminWa, submitted);
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col font-sans text-gray-900 justify-center items-center py-12 px-4 sm:px-6 lg:px-8">
        <div className="max-w-lg w-full bg-white p-8 sm:p-10 rounded-2xl shadow-sm border border-gray-200 space-y-6 text-center">
          <div className="w-16 h-16 bg-emerald-100 text-emerald-600 rounded-full flex items-center justify-center mx-auto">
            <CheckCircle2 className="w-9 h-9" />
          </div>
          <div>
            <span className="inline-flex items-center px-3 py-1 rounded-full text-xs font-bold bg-amber-50 text-amber-800 border border-amber-200 mb-3">
              MENUNGGU VERIFIKASI WHATSAPP
            </span>
            <h2 className="text-2xl font-extrabold text-gray-900">Pendaftaran Sekolah Diterima!</h2>
            <p className="text-sm text-gray-600 mt-2 leading-relaxed">
              Terima kasih, Bapak/Ibu <strong>{submitted.picName}</strong>. Data pendaftaran <strong>{submitted.schoolName}</strong> sudah masuk ke tim EduOS.
            </p>
          </div>

          <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 text-left text-xs space-y-2 text-gray-700">
            <div className="flex justify-between">
              <span className="text-gray-500">Sekolah</span>
              <strong className="text-gray-900">{submitted.schoolName} ({submitted.schoolLevel})</strong>
            </div>
            <div className="flex justify-between">
              <span className="text-gray-500">URL Portal</span>
              <strong className="font-mono text-blue-700">/s/{submitted.tenantId}</strong>
            </div>
            <div className="flex justify-between">
              <span className="text-gray-500">WhatsApp PIC</span>
              <strong className="text-gray-900">{submitted.picWa}</strong>
            </div>
            <div className="flex justify-between">
              <span className="text-gray-500">Email Admin</span>
              <strong className="text-gray-900">{submitted.email}</strong>
            </div>
          </div>

          <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-left text-xs text-emerald-900 leading-relaxed">
            <strong>Langkah Selanjutnya:</strong>
            <ol className="list-decimal list-inside mt-1.5 space-y-1">
              <li>Admin EduOS akan menghubungi WhatsApp Anda untuk konfirmasi singkat, koordinasi pendampingan awal, dan mengirimkan <strong>Kode Aktivasi</strong>.</li>
              <li>Anda juga bisa langsung menyapa Admin EduOS melalui tombol WhatsApp di bawah untuk mempercepat verifikasi.</li>
            </ol>
          </div>

          <div className="space-y-3">
            <a
              href={waAdminLink}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full inline-flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold shadow-sm transition-colors"
            >
              <MessageCircle className="w-5 h-5" />
              Konfirmasi Cepat via WhatsApp ({adminWa})
            </a>
            <Link
              to={`/activate?email=${encodeURIComponent(submitted.email)}`}
              className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 text-sm font-semibold transition-colors"
            >
              <KeyRound className="w-4 h-4" />
              Sudah Menerima Kode? Aktifkan Portal
            </Link>
            <Link to="/" className="block text-sm text-gray-500 hover:text-gray-800 pt-1">
              &larr; Kembali ke Beranda EduOS
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col font-sans text-gray-900 justify-center items-center py-12 px-4 sm:px-6 lg:px-8">
      <div className="max-w-lg w-full space-y-6 bg-white p-8 sm:p-10 rounded-2xl shadow-sm border border-gray-200">
        <div className="text-center">
          <Link to="/" className="inline-flex items-center space-x-2 mb-5">
            <div className="w-10 h-10 bg-blue-600 rounded-xl flex items-center justify-center shadow-sm">
              <span className="text-white font-bold text-2xl">E</span>
            </div>
            <span className="text-2xl font-bold tracking-tight text-gray-900">
              Edu<span className="text-blue-600">OS</span>
            </span>
          </Link>
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-bold mb-3">
            <Sparkles className="w-3.5 h-3.5" />
            100% GRATIS • VERIFIKASI AKTIVASI VIA WHATSAPP
          </div>
          <h2 className="text-2xl sm:text-3xl font-extrabold text-gray-900">Daftar Sekolah Gratis</h2>
          <p className="text-gray-500 text-sm mt-2">
            Isi data sekolah dan nomor WhatsApp aktif penanggung jawab untuk menerima <strong>Kode Aktivasi Portal</strong> secara personal dari tim EduOS.
          </p>
        </div>

        {error && (
          <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm">
            {error}
          </div>
        )}

        <form className="space-y-4" onSubmit={handleSubmit}>
          <div>
            <label htmlFor="schoolName" className="block text-sm font-medium text-gray-700">
              Nama Sekolah / Madrasah
            </label>
            <input
              id="schoolName"
              name="schoolName"
              type="text"
              required
              value={formData.schoolName}
              onChange={handleChange}
              className="mt-1 block w-full px-4 py-2.5 border border-gray-300 rounded-xl focus:ring-blue-500 focus:border-blue-500 text-sm"
              placeholder="Contoh: SMA Islam Diponegoro Wagir"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="schoolLevel" className="block text-sm font-medium text-gray-700">
                Jenjang Pendidikan
              </label>
              <select
                id="schoolLevel"
                name="schoolLevel"
                value={formData.schoolLevel}
                onChange={handleChange}
                className="mt-1 block w-full px-4 py-2.5 border border-gray-300 rounded-xl focus:ring-blue-500 focus:border-blue-500 bg-white text-sm"
              >
                <option value="SD">SD / MI</option>
                <option value="SMP">SMP / MTs</option>
                <option value="SMA">SMA / MA</option>
                <option value="SMK">SMK</option>
              </select>
            </div>
            <div>
              <label htmlFor="region" className="block text-sm font-medium text-gray-700">
                Kota / Kabupaten & Provinsi
              </label>
              <input
                id="region"
                name="region"
                type="text"
                required
                value={formData.region}
                onChange={handleChange}
                className="mt-1 block w-full px-4 py-2.5 border border-gray-300 rounded-xl focus:ring-blue-500 focus:border-blue-500 text-sm"
                placeholder="Contoh: Malang, Jawa Timur"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="picName" className="block text-sm font-medium text-gray-700">
                Nama PIC (Kepsek / Operator)
              </label>
              <div className="relative mt-1">
                <User className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="picName"
                  name="picName"
                  type="text"
                  required
                  value={formData.picName}
                  onChange={handleChange}
                  className="block w-full pl-9 pr-4 py-2.5 border border-gray-300 rounded-xl focus:ring-blue-500 focus:border-blue-500 text-sm"
                  placeholder="Nama lengkap PIC"
                />
              </div>
            </div>
            <div>
              <label htmlFor="picWa" className="block text-sm font-medium text-gray-700">
                No. WhatsApp Aktif (Wajib)
              </label>
              <div className="relative mt-1">
                <Phone className="w-4 h-4 text-emerald-600 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="picWa"
                  name="picWa"
                  type="tel"
                  required
                  value={formData.picWa}
                  onChange={handleChange}
                  className="block w-full pl-9 pr-4 py-2.5 border border-gray-300 rounded-xl focus:ring-blue-500 focus:border-blue-500 text-sm"
                  placeholder="08xxxxxxxxxx"
                />
              </div>
            </div>
          </div>

          <div>
            <label htmlFor="tenantId" className="block text-sm font-medium text-gray-700">
              Kode / URL Portal Sekolah
            </label>
            <div className="mt-1 flex rounded-xl shadow-sm">
              <span className="inline-flex items-center px-3 rounded-l-xl border border-r-0 border-gray-300 bg-gray-50 text-gray-500 text-xs sm:text-sm">
                /s/
              </span>
              <input
                type="text"
                name="tenantId"
                id="tenantId"
                required
                value={formData.tenantId}
                onChange={handleChange}
                className="flex-1 block w-full px-4 py-2.5 border border-gray-300 rounded-none rounded-r-xl focus:ring-blue-500 focus:border-blue-500 text-sm font-mono"
                placeholder="binabangsa"
              />
            </div>
          </div>

          <div>
            <label htmlFor="email" className="block text-sm font-medium text-gray-700">
              Email Google Admin Sekolah
            </label>
            <input
              id="email"
              name="email"
              type="email"
              required
              value={formData.email}
              onChange={handleChange}
              className="mt-1 block w-full px-4 py-2.5 border border-gray-300 rounded-xl focus:ring-blue-500 focus:border-blue-500 text-sm"
              placeholder="admin@sekolah.sch.id"
            />
          </div>

          <div className="p-3.5 rounded-xl bg-blue-50/70 border border-blue-200 text-xs text-blue-900 space-y-1">
            <div className="font-bold flex items-center gap-1.5 text-blue-800">
              <MessageCircle className="w-4 h-4" /> Verifikasi Personal via WhatsApp
            </div>
            <p className="leading-relaxed">
              Kode aktivasi akan dikirim langsung ke WhatsApp PIC setelah verifikasi singkat oleh Admin EduOS ({adminWa}). Seluruh 13 modul portal sekolah langsung aktif penuh.
            </p>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full flex justify-center py-3 px-4 border border-transparent rounded-xl shadow-sm text-sm font-bold text-white bg-blue-600 hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-500 disabled:opacity-50"
          >
            {loading ? 'Mengirim Pendaftaran...' : 'Daftar & Minta Kode Aktivasi WA'}
          </button>
        </form>

        <div className="pt-3 border-t border-gray-100 flex flex-col sm:flex-row items-center justify-between gap-2 text-sm text-gray-500">
          <Link to="/activate" className="font-semibold text-indigo-600 hover:text-indigo-800 inline-flex items-center gap-1">
            <KeyRound className="w-4 h-4" /> Sudah Punya Kode Aktivasi?
          </Link>
          <Link to="/login" className="hover:text-gray-800">
            Sudah aktif? <span className="font-semibold text-blue-600">Masuk</span>
          </Link>
        </div>
      </div>
    </div>
  );
}
