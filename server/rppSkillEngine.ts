import {
  EIGHT_GRADUATE_PROFILE_DIMENSIONS,
  SOLO_TAXONOMY_LEVELS,
  KKTP_RUBRIC_CRITERIA,
} from './curriculumKnowledgeBase';

/**
 * EduOS RPP Specialist Skill Engine
 *
 * Strictly grounded in:
 * - Panduan Pembelajaran dan Asesmen (PPA) BSKAP Edisi Revisi Ke-3, Juli 2025 (4 Blok RPM, Backward Design, SOLO, Rubrik KKTP 4 Skala)
 * - Permendikdasmen No. 10 & No. 13 Tahun 2025 (8 Dimensi Profil Lulusan & Deep Learning)
 * - Keputusan Kepala BSKAP No. 046/H/KR/2025 (Selective Verbatim CP per mapel & fase)
 */

export type RppFormatMode = 'rpm_deep_learning' | 'rpp_ringkas';
export type PedagogicalModelId = 'pbl' | 'pjbl' | 'discovery' | 'praktikum' | 'kolaboratif';
export type ClassroomFacilityMode = 'offline_papan' | 'proyektor_digital' | 'lab_praktik';
export type DifferentiationMode = 'heterogen_3_level' | 'reguler';

export interface RppStageItem {
  tahap: 'Pendahuluan' | 'Memahami' | 'Mengaplikasi' | 'Merefleksi' | 'Penutup';
  prinsip: string[];
  levelSolo: string;
  durasiMenit: number;
  aktivitasGuru: string[];
  aktivitasMurid: string[];
}

export interface RppKktpRow {
  aspek: string;
  baruMemulai: string;
  berkembang: string;
  cakap: string;
  mahir: string;
}

export interface StructuredRppDocument {
  judulRpp: string;
  format: RppFormatMode;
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
  referensiRegulasi: string[];
}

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

const SCIENCE_SUBJECT_REGEX = /(matematika|mtk|fisika|kimia|ipa|kalkulus|statistika)/i;

export function isScienceFormulaSubject(subject: string): boolean {
  return SCIENCE_SUBJECT_REGEX.test(String(subject || ''));
}

/**
 * Deterministic Minute-Budget Validator:
 * Guarantees all 5 stages exist in canonical order and sum EXACTLY to `targetMinutes`.
 */
