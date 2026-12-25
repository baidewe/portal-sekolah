import React, { useState, useEffect, useMemo } from 'react';
import {
  BookOpen,
  Sparkles,
  Save,
  Plus,
  Trash2,
  Search,
  ChevronDown,
  ChevronUp,
  CheckCircle2,
  AlertCircle,
  ShieldCheck,
  GraduationCap,
} from 'lucide-react';
import { useTenant } from '../../foundation/tenant/TenantContext';

type CurriculumFramework = 'KURIKULUM_MERDEKA' | 'K13' | 'MADRASAH_KMA';
type SchoolLevel = 'SD' | 'MI' | 'SMP' | 'MTs' | 'SMA' | 'MA' | 'SMK';
type CurriculumPhase = 'A' | 'B' | 'C' | 'D' | 'E' | 'F';

interface SubjectAtpOverride {
  subject: string;
  phase?: CurriculumPhase | '';
  customCp?: string;
  atpNotes?: string;
  kktp?: number;
}

interface SchoolCurriculumKB {
  tenantId: string;
  curriculumFramework: CurriculumFramework;
  schoolLevel: SchoolLevel;
  visionMissionValues: string;
  defaultKktp: number;
  p5Themes: string;
  localContentNotes: string;
  subjectAtpOverrides: SubjectAtpOverride[];
  updatedAt?: number;
  updatedBy?: string;
}

interface NationalCpEntry {
  code?: string;
  subjectKey: string;
  subjectName: string;
  aliases: string[];
  phases: Partial<
    Record<
      CurriculumPhase,
      {
        elements: string[];
        coreScope: string[];
        cpSummary: string;
        elementDetails?: { element: string; text: string }[];
      }
    >
  >;
}

const PHASE_LABELS: Record<CurriculumPhase, string> = {
  A: 'Fase A (Kls 1–2)',
  B: 'Fase B (Kls 3–4)',
  C: 'Fase C (Kls 5–6)',
  D: 'Fase D (Kls 7–9)',
  E: 'Fase E (Kls 10)',
  F: 'Fase F (Kls 11–12)',
};

function getAllowedPhasesForLevel(level: SchoolLevel): CurriculumPhase[] {
  if (level === 'SD' || level === 'MI') return ['A', 'B', 'C'];
  if (level === 'SMP' || level === 'MTs') return ['D'];
  return ['E', 'F'];
}

interface CurriculumKbPanelProps {
  knownSubjects?: string[];
  isReadOnly?: boolean;
}

