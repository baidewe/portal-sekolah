import {
  EIGHT_GRADUATE_PROFILE_DIMENSIONS,
  SOLO_TAXONOMY_LEVELS,
  KKTP_RUBRIC_CRITERIA,
} from './curriculumKnowledgeBase';
import {
  deepSanitizeScienceObject,
  auditDocumentFormulas,
} from './scienceTextSanitizer';

/**
 * EduOS RPP Specialist Skill Engine
 *
 * Strictly grounded in:
 * - Gaya Sekolah Default: GASING × BBL × Deep Learning (Sync IDs STAGE_1_GATE .. STAGE_5_TRANSFER,
 *   Non-Grading Formative Checklist, 4-Level Analytic Summative Rubric, DIFF_SUPPORT & DIFF_ENRICHMENT)
 * - Panduan Pembelajaran dan Asesmen (PPA) BSKAP Edisi Revisi Ke-3, Juli 2025 (4 Blok RPM, Backward Design, SOLO, Rubrik KKTP 4 Skala)
 * - Permendikdasmen No. 10 & No. 13 Tahun 2025 (8 Dimensi Profil Lulusan & Deep Learning)
 * - Keputusan Kepala BSKAP No. 046/H/KR/2025 (Selective Verbatim CP per mapel & fase)
 */

export type RppFormatMode = 'rpm_deep_learning' | 'rpp_ringkas';
export type PedagogicalStyleId = 'gasing_bbl_dl' | 'ppa_standard';
export type PedagogicalModelId = 'pbl' | 'pjbl' | 'discovery' | 'praktikum' | 'kolaboratif';
export type ClassroomFacilityMode = 'offline_papan' | 'proyektor_digital' | 'lab_praktik';
export type DifferentiationMode = 'heterogen_3_level' | 'reguler';

export type RppSyncId =
  | 'STAGE_1_GATE'
  | 'STAGE_2_CONCRETE'
  | 'STAGE_3_ABSTRACT'
  | 'STAGE_4_REFLEX'
  | 'STAGE_5_TRANSFER';

export const CANONICAL_SYNC_STAGES: Array<{
  syncId: RppSyncId;
  tahap: RppStageItem['tahap'];
  namaFaseGasing: string;
  aturanPenilaian: string;
  defaultRatioGasing: number;
  defaultRatioPpa: number;
  defaultPrinsip: string[];
  defaultSolo: string;
}> = [
  {
    syncId: 'STAGE_1_GATE',
    tahap: 'Pendahuluan',
    namaFaseGasing: 'Gerbang Prasyarat & Cek Titik Kritis (BBL Aman)',
    aturanPenilaian: 'Formatif (Non-Grading — pemetaan prasyarat, tanpa skor rapor)',
    defaultRatioGasing: 0.12,
    defaultRatioPpa: 0.12,
    defaultPrinsip: ['Berkesadaran', 'Menggembirakan'],
    defaultSolo: 'Unistruktural',
  },
  {
    syncId: 'STAGE_2_CONCRETE',
    tahap: 'Memahami',
    namaFaseGasing: 'Eksplorasi Konkret & Penemuan Pola (Tanpa Rumus Formal)',
    aturanPenilaian: 'Formatif (Non-Grading — observasi pola & scaffolding DIFF_SUPPORT)',
    defaultRatioGasing: 0.23,
    defaultRatioPpa: 0.28,
    defaultPrinsip: ['Berkesadaran', 'Bermakna'],
    defaultSolo: 'Multistruktural',
  },
  {
    syncId: 'STAGE_3_ABSTRACT',
    tahap: 'Mengaplikasi',
    namaFaseGasing: 'Abstraksi Konsep & Rumus/Kaidah Formal (GASING Abstract)',
    aturanPenilaian: 'Formatif (Non-Grading — rumus baru muncul di sini + DIFF_SUPPORT)',
    defaultRatioGasing: 0.25,
    defaultRatioPpa: 0.35,
    defaultPrinsip: ['Bermakna', 'Menggembirakan'],
    defaultSolo: 'Relasional',
  },
  {
    syncId: 'STAGE_4_REFLEX',
    tahap: 'Merefleksi',
    namaFaseGasing: 'Mencongak / Rapid Intuition & Cek Mandiri (DL: Mindful)',
    aturanPenilaian: 'Formatif (Non-Grading — latihan cepat + cek mandiri kesadaran belajar)',
    defaultRatioGasing: 0.15,
    defaultRatioPpa: 0.15,
    defaultPrinsip: ['Berkesadaran', 'Menggembirakan'],
    defaultSolo: 'Relasional',
  },
  {
    syncId: 'STAGE_5_TRANSFER',
    tahap: 'Penutup',
    namaFaseGasing: 'Misi Dunia Nyata, Transfer Konteks & Refleksi 1 Kalimat',
    aturanPenilaian: 'Sumatif (Grading — Rubrik Analitik 4 Level + DIFF_ENRICHMENT)',
    defaultRatioGasing: 0.25,
    defaultRatioPpa: 0.10,
    defaultPrinsip: ['Bermakna', 'Berkesadaran'],
    defaultSolo: 'Abstrak yang Diperluas',
  },
];

export interface RppStageItem {
  tahap: 'Pendahuluan' | 'Memahami' | 'Mengaplikasi' | 'Merefleksi' | 'Penutup';
  syncId?: RppSyncId;
  namaFaseGasing?: string;
  aturanPenilaian?: string;
  prinsip: string[];
  levelSolo: string;
  durasiMenit: number;
  aktivitasGuru: string[];
  aktivitasMurid: string[];
}

export interface RppObservasiFormatifRow {
  stageId: 'STAGE_1_GATE' | 'STAGE_2_CONCRETE' | 'STAGE_3_ABSTRACT' | 'STAGE_4_REFLEX';
  indikator: string;
  belumMuncul: string;
  mulaiMuncul: string;
  konsisten: string;
}

export interface RppKktpRow {
  aspek: string;
  baruMemulai: string;
  berkembang: string;
  cakap: string;
  mahir: string;
}

export interface RppValidationCheckItem {
  label: string;
  passed: boolean;
  note?: string;
}

export interface StructuredRppDocument {
  judulRpp: string;
  format: RppFormatMode;
  pedagogicalStyle?: PedagogicalStyleId;
  identitas: {
    satuanPendidikan: string;
    mataPelajaran: string;
    fase: string;
    kelas: string;
    semester: string;
    tahunPelajaran: string;
    pertemuanKe: number;
    alokasiWaktuLabel: string;
    totalMenit: number;
    jpCount: number;
    namaGuru: string;
    kepalaSekolah: string;
    modelPembelajaranLabel: string;
  };
  identifikasi: {
    kesiapanMurid: string;
    asesmenAwal: string;
    tindakLanjutSiap: string;
    tindakLanjutBelumSiap: string;
    karakteristikMateri: string;
    dimensiProfilLulusan: string[];
  };
  desainPembelajaran: {
    capaianPembelajaran: string;
    tujuanPembelajaran: string[];
    pemahamanBermakna: string;
    pertanyaanPemantik: string[];
    praktikPedagogis: string;
    kemitraanPembelajaran: string;
    lingkunganPembelajaran: string;
    pemanfaatanDigital: string;
  };
  pengalamanBelajar: RppStageItem[];
  diferensiasi: {
    perluBimbingan: string;
    cukup: string;
    mahir: string;
  };
  observasiFormatif?: RppObservasiFormatifRow[];
  asesmen: {
    assessmentAsLearning: string;
    assessmentForLearning: string;
    assessmentOfLearning: string;
    contohSoalAtauTugas: string[];
    rubrikKktp: RppKktpRow[];
  };
  remedialPengayaan: {
    remedial: string;
    pengayaan: string;
  };
  validationChecklist?: RppValidationCheckItem[];
  referensiRegulasi: string[];
}

