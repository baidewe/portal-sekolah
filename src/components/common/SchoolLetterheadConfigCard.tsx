import React, { useEffect, useRef, useState } from 'react';
import { FileText, Upload, Save, CheckCircle2, Image as ImageIcon, LayoutTemplate, Trash2 } from 'lucide-react';
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { storage } from '../../lib/firebase';
import { useTenant } from '../../foundation/tenant/TenantContext';
import { SchoolLetterheadInfo } from '../../domains/legal/legalDocumentTypes';
import { loadSchoolLetterhead, saveSchoolLetterhead } from '../../domains/legal/legalDocumentService';
import OfficialSchoolLetterhead from './OfficialSchoolLetterhead';

interface SchoolLetterheadConfigCardProps {
  /** Optional callback after letterhead is saved */
  onSaved?: (updated: SchoolLetterheadInfo) => void;
  /** Compact title variant when embedded inside another settings tab */
  title?: string;
}

/**
 * Reusable Corporate School Letterhead Configuration Panel (Multi-Tenant).
 * Stored in `school_profiles/{tenantId}` and consumed automatically by:
 * - Legal Documents & Digital E-Sign (SK Mengajar, Surat Tugas, Bulk SK)
 * - TU Outgoing Letters PDF (Surat Keluar)
 * - Exam Print Center (Denah, Jadwal Ruangan, Berita Acara)
 * - Homeroom E-Raport & Teacher Journal KBM Prints
 * - PDF Reporting Exports
 */
