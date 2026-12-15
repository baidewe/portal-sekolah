/**
 * Tier-1 National Curriculum Knowledge Base (Indonesia — Updated 2025/2026)
 *
 * Grounded in:
 * - Keputusan Kepala BSKAP Kemendikdasmen No. 046/H/KR/2025
 *   (Perubahan atas Keputusan Kepala BSKAP No. 032/H/KR/2024 tentang Capaian Pembelajaran PAUD, Dikdas, Dikmen)
 * - Permendikdasmen No. 13 Tahun 2025
 *   (Perubahan atas Permendikbudristek No. 12 Tahun 2024 tentang Kurikulum — 8 Dimensi Profil Lulusan,
 *    Pendekatan Pembelajaran Mendalam / Deep Learning, serta Mapel Pilihan Koding & Kecerdasan Artifisial)
 * - Permendikbudristek No. 16 Tahun 2022 (Standar Proses — Komponen Minimum Perencanaan Pembelajaran)
 * - Panduan Pembelajaran dan Asesmen BSKAP Terbaru (KKTP & Deskripsi E-Raport)
 */

export type CurriculumPhase = 'A' | 'B' | 'C' | 'D' | 'E' | 'F';
export type CurriculumFramework = 'KURIKULUM_MERDEKA' | 'K13' | 'MADRASAH_KMA';
export type SchoolLevel = 'SD' | 'MI' | 'SMP' | 'MTs' | 'SMA' | 'MA' | 'SMK';

export const EIGHT_GRADUATE_PROFILE_DIMENSIONS = [
  'Keimanan dan Ketakwaan terhadap Tuhan YME',
  'Kewargaan',
  'Penalaran Kritis',
  'Kreativitas',
  'Kolaborasi',
  'Kemandirian',
  'Kesehatan',
  'Komunikasi',
];

export const DEEP_LEARNING_PRINCIPLES = [
  'Berkesadaran (Mindful)',
  'Bermakna (Meaningful)',
  'Menggembirakan (Joyful)',
];

export const DEEP_LEARNING_EXPERIENCE_STAGES = [
  'Memahami (konstruksi pengetahuan esensial, aplikatif, dan nilai/karakter)',
  'Mengaplikasi (penerapan kontekstual pada persoalan dunia nyata & lintas disiplin)',
  'Merefleksi (evaluasi diri, metakognisi, dan rencana tindak lanjut belajar)',
];

export interface NationalCpEntry {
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
      }
    >
  >;
}

export const PHASE_DESCRIPTIONS: Record<
  CurriculumPhase,
  { grades: string; levelHint: string; jpMinutes: number; p5RatioHint: string }
> = {
  A: { grades: 'Kelas 1–2 SD/MI', levelHint: 'SD/MI', jpMinutes: 35, p5RatioHint: '~20% JP untuk Kokurikuler' },
  B: { grades: 'Kelas 3–4 SD/MI', levelHint: 'SD/MI', jpMinutes: 35, p5RatioHint: '~20% JP untuk Kokurikuler' },
  C: { grades: 'Kelas 5–6 SD/MI', levelHint: 'SD/MI', jpMinutes: 35, p5RatioHint: '~20% JP untuk Kokurikuler' },
  D: { grades: 'Kelas 7–9 SMP/MTs', levelHint: 'SMP/MTs', jpMinutes: 40, p5RatioHint: '~25% JP untuk Kokurikuler' },
  E: { grades: 'Kelas 10 SMA/MA/SMK', levelHint: 'SMA/MA/SMK', jpMinutes: 45, p5RatioHint: '~30% JP untuk Kokurikuler' },
  F: { grades: 'Kelas 11–12 SMA/MA/SMK', levelHint: 'SMA/MA/SMK', jpMinutes: 45, p5RatioHint: '~20–30% JP untuk Kokurikuler' },
};

export const MANDATORY_MODUL_AJAR_RULES = [
  'Identitas Perencanaan Pembelajaran (Satuan Pendidikan, Mapel, Fase/Kelas, Alokasi JP, dan 8 Dimensi Profil Lulusan sesuai Permendikdasmen 13/2025)',
  'Tujuan Pembelajaran (TP) yang diturunkan langsung dari Elemen & CP resmi BSKAP No. 046/H/KR/2025 Fase terkait',
  'Kerangka Pembelajaran Mendalam (Deep Learning): Praktik Pedagogis, Kemitraan Pembelajaran, Lingkungan Belajar, dan Pemanfaatan Digital',
  'Pengalaman Belajar Terstruktur berbasis prinsip Berkesadaran, Bermakna, dan Menggembirakan: tahapan Memahami → Mengaplikasi → Merefleksi (berdiferensiasi)',
  'Asesmen (Asesmen Awal/Diagnostik, Asesmen Proses/Formatif, Asesmen Akhir/Sumatif + Kriteria Ketercapaian Tujuan Pembelajaran / KKTP)',
  'Rencana Pengayaan & Remedial',
];