export const PEDAGOGICAL_STYLE_LABELS: Record<PedagogicalStyleId, string> = {
  gasing_bbl_dl: 'GASING × BBL × Deep Learning (Standar Sekolah)',
  ppa_standard: 'RPM Standar PPA BSKAP 2025',
};

export const PEDAGOGICAL_MODEL_SKILLS: Record<
  PedagogicalModelId,
  { label: string; syntaxGuide: string }
> = {
  pbl: {
    label: 'Problem-Based Learning (PBL)',
    syntaxGuide:
      'Terapkan sintaks PBL terintegrasi alur Deep Learning: (1) Orientasi masalah kontekstual nyata di tahap Memahami, (2) Mengorganisasi belajar & penyelidikan kelompok pada Memahami→Mengaplikasi, (3) Mengembangkan dan menyajikan solusi karya nyata di Mengaplikasi, (4) Menganalisis & mengevaluasi proses pemecahan masalah di Merefleksi.',
  },
  pjbl: {
    label: 'Project-Based Learning (PjBL)',
    syntaxGuide:
      'Terapkan sintaks PjBL: (1) Pertanyaan mendasar & perancangan proyek di Memahami, (2) Penyusunan jadwal & pembuatan purwarupa/produk kontekstual + monitoring guru di Mengaplikasi, (3) Pengujian hasil/presentasi & evaluasi pengalaman belajar mendalam di Merefleksi.',
  },
  discovery: {
    label: 'Discovery / Inquiry Learning',
    syntaxGuide:
      'Terapkan sintaks Discovery/Inquiry: (1) Stimulasi fenomena & identifikasi masalah di Memahami, (2) Pengumpulan data, pengolahan data, dan verifikasi pembuktian konsep di Mengaplikasi, (3) Generalisasi kesimpulan & transfer prinsip ke situasi baru di Merefleksi.',
  },
  praktikum: {
    label: 'Praktikum / Eksperimen Ilmiah',
    syntaxGuide:
      'Terapkan alur Praktikum Ilmiah: (1) Perumusan hipotesis, identifikasi variabel, & keselamatan kerja di Memahami, (2) Pelaksanaan percobaan, pencatatan tabel pengamatan, analisis data/perhitungan di Mengaplikasi, (3) Diskusi galat/kesalahan eksperimen, kesimpulan ilmiah, & refleksi penerapan di Merefleksi.',
  },
  kolaboratif: {
    label: 'Diskusi Kolaboratif & Studi Kasus',
    syntaxGuide:
      'Terapkan alur Diskusi Kolaboratif (Think-Pair-Share / Jigsaw / Studi Kasus): (1) Eksplorasi bacaan/kasus nyata & pemetaan argumen inti di Memahami, (2) Diskusi kelompok terstruktur, adu argumen berbasis bukti, & penyajian simpulan di Mengaplikasi, (3) Umpan balik sejawat & refleksi nilai/sikap di Merefleksi.',
  },
};

export const CLASSROOM_FACILITY_GUIDES: Record<ClassroomFacilityMode, string> = {
  offline_papan:
    'Sarana kelas luring sederhana (papan tulis, buku paket/cetak, lembar kertas diskusi). Hindari aktivitas yang mewajibkan proyektor atau internet; pemanfaatan digital cukup opsional sebagai pengayaan di rumah.',
  proyektor_digital:
    'Kelas dilengkapi proyektor/layar & akses media digital. Manfaatkan tayangan simulasi/video singkat, kuis formatif digital, atau Buku Digital Interaktif EduOS.',
  lab_praktik:
    'Menggunakan laboratorium / ruang praktik atau perangkat murid (HP/laptop). Rancang lembar kerja eksperimen/simulasi interaktif langsung di kelas.',
};

// Includes abbreviated school codes like "MAT WAJIB", "MAT. LANJUT", plus Biologi, Fisika, Kimia, IPA
const SCIENCE_SUBJECT_REGEX =
  /(\bmat\b|matematika|mtk|fisika|kimia|biologi|ipa|kalkulus|statistika)/i;

export function isScienceFormulaSubject(subject: string): boolean {
  return SCIENCE_SUBJECT_REGEX.test(String(subject || ''));
}

export const INDONESIAN_EYD_GRAMMAR_RULE = `ATURAN TATA BAHASA INDONESIA BAKU (WAJIB — EYD V / PUEBI):
1. Seluruh teks keluaran WAJIB menggunakan Bahasa Indonesia yang baik, benar, baku sesuai KBBI dan EYD Edisi V (PUEBI).
2. Gunakan struktur kalimat efektif (SPOK jelas), ejaan baku (mis. "menganalisis" bukan "menganalisa", "praktik" bukan "praktek", "aktivitas" bukan "aktifitas", "mengubah" bukan "merubah", "sistematis" bukan "sistimatis", "hipotesis" bukan "hipotesa", "diagnosis" bukan "diagnosa", "memengaruhi" bukan "mempengaruhi").
3. Gunakan tanda baca yang tepat (titik, koma, titik dua, tanda hubung), tanpa singkatan non-baku (hindari "yg", "dg", "utk", "dll." di tengah kalimat utama), tanpa salah ketik (typo), dan hindari campur kode bahasa Inggris yang tidak perlu kecuali istilah pedagogi/teknis resmi yang dicetak wajar.`;

export function buildScienceNotationRule(subject: string): string {
  if (!isScienceFormulaSubject(subject)) return '';
  return `
ATURAN KETEPATAN PERSAMAAN & NOTASI SAINS (WAJIB ZERO-ERROR — MATEMATIKA, FISIKA, KIMIA, BIOLOGI):
1. MATEMATIKA & FISIKA: Tulis seluruh persamaan, pecahan, pangkat, akar, vektor, limit, integral, matriks, sudut, dan satuan fisika menggunakan sintaks LaTeX valid di dalam delimiter inline \`$...$\` atau display \`$$...$$\`, tanpa spasi di tepi dalam delimiter (BENAR: \`$F = m \\\\cdot a$\`, \`$v = \\\\dfrac{\\\\Delta s}{\\\\Delta t}$\`, \`$x_{1,2} = \\\\dfrac{-b \\\\pm \\\\sqrt{b^2 - 4ac}}{2a}$\`; SALAH: \`$ x + 1 $\` atau rumus teks biasa rusak). Pastikan satuan SI ditulis benar (mis. \`$\\\\text{m/s}^2$\`, \`$\\\\text{N}$\`, \`$\\\\text{J}$\`, \`$\\\\text{mol/L}$\`).
2. KIMIA & BIOKIMIA: Tulis seluruh rumus molekul, ion, isotop, dan persamaan reaksi kimia/biokimia menggunakan notasi \`\\\\ce{...}\` (mhchem) yang setara secara stoikiometri dan benar muatannya (contoh: \`\\\\ce{2H2 + O2 -> 2H2O}\`, \`\\\\ce{CH3COOH + H2O <=> CH3COO- + H3O+}\`, \`\\\\ce{6CO2 + 6H2O ->[\\\\text{cahaya}] C6H12O6 + 6O2}\`).
3. BIOLOGI: Pastikan penulisan reaksi metabolisme (fotosintesis, respirasi aerob/anaerob, fermentasi) menggunakan \`\\\\ce{...}\` yang akurat secara stoikiometri; simbol genetika/persilangan Mendel (alel dominan/resesif seperti \`$AaBb \\\\times AaBb$\`, rasio fenotipe \`$9:3:3:1$\`), hukum Hardy-Weinberg (\`$p^2 + 2pq + q^2 = 1$\`), serta tata nama binomial ilmiah ditulis benar (Genus diawali huruf kapital, spesies huruf kecil, mis. *Oryza sativa*, *Homo sapiens*).
4. KEAMANAN ESCAPING JSON (KRUSIAL): Karena keluaran Anda berformat JSON, SETIAP backslash LaTeX WAJIB ditulis GANDA (\`\\\\\`) di dalam string JSON agar tidak terpotong menjadi karakter kontrol! Contoh wajib di JSON: \`"\\\\frac{a}{b}"\`, \`"\\\\times"\`, \`"\\\\theta"\`, \`"\\\\beta"\`, \`"\\\\rightarrow"\`, \`"\\\\nabla"\`, \`"\\\\ce{H2O}"\`. DILARANG menulis backslash tunggal seperti \`"\\frac"\` atau \`"\\times"\` di dalam JSON.
5. VERIFIKASI AKHIR: Pastikan setiap delimiter \`$\` dan setiap kurung kurawal \`{\` \`}\` pada rumus berpasangan sempurna dan tidak ada persamaan yang keliru secara matematis maupun ilmiah.`;
}

