import 'dotenv/config';
import express from 'express';
import cookieParser from 'cookie-parser';
import fs from 'fs';
import path from 'path';
import { initDatabase, getDbPool } from './server/db';
import type { RowDataPacket } from 'mysql2';
import { createAuthRouter } from './server/auth';
import { createFirestoreRouter } from './server/firestoreApi';
import { createStorageRouter, getUploadsRootDir } from './server/storageApi';
import { createPpdbRouter } from './server/ppdbApi';
import { createBackupRouter } from './server/backupApi';
import { createTenantIntegrationsRouter } from './server/tenantIntegrationsApi';
import { createTeacherAiRouter } from './server/teacherAiApi';
import { createCurriculumKbRouter } from './server/curriculumKbApi';
import { createLmsRouter } from './server/lmsApi';
import { createDisciplinePointsRouter } from './server/disciplinePointsApi';
import { createParentLinkRouter } from './server/parentLinkApi';
import { createLmsBookRouter } from './server/lmsBookApi';
import { createLegalDocPublicRouter } from './server/legalDocApi';
import { createSchoolLegalVaultRouter } from './server/schoolLegalVaultApi';
import { createPrincipalAnalyticsRouter } from './server/principalAnalyticsApi';
import { createNotificationsRouter } from './server/notificationsApi';
import { createCbtRouter } from './server/cbtApi';
import { callTenantAI, sendTenantWhatsApp } from './server/aiGateway';
import { startMonthlyParentWaScheduler } from './server/parentMonthlyWaJob';
import {
  DOC_TYPE_INFIX_OPTIONS,
  getPermendagri83Catalog,
} from './src/domains/legal/permendagri83Numbering';
import { buildPublicStaffDirectory } from './src/domains/website/publicStaffDirectoryUtils';