export default function SchoolLetterheadConfigCard({
  onSaved,
  title = 'Kop Surat Resmi Sekolah (Seluruh Dokumen & PDF)',
}: SchoolLetterheadConfigCardProps) {
  const { activeTenant } = useTenant();
  const tenantId = activeTenant?.id || 'default';

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [uploadingBanner, setUploadingBanner] = useState(false);

  const logoInputRef = useRef<HTMLInputElement | null>(null);
  const bannerInputRef = useRef<HTMLInputElement | null>(null);

  const [form, setForm] = useState<SchoolLetterheadInfo>({
    schoolName: activeTenant?.name || 'SEKOLAH',
    foundationName: '',
    accreditationStatus: '',
    nss: '',
    npsn: '',
    address: '',
    phone: '',
    email: '',
    website: '',
    logoUrl: '/logo.png',
    secondaryLogoUrl: '',
    letterheadMode: 'structured',
    customLetterheadImageUrl: '',
  });

  useEffect(() => {
    let active = true;
    setLoading(true);
    loadSchoolLetterhead(tenantId, activeTenant?.name)
      .then((data) => {
        if (active) setForm((prev) => ({ ...prev, ...data }));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [tenantId, activeTenant?.name]);

  const handleUpload = async (
    file: File | undefined,
    folder: string,
    onDone: (url: string) => void,
    setBusy: (b: boolean) => void
  ) => {
    if (!file) return;
    if (file.size > 4 * 1024 * 1024) {
      alert('Ukuran gambar maksimal 4 MB.');
      return;
    }
    setBusy(true);
    try {
      const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
      const sRef = ref(storage, `${folder}/${tenantId}/${Date.now()}_${safeName}`);
      await uploadBytes(sRef, file);
      const url = await getDownloadURL(sRef);
      onDone(url);
    } catch (err) {
      console.error('Upload letterhead asset error:', err);
      alert('Gagal mengunggah gambar. Pastikan format PNG/JPG valid.');
    } finally {
      setBusy(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSavedNotice(false);
    try {
      await saveSchoolLetterhead(tenantId, {
        schoolName: form.schoolName.trim(),
        foundationName: (form.foundationName || '').trim(),
        accreditationStatus: (form.accreditationStatus || '').trim(),
        nss: (form.nss || '').trim(),
        npsn: (form.npsn || '').trim(),
        address: (form.address || '').trim(),
        phone: (form.phone || '').trim(),
        email: (form.email || '').trim(),
        website: (form.website || '').trim(),
        logoUrl: (form.logoUrl || '').trim(),
        secondaryLogoUrl: (form.secondaryLogoUrl || '').trim(),
        letterheadMode: form.letterheadMode || 'structured',
        customLetterheadImageUrl: (form.customLetterheadImageUrl || '').trim(),
      });
      setSavedNotice(true);
      onSaved?.(form);
      setTimeout(() => setSavedNotice(false), 3500);
    } catch (err) {
      console.error('Save letterhead failed:', err);
      alert('Gagal menyimpan Kop Surat Resmi.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="bg-white rounded-xl border border-slate-200 p-6 text-sm text-slate-500">
        Memuat konfigurasi Kop Surat Resmi...
      </div>
    );
  }

  return (
    <form onSubmit={handleSave} className="bg-white rounded-2xl shadow-xs border border-slate-200 overflow-hidden lg:col-span-2">
      <div className="p-5 sm:p-6 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3 bg-slate-50/70">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-blue-100 text-blue-700 flex items-center justify-center shrink-0">
            <FileText className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base font-bold text-slate-900">{title}</h3>
            <p className="text-xs text-slate-500">
              Satu pengaturan untuk seluruh dokumen resmi: SK &amp; Surat Tugas, Surat Keluar TU, Dokumen Ujian, E-Raport, Jurnal KBM, dan Ekspor PDF.
            </p>
          </div>
        </div>

        {/* Mode Switcher */}
        <div className="inline-flex rounded-xl bg-slate-200/70 p-1 text-xs font-bold">
          <button
            type="button"
            onClick={() => setForm((p) => ({ ...p, letterheadMode: 'structured' }))}
            className={`px-3 py-1.5 rounded-lg inline-flex items-center gap-1.5 transition-colors ${
              form.letterheadMode !== 'custom_image'
                ? 'bg-white text-blue-700 shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <LayoutTemplate className="w-3.5 h-3.5" />
            Kop Terstruktur (Rekomendasi)
          </button>
          <button
            type="button"
            onClick={() => setForm((p) => ({ ...p, letterheadMode: 'custom_image' }))}
            className={`px-3 py-1.5 rounded-lg inline-flex items-center gap-1.5 transition-colors ${
              form.letterheadMode === 'custom_image'
                ? 'bg-white text-blue-700 shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <ImageIcon className="w-3.5 h-3.5" />
            Unggah Gambar Kop Jadi
          </button>
        </div>
      </div>

      <div className="p-5 sm:p-6 space-y-5">
        {/* LIVE PREVIEW BOX */}
        <div className="rounded-xl border border-slate-300 bg-white p-4 sm:p-6 shadow-inner">
          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-3">
            Pratinjau Langsung Hasil Cetak / PDF
          </div>
          <OfficialSchoolLetterhead letterhead={form} />
        </div>

        {form.letterheadMode === 'custom_image' ? (
          <div className="p-4 rounded-xl border border-dashed border-slate-300 bg-slate-50 space-y-3">
            <p className="text-xs text-slate-600">
              Unggah gambar Kop Surat penuh (PNG/JPG resolusi tinggi, rasio lebar ±5:1) hasil desain CorelDRAW/Word. Gambar ini akan langsung dipasang di bagian atas setiap dokumen PDF &amp; halaman cetak.
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <input
                ref={bannerInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={(e) =>
                  handleUpload(
                    e.target.files?.[0],
                    'school-letterheads',
                    (url) => setForm((p) => ({ ...p, customLetterheadImageUrl: url })),
                    setUploadingBanner
                  )
                }
              />
              <button
                type="button"
                disabled={uploadingBanner}
                onClick={() => bannerInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-bold"
              >
                <Upload className="w-3.5 h-3.5" />
                {uploadingBanner ? 'Mengunggah...' : 'Pilih Gambar Kop Surat (PNG/JPG)'}
              </button>
              {form.customLetterheadImageUrl && (
                <button
                  type="button"
                  onClick={() => setForm((p) => ({ ...p, customLetterheadImageUrl: '' }))}
                  className="inline-flex items-center gap-1 px-3 py-2 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-semibold border border-rose-200"
                >
                  <Trash2 className="w-3.5 h-3.5" /> Hapus Gambar
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Baris 1: Yayasan / Lembaga Naungan
              </label>
              <input
                type="text"
                value={form.foundationName || ''}
                onChange={(e) => setForm((p) => ({ ...p, foundationName: e.target.value }))}
                placeholder="Contoh: LEMBAGA PENDIDIKAN MAARIF NU MALANG"
                className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 outline-none"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Baris 2: Nama Satuan Pendidikan *
              </label>
              <input
                type="text"
                required
                value={form.schoolName}
                onChange={(e) => setForm((p) => ({ ...p, schoolName: e.target.value }))}
                placeholder="Contoh: SMA ISLAM DIPONEGORO WAGIR"
                className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm font-semibold focus:ring-2 focus:ring-blue-500 outline-none"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Baris 3: Status Akreditasi
              </label>
              <input
                type="text"
                value={form.accreditationStatus || ''}
                onChange={(e) => setForm((p) => ({ ...p, accreditationStatus: e.target.value }))}
                placeholder="Contoh: TERAKREDITASI 'B'"
                className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 outline-none"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Baris 4a: NSS (Nomor Statistik Sekolah)
              </label>
              <input
                type="text"
                value={form.nss || ''}
                onChange={(e) => setForm((p) => ({ ...p, nss: e.target.value }))}
                placeholder="Contoh: 302051824001"
                className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm font-mono focus:ring-2 focus:ring-blue-500 outline-none"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Baris 4b: NPSN
              </label>
              <input
                type="text"
                value={form.npsn || ''}
                onChange={(e) => setForm((p) => ({ ...p, npsn: e.target.value }))}
                placeholder="Contoh: 20517834"
                className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm font-mono focus:ring-2 focus:ring-blue-500 outline-none"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Baris 5b: Nomor Telepon
              </label>
              <input
                type="text"
                value={form.phone || ''}
                onChange={(e) => setForm((p) => ({ ...p, phone: e.target.value }))}
                placeholder="Contoh: 0341 8201427"
                className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 outline-none"
              />
            </div>

            <div className="md:col-span-2">
              <label className="block font-semibold text-slate-700 mb-1">
                Baris 5a: Alamat Lengkap Sekolah
              </label>
              <input
                type="text"
                value={form.address || ''}
                onChange={(e) => setForm((p) => ({ ...p, address: e.target.value }))}
                placeholder="Contoh: Jl. Raya Gondowangi 144 Kec. Wagir Kab. Malang"
                className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 outline-none"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Baris 6a: Email Resmi
              </label>
              <input
                type="text"
                value={form.email || ''}
                onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))}
                placeholder="Contoh: offcdipowagir@gmail.com"
                className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 outline-none"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Baris 6b: Website Resmi (Opsional)
              </label>
              <input
                type="text"
                value={form.website || ''}
                onChange={(e) => setForm((p) => ({ ...p, website: e.target.value }))}
                placeholder="Contoh: dipowagir.sch.id"
                className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 outline-none"
              />
            </div>

            <div className="md:col-span-2">
              <label className="block font-semibold text-slate-700 mb-1">
                Logo Kiri Kop Surat (URL atau Unggah PNG)
              </label>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={form.logoUrl || ''}
                  onChange={(e) => setForm((p) => ({ ...p, logoUrl: e.target.value }))}
                  placeholder="/logo.png atau https://..."
                  className="flex-1 min-w-[200px] border border-slate-300 rounded-lg px-3 py-2 text-sm font-mono focus:ring-2 focus:ring-blue-500 outline-none"
                />
                <input
                  ref={logoInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={(e) =>
                    handleUpload(
                      e.target.files?.[0],
                      'school-logos',
                      (url) => setForm((p) => ({ ...p, logoUrl: url })),
                      setUploadingLogo
                    )
                  }
                />
                <button
                  type="button"
                  disabled={uploadingLogo}
                  onClick={() => logoInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 border border-slate-300 text-slate-800 text-xs font-bold shrink-0"
                >
                  <Upload className="w-3.5 h-3.5" />
                  {uploadingLogo ? 'Mengunggah...' : 'Unggah Logo'}
                </button>
              </div>
            </div>
          </div>
        )}

        <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <div>
            {savedNotice && (
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-3 py-1.5 rounded-lg">
                <CheckCircle2 className="w-4 h-4" />
                Kop Surat Resmi berhasil disimpan &amp; langsung aktif di seluruh dokumen sekolah.
              </span>
            )}
          </div>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-bold shadow-xs"
          >
            <Save className="w-4 h-4" />
            {saving ? 'Menyimpan...' : 'Simpan Kop Surat Resmi'}
          </button>
        </div>
      </div>
    </form>
  );
}
