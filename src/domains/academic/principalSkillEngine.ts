import {
  type ActionTargetRole,
  type PrincipalExecutiveSnapshot,
  serializeExecutiveSnapshotForAi,
} from './principalExecutiveAnalytics';

/**
 * Lapis 2 — Principal Executive AI Skill Engine (Pure Types, Prompts, Validators & Virtual Grounded Fallback)
 *
 * Strictly On-Demand (zero background loops). Every skill consumes the compact Lapis 1
 * deterministic evidence packet (~600-800 tokens) and enforces strict grounding so Gemini
 * never hallucinates metrics, teacher names, class names, or compliance rates.
 */

export type PrincipalAiSkillId =
  | 'executive_audit'
  | 'role_action_plan'
  | 'coaching_memo'
  | 'executive_qa';

export interface PrincipalAiSkillMeta {
  id: PrincipalAiSkillId;
  label: string;
  shortLabel: string;
  description: string;
}

export const PRINCIPAL_AI_SKILLS: PrincipalAiSkillMeta[] = [
  {
    id: 'executive_audit',
    label: 'Audit Kesehatan 4 Pilar',
    shortLabel: 'Audit 4 Pilar',
    description: 'Evaluasi menyeluruh kinerja KBM, siswa, kurikulum, dan TU bulan berjalan.',
  },
  {
    id: 'role_action_plan',
    label: 'Rencana Tindak Lanjut per Role',
    shortLabel: 'RTL per Role',
    description: 'Matriks instruksi prioritas, tenggat, dan KPI untuk tiap wakil & unit.',
  },
  {
    id: 'coaching_memo',
    label: 'Draft Memo Arahan Dinas',
    shortLabel: 'Draft Memo',
    description: 'Naskah memo pembinaan formal & konstruktif siap salin ke tim sekolah.',
  },
  {
    id: 'executive_qa',
    label: 'Tanya Data Operasional',
    shortLabel: 'Tanya Data',
    description: 'Tanyakan kondisi operasional sekolah secara bebas berbasis data nyata.',
  },
];

export const VALID_PRINCIPAL_SKILLS = new Set<PrincipalAiSkillId>([
  'executive_audit',
  'role_action_plan',
  'coaching_memo',
  'executive_qa',
]);

export const VALID_ACTION_ROLES: ActionTargetRole[] = [
  'Waka Kurikulum',
  'Guru & Wali Kelas',
  'Guru Piket',
  'Tata Usaha & Bendahara',
  'Kepala Sekolah',
];

export interface PrincipalAiActionItem {
  targetRole: ActionTargetRole;
  priority: 'tinggi' | 'sedang' | 'rutin';
  action: string;
  deadline: string;
  kpi: string;
}

export interface PrincipalAiMemoDraft {
  subject: string;
  recipient: string;
  body: string;
}

export interface PrincipalAiResult {
  skillId: PrincipalAiSkillId;
  monthYm: string;
  schoolName: string;
  generatedAt: number;
  model: string;
  question?: string;
  targetRoleFilter?: string;
  headline: string;
  executiveSummary: string;
  keyFindings: string[];
  actionPlan: PrincipalAiActionItem[];
  memoDraft?: PrincipalAiMemoDraft;
  directAnswer?: string;
}

export interface PrincipalAiReportRecord {
  id: string;
  tenantId: string;
  monthYm: string;
  skillId: PrincipalAiSkillId;
  createdByUid?: string;
  createdByName?: string;
  createdAt: number;
  overallHealthScore: number | null;
  result: PrincipalAiResult;
}

export interface BuildPrincipalSkillPromptOptions {
  snapshot: PrincipalExecutiveSnapshot;
  skillId: PrincipalAiSkillId;
  targetRole?: string;
  question?: string;
}