async function startServer() {
  const app = express();
  const PORT = process.env.PORT || 3000;

  // Trust proxy for cPanel / Passenger / Nginx reverse proxy
  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  // Global HTTP Security Headers (preserves SAMEORIGIN iframe PDF printing for RPP/LKPD)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(self)');
    if (process.env.NODE_ENV === 'production') {
      res.setHeader('Strict-Transport-Security', 'max-age=15552000; includeSubDomains');
    }
    next();
  });

  app.use(express.json({ limit: '10mb' }));
  app.use(cookieParser());

  // Initialize MySQL tables on startup
  try {
    await initDatabase();
    console.log(`[db] Connected to MySQL database "${process.env.DB_NAME || 'portal_sekolah'}"`);
    startMonthlyParentWaScheduler();
  } catch (err) {
    console.error('[db] Failed to connect/initialize MySQL:', err);
  }

  // Health check endpoint
  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', database: 'mysql', timestamp: Date.now() });
  });

  // Public Zero-PII School Staff Directory (double-consent: teacher permission + school CMS curation)
  app.get('/api/public/school-staff-directory', async (req, res) => {
    try {
      const tenantId = String(req.query.tenantId || '').trim();
      if (!tenantId) {
        return res.status(400).json({ success: false, error: 'tenantId wajib disertakan.' });
      }
      const pool = getDbPool();
      const [[profileRows], [userRows]] = await Promise.all([
        pool.query<RowDataPacket[]>(
          `SELECT data FROM app_documents WHERE collection_path = 'tenant_public_profiles' AND doc_id = ? LIMIT 1`,
          [tenantId]
        ),
        pool.query<RowDataPacket[]>(
          `SELECT doc_id, data FROM app_documents WHERE collection_path = 'users'`
        ),
      ]);

      let sectionEnabled = true;
      let hiddenStaffUids: string[] = [];
      let title = 'Pendidik & Tenaga Kependidikan';
      let subtitle = 'Mengenal jajaran pimpinan, dewan guru, dan staf yang berdedikasi mendampingi peserta didik.';

      if (profileRows.length > 0) {
        try {
          const tp = JSON.parse(profileRows[0].data);
          if (tp?.sectionConfig?.showTeachers === false) {
            sectionEnabled = false;
          }
          if (Array.isArray(tp?.hiddenStaffUids)) {
            hiddenStaffUids = tp.hiddenStaffUids.map((id: any) => String(id));
          }
          if (tp?.staffDirectoryTitle) title = String(tp.staffDirectoryTitle);
          if (tp?.staffDirectorySubtitle) subtitle = String(tp.staffDirectorySubtitle);
        } catch {
          // ignore malformed json
        }
      }

      const rawUsers: Array<Record<string, any>> = [];
      for (const row of userRows) {
        try {
          const parsed = JSON.parse(row.data);
          rawUsers.push({ ...parsed, uid: parsed?.uid || row.doc_id, id: row.doc_id });
        } catch {
          // ignore malformed row
        }
      }

      const staff = buildPublicStaffDirectory({
        rawUsers,
        tenantId,
        hiddenStaffUids,
        sectionEnabled,
      });

      res.setHeader('Cache-Control', 'public, max-age=60');
      res.json({
        success: true,
        enabled: sectionEnabled,
        title,
        subtitle,
        staff,
      });
    } catch (error) {
      console.error('[public/school-staff-directory] Error:', error);
      res.status(500).json({ success: false, error: 'Gagal memuat direktori pendidik.' });
    }
  });

  // Serve locally uploaded files (persisted in uploads/ on local disk or cPanel)
  // Strictly disables JavaScript execution on uploaded HTML/SVG while keeping RPP/LKPD CSS, KaTeX fonts, and inline SVG intact.
  app.use(
    '/uploads',
    (req, res, next) => {
      res.setHeader('X-Content-Type-Options', 'nosniff');
      if (/\.(html?|svg)$/i.test(req.path)) {
        res.setHeader(
          'Content-Security-Policy',
          "default-src 'self'; style-src 'self' 'unsafe-inline' https:; font-src 'self' data: https:; img-src 'self' data: blob: https:; script-src 'none'; object-src 'none'; base-uri 'none'; frame-ancestors 'self';"
        );
      }
      next();
    },
    express.static(getUploadsRootDir())
  );

  // Core Local/cPanel APIs (replacing Firebase Auth, Firestore, and Storage)
  app.use('/api/auth', createAuthRouter());
  app.use('/api/db', createFirestoreRouter());
  app.use('/api/storage', createStorageRouter());
  app.use('/api/ppdb', createPpdbRouter());
  app.use('/api/backup', createBackupRouter());
  app.use('/api/tenant-integrations', createTenantIntegrationsRouter());
  app.use('/api/curriculum-kb', createCurriculumKbRouter());
  app.use('/api/ai/teacher', createTeacherAiRouter());
  app.use('/api/lms/books', createLmsBookRouter());
  app.use('/api/lms', createLmsRouter());
  app.use('/api/discipline-points', createDisciplinePointsRouter());
  app.use('/api/parent-link', createParentLinkRouter());
  app.use('/api/principal/analytics', createPrincipalAnalyticsRouter());
  app.use('/api/notifications', createNotificationsRouter());
  app.use('/api/public', createLegalDocPublicRouter());
  app.use('/api/legal-vault', createSchoolLegalVaultRouter());
  app.use('/api/cbt', createCbtRouter());

  app.post('/api/analyze-calendar', async (req, res) => {
    try {
      const { imageBase64, mimeType, tenantId } = req.body || {};
      if (!imageBase64) {
        return res.status(400).json({ success: false, error: 'Gambar kalender wajib diunggah.' });
      }

      const prompt = `Anda adalah asisten admin sekolah ahli. 
Analisis gambar kalender akademik ini. Ekstrak daftar agenda/kegiatan penting seperti: hari libur, ujian, rapat, awal masuk, pembagian rapor, dll.
Format output HARUS berupa JSON array of objects. Setiap object memiliki 3 field: 
1. "date" (format YYYY-MM-DD atau range "YYYY-MM-DD to YYYY-MM-DD")
2. "description" (nama kegiatan)
3. "isHoliday" (boolean: true jika hari libur / libur KBM / cuti bersama / tanggal merah, false jika bukan libur)

PENTING: Hanya kembalikan array JSON murni, jangan ada teks pembuka/penutup, jangan gunakan block markdown \`\`\`json.`;

      const aiRes = await callTenantAI(req, {
        tenantId,
        feature: 'analyze_calendar',
        contents: [
          {
            role: 'user',
            parts: [
              { text: prompt },
              {
                inlineData: {
                  data: imageBase64,
                  mimeType: mimeType || 'image/jpeg',
                },
              },
            ],
          },
        ],
        config: {
          responseMimeType: 'application/json',
          temperature: 0.1,
        },
        fallbackErrorMessage: 'Terjadi kesalahan sistem saat menganalisis kalender.',
      });

      if (!aiRes.ok) {
        return res.status(aiRes.status || 500).json({
          success: false,
          code: aiRes.code,
          error: aiRes.error,
        });
      }

      let textResult = aiRes.response?.text || '[]';
      textResult = textResult.replace(/```json/gi, '').replace(/```/g, '').trim();
      let parsed: any = [];
      try {
        parsed = JSON.parse(textResult);
      } catch {
        console.error('Failed to parse Gemini output:', textResult);
        return res.status(500).json({ success: false, error: 'Gagal memproses hasil JSON dari AI kalender.' });
      }

      const rawEvents = Array.isArray(parsed)
        ? parsed
        : Array.isArray(parsed?.events)
          ? parsed.events
          : [];

      const events = rawEvents
        .filter((item: any) => item && (item.date || item.description))
        .map((item: any) => ({
          date: String(item.date || '').trim(),
          description: String(item.description || '').trim(),
          isHoliday: Boolean(item.isHoliday),
        }));

      res.json({ success: true, events, model: aiRes.model });
    } catch (error) {
      console.error('Error analyzing calendar:', error);
      res.status(500).json({
        success: false,
        error: 'Terjadi kesalahan sistem saat menganalisis kalender.',
      });
    }
  });

  app.post('/api/generate-template', async (req, res) => {
    try {
      const { imageBase64, mimeType, textContent, tenantId, jenjang, schoolName } = req.body || {};

      const catalog = getPermendagri83Catalog(jenjang, schoolName);
      const catalogText = catalog
        .map((c) => `- ${c.code} (${c.title}): ${c.example}`)
        .join('\n');
      const infixText = DOC_TYPE_INFIX_OPTIONS.map((o) => `${o.code} (${o.label})`).join(', ');

      const prompt = `Anda adalah asisten Tata Usaha (TU) dan kearsipan sekolah Indonesia yang ahli Tata Naskah Dinas (Permendagri No. 83 Tahun 2022).
Analisis contoh surat berikut (bisa berupa tangkapan layar, foto surat, PDF, atau teks Word) dan ubah menjadi template surat siap pakai (reusable) untuk EduOS.

ATURAN WAJIB (PENTING AGAR HASIL CETAK PDF TIDAK DOBEL):
1. EKSTRAK HANYA ISI BADAN SURAT:
   - Mulai dari salam pembuka / "Dengan hormat," / "Yang bertanda tangan di bawah ini," hingga kalimat penutup dan salam penutup ("Wassalamu'alaikum..." / "Atas perhatiannya kami ucapkan terima kasih.").
   - DILARANG menyertakan Kop Surat sekolah, baris Nomor/Lampiran/Perihal di bagian atas, baris Tanggal di pojok kanan atas, blok "Kepada Yth. ... Di Tempat", maupun blok tanda tangan "Kepala Sekolah / NIP" di bagian bawah — karena semuanya sudah dicetak OTOMATIS oleh sistem EduOS!
2. Ganti semua data spesifik (nama siswa/guru, NISN/NIP, kelas, alamat, hari/tanggal kegiatan, pukul, tempat, nama lomba/acara, jumlah dana, alasan, dll.) dengan placeholder berformat {{nama_variabel}} (huruf kecil + underscore, mis. {{nama_siswa}}, {{kelas}}, {{hari_tanggal_kegiatan}}, {{waktu_kegiatan}}, {{tempat_kegiatan}}).
   - JANGAN membuat placeholder {{nomor_surat}}, {{tanggal_surat}}, {{tujuan}}, atau {{kepala_sekolah}} karena sudah otomatis dari form Surat Keluar.
3. Pertahankan bahasa formal baku bahasa Indonesia (EYD V) dan WAJIB normalkan setiap blok rincian kegiatan/jadwal/biodata (seperti Hari, tanggal / Pukul / Tempat / Acara / Nama / Kelas / NISN / NIP / Jabatan / Alamat) menjadi baris berurutan yang bersih dengan format:
   Label : {{nama_variabel}}
   - Tulis 1 rincian per baris, TANPA spasi tambahan/tab manual sebelum tanda titik dua (sistem cetak PDF EduOS otomatis meratakan seluruh tanda ":" secara vertikal rata dari atas ke bawah seperti Tata Naskah Dinas).
   - Jika pada surat contoh terdapat nilai yang dicetak tebal (misal nama Acara / inti kegiatan seperti "Bertemu dengan Wali Kelas dan Kepala Sekolah"), bungkus nilai/variabel tersebut dengan tanda **...** (contoh: Acara : **{{acara}}**).
4. Pilih 1 kode klasifikasi arsip Permendagri No. 83 Tahun 2022 yang PALING SESUAI dari daftar berikut:
${catalogText}
5. Pilih 1 sisipan jenis surat yang paling sesuai dari: ${infixText}.

Format output HARUS berupa JSON object murni (tanpa markdown codefence) dengan 5 field:
{
  "name": "Judul singkat template (misal: Surat Panggilan Orang Tua / Surat Keterangan PIP)",
  "description": "Deskripsi singkat kegunaan template",
  "classificationCode": "Kode Permendagri 83 yang paling tepat dari daftar di atas (misal: 400.3.8.8)",
  "docTypeInfix": "Salah satu kode sisipan: SK | SK-KBM | ST | SU | SKET | UND | SE | SP | MOU",
  "content": "Isi badan surat bersih dengan placeholder {{...}} (tanpa kop surat, tanpa nomor surat, tanpa tanda tangan KS)"
}`;

      const parts: any[] = [{ text: prompt }];

      if (imageBase64) {
        const cleanMime = String(mimeType || 'image/jpeg').trim();
        const allowedMimes = new Set([
          'image/jpeg',
          'image/jpg',
          'image/png',
          'image/webp',
          'application/pdf',
        ]);
        const safeMime = allowedMimes.has(cleanMime) ? cleanMime : 'image/jpeg';
        parts.push({
          inlineData: {
            data: imageBase64,
            mimeType: safeMime,
          },
        });
      } else if (textContent) {
        parts.push({ text: `\n\nIsi Dokumen Contoh:\n${String(textContent).slice(0, 15000)}` });
      } else {
        return res.status(400).json({ success: false, error: 'Tangkapan layar, foto, PDF, Word, atau teks surat wajib disertakan.' });
      }

      const aiRes = await callTenantAI(req, {
        tenantId,
        feature: 'generate_template',
        contents: [{ role: 'user', parts }],
        config: {
          responseMimeType: 'application/json',
          temperature: 0.1,
        },
        fallbackErrorMessage: 'Terjadi kesalahan sistem saat menganalisis dokumen.',
      });

      if (!aiRes.ok) {
        return res.status(aiRes.status || 500).json({
          success: false,
          code: aiRes.code,
          error: aiRes.error,
        });
      }

      let textResult = aiRes.response?.text || '{}';
      textResult = textResult.replace(/```json/gi, '').replace(/```/g, '').trim();

      try {
        const raw = JSON.parse(textResult);
        const validCodes = new Set(catalog.map((c) => c.code));
        const validInfixes = new Set(DOC_TYPE_INFIX_OPTIONS.map((o) => o.code));
        const rawCode = String(raw?.classificationCode || '').trim();
        const rawInfix = String(raw?.docTypeInfix || '').trim().toUpperCase();
        const templateData = {
          name: String(raw?.name || '').trim(),
          description: String(raw?.description || '').trim(),
          classificationCode: validCodes.has(rawCode) ? rawCode : catalog[0]?.code || '400.3.8',
          docTypeInfix: validInfixes.has(rawInfix) ? rawInfix : 'SU',
          content: String(raw?.content || '').trim(),
        };
        res.json({ success: true, data: templateData, model: aiRes.model });
      } catch {
        console.error('Failed to parse Gemini template output:', textResult);
        return res.status(500).json({ success: false, error: 'Gagal memproses hasil AI menjadi template surat.' });
      }
    } catch (error) {
      console.error('Error generating template:', error);
      res.status(500).json({
        success: false,
        error: 'Terjadi kesalahan sistem saat menganalisis dokumen.',
      });
    }
  });

  app.post('/api/send-wa', async (req, res) => {
    try {
      const { target, message, tenantId } = req.body || {};
      const waRes = await sendTenantWhatsApp(req, { tenantId, target, message });
      if (!waRes.ok) {
        return res.status(waRes.status || 500).json({
          success: false,
          code: waRes.code,
          error: waRes.error,
        });
      }
      res.json({ success: true, data: waRes.data });
    } catch (error) {
      console.error('Error sending WA:', error);
      res.status(500).json({ success: false, error: 'Gagal mengirim pesan WhatsApp.' });
    }
  });

  app.post('/api/ai/ask', async (req, res) => {
    try {
      const { role, query, context, tenantId } = req.body || {};
      if (!query || !String(query).trim()) {
        return res.status(400).json({ success: false, error: 'Pertanyaan/perintah AI wajib diisi.' });
      }

      let systemInstruction = 'Anda adalah asisten AI yang membantu.';
      switch (role) {
        case 'teacher':
          systemInstruction = 'Anda adalah AI Guru (AI Teacher). Tugas Anda adalah membantu guru dalam menyusun RPP, memberikan saran metode pengajaran, membuat soal evaluasi, dan memberikan wawasan pedagogik.';
          break;
        case 'student':
          systemInstruction = 'Anda adalah AI Tutor Siswa (AI Student). Tugas Anda adalah membantu siswa memahami materi pelajaran, menjawab pertanyaan akademis, dan memberikan latihan. Jangan berikan jawaban instan, tapi bimbing mereka untuk berpikir kritis.';
          break;
        case 'administration':
          systemInstruction = 'Anda adalah AI Administrasi Sekolah (AI Administration). Tugas Anda adalah membantu staf tata usaha dalam menyusun draft surat formal, mengelola jadwal, dan menjawab prosedur operasional sekolah dengan gaya bahasa profesional dan terstruktur.';
          break;
        case 'curriculum':
          systemInstruction = 'Anda adalah AI Kurikulum (AI Curriculum). Tugas Anda adalah membantu waka kurikulum dalam analisis silabus, pemetaan kompetensi dasar, penyesuaian kurikulum nasional, dan pengembangan program sekolah.';
          break;
        case 'finance':
          systemInstruction = 'Anda adalah AI Keuangan Sekolah (AI Finance). Tugas Anda adalah membantu bendahara sekolah mengkategorikan pengeluaran, menyusun draft laporan keuangan, dan memberikan saran optimasi anggaran.';
          break;
        case 'analytics':
          systemInstruction = 'Anda adalah AI Data Analyst Sekolah (AI Analytics). Tugas Anda adalah memberikan wawasan (insights) berdasarkan data akademik, tren kehadiran, dan keuangan untuk membantu kepala sekolah dan manajemen mengambil keputusan strategis.';
          break;
      }

      let finalPrompt = String(query);
      if (context) {
        finalPrompt = `[Konteks Sistem/Data]:\n${JSON.stringify(context, null, 2)}\n\n[Pertanyaan/Perintah]:\n${finalPrompt}`;
      }

      const aiRes = await callTenantAI(req, {
        tenantId,
        feature: `ai_ask_${String(role || 'general').replace(/[^a-z0-9_]/gi, '').slice(0, 30)}`,
        contents: [{ role: 'user', parts: [{ text: finalPrompt }] }],
        config: {
          systemInstruction,
          temperature: 0.4,
        },
        fallbackErrorMessage: 'Gagal memproses permintaan AI.',
      });

      if (!aiRes.ok) {
        return res.status(aiRes.status || 500).json({
          success: false,
          code: aiRes.code,
          error: aiRes.error,
        });
      }

      res.json({ success: true, data: aiRes.response?.text, model: aiRes.model });
    } catch (error) {
      console.error('Error in AI Engine:', error);
      res.status(500).json({
        success: false,
        error: 'Gagal memproses permintaan AI.',
      });
    }
  });

  // Ensure unknown /api/* routes always return JSON 404 instead of SPA index.html
  app.use('/api', (_req, res) => {
    res.status(404).json({
      success: false,
      error: 'Endpoint API tidak ditemukan. Jika baru saja memperbarui kode, silakan restart server Node.js.',
    });
  });

  // Vite middleware for development; static dist serving for production (cPanel / Passenger)
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const cwdDist = path.join(process.cwd(), 'dist');
    const distPath = fs.existsSync(path.join(cwdDist, 'index.html')) ? cwdDist : __dirname;
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  if (typeof PORT === 'string' && isNaN(Number(PORT))) {
    app.listen(PORT, () => {
      console.log(`Server running on socket ${PORT}`);
    });
  } else {
    app.listen(Number(PORT), '0.0.0.0', () => {
      console.log(`Server running on http://localhost:${PORT}`);
    });
  }
}

startServer();
