/**
 * EduOS Official PPA 2025 + Subject Discipline + STEM Formatting v2.0-mipa Rule Base
 *
 * Primary authoritative sources:
 * 1. Panduan Pembelajaran dan Asesmen (PPA) BSKAP Kemendikdasmen Edisi Revisi Tahun 2025 (159 hlm.)
 *    - Hal. 6–7  : 3 Prinsip Pembelajaran Mendalam (Berkesadaran, Bermakna, Menggembirakan) & indikator konkret
 *    - Hal. 9, 28, 31: 3 Lapisan Pengetahuan pada Memahami (Esensial, Aplikatif, Nilai & Karakter)
 *    - Hal. 11, 29, 30, 37, 115: 8 Model & Pendekatan Praktik Pedagogis resmi + Lintas Disiplin Ilmu
 *    - Hal. 12–14: 3 Prinsip Asesmen (Berkeadilan, Objektif, Edukatif)
 *    - Hal. 29, 31: Pengalaman Belajar Merefleksi (regulasi diri, metakognisi, transfer — bukan sekadar mengulang materi)
 *    - Hal. 32–33: Backward Design (Wiggins & Tighe, 2005)
 *    - Hal. 36–40: Pemisahan Formatif (non-high-stakes, Assessment as/for Learning) vs Sumatif (Autentik & Holistik)
 * 2. Pedagogy Rule Engine v1.2-complete (Standar Sekolah GASING × BBL × Deep Learning, Bagian A–E)
 * 3. STEM Formatting Rules v2.0-mipa (Matematika, Fisika, Kimia Segitiga Johnstone, Biologi Struktur-Fungsi, [VISUAL_SPEC])
 */

export type PedagogicalModelId =
  | 'pbl'
  | 'pjbl'
  | 'discovery'
  | 'praktikum'
  | 'kolaboratif'
  | 'ctl_stem'
  | 'game_based'
  | 'genre_based';

export type SubjectDisciplineId =
  | 'matematika'
  | 'fisika'
  | 'kimia'
  | 'biologi'
  | 'bahasa'
  | 'seni_prakarya'
  | 'pjok'
  | 'agama_pancasila'
  | 'informatika'
  | 'ips_humaniora';

export interface PedagogicalModelSpec {
  id: PedagogicalModelId;
  label: string;
  ppaReference: string;
  bestFor: string;
  syntaxGuide: string;
  stageMappingRpp: {
    bagianA: string;
    bagianB: string;
    bagianC: string;
    bagianD: string;
    bagianE: string;
  };
  stageMappingLkpd: {
    bagianA: string;
    bagianB: string;
    bagianC: string;
    bagianD: string;
    bagianE: string;
  };
}

/**
 * 8 Official Pedagogical Models explicitly referenced in PPA BSKAP Revisi 2025
 * (Hal. 11, 29, 30, 37, & Lampiran 9 Hal. 115), mapped 1-to-1 onto Bagian A–E.
 */