/**
 * Deterministic Minute-Budget Validator:
 * Guarantees all 5 stages exist in canonical order, carry proper Sync IDs, and sum EXACTLY to `targetMinutes`.
 */
export function normalizeRppTimeline(
  rawStages: any[],
  targetMinutes: number,
  style: PedagogicalStyleId = 'gasing_bbl_dl'
): RppStageItem[] {
  const safeTarget = Math.max(30, Math.round(Number(targetMinutes) || 90));

  const byStage = new Map<string, any>();
  const bySyncId = new Map<string, any>();

  if (Array.isArray(rawStages)) {
    for (const st of rawStages) {
      const syncKey = String(st?.syncId || '').trim().toUpperCase();
      if (syncKey) bySyncId.set(syncKey, st);

      const key = String(st?.tahap || '').trim().toLowerCase();
      if (key.includes('pendahuluan') || key.includes('awal') || key.includes('gate') || key.includes('stage_1')) {
        byStage.set('Pendahuluan', st);
      } else if (key.includes('memahami') || key.includes('konkret') || key.includes('concrete') || key.includes('stage_2')) {
        byStage.set('Memahami', st);
      } else if (key.includes('mengaplikasi') || key.includes('aplikasi') || key.includes('abstrak') || key.includes('abstract') || key.includes('stage_3')) {
        byStage.set('Mengaplikasi', st);
      } else if (key.includes('merefleksi') || key.includes('refleksi') || key.includes('reflex') || key.includes('mencongak') || key.includes('stage_4')) {
        byStage.set('Merefleksi', st);
      } else if (key.includes('penutup') || key.includes('akhir') || key.includes('transfer') || key.includes('stage_5')) {
        byStage.set('Penutup', st);
      }
    }
  }

  const normalized: RppStageItem[] = CANONICAL_SYNC_STAGES.map((c) => {
    const src = bySyncId.get(c.syncId) || byStage.get(c.tahap);
    const rawMin = Number(src?.durasiMenit || 0);
    const ratio = style === 'gasing_bbl_dl' ? c.defaultRatioGasing : c.defaultRatioPpa;
    const prinsipArr = Array.isArray(src?.prinsip)
      ? src.prinsip.map(String).filter(Boolean)
      : c.defaultPrinsip;
    const guruArr = Array.isArray(src?.aktivitasGuru)
      ? src.aktivitasGuru.map(String).filter(Boolean)
      : src?.aktivitasGuru
        ? [String(src.aktivitasGuru)]
        : ['Memfasilitasi kegiatan belajar sesuai tahap ini secara aktif, sistematis, dan terarah.'];
    const muridArr = Array.isArray(src?.aktivitasMurid)
      ? src.aktivitasMurid.map(String).filter(Boolean)
      : src?.aktivitasMurid
        ? [String(src.aktivitasMurid)]
        : ['Berpartisipasi aktif mengeksplorasi, berdiskusi, dan menyampaikan hasil pemikiran secara runtut.'];

    return {
      tahap: c.tahap,
      syncId: c.syncId,
      namaFaseGasing:
        style === 'gasing_bbl_dl'
          ? String(src?.namaFaseGasing || c.namaFaseGasing)
          : src?.namaFaseGasing
            ? String(src.namaFaseGasing)
            : undefined,
      aturanPenilaian:
        style === 'gasing_bbl_dl'
          ? String(src?.aturanPenilaian || c.aturanPenilaian)
          : src?.aturanPenilaian
            ? String(src.aturanPenilaian)
            : undefined,
      prinsip: prinsipArr.length > 0 ? prinsipArr : c.defaultPrinsip,
      levelSolo: String(src?.levelSolo || c.defaultSolo),
      durasiMenit:
        Number.isFinite(rawMin) && rawMin >= 5
          ? Math.round(rawMin)
          : Math.max(5, Math.round(safeTarget * ratio)),
      aktivitasGuru: guruArr,
      aktivitasMurid: muridArr,
    };
  });

  // Scale proportionally if sum != targetMinutes, then absorb rounding delta on Mengaplikasi (index 2)
  const currentSum = normalized.reduce((acc, s) => acc + s.durasiMenit, 0);
  if (currentSum !== safeTarget && currentSum > 0) {
    const scaled = normalized.map((s) => ({
      ...s,
      durasiMenit: Math.max(5, Math.round((s.durasiMenit / currentSum) * safeTarget)),
    }));
    const newSum = scaled.reduce((acc, s) => acc + s.durasiMenit, 0);
    const diff = safeTarget - newSum;
    if (scaled[2].durasiMenit + diff >= 5) {
      scaled[2].durasiMenit += diff;
    } else {
      scaled[1].durasiMenit = Math.max(5, scaled[1].durasiMenit + diff);
    }
    return scaled;
  }

  return normalized;
}

export interface BuildRppPromptInput {
  groundingPromptText: string;
  verbatimCpText: string;
  schoolName: string;
  teacherName: string;
  principalName: string;
  subject: string;
  className: string;
  phase: string;
  semester: string;
  academicYear: string;
  topic: string;
  pertemuan: number;
  jpCount: number;
  jpMinutes: number;
  kktp: number;
  format: RppFormatMode;
  pedagogicalStyle?: PedagogicalStyleId;
  pedagogicalModel: PedagogicalModelId;
  classroomMode: ClassroomFacilityMode;
  differentiationMode: DifferentiationMode;
  selectedTp?: string;
  linkedPromesTitle?: string;
  linkedPromesJP?: number;
  teacherNotes?: string;
}