export default function CurriculumKbPanel({ knownSubjects = [], isReadOnly = false }: CurriculumKbPanelProps) {
  const { activeTenant } = useTenant();
  const tenantId = activeTenant?.id || '';

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [kb, setKb] = useState<SchoolCurriculumKB>({
    tenantId,
    curriculumFramework: 'KURIKULUM_MERDEKA',
    schoolLevel: 'SMA',
    visionMissionValues: '',
    defaultKktp: 75,
    p5Themes: 'Gaya Hidup Berkelanjutan, Kearifan Lokal, Bangunlah Jiwa dan Raganya',
    localContentNotes: '',
    subjectAtpOverrides: [],
  });

  const [nationalCatalog, setNationalCatalog] = useState<NationalCpEntry[]>([]);
  const [activeRegulation, setActiveRegulation] = useState<{
    regulationCode: string;
    regulationTitle: string;
    effectiveYear: string;
    updatedAt?: number;
    updatedBy?: string;
    isBuiltin?: boolean;
  } | null>(null);
  const [mandatoryModulRules, setMandatoryModulRules] = useState<string[]>([]);
  const [mandatoryRaportRules, setMandatoryRaportRules] = useState<string[]>([]);

  // New ATP override form
  const [newSubject, setNewSubject] = useState('');
  const [newPhase, setNewPhase] = useState<CurriculumPhase | ''>('');
  const [newKktp, setNewKktp] = useState('');
  const [newCustomCp, setNewCustomCp] = useState('');
  const [newAtpNotes, setNewAtpNotes] = useState('');

  // National CP reference browser
  const [searchCp, setSearchCp] = useState('');
  const [expandedSubject, setExpandedSubject] = useState<string | null>(null);

  useEffect(() => {
    const fetchKb = async () => {
      setLoading(true);
      try {
        const qs = tenantId ? `?tenantId=${encodeURIComponent(tenantId)}` : '';
        const res = await fetch(`/api/curriculum-kb${qs}`, { credentials: 'include' });
        const json = await res.json();
        if (res.ok && json.success) {
          const incoming = json.schoolKb || {};
          setKb((prev) => ({
            ...prev,
            ...incoming,
            tenantId: incoming.tenantId || tenantId || prev.tenantId,
            curriculumFramework: incoming.curriculumFramework || prev.curriculumFramework,
            schoolLevel: incoming.schoolLevel || prev.schoolLevel,
            visionMissionValues: String(incoming.visionMissionValues ?? prev.visionMissionValues ?? ''),
            defaultKktp: Number(incoming.defaultKktp) || prev.defaultKktp || 75,
            p5Themes: String(incoming.p5Themes ?? prev.p5Themes ?? ''),
            localContentNotes: String(incoming.localContentNotes ?? prev.localContentNotes ?? ''),
            subjectAtpOverrides: Array.isArray(incoming.subjectAtpOverrides) ? incoming.subjectAtpOverrides : [],
          }));
          setNationalCatalog(Array.isArray(json.nationalCatalog) ? json.nationalCatalog : []);
          if (json.activeRegulation) setActiveRegulation(json.activeRegulation);
          setMandatoryModulRules(Array.isArray(json.mandatoryModulAjarRules) ? json.mandatoryModulAjarRules : []);
          setMandatoryRaportRules(Array.isArray(json.mandatoryRaportRules) ? json.mandatoryRaportRules : []);
        } else {
          setFeedback({ type: 'error', text: json.error || 'Gagal memuat Basis Pengetahuan Kurikulum.' });
        }
      } catch (err) {
        console.error('Error loading curriculum KB:', err);
        setFeedback({ type: 'error', text: 'Gagal terhubung ke server untuk memuat Basis Pengetahuan Kurikulum.' });
      } finally {
        setLoading(false);
      }
    };
    fetchKb();
  }, [tenantId]);

  const loadCatalogForLevel = async (level: SchoolLevel) => {
    try {
      const qs = new URLSearchParams();
      if (tenantId) qs.set('tenantId', tenantId);
      qs.set('schoolLevel', level);
      const res = await fetch(`/api/curriculum-kb?${qs.toString()}`, { credentials: 'include' });
      const json = await res.json();
      if (res.ok && json.success && Array.isArray(json.nationalCatalog)) {
        setNationalCatalog(json.nationalCatalog);
      }
    } catch {
      // keep existing catalog
    }
  };

  const allowedPhases = useMemo(() => getAllowedPhasesForLevel(kb.schoolLevel), [kb.schoolLevel]);

  const subjectSuggestions = useMemo(() => {
    const set = new Set<string>([
      ...knownSubjects,
      ...nationalCatalog.map((c) => c.subjectName),
    ]);
    return Array.from(set).filter(Boolean).sort();
  }, [knownSubjects, nationalCatalog]);

  const filteredCatalog = useMemo(() => {
    const allowedSet = new Set<CurriculumPhase>(allowedPhases);
    const q = searchCp.trim().toLowerCase();
    return nationalCatalog
      .map((item) => {
        const scopedPhases: NationalCpEntry['phases'] = {};
        for (const ph of Object.keys(item.phases) as CurriculumPhase[]) {
          if (allowedSet.has(ph) && item.phases[ph]) {
            scopedPhases[ph] = item.phases[ph];
          }
        }
        return { ...item, phases: scopedPhases };
      })
      .filter((item) => Object.keys(item.phases).length > 0)
      .filter(
        (item) =>
          !q ||
          item.subjectName.toLowerCase().includes(q) ||
          item.aliases.some((a) => a.toLowerCase().includes(q))
      );
  }, [nationalCatalog, searchCp, allowedPhases]);

  const handleAddOverride = () => {
    const subj = newSubject.trim();
    if (!subj) return;
    const kktpVal = Number(newKktp);
    const entry: SubjectAtpOverride = {
      subject: subj,
      phase: newPhase,
      customCp: newCustomCp.trim(),
      atpNotes: newAtpNotes.trim(),
      kktp: Number.isFinite(kktpVal) && kktpVal >= 50 && kktpVal <= 100 ? Math.round(kktpVal) : undefined,
    };

    setKb((prev) => ({
      ...prev,
      subjectAtpOverrides: [...prev.subjectAtpOverrides, entry],
    }));
    setNewSubject('');
    setNewPhase('');
    setNewKktp('');
    setNewCustomCp('');
    setNewAtpNotes('');
  };

  const handleRemoveOverride = (index: number) => {
    setKb((prev) => ({
      ...prev,
      subjectAtpOverrides: prev.subjectAtpOverrides.filter((_, idx) => idx !== index),
    }));
  };

  const handleSave = async () => {
    setSaving(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/curriculum-kb', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          ...kb,
          tenantId: tenantId || kb.tenantId,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setFeedback({ type: 'error', text: json.error || 'Gagal menyimpan Basis Pengetahuan Kurikulum.' });
      } else {
        const incoming = json.schoolKb || {};
        setKb((prev) => ({
          ...prev,
          ...incoming,
          subjectAtpOverrides: Array.isArray(incoming.subjectAtpOverrides)
            ? incoming.subjectAtpOverrides
            : prev.subjectAtpOverrides,
        }));
        setFeedback({
          type: 'success',
          text: 'Basis Pengetahuan Kurikulum (KOSP & ATP) berhasil disimpan. Seluruh asisten AI Guru otomatis memakai standar ini.',
        });
      }
    } catch (err) {
      console.error('Error saving curriculum KB:', err);
      setFeedback({ type: 'error', text: 'Terjadi kesalahan jaringan saat menyimpan konfigurasi.' });
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="py-12 text-center">
        <div className="animate-spin w-8 h-8 border-4 border-indigo-500 border-t-transparent rounded-full mx-auto mb-3" />
        <p className="text-sm text-gray-500">Memuat Basis Pengetahuan Kurikulum & Referensi CP Nasional...</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="bg-gradient-to-r from-indigo-50 via-blue-50 to-white border border-indigo-200 rounded-2xl p-5 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-indigo-800 font-bold text-lg">
            <Sparkles className="w-5 h-5 text-indigo-600" />
            <span>Basis Pengetahuan AI & Aturan Kurikulum Sekolah (KOSP / CP / ATP)</span>
          </div>
          <p className="text-sm text-indigo-900/80 mt-1">
            Pengaturan ini menjadi fondasi wajib (<em>grounding</em>) untuk seluruh fitur AI di Role Guru — mulai dari distribusi JP Prota/Promes, Modul Ajar/RPP/LKPD, hingga Catatan &amp; E-Raport Wali Kelas.
          </p>
          {kb.updatedAt && (
            <p className="text-xs text-indigo-600 mt-1.5">
              Terakhir diperbarui: {new Date(kb.updatedAt).toLocaleString('id-ID')} {kb.updatedBy ? `oleh ${kb.updatedBy}` : ''}
            </p>
          )}
        </div>
        <button
          onClick={handleSave}
          disabled={saving || isReadOnly}
          className="inline-flex items-center justify-center gap-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-semibold px-5 py-2.5 rounded-xl shadow-sm transition-colors shrink-0"
        >
          <Save className="w-4 h-4" />
          <span>{saving ? 'Menyimpan...' : 'Simpan Basis Pengetahuan'}</span>
        </button>
      </div>

      {feedback && (
        <div
          className={`flex items-start gap-2.5 p-4 rounded-xl border text-sm ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-red-50 border-red-200 text-red-800'
          }`}
        >
          {feedback.type === 'success' ? (
            <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5 text-emerald-600" />
          ) : (
            <AlertCircle className="w-5 h-5 shrink-0 mt-0.5 text-red-600" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Tier-2 School KOSP Configuration */}
      <div className="bg-white border border-gray-200 rounded-2xl p-6 space-y-5">
        <div className="flex items-center gap-2 border-b border-gray-100 pb-3">
          <GraduationCap className="w-5 h-5 text-blue-600" />
          <div>
            <h3 className="font-bold text-gray-900">1. Identitas Kurikulum &amp; KOSP Sekolah (Tier-2)</h3>
            <p className="text-xs text-gray-500">Menentukan kerangka regulasi, jenjang fase otomatis (A–F), KKTP, serta karakter khas sekolah.</p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Kerangka Kurikulum Utama</label>
            <select
              value={kb.curriculumFramework}
              disabled={isReadOnly}
              onChange={(e) => setKb({ ...kb, curriculumFramework: e.target.value as CurriculumFramework })}
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm bg-white focus:border-indigo-500 outline-none"
            >
              <option value="KURIKULUM_MERDEKA">Kurikulum Merdeka (BSKAP 046/H/KR/2025 &amp; Permendikdasmen 13/2025 — Deep Learning)</option>
              <option value="MADRASAH_KMA">Kurikulum Merdeka Madrasah (KMA / BSKAP 046/2025)</option>
              <option value="K13">Kurikulum 2013 (KI-KD)</option>
            </select>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Jenjang Satuan Pendidikan</label>
            <select
              value={kb.schoolLevel}
              disabled={isReadOnly}
              onChange={(e) => {
                const nextLevel = e.target.value as SchoolLevel;
                setKb({ ...kb, schoolLevel: nextLevel });
                const nextPhases = getAllowedPhasesForLevel(nextLevel);
                if (newPhase && !nextPhases.includes(newPhase)) setNewPhase('');
                void loadCatalogForLevel(nextLevel);
              }}
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm bg-white focus:border-indigo-500 outline-none"
            >
              <option value="SD">SD (Fase A–C)</option>
              <option value="MI">MI (Fase A–C)</option>
              <option value="SMP">SMP (Fase D)</option>
              <option value="MTs">MTs (Fase D)</option>
              <option value="SMA">SMA (Fase E–F)</option>
              <option value="MA">MA (Fase E–F)</option>
              <option value="SMK">SMK (Fase E–F)</option>
            </select>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              {kb.curriculumFramework === 'K13' ? 'KKM Default Sekolah (50–100)' : 'KKTP Default Sekolah (50–100)'}
            </label>
            <input
              type="number"
              min={50}
              max={100}
              disabled={isReadOnly}
              value={kb.defaultKktp}
              onChange={(e) => setKb({ ...kb, defaultKktp: Number(e.target.value) || 75 })}
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm bg-white focus:border-indigo-500 outline-none"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Nilai Khas / Visi-Misi Sekolah (KOSP)
            </label>
            <textarea
              rows={3}
              disabled={isReadOnly}
              value={kb.visionMissionValues}
              onChange={(e) => setKb({ ...kb, visionMissionValues: e.target.value })}
              placeholder="Contoh: Berbasis nilai Islam Rahmatan lil Alamin, disiplin karakter, literasi digital, dan berwawasan lingkungan..."
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm bg-white focus:border-indigo-500 outline-none"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Tema P5 / Kokurikuler &amp; Muatan Lokal
            </label>
            <input
              type="text"
              disabled={isReadOnly}
              value={kb.p5Themes}
              onChange={(e) => setKb({ ...kb, p5Themes: e.target.value })}
              placeholder="Tema P5: Gaya Hidup Berkelanjutan, Kearifan Lokal, Kewirausahaan..."
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm bg-white focus:border-indigo-500 outline-none mb-2"
            />
            <input
              type="text"
              disabled={isReadOnly}
              value={kb.localContentNotes}
              onChange={(e) => setKb({ ...kb, localContentNotes: e.target.value })}
              placeholder="Muatan lokal / kekhasan (mis: Bahasa Jawa, Tahfidz, Riset, Aswaja, dll.)"
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm bg-white focus:border-indigo-500 outline-none"
            />
          </div>
        </div>
      </div>

      {/* Tier-2 Per-Subject ATP / Custom CP Overrides */}
      <div className="bg-white border border-gray-200 rounded-2xl p-6 space-y-5">
        <div className="flex items-center justify-between border-b border-gray-100 pb-3">
          <div className="flex items-center gap-2">
            <BookOpen className="w-5 h-5 text-emerald-600" />
            <div>
              <h3 className="font-bold text-gray-900">2. ATP &amp; CP Khusus MGMP per Mata Pelajaran (Opsional)</h3>
              <p className="text-xs text-gray-500">
                Tambahkan urutan bab/ATP resmi MGMP sekolah atau KKTP khusus per mapel agar AI memprioritaskannya di atas standar umum.
              </p>
            </div>
          </div>
          <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
            {kb.subjectAtpOverrides.length} Mapel Terkustomisasi
          </span>
        </div>

        {/* Add form */}
        {!isReadOnly && (
          <div className="bg-gray-50 border border-gray-200 rounded-xl p-4 space-y-3">
            <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
              <div className="md:col-span-2">
                <label className="block text-xs font-semibold text-gray-600 mb-1">Mata Pelajaran</label>
                <input
                  list="kb-subject-suggestions"
                  value={newSubject}
                  onChange={(e) => setNewSubject(e.target.value)}
                  placeholder="Contoh: Matematika, Fisika, Bahasa Jawa, Ke-NU-an..."
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm bg-white outline-none focus:border-emerald-500"
                />
                <datalist id="kb-subject-suggestions">
                  {subjectSuggestions.map((s) => (
                    <option key={s} value={s} />
                  ))}
                </datalist>
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1">Fase (Opsional)</label>
                <select
                  value={newPhase}
                  onChange={(e) => setNewPhase(e.target.value as CurriculumPhase | '')}
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm bg-white outline-none focus:border-emerald-500"
                >
                  <option value="">Semua Fase {kb.schoolLevel}</option>
                  {allowedPhases.map((ph) => (
                    <option key={ph} value={ph}>
                      {PHASE_LABELS[ph]}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1">KKTP Khusus (Opsional)</label>
                <input
                  type="number"
                  min={50}
                  max={100}
                  value={newKktp}
                  onChange={(e) => setNewKktp(e.target.value)}
                  placeholder={`Default (${kb.defaultKktp})`}
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm bg-white outline-none focus:border-emerald-500"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1">Urutan Bab / ATP MGMP Sekolah</label>
                <textarea
                  rows={2}
                  value={newAtpNotes}
                  onChange={(e) => setNewAtpNotes(e.target.value)}
                  placeholder="Misal: Sem 1 fokus Eksponen, Logaritma, Barisan & Deret; Sem 2 fokus Trigonometri & Statistika."
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm bg-white outline-none focus:border-emerald-500"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1">CP / Kompetensi Khusus (untuk Mulok / Kekhasan)</label>
                <textarea
                  rows={2}
                  value={newCustomCp}
                  onChange={(e) => setNewCustomCp(e.target.value)}
                  placeholder="Isi jika mapel muatan lokal / kejuruan / madrasah memiliki CP khusus tersendiri."
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm bg-white outline-none focus:border-emerald-500"
                />
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={handleAddOverride}
                disabled={!newSubject.trim()}
                className="inline-flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white text-sm font-medium px-4 py-2 rounded-lg transition-colors"
              >
                <Plus className="w-4 h-4" />
                <span>Tambahkan ke Daftar ATP Sekolah</span>
              </button>
            </div>
          </div>
        )}

        {/* List of saved overrides */}
        {kb.subjectAtpOverrides.length === 0 ? (
          <p className="text-sm text-gray-500 italic bg-gray-50/60 border border-dashed border-gray-200 rounded-xl p-4 text-center">
            Belum ada ATP/CP khusus per mapel. AI tetap menggunakan Referensi CP Nasional aktif ({activeRegulation?.regulationCode || 'BSKAP 046/H/KR/2025'}) dari Platform secara otomatis.
          </p>
        ) : (
          <div className="divide-y divide-gray-100 border border-gray-200 rounded-xl overflow-hidden">
            {kb.subjectAtpOverrides.map((item, idx) => (
              <div key={`${item.subject}-${idx}`} className="p-4 flex items-start justify-between gap-4 bg-white hover:bg-gray-50/70">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-gray-900 text-sm">{item.subject}</span>
                    <span className="text-xs px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 font-medium">
                      {item.phase ? `Fase ${item.phase}` : 'Semua Fase'}
                    </span>
                    {item.kktp && (
                      <span className="text-xs px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 font-medium">
                        KKTP {item.kktp}
                      </span>
                    )}
                  </div>
                  {item.atpNotes && (
                    <p className="text-xs text-gray-700">
                      <span className="font-semibold text-gray-900">ATP MGMP:</span> {item.atpNotes}
                    </p>
                  )}
                  {item.customCp && (
                    <p className="text-xs text-gray-700">
                      <span className="font-semibold text-gray-900">CP Khusus:</span> {item.customCp}
                    </p>
                  )}
                </div>
                {!isReadOnly && (
                  <button
                    type="button"
                    onClick={() => handleRemoveOverride(idx)}
                    className="text-red-500 hover:text-red-700 p-1.5 rounded-lg hover:bg-red-50 transition-colors"
                    title="Hapus ATP ini"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Tier-1 National Standards Browser */}
      <div className="bg-white border border-gray-200 rounded-2xl p-6 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-gray-100 pb-3">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-indigo-600" />
            <div>
              <h3 className="font-bold text-gray-900">
                3. Referensi CP Nasional Aktif — {activeRegulation?.regulationCode || 'BSKAP 046/H/KR/2025'} (Tier-1, Dikelola Platform)
              </h3>
              <p className="text-xs text-gray-500">
                Menampilkan {filteredCatalog.length} mata pelajaran resmi jenjang <strong>{kb.schoolLevel}</strong> ({allowedPhases.map((p) => `Fase ${p}`).join(' & ')}) dari {activeRegulation?.regulationTitle || 'KepKa BSKAP 046/H/KR/2025'}.
              </p>
            </div>
          </div>
          <div className="relative w-full md:w-64">
            <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchCp}
              onChange={(e) => setSearchCp(e.target.value)}
              placeholder="Cari mata pelajaran CP..."
              className="w-full pl-9 pr-3 py-2 text-sm border border-gray-300 rounded-lg outline-none focus:border-indigo-500"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {filteredCatalog.map((entry) => {
            const isOpen = expandedSubject === entry.subjectKey;
            const phaseKeys = Object.keys(entry.phases) as CurriculumPhase[];
            return (
              <div key={entry.subjectKey} className="border border-gray-200 rounded-xl overflow-hidden">
                <button
                  type="button"
                  onClick={() => setExpandedSubject(isOpen ? null : entry.subjectKey)}
                  className="w-full flex items-center justify-between px-4 py-3 bg-gray-50/70 hover:bg-gray-100/80 text-left transition-colors"
                >
                  <div>
                    <div className="font-semibold text-sm text-gray-900">{entry.subjectName}</div>
                    <div className="flex flex-wrap gap-1 mt-1">
                      {phaseKeys.map((ph) => (
                        <span
                          key={ph}
                          className="text-[11px] font-semibold px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-700"
                        >
                          Fase {ph}
                        </span>
                      ))}
                    </div>
                  </div>
                  {isOpen ? (
                    <ChevronUp className="w-4 h-4 text-gray-500 shrink-0" />
                  ) : (
                    <ChevronDown className="w-4 h-4 text-gray-500 shrink-0" />
                  )}
                </button>
                {isOpen && (
                  <div className="p-4 space-y-3 bg-white border-t border-gray-100 text-xs">
                    {phaseKeys.map((ph) => {
                      const spec = entry.phases[ph];
                      if (!spec) return null;
                      return (
                        <div key={ph} className="bg-slate-50 rounded-lg p-3 space-y-2 border border-slate-200/70">
                          <div className="font-bold text-indigo-800">{PHASE_LABELS[ph]}</div>
                          {Array.isArray(spec.elementDetails) && spec.elementDetails.length > 0 ? (
                            <div className="space-y-1.5">
                              {spec.elementDetails.map((el, eIdx) => (
                                <div key={eIdx} className="bg-white rounded-md p-2 border border-slate-200/70">
                                  <div className="font-semibold text-slate-800">{el.element}</div>
                                  <p className="text-slate-600 leading-relaxed mt-0.5">{el.text}</p>
                                </div>
                              ))}
                            </div>
                          ) : (
                            <>
                              <div>
                                <span className="font-semibold text-gray-700">Elemen: </span>
                                <span className="text-gray-600">{spec.elements.join(', ')}</span>
                              </div>
                              <p className="text-gray-600 leading-relaxed">{spec.cpSummary}</p>
                            </>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Mandatory Rules Transparency Box */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
          <div className="bg-blue-50/60 border border-blue-200/80 rounded-xl p-4">
            <h4 className="text-xs font-bold text-blue-900 uppercase tracking-wide mb-2">
              Aturan Wajib Modul Ajar / Perencanaan Pembelajaran Mendalam (Permendikbudristek 16/2022 &amp; Permendikdasmen 13/2025)
            </h4>
            <ul className="list-disc pl-4 space-y-1 text-xs text-blue-900/80">
              {mandatoryModulRules.map((r, i) => (
                <li key={i}>{r}</li>
              ))}
            </ul>
          </div>
          <div className="bg-emerald-50/60 border border-emerald-200/80 rounded-xl p-4">
            <h4 className="text-xs font-bold text-emerald-900 uppercase tracking-wide mb-2">
              Aturan Wajib Deskripsi Raport &amp; Catatan (BSKAP 046/2025 + Anti-Labeling Guard)
            </h4>
            <ul className="list-disc pl-4 space-y-1 text-xs text-emerald-900/80">
              {mandatoryRaportRules.map((r, i) => (
                <li key={i}>{r}</li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}