export const PPA2025_PEDAGOGICAL_MODELS: Record<PedagogicalModelId, PedagogicalModelSpec> = {
  pbl: {
    id: 'pbl',
    label: 'Problem-Based Learning (PBL)',
    ppaReference: 'PPA 2025 Hal. 11, 29, 30',
    bestFor: 'Pemecahan masalah kontekstual nyata, studi kasus analitis, penalaran kritis.',
    syntaxGuide:
      'Sintaks PBL terintegrasi Pembelajaran Mendalam (PPA 2025 Hal. 29–30): (1) Orientasi masalah autentik nyata, (2) Mengorganisasi penyelidikan kelompok, (3) Penyelidikan terbimbing & konstruksi konsep, (4) Pengembangan & penyajian solusi berbasis bukti, (5) Analisis dan evaluasi metakognitif proses pemecahan masalah.',
    stageMappingRpp: {
      bagianA: 'Orientasi masalah pemantik singkat dari isu nyata terdekat + cek prasyarat 2–3 pertanyaan lisan non-grading.',
      bagianB: 'Mengorganisasi kelompok untuk membedah data/fakta masalah nyata tanpa membocorkan rumus/teori formal.',
      bagianC: 'Membimbing penyelidikan data agar peserta didik merumuskan konsep/model/rumus pemecahan masalah.',
      bagianD: 'Uji intuisi cepat (5 butir lisan) untuk mengecek ketajaman logika sebelum merampungkan solusi.',
      bagianE: 'Pengembangan & penyajian solusi Misi Dunia Nyata lintas konteks + evaluasi proses pemecahan masalah & refleksi 1 kalimat.',
    },
    stageMappingLkpd: {
      bagianA: 'Pemanasan Cepat: identifikasi 1–3 fakta prasyarat dari skenario masalah awal.',
      bagianB: 'Eksplorasi Konkret: tabel identifikasi masalah ("Apa yang diketahui? Apa yang perlu dicari? Pola apa yang muncul?").',
      bagianC: 'Temukan Polanya: kalimat rumpang perumusan konsep/strategi penyelesaian dari penyelidikan Bagian B.',
      bagianD: 'Tantangan 60 Detik: 3–5 cek cepat keputusan/estimasi solusi tanpa coretan panjang.',
      bagianE: 'Misi Dunia Nyata: studi kasus terbuka berstruktur (analisis masalah → solusi → alasan berbasis bukti → Refleksi 1 Kalimat).',
    },
  },

  pjbl: {
    id: 'pjbl',
    label: 'Project-Based Learning (PjBL)',
    ppaReference: 'PPA 2025 Hal. 11, 30, Lampiran 9 Hal. 115',
    bestFor: 'Produk nyata, karya kreatif, rekayasa purwarupa, kolaborasi lintas disiplin.',
    syntaxGuide:
      'Sintaks PjBL (PPA 2025 Hal. 11, 30 & Lampiran 9 Hal. 115): (1) Pertanyaan mendasar pemantik proyek, (2) Eksplorasi contoh karya & desain perencanaan proyek, (3) Penguasaan prinsip/konsep penopang produk, (4) Monitoring kelayakan & uji cepat rancangan, (5) Penyajian/pengujian produk nyata & evaluasi pengalaman belajar.',
    stageMappingRpp: {
      bagianA: 'Pertanyaan mendasar pemantik proyek nyata + cek kesiapan prasyarat alat/konsep awal (non-grading).',
      bagianB: 'Eksplorasi produk/purwarupa konkret + diskusi desain perencanaan proyek dan pembagian peran kelompok.',
      bagianC: 'Abstraksi prinsip ilmiah/teknis/konseptual yang wajib dipenuhi agar produk bekerja akurat (rumus/kaidah muncul di sini).',
      bagianD: 'Cek cepat kelayakan rancangan & estimasi spesifikasi (5 pertanyaan cepat lisan tanpa kalkulator/alat berat).',
      bagianE: 'Penyusunan/uji purwarupa atau proposal solusi proyek nyata + umpan balik sejawat + refleksi metakognitif 1 kalimat.',
    },
    stageMappingLkpd: {
      bagianA: 'Pemanasan Cepat: 2–3 cek pemahaman kebutuhan pengguna/tujuan proyek.',
      bagianB: 'Eksplorasi Konkret: kanvas/tabel observasi contoh karya & sketsa rancangan awal proyek.',
      bagianC: 'Temukan Polanya: kalimat rumpang merumuskan syarat/prinsip/rumus penopang kualitas produk.',
      bagianD: 'Tantangan 60 Detik: 3–5 cek cepat spesifikasi / kelayakan desain proyek.',
      bagianE: 'Misi Dunia Nyata: lembar perancangan & pengujian produk/karya autentik sesuai Kriteria Sukses + Refleksi 1 Kalimat.',
    },
  },

  discovery: {
    id: 'discovery',
    label: 'Discovery / Inquiry Learning',
    ppaReference: 'PPA 2025 Hal. 11, 29, Lampiran 9 Hal. 115',
    bestFor: 'Penemuan konsep/pola mandiri, penyelidikan fenomena ilmiah, verifikasi hipotesis.',
    syntaxGuide:
      'Sintaks Discovery / Inquiry Learning (PPA 2025 Hal. 11, 29 & Lampiran 9 Hal. 115): (1) Stimulasi fenomena & identifikasi pertanyaan, (2) Pengumpulan data & observasi terarah, (3) Pengolahan data & verifikasi pola menjadi konsep/generalisasi, (4) Penguatan intuisi pola cepat, (5) Transfer prinsip ke fenomena baru & refleksi regulasi diri.',
    stageMappingRpp: {
      bagianA: 'Stimulasi fenomena mengejutkan + perumusan pertanyaan awal & cek prasyarat (non-grading).',
      bagianB: 'Pengumpulan data/pengamatan fenomena konkret secara sistematis tanpa membocorkan definisi atau rumus.',
      bagianC: 'Pengolahan data, verifikasi dugaan, dan generalisasi konsep/rumus formal melalui pertanyaan penuntun.',
      bagianD: 'Latihan cepat uji pola / prediksi fenomena (5 butir lisan) untuk mengokohkan generalisasi.',
      bagianE: 'Transfer prinsip hasil penemuan ke fenomena dunia nyata baru + refleksi metakognitif 1 kalimat.',
    },
    stageMappingLkpd: {
      bagianA: 'Pemanasan Cepat: 2–3 pertanyaan rasa ingin tahu awal terhadap fenomena stimulasi.',
      bagianB: 'Eksplorasi Konkret: tabel pengumpulan data & kolom dugaan sementara (hipotesis/pola awal).',
      bagianC: 'Temukan Polanya: kalimat rumpang verifikasi & generalisasi hukum/konsep/rumus dari data Bagian B.',
      bagianD: 'Tantangan 60 Detik: 3–5 soal tebak pola/prediksi cepat hasil generalisasi.',
      bagianE: 'Misi Dunia Nyata: studi kasus fenomena baru yang menuntut penerapan prinsip hasil penemuan + Refleksi 1 Kalimat.',
    },
  },

  praktikum: {
    id: 'praktikum',
    label: 'Praktikum / Percobaan Ilmiah',
    ppaReference: 'PPA 2025 Hal. 37 (Percobaan, Diskusi Hasil & Umpan Balik)',
    bestFor: 'Eksperimen laboratorium/kelas, pengukuran variabel, analisis data & galat.',
    syntaxGuide:
      'Sintaks Praktikum / Percobaan Ilmiah (PPA 2025 Hal. 37): (1) Orientasi fenomena, keselamatan kerja (K3)/etika spesimen & cek prasyarat alat, (2) Perumusan hipotesis, variabel bebas/terikat/kontrol, & pelaksanaan percobaan, (3) Pengolahan data pengamatan menuju hukum/rumus/mekanisme, (4) Prediksi cepat perubahan variabel, (5) Analisis galat eksperimen, kesimpulan ilmiah & penerapan nyata.',
    stageMappingRpp: {
      bagianA: 'Orientasi fenomena percobaan, briefing keselamatan kerja (K3)/etika spesimen, dan cek prasyarat penggunaan alat ukur (non-grading).',
      bagianB: 'Menetapkan variabel & hipotesis sederhana, lalu melaksanakan percobaan/simulasi konkret dan mencatat data mentah (tanpa memberi rumus dulu).',
      bagianC: 'Memandu pengolahan data tabel percobaan menjadi hubungan matematis/konsep/mekanisme ilmiah formal.',
      bagianD: 'Drill prediksi cepat 5 skenario perubahan variabel percobaan secara lisan (mis. "Apa terjadi jika variabel X digandakan?").',
      bagianE: 'Diskusi hasil percobaan, analisis sumber galat (error analysis), penerapan pada kasus nyata, serta refleksi 1 kalimat.',
    },
    stageMappingLkpd: {
      bagianA: 'Pemanasan Cepat: cek pemahaman alat/bahan, keselamatan K3/etika, dan dugaan awal.',
      bagianB: 'Eksplorasi Konkret: daftar variabel (bebas, terikat, kontrol), prosedur ringkas, dan tabel data pengamatan percobaan.',
      bagianC: 'Temukan Polanya: pengolahan data & kalimat rumpang perumusan hukum/rumus/mekanisme dari data percobaan.',
      bagianD: 'Tantangan 60 Detik: 3–5 prediksi cepat perubahan variabel percobaan tanpa menghitung panjang.',
      bagianE: 'Misi Dunia Nyata: analisis galat eksperimen + studi kasus penerapan nyata + Refleksi 1 Kalimat.',
    },
  },

  kolaboratif: {
    id: 'kolaboratif',
    label: 'Pembelajaran Kolaboratif & Studi Kasus',
    ppaReference: 'PPA 2025 Hal. 11 & Hal. 12 (Kemitraan & Lingkungan Kolaboratif)',
    bestFor: 'Jigsaw, Think-Pair-Share, debat berbasis bukti, studi kasus sosial/keagamaan/etika.',
    syntaxGuide:
      'Sintaks Pembelajaran Kolaboratif (PPA 2025 Hal. 11–12): (1) Pemetaan pemahaman awal individu (Think), (2) Eksplorasi sumber/kasus berbeda dalam kelompok ahli/pasangan (Pair/Jigsaw), (3) Sintesis konsep kunci & kaidah bersama, (4) Cek cepat adu argumen/fakta antaranggota, (5) Keputusan kelompok atas kasus nyata, umpan balik sejawat (peer assessment), & refleksi.',
    stageMappingRpp: {
      bagianA: 'Aktivasi pendapat awal individu (Think) dengan 2–3 pertanyaan pancingan ringan tanpa skor rapor.',
      bagianB: 'Eksplorasi bacaan/kasus nyata berbeda dalam pasangan atau kelompok ahli (Pair/Jigsaw) untuk memetakan temuan konkret.',
      bagianC: 'Sintesis antarkelompok untuk merumuskan konsep inti, prinsip, atau argumen kunci secara formal.',
      bagianD: 'Kuis cepat klasifikasi fakta/argumen atau verifikasi konsep (5 butir lisan interaktif).',
      bagianE: 'Pengambilan keputusan berbasis bukti pada kasus dunia nyata + umpan balik sejawat (peer feedback) + refleksi 1 kalimat.',
    },
    stageMappingLkpd: {
      bagianA: 'Pemanasan Cepat: ruang catatan pendapat awal individu (Think) tanpa nilai.',
      bagianB: 'Eksplorasi Konkret: matriks perbandingan temuan kelompok/pasangan dari kasus nyata.',
      bagianC: 'Temukan Polanya: kalimat rumpang sintesis kesepakatan konsep kunci dari hasil diskusi.',
      bagianD: 'Tantangan 60 Detik: 3–5 identifikasi cepat pernyataan tepat/kurang tepat atau pasangan konsep.',
      bagianE: 'Misi Dunia Nyata: rekomendasi keputusan kasus autentik + kolom umpan balik sejawat singkat + Refleksi 1 Kalimat.',
    },
  },

  ctl_stem: {
    id: 'ctl_stem',
    label: 'Kontekstual (CTL) & Interdisipliner STEM',
    ppaReference: 'PPA 2025 Hal. 29–30 (Kontekstual & Interdisipliner / STEM)',
    bestFor: 'Integrasi lintas mata pelajaran, literasi finansial, isu lokal/lingkungan/teknologi.',
    syntaxGuide:
      'Sintaks Kontekstual & Interdisipliner STEM (PPA 2025 Hal. 29–30): (1) Mengaitkan topik dengan isu nyata personal/lokal/global, (2) Eksplorasi data nyata lintas disiplin ilmu, (3) Pemodelan konsep/rumus lintas konteks, (4) Estimasi cepat dampak di kehidupan sehari-hari, (5) Merancang solusi kontekstual terpadu & merefleksikan manfaatnya bagi kehidupan.',
    stageMappingRpp: {
      bagianA: 'Menampilkan isu lokal/aktual lintas disiplin + cek pengalaman awal peserta didik (non-grading).',
      bagianB: 'Eksplorasi data nyata di sekitar sekolah/masyarakat (finansial, energi, lingkungan, teknologi) untuk menemukan pola.',
      bagianC: 'Menghubungkan data lintas disiplin menjadi model/konsep/rumus formal yang terstruktur.',
      bagianD: 'Estimasi cepat 5 situasi keseharian (tanpa kalkulator) untuk melatih kepekaan kontekstual.',
      bagianE: 'Misi Dunia Nyata terintegrasi lintas mata pelajaran + refleksi kebermanfaatan hidup 1 kalimat.',
    },
    stageMappingLkpd: {
      bagianA: 'Pemanasan Cepat: 2–3 pertanyaan koneksi pengalaman sehari-hari terkait isu nyata.',
      bagianB: 'Eksplorasi Konkret: tabel pengamatan data kasus lokal/lintas bidang.',
      bagianC: 'Temukan Polanya: kalimat rumpang pemodelan konsep lintas konteks.',
      bagianD: 'Tantangan 60 Detik: 3–5 soal estimasi realistis dalam kehidupan sehari-hari.',
      bagianE: 'Misi Dunia Nyata: studi kasus interdisipliner (cantumkan kaitan mapel terkait) + Refleksi 1 Kalimat.',
    },
  },

  game_based: {
    id: 'game_based',
    label: 'Pembelajaran Berbasis Permainan (Game-Based)',
    ppaReference: 'PPA 2025 Hal. 11 & Hal. 7 (Prinsip Menggembirakan)',
    bestFor: 'Membangun motivasi intrinsik, simulasi aturan/strategi, penguatan konsep interaktif.',
    syntaxGuide:
      'Sintaks Pembelajaran Berbasis Permainan (PPA 2025 Hal. 7, 11): (1) Aturan main sederhana & pemanasan interaktif aman psikologis, (2) Babak eksplorasi permainan/simulasi untuk merasakan pola strategi secara konkret, (3) Debriefing pola permainan menjadi konsep/rumus formal, (4) Babak kilat (lightning round) 60 detik, (5) Misi tantangan akhir lintas konteks & refleksi strategi.',
    stageMappingRpp: {
      bagianA: 'Memperkenalkan tantangan pembuka singkat & aturan main yang ramah (aman psikologis, tanpa hukuman skor).',
      bagianB: 'Pelaksanaan simulasi/permainan terarah (kartu, papan, peran, atau simulasi kelas) agar peserta didik menemukan pola strategi sendiri.',
      bagianC: 'Debriefing permainan: memandu peserta didik merumuskan konsep/aturan/rumus formal di balik strategi menang.',
      bagianD: 'Babak Kilat (5 soal respons cepat lisan/interaktif) tanpa alat bantu hitung untuk mengasah kelancaran.',
      bagianE: 'Misi Dunia Nyata (menerapkan strategi/konsep permainan ke persoalan riil) + refleksi 1 kalimat.',
    },
    stageMappingLkpd: {
      bagianA: 'Pemanasan Cepat: misi pembuka mini (maks. 3 item) + cek kesiapan bermain.',
      bagianB: 'Eksplorasi Konkret: lembar pencatatan skor langkah/pola selama ronde permainan simulasi.',
      bagianC: 'Temukan Polanya: kalimat rumpang debriefing ("Strategi yang selalu berhasil adalah ... sehingga aturannya ...").',
      bagianD: 'Tantangan 60 Detik: babak kilat 3–5 tebak cepat pola/keputusan.',
      bagianE: 'Misi Dunia Nyata: transfer strategi ke kasus nyata non-permainan + Refleksi 1 Kalimat.',
    },
  },

  genre_based: {
    id: 'genre_based',
    label: 'Pendekatan Berbasis Genre (Genre-Based)',
    ppaReference: 'PPA 2025 Hal. 11 (Khusus Bahasa Indonesia, Inggris, & Literasi Teks)',
    bestFor: 'Bahasa Indonesia, Bahasa Inggris, Bahasa Daerah/Asing (BKOF → MOT → JCOT → ICOT).',
    syntaxGuide:
      'Sintaks Genre-Based Approach (PPA 2025 Hal. 11): (1) Building Knowledge of the Field (BKOF — konteks & kosakata awal), (2) Modelling of the Text (MOT — bedah teks model autentik), (3) Dekonstruksi struktur generik & kaidah kebahasaan, (4) Latihan refleks cepat ciri kebahasaan, (5) Joint/Independent Construction of the Text (JCOT/ICOT) pada konteks nyata & refleksi.',
    stageMappingRpp: {
      bagianA: 'BKOF: aktivasi konteks topik, situasi komunikasi, dan kosakata kunci melalui 2–3 pemantik lisan (non-grading).',
      bagianB: 'MOT: membedah 1 teks model autentik secara konkret (tujuan sosial, isi, dan alur) sebelum masuk istilah tata bahasa.',
      bagianC: 'Abstraksi struktur teks (generic structure) dan ciri kebahasaan (language features) dari teks model Bagian B.',
      bagianD: 'Rapid Language Reflex: 5 soal cepat lisan mengidentifikasi fungsi kalimat, konjungsi, diksi, atau struktur teks.',
      bagianE: 'JCOT/ICOT: menyusun/menyunting teks autentik untuk audiens nyata sesuai Kriteria Sukses + refleksi 1 kalimat.',
    },
    stageMappingLkpd: {
      bagianA: 'Pemanasan Cepat (BKOF): 2–3 pemantik konteks komunikasi & kosakata awal tanpa skor.',
      bagianB: 'Eksplorasi Konkret (MOT): cuplikan teks model + tabel identifikasi fungsi tiap paragraf.',
      bagianC: 'Temukan Polanya: kalimat rumpang menyimpulkan struktur teks & kaidah kebahasaan.',
      bagianD: 'Tantangan 60 Detik: 3–5 identifikasi cepat struktur/kebahasaan/diksi tepat.',
      bagianE: 'Misi Dunia Nyata (JCOT/ICOT): tugas menulis/menyajikan teks untuk situasi nyata + Refleksi 1 Kalimat.',
    },
  },
};

