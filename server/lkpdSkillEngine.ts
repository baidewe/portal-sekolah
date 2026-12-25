import {
  CANONICAL_SYNC_STAGES,
  INDONESIAN_EYD_GRAMMAR_RULE,
  PedagogicalStyleId,
  RppKktpRow,
  RppSyncId,
  StructuredRppDocument,
  buildScienceNotationRule,
} from './rppSkillEngine';
import {
  auditDocumentFormulas,
  deepSanitizeScienceObject,
} from './scienceTextSanitizer';

/**
 * EduOS Synced LKPD Specialist Skill Engine
 *
 * Generates a student-ready + teacher-key LKPD strictly paired 1-to-1 with a StructuredRppDocument
 * via the 5 GASING × BBL × Deep Learning Sync IDs (`STAGE_1_GATE` .. `STAGE_5_TRANSFER`),
 * including DIFF_SUPPORT Hint Box, Mindful Self-Assessment, Student-Friendly Success Criteria,
 * DIFF_ENRICHMENT Boss-Level Challenge, EYD V Indonesian grammar, and zero-error STEM equations.
 */

export interface LkpdHintBox {
  judul: string;
  langkahAwalTerisi: string;
  pertanyaanPenuntun: string;
}

export interface LkpdCekMandiri {
  instruksi: string;
  pernyataan: string[];
}

export interface LkpdTantanganLevelBos {
  judul: string;
  skenario: string;
  pertanyaanTantangan: string;
}

export interface LkpdStageItem {
  syncId: RppSyncId;
  judulTahap: string;
  estimasiMenit: number;
  statusPenilaian: 'Formatif (Non-Grading)' | 'Sumatif (Dinilai)';
  instruksiSiswa: string[];
  aktivitasAtauSoal: string[];
  ruangJawabanHint: string;
  hintBox?: LkpdHintBox | null;
  cekMandiri?: LkpdCekMandiri | null;
  kriteriaSukses?: string[];
  tantanganLevelBos?: LkpdTantanganLevelBos | null;
}

export interface LkpdTeacherAnswerKeyItem {
  syncId: RppSyncId;
  judulTahap: string;
  kunciAtauContohRespon: string[];
  catatanPenilaian: string;
}

export interface LkpdSyncAudit {
  allFiveSyncIdsPaired: boolean;
  timeAllocationMatchesRpp: boolean;
  formalFormulaDeferredToStage3: boolean;
  formativeSummativeSeparated: boolean;
  differentiationBoxesSynced: boolean;
  formulaTextClean: boolean;
  formulaIssues: string[];
}

export interface StructuredLkpdDocument {
  judulLkpd: string;
  pedagogicalStyle: PedagogicalStyleId;
  linkedRppTitle: string;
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
  };
  tujuanPembelajaran: string[];
  petunjukUmumSiswa: string[];
  alatDanBahan: string[];
  tahapanLkpd: LkpdStageItem[];
  peganganGuru: {
    kunciJawabanPerTahap: LkpdTeacherAnswerKeyItem[];
    rubrikSumatif: RppKktpRow[];
    catatanIntervensiDiffSupport: string;
    catatanPengayaanDiffEnrichment: string;
  };
  syncAudit: LkpdSyncAudit;
}

