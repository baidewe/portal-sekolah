import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, Megaphone, X, ShieldCheck, GraduationCap, HeartPulse, BookOpen, PlayCircle, MinusCircle, ArrowRight, Users } from 'lucide-react';
import { platformHubService } from '../../../domains/platform/services';
import { SaasWebsiteConfig, DEFAULT_SAAS_WEBSITE_CONFIG } from '../../../domains/platform/types';
import { AdCategory, AD_CATEGORY_LABELS } from '../../../foundation/ads/types';
import { platformAdService } from '../../../foundation/ads/PlatformAdService';
import { sanitizeRichHtml } from '../../../components/shared/htmlSanitizer';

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
      <div className="min-h-screen flex items-center justify-center">
        <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-blue-600"></div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#fafafa] flex flex-col font-sans text-neutral-900">
      {/* Navbar */}
      <header className="bg-white/95 border-b border-neutral-900/[0.08] sticky top-0 z-50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex justify-between items-center h-16">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 bg-blue-700 rounded-lg flex items-center justify-center">
                <span className="text-white font-semibold text-base leading-none">E</span>
              </div>
              <span className="text-[17px] font-semibold tracking-[-0.01em] text-neutral-900">
                Edu<span className="text-blue-700">OS</span>
              </span>
            </div>
            <nav className="hidden md:flex items-center gap-7">
              <a href="#perbandingan" className="text-sm font-medium text-neutral-600 hover:text-neutral-900 transition-colors duration-150">
                Bedanya EduOS
              </a>
              <Link to="/demo" className="text-sm font-medium text-neutral-600 hover:text-neutral-900 transition-colors duration-150 inline-flex items-center gap-1.5">
                <PlayCircle className="w-4 h-4 text-neutral-500" strokeWidth={1.5} />
                Demo interaktif
              </Link>
              <a href="#gratis" className="text-sm font-medium text-neutral-600 hover:text-neutral-900 transition-colors duration-150">
                Gratis untuk sekolah
              </a>
              <a href="#mitra-iklan" className="text-sm font-medium text-neutral-600 hover:text-neutral-900 transition-colors duration-150">
                Mitra &amp; iklan
              </a>
            </nav>
            <div className="flex items-center gap-4">
              <Link to="/activate" className="hidden sm:inline text-sm font-medium text-neutral-600 hover:text-neutral-900 transition-colors duration-150">
                Aktivasi kode
              </Link>
              <Link to="/login" className="text-sm font-medium text-neutral-600 hover:text-neutral-900 transition-colors duration-150">
                Masuk
              </Link>
              <Link
                to="/subscribe"
                className="text-sm font-medium bg-blue-700 text-white px-4 py-2 rounded-lg hover:bg-blue-800 transition-colors duration-150"
              >
                Daftar gratis
              </Link>
            </div>
          </div>
        </div>
      </header>

      {/* Hero Section — Asymmetric split with real EduOS operational preview */}
      <main className="flex-1">
        <section className="bg-white border-b border-neutral-900/[0.08] py-16 sm:py-24 lg:py-28">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="grid lg:grid-cols-12 gap-12 lg:gap-10 items-center">
              {/* Left: Left-aligned editorial copy + 1 primary & 1 secondary CTA */}
              <div className="lg:col-span-6 space-y-6">
                <div className="inline-flex items-center gap-2 text-xs font-mono tabular-nums text-neutral-500">
                  <span className="w-1.5 h-1.5 rounded-full bg-blue-700" />
                  <span>Sistem operasi sekolah · Website + KBM + CBT</span>
                </div>

                <h1
                  className="text-4xl sm:text-5xl font-semibold tracking-[-0.025em] text-neutral-900 leading-[1.08]"
                  dangerouslySetInnerHTML={{ __html: sanitizeRichHtml(config.hero.headline) }}
                />

                <p className="text-base sm:text-lg text-neutral-600 leading-relaxed max-w-xl">
                  {config.hero.subheadline}
                </p>

                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 pt-1">
                  <Link
                    to={config.hero.ctaLink || '/subscribe'}
                    className="inline-flex items-center justify-center gap-2 h-11 px-5 rounded-lg text-sm font-medium bg-blue-700 text-white hover:bg-blue-800 transition-colors duration-150"
                  >
                    <span>{config.hero.ctaText || 'Daftarkan sekolah gratis'}</span>
                    <ArrowRight className="w-4 h-4" strokeWidth={1.5} />
                  </Link>
                  <Link
                    to="/demo"
                    className="inline-flex items-center justify-center gap-2 h-11 px-5 rounded-lg text-sm font-medium bg-white text-neutral-900 border border-neutral-900/[0.14] hover:bg-neutral-50 transition-colors duration-150"
                  >
                    <PlayCircle className="w-4 h-4 text-neutral-600" strokeWidth={1.5} />
                    <span>Coba demo interaktif</span>
                  </Link>
                </div>

                <div className="pt-2">
                  <button
                    type="button"
                    onClick={() => setShowSponsorModal(true)}
                    className="inline-flex items-center gap-1.5 text-sm font-medium text-neutral-500 hover:text-neutral-900 transition-colors duration-150 cursor-pointer"
                  >
                    <Megaphone className="w-4 h-4" strokeWidth={1.5} />
                    <span>Ajukan kemitraan atau sponsor edukasi</span>
                  </button>
                </div>
              </div>

              {/* Right: Concrete EduOS Operational Snapshot (Product Moment) */}
              <div className="lg:col-span-6">
                <div className="bg-[#fafafa] rounded-2xl border border-neutral-900/[0.08] p-4 sm:p-5 shadow-[0_8px_24px_rgba(0,0,0,0.06)]">
                  {/* Mock window header */}
                  <div className="bg-white rounded-xl border border-neutral-900/[0.08] overflow-hidden">
                    <div className="px-4 py-3 border-b border-neutral-900/[0.08] flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-neutral-900 truncate">SMA Nusantara 1</div>
                        <div className="text-xs text-neutral-500">Ringkasan harian · Kepala Sekolah</div>
                      </div>
                      <span className="font-mono tabular-nums text-xs px-2 py-0.5 rounded-md bg-neutral-100 text-neutral-700 border border-neutral-900/[0.08] shrink-0">
                        TA 2026/2027 · Genap
                      </span>
                    </div>

                    {/* 3 Compact metric cells */}
                    <div className="grid grid-cols-3 divide-x divide-neutral-900/[0.08] border-b border-neutral-900/[0.08]">
                      <div className="p-3.5">
                        <div className="text-xs text-neutral-500">Hadir hari ini</div>
                        <div className="mt-1 font-mono tabular-nums text-xl sm:text-2xl font-medium text-neutral-900">97,4%</div>
                        <div className="mt-0.5 text-xs text-emerald-700">+1,2% vs kemarin</div>
                      </div>
                      <div className="p-3.5">
                        <div className="text-xs text-neutral-500">Jurnal KBM</div>
                        <div className="mt-1 font-mono tabular-nums text-xl sm:text-2xl font-medium text-neutral-900">34/36</div>
                        <div className="mt-0.5 text-xs text-neutral-500">2 kelas piket LMS</div>
                      </div>
                      <div className="p-3.5">
                        <div className="text-xs text-neutral-500">Sesi CBT</div>
                        <div className="mt-1 font-mono tabular-nums text-xl sm:text-2xl font-medium text-blue-700">Aktif</div>
                        <div className="mt-0.5 font-mono tabular-nums text-xs text-neutral-500">128 peserta</div>
                      </div>
                    </div>

                    {/* Operational ledger rows */}
                    <div className="p-4 space-y-2.5">
                      <div className="flex items-center justify-between text-xs text-neutral-500">
                        <span>Alur lintas peran terhubung</span>
                        <span className="font-mono tabular-nums">08:15 WIB</span>
                      </div>
                      {[
                        { role: 'Guru Mapel', task: 'Jurnal & absensi XI-IPA 2 tersimpan', meta: 'Jam ke-2' },
                        { role: 'Guru Piket', task: 'Tugas pengganti terkirim ke LMS X-1', meta: 'Otomatis' },
                        { role: 'Kurikulum', task: 'Token sesi ujian Matematika diverifikasi', meta: 'Ruang 01' },
                      ].map((row, idx) => (
                        <div
                          key={idx}
                          className="flex items-center justify-between gap-3 px-3 py-2 rounded-lg bg-neutral-50 border border-neutral-900/[0.06] text-xs"
                        >
                          <div className="min-w-0">
                            <span className="font-medium text-neutral-900">{row.role}</span>
                            <span className="mx-1.5 text-neutral-300">/</span>
                            <span className="text-neutral-600">{row.task}</span>
                          </div>
                          <span className="font-mono tabular-nums text-neutral-500 shrink-0">{row.meta}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Comparison: Website Sekolah Biasa vs EduOS + Direct 3-Role Demo Launch */}
        <section id="perbandingan" className="py-20 bg-[#141415] text-[#ededed] border-b border-white/[0.08]">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="max-w-2xl mb-12">
              <h2 className="text-2xl sm:text-3xl font-semibold tracking-[-0.02em] text-[#ededed] mb-3">
                Bukan sekadar website profil — ini mesin operasional sekolah
              </h2>
              <p className="text-[#a1a1a6] text-base leading-relaxed">
                Website sekolah biasa hanya menampilkan informasi satu arah. EduOS menyatukan website publik dengan operasional harian agar kerja lembaga lebih terstruktur, efisien, dan ringan.
              </p>
            </div>

            <div className="grid md:grid-cols-2 gap-6">
              {/* Website Biasa */}
              <div className="bg-[#19191b] rounded-2xl p-6 sm:p-7 border border-white/[0.08]">
                <h3 className="text-base font-semibold text-[#ededed] mb-4">Website sekolah biasa</h3>
                <ul className="space-y-3 text-sm text-[#a1a1a6]">
                  {[
                    'Hanya berfungsi sebagai brosur digital (profil, berita, dan galeri statis).',
                    'Absensi, RPP, jadwal, piket, dan SPP tetap tercecer di kertas, Excel, dan grup WA.',
                    'Kepala Sekolah kesulitan melihat data kehadiran harian & kepatuhan KBM secara real-time.',
                    'Setiap unit (Kurikulum, Guru, TU, Bendahara) harus menginput ulang data yang sama.',
                  ].map((item, idx) => (
                    <li key={idx} className="flex items-start gap-2.5">
                      <MinusCircle className="w-4 h-4 text-[#85858b] shrink-0 mt-0.5" strokeWidth={1.5} />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {/* EduOS */}
              <div className="bg-[#232325] rounded-2xl p-6 sm:p-7 border border-white/[0.14]">
                <h3 className="text-base font-semibold text-[#ededed] mb-4">EduOS (Website + Sistem Operasi Sekolah)</h3>
                <ul className="space-y-3 text-sm text-[#ededed]">
                  {[
                    'Website publik sekolah terhubung langsung dengan portal operasional seluruh warga sekolah.',
                    'Guru absen & jurnal KBM 1x — otomatis jadi rekap harian Wali Kelas, deteksi bolos parsial, dan rapor kepatuhan RPP.',
                    'Guru izin cukup titip tugas ke Piket — langsung dibagikan ke Kelas Digital (LMS) siswa.',
                    'Seluruh data harian menjadi basis keputusan objektif bagi Kepala Sekolah dan Yayasan.',
                  ].map((item, idx) => (
                    <li key={idx} className="flex items-start gap-2.5">
                      <CheckCircle2 className="w-4 h-4 text-[#4cc38a] shrink-0 mt-0.5" strokeWidth={1.5} />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            {/* 3 Backbone Role Interactive Demo Launchpad */}
            <div className="mt-8 bg-[#19191b] rounded-2xl p-6 border border-white/[0.08]">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-5">
                <div>
                  <h3 className="text-base font-semibold text-[#ededed]">Coba langsung 3 peran inti EduOS tanpa login</h3>
                  <p className="text-xs sm:text-sm text-[#a1a1a6] mt-1">
                    Rasakan alur asli sekolah contoh. Mendaftar gratis membuka 5 peran terhubung lainnya: Tata Usaha, Bendahara, Siswa, Orang Tua, dan Admin Sekolah.
                  </p>
                </div>
                <Link
                  to="/subscribe"
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-[#ededed] hover:bg-white text-[#141415] text-xs font-medium transition-colors duration-150 shrink-0"
                >
                  <span>Daftarkan sekolah gratis</span>
                  <ArrowRight className="w-3.5 h-3.5" strokeWidth={1.5} />
                </Link>
              </div>
              <div className="grid sm:grid-cols-3 gap-3">
                <Link
                  to="/demo?role=admin"
                  className="group p-4 rounded-xl bg-[#141415] hover:bg-[#232325] border border-white/[0.08] hover:border-white/[0.16] transition-colors duration-150"
                >
                  <div className="flex items-center justify-between text-[#ededed] font-medium text-sm mb-1.5">
                    <span className="inline-flex items-center gap-2">
                      <ShieldCheck className="w-4 h-4 text-[#a1a1a6]" strokeWidth={1.5} />
                      Kepala Sekolah
                    </span>
                    <ArrowRight className="w-4 h-4 text-[#85858b] group-hover:text-[#ededed] transition-colors duration-150" strokeWidth={1.5} />
                  </div>
                  <p className="text-xs text-[#a1a1a6] leading-relaxed">Rekap kehadiran harian, rapor kepatuhan RPP, supervisi, dan E-Sign SK.</p>
                </Link>
                <Link
                  to="/demo?role=curriculum"
                  className="group p-4 rounded-xl bg-[#141415] hover:bg-[#232325] border border-white/[0.08] hover:border-white/[0.16] transition-colors duration-150"
                >
                  <div className="flex items-center justify-between text-[#ededed] font-medium text-sm mb-1.5">
                    <span className="inline-flex items-center gap-2">
                      <BookOpen className="w-4 h-4 text-[#a1a1a6]" strokeWidth={1.5} />
                      Waka Kurikulum
                    </span>
                    <ArrowRight className="w-4 h-4 text-[#85858b] group-hover:text-[#ededed] transition-colors duration-150" strokeWidth={1.5} />
                  </div>
                  <p className="text-xs text-[#a1a1a6] leading-relaxed">Jadwal KBM, kalender akademik, rotasi piket, dan verifikasi Prota/Promes.</p>
                </Link>
                <Link
                  to="/demo?role=teacher"
                  className="group p-4 rounded-xl bg-[#141415] hover:bg-[#232325] border border-white/[0.08] hover:border-white/[0.16] transition-colors duration-150"
                >
                  <div className="flex items-center justify-between text-[#ededed] font-medium text-sm mb-1.5">
                    <span className="inline-flex items-center gap-2">
                      <Users className="w-4 h-4 text-[#a1a1a6]" strokeWidth={1.5} />
                      Guru &amp; Wali Kelas
                    </span>
                    <ArrowRight className="w-4 h-4 text-[#85858b] group-hover:text-[#ededed] transition-colors duration-150" strokeWidth={1.5} />
                  </div>
                  <p className="text-xs text-[#a1a1a6] leading-relaxed">Absensi &amp; RPP, heatmap wali kelas, piket ke LMS, dan Buku Interaktif.</p>
                </Link>
              </div>
            </div>
          </div>
        </section>

        {/* Feature Highlights */}
        <section id="fitur" className="py-20 bg-[#fafafa] border-b border-neutral-900/[0.08]">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="max-w-2xl mb-12">
              <h2 className="text-2xl sm:text-3xl font-semibold tracking-[-0.02em] text-neutral-900 mb-3">
                Mengapa sekolah memilih EduOS
              </h2>
              <p className="text-neutral-600 text-base leading-relaxed">
                Dirancang khusus untuk operasional sekolah Indonesia dengan arsitektur cloud multi-tenant yang aman dan ringan.
              </p>
            </div>

            <div className="grid md:grid-cols-3 gap-6">
              {config.features.map((f, i) => (
                <div key={i} className="bg-white p-6 rounded-2xl border border-neutral-900/[0.08] shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
                  <div className="font-mono tabular-nums text-xs font-medium text-neutral-400 mb-4">
                    {String(i + 1).padStart(2, '0')}
                  </div>
                  <h3 className="text-base font-semibold text-neutral-900 mb-2">{f.title}</h3>
                  <p className="text-sm text-neutral-600 leading-relaxed">{f.desc}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Free for Schools + Curated Sponsor Network */}
        <section id="gratis" className="py-20 sm:py-24 bg-white">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="max-w-2xl mb-12">
              <h2 className="text-2xl sm:text-3xl font-semibold tracking-[-0.02em] text-neutral-900 mb-3">
                Ekosistem terbuka dan berkelanjutan
              </h2>
              <p className="text-neutral-600 text-base leading-relaxed">
                Sekolah menikmati sistem operasional terpadu secara gratis penuh, sementara mitra pendidikan dan kesehatan anak menjangkau audiens yang tepat sasaran.
              </p>
            </div>

            <div className="grid lg:grid-cols-2 gap-6">
              {/* Card 1: 100% Free for Schools */}
              <div className="bg-white rounded-2xl p-6 sm:p-8 border border-neutral-900/[0.12] shadow-[0_1px_2px_rgba(0,0,0,0.05)] flex flex-col justify-between">
                <div>
                  <div className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-700 mb-3">
                    <GraduationCap className="w-4 h-4" strokeWidth={1.5} />
                    <span>Untuk sekolah &amp; madrasah</span>
                  </div>
                  <h3 className="text-xl font-semibold text-neutral-900">Akses penuh seluruh modul</h3>
                  <div className="mt-4 mb-6 flex items-baseline gap-2">
                    <span className="font-mono tabular-nums text-3xl sm:text-4xl font-medium text-neutral-900">Rp 0</span>
                    <span className="text-sm font-medium text-emerald-700">/ gratis selamanya</span>
                  </div>
                  <ul className="space-y-3 mb-8 text-sm text-neutral-600">
                    {[
                      'Seluruh 13 modul aktif tanpa batasan (Akademik, PPDB, Keuangan SPP, TU, Supervisi, Website Sekolah)',
                      'Analisis Kalender Akademik AI dan otomatisasi jadwal mengajar',
                      'Portal khusus Siswa, Orang Tua, Guru, Kurikulum, Bendahara, dan Kepala Sekolah',
                      'Tanpa batasan jumlah siswa, guru, maupun wali murid',
                      'Iklan terkurasi khusus edukasi dan kesehatan anak yang aman bagi lingkungan sekolah',
                    ].map((item, idx) => (
                      <li key={idx} className="flex items-start gap-2.5">
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" strokeWidth={1.5} />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>
                <Link
                  to="/subscribe"
                  className="block w-full text-center py-3 rounded-lg text-sm font-medium bg-blue-700 text-white hover:bg-blue-800 transition-colors duration-150"
                >
                  Daftarkan sekolah Anda gratis
                </Link>
              </div>

              {/* Card 2: For Curated Education & Child Wellness Advertisers */}
              <div
                id="mitra-iklan"
                className="bg-[#19191b] text-[#ededed] rounded-2xl p-6 sm:p-8 border border-white/[0.08] flex flex-col justify-between"
              >
                <div>
                  <div className="inline-flex items-center gap-1.5 text-xs font-medium text-[#a1a1a6] mb-3">
                    <Megaphone className="w-4 h-4" strokeWidth={1.5} />
                    <span>Untuk mitra sponsor &amp; pengiklan</span>
                  </div>
                  <h3 className="text-xl font-semibold text-[#ededed]">Jangkau siswa, orang tua, dan guru secara terukur</h3>
                  <p className="text-[#a1a1a6] text-sm mt-3 leading-relaxed">
                    Tayangkan program Anda secara presisi berdasarkan <strong className="font-medium text-[#ededed]">peran</strong>, <strong className="font-medium text-[#ededed]">jenjang/kelas (mis. khusus Kelas XII)</strong>, dan <strong className="font-medium text-[#ededed]">wilayah sekolah</strong>.
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 my-6 text-xs">
                    <div className="p-3 rounded-lg bg-[#232325] border border-white/[0.08] flex items-start gap-2.5 text-[#ededed]">
                      <BookOpen className="w-4 h-4 text-[#a1a1a6] shrink-0 mt-0.5" strokeWidth={1.5} />
                      <span>Universitas, penerbit buku, ATK, bootcamp, dan bimbel</span>
                    </div>
                    <div className="p-3 rounded-lg bg-[#232325] border border-white/[0.08] flex items-start gap-2.5 text-[#ededed]">
                      <HeartPulse className="w-4 h-4 text-[#a1a1a6] shrink-0 mt-0.5" strokeWidth={1.5} />
                      <span>Makanan sehat, layanan kesehatan, dan psikologi anak</span>
                    </div>
                  </div>
                  <ul className="space-y-2.5 mb-8 text-sm text-[#a1a1a6]">
                    <li className="flex items-start gap-2.5">
                      <ShieldCheck className="w-4 h-4 text-[#4cc38a] shrink-0 mt-0.5" strokeWidth={1.5} />
                      <span>Penempatan rapi di Halaman Login, Dashboard Portal, dan Website Sekolah</span>
                    </li>
                    <li className="flex items-start gap-2.5">
                      <ShieldCheck className="w-4 h-4 text-[#4cc38a] shrink-0 mt-0.5" strokeWidth={1.5} />
                      <span>Laporan performa transparan (impressions, clicks, dan CTR)</span>
                    </li>
                  </ul>
                </div>
                <button
                  type="button"
                  onClick={() => setShowSponsorModal(true)}
                  className="block w-full text-center py-3 rounded-lg text-sm font-medium bg-[#ededed] text-[#141415] hover:bg-white transition-colors duration-150 cursor-pointer"
                >
                  Ajukan pemasangan iklan / sponsorship
                </button>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="bg-[#141415] text-[#ededed] py-12 border-t border-white/[0.08]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid md:grid-cols-4 gap-8">
          <div className="md:col-span-2">
            <div className="flex items-center gap-2.5 mb-4">
              <div className="w-8 h-8 bg-blue-700 rounded-lg flex items-center justify-center">
                <span className="text-white font-semibold text-base leading-none">E</span>
              </div>
              <span className="text-[17px] font-semibold tracking-[-0.01em] text-[#ededed]">
                Edu<span className="text-blue-400">OS</span>
              </span>
            </div>
            <p className="text-[#a1a1a6] max-w-sm text-sm leading-relaxed">
              Portal manajemen pendidikan gratis penuh untuk sekolah Indonesia yang didukung jaringan mitra edukasi dan kesehatan anak terkurasi.
            </p>
          </div>
          <div>
            <h4 className="text-sm font-semibold text-[#ededed] mb-3">Platform</h4>
            <ul className="space-y-2 text-sm text-[#a1a1a6]">
              <li><a href="#fitur" className="hover:text-[#ededed] transition-colors duration-150">Keunggulan</a></li>
              <li><a href="#gratis" className="hover:text-[#ededed] transition-colors duration-150">Gratis untuk sekolah</a></li>
              <li>
                <button type="button" onClick={() => setShowSponsorModal(true)} className="hover:text-[#ededed] transition-colors duration-150 cursor-pointer">
                  Pasang iklan
                </button>
              </li>
            </ul>
          </div>
          <div>
            <h4 className="text-sm font-semibold text-[#ededed] mb-3">Akses</h4>
            <ul className="space-y-2 text-sm text-[#a1a1a6]">
              <li><Link to="/subscribe" className="hover:text-[#ededed] transition-colors duration-150">Daftar sekolah</Link></li>
              <li><Link to="/activate" className="hover:text-[#ededed] transition-colors duration-150">Aktivasi kode WA</Link></li>
              <li><Link to="/login" className="hover:text-[#ededed] transition-colors duration-150">Login portal</Link></li>
              <li><Link to="/platform/login" className="hover:text-[#ededed] transition-colors duration-150">Admin platform</Link></li>
            </ul>
          </div>
        </div>
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mt-10 pt-8 border-t border-white/[0.08] text-[#85858b] text-xs font-mono tabular-nums text-center">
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
    <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-[0_8px_24px_rgba(0,0,0,0.12)] border border-neutral-900/[0.08] w-full max-w-lg max-h-[90vh] overflow-y-auto">
        <div className="px-6 py-4 bg-neutral-50 border-b border-neutral-900/[0.08] flex items-center justify-between sticky top-0">
          <h3 className="font-semibold text-neutral-900 flex items-center gap-2 text-sm sm:text-base">
            <Megaphone className="w-4 h-4 text-neutral-500" strokeWidth={1.5} />
            Pengajuan mitra &amp; pemasangan iklan
          </h3>
          <button type="button" onClick={onClose} className="p-1 rounded-lg text-neutral-400 hover:text-neutral-700 hover:bg-neutral-100 transition-colors duration-150" aria-label="Tutup modal">
            <X className="w-4 h-4" strokeWidth={1.5} />
          </button>
        </div>

        {done ? (
          <div className="p-8 text-center space-y-3">
            <CheckCircle2 className="w-10 h-10 text-emerald-600 mx-auto" strokeWidth={1.5} />
            <h4 className="text-base font-semibold text-neutral-900">Pengajuan diterima</h4>
            <p className="text-sm text-neutral-600 leading-relaxed">
              Terima kasih telah mengajukan kemitraan iklan di EduOS. Tim kami akan menghubungi Anda melalui email atau WhatsApp untuk kurasi materi dan penjadwalan tayang.
            </p>
            <button
              type="button"
              onClick={onClose}
              className="mt-2 px-5 py-2 bg-blue-700 text-white rounded-lg text-sm font-medium hover:bg-blue-800 transition-colors duration-150"
            >
              Selesai
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="p-6 space-y-4 text-sm">
            <div>
              <label className="block text-xs font-medium text-neutral-700 mb-1.5">Nama perusahaan / universitas / lembaga</label>
              <input
                type="text"
                required
                value={form.organizationName}
                onChange={(e) => setForm({ ...form, organizationName: e.target.value })}
                placeholder="Universitas, penerbit buku, atau klinik anak"
                className="w-full border border-neutral-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-neutral-700 mb-1.5">Nama PIC / kontak</label>
                <input
                  type="text"
                  required
                  value={form.contactName}
                  onChange={(e) => setForm({ ...form, contactName: e.target.value })}
                  className="w-full border border-neutral-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-neutral-700 mb-1.5">No. WhatsApp / telepon</label>
                <input
                  type="text"
                  required
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  placeholder="08xxxxxxxxxx"
                  className="w-full border border-neutral-300 rounded-lg px-3 py-2 text-sm font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                />
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-neutral-700 mb-1.5">Email resmi</label>
                <input
                  type="email"
                  required
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  className="w-full border border-neutral-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-neutral-700 mb-1.5">Kategori produk / layanan</label>
                <select
                  value={form.category}
                  onChange={(e) => setForm({ ...form, category: e.target.value as AdCategory })}
                  className="w-full border border-neutral-300 rounded-lg px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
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
              <label className="block text-xs font-medium text-neutral-700 mb-1.5">Target audiens</label>
              <input
                type="text"
                required
                value={form.targetAudience}
                onChange={(e) => setForm({ ...form, targetAudience: e.target.value })}
                placeholder="Siswa Kelas XII SMA/SMK dan orang tua di Jawa Timur"
                className="w-full border border-neutral-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-neutral-700 mb-1.5">Ringkasan program / promo</label>
              <textarea
                rows={3}
                required
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
                placeholder="Jelaskan singkat program edukasi atau kesehatan yang ingin ditampilkan"
                className="w-full border border-neutral-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
            </div>
            <div className="flex justify-end gap-2 pt-3 border-t border-neutral-900/[0.06]">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-sm font-medium text-neutral-700 bg-white border border-neutral-300 rounded-lg hover:bg-neutral-50 transition-colors duration-150"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-5 py-2 text-sm font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-50 transition-colors duration-150"
              >
                {submitting ? 'Mengirim...' : 'Kirim pengajuan'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
