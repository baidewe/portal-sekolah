import 'dotenv/config';
import express from 'express';
import cookieParser from 'cookie-parser';
import fs from 'fs';
import path from 'path';
import { initDatabase } from './server/db';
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
      const { imageBase64, mimeType, textContent, tenantId } = req.body || {};

      const prompt = `Anda adalah asisten administrasi sekolah ahli. Analisis dokumen surat berikut ini (baik dari teks maupun gambar). 
Tugas Anda adalah mengubahnya menjadi sebuah template surat re-usable. 
Ganti semua data spesifik (seperti nama orang, NISN, alamat, tanggal spesifik, nomor telepon, nomor surat, nama kegiatan) dengan variabel placeholder berformat {{nama_variabel}}. 
Contoh variabel: {{nama_siswa}}, {{tanggal_surat}}, {{nomor_surat}}, dll. Jangan ubah struktur formal surat.
Format output HARUS berupa JSON object dengan 3 field:
1. "name": Judul singkat template (misal: "Surat Panggilan Orang Tua")
2. "description": Deskripsi singkat (misal: "Untuk memanggil orang tua terkait kedisiplinan")
3. "content": Isi surat lengkap dengan placeholder {{...}}`;

      const parts: any[] = [{ text: prompt }];

      if (imageBase64) {
        parts.push({
          inlineData: {
            data: imageBase64,
            mimeType: mimeType || 'image/jpeg',
          },
        });
      } else if (textContent) {
        parts.push({ text: `\n\nIsi Dokumen:\n${textContent}` });
      } else {
        return res.status(400).json({ success: false, error: 'Teks atau Gambar harus disertakan.' });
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
        const templateData = JSON.parse(textResult);
        res.json({ success: true, data: templateData, model: aiRes.model });
      } catch {
        console.error('Failed to parse Gemini template output:', textResult);
        return res.status(500).json({ success: false, error: 'Gagal membuat template' });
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
