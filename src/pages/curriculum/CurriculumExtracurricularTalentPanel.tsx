import React, { useEffect, useState, useMemo, useCallback } from 'react';
import {
  Trophy,
  Sparkles,
  Plus,
  Trash2,
  Users,
  CheckCircle2,
  XCircle,
  Edit2,
  Award,
  BarChart3,
  Lock,
  Unlock,
} from 'lucide-react';
import { useTenant } from '../../foundation/tenant/TenantContext';
import { useAuth } from '../../contexts/AuthContext';
import {
  EXTRACURRICULAR_CATEGORIES,
  listExtracurricularCatalog,
  saveExtracurricularCatalogItem,
  deleteExtracurricularCatalogItem,
  listStudentExtracurriculars,
  listStudentTalentProfiles,
  verifyStudentPortfolioItem,
  aggregateSchoolTalentAnalytics,
  type ExtracurricularCatalogItem,
  type ExtracurricularCategory,
  type StudentExtracurricularEnrollment,
  type StudentTalentProfile,
} from '../../domains/student/studentEngagementService';

interface CurriculumExtracurricularTalentPanelProps {
  teachers: Array<{ uid: string; name: string }>;
  isReadOnly?: boolean;
}

const DAYS = ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];

export default function CurriculumExtracurricularTalentPanel({
  teachers,
  isReadOnly,
}: CurriculumExtracurricularTalentPanelProps) {
  const { activeTenant } = useTenant();
  const { profile } = useAuth();
  const tenantId = activeTenant?.id || 'default';

  const [subTab, setSubTab] = useState<'catalog' | 'talent'>('catalog');
  const [loading, setLoading] = useState(true);

  const [catalog, setCatalog] = useState<ExtracurricularCatalogItem[]>([]);
  const [enrollments, setEnrollments] = useState<StudentExtracurricularEnrollment[]>([]);
  const [talentProfiles, setTalentProfiles] = useState<StudentTalentProfile[]>([]);

  // Form state for adding/editing extracurricular
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [category, setCategory] = useState<ExtracurricularCategory>('Olahraga');
  const [coachTeacherId, setCoachTeacherId] = useState('');
  const [scheduleDay, setScheduleDay] = useState('Jumat');
  const [scheduleTime, setScheduleTime] = useState('15:00 - 16:30');
  const [location, setLocation] = useState('');
  const [maxQuota, setMaxQuota] = useState('30');
  const [description, setDescription] = useState('');
  const [saving, setSaving] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [cats, enrs, talents] = await Promise.all([
        listExtracurricularCatalog(tenantId),
        listStudentExtracurriculars(tenantId),
        listStudentTalentProfiles(tenantId),
      ]);
      setCatalog(cats);
      setEnrollments(enrs);
      setTalentProfiles(talents);
    } catch (err) {
      console.error('Failed loading curriculum extracurricular & talent data:', err);
    } finally {
      setLoading(false);
    }
  }, [tenantId]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const activeCountByCat = useMemo(() => {
    const map = new Map<string, number>();
    for (const e of enrollments) {
      if (e.status === 'active') {
        map.set(e.extracurricularId, (map.get(e.extracurricularId) || 0) + 1);
      }
    }
    return map;
  }, [enrollments]);

  const talentAnalytics = useMemo(
    () => aggregateSchoolTalentAnalytics(talentProfiles),
    [talentProfiles]
  );

  const pendingPortfolios = useMemo(() => {
    const list: Array<{
      studentId: string;
      studentName: string;
      className: string;
      portfolio: StudentTalentProfile['portfolios'][number];
    }> = [];
    for (const tp of talentProfiles) {
      for (const pf of tp.portfolios || []) {
        if (pf.verifiedStatus === 'pending') {
          list.push({
            studentId: tp.studentId,
            studentName: tp.studentName,
            className: tp.className,
            portfolio: pf,
          });
        }
      }
    }
    return list;
  }, [talentProfiles]);

  const resetForm = () => {
    setEditingId(null);
    setName('');
    setCategory('Olahraga');
    setCoachTeacherId(teachers[0]?.uid || '');
    setScheduleDay('Jumat');
    setScheduleTime('15:00 - 16:30');
    setLocation('');
    setMaxQuota('30');
    setDescription('');
  };

  const startEdit = (item: ExtracurricularCatalogItem) => {
    setEditingId(item.id);
    setName(item.name);
    setCategory(item.category);
    setCoachTeacherId(item.coachTeacherId || '');
    setScheduleDay(item.scheduleDay || 'Jumat');
    setScheduleTime(item.scheduleTime || '15:00 - 16:30');
    setLocation(item.location || '');
    setMaxQuota(String(item.maxQuota || 30));
    setDescription(item.description || '');
  };

  const handleSubmitCatalog = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || saving || isReadOnly) return;
    setSaving(true);
    try {
      const matchedTeacher = teachers.find((t) => t.uid === coachTeacherId);
      await saveExtracurricularCatalogItem({
        id: editingId || undefined,
        tenantId,
        name: name.trim(),
        category,
        coachTeacherId: matchedTeacher?.uid || coachTeacherId || '',
        coachTeacherName: matchedTeacher?.name || 'Pembina Sekolah',
        scheduleDay,
        scheduleTime: scheduleTime.trim() || '15:00 - 16:30',
        location: location.trim(),
        maxQuota: Math.max(0, Number(maxQuota) || 30),
        description: description.trim(),
        isOpen: true,
      });
      resetForm();
      await loadAll();
    } catch (err) {
      console.error('Failed saving extracurricular:', err);
    } finally {
      setSaving(false);
    }
  };

  const handleToggleOpen = async (item: ExtracurricularCatalogItem) => {
    if (isReadOnly) return;
    await saveExtracurricularCatalogItem({
      ...item,
      isOpen: !item.isOpen,
    });
    setCatalog((prev) =>
      prev.map((c) => (c.id === item.id ? { ...c, isOpen: !c.isOpen } : c))
    );
  };

  const handleDeleteCatalog = async (id: string) => {
    if (isReadOnly) return;
    await deleteExtracurricularCatalogItem(id);
    setCatalog((prev) => prev.filter((c) => c.id !== id));
  };

  const handleVerifyPortfolio = async (
    studentId: string,
    portfolioId: string,
    status: 'verified' | 'rejected'
  ) => {
    if (isReadOnly) return;
    await verifyStudentPortfolioItem({
      studentId,
      portfolioId,
      verifiedStatus: status,
      verifiedBy: profile?.name || 'Waka Kurikulum',
    });
    setTalentProfiles((prev) =>
      prev.map((tp) =>
        tp.studentId === studentId
          ? {
              ...tp,
              portfolios: (tp.portfolios || []).map((pf) =>
                pf.id === portfolioId ? { ...pf, verifiedStatus: status } : pf
              ),
            }
          : tp
      )
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-2 border-b border-gray-200 pb-3">
        <button
          type="button"
          onClick={() => setSubTab('catalog')}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-colors ${
            subTab === 'catalog'
              ? 'bg-blue-600 text-white'
              : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
          }`}
        >
          <Trophy className="w-4 h-4" />
          <span>Katalog Ekstrakurikuler ({catalog.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setSubTab('talent')}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-colors ${
            subTab === 'talent'
              ? 'bg-blue-600 text-white'
              : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
          }`}
        >
          <BarChart3 className="w-4 h-4" />
          <span>Peta Bakat, Minat &amp; Portofolio</span>
          {pendingPortfolios.length > 0 && (
            <span className="px-1.5 py-0.5 rounded-full bg-amber-500 text-white text-[10px]">
              {pendingPortfolios.length}
            </span>
          )}
        </button>
      </div>

      {loading ? (
        <div className="py-12 text-center text-sm text-gray-500">Memuat data ekstrakurikuler &amp; peminatan...</div>
      ) : subTab === 'catalog' ? (
        <div className="space-y-6">
          {!isReadOnly && (
            <form
              onSubmit={handleSubmitCatalog}
              className="rounded-2xl border border-gray-200 bg-gray-50/70 p-5 space-y-3"
            >
              <div className="flex items-center justify-between">
                <h4 className="text-sm font-bold text-gray-900">
                  {editingId ? 'Ubah Ekstrakurikuler' : 'Tambah Ekstrakurikuler Sekolah'}
                </h4>
                {editingId && (
                  <button
                    type="button"
                    onClick={resetForm}
                    className="text-xs font-semibold text-gray-500 hover:text-gray-800"
                  >
                    Batal Edit
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Nama ekskul (mis: Pramuka, Futsal, Robotika, KIR)"
                  className="border border-gray-300 rounded-lg px-3 py-2 text-xs bg-white outline-none focus:border-blue-500"
                />
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as ExtracurricularCategory)}
                  className="border border-gray-300 rounded-lg px-3 py-2 text-xs bg-white outline-none focus:border-blue-500"
                >
                  {EXTRACURRICULAR_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
                <select
                  value={coachTeacherId}
                  onChange={(e) => setCoachTeacherId(e.target.value)}
                  className="border border-gray-300 rounded-lg px-3 py-2 text-xs bg-white outline-none focus:border-blue-500"
                >
                  <option value="">Pilih Guru Pembina...</option>
                  {teachers.map((t) => (
                    <option key={t.uid} value={t.uid}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                <select
                  value={scheduleDay}
                  onChange={(e) => setScheduleDay(e.target.value)}
                  className="border border-gray-300 rounded-lg px-3 py-2 text-xs bg-white outline-none focus:border-blue-500"
                >
                  {DAYS.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={scheduleTime}
                  onChange={(e) => setScheduleTime(e.target.value)}
                  placeholder="Jam (15:00 - 16:30)"
                  className="border border-gray-300 rounded-lg px-3 py-2 text-xs bg-white outline-none focus:border-blue-500"
                />
                <input
                  type="text"
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder="Lokasi (Lapangan / Lab IPA)"
                  className="border border-gray-300 rounded-lg px-3 py-2 text-xs bg-white outline-none focus:border-blue-500"
                />
                <input
                  type="number"
                  min={0}
                  value={maxQuota}
                  onChange={(e) => setMaxQuota(e.target.value)}
                  placeholder="Kuota (0 = tanpa batas)"
                  className="border border-gray-300 rounded-lg px-3 py-2 text-xs bg-white outline-none focus:border-blue-500"
                />
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <input
                  type="text"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Deskripsi singkat kegiatan & target capaian..."
                  className="flex-1 min-w-[220px] border border-gray-300 rounded-lg px-3 py-2 text-xs bg-white outline-none focus:border-blue-500"
                />
                <button
                  type="submit"
                  disabled={saving || !name.trim()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold disabled:opacity-50"
                >
                  <Plus className="w-4 h-4" />
                  <span>{editingId ? 'Simpan Perubahan' : 'Tambah Ekskul'}</span>
                </button>
              </div>
            </form>
          )}

          {catalog.length === 0 ? (
            <div className="py-12 text-center bg-gray-50 rounded-xl border border-dashed border-gray-200 text-xs text-gray-500">
              Belum ada ekstrakurikuler terdaftar. Tambahkan di formulir atas agar siswa dapat memilih dari portalnya.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {catalog.map((item) => {
                const count = activeCountByCat.get(item.id) || 0;
                return (
                  <div
                    key={item.id}
                    className="rounded-xl border border-gray-200 bg-white p-4 flex flex-col justify-between gap-3"
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 text-[10px] font-bold">
                          {item.category}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            item.isOpen
                              ? 'bg-emerald-50 text-emerald-700'
                              : 'bg-gray-100 text-gray-600'
                          }`}
                        >
                          {item.isOpen ? 'Pendaftaran Buka' : 'Ditutup'}
                        </span>
                      </div>
                      <h5 className="text-sm font-bold text-gray-900">{item.name}</h5>
                      <p className="text-xs text-gray-600">Pembina: {item.coachTeacherName}</p>
                      <p className="text-xs text-gray-500">
                        {item.scheduleDay}, {item.scheduleTime}
                        {item.location ? ` · ${item.location}` : ''}
                      </p>
                      <p className="text-xs font-semibold text-indigo-700 flex items-center gap-1 pt-1">
                        <Users className="w-3.5 h-3.5" />
                        <span>
                          {count}/{item.maxQuota || '∞'} siswa terdaftar
                        </span>
                      </p>
                    </div>

                    {!isReadOnly && (
                      <div className="flex items-center justify-between pt-2 border-t border-gray-100">
                        <button
                          type="button"
                          onClick={() => handleToggleOpen(item)}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-gray-600 hover:text-blue-700"
                        >
                          {item.isOpen ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
                          <span>{item.isOpen ? 'Tutup' : 'Buka'}</span>
                        </button>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => startEdit(item)}
                            className="p-1.5 text-gray-400 hover:text-blue-600"
                            title="Ubah"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteCatalog(item.id)}
                            className="p-1.5 text-gray-400 hover:text-rose-600"
                            title="Hapus"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-6">
          {/* Analytics Summary */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="rounded-xl border border-gray-200 bg-gray-50/60 p-4">
              <p className="text-xs text-gray-500 font-semibold">Siswa Mengisi Profil Bakat</p>
              <p className="text-2xl font-extrabold text-gray-900 mt-1">
                {talentAnalytics.totalProfiles}
              </p>
            </div>
            <div className="rounded-xl border border-gray-200 bg-gray-50/60 p-4">
              <p className="text-xs text-gray-500 font-semibold">Portofolio Terverifikasi</p>
              <p className="text-2xl font-extrabold text-emerald-700 mt-1">
                {talentAnalytics.verifiedPortfoliosCount}
              </p>
            </div>
            <div className="rounded-xl border border-gray-200 bg-gray-50/60 p-4">
              <p className="text-xs text-gray-500 font-semibold">Antrean Verifikasi Portofolio</p>
              <p className="text-2xl font-extrabold text-amber-700 mt-1">
                {talentAnalytics.pendingPortfoliosCount}
              </p>
            </div>
          </div>

          {/* Cluster & Elective Bar Breakdown */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="rounded-xl border border-gray-200 bg-white p-4 space-y-3">
              <h4 className="text-xs font-bold uppercase tracking-wider text-gray-700 flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-indigo-600" />
                <span>Peminatan Mapel Pilihan (Fase F)</span>
              </h4>
              {talentAnalytics.electiveCounts.length === 0 ? (
                <p className="text-xs text-gray-500">Belum ada data preferensi mapel pilihan.</p>
              ) : (
                <div className="space-y-2">
                  {talentAnalytics.electiveCounts.slice(0, 8).map((item) => {
                    const max = talentAnalytics.electiveCounts[0]?.count || 1;
                    const pct = Math.round((item.count / max) * 100);
                    return (
                      <div key={item.name} className="space-y-1">
                        <div className="flex justify-between text-xs">
                          <span className="font-medium text-gray-800">{item.name}</span>
                          <span className="font-bold text-indigo-700">{item.count} siswa</span>
                        </div>
                        <div className="w-full h-2 rounded-full bg-gray-100 overflow-hidden">
                          <div className="h-full rounded-full bg-indigo-500" style={{ width: `${pct}%` }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="rounded-xl border border-gray-200 bg-white p-4 space-y-3">
              <h4 className="text-xs font-bold uppercase tracking-wider text-gray-700 flex items-center gap-1.5">
                <Award className="w-4 h-4 text-emerald-600" />
                <span>Klaster Bakat &amp; Minat Siswa</span>
              </h4>
              {talentAnalytics.clusterCounts.length === 0 ? (
                <p className="text-xs text-gray-500">Belum ada data klaster bakat siswa.</p>
              ) : (
                <div className="space-y-2">
                  {talentAnalytics.clusterCounts.map((item) => {
                    const max = talentAnalytics.clusterCounts[0]?.count || 1;
                    const pct = Math.round((item.count / max) * 100);
                    return (
                      <div key={item.name} className="space-y-1">
                        <div className="flex justify-between text-xs">
                          <span className="font-medium text-gray-800">{item.name}</span>
                          <span className="font-bold text-emerald-700">{item.count} siswa</span>
                        </div>
                        <div className="w-full h-2 rounded-full bg-gray-100 overflow-hidden">
                          <div className="h-full rounded-full bg-emerald-500" style={{ width: `${pct}%` }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Pending Portfolio Verification Queue */}
          <div className="rounded-xl border border-gray-200 bg-white p-4 space-y-3">
            <h4 className="text-xs font-bold uppercase tracking-wider text-gray-700">
              Antrean Verifikasi Karya &amp; Prestasi Siswa ({pendingPortfolios.length})
            </h4>
            {pendingPortfolios.length === 0 ? (
              <p className="text-xs text-gray-500">Semua karya &amp; prestasi siswa sudah diverifikasi.</p>
            ) : (
              <div className="space-y-2.5">
                {pendingPortfolios.map(({ studentId, studentName, className, portfolio }) => (
                  <div
                    key={`${studentId}_${portfolio.id}`}
                    className="rounded-xl bg-gray-50 border border-gray-200 p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs"
                  >
                    <div className="space-y-0.5">
                      <p className="font-bold text-gray-900">
                        {portfolio.title}{' '}
                        <span className="font-normal text-gray-500">
                          ({portfolio.category} · {portfolio.level} {portfolio.year})
                        </span>
                      </p>
                      <p className="text-gray-600">
                        {studentName} — Kelas {className}
                        {portfolio.description ? ` · ${portfolio.description}` : ''}
                      </p>
                    </div>
                    {!isReadOnly && (
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleVerifyPortfolio(studentId, portfolio.id, 'verified')}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Verifikasi</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleVerifyPortfolio(studentId, portfolio.id, 'rejected')}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-bold"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          <span>Tolak</span>
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