export function buildSyncedLkpdPrompt(
  rpp: StructuredRppDocument,
  teacherNotes?: string
): string {
  const style: PedagogicalStyleId = rpp.pedagogicalStyle || 'gasing_bbl_dl';
  const scienceRule = buildScienceNotationRule(rpp.identitas.mataPelajaran);

  const stageSummary = (rpp.pengalamanBelajar || [])
    .map((st, idx) => {
      const syncId = st.syncId || CANONICAL_SYNC_STAGES[idx]?.syncId || 'STAGE_1_GATE';
      return `- [${syncId}] ${st.tahap} (${st.durasiMenit} menit) | ${st.namaFaseGasing || ''}
  Aktivitas Guru: ${(st.aktivitasGuru || []).join(' ; ')}
  Aktivitas Murid: ${(st.aktivitasMurid || []).join(' ; ')}`;
    })
    .join('\n');

  const rubricSummary = (rpp.asesmen?.rubrikKktp || [])
    .map((r, i) => `${i + 1}. ${r.aspek}`)
    .join('\n');

  return `Anda adalah Pakar Perancang Lembar Kerja Peserta Didik (LKPD) Indonesia yang menyusun LKPD TERSINKRONISASI 100% dengan RPP Guru berbasis standar sekolah GASING × Brain-Based Learning (BBL) × Deep Learning.

RPP SUMBER (WAJIB DISINKRONKAN 1-TO-1 — JANGAN MENYIMPANG DARI RPP INI):
- Judul RPP: ${rpp.judulRpp}
- Satuan Pendidikan: ${rpp.identitas.satuanPendidikan}
- Mata Pelajaran / Kelas / Fase: ${rpp.identitas.mataPelajaran} / ${rpp.identitas.kelas} / Fase ${rpp.identitas.fase}
- Semester / Tahun Pelajaran: ${rpp.identitas.semester} / ${rpp.identitas.tahunPelajaran}
- Pertemuan ke-${rpp.identitas.pertemuanKe} | Alokasi Waktu WAJIB SAMA: ${rpp.identitas.alokasiWaktuLabel}
- Tujuan Pembelajaran (TP) WAJIB PERSIS SAMA:
${(rpp.desainPembelajaran?.tujuanPembelajaran || []).map((tp, i) => `  ${i + 1}. ${tp}`).join('\n')}
- Pemahaman Bermakna: ${rpp.desainPembelajaran?.pemahamanBermakna || '-'}
- Alur 5 Tahap RPP:
${stageSummary}
- Diferensiasi RPP:
  * DIFF_SUPPORT (Perlu Bimbingan): ${rpp.diferensiasi?.perluBimbingan || '-'}
  * Cukup: ${rpp.diferensiasi?.cukup || '-'}
  * DIFF_ENRICHMENT (Mahir): ${rpp.diferensiasi?.mahir || '-'}
- Kriteria Rubrik Sumatif STAGE_5 di RPP:
${rubricSummary}
${teacherNotes ? `- Catatan Tambahan Guru untuk LKPD: "${teacherNotes}"` : ''}

ATURAN SINKRONISASI KETAT RPP ↔ LKPD (WAJIB DIPENUHI SELURUHNYA):
1. Semua 5 Sync ID ("STAGE_1_GATE", "STAGE_2_CONCRETE", "STAGE_3_ABSTRACT", "STAGE_4_REFLEX", "STAGE_5_TRANSFER") WAJIB muncul berurutan dengan durasi menit SAMA PERSIS seperti di RPP.
2. STAGE_1_GATE (Formatif — Non-Grading): Aktivitas pemanasan / cek titik kritis prasyarat yang ramah dan aman psikologis (BBL). DILARANG mencantumkan rumus formal di STAGE_1_GATE.
3. STAGE_2_CONCRETE (Formatif — Non-Grading): Eksplorasi konkret, analogi, tabel pengamatan, atau pola visual. DILARANG mencantumkan rumus formal di STAGE_2_CONCRETE. WAJIB menyertakan "hintBox" (Kotak Bantuan / DIFF_SUPPORT) berisi 1 contoh awal yang sudah terisi sebagian (worked example).
4. STAGE_3_ABSTRACT (Formatif — Non-Grading): Rumus, persamaan, atau kaidah formal BARU DIKENALKAN DI SINI sebagai formalisasi pola dari STAGE_2. WAJIB menyertakan "hintBox" (Kotak Bantuan / DIFF_SUPPORT) dengan langkah awal terisi sebagian agar siswa tidak buntu.
5. STAGE_4_REFLEX (Formatif — Non-Grading): Latihan mencongak / rapid intuition singkat (5–8 butir cepat tanpa skor rapor) + WAJIB menyertakan "cekMandiri" (self-assessment 3–4 pernyataan sadar belajar — DL: Mindful).
6. STAGE_5_TRANSFER (Sumatif — Dinilai): Misi Dunia Nyata (studi kasus autentik kontekstual) + permintaan menuliskan argumen & refleksi 1 kalimat. WAJIB menyertakan:
   - "kriteriaSukses": 3 poin versi ringkas berbahasa ramah siswa yang diturunkan langsung dari 3 kriteria Rubrik Sumatif RPP (ditampilkan di atas kotak Misi Dunia Nyata).
   - "tantanganLevelBos" (DIFF_ENRICHMENT): 1 soal terbuka lintas konteks atau prediksi perubahan variabel (bukan soal rutin dengan angka lebih besar).
7. Versi Siswa ("tahapanLkpd") TIDAK BOLEH membocorkan kunci jawaban! Seluruh kunci jawaban, contoh respons ideal, dan panduan penilaian WAJIB diletakkan hanya di objek "peganganGuru".

${INDONESIAN_EYD_GRAMMAR_RULE}${scienceRule}

KEMBALIKAN JSON MURNI (tanpa markdown codefence) dengan skema PERSIS berikut:
{
  "judulLkpd": "LKPD: [Judul spesifik sesuai topik RPP & EYD V]",
  "petunjukUmumSiswa": [
    "Bacalah tujuan pembelajaran dan setiap instruksi tahap dengan saksama.",
    "Tahap 1 hingga Tahap 4 adalah ruang belajar dan berlatih tanpa tekanan nilai; jangan takut mencoba.",
    "Gunakan Kotak Bantuan (Hint Box) pada Tahap 2 atau Tahap 3 apabila mengalami kesulitan."
  ],
  "alatDanBahan": ["Alat tulis", "Buku catatan", "..."],
  "tahapanLkpd": [
    {
      "syncId": "STAGE_1_GATE",
      "judulTahap": "Tahap 1: Gerbang Prasyarat & Cek Titik Kritis",
      "estimasiMenit": 10,
      "statusPenilaian": "Formatif (Non-Grading)",
      "instruksiSiswa": ["Instruksi jelas ramah siswa (EYD V)"],
      "aktivitasAtauSoal": ["Soal/aktivitas prasyarat 1 (tanpa rumus formal)", "Soal/aktivitas prasyarat 2"],
      "ruangJawabanHint": "Tuliskan jawaban singkatmu pada kotak ini."
    },
    {
      "syncId": "STAGE_2_CONCRETE",
      "judulTahap": "Tahap 2: Eksplorasi Konkret & Menemukan Pola",
      "estimasiMenit": 20,
      "statusPenilaian": "Formatif (Non-Grading)",
      "instruksiSiswa": ["..."],
      "aktivitasAtauSoal": ["Aktivitas/pengamatan konkret 1 (tanpa rumus formal)", "Pertanyaan penemuan pola 2"],
      "ruangJawabanHint": "Catat hasil pengamatan pola yang kamu temukan.",
      "hintBox": {
        "judul": "Kotak Bantuan (DIFF_SUPPORT) — Contoh Terisi Sebagian",
        "langkahAwalTerisi": "Langkah 1 sudah terisi sebagai pijakan awal...",
        "pertanyaanPenuntun": "Dari langkah awal tersebut, pola apa yang kamu lihat pada langkah berikutnya?"
      }
    },
    {
      "syncId": "STAGE_3_ABSTRACT",
      "judulTahap": "Tahap 3: Abstraksi Konsep & Rumus/Kaidah Formal",
      "estimasiMenit": 25,
      "statusPenilaian": "Formatif (Non-Grading)",
      "instruksiSiswa": ["..."],
      "aktivitasAtauSoal": ["Formalisasi konsep/rumus dari pola Tahap 2 (rumus baru muncul di sini)", "Latihan terbimbing 1", "Latihan terbimbing 2"],
      "ruangJawabanHint": "Tuliskan langkah penyelesaianmu secara runtut.",
      "hintBox": {
        "judul": "Kotak Bantuan (DIFF_SUPPORT) — Contoh Terisi Sebagian",
        "langkahAwalTerisi": "Diketahui ... Langkah substitusi awal: ...",
        "pertanyaanPenuntun": "Lanjutkan perhitungan dari baris terakhir di atas."
      }
    },
    {
      "syncId": "STAGE_4_REFLEX",
      "judulTahap": "Tahap 4: Latihan Cepat (Mencongak) & Cek Mandiri",
      "estimasiMenit": 15,
      "statusPenilaian": "Formatif (Non-Grading)",
      "instruksiSiswa": ["Jawablah dengan cepat dan percaya diri tanpa takut salah."],
      "aktivitasAtauSoal": ["Butir cepat 1", "Butir cepat 2", "Butir cepat 3", "Butir cepat 4", "Butir cepat 5"],
      "ruangJawabanHint": "Isi jawaban cepat secara langsung.",
      "cekMandiri": {
        "instruksi": "Berilah tanda centang (✓) pada kolom yang paling menggambarkan pemahamanmu saat ini (Belum Paham | Mulai Paham | Sangat Paham).",
        "pernyataan": [
          "Saya memahami pola konkret sebelum menggunakan rumus/aturan.",
          "Saya dapat menerapkan konsep/rumus secara tepat tanpa bingung langkah.",
          "Saya siap mengerjakan Misi Dunia Nyata pada Tahap 5."
        ]
      }
    },
    {
      "syncId": "STAGE_5_TRANSFER",
      "judulTahap": "Tahap 5: Misi Dunia Nyata & Refleksi 1 Kalimat",
      "estimasiMenit": 20,
      "statusPenilaian": "Sumatif (Dinilai)",
      "kriteriaSukses": [
        "Konsep dan langkah perhitunganku tepat sesuai aturan di Tahap 3.",
        "Aku mampu memakai konsep ini untuk menyelesaikan masalah nyata dengan alasan yang masuk akal.",
        "Aku menuliskan penjelasan proses berpikirku secara jelas dan refleksi 1 kalimat yang jujur."
      ],
      "instruksiSiswa": ["Baca Kriteria Sukses di atas terlebih dahulu, lalu selesaikan Misi Dunia Nyata berikut."],
      "aktivitasAtauSoal": [
        "Studi Kasus Misi Dunia Nyata (kontekstual, terukur, akurat)",
        "Jelaskan alasan pengambilan keputusanmu secara logis.",
        "Refleksi 1 Kalimat (Mindful): Tuliskan satu kalimat tentang hal paling bermakna yang kamu pelajari hari ini."
      ],
      "ruangJawabanHint": "Tuliskan analisis, jawaban lengkap, alasan, dan refleksi 1 kalimat di lembar jawaban.",
      "tantanganLevelBos": {
        "judul": "Tantangan Level Bos (Opsional — DIFF_ENRICHMENT)",
        "skenario": "Skenario lintas konteks / perubahan variabel dari Misi Dunia Nyata...",
        "pertanyaanTantangan": "Prediksikan dampaknya atau rancang satu soal balik (reverse problem) beserta pembuktiannya!"
      }
    }
  ],
  "peganganGuru": {
    "kunciJawabanPerTahap": [
      {
        "syncId": "STAGE_1_GATE",
        "judulTahap": "Tahap 1: Gerbang Prasyarat & Cek Titik Kritis",
        "kunciAtauContohRespon": ["Kunci/contoh respons 1", "Kunci/contoh respons 2"],
        "catatanPenilaian": "Non-grading; jika peserta didik gagal di sini, aktifkan intervensi DIFF_SUPPORT 3–5 menit."
      },
      {
        "syncId": "STAGE_2_CONCRETE",
        "judulTahap": "Tahap 2: Eksplorasi Konkret & Menemukan Pola",
        "kunciAtauContohRespon": ["..."],
        "catatanPenilaian": "Non-grading; pantau observasi pola."
      },
      {
        "syncId": "STAGE_3_ABSTRACT",
        "judulTahap": "Tahap 3: Abstraksi Konsep & Rumus/Kaidah Formal",
        "kunciAtauContohRespon": ["..."],
        "catatanPenilaian": "Non-grading; pastikan rumus/notasi dipahami dari pola konkret."
      },
      {
        "syncId": "STAGE_4_REFLEX",
        "judulTahap": "Tahap 4: Latihan Cepat (Mencongak) & Cek Mandiri",
        "kunciAtauContohRespon": ["..."],
        "catatanPenilaian": "Non-grading; murid yang tuntas 100% dalam separuh waktu diarahkan ke peran Konsultan Kelompok / Tantangan Level Bos."
      },
      {
        "syncId": "STAGE_5_TRANSFER",
        "judulTahap": "Tahap 5: Misi Dunia Nyata & Refleksi 1 Kalimat",
        "kunciAtauContohRespon": ["Penyelesaian lengkap Misi Dunia Nyata...", "Contoh refleksi 1 kalimat bermakna...", "Panduan jawaban Tantangan Level Bos..."],
        "catatanPenilaian": "Sumatif (Grading) menggunakan Rubrik Analitik 4 Level yang tersinkron dengan RPP."
      }
    ],
    "catatanIntervensiDiffSupport": "Panduan teknis guru menggunakan Kotak Bantuan & langkah mikro 3–5 menit.",
    "catatanPengayaanDiffEnrichment": "Panduan guru memfasilitasi Konsultan Kelompok & Tantangan Level Bos."
  }
}
Gaya aktif: ${style}. Kembalikan JSON valid saja.`;
}