export function buildPrincipalSkillPrompt(opts: BuildPrincipalSkillPromptOptions): {
  systemInstruction: string;
  userPrompt: string;
  promptPacket: string;
} {
  const { snapshot, skillId, targetRole, question } = opts;
  const promptPacket = serializeExecutiveSnapshotForAi(snapshot);

  const systemInstruction = [
    'Anda adalah Konsultan Manajemen & Analis Eksekutif Pendidikan Senior untuk Kepala Sekolah di Indonesia pada platform EduOS.',
    'ATURAN KETAT ANTI-HALUSINASI:',
    '1. Gunakan HANYA angka, nama guru, nama kelas, mata pelajaran, dan temuan yang tercantum eksplisit dalam PAKET BUKTI OPERASIONAL di bawah.',
    '2. DILARANG mengarang data, persentase, nama orang, atau kejadian yang tidak tertulis di paket bukti. Jika suatu metrik bernilai "Belum ada data" atau 0, nyatakan secara jujur bahwa datanya belum tercatat.',
    '3. Gunakan bahasa Indonesia manajerial-korporat yang lugas, objektif, hormat, konstruktif, dan berorientasi solusi (bukan bahasa menghakimi atau klise).',
    '4. Output WAJIB berupa objek JSON valid murni (tanpa blok markdown ```json dan tanpa teks pengantar/penutup di luar JSON).',
  ].join('\n');

  let taskBlock = '';

  if (skillId === 'executive_audit') {
    taskBlock = `TUGAS SKILL: AUDIT KESEHATAN OPERASIONAL 4 PILAR.
Susun laporan eksekutif bulanan untuk Kepala Sekolah mencakup:
- "headline": 1 kalimat tajuk utama kondisi sekolah periode ini (maks 110 karakter).
- "executiveSummary": 1 paragraf ringkas (3-4 kalimat) mensintesis kondisi 4 pilar dengan angka nyata.
- "keyFindings": array berisi 4-6 temuan kunci berbasis bukti (sebutkan angka/entitas spesifik).
- "actionPlan": array berisi 4-6 keputusan strategis prioritas yang dibagi ke role yang tepat ("Waka Kurikulum", "Guru & Wali Kelas", "Guru Piket", "Tata Usaha & Bendahara", atau "Kepala Sekolah").`;
  } else if (skillId === 'role_action_plan') {
    const scopeNote =
      targetRole && targetRole !== 'ALL'
        ? `Fokuskan rencana tindak lanjut terutama untuk role: ${targetRole}, namun tetap sebutkan koordinasi lintas role bila perlu.`
        : 'Distribusikan rencana tindak lanjut secara proporsional ke seluruh role yang memiliki temuan (Waka Kurikulum, Guru & Wali Kelas, Guru Piket, Tata Usaha & Bendahara, Kepala Sekolah).';
    taskBlock = `TUGAS SKILL: RENCANA TINDAK LANJUT (RTL) OPERASIONAL PER ROLE.
${scopeNote}
Susun matriks instruksi yang operasional & terukur:
- "headline": tajuk agenda tindak lanjut periode ini.
- "executiveSummary": ringkasan fokus perbaikan 2-4 minggu ke depan (2-3 kalimat).
- "keyFindings": array berisi 3-5 akar masalah operasional teratas dari paket bukti.
- "actionPlan": array berisi 5-8 item tindak lanjut konkret dengan field "targetRole", "priority" ("tinggi"|"sedang"|"rutin"), "action" (langkah spesifik menyebut entitas nyata bila ada), "deadline" (misal "Pekan ini / H+3", "Akhir bulan ini"), dan "kpi" (indikator keberhasilan terukur).`;
  } else if (skillId === 'coaching_memo') {
    const recipient =
      targetRole && targetRole !== 'ALL'
        ? targetRole
        : 'Seluruh Wakil Kepala Sekolah, Dewan Guru, Guru Piket, dan Staf Tata Usaha';
    taskBlock = `TUGAS SKILL: DRAFT MEMO ARAHAN / PEMBINAAN RESMI KEPALA SEKOLAH.
Penerima memo: ${recipient}.
Susun memo internal profesional yang konstruktif (apresiasi hal yang sudah baik + arahan perbaikan spesifik berbasis bukti):
- "headline": judul singkat memo.
- "executiveSummary": tujuan memo dalam 1-2 kalimat.
- "keyFindings": 2-4 poin data penguat yang melandasi memo ini.
- "actionPlan": 2-4 poin instruksi inti yang disarikan dari memo.
- "memoDraft": objek WAJIB berisi { "subject": "Perihal memo resmi", "recipient": "${recipient}", "body": "Isi naskah memo formal lengkap dengan salam pembuka, poin evaluasi berbasis fakta, arahan tindak lanjut, dan penutup Kepala Sekolah (gunakan baris baru \\n untuk paragraf)." }.`;
  } else {
    const safeQ = String(question || 'Bagaimana kondisi operasional sekolah secara keseluruhan bulan ini?')
      .trim()
      .slice(0, 500);
    taskBlock = `TUGAS SKILL: TANYA JAWAB EKSEKUTIF BERBASIS DATA SEKOLAH.
Pertanyaan Kepala Sekolah: "${safeQ}"
Jawab pertanyaan tersebut secara langsung, tajam, dan terverifikasi hanya dari PAKET BUKTI OPERASIONAL:
- "headline": kesimpulan singkat jawaban (maks 110 karakter).
- "executiveSummary": ringkasan 1-2 kalimat.
- "directAnswer": jawaban lengkap terstruktur (boleh memakai poin bernomor dengan \\n) yang langsung menjawab pertanyaan dengan menyebut angka/entitas dari paket bukti. Jika data yang ditanyakan tidak tersedia di paket bukti, nyatakan dengan jujur data tersebut belum tercatat di sistem.
- "keyFindings": 2-4 fakta pendukung langsung terkait pertanyaan.
- "actionPlan": 1-3 saran langkah lanjutan paling relevan (boleh array kosong jika pertanyaan bersifat informasional murni).`;
  }

  const schemaContract = `SKEMA JSON WAJIB:
{
  "headline": "string",
  "executiveSummary": "string",
  "directAnswer": "string (wajib diisi untuk executive_qa, boleh kosong untuk skill lain)",
  "keyFindings": ["string"],
  "actionPlan": [
    {
      "targetRole": "Waka Kurikulum | Guru & Wali Kelas | Guru Piket | Tata Usaha & Bendahara | Kepala Sekolah",
      "priority": "tinggi | sedang | rutin",
      "action": "string",
      "deadline": "string",
      "kpi": "string"
    }
  ],
  "memoDraft": {
    "subject": "string",
    "recipient": "string",
    "body": "string"
  }
}
Catatan: Field "memoDraft" hanya wajib diisi saat skill adalah coaching_memo (untuk skill lain boleh dihilangkan atau null).`;

  const userPrompt = `${taskBlock}\n\n${schemaContract}\n\n=== PAKET BUKTI OPERASIONAL (LAPIS 1) ===\n${promptPacket}`;

  return { systemInstruction, userPrompt, promptPacket };
}