export function buildRppSkillPrompt(input: BuildRppPromptInput): string {
  const totalMinutes = input.jpCount * input.jpMinutes;
  const style: PedagogicalStyleId = input.pedagogicalStyle || 'gasing_bbl_dl';
  const modelMeta = PEDAGOGICAL_MODEL_SKILLS[input.pedagogicalModel] || PEDAGOGICAL_MODEL_SKILLS.pbl;
  const facilityGuide = CLASSROOM_FACILITY_GUIDES[input.classroomMode] || CLASSROOM_FACILITY_GUIDES.proyektor_digital;
  const scienceRule = buildScienceNotationRule(input.subject);

  const soloRef = SOLO_TAXONOMY_LEVELS.slice(1)
    .map((s) => `- ${s.level}: ${s.summary} (KKO: ${s.verbs.join(', ')})`)
    .join('\n');

  const formatGuide =
    input.format === 'rpp_ringkas'
      ? 'Gaya Dokumen: RPP RINGKAS (1–2 halaman cetak) — padat, operasional, langsung pada inti kegiatan dan rubrik penilaian tanpa kalimat bertele-tele.'
      : 'Gaya Dokumen: PERENCANAAN PEMBELAJARAN MENDALAM (RPM / MODUL AJAR LENGKAP) — detail, komprehensif, siap supervisi pengawas & kepala sekolah.';

  const gasingBblDlBlueprint =
    style === 'gasing_bbl_dl'
      ? `
ARSITEKTUR STANDAR SEKOLAH (WAJIB — GASING × BBL × DEEP LEARNING SYNC ENGINE):
RPP ini WAJIB disusun agar 100% tersinkronisasi dengan LKPD melalui 5 Sync ID resmi berikut secara berurutan:
1. "STAGE_1_GATE" (pada tahap "Pendahuluan"): Gerbang Prasyarat & Cek Titik Kritis (BBL Safety & GASING Critical Point). Membangun rasa aman psikologis (BBL), mengecek kompetensi prasyarat secara ringan. DILARANG memunculkan rumus/persamaan formal di tahap ini.
2. "STAGE_2_CONCRETE" (pada tahap "Memahami"): Eksplorasi Konkret & Penemuan Pola (GASING Concrete). Siswa memanipulasi benda konkret, simulasi visual, tabel data, atau analogi nyata untuk menemukan pola sendiri. DILARANG memunculkan rumus formal dulu di tahap ini. Sertakan arahan intervensi "DIFF_SUPPORT" (3–5 menit) bila siswa macet melihat pola.
3. "STAGE_3_ABSTRACT" (pada tahap "Mengaplikasi"): Abstraksi Konsep & Rumus/Kaidah Formal (GASING Abstract). Rumus, persamaan, atau kaidah formal BARU DIKENALKAN DI SINI sebagai formalisasi pola dari STAGE_2. Sertakan contoh terbimbing dan koneksi ke Kotak Bantuan (Hint Box / DIFF_SUPPORT) pada LKPD.
4. "STAGE_4_REFLEX" (pada tahap "Merefleksi"): Mencongak / Rapid Intuition Drill & Cek Mandiri (DL: Mindful). Latihan intuisi cepat/lisan tanpa tekanan nilai untuk melatih kelancaran konsep, ditutup dengan Cek Mandiri agar siswa sadar posisi pemahamannya.
5. "STAGE_5_TRANSFER" (pada tahap "Penutup"): Misi Dunia Nyata (Transfer Konteks Nyata — DL: Meaningful) + Refleksi 1 Kalimat (DL: Mindful). Ini adalah SATU-SATUNYA tahap Asesmen Sumatif (Grading) yang dinilai dengan Rubrik Analitik 4 Level, disertai opsi pengayaan "DIFF_ENRICHMENT" (Tantangan Level Bos).

MESIN RUBRIK PENILAIAN WAJIB:
- Asesmen Formatif (STAGE_1_GATE s.d. STAGE_4_REFLEX): MURNI NON-GRADING (tanpa skor rapor, hanya pemetaan & umpan balik real-time sesuai BBL_02). WAJIB menghasilkan array "observasiFormatif" berupa checklist observasi cepat 3 level ("Belum Muncul" | "Mulai Muncul" | "Konsisten") untuk memantau proses berpikir siswa saat eksplorasi dan mencongak.
- Asesmen Sumatif (KHUSUS STAGE_5_TRANSFER): GRADING (masuk penilaian capaian pembelajaran). WAJIB menyusun "rubrikKktp" analitik 4 level ("1 - Perlu Bimbingan" = baruMemulai, "2 - Cukup" = berkembang, "3 - Baik" = cakap, "4 - Sangat Baik" = mahir) dengan 3 kriteria WAJIB berikut secara PERSIS:
  1) "Ketepatan Konsep & Pola (GASING)" — akurasi penerapan konsep/rumus dari Tahap 3 tanpa kesalahan prosedural mendasar.
  2) "Transfer & Analisis Konteks Nyata (DL: Meaningful)" — kemampuan menggunakan konsep untuk memecahkan studi kasus dunia nyata di Tahap 5.
  3) "Kesadaran Proses Berpikir (DL: Mindful)" — kejelasan argumen, alasan pengambilan keputusan, dan kualitas refleksi 1 kalimat.

MESIN DIFERENSIASI WAJIB:
- "perluBimbingan" (DIFF_SUPPORT — GASING Micro-Steps + BBL Cognitive Load Reduction): Siapkan skenario intervensi 3–5 menit saat siswa gagal di STAGE_1_GATE atau macet di STAGE_2/3: pecah soal menjadi langkah mikro, kembali ke alat peraga/analogi lebih sederhana, atau pasangkan dengan tutor sebaya; sebutkan sinkronisasinya dengan "Kotak Bantuan (Hint Box)" pada LKPD.
- "cukup": Jalur inti sesuai alur STAGE_1 s.d. STAGE_5 dengan pemantauan formatif aktif.
- "mahir" (DIFF_ENRICHMENT — Deep Learning Cross-Context Transfer + Reverse Engineering): DILARANG memberi soal rutin tambahan dengan angka lebih besar. Berikan peran "Konsultan Kelompok" atau tantangan membuat soal balik (reverse problem) yang sinkron dengan "Tantangan Level Bos" di akhir STAGE_5 LKPD.
`
      : '';

  const observasiFormatifSchema =
    style === 'gasing_bbl_dl'
      ? `  "observasiFormatif": [
    {
      "stageId": "STAGE_1_GATE",
      "indikator": "Kesiapan prasyarat & keberanian merespons cek titik kritis",
      "belumMuncul": "Deskripsi observasi belum muncul",
      "mulaiMuncul": "Deskripsi observasi mulai muncul",
      "konsisten": "Deskripsi observasi konsisten"
    },
    {
      "stageId": "STAGE_2_CONCRETE",
      "indikator": "Kemampuan menemukan pola dari eksplorasi konkret/analogi",
      "belumMuncul": "...",
      "mulaiMuncul": "...",
      "konsisten": "..."
    },
    {
      "stageId": "STAGE_3_ABSTRACT",
      "indikator": "Ketepatan menghubungkan pola konkret ke konsep/rumus formal",
      "belumMuncul": "...",
      "mulaiMuncul": "...",
      "konsisten": "..."
    },
    {
      "stageId": "STAGE_4_REFLEX",
      "indikator": "Kelancaran mencongak/intuisi cepat dan kejujuran Cek Mandiri",
      "belumMuncul": "...",
      "mulaiMuncul": "...",
      "konsisten": "..."
    }
  ],`
      : '';

  return `Anda adalah Pakar Perancang Perencanaan Pembelajaran Mendalam (Deep Learning) Indonesia yang bekerja berdasarkan regulasi resmi Kemendikdasmen 2025:
- Panduan Pembelajaran dan Asesmen (PPA) BSKAP Edisi Revisi Ke-3 Juli 2025 (4 Blok Resmi: Identifikasi, Desain Pembelajaran, Pengalaman Belajar, Asesmen + Backward Design)
- Permendikdasmen No. 10 & No. 13 Tahun 2025 (8 Dimensi Profil Lulusan)
- Keputusan Kepala BSKAP No. 046/H/KR/2025 (CP Verbatim Resmi)

${input.groundingPromptText}

CP RESMI VERBATIM BSKAP 046/H/KR/2025 (${input.subject} — Fase ${input.phase}):
"""
${input.verbatimCpText}
"""

TAKSONOMI SOLO RESMI (PPA 2025 Lampiran 1):
${soloRef}

SPESIFIKASI PERMINTAAN GURU:
- Satuan Pendidikan: ${input.schoolName}
- Guru Pengampu: ${input.teacherName}
- Mata Pelajaran / Kelas / Fase: ${input.subject} / ${input.className} / Fase ${input.phase}
- Semester / Tahun Pelajaran: ${input.semester} / ${input.academicYear}
- Topik / Materi Pokok: ${input.topic}
- Pertemuan ke-${input.pertemuan} | Alokasi Waktu WAJIB TEPAT: ${input.jpCount} JP × ${input.jpMinutes} menit = ${totalMinutes} menit
- KKTP Acuan: ${input.kktp}
${input.linkedPromesTitle ? `- Bab Prota/Promes Terkait: ${input.linkedPromesTitle} (${input.linkedPromesJP || 0} JP)` : ''}
${input.selectedTp ? `- Tujuan Pembelajaran (TP) Pilihan Guru dari Prota/Promes (WAJIB dijadikan acuan utama): "${input.selectedTp}"` : ''}
${input.teacherNotes ? `- Catatan Khusus Guru: "${input.teacherNotes}"` : ''}

SKILL PEDAGOGIS YANG DIPILIH:
- Gaya RPP: ${PEDAGOGICAL_STYLE_LABELS[style]}
- ${formatGuide}
- Model Pembelajaran: ${modelMeta.label}. ${modelMeta.syntaxGuide}
- Kondisi Sarana Kelas: ${facilityGuide}
- Diferensiasi: ${
    input.differentiationMode === 'heterogen_3_level'
      ? 'Wajib susun strategi diferensiasi konkret untuk 3 tingkat kesiapan murid (Perlu Bimbingan, Cukup, Mahir).'
      : 'Susun pendampingan reguler yang tetap adaptif pada murid yang membutuhkan bantuan maupun pengayaan.'
  }
- Prinsip Backward Design (PPA hal. 32–33): Pastikan Tujuan Pembelajaran, Bukti Asesmen (Rubrik KKTP 4 skala: ${KKTP_RUBRIC_CRITERIA.join(', ')}), dan Aktivitas Belajar saling selaras 100%.
- Dimensi Profil Lulusan (pilih 2–4 paling relevan PERSIS dari daftar 8 resmi): ${EIGHT_GRADUATE_PROFILE_DIMENSIONS.join('; ')}.
${gasingBblDlBlueprint}
${INDONESIAN_EYD_GRAMMAR_RULE}${scienceRule}

KEMBALIKAN JSON MURNI (tanpa markdown codefence) dengan skema PERSIS berikut:
{
  "judulRpp": "Judul spesifik & profesional sesuai EYD V",
  "identifikasi": {
    "kesiapanMurid": "Pemetaan kesiapan kognitif/prasyarat murid",
    "asesmenAwal": "Strategi & 2 pertanyaan/aktivitas asesmen diagnostik awal (cek titik kritis)",
    "tindakLanjutSiap": "Tindak lanjut jika >60% murid sudah siap",
    "tindakLanjutBelumSiap": "Tindak lanjut penguatan jika <=60% murid belum siap",
    "karakteristikMateri": "Sifat materi: pengetahuan esensial, aplikatif, serta nilai & karakter",
    "dimensiProfilLulusan": ["Penalaran Kritis", "Kolaborasi"]
  },
  "desainPembelajaran": {
    "tujuanPembelajaran": ["TP operasional 1 (Kompetensi + Konten + target SOLO)", "TP operasional 2"],
    "pemahamanBermakna": "Esensi konsep yang tetap melekat dalam kehidupan nyata murid",
    "pertanyaanPemantik": ["Pertanyaan pemantik 1", "Pertanyaan pemantik 2"],
    "praktikPedagogis": "Penjelasan ringkas penerapan model pembelajaran & prinsip Deep Learning",
    "kemitraanPembelajaran": "Kolaborasi antarmurid/lintas mapel/orang tua/komunitas (kontekstual)",
    "lingkunganPembelajaran": "Budaya belajar aman (BBL), inklusif, saling memuliakan + setting ruang fisik/virtual",
    "pemanfaatanDigital": "Pemanfaatan media/teknologi digital yang realistis sesuai sarana kelas"
  },
  "pengalamanBelajar": [
    {
      "tahap": "Pendahuluan",
      "syncId": "STAGE_1_GATE",
      "namaFaseGasing": "Gerbang Prasyarat & Cek Titik Kritis (BBL Aman)",
      "aturanPenilaian": "Formatif (Non-Grading)",
      "prinsip": ["Berkesadaran", "Menggembirakan"],
      "levelSolo": "Unistruktural",
      "durasiMenit": 10,
      "aktivitasGuru": ["..."],
      "aktivitasMurid": ["..."]
    },
    {
      "tahap": "Memahami",
      "syncId": "STAGE_2_CONCRETE",
      "namaFaseGasing": "Eksplorasi Konkret & Penemuan Pola (Tanpa Rumus Formal)",
      "aturanPenilaian": "Formatif (Non-Grading)",
      "prinsip": ["Berkesadaran", "Bermakna"],
      "levelSolo": "Multistruktural",
      "durasiMenit": 20,
      "aktivitasGuru": ["..."],
      "aktivitasMurid": ["..."]
    },
    {
      "tahap": "Mengaplikasi",
      "syncId": "STAGE_3_ABSTRACT",
      "namaFaseGasing": "Abstraksi Konsep & Rumus/Kaidah Formal (GASING Abstract)",
      "aturanPenilaian": "Formatif (Non-Grading)",
      "prinsip": ["Bermakna", "Menggembirakan"],
      "levelSolo": "Relasional",
      "durasiMenit": 25,
      "aktivitasGuru": ["..."],
      "aktivitasMurid": ["..."]
    },
    {
      "tahap": "Merefleksi",
      "syncId": "STAGE_4_REFLEX",
      "namaFaseGasing": "Mencongak / Rapid Intuition & Cek Mandiri (DL: Mindful)",
      "aturanPenilaian": "Formatif (Non-Grading)",
      "prinsip": ["Berkesadaran", "Menggembirakan"],
      "levelSolo": "Relasional",
      "durasiMenit": 15,
      "aktivitasGuru": ["..."],
      "aktivitasMurid": ["..."]
    },
    {
      "tahap": "Penutup",
      "syncId": "STAGE_5_TRANSFER",
      "namaFaseGasing": "Misi Dunia Nyata, Transfer Konteks & Refleksi 1 Kalimat",
      "aturanPenilaian": "Sumatif (Grading — Rubrik 4 Level)",
      "prinsip": ["Bermakna", "Berkesadaran"],
      "levelSolo": "Abstrak yang Diperluas",
      "durasiMenit": 20,
      "aktivitasGuru": ["..."],
      "aktivitasMurid": ["..."]
    }
  ],
  "diferensiasi": {
    "perluBimbingan": "DIFF_SUPPORT: Intervensi 3–5 menit (GASING Micro-Steps + BBL Cognitive Load Reduction) tersinkron ke Kotak Bantuan LKPD",
    "cukup": "Aktivitas inti standar sesuai alur STAGE_1 s.d. STAGE_5 dengan umpan balik formatif",
    "mahir": "DIFF_ENRICHMENT: Peran Konsultan Kelompok / soal balik (reverse problem) tersinkron ke Tantangan Level Bos LKPD — tanpa soal rutin berulang"
  },
${observasiFormatifSchema}
  "asesmen": {
    "assessmentAsLearning": "Cek Mandiri (self-assessment) pada STAGE_3/STAGE_4 dan refleksi 1 kalimat pada STAGE_5",
    "assessmentForLearning": "Observasi formatif non-grading (Belum Muncul | Mulai Muncul | Konsisten) pada STAGE_1 s.d. STAGE_4",
    "assessmentOfLearning": "Penilaian sumatif autentik Misi Dunia Nyata pada STAGE_5_TRANSFER dengan Rubrik Analitik 4 Level",
    "contohSoalAtauTugas": ["Butir Misi Dunia Nyata 1 (kontekstual STAGE_5)", "Butir Analisis Transfer 2 (HOTS/Relasional)", "Butir Refleksi 1 Kalimat (Mindful)"],
    "rubrikKktp": [
      {
        "aspek": "Ketepatan Konsep & Pola (GASING)",
        "baruMemulai": "1 - Perlu Bimbingan: ...",
        "berkembang": "2 - Cukup: ...",
        "cakap": "3 - Baik (Tuntas KKTP): ...",
        "mahir": "4 - Sangat Baik: ..."
      },
      {
        "aspek": "Transfer & Analisis Konteks Nyata (DL: Meaningful)",
        "baruMemulai": "1 - Perlu Bimbingan: ...",
        "berkembang": "2 - Cukup: ...",
        "cakap": "3 - Baik (Tuntas KKTP): ...",
        "mahir": "4 - Sangat Baik: ..."
      },
      {
        "aspek": "Kesadaran Proses Berpikir (DL: Mindful)",
        "baruMemulai": "1 - Perlu Bimbingan: ...",
        "berkembang": "2 - Cukup: ...",
        "cakap": "3 - Baik (Tuntas KKTP): ...",
        "mahir": "4 - Sangat Baik: ..."
      }
    ]
  },
  "remedialPengayaan": {
    "remedial": "Langkah bimbingan ulang langkah mikro (DIFF_SUPPORT) bagi murid di bawah kriteria Baik/Cakap",
    "pengayaan": "Tantangan lintas konteks / reverse problem (DIFF_ENRICHMENT) bagi murid kriteria Sangat Baik/Mahir"
  }
}
PENTING: Total semua "durasiMenit" pada "pengalamanBelajar" HARUS tepat berjumlah ${totalMinutes} menit.`;
}

