import { Router, Request, Response } from 'express';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import multer from 'multer';
import { RowDataPacket } from 'mysql2/promise';
import { getDbPool } from './db';
import { getUploadsRootDir } from './storageApi';

const MAX_PPDB_FILE_BYTES = 5 * 1024 * 1024; // 5 MB strict limit for KK & KTP

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_PPDB_FILE_BYTES,
    files: 1,
  },
});

const ALLOWED_MIME_TO_EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'application/pdf': 'pdf',
};

// Lightweight in-memory sliding-window rate limiter per IP + bucket
const rateBuckets = new Map<string, number[]>();
function isRateLimited(ip: string, bucket: string, maxReq: number, windowMs: number): boolean {
  const key = `${bucket}:${ip || 'unknown'}`;
  const now = Date.now();
  const recent = (rateBuckets.get(key) || []).filter((ts) => now - ts < windowMs);
  if (recent.length >= maxReq) {
    rateBuckets.set(key, recent);
    return true;
  }
  recent.push(now);
  rateBuckets.set(key, recent);
  return false;
}

/**
 * Inspects file header magic bytes to prevent disguised executable/HTML uploads.
 */
function verifyFileMagicBytes(buf: Buffer, mimeType: string): boolean {
  if (!buf || buf.length < 12) return false;
  if (mimeType === 'image/jpeg') {
    return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  }
  if (mimeType === 'image/png') {
    return buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
  }
  if (mimeType === 'image/webp') {
    return (
      buf.toString('ascii', 0, 4) === 'RIFF' &&
      buf.toString('ascii', 8, 12) === 'WEBP'
    );
  }
  if (mimeType === 'application/pdf') {
    return buf.toString('ascii', 0, 5) === '%PDF-';
  }
  return false;
}

function sanitizeTenantId(raw: unknown): string {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '');
}

function normalizePhoneDigits(raw: unknown): string {
  const digits = String(raw || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('62')) return `0${digits.slice(2)}`;
  if (digits.startsWith('8')) return `0${digits}`;
  return digits;
}

function sanitizeText(raw: unknown, maxLen = 200): string {
  return String(raw || '')
    .replace(/[<>]/g, '')
    .trim()
    .slice(0, maxLen);
}

async function validateActivePpdbTenant(
  tenantId: string
): Promise<{ ok: boolean; schoolName?: string; status?: number; error?: string }> {
  if (!tenantId || tenantId.length < 2 || tenantId.length > 120) {
    return { ok: false, status: 400, error: 'Identitas sekolah (tenantId) tidak valid.' };
  }

  const pool = getDbPool();
  const [tenantRows] = await pool.query<RowDataPacket[]>(
    `SELECT data FROM app_documents WHERE collection_path = 'tenants' AND doc_id = ? LIMIT 1`,
    [tenantId]
  );

  if (tenantRows.length === 0) {
    return { ok: false, status: 404, error: 'Sekolah tidak ditemukan.' };
  }

  const tenant = JSON.parse(tenantRows[0].data);
  if (tenant.status === 'SUSPENDED' || tenant.status === 'ARCHIVED') {
    return { ok: false, status: 403, error: 'Portal sekolah ini sedang tidak aktif.' };
  }

  const entitlements: string[] | null = Array.isArray(tenant.entitlements)
    ? tenant.entitlements
    : Array.isArray(tenant.features)
      ? tenant.features
      : null;

  if (entitlements && !entitlements.includes('admission')) {
    return { ok: false, status: 403, error: 'Modul PPDB belum diaktifkan untuk sekolah ini.' };
  }

  // Check Global Module Control Plane status for 'admission'
  const [modRows] = await pool.query<RowDataPacket[]>(
    `SELECT data FROM app_documents WHERE collection_path = 'platform_modules' AND doc_id = 'admission' LIMIT 1`
  );
  if (modRows.length > 0) {
    const mod = JSON.parse(modRows[0].data);
    if (mod.status === 'MAINTENANCE' || mod.status === 'ARCHIVED') {
      return {
        ok: false,
        status: 503,
        error: mod.maintenanceMessage || 'Layanan PPDB sedang dalam pemeliharaan sistem pusat. Silakan coba beberapa saat lagi.',
      };
    }
  }

  return { ok: true, schoolName: tenant.name || tenantId };
}

function generateRegNumber(): string {
  const year = new Date().getFullYear();
  const chars = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  let suffix = '';
  const bytes = crypto.randomBytes(6);
  for (let i = 0; i < 6; i++) {
    suffix += chars[bytes[i] % chars.length];
  }
  return `PPDB-${year}-${suffix}`;
}