function normalizeRole(raw: unknown): ActionTargetRole {
  const s = String(raw || '').toLowerCase();
  if (s.includes('kurikulum')) return 'Waka Kurikulum';
  if (s.includes('piket')) return 'Guru Piket';
  if (s.includes('tu') || s.includes('tata usaha') || s.includes('bendahara') || s.includes('keuangan')) {
    return 'Tata Usaha & Bendahara';
  }
  if (s.includes('kepala') || s.includes('ks')) return 'Kepala Sekolah';
  return 'Guru & Wali Kelas';
}

function normalizePriority(raw: unknown): 'tinggi' | 'sedang' | 'rutin' {
  const s = String(raw || '').toLowerCase();
  if (s.includes('tinggi') || s.includes('high') || s.includes('kritis') || s.includes('segera')) {
    return 'tinggi';
  }
  if (s.includes('sedang') || s.includes('medium') || s.includes('menengah')) {
    return 'sedang';
  }
  return 'rutin';
}

export function normalizePrincipalAiResult(params: {
  rawJson: any;
  skillId: PrincipalAiSkillId;
  snapshot: PrincipalExecutiveSnapshot;
  model: string;
  question?: string;
  targetRoleFilter?: string;
}): PrincipalAiResult {
  const { rawJson, skillId, snapshot, model, question, targetRoleFilter } = params;
  const obj = rawJson && typeof rawJson === 'object' ? rawJson : {};

  const headline = String(obj.headline || '').trim().slice(0, 180) ||
    `Analisis Operasional ${snapshot.meta.schoolName} (${snapshot.meta.monthYm})`;
  const executiveSummary =
    String(obj.executiveSummary || obj.summary || '').trim().slice(0, 1200) ||
    'Ringkasan eksekutif disusun berdasarkan indikator operasional 4 pilar periode berjalan.';

  const keyFindings = Array.isArray(obj.keyFindings)
    ? obj.keyFindings
        .map((x: any) => String(x || '').trim())
        .filter(Boolean)
        .slice(0, 8)
    : [];

  const actionPlan: PrincipalAiActionItem[] = Array.isArray(obj.actionPlan)
    ? obj.actionPlan
        .filter((item: any) => item && String(item.action || '').trim())
        .slice(0, 10)
        .map((item: any) => ({
          targetRole: normalizeRole(item.targetRole),
          priority: normalizePriority(item.priority),
          action: String(item.action).trim().slice(0, 420),
          deadline: String(item.deadline || 'Pekan berjalan').trim().slice(0, 80),
          kpi: String(item.kpi || 'Tercatat terverifikasi di EduOS').trim().slice(0, 200),
        }))
    : [];

  let memoDraft: PrincipalAiMemoDraft | undefined;
  if (obj.memoDraft && typeof obj.memoDraft === 'object' && String(obj.memoDraft.body || '').trim()) {
    memoDraft = {
      subject: String(obj.memoDraft.subject || 'Arahan Operasional Sekolah').trim().slice(0, 180),
      recipient: String(obj.memoDraft.recipient || targetRoleFilter || 'Tim Sekolah').trim().slice(0, 160),
      body: String(obj.memoDraft.body).trim().slice(0, 4000),
    };
  }

  const directAnswer =
    typeof obj.directAnswer === 'string' && obj.directAnswer.trim()
      ? obj.directAnswer.trim().slice(0, 3500)
      : undefined;

  return {
    skillId,
    monthYm: snapshot.meta.monthYm,
    schoolName: snapshot.meta.schoolName,
    generatedAt: Date.now(),
    model,
    question: question ? String(question).trim().slice(0, 500) : undefined,
    targetRoleFilter: targetRoleFilter && targetRoleFilter !== 'ALL' ? targetRoleFilter : undefined,
    headline,
    executiveSummary,
    keyFindings,
    actionPlan,
    memoDraft,
    directAnswer,
  };
}