function buildDefaultObservasiFormatif(rawObs: any[], topic: string): RppObservasiFormatifRow[] {
  const defaults: RppObservasiFormatifRow[] = [
    {
      stageId: 'STAGE_1_GATE',
      indikator: `Kesiapan prasyarat & respons pada cek titik kritis materi ${topic}`,
      belumMuncul: 'Belum mampu menjawab prasyarat dasar dan masih ragu merespons.',
      mulaiMuncul: 'Mampu menjawab sebagian prasyarat dengan pancingan lisan guru.',
      konsisten: 'Menjawab prasyarat secara akurat, percaya diri, dan siap belajar.',
    },
    {
      stageId: 'STAGE_2_CONCRETE',
      indikator: 'Kemampuan mengeksplorasi contoh konkret/analogi dan menemukan pola',
      belumMuncul: 'Masih bingung membaca pola konkret sehingga memerlukan intervensi DIFF_SUPPORT.',
      mulaiMuncul: 'Mengenali sebagian pola dengan bantuan pertanyaan penuntun atau Kotak Bantuan.',
      konsisten: 'Menemukan pola secara mandiri dan mampu menjelaskannya dengan bahasa sendiri.',
    },
    {
      stageId: 'STAGE_3_ABSTRACT',
      indikator: 'Ketepatan menerjemahkan pola konkret ke konsep atau rumus formal',
      belumMuncul: 'Belum dapat menghubungkan pola konkret dengan representasi/rumus formal.',
      mulaiMuncul: 'Menerapkan rumus formal dengan benar setelah melihat contoh terbimbing.',
      konsisten: 'Menerapkan rumus/kaidah formal secara tepat, runtut, dan minim kesalahan prosedural.',
    },
    {
      stageId: 'STAGE_4_REFLEX',
      indikator: 'Kelancaran intuisi cepat (mencongak) dan kejujuran Cek Mandiri',
      belumMuncul: 'Masih sangat lambat merespons dan belum mengenali bagian yang belum dipahami.',
      mulaiMuncul: 'Cukup lancar pada soal dasar dan mulai sadar bagian yang perlu diulang.',
      konsisten: 'Respons cepat dan akurat serta mampu menilai kesiapan diri secara objektif.',
    },
  ];

  const byStage = new Map<string, any>();
  if (Array.isArray(rawObs)) {
    for (const item of rawObs) {
      const k = String(item?.stageId || '').trim().toUpperCase();
      if (k) byStage.set(k, item);
    }
  }

  return defaults.map((def) => {
    const src = byStage.get(def.stageId);
    return {
      stageId: def.stageId,
      indikator: String(src?.indikator || def.indikator),
      belumMuncul: String(src?.belumMuncul || def.belumMuncul),
      mulaiMuncul: String(src?.mulaiMuncul || def.mulaiMuncul),
      konsisten: String(src?.konsisten || def.konsisten),
    };
  });
}