export interface SubjectDisciplineProfile {
  id: SubjectDisciplineId;
  label: string;
  isStemFormula: boolean;
  stage4NameOverride: string;
  abstractionNoun: string;
  stage4ToolNote: string;
  workspaceBoxLabel: string;
  transferPatternExample: string;
  bbl01AdaptedRule: string;
  disciplinePromptRules: string;
}

/**
 * Resolves the exact pedagogical & notational discipline for any Indonesian school subject
 * (including abbreviated school names like "MAT WAJIB", "MAT. LANJUT", "BHS.INGGRIS", "SENBUD", "PAI", "PJOK", "PKWU").
 * Grounded directly in official BSKAP 046/2025 subject elements & PPA Revisi 2025.
 */
export function resolveSubjectDiscipline(subject: string): SubjectDisciplineProfile {
  const s = String(subject || '').toLowerCase();

  if (/(\bmat\b|matematika|mtk|kalkulus|statistika)/i.test(s)) {
    return {
      id: 'matematika',
      label: 'Matematika',
      isStemFormula: true,
      stage4NameOverride: 'Mencongak / Rapid Intuition & Estimasi Matematis',
      abstractionNoun: 'konsep, istilah teknis, dan rumus formal',
      stage4ToolNote: 'tanpa kalkulator dan tanpa coretan panjang',
      workspaceBoxLabel: 'Ruang Perhitungan / Sketsa',
      transferPatternExample:
        'memutar orientasi bangun/grafik atau mengubah titik sudut acuan agar siswa membuktikan paham definisi, bukan hafal posisi gambar',
      bbl01AdaptedRule:
        'DILARANG mengenalkan rumus atau simbol abstrak sebelum Tahap Konkret (Bagian B) selesai.',
      disciplinePromptRules: `ADAPTOR DISIPLIN ILMU — MATEMATIKA (BSKAP 046/2025 IV.1–IV.2):
- Kebijakan Alat Bantu: DILARANG menggunakan kalkulator pada Bagian D (Tantangan 60 Detik) agar intuisi angka & estimasi terlatih. Penggunaan GeoGebra/Desmos/simulasi grafik diperbolehkan pada Bagian B (Eksplorasi Konkret) atau Bagian E (verifikasi Misi Dunia Nyata) jika sarana kelas mendukung.
- Visualisasi Grafik & Geometri: Sertakan panduan sketsa grafik/bangun datar/ruang bila relevan (menggunakan blok [VISUAL_SPEC] atau SVG vektor bersih, bukan ASCII rusak).
- Operator Baku: WAJIB pakai perintah baku agar tercetak tegak: \`\\sin\`, \`\\cos\`, \`\\tan\`, \`\\log\`, \`\\ln\`, \`\\lim\`, \`\\det\`, \`\\bmod\`. Jangan menulis \`sin x\` mentah di math mode.
- Koordinat & Himpunan: Jika memuat desimal koma, pisahkan koordinat/interval dengan titik koma: \`$(0{,}5;\\ 1{,}2)$\`. Gunakan \`\\mathbb{R}\`, \`\\mathbb{Z}\`, \`\\in\`, \`\\notin\`, \`\\cup\`, \`\\cap\`.
- Sistem Persamaan & Matriks: Gunakan environment \`cases\` / \`aligned\` di dalam \`$$...$$\` untuk sistem persamaan/fungsi sepotong-sepotong, serta \`pmatrix\`/\`bmatrix\`/\`vmatrix\` untuk matriks (dilarang menggambar matriks dengan spasi manual).
- Uang & Ribuan: Tulis \`Rp1.000.000\` atau \`10.000\` di luar mode math tanpa \`\\cdot\` sebagai pemisah ribuan.`,
    };
  }

  if (/(fisika)/i.test(s)) {
    return {
      id: 'fisika',
      label: 'Fisika',
      isStemFormula: true,
      stage4NameOverride: 'Rapid Intuition Proporsi, Satuan & Estimasi Fisis',
      abstractionNoun: 'hukum fisis, analisis dimensi, dan persamaan matematis',
      stage4ToolNote: 'tanpa kalkulator (fokus estimasi proporsi & satuan)',
      workspaceBoxLabel: 'Ruang Perhitungan / Sketsa Diagram Benda Bebas',
      transferPatternExample:
        'mengubah sudut kemiringan bidang, arah gaya, atau menggandakan salah satu variabel fisis untuk menguji intuisi proporsi',
      bbl01AdaptedRule:
        'DILARANG mengenalkan rumus matematis sebelum konsep fisis konkret & arah fenomena dipahami di Bagian B.',
      disciplinePromptRules: `ADAPTOR DISIPLIN ILMU — FISIKA (BSKAP 046/2025 VIII):
- Satuan SI & Spasi Tegak: Satuan SI WAJIB tercetak tegak dengan \`\\mathrm{...}\` dan spasi dari angka. BENAR: \`$v = 10\\ \\mathrm{m/s}$\`, \`$F = 25\\ \\mathrm{N}$\` | SALAH: \`$v = 10 m/s$\`.
- Suhu & Sudut: Gunakan \`$30^\\circ$\` (sudut) dan \`$25^\\circ\\mathrm{C}$\` (Celcius). Kelvin TANPA simbol derajat: \`$298\\ \\mathrm{K}$\`.
- Konsistensi Vektor: Gunakan SATU notasi vektor konsisten di seluruh dokumen (default kurikulum Indonesia: \`\\vec{F}\`, \`\\vec{v}\`, \`\\vec{a}\`; jangan mencampur \`\\vec{F}\` dan \`\\mathbf{F}\`).
- Analisis Dimensi, Angka Penting & Ketidakpastian: Terapkan analisis dimensi saat penurunan rumus di Bagian C; pertahankan nol signifikan angka penting (mis. \`$2{,}50\\ \\mathrm{s}$\`); tulis notasi ilmiah baku \`$3{,}0 \\times 10^8\\ \\mathrm{m/s}$\` (jangan pakai \`3e8\`); tulis ketidakpastian \`$(12{,}4 \\pm 0{,}2)\\ \\mathrm{cm}$\`.
- Diagram Benda Bebas (FBD) & Rangkaian: DILARANG menggambar vektor 2D/FBD/rangkaian/sinar optik dengan ASCII rusak — wajib tuliskan blok \`[VISUAL_SPEC]\` atau SVG vektor bersih serta ruang sketsa siswa di LKPD Bagian B.
- Analisis Galat (*Error Analysis*): Khusus eksperimen/praktikum, sertakan pertanyaan analisis sumber galat sistematis/acak di Bagian E.`,
    };
  }

  if (/(kimia)/i.test(s)) {
    return {
      id: 'kimia',
      label: 'Kimia',
      isStemFormula: true,
      stage4NameOverride: 'Rapid Intuition Stoikiometri, Muatan & Sifat Zat',
      abstractionNoun: 'rumus kimia, persamaan reaksi setara, dan prinsip stoikiometri',
      stage4ToolNote: 'tanpa kalkulator (fokus perbandingan mol, muatan & sifat zat)',
      workspaceBoxLabel: 'Ruang Persamaan Reaksi / Sketsa Partikel',
      transferPatternExample:
        'mengubah wujud zat, konsentrasi pereaksi, atau suhu sistem untuk memprediksi pergeseran reaksi/sifat zat',
      bbl01AdaptedRule:
        'DILARANG langsung melompat ke persamaan reaksi simbolik sebelum fenomena Makroskopis & model Submikroskopis/Partikel diamati di Bagian B (Segitiga Johnstone).',
      disciplinePromptRules: `ADAPTOR DISIPLIN ILMU — KIMIA (BSKAP 046/2025 IX • SEGITIGA JOHNSTONE + IUPAC + K3):
- Jembatan Segitiga Johnstone (WAJIB):
  * Bagian B (Eksplorasi Konkret): mulai dari level **Makroskopis** (fenomena teramati: warna, gas, endapan, suhu, pH) lalu jembatani ke level **Submikroskopis** (gambaran gerak/tumbukan/ikatan partikel/ion/molekul).
  * Bagian C (Temukan Polanya): baru masuk ke level **Simbolik** (rumus kimia, persamaan reaksi setara, perhitungan mol/konsentrasi).
- Penulisan Kimia Baku (Pure LaTeX Aman KaTeX & Word):
  * Tulis simbol unsur dan fase zat WAJIB tegak memakai \`\\mathrm{...}\` lengkap dengan wujud \`(s)\`, \`(l)\`, \`(g)\`, \`(aq)\`: \`$\\mathrm{H_2O(l)}$\`, \`$\\mathrm{CO_2(g)}$\`, \`$\\mathrm{NaCl(aq)}$\`.
  * Persamaan reaksi setara: \`$2\\mathrm{H_2(g)} + \\mathrm{O_2(g)} \\rightarrow 2\\mathrm{H_2O(l)}$\`; reaksi setimbang: \`$\\mathrm{N_2(g)} + 3\\mathrm{H_2(g)} \\rightleftharpoons 2\\mathrm{NH_3(g)}$\`; kondisi reaksi: \`$\\xrightarrow{\\text{katalis, } \\Delta}$\`.
  * Isotop: \`$^{235}_{92}\\mathrm{U}$\`.
  * Muatan Ion IUPAC (angka DULU baru tanda): BENAR \`$\\mathrm{Fe^{3+}}$\`, \`$\\mathrm{SO_4^{2-}}$\` | SALAH \`$\\mathrm{Fe^{+3}}$\`, \`$\\mathrm{SO_4^{-2}}$\`.
  * Termokimia & Elektrokimia: \`$\\Delta H^\\circ = -285{,}8\\ \\mathrm{kJ/mol}$\`, \`$E^\\circ_{\\mathrm{sel}} = +1{,}10\\ \\mathrm{V}$\`.
- Keselamatan Kerja Laboratorium (K3): Wajib cantumkan pengingat APD (jas lab, sarung tangan, kacamata pelindung), kewaspadaan bahan korosif/mudah terbakar, dan tata cara pembuangan limbah bila melibatkan praktikum/eksperimen.
- Struktur Lewis / Benzena / Isomer: DILARANG menggambar pakai ASCII — wajib gunakan blok \`[VISUAL_SPEC]\` atau SVG bersih.`,
    };
  }

  if (/(biologi)/i.test(s)) {
    return {
      id: 'biologi',
      label: 'Biologi',
      isStemFormula: true,
      stage4NameOverride: 'Rapid Association & Identifikasi Cepat Struktur–Fungsi',
      abstractionNoun: 'istilah ilmiah, hubungan struktur–fungsi, dan mekanisme biologis',
      stage4ToolNote: 'secara spontan/lisan tanpa membuka catatan (Rapid Association)',
      workspaceBoxLabel: 'Ruang Sketsa / Diagram Alir Mekanisme',
      transferPatternExample:
        'mengubah satu komponen organel/spesies/faktor lingkungan lalu memprediksi dampak berantai pada sistem hayati',
      bbl01AdaptedRule:
        'ADAPTASI BIOLOGI (BBL_01): DILARANG langsung membombardir istilah Latin, anatomi teknis, atau jalur biokimia rumit di Bagian A–B sebelum siswa mengamati fenomena biologis nyata dan hubungan struktur–fungsi dengan bahasa sehari-hari.',
      disciplinePromptRules: `ADAPTOR DISIPLIN ILMU — BIOLOGI (BSKAP 046/2025 X):
- Fokus Struktur–Fungsi & Mekanisme: Pada Bagian B, fokuskan pengamatan pada hubungan **struktur–fungsi** organ/sel/ekosistem. Pada Bagian C, gunakan **diagram alir mekanisme biologis** (alur sebab-akibat berurutan) untuk memformalkan proses & istilah ilmiah.
- Adaptasi Bagian D (Bukan Mencongak Hitung!): Untuk bab non-hitungan, ubah "Tantangan 60 Detik" menjadi **Rapid Association / Identifikasi Cepat** (tebak cepat pasangan struktur→fungsi, organel→peran, atau prediksi cepat dampak gangguan 1 komponen sistem biologis).
- Nomenklatur Binomial (WAJIB): Tulis nama ilmiah di LUAR \`$...$\` memakai italic Markdown (\`*Genus spesies*\`), huruf pertama genus kapital dan spesies kecil; singkatan \`sp.\`, \`spp.\`, \`var.\`, \`subsp.\` tetap tegak. Contoh: \`*Homo sapiens*\`, \`*Oryza sativa*\`, \`*Bacillus* sp.\`.
- Genetika & Biologi Molekuler:
  * Generasi pakai subskrip tegak: \`$\\mathrm{P_1}$\`, \`$\\mathrm{F_1}$\`, \`$\\mathrm{F_2}$\`; alel miring (\`*AaBb*\` atau \`$I^A I^B$\`).
  * **Punnett Square**: WAJIB disajikan dalam format tabel observasi/Markdown biasa (BUKAN matriks/array LaTeX) agar mudah dibaca dan diisi siswa.
  * **Sekuens DNA/RNA**: WAJIB gunakan inline code monospace dengan kutip lurus di luar math mode, contoh: \`\\\`5'-AUG-CGA-UAA-3'\\\`\`.
  * Biologi Kuantitatif (Hardy-Weinberg \`$p^2 + 2pq + q^2 = 1$\`, chi-square \`$\\chi^2 = \\sum \\frac{(O - E)^2}{E}$\`, fotosintesis \`$6\\mathrm{CO_2(g)} + 6\\mathrm{H_2O(l)} \\xrightarrow{\\text{cahaya}} \\mathrm{C_6H_{12}O_6(aq)} + 6\\mathrm{O_2(g)}$\`) mengikuti aturan Matematika & Kimia.
- Etika Penggunaan Spesimen & Keselamatan Hayati: Bila melibatkan pengamatan makhluk hidup/mikroskop/spesimen, wajib cantumkan etika perlakuan organisme, higiene tangan, dan keamanan kaca preparat.
- Pedigree / Jaring Makanan / Anatomi Sel: DILARANG menggambar pakai ASCII — wajib gunakan blok \`[VISUAL_SPEC]\` atau SVG bersih.`,
    };
  }

  if (/(ipa)/i.test(s)) {
    return {
      id: 'fisika',
      label: 'IPA Terpadu',
      isStemFormula: true,
      stage4NameOverride: 'Rapid Intuition & Asosiasi Cepat Konsep IPA',
      abstractionNoun: 'konsep, prinsip ilmiah, dan persamaan dasar IPA',
      stage4ToolNote: 'secara cepat tanpa kalkulator maupun membuka catatan',
      workspaceBoxLabel: 'Ruang Perhitungan / Sketsa Pengamatan',
      transferPatternExample:
        'mengubah variabel pengamatan atau konteks fenomena alam untuk menguji pemahaman prinsip sebab-akibat IPA',
      bbl01AdaptedRule:
        'DILARANG mengenalkan rumus maupun istilah ilmiah rumit sebelum pengamatan fenomena konkret di Bagian B selesai.',
      disciplinePromptRules: `ADAPTOR DISIPLIN ILMU — IPA TERPADU (BSKAP 046/2025 VI–VII):
- Sesuaikan notasi dengan domain topik: satuan SI tegak \`\\mathrm{...}\` untuk Fisika, unsur/fase tegak \`\\mathrm{H_2O(l)}\` & muatan IUPAC \`\\mathrm{SO_4^{2-}}\` untuk Kimia, serta binomial miring \`*Oryza sativa*\` & hubungan struktur–fungsi untuk Biologi.
- Utamakan keselamatan eksperimen (K3/etika spesimen) serta analisis pengamatan nyata sebelum abstraksi hukum/konsep.
- Gunakan blok \`[VISUAL_SPEC]\` atau SVG bersih untuk diagram/rangkaian/anatomi, jangan menggambar dengan ASCII rusak.`,
    };
  }

  if (/(pjok|penjas|jasmani|olahraga)/i.test(s)) {
    return {
      id: 'pjok',
      label: 'PJOK (Pendidikan Jasmani, Olahraga & Kesehatan)',
      isStemFormula: false,
      stage4NameOverride: 'Rapid Movement & Tactical Reflex (Cek Cepat Teknik, Aturan & Taktik)',
      abstractionNoun: 'prinsip biomekanika gerak, teknik dasar, aturan, dan taktik permainan',
      stage4ToolNote: 'secara spontan/lisan atau peragaan cepat di lapangan tanpa catatan',
      workspaceBoxLabel: 'Ruang Sketsa Formasi / Catatan Teknik Gerak',
      transferPatternExample:
        'mengubah situasi permainan, posisi lawan/rekan, atau kondisi ruang lapangan sehingga siswa memilih teknik/taktik gerak yang tepat secara sadar',
      bbl01AdaptedRule:
        'ADAPTASI PJOK (BBL_01): DILARANG memulai kelas dengan ceramah panjang aturan/teori olahraga; mulai dengan pemanasan dinamis, permainan pemantik aman, dan pengalaman gerak konkret (Bagian A–B) sebelum memformalkan prinsip biomekanika/teknik & strategi di Bagian C.',
      disciplinePromptRules: `ADAPTOR DISIPLIN ILMU — PJOK (BSKAP 046/2025 XXI):
- Selaraskan dengan 4 Elemen Resmi BSKAP 046/2025 PJOK: **Terampil Bergerak**, **Belajar Melalui Gerak**, **Bergaya Hidup Aktif**, dan **Memilih Hidup yang Menyehatkan**.
- Keselamatan & Kesiapan Fisik (WAJIB): Sertakan pemanasan dinamis / peregangan di Bagian A, cek keamanan area/alat, dan pendinginan (*cooling down*) di akhir sesi untuk mencegah cedera.
- DILARANG keras menggunakan istilah "rumus", "mencongak", atau "tanpa kalkulator"! Ganti Bagian C dengan **analisis teknik gerak, aturan main, & strategi**, dan Bagian D dengan **Cek Cepat Taktik / Identifikasi Gerak 60 Detik**.
- Asesmen Sumatif (Bagian E): WAJIB berbentuk **unjuk kerja gerak / modifikasi permainan / proyek kebugaran nyata** lengkap dengan rubrik observasi performa motorik, sportivitas, kerja sama, dan keselamatan.
- Diagram SVG di LKPD: Sangat bagus untuk skema lapangan, arah lintasan lari/umpan, atau posisi formasi sederhana (\`viewBox\` bersih); jika tidak diperlukan isi \`null\`.`,
    };
  }

  if (/(seni|senbud|musik|rupa|tari|teater|prakarya|pkwu|kerajinan|budi daya|pengolahan|rekayasa)/i.test(s)) {
    return {
      id: 'seni_prakarya',
      label: 'Seni Budaya & Prakarya / Kewirausahaan',
      isStemFormula: false,
      stage4NameOverride: 'Rapid Artistic & Craft Intuition (Kepekaan Unsur, Prinsip & Teknik)',
      abstractionNoun: 'unsur artistik, prinsip komposisi/desain, dan teknik berkarya',
      stage4ToolNote: 'secara spontan/lisan melalui pengamatan cepat contoh karya tanpa catatan',
      workspaceBoxLabel: 'Ruang Sketsa / Komposisi & Rancangan Karya',
      transferPatternExample:
        'mengubah medium, nuansa emosi, atau target audiens/fungsi karya sehingga siswa membuktikan paham prinsip estetika/desain, bukan meniru mentah contoh',
      bbl01AdaptedRule:
        'ADAPTASI SENI & PRAKARYA (BBL_01): DILARANG memulai dengan hafalan teori sejarah/definisi seni yang kaku di Bagian A–B; mulai dengan **Mengalami (Experiencing)** — mengamati/mendengar/merasakan karya nyata & bereksperimen langsung dengan alat/medium — baru memformalkan unsur & prinsip artistik di Bagian C.',
      disciplinePromptRules: `ADAPTOR DISIPLIN ILMU — SENI BUDAYA & PRAKARYA (BSKAP 046/2025 XVIII.1–XVIII.4 & XIX–XX):
- Selaraskan dengan Elemen Resmi BSKAP 046/2025:
  * Seni (Musik/Rupa/Tari/Teater): **Mengalami (Experiencing)** → **Merefleksikan (Reflecting)** → **Berpikir dan Bekerja Artistik** → **Menciptakan (Creating)** → **Berdampak (Impacting)**.
  * Prakarya/PKWU: **Observasi & Eksplorasi** → **Desain/Perencanaan** → **Produksi** → **Refleksi & Evaluasi**.
- DILARANG keras menggunakan istilah "rumus", "mencongak", atau "tanpa kalkulator"! Ganti Bagian C dengan **abstraksi unsur/prinsip komposisi/teknik/desain**, dan Bagian D dengan **Kepekaan Unsur & Kritik Cepat 60 Detik**.
- Asesmen Sumatif (Bagian E): WAJIB berbentuk **penciptaan karya/produk autentik, pertunjukan, atau kurasi kritik karya** yang berdampak bagi lingkungan sekolah/masyarakat, bukan ujian hafalan definisi.
- Di LKPD, aktifkan \`showCalculationBox: true\` saat siswa perlu ruang sketsa/komposisi/rancangan (akan tercetak otomatis sebagai **"Ruang Sketsa / Komposisi & Rancangan Karya"**).`,
    };
  }

  if (/(agama|\bpai\b|aswaja|akidah|aqidah|fikih|fiqih|quran|qur'an|hadis|hadits|pancasila|ppkn|\bpkn\b|budi pekerti)/i.test(s)) {
    return {
      id: 'agama_pancasila',
      label: 'Pendidikan Agama, Budi Pekerti & Pendidikan Pancasila',
      isStemFormula: false,
      stage4NameOverride: 'Rapid Value & Case Judgment (Kepekaan Dalil, Norma & Sikap Etis)',
      abstractionNoun: 'dalil, norma, prinsip nilai, dan landasan hukum/akhlak',
      stage4ToolNote: 'secara spontan/lisan untuk melatih kepekaan nurani dan ketepatan norma tanpa membuka catatan',
      workspaceBoxLabel: 'Ruang Refleksi Nilai / Analisis Kasus & Dalil',
      transferPatternExample:
        'mengubah konteks dilema sosial/digital/sekolah sehari-hari agar siswa membuktikan mampu menerapkan nilai/dalil/norma secara kontekstual, bukan sekadar hafal teks',
      bbl01AdaptedRule:
        'ADAPTASI AGAMA & PANCASILA (BBL_01): DILARANG memulai dengan ceramah normatif/hafalan pasal atau dalil secara kering di Bagian A–B; mulai dari kisah nyata, fenomena sosial/keagamaan, atau dilema keseharian siswa, baru kaitkan ke dalil/norma/pasal utama di Bagian C.',
      disciplinePromptRules: `ADAPTOR DISIPLIN ILMU — PENDIDIKAN AGAMA & PENDIDIKAN PANCASILA (BSKAP 046/2025 I.1–I.6 & II):
- Selaraskan dengan Elemen Resmi BSKAP 046/2025:
  * PAI & Budi Pekerti: **Al-Qur'an Hadis**, **Akidah**, **Akhlak**, **Fikih**, **Sejarah Peradaban Islam** (termasuk muatan Aswaja/Ke-NU-an bila relevan dengan identitas sekolah).
  * Pendidikan Pancasila: **Pancasila**, **UUD NRI Tahun 1945**, **Bhinneka Tunggal Ika**, **NKRI**.
- DILARANG keras menggunakan istilah "rumus", "mencongak", atau "tanpa kalkulator"! Fokus pada **penalaran moral, pemahaman makna dalil/norma, moderasi beragama, toleransi, dan aksi nyata kebajikan**.
- Pada Bagian E (Misi Dunia Nyata): sajikan dilema etis/kasus aktual (media sosial, pergaulan, kewarganegaraan, ibadah kontekstual) yang menuntut keputusan berlandaskan dalil/norma + aksi nyata + Refleksi 1 Kalimat yang menyentuh kesadaran batin.`,
    };
  }

  if (/(informatika|\btik\b|koding|coding|kecerdasan artifisial|komputer|pemrograman)/i.test(s)) {
    return {
      id: 'informatika',
      label: 'Informatika, Koding & Kecerdasan Artifisial',
      isStemFormula: false,
      stage4NameOverride: 'Rapid Computational Thinking (Tebak Output, Tracing & Deteksi Bug Cepat)',
      abstractionNoun: 'pola algoritmik, struktur data, dan prinsip berpikir komputasional',
      stage4ToolNote: 'secara cepat tanpa menjalankan komputer (mental tracing / unplugged)',
      workspaceBoxLabel: 'Ruang Algoritma / Flowchart & Pseudocode',
      transferPatternExample:
        'mengubah kondisi input batas (edge case) atau urutan instruksi untuk menguji pemahaman logika algoritma, bukan hafalan sintaks',
      bbl01AdaptedRule:
        'ADAPTASI INFORMATIKA (BBL_01): DILARANG langsung menjejali sintaks kode rumit di Bagian A–B; mulai dengan simulasi *unplugged* / dekomposisi masalah nyata sehari-hari dulu, baru abstraksikan menjadi algoritma/flowchart/kode di Bagian C.',
      disciplinePromptRules: `ADAPTOR DISIPLIN ILMU — INFORMATIKA & KODING/KA (BSKAP 046/2025 XI & XXVIII):
- Selaraskan dengan Elemen Resmi BSKAP 046/2025: **Berpikir Komputasional**, **Literasi Digital**, **Algoritma Pemrograman**, **Analisis Data**, serta **Literasi & Etika Kecerdasan Artifisial**.
- Penulisan Kode/Pseudocode: Gunakan inline code monospace (\`if x > 0\`) untuk potongan sintaks, dan gunakan tabel pelacakan (*trace table*) pada \`observationTable\` atau diagram alir SVG bersih pada \`diagramSvg\`.
- Bagian D (*Tantangan 60 Detik*): fokus pada *mental tracing* (tebak output cepat, identifikasi *logic bug*, atau keputusan etika digital) tanpa kalkulator/komputer.
- Sertakan aspek **etika digital, keamanan data, dan tanggung jawab penggunaan AI** pada konteks Misi Dunia Nyata (Bagian E).`,
    };
  }

  if (/(bahasa|bhs|inggris|indonesia|arab|jawa|jepang|jerman|korea|mandarin|prancis|sastra)/i.test(s)) {
    return {
      id: 'bahasa',
      label: 'Bahasa & Sastra',
      isStemFormula: false,
      stage4NameOverride: 'Rapid Language Reflex (Kepekaan Diksi, Struktur Teks & Makna)',
      abstractionNoun: 'pola struktur teks, ciri kebahasaan, dan kaidah komunikasi',
      stage4ToolNote: 'secara spontan/lisan tanpa membuka catatan (fokus kepekaan bahasa)',
      workspaceBoxLabel: 'Ruang Draf / Kerangka Tulisan',
      transferPatternExample:
        'mengubah audiens, tujuan komunikasi, atau sudut pandang teks sehingga siswa membuktikan mampu menyesuaikan register bahasa dan struktur teks secara sadar',
      bbl01AdaptedRule:
        'ADAPTASI BAHASA (BBL_01): DILARANG memulai dengan definisi teori tata bahasa yang kaku di Bagian A–B; mulai dari konteks komunikasi nyata & teks model autentik dulu, baru abstraksi struktur teks dan kaidah kebahasaan di Bagian C.',
      disciplinePromptRules: `ADAPTOR DISIPLIN ILMU — BAHASA & SASTRA (BSKAP 046/2025 III, V, XXII–XXVII):
- Selaraskan dengan Elemen Resmi BSKAP 046/2025: **Menyimak**, **Membaca dan Memirsa**, **Berbicara dan Mempresentasikan**, dan **Menulis**.
- DILARANG keras menggunakan istilah "rumus", "mencongak", atau "tanpa kalkulator"! Ganti dengan **"pola struktur teks / kaidah kebahasaan"** (Bagian C) dan **"Refleks Kebahasaan & Kepekaan Diksi 60 Detik"** (Bagian D).
- Selaraskan dengan alur teks autentik (BKOF → MOT → konstruksi terbimbing → produksi/penyuntingan teks nyata di Bagian E) sesuai PPA 2025 Hal. 11.
- Pada LKPD, isi \`"diagramSvg": null\` kecuali memang membutuhkan peta pikiran/alur cerita visual; gunakan \`observationTable\` untuk pembedahan struktur paragraf & ciri kebahasaan teks model.`,
    };
  }

  return {
    id: 'ips_humaniora',
    label: 'IPS & Humaniora (Sejarah, Geografi, Ekonomi, Sosiologi, Antropologi)',
    isStemFormula: false,
    stage4NameOverride: 'Rapid Concept & Critical Intuition (Keterkaitan Sebab–Akibat & Konsep)',
    abstractionNoun: 'konsep kunci, teori sosial, dan pola hubungan sebab–akibat',
    stage4ToolNote: 'secara spontan/lisan tanpa membuka catatan (fokus logika sebab–akibat)',
    workspaceBoxLabel: 'Ruang Analisis / Peta Konsep & Argumen',
    transferPatternExample:
      'mengubah konteks wilayah, periode sejarah, atau kondisi sosial-ekonomi agar siswa membuktikan paham pola sebab–akibat, bukan hafal tanggal/definisi',
    bbl01AdaptedRule:
      'ADAPTASI IPS & HUMANIORA (BBL_01): DILARANG langsung menjejali hafalan definisi/teori/tahun di Bagian A–B; mulai dari fenomena sosial nyata, kasus lokal/aktual, peta/data, atau sumber primer dulu, baru abstraksi konsep/teori di Bagian C.',
    disciplinePromptRules: `ADAPTOR DISIPLIN ILMU — IPS & HUMANIORA (BSKAP 046/2025 XII–XVII):
- Selaraskan dengan 2 Elemen Resmi BSKAP 046/2025 IPS (Sejarah, Geografi, Ekonomi, Sosiologi, Antropologi): **Pemahaman Konsep** dan **Keterampilan Proses** (mengamati, menanya, mengumpulkan informasi, mengorganisasikan, menarik kesimpulan, mengomunikasikan, merefleksikan).
- DILARANG keras menggunakan istilah "mencongak" atau "tanpa kalkulator" (kecuali bila topik khusus hitung Ekonomi/Geografi kuantitatif). Gunakan istilah **"konsep kunci / pola sebab–akibat / prinsip sosial"** pada Bagian C dan **"Cek Intuisi Konsep & Sebab–Akibat 60 Detik"** pada Bagian D.
- Jika materi Ekonomi/Geografi memuat data kuantitatif (mis. kurva permintaan, elastisitas, indeks harga, skala peta), terapkan penulisan angka/rumus bersih dan boleh menyertakan diagram kurva SVG rapi pada LKPD.`,
  };
}

/**
 * Core PPA BSKAP Revisi 2025 Regulatory Rules (with page citations for auditability).
 */
export const PPA2025_OFFICIAL_CORE_RULES = `ATURAN RESMI PANDUAN PEMBELAJARAN & ASESMEN (PPA) BSKAP EDISI REVISI 2025:
1. 3 PRINSIP PEMBELAJARAN MENDALAM (PPA 2025 Hal. 6–7):
   - Berkesadaran: kenyamanan belajar, fokus, kesadaran proses berpikir, ruang pilihan & alasan.
   - Bermakna: kontekstual isu nyata (personal/lokal/nasional/global), terkait pengalaman awal & lintas disiplin ilmu.
   - Menggembirakan: suasana aman & interaktif, jawaban terbuka, tantangan memotivasi, memicu "AHA moment".
2. 3 LAPISAN PENGETAHUAN DI TAHAP MEMAHAMI (PPA 2025 Hal. 9, 28, 31):
   - Kegiatan memahami WAJIB mengonstruksi: (a) Pengetahuan Esensial, (b) Pengetahuan Aplikatif, dan (c) Pengetahuan Nilai & Karakter.
3. KONTEKS MENGAPLIKASI (PPA 2025 Hal. 9, 31):
   - Arahkan penerapan pada konteks nyata hidup, kehidupan, dan/atau penghidupan yang menghasilkan bukti kinerja, solusi, atau produk konkret.
4. PEMBEDA PENGALAMAN BELAJAR MEREFLEKSI (PPA 2025 Hal. 29 & 31):
   - DILARANG merancang refleksi yang hanya mengulang/menghafal materi! Refleksi WAJIB memfasilitasi regulasi diri, metakognisi (menyadari cara berpikir), evaluasi strategi belajar, serta transfer prinsip ke konteks lain.
5. ASESMEN BERKEADILAN, OBJEKTIF, EDUKATIF & BACKWARD DESIGN (PPA 2025 Hal. 12–14, 32–33, 36–40):
   - Asesmen Formatif (Assessment as Learning & Assessment for Learning) bersifat NON-HIGH-STAKES (tidak masuk nilai rapor), fokus umpan balik cepat & penyesuaian diferensiasi.
   - Asesmen Sumatif (Assessment of Learning) bersifat AUTENTIK & HOLISTIK (studi kasus, projek, produk, performa, portofolio — bukan sekadar tes hafalan) dengan kriteria ketercapaian disampaikan di awal kepada peserta didik.
   - Terapkan Backward Design (Hal. 33): Tujuan Pembelajaran → Bukti Asesmen → Desain Aktivitas Belajar saling selaras 100%.`;

/**
 * STEM Formatting Rules v2.0-mipa + Non-Equation Visual Boundary ([VISUAL_SPEC])
 */
export function buildStemFormattingV2Rule(subject: string): string {
  const discipline = resolveSubjectDiscipline(subject);
  if (!discipline.isStemFormula) {
    return `\n${discipline.disciplinePromptRules}`;
  }

  return `
${discipline.disciplinePromptRules}

ATURAN FORMAT PERSAMAAN MIPA v2.0 (ZERO-ERROR — MATEMATIKA, FISIKA, KIMIA, BIOLOGI):
1. PEMBATAS GLOBAL:
   - WAJIB gunakan \`$...$\` untuk rumus inline dan \`$$...$$\` untuk rumus blok baris baru. DILARANG memakai \`\\(...\\)\` atau \`\\[...\\]\`.
   - JANGAN beri spasi tepat setelah \`$\` pembuka atau sebelum \`$\` penutup (BENAR: \`$x^2$\` | SALAH: \`$ x^2 $\`).
   - DILARANG mencampur simbol Unicode (\`×\`, \`÷\`, \`²\`, \`½\`, \`→\`, \`⇌\`, \`°\`, \`±\`, \`≈\`, \`Δ\`, \`θ\`, \`π\`, \`Ω\`, \`μ\`) di dalam blok \`$...$\` — selalu pakai perintah LaTeX baku!
   - DESIMAL INDONESIA DALAM MATH MODE: WAJIB bungkus koma dengan kurung kurawal: \`$0{,}5$\`, \`$3{,}14$\` (BUKAN \`$0,5$\`).
   - JANGAN membungkus satu paragraf kalimat panjang ke dalam mode math; gunakan \`\\text{...}\` hanya untuk label singkat di dalam rumus.
   - Untuk bilangan biasa ber-satuan di tengah kalimat prosa tanpa persamaan (mis. "3 cm", "20 meter", "5 siswa"), cukup tulis teks biasa tanpa \`$...$\`; gunakan \`$...$\` untuk variabel, sudut, satuan dalam persamaan, pecahan, pangkat, akar, dan reaksi.
2. LARANGAN UNDERSCORE MENTAH DI RUMUS (KALIMAT RUMPANG):
   - DILARANG menulis \`_____\` di dalam \`\\text{_____}\` atau di dalam \`$...$\`! Untuk bagian rumpang di dalam rumus, WAJIB pakai \`\\underline{\\hspace{1.4cm}}\` atau \`\\dots\` (contoh BENAR: \`$\\sin \\theta = \\dfrac{\\text{sisi depan}}{\\underline{\\hspace{1.4cm}}}$\`).
3. BATAS NON-RUMUS (\`[VISUAL_SPEC]\` — DILARANG MEMAKSA KE LATEX ATAU ASCII):
   - DILARANG menggambar Diagram Benda Bebas (FBD), vektor 2D/3D, rangkaian listrik, sinar optik, struktur Lewis/cincin benzena/isomer, pedigree chart, jaring makanan, anatomi sel, atau grafik fungsi presisi dengan ASCII art!
   - Sebagai gantinya, tuliskan 1 blok ringkas diawali \`[VISUAL_SPEC]\` berisi tipe diagram, label wajib, dan data koordinat/komponen agar dirender sistem menjadi kotak panduan sketsa rapi. Contoh: \`[VISUAL_SPEC] Diagram Benda Bebas (FBD) balok di bidang miring 30° | Label wajib: gaya berat W, gaya normal N, gaya gesek f_k | Komponen: sumbu sejajar dan tegak lurus bidang.\`
4. KEAMANAN ESCAPING JSON (KRUSIAL):
   - Karena keluaran berbentuk JSON, SETIAP backslash LaTeX WAJIB ditulis GANDA (\`\\\\\`) di dalam string JSON agar tidak terpotong menjadi karakter kontrol (\`\\f\`, \`\\t\`, \`\\r\`, \`\\n\`, \`\\b\`)! Contoh wajib: \`"\\\\frac{1}{2}"\`, \`"\\\\dfrac{a}{b}"\`, \`"\\\\theta"\`, \`"\\\\times"\`, \`"\\\\mathrm{H_2O(l)}"\`, \`"\\\\rightleftharpoons"\`.`;
}

/**
 * Formats a concise, actionable prompt block mapping the selected PPA 2025 Pedagogical Model
 * onto Bagian A–E for either RPP or LKPD.
 */
export function buildModelStageMappingBlock(
  modelId: PedagogicalModelId,
  target: 'rpp' | 'lkpd'
): string {
  const spec = PPA2025_PEDAGOGICAL_MODELS[modelId] || PPA2025_PEDAGOGICAL_MODELS.pbl;
  const map = target === 'rpp' ? spec.stageMappingRpp : spec.stageMappingLkpd;
  return `SINTAKS MODEL PEMBELAJARAN TERPILIH (${spec.label} — Rujukan: ${spec.ppaReference}):
${spec.syntaxGuide}
PEMETAAN WAJIB KE 5 BAGIAN (${target.toUpperCase()}):
- Bagian A (Pemanasan & Cek Titik Kritis): ${map.bagianA}
- Bagian B (Eksplorasi Konkret): ${map.bagianB}
- Bagian C (Temukan Polanya / Abstraksi): ${map.bagianC}
- Bagian D (Tantangan 60 Detik / Rapid Intuition): ${map.bagianD}
- Bagian E (Misi Dunia Nyata & Refleksi 1 Kalimat): ${map.bagianE}`;
}

/**
 * Compact, high-precision macro curriculum rule block for Prota & Promes (/suggest-promes),
 * strictly grounded in PPA BSKAP Revisi 2025 Hal. 21–24 (TP formulation + Table 3.3 ATP sequencing),
 * Lampiran 1 SOLO Taxonomy, Phase Calibration, Subject Discipline context, and EYD V.
 * Intentionally omits micro per-meeting RPP/LKPD stage rules to keep Prota/Promes concise and accurate.
 */
export function buildPpa2025ProtaPromesRuleBlock(subject: string, phase: string): string {
  const discipline = resolveSubjectDiscipline(subject);
  const p = String(phase || 'E').trim().toUpperCase();
  const phaseDepthHint =
    p === 'A' || p === 'B' || p === 'C'
      ? `Fase ${p} (SD/MI): rumusan TP konkret, bertahap, dekat pengalaman keseharian anak.`
      : p === 'D'
        ? 'Fase D (SMP/MTs): rumusan TP transisi dari konkret menuju penalaran pola & analisis sederhana.'
        : `Fase ${p} (SMA/MA/SMK): rumusan TP analitis, relasional, pemodelan, dan transfer ke studi kasus dunia nyata (finansial, sains, teknologi, sosial).`;

  const disciplineHint =
    discipline.id === 'kimia'
      ? 'Khusus Kimia: urutkan konsep dari fenomena makroskopis & sifat zat dasar sebelum stoikiometri/kesetimbangan kompleks; bila menyebut rumus zat pada teks TP gunakan notasi bersih (mis. H2O atau $\\mathrm{H_2O}$).'
      : discipline.id === 'biologi'
        ? 'Khusus Biologi: tekankan hubungan struktur–fungsi, mekanisme proses hayati, dan konteks ekosistem/kesehatan nyata; tulis nama ilmiah binomial miring (*Genus spesies*) bila muncul.'
        : discipline.id === 'fisika'
          ? 'Khusus Fisika: urutkan prasyarat besaran/satuan & kinematika sebelum dinamika/energi lanjutan; gunakan satuan SI baku.'
          : discipline.id === 'matematika'
            ? 'Khusus Matematika: jaga ketat urutan prasyarat hierarkis (konsep fondasi lebih dulu sebelum bab lanjutan yang bergantung padanya); hindari simbol LaTeX rusak pada teks TP.'
            : discipline.id === 'pjok'
              ? 'Khusus PJOK (BSKAP XXI): urutkan dari keterampilan gerak dasar & keselamatan menuju variasi kombinasi gerak, taktik permainan, dan gaya hidup aktif/sehat; jangan memaksakan istilah rumus/hitungan.'
              : discipline.id === 'seni_prakarya'
                ? 'Khusus Seni & Prakarya (BSKAP XVIII–XX): urutkan dari apresiasi/mengalami karya & eksplorasi unsur/medium menuju perancangan, penciptaan karya/produk, dan refleksi dampak; jangan memaksakan istilah rumus/hitungan.'
                : discipline.id === 'agama_pancasila'
                  ? 'Khusus Agama & Pendidikan Pancasila (BSKAP I–II): tekankan keseimbangan pemahaman dalil/norma, penalaran moral, moderasi, dan praktik karakter/kewarganegaraan nyata tanpa memaksakan istilah rumus/hitungan.'
                  : discipline.id === 'informatika'
                    ? 'Khusus Informatika & Koding/KA (BSKAP XI & XXVIII): urutkan dari berpikir komputasional & literasi digital menuju algoritma, analisis data, dan etika pemanfaatan KA.'
                    : `Khusus ${discipline.label}: rumuskan TP kontekstual, komunikatif, dan autentik sesuai karakteristik disiplin ilmu tanpa memaksakan istilah rumus/hitungan.`;

  return `ATURAN PERUMUSAN TP & PENGURUTAN ATP RESMI (PPA BSKAP REVISI 2025 HAL. 21–24):
1. DUA KOMPONEN WAJIB TP (PPA 2025 Hal. 21): Setiap deskripsi TP WAJIB memuat (a) Kompetensi dengan kata kerja operasional (KKO) terukur berbasis Taksonomi SOLO (Multistruktural → Relasional → Abstrak yang Diperluas: menganalisis, memodelkan, menerapkan, membandingkan, merancang, mengevaluasi — HINDARI kata pasif seperti "mengetahui" atau "mengerti") + (b) Lingkup Materi esensial.
2. KEDALAMAN & KETERSEDIAAN WAKTU (PPA 2025 Hal. 22): Sesuaikan jumlah dan kedalaman TP secara realistis dengan kuota pertemuan riil yang tersedia.
3. PENGURUTAN BAB & ATP (Tabel 3.3 PPA 2025 Hal. 23–24): Urutkan Bab dari Semester Ganjil ke Semester Genap menerapkan prinsip resmi: Konkret ke Abstrak, Mudah ke Sulit, Hierarki (materi prasyarat/fondasi WAJIB diajarkan lebih dulu sebelum bab lanjutan), Prosedural, dan Scaffolding.
4. KALIBRASI JENJANG & DISIPLIN ILMU:
   - ${phaseDepthHint}
   - ${disciplineHint}
5. TATA BAHASA INDONESIA BAKU (EYD V / PUEBI): Seluruh judul Bab dan rumusan TP WAJIB memakai Bahasa Indonesia baku KBBI (mis. "menganalisis", "praktik", "mengubah", "aktivitas", "hipotesis"), kalimat efektif, tanda baca tepat, dan tanpa salah ketik.`;
}