/**
 * Deterministic Grounded Engine for Mode Virtual & Public Demo (`/demo`).
 * Produces realistic, 100%-evidence-grounded executive analysis straight from Lapis 1 snapshot
 * without calling external Gemini API.
 */
export function buildVirtualPrincipalAiResult(params: {
  snapshot: PrincipalExecutiveSnapshot;
  skillId: PrincipalAiSkillId;
  targetRole?: string;
  question?: string;
}): PrincipalAiResult {
  const { snapshot, skillId, targetRole, question } = params;
  const { meta, pillars, priorityAlerts } = snapshot;
  const kbm = pillars.kbmGuru;
  const siswa = pillars.akademikSiswa;
  const kur = pillars.kurikulumSupervisi;
  const tu = pillars.tuKeuanganPpdb;

  const scoreText =
    snapshot.overallHealthScore !== null ? `${snapshot.overallHealthScore}/100` : 'Belum cukup data';

  const findings: string[] = [];
  if (kbm.avgSopAttendanceRate !== null) {
    findings.push(
      `KBM & Disiplin Guru (Skor ${kbm.score ?? '-'}): SOP absen ${kbm.avgSopAttendanceRate}% (${kbm.totalMissedSopSessions} sesi lalai), kepatuhan RPP ${kbm.avgRppComplianceRate ?? '-'}%, ${kbm.publishedLmsBooks} buku LMS terbit.`
    );
  }
  if (siswa.monthAttendanceRate !== null || siswa.avgGradeOverall !== null) {
    findings.push(
      `Akademik & Siswa (Skor ${siswa.score ?? '-'}): Kehadiran bulanan ${siswa.monthAttendanceRate ?? '-'}% (bolos parsial ${siswa.bolosParsialDays}, alpa full ${siswa.alpaFullDays}), rata-rata nilai ${siswa.avgGradeOverall ?? '-'} (KKTP ${meta.kktpDefault}).`
    );
  }
  findings.push(
    `Kurikulum & Supervisi (Skor ${kur.score ?? '-'}): Prota/Promes disahkan ${kur.protaApproved}/${kur.protaTotal} (${kur.protaPending} antrean), supervisi selesai ${kur.supervisionCompleted}/${kur.supervisionTotal}, tindak lanjut terbuka ${kur.openFollowUpsCount}.`
  );
  findings.push(
    `TU, Keuangan & PPDB (Skor ${tu.score ?? '-'}): Kesiapan biodata E-Raport ${tu.biodataReadinessRate ?? '-'}% (${tu.biodataCompleteCount}/${tu.activeStudentsCount}), pelunasan SPP ${tu.paymentCollectionRate ?? '-'}%, SK E-Sign ${tu.legalDocsSignedCount}/${tu.legalDocsIssuedCount}.`
  );

  // Build grounded action items from actual priority alerts
  const baseActions: PrincipalAiActionItem[] = priorityAlerts.map((a) => ({
    targetRole: a.targetRole,
    priority: a.severity === 'high' ? 'tinggi' : a.severity === 'medium' ? 'sedang' : 'rutin',
    action: `${a.title} — tindak lanjuti temuan: ${a.evidence}`,
    deadline: a.severity === 'high' ? 'H+3 (Pekan ini)' : 'Akhir bulan berjalan',
    kpi:
      a.pillar === 'kbmGuru'
        ? 'SOP absen >= 95% dan 0 sesi tanpa RPP'
        : a.pillar === 'akademikSiswa'
          ? 'Kehadiran >= 92% & remediasi mapel < KKTP terlaksana'
          : a.pillar === 'kurikulumSupervisi'
            ? 'Antrean verifikasi 0 & tindak lanjut supervisi tertutup'
            : 'Biodata terkunci >= 95% & verifikasi keuangan/PPDB selesai',
  }));

  if (baseActions.length === 0) {
    baseActions.push({
      targetRole: 'Kepala Sekolah',
      priority: 'rutin',
      action: 'Pertahankan ritme monitoring 4 pilar dan berikan apresiasi berkala kepada guru berkinerja sangat baik.',
      deadline: 'Rapat evaluasi akhir bulan',
      kpi: 'Skor kesehatan operasional bertahan >= 85/100',
    });
  }

  const filteredActions =
    targetRole && targetRole !== 'ALL'
      ? baseActions.filter((a) => a.targetRole === targetRole)
      : baseActions;
  const effectiveActions = filteredActions.length > 0 ? filteredActions : baseActions.slice(0, 4);

  if (skillId === 'coaching_memo') {
    const recipient =
      targetRole && targetRole !== 'ALL'
        ? targetRole
        : 'Wakil Kepala Sekolah, Dewan Guru, Guru Piket, dan Tata Usaha';
    const bulletLines = effectiveActions
      .slice(0, 4)
      .map((item, idx) => `${idx + 1}. [${item.targetRole}] ${item.action} (Target: ${item.deadline}).`)
      .join('\n');
    const body = [
      `Kepada Yth. ${recipient}`,
      `Di Lingkungan ${meta.schoolName}`,
      '',
      'Dengan hormat,',
      `Berdasarkan pemantauan data operasional sekolah pada EduOS periode ${meta.monthYm} (Skor Kesehatan Operasional: ${scoreText}), kami mengapresiasi dedikasi seluruh tim dalam menjaga kelancaran kegiatan belajar mengajar.`,
      '',
      'Untuk meningkatkan ketertiban administrasi dan mutu layanan pendidikan pada pekan berjalan, mohon menindaklanjuti beberapa poin prioritas berikut:',
      bulletLines,
      '',
      'Demikian memo arahan ini disampaikan sebagai dasar koordinasi lintas unit. Progres pelaksanaan akan dievaluasi pada rapat koordinasi berikutnya.',
      '',
      'Hormat kami,',
      `Kepala Sekolah ${meta.schoolName}`,
    ].join('\n');

    return {
      skillId,
      monthYm: meta.monthYm,
      schoolName: meta.schoolName,
      generatedAt: Date.now(),
      model: 'virtual-grounded-engine',
      targetRoleFilter: targetRole && targetRole !== 'ALL' ? targetRole : undefined,
      headline: `Draft Memo Arahan Operasional Periode ${meta.monthYm}`,
      executiveSummary: `Memo pembinaan disusun berbasis bukti Lapis 1 (${effectiveActions.length} poin tindak lanjut) untuk ${recipient}.`,
      keyFindings: findings,
      actionPlan: effectiveActions.slice(0, 5),
      memoDraft: {
        subject: `Arahan Penguatan Operasional Sekolah Periode ${meta.monthYm}`,
        recipient,
        body,
      },
    };
  }

  if (skillId === 'executive_qa') {
    const q = String(question || '').trim();
    const qLower = q.toLowerCase();
    let answerParts: string[] = [];

    if (qLower.includes('guru') || qLower.includes('absen') || qLower.includes('rpp') || qLower.includes('kbm')) {
      answerParts.push(
        `Pada periode ${meta.monthYm}, Pilar KBM & Guru mencatat skor ${kbm.score ?? '-'}/100 dengan tingkat kepatuhan SOP absen ${kbm.avgSopAttendanceRate ?? '-'}% (${kbm.totalMissedSopSessions} sesi lalai) dan kepatuhan RPP ${kbm.avgRppComplianceRate ?? '-'}% (${kbm.totalSessionsWithoutRpp} sesi tanpa RPP).`
      );
      if (kbm.attentionTeachers.length > 0) {
        answerParts.push(
          `Guru yang perlu pembinaan prioritas: ${kbm.attentionTeachers
            .map((t) => `${t.name} (SOP ${t.sopAttendanceRate ?? '-'}%, RPP ${t.rppComplianceRate ?? '-'}%)`)
            .join('; ')}.`
        );
      }
    } else if (qLower.includes('siswa') || qLower.includes('bolos') || qLower.includes('nilai') || qLower.includes('kktp')) {
      answerParts.push(
        `Pilar Akademik & Siswa mencatat skor ${siswa.score ?? '-'}/100: kehadiran bulanan ${siswa.monthAttendanceRate ?? '-'}%, bolos parsial ${siswa.bolosParsialDays} hari-siswa, alpa full ${siswa.alpaFullDays} hari-siswa, dan rata-rata nilai ${siswa.avgGradeOverall ?? '-'} (KKTP ${meta.kktpDefault}).`
      );
      if (siswa.belowKktpSubjects.length > 0) {
        answerParts.push(
          `Mata pelajaran di bawah KKTP: ${siswa.belowKktpSubjects
            .map((s) => `${s.subject} (rata-rata ${s.avgScore})`)
            .join(', ')}.`
        );
      }
    } else if (qLower.includes('kurikulum') || qLower.includes('prota') || qLower.includes('supervisi')) {
      answerParts.push(
        `Pilar Kurikulum & Supervisi mencatat skor ${kur.score ?? '-'}/100: Prota/Promes disahkan ${kur.protaApproved}/${kur.protaTotal} (${kur.protaPending} antrean verifikasi), supervisi selesai ${kur.supervisionCompleted}/${kur.supervisionTotal}, serta ${kur.openFollowUpsCount} tindak lanjut supervisi masih terbuka.`
      );
    } else if (qLower.includes('tu') || qLower.includes('biodata') || qLower.includes('rapor') || qLower.includes('spp') || qLower.includes('ppdb') || qLower.includes('keuangan')) {
      answerParts.push(
        `Pilar TU, Keuangan & PPDB mencatat skor ${tu.score ?? '-'}/100: kesiapan biodata E-Raport ${tu.biodataReadinessRate ?? '-'}% (${tu.biodataCompleteCount}/${tu.activeStudentsCount} siswa), pelunasan SPP ${tu.paymentCollectionRate ?? '-'}% (${tu.paymentsPendingCount} pending), SK E-Sign ${tu.legalDocsSignedCount}/${tu.legalDocsIssuedCount}, dan ${tu.ppdbTotalRegistrants} pendaftar PPDB (${tu.ppdbPendingReview} menunggu verifikasi).`
      );
    } else {
      answerParts = [
        `Secara keseluruhan, kesehatan operasional ${meta.schoolName} periode ${meta.monthYm} berada pada skor ${scoreText} (${snapshot.overallStatus}).`,
        ...findings,
        priorityAlerts.length > 0
          ? `Fokus terpenting saat ini adalah ${priorityAlerts[0].title} (${priorityAlerts[0].targetRole}): ${priorityAlerts[0].evidence}.`
          : 'Tidak terdapat anomali kritis pada periode ini.',
      ];
    }

    return {
      skillId,
      monthYm: meta.monthYm,
      schoolName: meta.schoolName,
      generatedAt: Date.now(),
      model: 'virtual-grounded-engine',
      question: q,
      headline: `Jawaban Berbasis Data Operasional (${meta.monthYm})`,
      executiveSummary: answerParts[0] || findings[0] || 'Ringkasan data operasional sekolah.',
      directAnswer: answerParts.join('\n\n'),
      keyFindings: findings.slice(0, 4),
      actionPlan: effectiveActions.slice(0, 3),
    };
  }

  // executive_audit or role_action_plan
  const isRtl = skillId === 'role_action_plan';
  return {
    skillId,
    monthYm: meta.monthYm,
    schoolName: meta.schoolName,
    generatedAt: Date.now(),
    model: 'virtual-grounded-engine',
    targetRoleFilter: targetRole && targetRole !== 'ALL' ? targetRole : undefined,
    headline: isRtl
      ? `Matriks Rencana Tindak Lanjut Lintas Role (${meta.monthYm})`
      : `Audit Kesehatan 4 Pilar ${meta.schoolName}: Skor ${scoreText}`,
    executiveSummary: isRtl
      ? `Disusun ${effectiveActions.length} langkah tindak lanjut berbasis ${priorityAlerts.length} temuan operasional pada periode ${meta.monthYm} agar setiap wakil, guru, piket, dan TU memiliki target eksekusi terukur.`
      : `Kesehatan operasional ${meta.schoolName} periode ${meta.monthYm} berada pada skor ${scoreText} (${snapshot.overallStatus}) dengan rincian KBM ${kbm.score ?? '-'}, Siswa ${siswa.score ?? '-'}, Kurikulum ${kur.score ?? '-'}, dan TU/Keuangan ${tu.score ?? '-'}.`,
    keyFindings: findings,
    actionPlan: effectiveActions.slice(0, 6),
  };
}