export function createPpdbRouter(): Router {
  const router = Router();

  /**
   * 1. Secure Public Upload for KK & KTP only (JPG/PNG/WEBP/PDF, max 5MB, magic-byte verified)
   */
  router.post('/upload', (req: Request, res: Response) => {
    if (isRateLimited(req.ip || '', 'ppdb_upload', 25, 15 * 60 * 1000)) {
      return res.status(429).json({ success: false, error: 'Terlalu banyak unggahan. Silakan coba lagi beberapa menit lagi.' });
    }

    upload.single('file')(req, res, async (multerErr: any) => {
      if (multerErr) {
        if (multerErr.code === 'LIMIT_FILE_SIZE') {
          return res.status(400).json({ success: false, error: 'Ukuran file terlalu besar. Maksimal 5 MB.' });
        }
        return res.status(400).json({ success: false, error: multerErr.message || 'Gagal membaca file unggahan.' });
      }

      try {
        const tenantId = sanitizeTenantId(req.body?.tenantId);
        const docType = String(req.body?.docType || '').toLowerCase();
        if (docType !== 'kk' && docType !== 'ktp') {
          return res.status(400).json({ success: false, error: 'Jenis dokumen harus KK atau KTP.' });
        }

        const check = await validateActivePpdbTenant(tenantId);
        if (!check.ok) {
          return res.status(check.status || 403).json({ success: false, error: check.error || 'Akses ditolak.' });
        }

        const file = req.file;
        if (!file) {
          return res.status(400).json({ success: false, error: 'File dokumen wajib dilampirkan.' });
        }

        const ext = ALLOWED_MIME_TO_EXT[file.mimetype];
        if (!ext || !verifyFileMagicBytes(file.buffer, file.mimetype)) {
          return res.status(400).json({
            success: false,
            error: 'Format file tidak valid. Hanya diperbolehkan foto JPG, PNG, WEBP, atau PDF asli.',
          });
        }

        const randomId = crypto.randomBytes(14).toString('hex');
        const safeRelPath = `ppdb/${tenantId}/${docType}_${Date.now()}_${randomId}.${ext}`;
        const rootDir = getUploadsRootDir();
        const targetFullPath = path.resolve(rootDir, safeRelPath);

        if (!targetFullPath.startsWith(rootDir)) {
          return res.status(400).json({ success: false, error: 'Path penyimpanan tidak valid.' });
        }

        fs.mkdirSync(path.dirname(targetFullPath), { recursive: true });
        fs.writeFileSync(targetFullPath, file.buffer);

        return res.json({
          success: true,
          url: `/uploads/${safeRelPath}`,
          fileName: `${docType.toUpperCase()}.${ext}`,
          mimeType: file.mimetype,
          size: file.size,
        });
      } catch (err: any) {
        console.error('[ppdb/upload] Error:', err);
        return res.status(500).json({ success: false, error: 'Gagal menyimpan berkas unggahan.' });
      }
    });
  });

  /**
   * 2. Secure Public PPDB Registration Submission (server-enforced tenantId & SUBMITTED status)
   */
  router.post('/register', async (req: Request, res: Response) => {
    try {
      if (isRateLimited(req.ip || '', 'ppdb_register', 12, 15 * 60 * 1000)) {
        return res.status(429).json({ success: false, error: 'Terlalu banyak percobaan pendaftaran. Silakan tunggu beberapa menit.' });
      }

      const tenantId = sanitizeTenantId(req.body?.tenantId);
      const check = await validateActivePpdbTenant(tenantId);
      if (!check.ok) {
        return res.status(check.status || 403).json({ success: false, error: check.error || 'Akses ditolak.' });
      }

      const fullName = sanitizeText(req.body?.fullName, 120);
      const phoneRaw = sanitizeText(req.body?.phone, 30);
      const phoneNormalized = normalizePhoneDigits(phoneRaw);
      const schoolOrigin = sanitizeText(req.body?.schoolOrigin, 150);
      const kkUrl = String(req.body?.kkUrl || '').trim();
      const ktpUrl = String(req.body?.ktpUrl || '').trim();

      if (fullName.length < 3) {
        return res.status(400).json({ success: false, error: 'Nama lengkap calon siswa wajib diisi (minimal 3 karakter).' });
      }
      if (phoneNormalized.length < 9 || phoneNormalized.length > 16) {
        return res.status(400).json({ success: false, error: 'Nomor HP / WhatsApp aktif tidak valid.' });
      }
      if (schoolOrigin.length < 3) {
        return res.status(400).json({ success: false, error: 'Asal sekolah wajib diisi.' });
      }

      const expectedPrefix = `/uploads/ppdb/${tenantId}/`;
      if (!kkUrl.startsWith(expectedPrefix) || kkUrl.includes('..')) {
        return res.status(400).json({ success: false, error: 'Berkas Kartu Keluarga (KK) wajib diunggah.' });
      }
      if (!ktpUrl.startsWith(expectedPrefix) || ktpUrl.includes('..')) {
        return res.status(400).json({ success: false, error: 'Berkas KTP Orang Tua / Wali wajib diunggah.' });
      }

      const now = Date.now();
      const applicantId = `app_${now}_${crypto.randomBytes(5).toString('hex')}`;
      const registrationNumber = generateRegNumber();
      const academicYear = sanitizeText(req.body?.academicYear, 20) || `${new Date().getFullYear()}/${new Date().getFullYear() + 1}`;
      const waveId = sanitizeText(req.body?.waveId, 80) || 'DEFAULT';
      const applicantType = sanitizeText(req.body?.applicantType, 60) || 'REGULER';
      const genderRaw = String(req.body?.gender || 'L').toUpperCase();
      const gender = genderRaw === 'P' ? 'P' : 'L';

      const applicantDoc = {
        id: applicantId,
        tenantId,
        registrationNumber,
        academicYear,
        waveId,
        status: 'SUBMITTED', // Server-enforced, immune to client mass-assignment
        applicantType,
        fullName,
        nationalId: sanitizeText(req.body?.nationalId, 32),
        nisn: sanitizeText(req.body?.nisn, 20),
        birthPlace: sanitizeText(req.body?.birthPlace, 80),
        birthDate: sanitizeText(req.body?.birthDate, 20),
        gender,
        address: sanitizeText(req.body?.address, 300),
        phone: phoneRaw,
        phoneNormalized,
        parentName: sanitizeText(req.body?.parentName, 120),
        email: sanitizeText(req.body?.email, 120).toLowerCase(),
        schoolOrigin,
        kkUrl,
        ktpUrl,
        source: 'PUBLIC_DIRECT_FORM',
        createdAt: now,
        updatedAt: now,
        createdBy: 'public_ppdb',
      };

      const pool = getDbPool();
      await pool.query(
        `INSERT INTO app_documents (collection_path, doc_id, tenant_id, data, created_at, updated_at)
         VALUES ('admission_applicants', ?, ?, ?, ?, ?)`,
        [applicantId, tenantId, JSON.stringify(applicantDoc), now, now]
      );

      // Also write an immutable admission audit entry
      const auditId = `aud_ppdb_${now}_${crypto.randomBytes(4).toString('hex')}`;
      const auditDoc = {
        id: auditId,
        tenantId,
        applicantId,
        action: 'PUBLIC_REGISTRATION_SUBMITTED',
        performedBy: 'public_ppdb',
        performedByName: fullName,
        details: `Pendaftaran online mandiri dengan No. Registrasi ${registrationNumber} (KK & KTP terlampir).`,
        timestamp: now,
      };
      await pool.query(
        `INSERT INTO app_documents (collection_path, doc_id, tenant_id, data, created_at, updated_at)
         VALUES ('admission_audits', ?, ?, ?, ?, ?)`,
        [auditId, tenantId, JSON.stringify(auditDoc), now, now]
      );

      return res.json({
        success: true,
        applicantId,
        registrationNumber,
        fullName,
        schoolOrigin,
        schoolName: check.schoolName,
        status: 'SUBMITTED',
        createdAt: now,
      });
    } catch (err: any) {
      console.error('[ppdb/register] Error:', err);
      return res.status(500).json({ success: false, error: 'Gagal menyimpan formulir pendaftaran.' });
    }
  });

  /**
   * 3. Secure Public Status Check (requires BOTH Registration Number + Phone match; exposes zero PII/documents)
   */
  router.post('/check-status', async (req: Request, res: Response) => {
    try {
      if (isRateLimited(req.ip || '', 'ppdb_status', 30, 15 * 60 * 1000)) {
        return res.status(429).json({ success: false, error: 'Terlalu banyak permintaan pengecekan. Silakan coba sebentar lagi.' });
      }

      const tenantId = sanitizeTenantId(req.body?.tenantId);
      const regNo = sanitizeText(req.body?.registrationNumber, 40).toUpperCase();
      const phoneNorm = normalizePhoneDigits(req.body?.phone);

      if (!tenantId || !regNo || phoneNorm.length < 9) {
        return res.status(400).json({
          success: false,
          error: 'Masukkan Nomor Pendaftaran dan Nomor HP yang digunakan saat mendaftar.',
        });
      }

      const pool = getDbPool();
      const [rows] = await pool.query<RowDataPacket[]>(
        `SELECT data FROM app_documents WHERE collection_path = 'admission_applicants' AND tenant_id = ?`,
        [tenantId]
      );

      let matched: any = null;
      for (const row of rows) {
        const d = JSON.parse(row.data);
        const docReg = String(d.registrationNumber || '').trim().toUpperCase();
        const docPhone = normalizePhoneDigits(d.phoneNormalized || d.phone);
        if (docReg === regNo && docPhone === phoneNorm) {
          matched = d;
          break;
        }
      }

      if (!matched) {
        return res.status(404).json({
          success: false,
          error: 'Data pendaftaran tidak ditemukan. Pastikan Nomor Pendaftaran dan Nomor HP sesuai.',
        });
      }

      // Return ONLY non-sensitive public status fields (never return KK/KTP URLs, NIK, or address)
      return res.json({
        success: true,
        data: {
          registrationNumber: matched.registrationNumber,
          fullName: matched.fullName,
          schoolOrigin: matched.schoolOrigin,
          applicantType: matched.applicantType || 'REGULER',
          status: matched.status,
          createdAt: matched.createdAt,
          adminNotes: matched.adminNotes || '',
          reRegistrationStatus: matched.reRegistrationStatus || null,
        },
      });
    } catch (err: any) {
      console.error('[ppdb/check-status] Error:', err);
      return res.status(500).json({ success: false, error: 'Gagal memeriksa status pendaftaran.' });
    }
  });

  return router;
}