export function normalizeRppTimeline(
  rawStages: any[],
  targetMinutes: number
): RppStageItem[] {
  const safeTarget = Math.max(30, Math.round(Number(targetMinutes) || 90));
  const canonical: Array<{
    tahap: RppStageItem['tahap'];
    defaultRatio: number;
    defaultPrinsip: string[];
    defaultSolo: string;
  }> = [
    { tahap: 'Pendahuluan', defaultRatio: 0.12, defaultPrinsip: ['Berkesadaran', 'Menggembirakan'], defaultSolo: 'Unistruktural' },
    { tahap: 'Memahami', defaultRatio: 0.28, defaultPrinsip: ['Berkesadaran', 'Bermakna'], defaultSolo: 'Multistruktural' },
    { tahap: 'Mengaplikasi', defaultRatio: 0.35, defaultPrinsip: ['Bermakna', 'Menggembirakan'], defaultSolo: 'Relasional' },
    { tahap: 'Merefleksi', defaultRatio: 0.15, defaultPrinsip: ['Berkesadaran', 'Bermakna'], defaultSolo: 'Abstrak yang Diperluas' },
    { tahap: 'Penutup', defaultRatio: 0.10, defaultPrinsip: ['Berkesadaran'], defaultSolo: '-' },
  ];

  const byStage = new Map<string, any>();
  if (Array.isArray(rawStages)) {
    for (const st of rawStages) {
      const key = String(st?.tahap || '').trim().toLowerCase();
      if (key.includes('pendahuluan') || key.includes('awal')) byStage.set('Pendahuluan', st);
      else if (key.includes('memahami')) byStage.set('Memahami', st);
      else if (key.includes('mengaplikasi') || key.includes('aplikasi')) byStage.set('Mengaplikasi', st);
      else if (key.includes('merefleksi') || key.includes('refleksi')) byStage.set('Merefleksi', st);
      else if (key.includes('penutup') || key.includes('akhir')) byStage.set('Penutup', st);
    }
  }

  const normalized: RppStageItem[] = canonical.map((c) => {
    const src = byStage.get(c.tahap);
    const rawMin = Number(src?.durasiMenit || 0);
    const prinsipArr = Array.isArray(src?.prinsip)
      ? src.prinsip.map(String).filter(Boolean)
      : c.defaultPrinsip;
    const guruArr = Array.isArray(src?.aktivitasGuru)
      ? src.aktivitasGuru.map(String).filter(Boolean)
      : src?.aktivitasGuru
        ? [String(src.aktivitasGuru)]
        : ['Memfasilitasi kegiatan belajar sesuai tahap ini secara aktif dan terarah.'];
    const muridArr = Array.isArray(src?.aktivitasMurid)
      ? src.aktivitasMurid.map(String).filter(Boolean)
      : src?.aktivitasMurid
        ? [String(src.aktivitasMurid)]
        : ['Berpartisipasi aktif mengeksplorasi, berdiskusi, dan menyampaikan hasil pemikiran.'];

    return {
      tahap: c.tahap,
      prinsip: prinsipArr.length > 0 ? prinsipArr : c.defaultPrinsip,
      levelSolo: String(src?.levelSolo || c.defaultSolo),
      durasiMenit:
        Number.isFinite(rawMin) && rawMin >= 5
          ? Math.round(rawMin)
          : Math.max(5, Math.round(safeTarget * c.defaultRatio)),
      aktivitasGuru: guruArr,
      aktivitasMurid: muridArr,
    };
  });

  // Scale proportionally if sum != targetMinutes, then absorb rounding delta on Mengaplikasi
  const currentSum = normalized.reduce((acc, s) => acc + s.durasiMenit, 0);
  if (currentSum !== safeTarget && currentSum > 0) {
    const scaled = normalized.map((s) => ({
      ...s,
      durasiMenit: Math.max(5, Math.round((s.durasiMenit / currentSum) * safeTarget)),
    }));
    const newSum = scaled.reduce((acc, s) => acc + s.durasiMenit, 0);
    const diff = safeTarget - newSum;
    // Apply rounding diff to Mengaplikasi (index 2), falling back to Memahami (index 1)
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
  const modelMeta = PEDAGOGICAL_MODEL_SKILLS[input.pedagogicalModel] || PEDAGOGICAL_MODEL_SKILLS.pbl;
  const facilityGuide = CLASSROOM_FACILITY_GUIDES[input.classroomMode] || CLASSROOM_FACILITY_GUIDES.proyektor_digital;
  const isScience = isScienceFormulaSubject(input.subject);

  const soloRef = SOLO_TAXONOMY_LEVELS.slice(1)
    .map((s) => `- ${s.level}: ${s.summary} (KKO: ${s.verbs.join(', ')})`)
    .join('\n');

  const formatGuide =
    input.format === 'rpp_ringkas'
      ? 'Gaya Dokumen: RPP RINGKAS (1–2 halaman cetak) — padat, operasional, langsung pada inti kegiatan dan rubrik penilaian tanpa kalimat bertele-tele.'
      : 'Gaya Dokumen: PERENCANAAN PEMBELAJARAN MENDALAM (RPM / MODUL AJAR LENGKAP) — detail, komprehensif, siap supervisi pengawas & kepala sekolah.';

  const scienceFormulaInstruction = isScience
    ? '\nATURAN NOTASI SAINS: Karena ini mata pelajaran eksakta, tuliskan rumus Matematika/Fisika dengan format LaTeX inline `$...$` (mis. `$F = m \\cdot a$`, `$\\dfrac{-b \\pm \\sqrt{b^2-4ac}}{2a}$`) dan reaksi Kimia dengan `\\ce{...}` (mis. `\\ce{2H2 + O2 -> 2H2O}`) agar otomatis ter-render rapi di sistem.'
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
- ${formatGuide}
- Model Pembelajaran: ${modelMeta.label}. ${modelMeta.syntaxGuide}
- Kondisi Sarana Kelas: ${facilityGuide}
- Diferensiasi: ${
    input.differentiationMode === 'heterogen_3_level'
      ? 'Wajib susun strategi diferensiasi konkret untuk 3 tingkat kesiapan murid (Perlu Bimbingan, Cukup, Mahir).'
      : 'Susun pendampingan reguler yang tetap adaptif pada murid yang membutuhkan bantuan maupun pengayaan.'
  }
- Prinsip Backward Design (PPA hal. 32–33): Pastikan Tujuan Pembelajaran, Bukti Asesmen (Rubrik KKTP 4 skala: ${KKTP_RUBRIC_CRITERIA.join(', ')}), dan Aktivitas Belajar saling selaras 100%.
- Dimensi Profil Lulusan (pilih 2–4 paling relevan PERSIS dari daftar 8 resmi): ${EIGHT_GRADUATE_PROFILE_DIMENSIONS.join('; ')}.${scienceFormulaInstruction}

KEMBALIKAN JSON MURNI (tanpa markdown codefence) dengan skema PERSIS berikut:
{
  "judulRpp": "Judul spesifik & profesional",
  "identifikasi": {
    "kesiapanMurid": "Pemetaan kesiapan kognitif/prasyarat murid",
    "asesmenAwal": "Strategi & 2 pertanyaan/aktivitas asesmen diagnostik awal",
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
    "kemitraanPembelajaran": "Kolaborasi lintas mapel/teman sebaya/orang tua/komunitas (kontekstual)",
    "lingkunganPembelajaran": "Budaya belajar aman, inklusif, saling memuliakan + setting ruang fisik/virtual",
    "pemanfaatanDigital": "Pemanfaatan media/teknologi digital yang realistis sesuai sarana kelas"
  },
  "pengalamanBelajar": [
    {
      "tahap": "Pendahuluan",
      "prinsip": ["Berkesadaran", "Menggembirakan"],
      "levelSolo": "Unistruktural",
      "durasiMenit": 10,
      "aktivitasGuru": ["..."],
      "aktivitasMurid": ["..."]
    },
    {
      "tahap": "Memahami",
      "prinsip": ["Berkesadaran", "Bermakna"],
      "levelSolo": "Multistruktural",
      "durasiMenit": 25,
      "aktivitasGuru": ["..."],
      "aktivitasMurid": ["..."]
    },
    {
      "tahap": "Mengaplikasi",
      "prinsip": ["Bermakna", "Menggembirakan"],
      "levelSolo": "Relasional",
      "durasiMenit": 35,
      "aktivitasGuru": ["..."],
      "aktivitasMurid": ["..."]
    },
    {
      "tahap": "Merefleksi",
      "prinsip": ["Berkesadaran", "Bermakna"],
      "levelSolo": "Abstrak yang Diperluas",
      "durasiMenit": 12,
      "aktivitasGuru": ["..."],
      "aktivitasMurid": ["..."]
    },
    {
      "tahap": "Penutup",
      "prinsip": ["Berkesadaran"],
      "levelSolo": "-",
      "durasiMenit": 8,
      "aktivitasGuru": ["..."],
      "aktivitasMurid": ["..."]
    }
  ],
  "diferensiasi": {
    "perluBimbingan": "Scaffolding konkret untuk murid perlu bimbingan",
    "cukup": "Aktivitas inti standar untuk murid kesiapan cukup",
    "mahir": "Tantangan perluasan/abstrak untuk murid mahir"
  },
  "asesmen": {
    "assessmentAsLearning": "Strategi penilaian diri & penilaian sejawat (refleksi metakognitif)",
    "assessmentForLearning": "Strategi observasi proses & umpan balik cepat selama kelas",
    "assessmentOfLearning": "Bentuk asesmen sumatif autentik untuk membuktikan ketercapaian TP",
    "contohSoalAtauTugas": ["Butir 1 (kontekstual)", "Butir 2 (HOTS/Relasional)", "Butir 3 (Reflektif/Transfer)"],
    "rubrikKktp": [
      {
        "aspek": "Aspek kompetensi 1 sesuai TP",
        "baruMemulai": "Deskripsi capaian Baru Memulai (Unistruktural)",
        "berkembang": "Deskripsi capaian Berkembang (Multistruktural)",
        "cakap": "Deskripsi capaian Cakap (Relasional — Tuntas KKTP)",
        "mahir": "Deskripsi capaian Mahir (Abstrak yang Diperluas)"
      },
      {
        "aspek": "Aspek kompetensi 2 (penerapan/komunikasi/praktik)",
        "baruMemulai": "...",
        "berkembang": "...",
        "cakap": "...",
        "mahir": "..."
      }
    ]
  },
  "remedialPengayaan": {
    "remedial": "Langkah bimbingan ulang bagi murid di bawah kriteria Cakap",
    "pengayaan": "Tantangan proyek/kasus lanjutan bagi murid kriteria Mahir"
  }
}
PENTING: Total semua "durasiMenit" pada "pengalamanBelajar" HARUS tepat berjumlah ${totalMinutes} menit.`;
}

export function validateAndNormalizeStructuredRpp(
  rawJson: any,
  meta: BuildRppPromptInput
): StructuredRppDocument {
  const totalMenit = meta.jpCount * meta.jpMinutes;
  const modelMeta = PEDAGOGICAL_MODEL_SKILLS[meta.pedagogicalModel] || PEDAGOGICAL_MODEL_SKILLS.pbl;

  // Enforce official 8 DPL subset
  const rawDpl = Array.isArray(rawJson?.identifikasi?.dimensiProfilLulusan)
    ? rawJson.identifikasi.dimensiProfilLulusan.map(String)
    : [];
  const validDpl = rawDpl
    .map((d: string) =>
      EIGHT_GRADUATE_PROFILE_DIMENSIONS.find(
        (official) => official.toLowerCase() === d.toLowerCase().trim() || official.toLowerCase().includes(d.toLowerCase().trim())
      )
    )
    .filter(Boolean) as string[];
  const finalDpl =
    validDpl.length > 0
      ? Array.from(new Set(validDpl)).slice(0, 4)
      : ['Penalaran Kritis', 'Kolaborasi', 'Kemandirian'];

  const rawRubrik = Array.isArray(rawJson?.asesmen?.rubrikKktp) ? rawJson.asesmen.rubrikKktp : [];
  const rubrikKktp: RppKktpRow[] =
    rawRubrik.length > 0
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
            cakap: 'Menganalisis hubungan antar konsep dan menerapkannya pada kasus nyata secara tepat (Tuntas).',
            mahir: 'Mengevaluasi solusi secara kritis dan merancang penerapan inovatif pada konteks baru.',
          },
        ];

  const tps = Array.isArray(rawJson?.desainPembelajaran?.tujuanPembelajaran)
    ? rawJson.desainPembelajaran.tujuanPembelajaran.map(String).filter(Boolean)
    : meta.selectedTp
      ? [meta.selectedTp]
      : [`Murid mampu memahami, menerapkan, dan merefleksikan konsep ${meta.topic} secara kontekstual.`];

  return {
    judulRpp: String(rawJson?.judulRpp || `Perencanaan Pembelajaran Mendalam: ${meta.topic}`),
    format: meta.format,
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
      modelPembelajaranLabel: modelMeta.label,
    },
    identifikasi: {
      kesiapanMurid: String(
        rawJson?.identifikasi?.kesiapanMurid ||
          'Murid memiliki variasi pengetahuan awal terkait konsep prasyarat materi.'
      ),
      asesmenAwal: String(
        rawJson?.identifikasi?.asesmenAwal ||
          'Pertanyaan pemantik lisan/tertulis singkat 5 menit untuk memetakan pemahaman prasyarat murid.'
      ),
      tindakLanjutSiap: String(
        rawJson?.identifikasi?.tindakLanjutSiap ||
          'Jika >60% murid menunjukkan kesiapan awal, pembelajaran langsung dilanjutkan ke eksplorasi inti.'
      ),
      tindakLanjutBelumSiap: String(
        rawJson?.identifikasi?.tindakLanjutBelumSiap ||
          'Jika <=60% murid belum siap, guru memberikan penguatan konsep prasyarat singkat sebelum kerja kelompok.'
      ),
      karakteristikMateri: String(
        rawJson?.identifikasi?.karakteristikMateri ||
          'Memuat pengetahuan esensial, aplikatif pada konteks keseharian, serta penguatan nilai karakter.'
      ),
      dimensiProfilLulusan: finalDpl,
    },
    desainPembelajaran: {
      capaianPembelajaran: meta.verbatimCpText,
      tujuanPembelajaran: tps,
      pemahamanBermakna: String(
        rawJson?.desainPembelajaran?.pemahamanBermakna ||
          `Penguasaan ${meta.topic} membekali murid mengambil keputusan dan memecahkan persoalan nyata secara logis.`
      ),
      pertanyaanPemantik: Array.isArray(rawJson?.desainPembelajaran?.pertanyaanPemantik)
        ? rawJson.desainPembelajaran.pertanyaanPemantik.map(String).filter(Boolean)
        : [`Mengapa pemahaman tentang ${meta.topic} penting dalam kehidupan sehari-hari kita?`],
      praktikPedagogis: String(rawJson?.desainPembelajaran?.praktikPedagogis || modelMeta.label),
      kemitraanPembelajaran: String(
        rawJson?.desainPembelajaran?.kemitraanPembelajaran ||
          'Kolaborasi antarmurid dalam kelompok heterogen dan keterlibatan orang tua untuk refleksi belajar di rumah.'
      ),
      lingkunganPembelajaran: String(
        rawJson?.desainPembelajaran?.lingkunganPembelajaran ||
          'Iklim kelas aman, inklusif, saling memuliakan, memberi ruang murid bertanya dan menyampaikan argumen.'
      ),
      pemanfaatanDigital: String(
        rawJson?.desainPembelajaran?.pemanfaatanDigital ||
          (meta.classroomMode === 'offline_papan'
            ? 'Opsional sebagai bahan bacaan/pengayaan mandiri melalui Buku Digital EduOS di luar jam tatap muka.'
            : 'Pemanfaatan media visual, simulasi interaktif, dan Buku Digital EduOS selama pembelajaran.')
      ),
    },
    pengalamanBelajar: normalizeRppTimeline(rawJson?.pengalamanBelajar, totalMenit),
    diferensiasi: {
      perluBimbingan: String(
        rawJson?.diferensiasi?.perluBimbingan ||
          'Diberikan lembar panduan bertahap (scaffolding), contoh soal terstruktur, dan pendampingan langsung guru.'
      ),
      cukup: String(
        rawJson?.diferensiasi?.cukup ||
          'Mengerjakan tugas inti analisis kasus secara berkelompok dengan panduan rubrik.'
      ),
      mahir: String(
        rawJson?.diferensiasi?.mahir ||
          'Diberikan tantangan kasus lintas konteks (level Abstrak yang Diperluas) serta peran tutor sebaya.'
      ),
    },
    asesmen: {
      assessmentAsLearning: String(
        rawJson?.asesmen?.assessmentAsLearning ||
          'Lembar refleksi diri singkat dan umpan balik sejawat saat presentasi kelompok.'
      ),
      assessmentForLearning: String(
        rawJson?.asesmen?.assessmentForLearning ||
          'Observasi proses diskusi, pemeriksaan pemahaman berkala, dan umpan balik konstruktif langsung di kelas.'
      ),
      assessmentOfLearning: String(
        rawJson?.asesmen?.assessmentOfLearning ||
          `Tugas/tes autentik pemecahan masalah berbasis rubrik KKTP (batas tuntas: kriteria Cakap / skor acuan ${meta.kktp}).`
      ),
      contohSoalAtauTugas: Array.isArray(rawJson?.asesmen?.contohSoalAtauTugas)
        ? rawJson.asesmen.contohSoalAtauTugas.map(String).filter(Boolean)
        : [`Analisislah satu permasalahan nyata terkait ${meta.topic} dan jelaskan langkah penyelesaiannya.`],
      rubrikKktp,
    },
    remedialPengayaan: {
      remedial: String(
        rawJson?.remedialPengayaan?.remedial ||
          'Bimbingan ulang konsep inti secara terbimbing dan latihan terstruktur bagi murid pada kriteria Baru Memulai/Berkembang.'
      ),
      pengayaan: String(
        rawJson?.remedialPengayaan?.pengayaan ||
          'Eksplorasi kasus lanjutan atau proyek mini aplikatif bagi murid yang telah mencapai kriteria Mahir.'
      ),
    },
    referensiRegulasi: [
      'Permendikdasmen No. 10 & No. 13 Tahun 2025 (8 Dimensi Profil Lulusan & Pembelajaran Mendalam)',
      'Keputusan Kepala BSKAP No. 046/H/KR/2025 (Capaian Pembelajaran Resmi)',
      'Panduan Pembelajaran dan Asesmen (PPA) BSKAP Edisi Revisi Ke-3, Juli 2025',
    ],
  };
}