function buildDefaultGasingRubrik(rawRubrik: any[], topic: string): RppKktpRow[] {
  const mandatoryDefaults: RppKktpRow[] = [
    {
      aspek: 'Ketepatan Konsep & Pola (GASING)',
      baruMemulai: `1 - Perlu Bimbingan: Masih melakukan kesalahan mendasar dalam menerapkan konsep atau rumus ${topic} dari Tahap 3.`,
      berkembang: `2 - Cukup: Menerapkan sebagian besar langkah konsep ${topic} dengan benar, namun masih terdapat kekeliruan prosedural kecil.`,
      cakap: `3 - Baik (Tuntas): Menerapkan konsep dan rumus ${topic} dari Tahap 3 secara tepat tanpa kesalahan prosedural mendasar.`,
      mahir: `4 - Sangat Baik: Menerapkan konsep dan rumus ${topic} secara tepat, efisien, dan mampu memverifikasi kebenaran langkahnya secara mandiri.`,
    },
    {
      aspek: 'Transfer & Analisis Konteks Nyata (DL: Meaningful)',
      baruMemulai: '1 - Perlu Bimbingan: Belum mampu mengaitkan konsep yang dipelajari dengan studi kasus dunia nyata di Tahap 5.',
      berkembang: '2 - Cukup: Mampu mengenali unsur masalah dunia nyata, tetapi solusi yang disusun masih sebagian atau kurang lengkap.',
      cakap: '3 - Baik (Tuntas): Mampu menganalisis dan memecahkan studi kasus dunia nyata di Tahap 5 menggunakan konsep secara logis dan relevan.',
      mahir: '4 - Sangat Baik: Mampu memecahkan studi kasus dunia nyata secara mendalam serta memprediksi dampak jika variabel konteks diubah.',
    },
    {
      aspek: 'Kesadaran Proses Berpikir (DL: Mindful)',
      baruMemulai: '1 - Perlu Bimbingan: Belum mampu menjelaskan alasan di balik jawaban maupun menuliskan refleksi 1 kalimat yang bermakna.',
      berkembang: '2 - Cukup: Menyampaikan alasan pengambilan keputusan secara singkat, tetapi refleksi belum menunjukkan kesadaran proses berpikir.',
      cakap: '3 - Baik (Tuntas): Menjelaskan argumen dan alasan keputusan dengan jelas serta menulis refleksi 1 kalimat yang jujur dan bermakna.',
      mahir: '4 - Sangat Baik: Menguraikan alur berpikir secara runtut, mengevaluasi strategi sendiri, dan merumuskan refleksi 1 kalimat yang tajam.',
    },
  ];

  if (!Array.isArray(rawRubrik) || rawRubrik.length === 0) {
    return mandatoryDefaults;
  }

  return mandatoryDefaults.map((def, idx) => {
    const matched =
      rawRubrik.find((r: any) =>
        String(r?.aspek || '').toLowerCase().includes(def.aspek.split(' ')[0].toLowerCase())
      ) || rawRubrik[idx];
    return {
      aspek: String(matched?.aspek || def.aspek),
      baruMemulai: String(matched?.baruMemulai || def.baruMemulai),
      berkembang: String(matched?.berkembang || def.berkembang),
      cakap: String(matched?.cakap || def.cakap),
      mahir: String(matched?.mahir || def.mahir),
    };
  });
}