export const MANDATORY_RAPORT_ASSESSMENT_RULES = [
  'Gunakan bahasa Indonesia yang santun, objektif, empatik, dan memotivasi (Panduan Pembelajaran & Asesmen BSKAP Kemendikdasmen).',
  'Wajib menyebutkan apresiasi capaian tertinggi/keunggulan nyata siswa berdasarkan data nilai & kehadiran.',
  'Wajib menyebutkan area yang masih perlu pendampingan secara konstruktif (fokus pada langkah perbaikan di sekolah & rumah).',
  'DILARANG melabeli siswa dengan kata negatif/menghakimi (seperti: bodoh, malas, nakal, gagal, tidak mampu).',
  'Wajib selaras dengan bukti riil nilai, kehadiran (H/T/S/I/A), dan catatan guru yang tersedia — dilarang mengarang angka atau prestasi fiktif.',
];

export const FORBIDDEN_LABELING_WORDS = [
  'bodoh',
  'tolol',
  'malas',
  'nakal',
  'bebal',
  'gagal total',
  'tidak mampu belajar',
  'pemalas',
];

export const NATIONAL_CP_CATALOG: NationalCpEntry[] = [
  {
    subjectKey: 'matematika',
    subjectName: 'Matematika',
    aliases: ['matematika', 'mtk', 'matematika wajib', 'matematika peminatan', 'matematika tingkat lanjut'],
    phases: {
      D: {
        elements: ['Bilangan', 'Aljabar', 'Pengukuran', 'Geometri', 'Analisis Data dan Peluang'],
        coreScope: ['Bilangan Bulat & Rasional', 'Rasio & Proporsi', 'Persamaan & Pertidaksamaan Linear', 'Fungsi Linear', 'Teorema Pythagoras', 'Bangun Datar & Ruang', 'Statistika & Peluang'],
        cpSummary: 'Peserta didik mampu mengoperasikan bilangan rasional, memodelkan masalah aljabar linear, menerapkan sifat geometri bangun datar/ruang, serta menginterpretasi data dan peluang sederhana.',
      },
      E: {
        elements: ['Bilangan', 'Aljabar dan Fungsi', 'Geometri', 'Analisis Data dan Peluang'],
        coreScope: ['Eksponen dan Logaritma', 'Barisan dan Deret (Aritmetika & Geometri)', 'Vektor dan Operasinya', 'Trigonometri Dasar (Segitiga Siku-siku)', 'Sistem Persamaan & Pertidaksamaan Linear', 'Fungsi Kuadrat', 'Statistika (Ukuran Pemusatan & Penyebaran)', 'Peluang Kejadian Majemuk'],
        cpSummary: 'Pada akhir Fase E, peserta didik menggeneralisasi sifat eksponen & logaritma, menyelesaikan barisan/deret, memodelkan sistem persamaan & fungsi kuadrat, menerapkan trigonometri segitiga siku-siku, serta menganalisis data statistik dan peluang.',
      },
      F: {
        elements: ['Bilangan', 'Aljabar dan Fungsi', 'Geometri', 'Analisis Data dan Peluang', 'Kalkulus (Tingkat Lanjut)'],
        coreScope: ['Komposisi & Invers Fungsi', 'Lingkaran & Garis Singgung', 'Statistika Bivariat (Diagram Pencar & Regresi Linear)', 'Matriks & Transformasi Geometri', 'Kombinatorika & Peluang', 'Limit, Turunan, dan Integral (Tingkat Lanjut)'],
        cpSummary: 'Pada akhir Fase F, peserta didik memodelkan pinjaman/investasi bunga majemuk, mengoperasikan komposisi/invers fungsi, menerapkan teorema lingkaran, menganalisis data bivariat/regresi, serta kombinatorika dan peluang.',
      },
    },
  },
  {
    subjectKey: 'bahasa_indonesia',
    subjectName: 'Bahasa Indonesia',
    aliases: ['bahasa indonesia', 'b. indonesia', 'bindo', 'b indonesia'],
    phases: {
      D: {
        elements: ['Menyimak', 'Membaca dan Memirsa', 'Berbicara dan Mempresentasikan', 'Menulis'],
        coreScope: ['Teks Deskripsi', 'Teks Narasi/Cerita Fantasi', 'Teks Prosedur', 'Teks Laporan Hasil Observasi', 'Teks Berita', 'Teks Persuasi & Tanggapan', 'Teks Pidato & Puisi'],
        cpSummary: 'Peserta didik memahami informasi dari beragam teks lisan/tulis/audiovisual serta memproduksi teks deskripsi, narasi, prosedur, berita, dan persuasi secara santun dan efektif.',
      },
      E: {
        elements: ['Menyimak', 'Membaca dan Memirsa', 'Berbicara dan Mempresentasikan', 'Menulis'],
        coreScope: ['Teks Laporan Hasil Observasi (LHO)', 'Teks Anekdot', 'Teks Hikayat & Cerpen', 'Teks Negosiasi', 'Teks Biografi', 'Puisi dan Apresiasi Sastra'],
        cpSummary: 'Pada akhir Fase E, peserta didik mengevaluasi gagasan dari teks LHO, anekdot, hikayat, negosiasi, biografi, dan puisi, serta menyajikan gagasan kritis dalam bentuk lisan dan tulisan.',
      },
      F: {
        elements: ['Menyimak', 'Membaca dan Memirsa', 'Berbicara dan Mempresentasikan', 'Menulis'],
        coreScope: ['Teks Argumentasi & Berita', 'Cerpen Sejarah & Novel', 'Teks Prosedur Kompleks', 'Proposal & Karya Ilmiah', 'Drama & Resensi', 'Teks Editorial & Surat Lamaran Pekerjaan'],
        cpSummary: 'Pada akhir Fase F, peserta didik mengkritisi informasi dari teks argumentasi, karya ilmiah, teks sastra, dan editorial serta menulis karya ilmiah, resensi, dan gagasan berbasis data secara sistematis.',
      },
    },
  },
  {
    subjectKey: 'bahasa_inggris',
    subjectName: 'Bahasa Inggris',
    aliases: ['bahasa inggris', 'b. inggris', 'bing', 'english', 'bahasa inggris tingkat lanjut'],
    phases: {
      D: {
        elements: ['Menyimak–Berbicara', 'Membaca–Memirsa', 'Menulis–Mempresentasikan'],
        coreScope: ['Greeting & Self-Introduction', 'Descriptive Text', 'Recount Text', 'Procedure Text', 'Narrative Text', 'Report Text'],
        cpSummary: 'Peserta didik berinteraksi dalam konteks sehari-hari dan sekolah serta memahami/memproduksi teks deskriptif, recount, prosedur, narasi, dan report sederhana.',
      },
      E: {
        elements: ['Menyimak–Berbicara', 'Membaca–Memirsa', 'Menulis–Mempresentasikan'],
        coreScope: ['Recount Text (Sports/Events)', 'Descriptive Text (Great Athletes/Places)', 'Procedure Text (Healthy Life)', 'Exposition Text (Analytical/Hortatory)', 'Narrative Text (Fractured Stories)', 'Graffiti & Visual Literacy'],
        cpSummary: 'Pada akhir Fase E, peserta didik berkomunikasi efektif dalam bahasa Inggris untuk memahami dan memproduksi teks narasi, deskripsi, prosedur, eksposisi, dan recount lintas moda.',
      },
      F: {
        elements: ['Menyimak–Berbicara', 'Membaca–Memirsa', 'Menulis–Mempresentasikan'],
        coreScope: ['Digital Literacies & Narrative', 'Analytical Exposition', 'Hortatory Exposition', 'Discussion Text', 'Argumentative Essay', 'Application Letter & Caption'],
        cpSummary: 'Pada akhir Fase F, peserta didik mengkomunikasikan ide kompleks dan argumen kritis dalam bahasa Inggris melalui teks eksposisi, diskusi, dan esai argumentatif secara koheren.',
      },
    },
  },
  {
    subjectKey: 'fisika',
    subjectName: 'Fisika',
    aliases: ['fisika', 'ipa fisika'],
    phases: {
      E: {
        elements: ['Pemahaman Fisika', 'Keterampilan Proses'],
        coreScope: ['Pengukuran & Angka Penting dalam Kerja Ilmiah', 'Energi Terbarukan & Sumber Energi', 'Pemanasan Global & Perubahan Iklim', 'Penerapan Prinsip Fisika dalam Kehidupan'],
        cpSummary: 'Pada akhir Fase E, peserta didik menerapkan konsep pengukuran ilmiah, menganalisis transformasi energi terbarukan, dan mengevaluasi solusi pemanasan global melalui penyelidikan ilmiah.',
      },
      F: {
        elements: ['Pemahaman Fisika', 'Keterampilan Proses'],
        coreScope: ['Vektor', 'Kinematika Gerak Lurus & Parabola', 'Dinamika Gerak (Hukum Newton & Rotasi)', 'Fluida Statis & Dinamis', 'Gelombang, Bunyi & Cahaya', 'Suhu, Kalor & Termodinamika', 'Listrik Statis, Dinamis & Magnet', 'Fisika Modern & Relativitas'],
        cpSummary: 'Pada akhir Fase F, peserta didik menerapkan konsep vektor, kinematika, dinamika, fluida, gelombang, termodinamika, elektromagnetisme, dan fisika modern dalam pemecahan masalah dan praktikum.',
      },
    },
  },
  {
    subjectKey: 'kimia',
    subjectName: 'Kimia',
    aliases: ['kimia', 'ipa kimia'],
    phases: {
      E: {
        elements: ['Pemahaman Kimia', 'Keterampilan Proses'],
        coreScope: ['Kimia Hijau (Green Chemistry)', 'Struktur Atom & Nanoteknologi', 'Sistem Periodik Unsur', 'Hukum Dasar Kimia & Stoikiometri Sederhana'],
        cpSummary: 'Pada akhir Fase E, peserta didik memahami prinsip kimia hijau, struktur atom, nanoteknologi, dan menerapkan hukum dasar kimia dalam reaksi sehari-hari.',
      },
      F: {
        elements: ['Pemahaman Kimia', 'Keterampilan Proses'],
        coreScope: ['Ikatan Kimia & Bentuk Molekul', 'Stoikiometri Lanjut', 'Hidrokarbon & Minyak Bumi', 'Termokimia', 'Laju Reaksi & Kesetimbangan Kimia', 'Asam Basa, Larutan Penyangga & Hidrolisis', 'Elektrokimia & Kimia Unsur', 'Senyawa Karbon & Makromolekul'],
        cpSummary: 'Pada akhir Fase F, peserta didik menganalisis struktur molekul, stoikiometri, termokimia, kinetika, kesetimbangan, asam-basa, elektrokimia, dan senyawa organik secara eksperimental.',
      },
    },
  },
  {
    subjectKey: 'biologi',
    subjectName: 'Biologi',
    aliases: ['biologi', 'ipa biologi'],
    phases: {
      E: {
        elements: ['Pemahaman Biologi', 'Keterampilan Proses'],
        coreScope: ['Keanekaragaman Hayati & Klasifikasi', 'Virus dan Peranannya', 'Inovasi Teknologi Biologi (Bioteknologi)', 'Komponen Ekosistem & Perubahan Lingkungan'],
        cpSummary: 'Pada akhir Fase E, peserta didik menganalisis keanekaragaman hayati, struktur dan peranan virus, inovasi bioteknologi, serta interaksi ekosistem dan solusi perubahan lingkungan.',
      },
      F: {
        elements: ['Pemahaman Biologi', 'Keterampilan Proses'],
        coreScope: ['Struktur & Transport Sel', 'Struktur & Fungsi Jaringan Tumbuhan/Hewan', 'Sistem Organ Manusia (Gerak, Sirkulasi, Pencernaan, Pernapasan, Ekskresi, Koordinasi, Reproduksi, Imun)', 'Metabolisme & Enzim', 'Genetika, Pembelahan Sel & Hukum Mendel', 'Evolusi & Bioteknologi Modern'],
        cpSummary: 'Pada akhir Fase F, peserta didik mengaitkan struktur sel, sistem organ, metabolisme, pewarisan sifat, evolusi, dan bioteknologi modern untuk memecahkan isu kesehatan dan lingkungan.',
      },
    },
  },
  {
    subjectKey: 'ipa',
    subjectName: 'Ilmu Pengetahuan Alam (IPA)',
    aliases: ['ipa', 'ilmu pengetahuan alam', 'ipas'],
    phases: {
      C: {
        elements: ['Pemahaman IPAS', 'Keterampilan Proses'],
        coreScope: ['Cahaya & Bunyi', 'Ekosistem & Rantai Makanan', 'Listrik & Magnet Sederhana', 'Sistem Organ Tubuh', 'Tata Surya & Bumi'],
        cpSummary: 'Peserta didik memahami fenomena alam, ekosistem, energi, organ tubuh, dan tata surya melalui pengamatan dan percobaan sederhana.',
      },
      D: {
        elements: ['Pemahaman IPA', 'Keterampilan Proses'],
        coreScope: ['Hakikat Ilmu Sains & Pengukuran', 'Zat dan Perubahannya', 'Suhu, Kalor & Pemuaian', 'Gerak dan Gaya', 'Klasifikasi Makhluk Hidup & Ekologi', 'Sistem Organ Manusia', 'Getaran, Gelombang, Listrik & Magnet', 'Pewarisan Sifat & Bioteknologi'],
        cpSummary: 'Pada akhir Fase D, peserta didik menginvestigasi konsep pengukuran, zat, energi, gaya, ekosistem, sistem organ, listrik-magnet, dan pewarisan sifat secara ilmiah.',
      },
      E: {
        elements: ['Pemahaman IPA (Fisika, Kimia, Biologi)', 'Keterampilan Proses'],
        coreScope: ['Pengukuran Kerja Ilmiah', 'Virus & Keanekaragaman Hayati', 'Kimia Hijau & Hukum Dasar Kimia', 'Energi Terbarukan & Pemanasan Global'],
        cpSummary: 'Pada akhir Fase E, peserta didik memadukan konsep dasar Fisika, Kimia, dan Biologi untuk menjawab isu energi terbarukan, kesehatan, dan keberlanjutan lingkungan.',
      },
    },
  },
  {
    subjectKey: 'pai',
    subjectName: 'Pendidikan Agama Islam dan Budi Pekerti',
    aliases: ['pai', 'pendidikan agama islam', 'agama islam', 'pabp', 'alquran hadits', 'fiqih', 'akidah akhlak', 'ski'],
    phases: {
      D: {
        elements: ['Al-Qur’an dan Hadis', 'Akidah', 'Akhlak', 'Fikih', 'Sejarah Peradaban Islam'],
        coreScope: ['Tajwid & Ayat Pilihan', 'Iman kepada Kitab, Rasul & Hari Akhir', 'Akhlak Terpuji & Adab Pergaulan', 'Thaharah, Salat, Zakat & Puasa', 'Sejarah Bani Umayyah & Abbasiyah'],
        cpSummary: 'Peserta didik memahami ayat Al-Qur’an dan Hadis pilihan, mengokohkan akidah, membiasakan akhlak mulia, melaksanakan fikih ibadah, serta meneladani sejarah peradaban Islam.',
      },
      E: {
        elements: ['Al-Qur’an dan Hadis', 'Akidah', 'Akhlak', 'Fikih', 'Sejarah Peradaban Islam'],
        coreScope: ['Kompetisi dalam Kebaikan & Etos Kerja', 'Syubahul Iman (Cabang Iman)', 'Menghindari Foya-foya, Riya, Sum’ah, Takabur & Hasad', 'Asuransi, Bank & Koperasi Syariah', 'Masuknya Islam di Nusantara & Wali Songo'],
        cpSummary: 'Pada akhir Fase E, peserta didik menganalisis ayat etos kerja & pergaulan sehat, menerapkan cabang iman, akhlak bermedia, prinsip muamalah syariah, serta sejarah dakwah Islam di Indonesia.',
      },
      F: {
        elements: ['Al-Qur’an dan Hadis', 'Akidah', 'Akhlak', 'Fikih', 'Sejarah Peradaban Islam'],
        coreScope: ['Berpikir Kritis & Semangat IPTEK', 'Toleransi & Moderasi Beragama', 'Adab Menggunakan Media Sosial', 'Fikih Munakahat & Mawaris', 'Peradaban Islam Masa Modern & Organisasi Islam'],
        cpSummary: 'Pada akhir Fase F, peserta didik mengaktualisasikan berpikir kritis, moderasi beragama, akhlak digital, fikih keluarga/waris, dan kontribusi peradaban Islam modern.',
      },
    },
  },
  {
    subjectKey: 'pendidikan_pancasila',
    subjectName: 'Pendidikan Pancasila',
    aliases: ['pendidikan pancasila', 'ppkn', 'pkn', 'pancasila'],
    phases: {
      D: {
        elements: ['Pancasila', 'Undang-Undang Dasar NRI Tahun 1945', 'Bhinneka Tunggal Ika', 'Negara Kesatuan Republik Indonesia'],
        coreScope: ['Sejarah Kelahiran Pancasila', 'Norma & UUD 1945', 'Keberagaman Suku, Agama, Ras & Antargolongan', 'Wilayah NKRI & Bela Negara'],
        cpSummary: 'Peserta didik memahami nilai Pancasila, norma & konstitusi UUD 1945, menjaga kebinekaan, dan berpartisipasi aktif mempertahankan keutuhan NKRI.',
      },
      E: {
        elements: ['Pancasila', 'UUD NRI Tahun 1945', 'Bhinneka Tunggal Ika', 'NKRI'],
        coreScope: ['Pancasila sebagai Pemersatu Bangsa', 'Membangun Budaya Taat Hukum & Hierarki Perundang-undangan', 'Mengelola Kebinekaan sebagai Modal Sosial', 'Menjaga Keutuhan NKRI & Hak Kewajiban Warga Negara'],
        cpSummary: 'Pada akhir Fase E, peserta didik menerapkan nilai Pancasila dalam kehidupan bernegara, menganalisis hierarki hukum & UUD 1945, serta merawat kebinekaan dan kedaulatan NKRI.',
      },
      F: {
        elements: ['Pancasila', 'UUD NRI Tahun 1945', 'Bhinneka Tunggal Ika', 'NKRI'],
        coreScope: ['Pancasila sebagai Ideologi Terbuka & Globalisasi', 'Demokrasi Pancasila & Sistem Pemerintahan', 'Harmoni dalam Keberagaman', 'Pertahanan, Keamanan & Peran Indonesia di Dunia'],
        cpSummary: 'Pada akhir Fase F, peserta didik mengkaji implementasi Pancasila di era global, praktik demokrasi konstitusional, resolusi konflik kebinekaan, dan diplomasi NKRI.',
      },
    },
  },
  {
    subjectKey: 'ekonomi_ips',
    subjectName: 'Ekonomi / IPS',
    aliases: ['ekonomi', 'ips', 'ilmu pengetahuan sosial', 'akuntansi'],
    phases: {
      D: {
        elements: ['Pemahaman Konsep IPS', 'Keterampilan Proses'],
        coreScope: ['Keberagaman Lingkungan & Interaksi Sosial', 'Kegiatan Ekonomi & Kebutuhan Manusia', 'Pembangunan & Perubahan Sosial Budaya', 'Perdagangan Internasional'],
        cpSummary: 'Peserta didik menganalisis interaksi manusia dengan ruang, dinamika sosial budaya, dan kegiatan ekonomi dalam konteks lokal hingga global.',
      },
      E: {
        elements: ['Pemahaman Konsep Ekonomi', 'Keterampilan Proses'],
        coreScope: ['Konsep Dasar Ilmu Ekonomi & Kelangkaan', 'Kegiatan Ekonomi, Permintaan, Penawaran & Pasar', 'Lembaga Jasa Keuangan & OJK', 'Alat Pembayaran & Literasi Keuangan'],
        cpSummary: 'Pada akhir Fase E, peserta didik memahami kelangkaan, mekanisme pasar, peran lembaga keuangan, serta menerapkan literasi keuangan dalam pengambilan keputusan ekonomi.',
      },
      F: {
        elements: ['Pemahaman Konsep Ekonomi', 'Keterampilan Proses'],
        coreScope: ['Badan Usaha & Koperasi', 'Pendapatan Nasional & Kesenjangan Ekonomi', 'Ketenagakerjaan & Inflasi', 'Kebijakan Moneter & Fiskal', 'APBN/APBD & Perpajakan', 'Perdagangan Internasional & Akuntansi Dasar'],
        cpSummary: 'Pada akhir Fase F, peserta didik menganalisis indikator makroekonomi, kebijakan moneter-fiskal, perdagangan internasional, serta menyusun siklus akuntansi perusahaan jasa/dagang.',
      },
    },
  },
  {
    subjectKey: 'sosiologi',
    subjectName: 'Sosiologi',
    aliases: ['sosiologi'],
    phases: {
      E: {
        elements: ['Pemahaman Konsep Sosiologi', 'Keterampilan Proses'],
        coreScope: ['Fungsi Sosiologi & Gejala Sosial', 'Identitas Diri, Tindakan & Hubungan Sosial', 'Lembaga Sosial', 'Penelitian Sosial Sederhana'],
        cpSummary: 'Pada akhir Fase E, peserta didik memahami gejala sosial, interaksi dan lembaga sosial, serta melakukan penelitian sosial sederhana di lingkungan sekitar.',
      },
      F: {
        elements: ['Pemahaman Konsep Sosiologi', 'Keterampilan Proses'],
        coreScope: ['Kelompok Sosial & Permasalahan Sosial', 'Kesetaraan, Konflik & Integrasi Sosial', 'Perubahan Sosial & Globalisasi', 'Pemberdayaan Komunitas Berbasis Kearifan Lokal'],
        cpSummary: 'Pada akhir Fase F, peserta didik menganalisis dinamika kelompok, ketimpangan, konflik sosial, globalisasi, serta merancang aksi pemberdayaan komunitas.',
      },
    },
  },
  {
    subjectKey: 'geografi',
    subjectName: 'Geografi',
    aliases: ['geografi'],
    phases: {
      E: {
        elements: ['Pemahaman Konsep Geografi', 'Keterampilan Proses'],
        coreScope: ['Konsep Dasar & Pendekatan Geografi', 'Peta, Penginderaan Jauh & SIG', 'Penelitian Geografi', 'Dinamika Litosfer, Atmosfer & Hidrosfer'],
        cpSummary: 'Pada akhir Fase E, peserta didik menguasai konsep geografi, pemetaan/SIG, serta menganalisis fenomena geosfer (litosfer, atmosfer, hidrosfer) bagi kehidupan.',
      },
      F: {
        elements: ['Pemahaman Konsep Geografi', 'Keterampilan Proses'],
        coreScope: ['Posisi Strategis Indonesia & Sumber Daya Alam', 'Keanekaragaman Hayati & Ketahanan Pangan/Energi', 'Dinamika Kependudukan & Mitigasi Bencana', 'Pengembangan Wilayah, Tata Ruang & Kerja Sama Negara'],
        cpSummary: 'Pada akhir Fase F, peserta didik mengevaluasi potensi wilayah Indonesia, dinamika demografi, mitigasi bencana, dan pembangunan berkelanjutan berbasis data spasial.',
      },
    },
  },
  {
    subjectKey: 'sejarah',
    subjectName: 'Sejarah',
    aliases: ['sejarah', 'sejarah indonesia', 'sejarah peminatan'],
    phases: {
      E: {
        elements: ['Pemahaman Konsep Sejarah', 'Keterampilan Proses Sejarah'],
        coreScope: ['Pengantar Ilmu Sejarah & Penelitian Sejarah', 'Asal-usul Nenek Moyang & Jalur Rempah', 'Kerajaan Hindu-Buddha di Nusantara', 'Kerajaan Islam & Akulturasi Budaya'],
        cpSummary: 'Pada akhir Fase E, peserta didik memahami konsep diakronis/sinkronis sejarah serta menganalisis jalur rempah dan perkembangan kerajaan Hindu-Buddha hingga Islam di Nusantara.',
      },
      F: {
        elements: ['Pemahaman Konsep Sejarah', 'Keterampilan Proses Sejarah'],
        coreScope: ['Kolonialisme & Perlawanan Bangsa Indonesia', 'Pergerakan Nasional & Sumpah Pemuda', 'Pendudukan Jepang & Proklamasi Kemerdekaan', 'Perjuangan Mempertahankan Kemerdekaan', 'Demokrasi Liberal, Terpimpin, Orde Baru & Reformasi'],
        cpSummary: 'Pada akhir Fase F, peserta didik mengkaji secara kritis pergerakan nasional, kemerdekaan, dinamika politik-ekonomi Indonesia hingga Reformasi berbasis sumber sejarah.',
      },
    },
  },
  {
    subjectKey: 'koding_kka',
    subjectName: 'Koding dan Kecerdasan Artifisial (KKA)',
    aliases: [
      'koding dan kecerdasan artifisial',
      'koding & kecerdasan artifisial',
      'koding',
      'kecerdasan artifisial',
      'kka',
      'basic ai engineer',
      'basic ai engginer',
      'ai engineer',
      'artificial intelligence',
      'coding',
    ],
    phases: {
      C: {
        elements: ['Berpikir Komputasional', 'Literasi Digital', 'Literasi dan Etika Kecerdasan Artifisial', 'Pemanfaatan dan Pengembangan Kecerdasan Artifisial'],
        coreScope: ['Pemecahan Masalah & Pola Sehari-hari', 'Algoritma Sederhana & Koding Visual/Blok', 'Keamanan & Etika Digital Dasar', 'Pengenalan Konsep Kecerdasan Artifisial di Sekitar Kita'],
        cpSummary: 'Pada akhir Fase C (BSKAP 046/H/KR/2025), peserta didik mampu memecahkan masalah sederhana dengan berpikir komputasional, menyusun instruksi/koding visual dasar, serta mengenal konsep dan etika pemanfaatan KA secara aman.',
      },
      D: {
        elements: ['Berpikir Komputasional', 'Literasi Digital', 'Literasi dan Etika Kecerdasan Artifisial', 'Pemanfaatan dan Pengembangan Kecerdasan Artifisial'],
        coreScope: ['Dekomposisi, Abstraksi & Algoritma Terstruktur', 'Pemrograman Visual ke Teks Dasar', 'Cara Kerja Data & Mesin Belajar Sederhana', 'Etika, Bias, Privasi, dan Penggunaan KA Generatif yang Bertanggung Jawab'],
        cpSummary: 'Pada akhir Fase D (BSKAP 046/H/KR/2025), peserta didik merancang algoritma dan program sederhana, memahami peran data dalam sistem KA, serta menerapkan prinsip etika, verifikasi informasi, dan literasi KA.',
      },
      E: {
        elements: ['Berpikir Komputasional', 'Literasi Digital', 'Algoritma dan Pemrograman', 'Analisis Data', 'Literasi dan Etika Kecerdasan Artifisial', 'Pemanfaatan dan Pengembangan Kecerdasan Artifisial'],
        coreScope: ['Algoritma & Pemrograman Dasar (Python / JavaScript)', 'Pengolahan & Kurasi Data untuk KA', 'Rekayasa Prompt (Prompt Engineering) & Evaluasi Output KA Generatif', 'Konsep Machine Learning (Klasifikasi & Prediksi Dasar)', 'Etika, Hak Cipta, Bias Data, dan Keamanan Sistem KA', 'Proyek Prototipe Solusi Berbasis KA'],
        cpSummary: 'Pada akhir Fase E (BSKAP 046/H/KR/2025 & Permendikdasmen 13/2025), peserta didik mampu membangun program dasar, mengolah dataset sederhana, merancang prompt efektif, menganalisis prinsip kerja serta etika KA, dan membuat purwarupa solusi kontekstual.',
      },
      F: {
        elements: ['Berpikir Komputasional', 'Algoritma dan Pemrograman', 'Analisis Data', 'Literasi dan Etika Kecerdasan Artifisial', 'Pemanfaatan dan Pengembangan Kecerdasan Artifisial'],
        coreScope: ['Pemrograman Modular & Integrasi API/Model KA', 'Pipeline Data, Pelatihan & Evaluasi Model Machine Learning', 'Pengembangan Aplikasi Cerdas / Agen AI Sederhana', 'Audit Bias, Keamanan Siber, Privasi & Tata Kelola KA', 'Proyek Capstone Inovasi KA Lintas Bidang'],
        cpSummary: 'Pada akhir Fase F (BSKAP 046/H/KR/2025 & Permendikdasmen 13/2025), peserta didik merancang, mengimplementasikan, dan mengevaluasi solusi aplikasi berbasis koding dan kecerdasan artifisial secara etis, kritis, dan berdampak nyata.',
      },
    },
  },
  {
    subjectKey: 'informatika',
    subjectName: 'Informatika',
    aliases: ['informatika', 'tik', 'komputer', 'pemrograman'],
    phases: {
      D: {
        elements: ['Berpikir Komputasional', 'Teknologi Informasi dan Komunikasi', 'Sistem Komputer', 'Jaringan Komputer & Internet', 'Analisis Data', 'Algoritma & Pemrograman', 'Dampak Sosial Informatika'],
        coreScope: ['Berpikir Komputasional (Dekomposisi & Pola)', 'Aplikasi Perkantoran & Literasi Digital', 'Perangkat Keras/Lunak & Jaringan', 'Pengolahan Data Spreadsheet', 'Pemrograman Visual/Blok', 'Keamanan & Etika Digital'],
        cpSummary: 'Peserta didik menerapkan berpikir komputasional, mengolah data, memahami sistem komputer/jaringan, membuat program visual sederhana, serta beretika di ruang digital.',
      },
      E: {
        elements: ['Berpikir Komputasional', 'Literasi Digital', 'Analisis Data', 'Algoritma & Pemrograman', 'Dampak Sosial Informatika'],
        coreScope: ['Struktur Data & Algoritma Pencarian/Pengurutan', 'Integrasi Aplikasi Perkantoran', 'Sistem Komputer & Jaringan Internet', 'Analisis Data & Privasi', 'Pemrograman Prosedural (Python/C)', 'Praktik Lintas Bidang'],
        cpSummary: 'Pada akhir Fase E, peserta didik menerapkan strategi algoritmik, menganalisis data, menulis program prosedural, serta mengevaluasi dampak sosial teknologi digital.',
      },
      F: {
        elements: ['Berpikir Komputasional', 'Literasi Digital', 'Analisis Data', 'Algoritma & Pemrograman', 'Dampak Sosial Informatika'],
        coreScope: ['Algoritma Rekursif & Graf', 'Pengembangan Aplikasi Web/Basis Data', 'Keamanan Siber & Jaringan Lanjut', 'Kecerdasan Artifisial (AI) & Etika Data', 'Proyek Informatika Lintas Bidang'],
        cpSummary: 'Pada akhir Fase F, peserta didik merancang solusi komputasional kompleks, membangun aplikasi berbasis data, dan menerapkan prinsip keamanan serta etika kecerdasan artifisial.',
      },
    },
  },
  {
    subjectKey: 'pjok',
    subjectName: 'PJOK',
    aliases: ['pjok', 'penjas', 'penjasorkes', 'olahraga'],
    phases: {
      E: {
        elements: ['Terampil Bergerak', 'Belajar Melalui Gerak', 'Bergaya Hidup Aktif', 'Memilih Hidup yang Menyehatkan'],
        coreScope: ['Permainan Invasi, Net & Lapangan', 'Atletik & Bela Diri', 'Senam & Aktivitas Gerak Berirama', 'Kebugaran Jasmani', 'Kesehatan Reproduksi & Pencegahan Pergaulan Bebas'],
        cpSummary: 'Pada akhir Fase E, peserta didik merancang strategi gerak olahraga, mempraktikkan program kebugaran jasmani, dan menerapkan pola hidup sehat serta sportivitas.',
      },
      F: {
        elements: ['Terampil Bergerak', 'Belajar Melalui Gerak', 'Bergaya Hidup Aktif', 'Memilih Hidup yang Menyehatkan'],
        coreScope: ['Taktik & Strategi Permainan Olahraga', 'Program Latihan Kebugaran Mandiri', 'Aktivitas Air / Ritmik', 'Pola Makan Sehat & Pencegahan NAPZA/Penyakit'],
        cpSummary: 'Pada akhir Fase F, peserta didik mengevaluasi performa gerak dan merancang program kebugaran jasmani mandiri serta gaya hidup sehat jangka panjang.',
      },
    },
  },
  {
    subjectKey: 'seni_prakarya',
    subjectName: 'Seni Budaya & Prakarya (SBK / PKWU)',
    aliases: ['seni budaya', 'seni rupa', 'seni musik', 'seni tari', 'seni teater', 'prakarya', 'pkwu', 'sbk'],
    phases: {
      E: {
        elements: ['Mengalami', 'Menciptakan', 'Merefleksikan', 'Berpikir dan Bekerja Artistik', 'Berdampak'],
        coreScope: ['Apresiasi & Eksplorasi Karya Seni Nusantara', 'Desain & Produksi Kerajinan / Pengolahan / Rekayasa', 'Kewirausahaan & Pemasaran Produk Kreatif'],
        cpSummary: 'Pada akhir Fase E, peserta didik mengeksplorasi teknik berkarya seni/prakarya berbasis kearifan lokal, merefleksikan nilai estetis, dan merancang gagasan kewirausahaan kreatif.',
      },
      F: {
        elements: ['Mengalami', 'Menciptakan', 'Merefleksikan', 'Berpikir dan Bekerja Artistik', 'Berdampak'],
        coreScope: ['Penciptaan Karya Seni Orisinal & Pameran', 'Analisis Peluang Usaha & Prototipe Produk', 'Evaluasi & Pemasaran Digital Produk'],
        cpSummary: 'Pada akhir Fase F, peserta didik menciptakan karya artistik atau produk wirausaha inovatif yang berdampak positif bagi komunitas sekolah dan masyarakat.',
      },
    },
  },
];