export function validateAndNormalizeStructuredLkpd(
  rawJson: any,
  rpp: StructuredRppDocument
): StructuredLkpdDocument {
  const sanitized = deepSanitizeScienceObject(rawJson || {});
  const style: PedagogicalStyleId = rpp.pedagogicalStyle || 'gasing_bbl_dl';

  const rawStages: any[] = Array.isArray(sanitized?.tahapanLkpd) ? sanitized.tahapanLkpd : [];
  const stageBySync = new Map<string, any>();
  for (const st of rawStages) {
    const sid = String(st?.syncId || '').trim().toUpperCase();
    if (sid) stageBySync.set(sid, st);
  }

  const tahapanLkpd: LkpdStageItem[] = CANONICAL_SYNC_STAGES.map((canonical, idx) => {
    const rppStage = rpp.pengalamanBelajar?.[idx];
    const src = stageBySync.get(canonical.syncId) || rawStages[idx] || {};
    const isSummative = canonical.syncId === 'STAGE_5_TRANSFER';
    const rppDuration = Number(rppStage?.durasiMenit || 15);

    const instruksiSiswa = Array.isArray(src.instruksiSiswa)
      ? src.instruksiSiswa.map(String).filter(Boolean)
      : [`Ikuti kegiatan ${canonical.namaFaseGasing} sesuai arahan guru.`];

    const aktivitasAtauSoal = Array.isArray(src.aktivitasAtauSoal)
      ? src.aktivitasAtauSoal.map(String).filter(Boolean)
      : rppStage?.aktivitasMurid?.length
        ? rppStage.aktivitasMurid
        : [`Kerjakan aktivitas ${canonical.namaFaseGasing} dengan cermat.`];

    const item: LkpdStageItem = {
      syncId: canonical.syncId,
      judulTahap: String(src.judulTahap || `Tahap ${idx + 1}: ${canonical.namaFaseGasing}`),
      estimasiMenit: rppDuration,
      statusPenilaian: isSummative ? 'Sumatif (Dinilai)' : 'Formatif (Non-Grading)',
      instruksiSiswa,
      aktivitasAtauSoal,
      ruangJawabanHint: String(
        src.ruangJawabanHint ||
          (isSummative
            ? 'Tuliskan penyelesaian lengkap, alasan pengambilan keputusan, dan refleksi 1 kalimat pada ruang jawaban.'
            : 'Tuliskan hasil pengamatan atau jawabanmu secara ringkas dan jelas.')
      ),
    };

    // Guarantee DIFF_SUPPORT Hint Box at STAGE_2_CONCRETE and STAGE_3_ABSTRACT
    if (canonical.syncId === 'STAGE_2_CONCRETE' || canonical.syncId === 'STAGE_3_ABSTRACT') {
      const hb = src.hintBox;
      item.hintBox = {
        judul: String(hb?.judul || 'Kotak Bantuan (Hint Box — DIFF_SUPPORT)'),
        langkahAwalTerisi: String(
          hb?.langkahAwalTerisi ||
            'Contoh langkah awal terisi sebagian: identifikasi data utama yang diketahui terlebih dahulu, lalu amati pola perubahannya secara bertahap.'
        ),
        pertanyaanPenuntun: String(
          hb?.pertanyaanPenuntun ||
            'Berdasarkan langkah awal di atas, langkah sederhana apa yang dapat kamu lanjutkan sekarang?'
        ),
      };
    }

    // Guarantee Mindful Self-Assessment at STAGE_4_REFLEX (or STAGE_3 if provided)
    if (canonical.syncId === 'STAGE_4_REFLEX') {
      const cm = src.cekMandiri;
      item.cekMandiri = {
        instruksi: String(
          cm?.instruksi ||
            'Beri tanda centang (✓) sesuai kondisi pemahamanmu saat ini (Belum Paham | Mulai Paham | Sangat Paham). Cek ini tidak memengaruhi nilai rapor.'
        ),
        pernyataan:
          Array.isArray(cm?.pernyataan) && cm.pernyataan.length > 0
            ? cm.pernyataan.map(String).filter(Boolean)
            : [
                'Saya dapat memahami pola dasar dari contoh konkret pada Tahap 2.',
                'Saya mampu menerapkan konsep atau aturan formal pada Tahap 3 dengan runtut.',
                'Saya siap menyelesaikan Misi Dunia Nyata pada Tahap 5.',
              ],
      };
    }

    // Guarantee Student-Friendly Success Criteria & Boss-Level Challenge at STAGE_5_TRANSFER
    if (isSummative) {
      item.kriteriaSukses =
        Array.isArray(src.kriteriaSukses) && src.kriteriaSukses.length > 0
          ? src.kriteriaSukses.map(String).filter(Boolean)
          : [
              'Konsep, pola, dan langkah penyelesaian yang saya gunakan tepat sesuai materi Tahap 3.',
              'Saya berhasil menggunakan konsep untuk memecahkan studi kasus dunia nyata secara logis.',
              'Saya menjelaskan alasan keputusan dengan jelas dan menuliskan refleksi 1 kalimat yang jujur.',
            ];

      const bos = src.tantanganLevelBos;
      item.tantanganLevelBos = {
        judul: String(bos?.judul || 'Tantangan Level Bos (Opsional — DIFF_ENRICHMENT)'),
        skenario: String(
          bos?.skenario ||
            'Jika salah satu kondisi atau variabel utama pada Misi Dunia Nyata di atas diubah, situasi baru akan muncul.'
        ),
        pertanyaanTantangan: String(
          bos?.pertanyaanTantangan ||
            'Prediksikan perubahan hasil yang terjadi beserta pembuktiannya, atau rancanglah satu soal balik (reverse problem) untuk teman kelompokmu!'
        ),
      };
    }

    return item;
  });

  // Normalize Teacher Answer Key (Pegangan Guru) per Sync ID
  const rawKeys: any[] = Array.isArray(sanitized?.peganganGuru?.kunciJawabanPerTahap)
    ? sanitized.peganganGuru.kunciJawabanPerTahap
    : [];
  const keyBySync = new Map<string, any>();
  for (const k of rawKeys) {
    const sid = String(k?.syncId || '').trim().toUpperCase();
    if (sid) keyBySync.set(sid, k);
  }

  const kunciJawabanPerTahap: LkpdTeacherAnswerKeyItem[] = tahapanLkpd.map((st, idx) => {
    const srcKey = keyBySync.get(st.syncId) || rawKeys[idx] || {};
    const responses = Array.isArray(srcKey.kunciAtauContohRespon)
      ? srcKey.kunciAtauContohRespon.map(String).filter(Boolean)
      : ['Contoh respons kunci diselaraskan dengan aktivitas peserta didik pada tahap ini.'];
    return {
      syncId: st.syncId,
      judulTahap: st.judulTahap,
      kunciAtauContohRespon: responses,
      catatanPenilaian: String(
        srcKey.catatanPenilaian ||
          (st.syncId === 'STAGE_5_TRANSFER'
            ? 'Sumatif (Grading): nilai menggunakan Rubrik Analitik 4 Level.'
            : 'Formatif (Non-Grading): gunakan untuk pemetaan cepat dan umpan balik langsung.')
      ),
    };
  });

  const lkpdDoc: StructuredLkpdDocument = deepSanitizeScienceObject({
    judulLkpd: String(
      sanitized?.judulLkpd || `LKPD Tersinkron: ${rpp.judulRpp.replace(/^Perencanaan Pembelajaran[^:]*:\s*/i, '')}`
    ),
    pedagogicalStyle: style,
    linkedRppTitle: rpp.judulRpp,
    identitas: {
      satuanPendidikan: rpp.identitas.satuanPendidikan,
      mataPelajaran: rpp.identitas.mataPelajaran,
      fase: rpp.identitas.fase,
      kelas: rpp.identitas.kelas,
      semester: rpp.identitas.semester,
      tahunPelajaran: rpp.identitas.tahunPelajaran,
      pertemuanKe: rpp.identitas.pertemuanKe,
      alokasiWaktuLabel: rpp.identitas.alokasiWaktuLabel,
      totalMenit: rpp.identitas.totalMenit,
      jpCount: rpp.identitas.jpCount,
      namaGuru: rpp.identitas.namaGuru,
      kepalaSekolah: rpp.identitas.kepalaSekolah,
    },
    // Lock TP 100% verbatim to RPP
    tujuanPembelajaran:
      Array.isArray(rpp.desainPembelajaran?.tujuanPembelajaran) &&
      rpp.desainPembelajaran.tujuanPembelajaran.length > 0
        ? [...rpp.desainPembelajaran.tujuanPembelajaran]
        : ['Peserta didik mampu memahami dan menerapkan konsep pembelajaran pada konteks nyata.'],
    petunjukUmumSiswa:
      Array.isArray(sanitized?.petunjukUmumSiswa) && sanitized.petunjukUmumSiswa.length > 0
        ? sanitized.petunjukUmumSiswa.map(String).filter(Boolean)
        : [
            'Tuliskan identitas dirimu secara lengkap pada kolom yang tersedia.',
            'Tahap 1 hingga Tahap 4 adalah ruang belajar tanpa tekanan nilai rapor; beranilah mencoba dan bertanya.',
            'Gunakan Kotak Bantuan (Hint Box) di Tahap 2 atau Tahap 3 apabila kamu membutuhkan pijakan awal.',
            'Baca Kriteria Sukses sebelum mengerjakan Misi Dunia Nyata pada Tahap 5.',
          ],
    alatDanBahan:
      Array.isArray(sanitized?.alatDanBahan) && sanitized.alatDanBahan.length > 0
        ? sanitized.alatDanBahan.map(String).filter(Boolean)
        : ['Alat tulis', 'Buku catatan', 'Lembar LKPD ini'],
    tahapanLkpd,
    peganganGuru: {
      kunciJawabanPerTahap,
      rubrikSumatif: Array.isArray(rpp.asesmen?.rubrikKktp) ? [...rpp.asesmen.rubrikKktp] : [],
      catatanIntervensiDiffSupport: String(
        sanitized?.peganganGuru?.catatanIntervensiDiffSupport || rpp.diferensiasi?.perluBimbingan || ''
      ),
      catatanPengayaanDiffEnrichment: String(
        sanitized?.peganganGuru?.catatanPengayaanDiffEnrichment || rpp.diferensiasi?.mahir || ''
      ),
    },
    syncAudit: {
      allFiveSyncIdsPaired: false,
      timeAllocationMatchesRpp: false,
      formalFormulaDeferredToStage3: true,
      formativeSummativeSeparated: false,
      differentiationBoxesSynced: false,
      formulaTextClean: true,
      formulaIssues: [],
    },
  });

  // Compute deterministic Sync Audit matching the 5 YAML output_validation_checklist checks + formula cleanliness
  const allFiveSyncIdsPaired = CANONICAL_SYNC_STAGES.every(
    (c, i) =>
      lkpdDoc.tahapanLkpd[i]?.syncId === c.syncId &&
      (rpp.pengalamanBelajar?.[i]?.syncId || c.syncId) === c.syncId
  );

  const lkpdTotalMin = lkpdDoc.tahapanLkpd.reduce((s, st) => s + st.estimasiMenit, 0);
  const rppTotalMin = (rpp.pengalamanBelajar || []).reduce((s, st) => s + Number(st.durasiMenit || 0), 0);
  const timeAllocationMatchesRpp = lkpdTotalMin === rppTotalMin && lkpdTotalMin === rpp.identitas.totalMenit;

  // Heuristic check: STAGE_1_GATE & STAGE_2_CONCRETE should not introduce display math `$$` or `\frac`
  const stage1And2Text = [
    ...(lkpdDoc.tahapanLkpd[0]?.aktivitasAtauSoal || []),
    ...(lkpdDoc.tahapanLkpd[1]?.aktivitasAtauSoal || []),
  ].join(' ');
  const formalFormulaDeferredToStage3 = !/\$\$|\\frac|\\dfrac|\\int|\\sum/.test(stage1And2Text);

  const formativeSummativeSeparated =
    lkpdDoc.tahapanLkpd.slice(0, 4).every((st) => st.statusPenilaian === 'Formatif (Non-Grading)') &&
    lkpdDoc.tahapanLkpd[4]?.statusPenilaian === 'Sumatif (Dinilai)' &&
    lkpdDoc.peganganGuru.rubrikSumatif.length >= 3;

  const differentiationBoxesSynced =
    Boolean(lkpdDoc.tahapanLkpd[1]?.hintBox) &&
    Boolean(lkpdDoc.tahapanLkpd[2]?.hintBox) &&
    Boolean(lkpdDoc.tahapanLkpd[3]?.cekMandiri) &&
    Boolean(lkpdDoc.tahapanLkpd[4]?.kriteriaSukses?.length) &&
    Boolean(lkpdDoc.tahapanLkpd[4]?.tantanganLevelBos);

  const formulaIssues = auditDocumentFormulas(lkpdDoc);

  lkpdDoc.syncAudit = {
    allFiveSyncIdsPaired,
    timeAllocationMatchesRpp,
    formalFormulaDeferredToStage3,
    formativeSummativeSeparated,
    differentiationBoxesSynced,
    formulaTextClean: formulaIssues.length === 0,
    formulaIssues,
  };

  return lkpdDoc;
}
