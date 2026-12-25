import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, Megaphone, X, ShieldCheck, GraduationCap, HeartPulse, BookOpen, PlayCircle, MinusCircle, ArrowRight, Users } from 'lucide-react';
import { platformHubService } from '../../../domains/platform/services';
import { SaasWebsiteConfig, DEFAULT_SAAS_WEBSITE_CONFIG } from '../../../domains/platform/types';
import { AdCategory, AD_CATEGORY_LABELS } from '../../../foundation/ads/types';
import { platformAdService } from '../../../foundation/ads/PlatformAdService';

export default function SaasLanding() {
  const [config, setConfig] = useState<SaasWebsiteConfig>(DEFAULT_SAAS_WEBSITE_CONFIG);
  const [loading, setLoading] = useState(true);
  const [showSponsorModal, setShowSponsorModal] = useState(false);

  useEffect(() => {
    const loadConfig = async () => {
      const result = await platformHubService.getSaasWebsiteConfig();
      if (result.isSuccess) {
        setConfig(result.getValue());
      }
      setLoading(false);
    };
    loadConfig();
  }, []);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F8FAF9]">
        <div className="animate-spin rounded-full h-10 w-10 border-2 border-emerald-700 border-t-transparent"></div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F8FAF9] flex flex-col font-sans text-slate-800 overflow-x-hidden">
      {/* Navbar */}
      <header className="bg-white/95 backdrop-blur-sm border-b border-slate-200 sticky top-0 z-50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex justify-between items-center h-16">
            <div className="flex items-center space-x-2.5">
              <div className="w-9 h-9 bg-emerald-700 rounded-lg flex items-center justify-center">
                <span className="text-white font-bold text-lg">E</span>
              </div>
              <span className="text-xl font-bold tracking-tight text-slate-800">
                Edu<span className="text-emerald-700">OS</span>
              </span>
            </div>
            <div className="hidden md:flex items-center space-x-7">
              <a href="#perbandingan" className="text-sm font-medium text-slate-600 hover:text-emerald-700 transition-colors">
                Bedanya EduOS
              </a>
              <Link to="/demo" className="text-sm font-semibold text-emerald-700 hover:text-emerald-800 transition-colors inline-flex items-center gap-1.5">
                <PlayCircle className="w-4 h-4" />
                Demo Interaktif
              </Link>
              <a href="#gratis" className="text-sm font-medium text-slate-600 hover:text-emerald-700 transition-colors">
                Gratis untuk Sekolah
              </a>
              <a href="#mitra-iklan" className="text-sm font-medium text-slate-600 hover:text-emerald-700 transition-colors">
                Mitra & Pasang Iklan
              </a>
            </div>
            <div className="flex items-center space-x-2.5 sm:space-x-3">
              <Link to="/activate" className="hidden sm:inline text-sm font-medium text-emerald-700 hover:text-emerald-800 transition-colors">
                Aktivasi Kode
              </Link>
              <Link to="/login" className="text-sm font-medium text-slate-600 hover:text-emerald-700 transition-colors px-2 py-1.5">
                Masuk
              </Link>
              <Link
                to="/subscribe"
                className="text-sm font-semibold bg-emerald-700 text-white px-4 py-2 rounded-lg hover:bg-emerald-800 transition-colors"
              >
                Daftar Gratis
              </Link>
            </div>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <main className="flex-1">
        <section className="relative overflow-hidden bg-white border-b border-slate-200 pt-14 pb-20 sm:pt-20 sm:pb-28">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 relative z-10">
            <div className="text-center max-w-3xl mx-auto">
              <h1
                className="text-3xl sm:text-4xl md:text-5xl lg:text-6xl font-extrabold tracking-tight text-slate-800 mb-5 leading-tight"
                dangerouslySetInnerHTML={{ __html: config.hero.headline }}
              />
              <p className="text-base sm:text-lg md:text-xl text-slate-600 mb-8 sm:mb-10 leading-relaxed">
                {config.hero.subheadline}
              </p>
              <div className="flex flex-col sm:flex-row flex-wrap items-center justify-center gap-3">
                <Link
                  to="/demo"
                  className="w-full sm:w-auto min-h-[44px] text-sm sm:text-base font-semibold bg-emerald-700 text-white px-7 py-3 rounded-lg hover:bg-emerald-800 transition-colors inline-flex items-center justify-center gap-2"
                >
                  <PlayCircle className="w-5 h-5" />
                  Coba Demo Interaktif
                </Link>
                <Link
                  to={config.hero.ctaLink || '/subscribe'}
                  className="w-full sm:w-auto min-h-[44px] text-sm sm:text-base font-semibold bg-white text-emerald-800 border border-emerald-200 px-7 py-3 rounded-lg hover:bg-emerald-50 transition-colors inline-flex items-center justify-center"
                >
                  {config.hero.ctaText || 'Daftarkan Sekolah Gratis'}
                </Link>
                <button
                  type="button"
                  onClick={() => setShowSponsorModal(true)}
                  className="w-full sm:w-auto min-h-[44px] text-sm sm:text-base font-medium bg-slate-50 text-slate-700 px-6 py-3 rounded-lg border border-slate-200 hover:bg-slate-100 transition-colors inline-flex items-center justify-center gap-2"
                >
                  <Megaphone className="w-4 h-4 text-emerald-700" />
                  Mitra / Sponsor
                </button>
              </div>
            </div>
          </div>

          <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[700px] h-[700px] bg-emerald-50 rounded-full blur-3xl opacity-60 -z-10"></div>
        </section>

        {/* Comparison: Website Sekolah Biasa vs EduOS + Direct 3-Role Demo Launch */}
        <section id="perbandingan" className="py-20 bg-slate-900 text-white border-t border-slate-800">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="text-center max-w-3xl mx-auto mb-12">
              <h2 className="text-3xl font-bold tracking-tight mb-3">
                Bukan Sekadar Website Profil — Ini Mesin Operasional Sekolah
              </h2>
              <p className="text-slate-300 text-base md:text-lg">
                Website sekolah biasa hanya menampilkan informasi satu arah. EduOS menyatukan website publik dengan operasional harian agar kerja lembaga lebih terstruktur, efisien, dan ringan.
              </p>
            </div>

            <div className="grid md:grid-cols-2 gap-6 max-w-5xl mx-auto">
              {/* Website Biasa */}
              <div className="bg-slate-800/70 rounded-2xl p-7 border border-slate-700">
                <h3 className="text-lg font-bold text-slate-200 mb-4">Website Sekolah Biasa</h3>
                <ul className="space-y-3 text-sm text-slate-300">
                  {[
                    'Hanya berfungsi sebagai brosur digital (profil, berita, dan galeri statis).',
                    'Absensi, RPP, jadwal, piket, dan SPP tetap tercecer di kertas, Excel, dan grup WA.',
                    'Kepala Sekolah kesulitan melihat data kehadiran harian & kepatuhan KBM secara real-time.',
                    'Setiap unit (Kurikulum, Guru, TU, Bendahara) harus menginput ulang data yang sama.',
                  ].map((item, idx) => (
                    <li key={idx} className="flex items-start gap-2.5">
                      <MinusCircle className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {/* EduOS */}
              <div className="bg-gradient-to-br from-blue-600/20 to-emerald-600/15 rounded-2xl p-7 border border-emerald-400/40">
                <h3 className="text-lg font-bold text-white mb-4">EduOS (Website + Sistem Operasi Sekolah)</h3>
                <ul className="space-y-3 text-sm text-slate-100">
                  {[
                    'Website publik sekolah terhubung langsung dengan portal operasional seluruh warga sekolah.',
                    'Guru absen & jurnal KBM 1x → otomatis jadi rekap harian Wali Kelas, deteksi bolos parsial, & rapor kepatuhan RPP.',
                    'Guru izin cukup titip tugas ke Piket → langsung dibagikan ke Kelas Digital (LMS) siswa.',
                    'Seluruh data harian menjadi basis keputusan objektif bagi Kepala Sekolah & Yayasan.',
                  ].map((item, idx) => (
                    <li key={idx} className="flex items-start gap-2.5">
                      <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            {/* 3 Backbone Role Interactive Demo Launchpad */}
            <div className="mt-10 max-w-5xl mx-auto bg-slate-800/90 rounded-2xl p-6 border border-slate-700">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-5">
                <div>
                  <h3 className="text-base font-bold text-white">Coba Langsung 3 Peran Inti EduOS (Tanpa Login)</h3>
                  <p className="text-xs text-slate-300 mt-1">
                    Rasakan alur asli sekolah contoh. Mendaftar gratis membuka 5 peran terhubung lainnya: Tata Usaha, Bendahara, Siswa, Orang Tua, &amp; Admin Sekolah.
                  </p>
                </div>
                <Link
                  to="/subscribe"
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold transition-colors shrink-0"
                >
                  <span>Daftarkan Sekolah Gratis</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>
              <div className="grid sm:grid-cols-3 gap-3">
                <Link
                  to="/demo?role=admin"
                  className="group p-4 rounded-xl bg-slate-900/90 hover:bg-slate-900 border border-slate-700 hover:border-emerald-400/60 transition-all"
                >
                  <div className="flex items-center justify-between text-emerald-400 font-bold text-sm mb-1">
                    <span className="inline-flex items-center gap-1.5"><ShieldCheck className="w-4 h-4" /> Kepala Sekolah</span>
                    <ArrowRight className="w-4 h-4 group-hover:translate-x-0.5 transition-transform" />
                  </div>
                  <p className="text-xs text-slate-300">Rekap kehadiran harian, rapor kepatuhan RPP, supervisi, &amp; E-Sign SK.</p>
                </Link>
                <Link
                  to="/demo?role=curriculum"
                  className="group p-4 rounded-xl bg-slate-900/90 hover:bg-slate-900 border border-slate-700 hover:border-blue-400/60 transition-all"
                >
                  <div className="flex items-center justify-between text-blue-400 font-bold text-sm mb-1">
                    <span className="inline-flex items-center gap-1.5"><BookOpen className="w-4 h-4" /> Waka Kurikulum</span>
                    <ArrowRight className="w-4 h-4 group-hover:translate-x-0.5 transition-transform" />
                  </div>
                  <p className="text-xs text-slate-300">Jadwal KBM, kalender akademik, rotasi piket, &amp; verifikasi Prota/Promes.</p>
                </Link>
                <Link
                  to="/demo?role=teacher"
                  className="group p-4 rounded-xl bg-slate-900/90 hover:bg-slate-900 border border-slate-700 hover:border-indigo-400/60 transition-all"
                >
                  <div className="flex items-center justify-between text-indigo-300 font-bold text-sm mb-1">
                    <span className="inline-flex items-center gap-1.5"><Users className="w-4 h-4" /> Guru &amp; Wali Kelas</span>
                    <ArrowRight className="w-4 h-4 group-hover:translate-x-0.5 transition-transform" />
                  </div>
                  <p className="text-xs text-slate-300">Absensi &amp; RPP, heatmap wali kelas, piket ke LMS, &amp; Buku Interaktif.</p>
                </Link>
              </div>
            </div>
          </div>
        </section>

        {/* Feature Highlights */}
        <section id="fitur" className="py-20 bg-gray-50 border-t border-gray-100">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="text-center max-w-2xl mx-auto mb-14">
              <h2 className="text-3xl font-bold text-gray-900 mb-4">Mengapa Sekolah Memilih EduOS?</h2>
              <p className="text-gray-600 text-lg">
                Dirancang khusus untuk operasional sekolah Indonesia dengan arsitektur cloud multi-tenant yang aman dan ringan.
              </p>
            </div>

            <div className="grid md:grid-cols-3 gap-8">
              {config.features.map((f, i) => (
                <div key={i} className="bg-white p-8 rounded-2xl shadow-sm border border-gray-100 hover:shadow-md transition-shadow">
                  <div className="text-4xl mb-4">{f.icon}</div>
                  <h3 className="text-xl font-bold text-gray-900 mb-2">{f.title}</h3>
                  <p className="text-gray-600 leading-relaxed">{f.desc}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Free for Schools + Curated Sponsor Network */}
        <section id="gratis" className="py-24 bg-white border-t border-gray-100">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="text-center max-w-2xl mx-auto mb-14">
              <h2 className="text-3xl font-bold text-gray-900 mb-4">Ekosistem Terbuka & Berkelanjutan</h2>
              <p className="text-gray-600 text-lg">
                Sekolah menikmati sistem kelas enterprise secara gratis penuh, sementara mitra pendidikan & kesehatan anak menjangkau audiens yang tepat sasaran.
              </p>
            </div>

            <div className="grid lg:grid-cols-2 gap-8 max-w-5xl mx-auto">
              {/* Card 1: 100% Free for Schools */}
              <div className="bg-white rounded-3xl p-8 border-2 border-blue-500 shadow-xl shadow-blue-500/10 flex flex-col justify-between">
                <div>
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-blue-50 text-blue-700 text-xs font-bold mb-4">
                    <GraduationCap className="w-3.5 h-3.5" /> UNTUK SEKOLAH & MADRASAH
                  </span>
                  <h3 className="text-2xl font-bold text-gray-900">Akses Penuh Seluruh Modul</h3>
                  <div className="mt-4 mb-6 flex items-baseline gap-2">
                    <span className="text-4xl font-extrabold text-gray-900">Rp 0</span>
                    <span className="text-emerald-600 font-semibold">/ Gratis Selamanya</span>
                  </div>
                  <ul className="space-y-3 mb-8 text-sm text-gray-600">
                    {[
                      'Seluruh 13 modul aktif tanpa batasan (Akademik, PPDB, Keuangan SPP, TU, Supervisi, Website Sekolah)',
                      'Analisis Kalender Akademik AI & Otomatisasi Jadwal Mengajar',
                      'Portal khusus Siswa, Orang Tua, Guru, Kurikulum, Bendahara, & Kepala Sekolah',
                      'Tanpa batasan jumlah siswa, guru, maupun wali murid',
                      'Iklan terkurasi khusus edukasi & kesehatan anak (100% aman bagi lingkungan sekolah)',
                    ].map((item, idx) => (
                      <li key={idx} className="flex items-start gap-2.5">
                        <CheckCircle2 className="w-5 h-5 text-emerald-500 shrink-0 mt-0.5" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>
                <Link
                  to="/subscribe"
                  className="block w-full text-center py-3.5 rounded-xl font-bold bg-blue-600 text-white hover:bg-blue-700 transition-colors"
                >
                  Daftarkan Sekolah Anda Gratis
                </Link>
              </div>

              {/* Card 2: For Curated Education & Child Wellness Advertisers */}
              <div
                id="mitra-iklan"
                className="bg-gradient-to-br from-slate-900 to-indigo-950 text-white rounded-3xl p-8 border border-indigo-800 shadow-xl flex flex-col justify-between"
              >
                <div>
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-indigo-500/20 border border-indigo-400/30 text-indigo-200 text-xs font-bold mb-4">
                    <Megaphone className="w-3.5 h-3.5" /> UNTUK MITRA SPONSOR & PENGIKLAN
                  </span>
                  <h3 className="text-2xl font-bold">Jangkau Jutaan Siswa, Orang Tua & Guru</h3>
                  <p className="text-indigo-200 text-sm mt-3 leading-relaxed">
                    Tayangkan program Anda secara presisi berdasarkan <strong>peran</strong>, <strong>jenjang/kelas (mis. khusus Kelas XII)</strong>, dan <strong>wilayah sekolah</strong>.
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 my-6 text-xs">
                    <div className="p-3 rounded-xl bg-white/10 border border-white/10 flex items-center gap-2.5">
                      <BookOpen className="w-4 h-4 text-sky-300 shrink-0" />
                      <span>Universitas, Penerbit Buku, ATK, Bootcamp & Bimbel</span>
                    </div>
                    <div className="p-3 rounded-xl bg-white/10 border border-white/10 flex items-center gap-2.5">
                      <HeartPulse className="w-4 h-4 text-emerald-300 shrink-0" />
                      <span>Makanan Sehat, Layanan Kesehatan & Psikologi Anak</span>
                    </div>
                  </div>
                  <ul className="space-y-2.5 mb-8 text-sm text-indigo-100">
                    <li className="flex items-start gap-2">
                      <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                      <span>Penempatan elegan di Halaman Login, Dashboard Portal, dan Website Sekolah</span>
                    </li>
                    <li className="flex items-start gap-2">
                      <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                      <span>Laporan performa transparan (Impressions, Clicks, & CTR)</span>
                    </li>
                  </ul>
                </div>
                <button
                  type="button"
                  onClick={() => setShowSponsorModal(true)}
                  className="block w-full text-center py-3.5 rounded-xl font-bold bg-white text-indigo-950 hover:bg-indigo-50 transition-colors"
                >
                  Ajukan Pemasangan Iklan / Sponsorship
                </button>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="bg-gray-900 text-white py-12">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid md:grid-cols-4 gap-8">
          <div className="col-span-2">
            <div className="flex items-center space-x-2 mb-4">
              <div className="w-8 h-8 bg-blue-500 rounded-lg flex items-center justify-center">
                <span className="text-white font-bold text-xl">E</span>
              </div>
              <span className="text-xl font-bold tracking-tight text-white">
                Edu<span className="text-blue-400">OS</span>
              </span>
            </div>
            <p className="text-gray-400 max-w-sm text-sm">
              Memberdayakan sekolah Indonesia melalui portal manajemen pendidikan gratis penuh yang didukung jaringan mitra edukasi & kesehatan anak terkurasi.
            </p>
          </div>
          <div>
            <h4 className="text-base font-bold mb-4">Platform</h4>
            <ul className="space-y-2 text-sm text-gray-400">
              <li><a href="#fitur" className="hover:text-white transition-colors">Keunggulan</a></li>
              <li><a href="#gratis" className="hover:text-white transition-colors">Gratis untuk Sekolah</a></li>
              <li>
                <button type="button" onClick={() => setShowSponsorModal(true)} className="hover:text-white transition-colors">
                  Pasang Iklan
                </button>
              </li>
            </ul>
          </div>
          <div>
            <h4 className="text-base font-bold mb-4">Akses</h4>
            <ul className="space-y-2 text-sm text-gray-400">
              <li><Link to="/subscribe" className="hover:text-white transition-colors">Daftar Sekolah</Link></li>
              <li><Link to="/activate" className="hover:text-white transition-colors">Aktivasi Kode WA</Link></li>
              <li><Link to="/login" className="hover:text-white transition-colors">Login Portal</Link></li>
              <li><Link to="/platform/login" className="hover:text-white transition-colors">Admin Platform</Link></li>
            </ul>
          </div>
        </div>
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mt-10 pt-8 border-t border-gray-800 text-gray-500 text-sm text-center">
          &copy; {new Date().getFullYear()} EduOS Platform. All rights reserved.
        </div>
      </footer>

      {/* Sponsor / Advertiser Inquiry Modal */}
      {showSponsorModal && <SponsorInquiryModal onClose={() => setShowSponsorModal(false)} />}
    </div>
  );
}

function SponsorInquiryModal({ onClose }: { onClose: () => void }) {
  const [form, setForm] = useState({
    organizationName: '',
    contactName: '',
    email: '',
    phone: '',
    category: 'UNIVERSITAS' as AdCategory,
    targetAudience: '',
    notes: '',
  });
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await platformAdService.submitAdInquiry(form);
      if (res.isFailure) {
        alert(res.getError());
      } else {
        setDone(true);
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl border border-gray-200 w-full max-w-lg max-h-[90vh] overflow-y-auto">
        <div className="px-6 py-4 bg-gray-50 border-b border-gray-200 flex items-center justify-between sticky top-0">
          <h3 className="font-bold text-gray-900 flex items-center gap-2">
            <Megaphone className="w-5 h-5 text-indigo-600" />
            Pengajuan Mitra & Pemasangan Iklan
          </h3>
          <button type="button" onClick={onClose} className="text-gray-400 hover:text-gray-600">
            <X className="w-5 h-5" />
          </button>
        </div>

        {done ? (
          <div className="p-8 text-center space-y-3">
            <CheckCircle2 className="w-12 h-12 text-emerald-500 mx-auto" />
            <h4 className="text-lg font-bold text-gray-900">Pengajuan Diterima!</h4>
            <p className="text-sm text-gray-600">
              Terima kasih telah mengajukan kemitraan iklan di EduOS. Tim kami akan menghubungi Anda melalui email/WhatsApp untuk kurasi materi dan penjadwalan tayang.
            </p>
            <button
              type="button"
              onClick={onClose}
              className="mt-2 px-5 py-2.5 bg-indigo-600 text-white rounded-xl text-sm font-semibold hover:bg-indigo-700"
            >
              Selesai
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="p-6 space-y-4 text-sm">
            <div>
              <label className="block font-medium text-gray-700 mb-1">Nama Perusahaan / Universitas / Lembaga</label>
              <input
                type="text"
                required
                value={form.organizationName}
                onChange={(e) => setForm({ ...form, organizationName: e.target.value })}
                placeholder="Contoh: Universitas X / Penerbit Buku Y / Klinik Anak Z"
                className="w-full border border-gray-300 rounded-lg px-3 py-2"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-medium text-gray-700 mb-1">Nama PIC / Kontak</label>
                <input
                  type="text"
                  required
                  value={form.contactName}
                  onChange={(e) => setForm({ ...form, contactName: e.target.value })}
                  className="w-full border border-gray-300 rounded-lg px-3 py-2"
                />
              </div>
              <div>
                <label className="block font-medium text-gray-700 mb-1">No. WhatsApp / Telepon</label>
                <input
                  type="text"
                  required
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  placeholder="08xxxxxxxxxx"
                  className="w-full border border-gray-300 rounded-lg px-3 py-2"
                />
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-medium text-gray-700 mb-1">Email Resmi</label>
                <input
                  type="email"
                  required
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  className="w-full border border-gray-300 rounded-lg px-3 py-2"
                />
              </div>
              <div>
                <label className="block font-medium text-gray-700 mb-1">Kategori Produk / Layanan</label>
                <select
                  value={form.category}
                  onChange={(e) => setForm({ ...form, category: e.target.value as AdCategory })}
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 bg-white"
                >
                  {(Object.keys(AD_CATEGORY_LABELS) as AdCategory[]).map((cat) => (
                    <option key={cat} value={cat}>
                      {AD_CATEGORY_LABELS[cat]}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div>
              <label className="block font-medium text-gray-700 mb-1">Target Audiens yang Diinginkan</label>
              <input
                type="text"
                required
                value={form.targetAudience}
                onChange={(e) => setForm({ ...form, targetAudience: e.target.value })}
                placeholder="Contoh: Siswa Kelas XII SMA/SMK & Orang Tua di Jawa Timur"
                className="w-full border border-gray-300 rounded-lg px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-medium text-gray-700 mb-1">Ringkasan Program / Promo</label>
              <textarea
                rows={3}
                required
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
                placeholder="Ceritakan singkat tentang program edukasi/kesehatan yang ingin ditampilkan..."
                className="w-full border border-gray-300 rounded-lg px-3 py-2"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-gray-100">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-5 py-2 text-sm font-semibold text-white bg-indigo-600 rounded-lg hover:bg-indigo-700 disabled:opacity-50"
              >
                {submitting ? 'Mengirim...' : 'Kirim Pengajuan'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