export function findNationalCpReference(
  subject: string,
  phase: CurriculumPhase
): {
  matched: boolean;
  subjectName: string;
  phase: CurriculumPhase;
  elements: string[];
  coreScope: string[];
  cpSummary: string;
} {
  const norm = String(subject || '').toLowerCase().trim();
  for (const entry of NATIONAL_CP_CATALOG) {
    const isMatch = entry.aliases.some((alias) => norm === alias || norm.includes(alias) || alias.includes(norm));
    if (isMatch) {
      const phaseData = entry.phases[phase] || entry.phases.E || entry.phases.F || entry.phases.D || Object.values(entry.phases)[0];
      if (phaseData) {
        return {
          matched: true,
          subjectName: entry.subjectName,
          phase,
          elements: phaseData.elements,
          coreScope: phaseData.coreScope,
          cpSummary: phaseData.cpSummary,
        };
      }
    }
  }

  return {
    matched: false,
    subjectName: subject || 'Mata Pelajaran',
    phase,
    elements: ['Pemahaman Konsep', 'Keterampilan Proses / Penerapan'],
    coreScope: [],
    cpSummary: `Capaian Pembelajaran Fase ${phase} (${PHASE_DESCRIPTIONS[phase].grades}) mengacu pada Kurikulum Merdeka (Keputusan Kepala BSKAP No. 046/H/KR/2025 & Permendikdasmen No. 13 Tahun 2025).`,
  };
}
