import React, { useState, useEffect } from "react";
import { useAuth } from "../../../../contexts/AuthContext";
import { useTenant } from "../../../../foundation/tenant/TenantContext";
import { websiteService } from "../../../../domains/website/services/WebsiteService";
import { storageService } from "../../../../domains/document/services";
import { TenantPublicProfile, WebsiteFontStyle, WebsiteSectionConfig, WebsiteTemplateId } from "../../../../domains/website/types";
import {
  FONT_STYLE_OPTIONS,
  WEBSITE_TEMPLATES,
  resolveFontStyle,
  resolveSectionConfig,
  resolveTemplateId,
} from "../../../../domains/website/templates/templateRegistry";
import { Save, Eye, Check, Sparkles, Palette, Type, LayoutGrid } from "lucide-react";

export default function ProfileTab() {
  const { hasPermission } = useAuth();
  const { activeTenant, securityContext } = useTenant();
  const [formProfile, setFormProfile] = useState<Partial<TenantPublicProfile>>(
    {},
  );
  const [loading, setLoading] = useState(true);
  const [uploadingField, setUploadingField] = useState<string | null>(null);

  useEffect(() => {
    if (activeTenant && securityContext) {
      loadProfile();
    }
  }, [activeTenant, securityContext]);

  const loadProfile = async () => {
    setLoading(true);
    const res = await websiteService.getTenantProfile(activeTenant!.id);
    if (res.isSuccess) {
      setFormProfile(res.getValue()!);
    } else {
      // Setup default if empty
      setFormProfile({
        tenantId: activeTenant!.id,
        schoolName: activeTenant!.name,
        officialName: activeTenant!.name,
        shortName: activeTenant!.name,
        primaryColor: "#1d4ed8",
        secondaryColor: "#f8fafc",
        accentColor: "#fbbf24",
        heroTitle: `Selamat Datang di ${activeTenant!.name}`,
        heroSubtitle: "Mendidik Generasi Masa Depan",
        address: "",
        phone: "",
        email: "",
        socialLinks: {},
      });
    }
    setLoading(false);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!securityContext || !activeTenant) return;
    await websiteService.updateTenantProfile(securityContext, formProfile);
    alert("Konfigurasi berhasil disimpan");
  };

  const handleImageUpload = async (
    e: React.ChangeEvent<HTMLInputElement>,
    field: keyof TenantPublicProfile,
  ) => {
    if (!e.target.files || !e.target.files[0] || !activeTenant) return;
    setUploadingField(field);
    try {
      const file = e.target.files[0];
      const res = await storageService.uploadDocument(
        activeTenant.id,
        file,
        file.name,
      );
      if (res.isSuccess) {
        setFormProfile((prev) => ({ ...prev, [field]: res.getValue() }));
      }
    } finally {
      setUploadingField(null);
    }
  };

  const updateSocialLink = (network: string, value: string) => {
    setFormProfile((prev) => ({
      ...prev,
      socialLinks: { ...prev.socialLinks, [network]: value },
    }));
  };

  if (loading) return <div className="p-4">Memuat...</div>;

  return (
    <form
      onSubmit={handleSave}
      className="space-y-8 bg-white p-6 rounded-xl border border-gray-100 shadow-sm"
    >
      {/* SECTION: IDENTITAS SEKOLAH */}
      <div>
        <h3 className="text-lg font-bold text-gray-900 border-b pb-2 mb-4">
          Identitas & Kontak
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Nama Tampil Sekolah
            </label>
            <input
              type="text"
              required
              value={formProfile.schoolName || ""}
              onChange={(e) =>
                setFormProfile({ ...formProfile, schoolName: e.target.value })
              }
              className="w-full border border-gray-300 rounded-lg px-3 py-2"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Nama Singkat (Header &amp; Halaman Login)
            </label>
            <input
              type="text"
              value={formProfile.shortName || ""}
              onChange={(e) =>
                setFormProfile({ ...formProfile, shortName: e.target.value })
              }
              placeholder="Contoh: SMA Islam Diponegoro Wagir (kosongkan = pakai Nama Tampil)"
              className="w-full border border-gray-300 rounded-lg px-3 py-2"
            />
            <p className="text-[11px] text-gray-500 mt-1">
              Tampil sebagai judul utama pada halaman Login sekolah &amp; navbar website. Kosongkan agar otomatis mengikuti Nama Tampil Sekolah penuh.
            </p>
          </div>
          <div className="md:col-span-2">
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Nama Resmi (Yayasan/Legal)
            </label>
            <input
              type="text"
              value={formProfile.officialName || ""}
              onChange={(e) =>
                setFormProfile({ ...formProfile, officialName: e.target.value })
              }
              className="w-full border border-gray-300 rounded-lg px-3 py-2"
            />
          </div>
          <div className="md:col-span-2">
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Alamat Lengkap
            </label>
            <textarea
              rows={2}
              value={formProfile.address || ""}
              onChange={(e) =>
                setFormProfile({ ...formProfile, address: e.target.value })
              }
              className="w-full border border-gray-300 rounded-lg px-3 py-2"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Telepon
            </label>
            <input
              type="text"
              value={formProfile.phone || ""}
              onChange={(e) =>
                setFormProfile({ ...formProfile, phone: e.target.value })
              }
              className="w-full border border-gray-300 rounded-lg px-3 py-2"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Website Utama (URL)
            </label>
            <input
              type="url"
              value={formProfile.website || ""}
              onChange={(e) => setFormProfile({...formProfile, website: e.target.value})}
              className="w-full border border-gray-300 rounded-lg px-3 py-2"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Email Publik
            </label>
            <input
              type="email"
              value={formProfile.email || ""}
              onChange={(e) =>
                setFormProfile({ ...formProfile, email: e.target.value })
              }
              className="w-full border border-gray-300 rounded-lg px-3 py-2"
            />
          </div>
        </div>
      </div>

      {/* SECTION: PILIHAN TEMPLATE & GAYA WEBSITE */}
      <div>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between border-b pb-2 mb-4 gap-2">
          <h3 className="text-lg font-bold text-gray-900 flex items-center gap-2">
            <LayoutGrid className="w-5 h-5 text-blue-600" />
            Template & Tata Letak Website Sekolah
          </h3>
          <span className="text-xs text-gray-500">
            Setiap sekolah dapat memilih desain berbeda tanpa mengubah konten berita/halaman.
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {WEBSITE_TEMPLATES.map((tpl) => {
            const selected = resolveTemplateId(formProfile) === tpl.id;
            return (
              <div
                key={tpl.id}
                onClick={() =>
                  setFormProfile((prev) => ({
                    ...prev,
                    themeTemplate: tpl.id as WebsiteTemplateId,
                    fontStyle: prev.fontStyle || tpl.recommendedFont,
                  }))
                }
                className={`cursor-pointer rounded-xl border-2 p-4 transition-all flex flex-col justify-between ${
                  selected
                    ? "border-blue-600 bg-blue-50/40 shadow-md ring-2 ring-blue-100"
                    : "border-gray-200 bg-white hover:border-gray-300 hover:shadow-sm"
                }`}
              >
                <div>
                  {/* Mini Visual Wireframe Preview */}
                  <div className="h-24 rounded-lg border border-gray-200 overflow-hidden mb-3 bg-white flex flex-col">
                    <div
                      className="h-3 w-full flex items-center justify-between px-2"
                      style={{ backgroundColor: tpl.recommendedColors.primary }}
                    >
                      <span className="w-6 h-1 rounded bg-white/80" />
                      <span
                        className="w-4 h-1 rounded"
                        style={{ backgroundColor: tpl.recommendedColors.accent }}
                      />
                    </div>
                    {tpl.id === "prestige-academy" && (
                      <div className="flex-1 flex flex-col">
                        <div
                          className="h-12 p-2 flex flex-col justify-center"
                          style={{ backgroundColor: tpl.recommendedColors.primary }}
                        >
                          <div className="w-20 h-2 bg-white/90 rounded mb-1" />
                          <div className="w-12 h-1 rounded" style={{ backgroundColor: tpl.recommendedColors.accent }} />
                        </div>
                        <div className="grid grid-cols-4 gap-1 px-2 -mt-2">
                          <div className="h-4 bg-white border border-gray-200 rounded shadow-xs" />
                          <div className="h-4 bg-white border border-gray-200 rounded shadow-xs" />
                          <div className="h-4 bg-white border border-gray-200 rounded shadow-xs" />
                          <div className="h-4 bg-white border border-gray-200 rounded shadow-xs" />
                        </div>
                      </div>
                    )}
                    {tpl.id === "classic-academic" && (
                      <div className="flex-1 grid grid-cols-2 gap-2 p-2 bg-slate-50 items-center">
                        <div className="space-y-1">
                          <div className="w-16 h-2 bg-slate-800 rounded" />
                          <div className="w-12 h-1.5 bg-slate-300 rounded" />
                        </div>
                        <div
                          className="h-12 rounded border-2 border-white shadow-xs"
                          style={{ backgroundColor: `${tpl.recommendedColors.primary}30` }}
                        />
                      </div>
                    )}
                    {tpl.id === "madrasah-emerald" && (
                      <div
                        className="flex-1 p-2 flex flex-col items-center justify-center"
                        style={{ backgroundColor: tpl.recommendedColors.primary }}
                      >
                        <div className="w-5 h-5 rounded-full bg-white/90 mb-1" />
                        <div className="w-20 h-1.5 bg-white/90 rounded mb-1" />
                        <div className="w-10 h-1 rounded" style={{ backgroundColor: tpl.recommendedColors.accent }} />
                      </div>
                    )}
                    {tpl.id === "bright-elementary" && (
                      <div className="flex-1 p-2 bg-sky-50 flex items-center">
                        <div
                          className="w-full h-14 rounded-xl p-2 flex items-center justify-between"
                          style={{
                            background: `linear-gradient(135deg, ${tpl.recommendedColors.primary}, ${tpl.recommendedColors.accent})`,
                          }}
                        >
                          <div className="space-y-1">
                            <div className="w-14 h-2 bg-white rounded-full" />
                            <div className="w-10 h-1 bg-white/75 rounded-full" />
                          </div>
                          <div className="w-9 h-9 rounded-xl bg-white/30 border border-white/60" />
                        </div>
                      </div>
                    )}
                    {tpl.id === "modern-dark" && (
                      <div className="flex-1 bg-gray-900 p-2 flex flex-col justify-center">
                        <div className="w-24 h-2 bg-white rounded mb-1.5" />
                        <div className="w-16 h-1 bg-gray-400 rounded mb-2" />
                        <div
                          className="w-10 h-2.5 rounded"
                          style={{ backgroundColor: tpl.recommendedColors.primary }}
                        />
                      </div>
                    )}
                  </div>

                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-bold text-gray-900 text-sm flex items-center gap-1.5">
                        {tpl.name}
                      </div>
                      {tpl.badge && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 mt-1">
                          <Sparkles className="w-2.5 h-2.5" />
                          {tpl.badge}
                        </span>
                      )}
                    </div>
                    {selected && (
                      <span className="w-6 h-6 rounded-full bg-blue-600 text-white flex items-center justify-center shrink-0">
                        <Check className="w-3.5 h-3.5" />
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-gray-600 mt-2 leading-relaxed">{tpl.tagline}</p>
                  <p className="text-[11px] text-gray-400 mt-1.5">Cocok untuk: {tpl.idealFor}</p>
                </div>

                <div className="mt-3 pt-2.5 border-t border-gray-100 flex items-center justify-between">
                  <div className="flex items-center gap-1">
                    <span className="w-4 h-4 rounded-full border border-gray-200" style={{ backgroundColor: tpl.recommendedColors.primary }} />
                    <span className="w-4 h-4 rounded-full border border-gray-200" style={{ backgroundColor: tpl.recommendedColors.secondary }} />
                    <span className="w-4 h-4 rounded-full border border-gray-200" style={{ backgroundColor: tpl.recommendedColors.accent }} />
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setFormProfile((prev) => ({
                        ...prev,
                        themeTemplate: tpl.id as WebsiteTemplateId,
                        fontStyle: tpl.recommendedFont,
                        primaryColor: tpl.recommendedColors.primary,
                        secondaryColor: tpl.recommendedColors.secondary,
                        accentColor: tpl.recommendedColors.accent,
                      }));
                    }}
                    className="text-[11px] font-semibold text-blue-700 hover:underline inline-flex items-center gap-1"
                  >
                    <Palette className="w-3 h-3" /> Pakai Tema + Warna
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {/* Font Style & Homepage Section Toggles */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mt-6">
          <div className="p-4 rounded-xl bg-gray-50 border border-gray-200">
            <label className="text-sm font-bold text-gray-800 flex items-center gap-1.5 mb-3">
              <Type className="w-4 h-4 text-blue-600" />
              Gaya Tipografi (Font Judul)
            </label>
            <div className="space-y-2">
              {FONT_STYLE_OPTIONS.map((opt) => {
                const active = resolveFontStyle(formProfile) === opt.id;
                return (
                  <label
                    key={opt.id}
                    className={`flex items-start gap-2.5 p-2.5 rounded-lg border cursor-pointer transition-colors ${
                      active ? "bg-white border-blue-500" : "bg-white/60 border-gray-200 hover:bg-white"
                    }`}
                  >
                    <input
                      type="radio"
                      name="fontStyle"
                      checked={active}
                      onChange={() =>
                        setFormProfile((prev) => ({ ...prev, fontStyle: opt.id as WebsiteFontStyle }))
                      }
                      className="mt-1 text-blue-600"
                    />
                    <div>
                      <div className={`text-sm font-bold text-gray-900 ${opt.headingClass}`}>{opt.label}</div>
                      <div className="text-xs text-gray-500">{opt.desc}</div>
                    </div>
                  </label>
                );
              })}
            </div>
          </div>

          <div className="p-4 rounded-xl bg-gray-50 border border-gray-200">
            <div className="text-sm font-bold text-gray-800 mb-3">Bagian yang Ditampilkan di Beranda</div>
            <div className="space-y-2.5 text-sm">
              {(() => {
                const sc = resolveSectionConfig(formProfile);
                const updateSection = (key: keyof WebsiteSectionConfig, val: boolean) => {
                  setFormProfile((prev) => ({
                    ...prev,
                    sectionConfig: { ...resolveSectionConfig(prev), [key]: val },
                  }));
                };
                return (
                  <>
                    <label className="flex items-center justify-between p-2 rounded-lg bg-white border border-gray-200">
                      <span className="text-gray-700 font-medium">Sambutan Kepala Sekolah</span>
                      <input type="checkbox" checked={sc.showWelcome} onChange={(e) => updateSection("showWelcome", e.target.checked)} className="rounded text-blue-600" />
                    </label>
                    <label className="flex items-center justify-between p-2 rounded-lg bg-white border border-gray-200">
                      <span className="text-gray-700 font-medium">Program Unggulan</span>
                      <input type="checkbox" checked={sc.showPrograms} onChange={(e) => updateSection("showPrograms", e.target.checked)} className="rounded text-blue-600" />
                    </label>
                    <label className="flex items-center justify-between p-2 rounded-lg bg-white border border-gray-200">
                      <span className="text-gray-700 font-medium">Fasilitas Sekolah</span>
                      <input type="checkbox" checked={sc.showFacilities} onChange={(e) => updateSection("showFacilities", e.target.checked)} className="rounded text-blue-600" />
                    </label>
                    <label className="flex items-center justify-between p-2 rounded-lg bg-white border border-gray-200">
                      <span className="text-gray-700 font-medium">Direktori Pendidik &amp; Staf (PTK)</span>
                      <input type="checkbox" checked={sc.showTeachers} onChange={(e) => updateSection("showTeachers", e.target.checked)} className="rounded text-blue-600" />
                    </label>
                    <label className="flex items-center justify-between p-2 rounded-lg bg-white border border-gray-200">
                      <span className="text-gray-700 font-medium">Berita, Agenda & Pengumuman</span>
                      <input type="checkbox" checked={sc.showNewsAndEvents} onChange={(e) => updateSection("showNewsAndEvents", e.target.checked)} className="rounded text-blue-600" />
                    </label>
                    <label className="flex items-center justify-between p-2 rounded-lg bg-white border border-gray-200">
                      <span className="text-gray-700 font-medium">Banner Ajakan PPDB (Tema Editorial)</span>
                      <input type="checkbox" checked={sc.showAdmissionsCta} onChange={(e) => updateSection("showAdmissionsCta", e.target.checked)} className="rounded text-blue-600" />
                    </label>
                  </>
                );
              })()}
            </div>
          </div>
        </div>
      </div>

      {/* SECTION: BRANDING & TEMA */}
      <div>
        <h3 className="text-lg font-bold text-gray-900 border-b pb-2 mb-4">
          Warna & Identitas Visual
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Warna Utama (Primary)
            </label>
            <div className="flex space-x-2">
              <input
                type="color"
                value={formProfile.primaryColor || "#1d4ed8"}
                onChange={(e) =>
                  setFormProfile({
                    ...formProfile,
                    primaryColor: e.target.value,
                  })
                }
                className="h-10 w-12 border border-gray-300 rounded cursor-pointer"
              />
              <input
                type="text"
                value={formProfile.primaryColor || "#1d4ed8"}
                readOnly
                className="w-full border border-gray-300 rounded-lg px-3 py-2 font-mono text-sm bg-gray-50"
              />
            </div>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Warna Sekunder (Secondary)
            </label>
            <div className="flex space-x-2">
              <input
                type="color"
                value={formProfile.secondaryColor || "#f8fafc"}
                onChange={(e) =>
                  setFormProfile({
                    ...formProfile,
                    secondaryColor: e.target.value,
                  })
                }
                className="h-10 w-12 border border-gray-300 rounded cursor-pointer"
              />
              <input
                type="text"
                value={formProfile.secondaryColor || "#f8fafc"}
                readOnly
                className="w-full border border-gray-300 rounded-lg px-3 py-2 font-mono text-sm bg-gray-50"
              />
            </div>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Warna Aksen (Accent)
            </label>
            <div className="flex space-x-2">
              <input
                type="color"
                value={formProfile.accentColor || "#fbbf24"}
                onChange={(e) =>
                  setFormProfile({
                    ...formProfile,
                    accentColor: e.target.value,
                  })
                }
                className="h-10 w-12 border border-gray-300 rounded cursor-pointer"
              />
              <input
                type="text"
                value={formProfile.accentColor || "#fbbf24"}
                readOnly
                className="w-full border border-gray-300 rounded-lg px-3 py-2 font-mono text-sm bg-gray-50"
              />
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mt-6">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Logo Sekolah
            </label>
            <div className="flex items-center space-x-4">
              {formProfile.logoUrl ? (
                <img
                  src={formProfile.logoUrl}
                  alt="Logo"
                  className="h-16 w-16 object-contain bg-gray-50 border rounded"
                />
              ) : (
                <div className="h-16 w-16 bg-gray-100 rounded border flex items-center justify-center text-xs text-gray-400">
                  Kosong
                </div>
              )}
              <label className="cursor-pointer bg-white border border-gray-300 px-4 py-2 rounded-lg text-sm font-medium hover:bg-gray-50">
                {uploadingField === "logoUrl" ? "Mengupload..." : "Ganti Logo"}
                <input
                  type="file"
                  className="hidden"
                  accept="image/*"
                  onChange={(e) => handleImageUpload(e, "logoUrl")}
                  disabled={!!uploadingField}
                />
              </label>
            </div>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Favicon (Ikon Tab)
            </label>
            <div className="flex items-center space-x-4">
              {formProfile.faviconUrl ? (
                <img
                  src={formProfile.faviconUrl}
                  alt="Favicon"
                  className="h-10 w-10 object-contain bg-gray-50 border rounded"
                />
              ) : (
                <div className="h-10 w-10 bg-gray-100 rounded border flex items-center justify-center text-xs text-gray-400">
                  Kosong
                </div>
              )}
              <label className="cursor-pointer bg-white border border-gray-300 px-4 py-2 rounded-lg text-sm font-medium hover:bg-gray-50">
                {uploadingField === "faviconUrl"
                  ? "Mengupload..."
                  : "Ganti Favicon"}
                <input
                  type="file"
                  className="hidden"
                  accept="image/*"
                  onChange={(e) => handleImageUpload(e, "faviconUrl")}
                  disabled={!!uploadingField}
                />
              </label>
            </div>
          </div>
        </div>
      </div>

      {/* SECTION: HOMEPAGE */}
      <div>
        <h3 className="text-lg font-bold text-gray-900 border-b pb-2 mb-4">
          Pengaturan Homepage
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="md:col-span-2">
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Gambar Hero (Banner)
            </label>
            <div className="flex items-start space-x-4">
              {formProfile.heroImage ? (
                <img
                  src={formProfile.heroImage}
                  alt="Hero"
                  className="h-32 w-64 object-cover border rounded"
                />
              ) : (
                <div className="h-32 w-64 bg-gray-100 border rounded flex items-center justify-center text-gray-400">
                  Belum ada banner
                </div>
              )}
              <label className="cursor-pointer bg-white border border-gray-300 px-4 py-2 rounded-lg text-sm font-medium hover:bg-gray-50">
                {uploadingField === "heroImage"
                  ? "Mengupload..."
                  : "Unggah Banner"}
                <input
                  type="file"
                  className="hidden"
                  accept="image/*"
                  onChange={(e) => handleImageUpload(e, "heroImage")}
                  disabled={!!uploadingField}
                />
              </label>
            </div>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Judul Utama (Hero Title)
            </label>
            <input
              type="text"
              value={formProfile.heroTitle || ""}
              onChange={(e) =>
                setFormProfile({ ...formProfile, heroTitle: e.target.value })
              }
              className="w-full border border-gray-300 rounded-lg px-3 py-2"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Sub-judul (Hero Subtitle)
            </label>
            <input
              type="text"
              value={formProfile.heroSubtitle || ""}
              onChange={(e) =>
                setFormProfile({ ...formProfile, heroSubtitle: e.target.value })
              }
              className="w-full border border-gray-300 rounded-lg px-3 py-2"
            />
          </div>
          <div className="md:col-span-2">
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Sambutan Kepala Sekolah / Pengantar
            </label>
            <textarea
              rows={4}
              value={formProfile.principalWelcome || ""}
              onChange={(e) =>
                setFormProfile({
                  ...formProfile,
                  principalWelcome: e.target.value,
                })
              }
              className="w-full border border-gray-300 rounded-lg px-3 py-2"
            />
          </div>
        </div>
      </div>

      {/* SECTION: SOSIAL MEDIA */}
      <div>
        <h3 className="text-lg font-bold text-gray-900 border-b pb-2 mb-4">
          Sosial Media
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Instagram URL
            </label>
            <input
              type="url"
              value={formProfile.socialLinks?.instagram || ""}
              onChange={(e) => updateSocialLink("instagram", e.target.value)}
              className="w-full border border-gray-300 rounded-lg px-3 py-2"
              placeholder="https://instagram.com/..."
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Facebook URL
            </label>
            <input
              type="url"
              value={formProfile.socialLinks?.facebook || ""}
              onChange={(e) => updateSocialLink("facebook", e.target.value)}
              className="w-full border border-gray-300 rounded-lg px-3 py-2"
              placeholder="https://facebook.com/..."
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              YouTube URL
            </label>
            <input
              type="url"
              value={formProfile.socialLinks?.youtube || ""}
              onChange={(e) => updateSocialLink("youtube", e.target.value)}
              className="w-full border border-gray-300 rounded-lg px-3 py-2"
              placeholder="https://youtube.com/..."
            />
          </div>
        </div>
            </div>

      {/* SECTION: SEO */}
      <div>
        <h3 className="text-lg font-bold text-gray-900 border-b pb-2 mb-4">
          Pengaturan SEO
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="md:col-span-2">
            <label className="block text-sm font-medium text-gray-700 mb-1">SEO Title</label>
            <input type="text" value={formProfile.seoConfig?.title || ""} onChange={(e) => setFormProfile({...formProfile, seoConfig: { ...formProfile.seoConfig!, title: e.target.value }})} className="w-full border border-gray-300 rounded-lg px-3 py-2" placeholder="Judul untuk mesin pencari..." />
          </div>
          <div className="md:col-span-2">
            <label className="block text-sm font-medium text-gray-700 mb-1">SEO Description</label>
            <textarea rows={2} value={formProfile.seoConfig?.description || ""} onChange={(e) => setFormProfile({...formProfile, seoConfig: { ...formProfile.seoConfig!, description: e.target.value }})} className="w-full border border-gray-300 rounded-lg px-3 py-2" placeholder="Deskripsi untuk mesin pencari..." />
          </div>
          <div className="md:col-span-2">
            <label className="block text-sm font-medium text-gray-700 mb-1">SEO Keywords</label>
            <input type="text" value={formProfile.seoConfig?.keywords || ""} onChange={(e) => setFormProfile({...formProfile, seoConfig: { ...formProfile.seoConfig!, keywords: e.target.value }})} className="w-full border border-gray-300 rounded-lg px-3 py-2" placeholder="sekolah, sd, smp, sma, pendidikan..." />
          </div>
        </div>
      </div>

      <div className="pt-6 border-t flex space-x-4 items-center">
        <button
          type="submit"
          disabled={!hasPermission("website:manage")}
          className="flex items-center bg-blue-600 text-white px-6 py-2.5 rounded-lg font-medium hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed"
        >
          <Save className="w-4 h-4 mr-2" /> Simpan Konfigurasi
        </button>
        {activeTenant && (
          <a
            href={`/s/${formProfile.domainMappings?.subdomain || activeTenant.id}`}
            target="_blank"
            rel="noreferrer"
            className="flex items-center border border-gray-300 text-gray-700 px-4 py-2.5 rounded-lg font-medium hover:bg-gray-50"
          >
            <Eye className="w-4 h-4 mr-2" /> Buka Web Preview
          </a>
        )}
      </div>
    </form>
  );
}