export function validateAndNormalizeStructuredRpp(
  rawJson: any,
  meta: BuildRppPromptInput
): StructuredRppDocument {
  const sanitizedRaw = deepSanitizeScienceObject(rawJson || {});
  const totalMenit = meta.jpCount * meta.jpMinutes;
  const style: PedagogicalStyleId = meta.pedagogicalStyle || 'gasing_bbl_dl';
  const modelMeta = PEDAGOGICAL_MODEL_SKILLS[meta.pedagogicalModel] || PEDAGOGICAL_MODEL_SKILLS.pbl;

  // Enforce official 8 DPL subset
  const rawDpl = Array.isArray(sanitizedRaw?.identifikasi?.dimensiProfilLulusan)
    ? sanitizedRaw.identifikasi.dimensiProfilLulusan.map(String)
    : [];
  const validDpl = rawDpl
    .map((d: string) =>
      EIGHT_GRADUATE_PROFILE_DIMENSIONS.find(
        (official) =>
          official.toLowerCase() === d.toLowerCase().trim() ||
          official.toLowerCase().includes(d.toLowerCase().trim())
      )
    )
    .filter(Boolean) as string[];
  const finalDpl =
    validDpl.length > 0
      ? Array.from(new Set(validDpl)).slice(0, 4)
      : ['Penalaran Kritis', 'Kolaborasi', 'Kemandirian'];

  const rawRubrik = Array.isArray(sanitizedRaw?.asesmen?.rubrikKktp)
    ? sanitizedRaw.asesmen.rubrikKktp
    : [];

  const rubrikKktp: RppKktpRow[] =
    style === 'gasing_bbl_dl'
      ? buildDefaultGasingRubrik(rawRubrik, meta.topic)
      : rawRubrik.length > 0
        ? rawRubrik.map((r: any, idx: number) => ({
            aspek: String(r?.aspek || `Aspek Kompetensi ${idx + 1}`),
            baruMemulai: String(r?.baruMemulai || 'Baru mengenali konsep dasar dengan bantuan penuh.'),
            berkembang: String(r?.berkembang || 'Memahami beberapa bagian konsep namun belum mengaitkannya secara utuh.'),
            cakap: String(r?.cakap || 'Mampu menganalisis dan menerapkan konsep secara mandiri sesuai TP (Tuntas KKTP).'),
            mahir: String(r?.mahir || 'Mampu mengevaluasi, menggeneralisasi, dan mentransfer konsep ke konteks nyata baru.'),
          }))
        : [
            {
              aspek: `Penguasaan Konsep & Penerapan ${meta.topic}`,
              baruMemulai: 'Mengidentifikasi unsur dasar secara terpisah dengan bimbingan guru.',
              berkembang: 'Menjelaskan beberapa aspek materi secara berurutan namun belum mengaitkan sebab-akibat.',
              cakap: 'Menganalisis hubungan antarkonsep dan menerapkannya pada kasus nyata secara tepat (Tuntas).',
              mahir: 'Mengevaluasi solusi secara kritis dan merancang penerapan inovatif pada konteks baru.',
            },
          ];

  const tps = Array.isArray(sanitizedRaw?.desainPembelajaran?.tujuanPembelajaran)
    ? sanitizedRaw.desainPembelajaran.tujuanPembelajaran.map(String).filter(Boolean)
    : meta.selectedTp
      ? [meta.selectedTp]
      : [`Peserta didik mampu memahami, menerapkan, dan merefleksikan konsep ${meta.topic} secara kontekstual.`];

  const pengalamanBelajar = normalizeRppTimeline(sanitizedRaw?.pengalamanBelajar, totalMenit, style);
  const observasiFormatif =
    style === 'gasing_bbl_dl'
      ? buildDefaultObservasiFormatif(sanitizedRaw?.observasiFormatif, meta.topic)
      : undefined;

  const doc: StructuredRppDocument = {
    judulRpp: String(sanitizedRaw?.judulRpp || `Perencanaan Pembelajaran Mendalam: ${meta.topic}`),
    format: meta.format,
    pedagogicalStyle: style,
    identitas: {
      satuanPendidikan: meta.schoolName,
      mataPelajaran: meta.subject,
      fase: meta.phase,
      kelas: meta.className,
      semester: meta.semester,
      tahunPelajaran: meta.academicYear,
      pertemuanKe: meta.pertemuan,
      alokasiWaktuLabel: `${meta.jpCount} JP × ${meta.jpMinutes} menit (${totalMenit} menit)`,
      totalMenit,
      jpCount: meta.jpCount,
      namaGuru: meta.teacherName,
      kepalaSekolah: meta.principalName,
      modelPembelajaranLabel:
        style === 'gasing_bbl_dl'
          ? `GASING × BBL × Deep Learning • ${modelMeta.label}`
          : modelMeta.label,
    },
    identifikasi: {
      kesiapanMurid: String(
        sanitizedRaw?.identifikasi?.kesiapanMurid ||
          'Peserta didik memiliki variasi pengetahuan awal terkait konsep prasyarat materi.'
      ),
      asesmenAwal: String(
        sanitizedRaw?.identifikasi?.asesmenAwal ||
          'Cek titik kritis lisan/tertulis singkat 5 menit untuk memetakan kesiapan prasyarat peserta didik tanpa tekanan nilai.'
      ),
      tindakLanjutSiap: String(
        sanitizedRaw?.identifikasi?.tindakLanjutSiap ||
          'Jika lebih dari 60% peserta didik menunjukkan kesiapan awal, pembelajaran langsung dilanjutkan ke tahap eksplorasi konkret.'
      ),
      tindakLanjutBelumSiap: String(
        sanitizedRaw?.identifikasi?.tindakLanjutBelumSiap ||
          'Jika 60% atau kurang peserta didik belum siap, guru memberikan intervensi langkah mikro 3–5 menit (DIFF_SUPPORT) sebelum masuk eksplorasi inti.'
      ),
      karakteristikMateri: String(
        sanitizedRaw?.identifikasi?.karakteristikMateri ||
          'Memuat pengetahuan esensial, aplikatif pada konteks keseharian, serta penguatan nilai dan karakter.'
      ),
      dimensiProfilLulusan: finalDpl,
    },
    desainPembelajaran: {
      capaianPembelajaran: meta.verbatimCpText,
      tujuanPembelajaran: tps,
      pemahamanBermakna: String(
        sanitizedRaw?.desainPembelajaran?.pemahamanBermakna ||
          `Penguasaan ${meta.topic} membekali peserta didik mengambil keputusan dan memecahkan persoalan nyata secara logis.`
      ),
      pertanyaanPemantik: Array.isArray(sanitizedRaw?.desainPembelajaran?.pertanyaanPemantik)
        ? sanitizedRaw.desainPembelajaran.pertanyaanPemantik.map(String).filter(Boolean)
        : [`Mengapa pemahaman tentang ${meta.topic} penting dalam kehidupan sehari-hari kita?`],
      praktikPedagogis: String(
        sanitizedRaw?.desainPembelajaran?.praktikPedagogis ||
          (style === 'gasing_bbl_dl'
            ? `Integrasi GASING × BBL × Deep Learning melalui model ${modelMeta.label} dengan alur STAGE_1_GATE hingga STAGE_5_TRANSFER.`
            : modelMeta.label)
      ),
      kemitraanPembelajaran: String(
        sanitizedRaw?.desainPembelajaran?.kemitraanPembelajaran ||
          'Kolaborasi antarpeserta didik dalam kelompok heterogen, tutor sebaya (Konsultan Kelompok), dan keterlibatan orang tua untuk refleksi belajar di rumah.'
      ),
      lingkunganPembelajaran: String(
        sanitizedRaw?.desainPembelajaran?.lingkunganPembelajaran ||
          'Iklim kelas aman secara psikologis (BBL), inklusif, saling memuliakan, serta memberi ruang peserta didik bertanya dan berargumen tanpa takut salah.'
      ),
      pemanfaatanDigital: String(
        sanitizedRaw?.desainPembelajaran?.pemanfaatanDigital ||
          (meta.classroomMode === 'offline_papan'
            ? 'Opsional sebagai bahan bacaan atau pengayaan mandiri melalui Buku Digital EduOS di luar jam tatap muka.'
            : 'Pemanfaatan media visual, simulasi interaktif, dan Buku Digital EduOS selama pembelajaran.')
      ),
    },
    pengalamanBelajar,
    diferensiasi: {
      perluBimbingan: String(
        sanitizedRaw?.diferensiasi?.perluBimbingan ||
          'DIFF_SUPPORT (GASING Micro-Steps + BBL): Intervensi 3–5 menit dengan memecah soal menjadi langkah mikro, analogi lebih sederhana, atau tutor sebaya; tersinkron dengan Kotak Bantuan (Hint Box) pada LKPD.'
      ),
      cukup: String(
        sanitizedRaw?.diferensiasi?.cukup ||
          'Mengikuti alur inti STAGE_1 hingga STAGE_5 secara berkelompok dengan umpan balik formatif langsung dari guru.'
      ),
      mahir: String(
        sanitizedRaw?.diferensiasi?.mahir ||
          'DIFF_ENRICHMENT: Tidak diberi soal rutin tambahan berangka besar; diberi peran Konsultan Kelompok atau membuat soal balik (reverse problem) yang tersinkron dengan Tantangan Level Bos di akhir STAGE_5 LKPD.'
      ),
    },
    observasiFormatif,
    asesmen: {
      assessmentAsLearning: String(
        sanitizedRaw?.asesmen?.assessmentAsLearning ||
          'Cek Mandiri (self-assessment) pada akhir STAGE_3 atau STAGE_4 serta refleksi 1 kalimat di STAGE_5 (DL: Mindful).'
      ),
      assessmentForLearning: String(
        sanitizedRaw?.asesmen?.assessmentForLearning ||
          'Observasi formatif non-grading (Belum Muncul | Mulai Muncul | Konsisten) pada STAGE_1 s.d. STAGE_4 untuk umpan balik waktu nyata (BBL_02).'
      ),
      assessmentOfLearning: String(
        sanitizedRaw?.asesmen?.assessmentOfLearning ||
          `Penilaian sumatif autentik Misi Dunia Nyata pada STAGE_5_TRANSFER menggunakan Rubrik Analitik 4 Level (batas tuntas: kriteria 3 - Baik / KKTP ${meta.kktp}).`
      ),
      contohSoalAtauTugas: Array.isArray(sanitizedRaw?.asesmen?.contohSoalAtauTugas)
        ? sanitizedRaw.asesmen.contohSoalAtauTugas.map(String).filter(Boolean)
        : [`Analisislah satu permasalahan nyata terkait ${meta.topic}, jelaskan langkah penyelesaiannya, lalu tuliskan refleksi 1 kalimat.`],
      rubrikKktp,
    },
    remedialPengayaan: {
      remedial: String(
        sanitizedRaw?.remedialPengayaan?.remedial ||
          'Bimbingan ulang langkah mikro (DIFF_SUPPORT) menggunakan contoh konkret dan Kotak Bantuan bagi peserta didik di bawah kriteria Baik/Cakap.'
      ),
      pengayaan: String(
        sanitizedRaw?.remedialPengayaan?.pengayaan ||
          'Eksplorasi Tantangan Level Bos lintas konteks atau perancangan soal balik (reverse problem) bagi peserta didik pada kriteria Sangat Baik/Mahir.'
      ),
    },
    referensiRegulasi: [
      ...(style === 'gasing_bbl_dl'
        ? ['Standar Pedagogi Sekolah: GASING × Brain-Based Learning (BBL) × Deep Learning (Sync ID STAGE_1–STAGE_5)']
        : []),
      'Permendikdasmen No. 10 & No. 13 Tahun 2025 (8 Dimensi Profil Lulusan & Pembelajaran Mendalam)',
      'Keputusan Kepala BSKAP No. 046/H/KR/2025 (Capaian Pembelajaran Resmi)',
      'Panduan Pembelajaran dan Asesmen (PPA) BSKAP Edisi Revisi Ke-3, Juli 2025',
    ],
  };

  // Run deterministic post-sanitization & automated validation checklist
  const cleanDoc = deepSanitizeScienceObject(doc);
  const formulaIssues = auditDocumentFormulas(cleanDoc);
  const totalStageMinutes = cleanDoc.pengalamanBelajar.reduce((s, st) => s + st.durasiMenit, 0);
  const hasAll5SyncIds = CANONICAL_SYNC_STAGES.every((c, idx) => cleanDoc.pengalamanBelajar[idx]?.syncId === c.syncId);

  cleanDoc.validationChecklist = [
    {
      label: 'Semua 5 Sync ID (STAGE_1_GATE s.d. STAGE_5_TRANSFER) lengkap dan siap sinkron ke LKPD',
      passed: hasAll5SyncIds,
    },
    {
      label: `Total alokasi waktu tepat ${totalMenit} menit (${meta.jpCount} JP)`,
      passed: totalStageMinutes === totalMenit,
      note: `Aktual: ${totalStageMinutes} menit`,
    },
    {
      label: 'Asesmen STAGE_1–STAGE_4 formatif non-grading & Rubrik Sumatif 4 level khusus STAGE_5',
      passed:
        style !== 'gasing_bbl_dl' ||
        (Array.isArray(cleanDoc.observasiFormatif) &&
          cleanDoc.observasiFormatif.length === 4 &&
          cleanDoc.asesmen.rubrikKktp.length >= 3),
    },
    {
      label: 'Diferensiasi DIFF_SUPPORT & DIFF_ENRICHMENT terdefinisi jelas',
      passed: Boolean(cleanDoc.diferensiasi.perluBimbingan && cleanDoc.diferensiasi.mahir),
    },
    {
      label: 'Audit teks persamaan Matematika/Fisika/Kimia/Biologi bersih tanpa karakter rusak',
      passed: formulaIssues.length === 0,
      note: formulaIssues.length > 0 ? formulaIssues[0] : 'Bebas galat notasi',
    },
  ];

  return cleanDoc;
}
