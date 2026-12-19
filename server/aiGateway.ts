import crypto from 'crypto';
import { Request } from 'express';
import { RowDataPacket } from 'mysql2';
import { GoogleGenAI } from '@google/genai';
import { getDbPool } from './db';
import { getSessionUser, SessionUser } from './auth';

/**
 * Corporate Pure-BYOK AI & WhatsApp Gateway (AES-256-GCM Vault)
 *
 * Security & Architectural Guarantees:
 * 1. Pure BYOK: Every tenant uses its own Gemini API Key & Fonnte WA Token (Rp 0 central AI/WA cost).
 * 2. AES-256-GCM encryption at rest in dedicated `tenant_integrations` SQL table (isolated from `app_documents`).
 * 3. Mandatory authenticated session + active tenant verification + `ai_features` module guard.
 * 4. Per-user rate limiting so no single user can accidentally exhaust their school's API quota.
 * 5. Centralized usage metering in `tenant_ai_usage` for Admin Sekolah visibility.
 */

export const SUPPORTED_GEMINI_MODELS = [
  { id: 'auto', label: 'Otomatis (Disarankan — Pilih Model Terbaru & Tercepat)' },
  { id: 'gemini-flash-lite-latest', label: 'Gemini Flash-Lite Terbaru (Alias Resmi Google)' },
  { id: 'gemini-flash-latest', label: 'Gemini Flash Terbaru (Alias Resmi Google)' },
  { id: 'gemini-2.5-flash-lite', label: 'Gemini 2.5 Flash-Lite' },
  { id: 'gemini-2.5-flash', label: 'Gemini 2.5 Flash' },
];

const DEFAULT_FALLBACK_MODELS = [
  'gemini-flash-lite-latest',
  'gemini-flash-latest',
  'gemini-2.5-flash-lite',
  'gemini-2.5-flash',
];

// Cache live-discovered generateContent models per API key hash (30 min TTL, never stores plaintext key)
const discoveredModelsCache = new Map<string, { models: string[]; expiresAt: number }>();

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function scoreDiscoveredModel(modelId: string): number {
  const id = modelId.toLowerCase();
  if (id === 'gemini-flash-lite-latest') return 980;
  if (id === 'gemini-flash-latest') return 970;

  // Parse generation version (e.g. gemini-3.5-flash-lite -> 3.5, gemini-2.5-flash -> 2.5)
  const verMatch = id.match(/gemini-(\d+(?:\.\d+)?)/);
  const ver = verMatch ? parseFloat(verMatch[1]) : 0;

  // Heavily prioritize newer Gemini generations (3.x / 4.x > 2.5 > 2.0) and fast Flash/Flash-Lite tiers
  let score = Math.round(ver * 200);
  if (id.includes('flash-lite')) score += 120;
  else if (id.includes('flash')) score += 100;
  else if (id.includes('pro')) score += 50;
  else if (id.startsWith('gemma-3-27b') || id.startsWith('gemma-3-12b')) score = 320;

  // Slightly prefer stable GA over dated/preview snapshots within the exact same generation
  if (!id.includes('preview') && !id.includes('exp')) score += 15;
  // Deprioritize legacy 2.0/1.5 tiers so newer models are always tried first
  if (ver > 0 && ver < 2.5) score -= 250;
  return score;
}

export async function listAvailableGeminiModelsForKey(apiKey: string): Promise<string[]> {
  const ai = new GoogleGenAI({ apiKey });
  return discoverLiveGeminiModels(ai, apiKey);
}

async function discoverLiveGeminiModels(ai: GoogleGenAI, apiKey: string): Promise<string[]> {
  const keyHash = crypto.createHash('sha256').update(apiKey).digest('hex').slice(0, 16);
  const cached = discoveredModelsCache.get(keyHash);
  if (cached && Date.now() < cached.expiresAt) {
    return cached.models;
  }

  try {
    const pager: any = await withTimeout(ai.models.list(), 8000);
    const found: string[] = [];
    const excludedRe =
      /embedding|imagen|veo|tts|audio|live|robotics|computer-use|deep-research|aqa|image|banana|bisheng|vision-only|thinking-exp-01-21|gemini-1\./i;

    for await (const m of pager) {
      const rawName = String(m?.name || '').replace(/^models\//, '').trim();
      if (!rawName || excludedRe.test(rawName)) continue;
      const actions: string[] = Array.isArray(m?.supportedActions)
        ? m.supportedActions
        : Array.isArray(m?.supportedGenerationMethods)
          ? m.supportedGenerationMethods
          : [];
      if (actions.length > 0 && !actions.some((a) => String(a).toLowerCase().includes('generatecontent'))) {
        continue;
      }
      if (/^(gemini-|gemma-3-)/i.test(rawName)) {
        found.push(rawName);
      }
      if (found.length >= 60) break;
    }

    const ranked = Array.from(new Set(found))
      .sort((a, b) => scoreDiscoveredModel(b) - scoreDiscoveredModel(a) || b.localeCompare(a))
      .slice(0, 10);

    discoveredModelsCache.set(keyHash, {
      models: ranked,
      expiresAt: Date.now() + 30 * 60 * 1000,
    });
    return ranked;
  } catch (err: any) {
    console.warn('[aiGateway] Live model discovery skipped:', err?.message || err);
    return [];
  }
}

// Simple in-memory per-user rate limiter (protects each school's own BYOK quota)
const userRateBuckets = new Map<string, { count: number; resetAt: number }>();

function isUserRateLimited(key: string, maxRequests: number, windowMs: number): boolean {
  const now = Date.now();
  const entry = userRateBuckets.get(key);
  if (!entry || now > entry.resetAt) {
    userRateBuckets.set(key, { count: 1, resetAt: now + windowMs });
    return false;
  }
  if (entry.count >= maxRequests) return true;
  entry.count++;
  return false;
}

function getEncryptionKey(): Buffer {
  const secret =
    process.env.INTEGRATION_ENCRYPTION_KEY ||
    process.env.JWT_SECRET ||
    'dev-portal-sekolah-jwt-secret-change-me';
  return crypto.createHash('sha256').update(secret, 'utf8').digest();
}

export function encryptSecret(plaintext: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', getEncryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `v1:${iv.toString('hex')}:${authTag.toString('hex')}:${encrypted.toString('hex')}`;
}

export function decryptSecret(encoded: string | null | undefined): string | null {
  if (!encoded || typeof encoded !== 'string') return null;
  const parts = encoded.split(':');
  if (parts.length !== 4 || parts[0] !== 'v1') return null;

  try {
    const iv = Buffer.from(parts[1], 'hex');
    const authTag = Buffer.from(parts[2], 'hex');
    const ciphertext = Buffer.from(parts[3], 'hex');
    const decipher = crypto.createDecipheriv('aes-256-gcm', getEncryptionKey(), iv);
    decipher.setAuthTag(authTag);
    const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    return decrypted.toString('utf8');
  } catch (err) {
    console.error('[aiGateway] Failed to decrypt tenant secret:', err);
    return null;
  }
}

export function maskSecret(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.length <= 8) return '••••••••';
  return `${trimmed.slice(0, 4)}••••••••${trimmed.slice(-4)}`;
}

export function sanitizeTenantId(raw: unknown): string {
  return String(raw || '').trim().replace(/[^a-zA-Z0-9_\-]/g, '').slice(0, 120);
}

export function getErrorStatus(error: any): number | undefined {
  if (typeof error?.status === 'number') return error.status;
  if (typeof error?.code === 'number') return error.code;
  const msg = String(error?.message || '');
  const match = msg.match(/"code"\s*:\s*(\d{3})/);
  return match ? Number(match[1]) : undefined;
}

function isRetryableGeminiModelError(error: any): boolean {
  const status = getErrorStatus(error);
  if (status === 404 || status === 429 || status === 500 || status === 503 || status === 504) {
    return true;
  }
  const lower = String(error?.message || '').toLowerCase();
  return (
    lower.includes('unavailable') ||
    lower.includes('overloaded') ||
    lower.includes('high demand') ||
    lower.includes('resource_exhausted') ||
    lower.includes('timeout') ||
    lower.includes('timed out')
  );
}

export function formatGeminiError(error: any, fallbackMessage: string): string {
  const status = getErrorStatus(error);
  const rawMsg = String(error?.message || '');
  const lower = rawMsg.toLowerCase();

  if (lower.includes('timeout') || lower.includes('timed out') || lower.includes('aborted')) {
    return 'Koneksi ke server Google Gemini melebihi batas waktu (timeout). Periksa koneksi internet server lalu coba lagi.';
  }
  if (lower.includes('fetch failed') || lower.includes('enotfound') || lower.includes('econnrefused') || lower.includes('etimedout')) {
    return 'Server tidak dapat terhubung ke API Google Gemini (kendala jaringan/DNS/firewall). Pastikan komputer server terhubung ke internet.';
  }
  if (
    lower.includes('api_key_invalid') ||
    lower.includes('api key not valid') ||
    (status === 400 && lower.includes('api key'))
  ) {
    return 'Gemini API Key tidak valid. Pastikan Anda menyalin seluruh kunci dari Google AI Studio (diawali AIza...) tanpa spasi atau tanda kutip.';
  }
  if (status === 401 || status === 403 || lower.includes('permission_denied')) {
    return 'Gemini API Key ditolak atau tidak memiliki izin akses Generative Language API. Periksa pembatasan kunci di Google AI Studio.';
  }
  if (status === 404) {
    return 'Model Gemini yang dipilih tidak tersedia untuk API Key ini. Ubah pilihan model ke "Otomatis" lalu tes ulang.';
  }
  if (status === 429 || lower.includes('quota') || lower.includes('resource_exhausted')) {
    return 'Kuota Gemini API Key sedang penuh sementara (Rate Limit / Free Tier). Tunggu 1 menit atau periksa kuota di Google AI Studio.';
  }
  if (status === 503 || status === 504) {
    return 'Server AI Google Gemini sedang sibuk sementara. Silakan coba beberapa saat lagi.';
  }
  const shortDetail = rawMsg ? ` (${rawMsg.slice(0, 140)})` : '';
  return `${fallbackMessage}${shortDetail}`;
}

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('Gemini API request timeout')), timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function generateWithGeminiKey(
  apiKey: string,
  preferredModel: string,
  params: Omit<Parameters<GoogleGenAI['models']['generateContent']>[0], 'model'>,
  timeoutMs = 40000
) {
  const ai = new GoogleGenAI({ apiKey });

  // Discover live active newest models FIRST (cached 30 min) so newest generations (3.x+) are prioritized automatically
  const discovered = await discoverLiveGeminiModels(ai, apiKey);
  const candidates =
    preferredModel && preferredModel !== 'auto'
      ? Array.from(new Set([preferredModel, ...discovered, ...DEFAULT_FALLBACK_MODELS])).slice(0, 8)
      : Array.from(new Set([...discovered, ...DEFAULT_FALLBACK_MODELS])).slice(0, 8);

  let lastError: any;
  let primaryNon404Error: any = null;
  const busyModels: string[] = [];

  const attemptModel = async (model: string) => {
    return await withTimeout(
      ai.models.generateContent({
        ...params,
        model,
      }),
      timeoutMs
    );
  };

  // Pass 1: Try newest live-discovered + preferred models in priority order
  for (let i = 0; i < candidates.length; i++) {
    const model = candidates[i];
    try {
      const response = await attemptModel(model);
      return { response, model };
    } catch (error: any) {
      lastError = error;
      const st = getErrorStatus(error);
      console.warn(`[aiGateway] model=${model} failed (status=${st ?? 'unknown'}): ${String(error?.message || '').slice(0, 120)}`);
      if (!primaryNon404Error && st !== 404) {
        primaryNon404Error = error;
      }
      if (st === 503 || st === 504) {
        busyModels.push(model);
      }
      if (!isRetryableGeminiModelError(error)) {
        throw error;
      }
      if (st === 503 || st === 504 || st === 429) {
        await sleep(700);
      }
    }
  }

  // Pass 2: Final short-backoff retry on top 2 models that only hit transient 503/504
  if (busyModels.length > 0) {
    await sleep(1800);
    for (const model of busyModels.slice(0, 2)) {
      try {
        const response = await attemptModel(model);
        return { response, model };
      } catch (error: any) {
        lastError = error;
        const st = getErrorStatus(error);
        console.warn(`[aiGateway] Recovery retry model=${model} failed (status=${st ?? 'unknown'})`);
        if (!isRetryableGeminiModelError(error)) {
          throw error;
        }
      }
    }
  }

  throw primaryNon404Error || lastError;
}

export interface ResolvedTenantContext {
  ok: boolean;
  status?: number;
  code?: string;
  error?: string;
  user?: SessionUser;
  tenantId?: string;
  tenantData?: Record<string, any>;
}

/**
 * Resolves and verifies the authenticated user's active tenant.
 */
export async function resolveAuthenticatedTenant(
  req: Request,
  explicitTenantId?: unknown
): Promise<ResolvedTenantContext> {
  const user = getSessionUser(req);
  if (!user) {
    return {
      ok: false,
      status: 401,
      code: 'UNAUTHENTICATED',
      error: 'Sesi login diperlukan untuk menggunakan layanan AI/WhatsApp sekolah.',
    };
  }

  const pool = getDbPool();
  const requestedTenantId = sanitizeTenantId(explicitTenantId);

  // Load caller profile & memberships
  const [userRows] = await pool.query<RowDataPacket[]>(
    `SELECT data FROM app_documents WHERE collection_path = 'users' AND doc_id = ? LIMIT 1`,
    [user.uid]
  );
  const profile = userRows.length > 0 ? JSON.parse(userRows[0].data) : {};
  const profileRoles = new Set([
    String(profile.role || ''),
    ...(Array.isArray(profile.additionalRoles) ? profile.additionalRoles.map(String) : []),
  ]);
  const isPlatformStaff =
    profileRoles.has('platform_admin') ||
    profileRoles.has('platform_engineer') ||
    profileRoles.has('platform_support');

  const [membershipRows] = await pool.query<RowDataPacket[]>(
    `SELECT data FROM app_documents WHERE collection_path = 'tenant_memberships'`
  );
  const userTenantIds = new Set<string>();
  if (profile.tenantId) userTenantIds.add(String(profile.tenantId));

  for (const row of membershipRows) {
    try {
      const m = JSON.parse(row.data);
      if (
        (m.userId === user.uid || m.email === user.email) &&
        m.tenantId &&
        m.status !== 'suspended' &&
        m.status !== 'disabled'
      ) {
        userTenantIds.add(String(m.tenantId));
      }
    } catch {
      // ignore
    }
  }

  const [tenantRows] = await pool.query<RowDataPacket[]>(
    `SELECT doc_id, data, created_at FROM app_documents WHERE collection_path = 'tenants' ORDER BY created_at ASC`
  );

  let targetTenantId = requestedTenantId;
  if (!targetTenantId) {
    // Auto-resolve from user membership, or fallback to sole tenant
    targetTenantId = Array.from(userTenantIds)[0] || (tenantRows.length === 1 ? tenantRows[0].doc_id : '');
  }

  if (!targetTenantId) {
    return {
      ok: false,
      status: 400,
      code: 'TENANT_REQUIRED',
      error: 'Identitas sekolah aktif tidak ditemukan.',
    };
  }

  const tenantRow = tenantRows.find((r) => r.doc_id === targetTenantId);
  if (!tenantRow) {
    return {
      ok: false,
      status: 404,
      code: 'TENANT_NOT_FOUND',
      error: 'Sekolah tidak ditemukan.',
    };
  }

  // Enforce membership for non-platform users (allow primary tenant legacy fallback if single tenant)
  const isMember =
    isPlatformStaff ||
    userTenantIds.has(targetTenantId) ||
    (userTenantIds.size === 0 && tenantRows.length === 1 && tenantRows[0].doc_id === targetTenantId);

  if (!isMember) {
    return {
      ok: false,
      status: 403,
      code: 'TENANT_ACCESS_DENIED',
      error: 'Akses ditolak: Anda tidak terdaftar sebagai anggota sekolah ini.',
    };
  }

  const tenantData = JSON.parse(tenantRow.data);
  if (tenantData.status === 'SUSPENDED' || tenantData.status === 'ARCHIVED') {
    return {
      ok: false,
      status: 403,
      code: 'TENANT_INACTIVE',
      error: 'Portal sekolah ini sedang tidak aktif.',
    };
  }

  return {
    ok: true,
    user,
    tenantId: targetTenantId,
    tenantData,
  };
}

async function checkAiModuleGuard(
  tenantData: Record<string, any>
): Promise<{ ok: boolean; status?: number; code?: string; error?: string }> {
  const entitlements: string[] | null = Array.isArray(tenantData.entitlements)
    ? tenantData.entitlements
    : Array.isArray(tenantData.features)
      ? tenantData.features
      : null;

  if (entitlements && !entitlements.includes('ai') && !entitlements.includes('ai_features')) {
    return {
      ok: false,
      status: 403,
      code: 'AI_MODULE_DISABLED',
      error: 'Modul AI belum diaktifkan untuk sekolah ini.',
    };
  }

  const pool = getDbPool();
  const [modRows] = await pool.query<RowDataPacket[]>(
    `SELECT data FROM app_documents WHERE collection_path = 'platform_modules' AND doc_id IN ('ai', 'ai_features') LIMIT 1`
  );
  if (modRows.length > 0) {
    try {
      const mod = JSON.parse(modRows[0].data);
      if (mod.status === 'MAINTENANCE' || mod.status === 'ARCHIVED') {
        return {
          ok: false,
          status: 503,
          code: 'AI_MODULE_MAINTENANCE',
          error: mod.maintenanceMessage || 'Modul AI sedang dalam pemeliharaan sistem pusat.',
        };
      }
    } catch {
      // ignore
    }
  }

  return { ok: true };
}

async function recordAiUsage(params: {
  tenantId: string;
  userUid: string;
  userEmail: string;
  feature: string;
  modelUsed?: string;
  status: 'success' | 'error';
}) {
  try {
    const pool = getDbPool();
    const now = Date.now();
    const monthKey = new Date(now).toISOString().slice(0, 7);
    await pool.query(
      `INSERT INTO tenant_ai_usage (tenant_id, user_uid, user_email, feature, model_used, status, month_key, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        params.tenantId,
        params.userUid,
        params.userEmail,
        params.feature.slice(0, 80),
        params.modelUsed ? params.modelUsed.slice(0, 100) : null,
        params.status,
        monthKey,
        now,
      ]
    );
  } catch (err) {
    console.warn('[aiGateway] Failed to log AI usage:', err);
  }
}

export interface CallTenantAIResult {
  ok: boolean;
  status?: number;
  code?: string;
  error?: string;
  response?: any;
  model?: string;
}

/**
 * Single centralized Pure-BYOK entry point for ALL AI features across every module.
 */
export async function callTenantAI(
  req: Request,
  options: {
    tenantId?: unknown;
    feature: string;
    contents: Parameters<GoogleGenAI['models']['generateContent']>[0]['contents'];
    config?: Parameters<GoogleGenAI['models']['generateContent']>[0]['config'];
    fallbackErrorMessage?: string;
  }
): Promise<CallTenantAIResult> {
  const ctx = await resolveAuthenticatedTenant(req, options.tenantId);
  if (!ctx.ok || !ctx.user || !ctx.tenantId || !ctx.tenantData) {
    return { ok: false, status: ctx.status || 401, code: ctx.code, error: ctx.error };
  }

  const modCheck = await checkAiModuleGuard(ctx.tenantData);
  if (!modCheck.ok) {
    return { ok: false, status: modCheck.status, code: modCheck.code, error: modCheck.error };
  }

  // Per-user rate limit (30 requests / 10 minutes) to safeguard the school's BYOK quota
  if (isUserRateLimited(`ai:${ctx.tenantId}:${ctx.user.uid}`, 30, 10 * 60 * 1000)) {
    return {
      ok: false,
      status: 429,
      code: 'USER_RATE_LIMITED',
      error: 'Terlalu banyak permintaan AI dalam waktu singkat. Tunggu beberapa menit sebelum mencoba lagi.',
    };
  }

  const pool = getDbPool();
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT ai_model, gemini_api_key_enc FROM tenant_integrations WHERE tenant_id = ? LIMIT 1`,
    [ctx.tenantId]
  );

  const apiKey = rows.length > 0 ? decryptSecret(rows[0].gemini_api_key_enc) : null;
  const preferredModel = rows.length > 0 && rows[0].ai_model ? String(rows[0].ai_model) : 'auto';

  if (!apiKey) {
    return {
      ok: false,
      status: 422,
      code: 'AI_KEY_NOT_CONFIGURED',
      error:
        'Fitur AI belum dihubungkan untuk sekolah ini. Minta Admin Sekolah mengisi Gemini API Key sekolah (gratis di Google AI Studio) melalui menu Pengaturan → Integrasi AI & WhatsApp.',
    };
  }

  try {
    const { response, model } = await generateWithGeminiKey(apiKey, preferredModel, {
      contents: options.contents,
      config: options.config,
    });

    await recordAiUsage({
      tenantId: ctx.tenantId,
      userUid: ctx.user.uid,
      userEmail: ctx.user.email,
      feature: options.feature,
      modelUsed: model,
      status: 'success',
    });

    return { ok: true, response, model };
  } catch (err: any) {
    console.error(`[aiGateway:${options.feature}] Gemini error:`, err);
    await recordAiUsage({
      tenantId: ctx.tenantId,
      userUid: ctx.user.uid,
      userEmail: ctx.user.email,
      feature: options.feature,
      status: 'error',
    });

    return {
      ok: false,
      status: 500,
      code: 'AI_PROVIDER_ERROR',
      error: formatGeminiError(err, options.fallbackErrorMessage || 'Gagal memproses permintaan AI.'),
    };
  }
}

/**
 * Single centralized Pure-BYOK entry point for tenant WhatsApp notifications (Fonnte).
 */
export async function sendTenantWhatsApp(
  req: Request,
  options: {
    tenantId?: unknown;
    target?: string;
    message: string;
  }
): Promise<{ ok: boolean; status?: number; code?: string; error?: string; data?: any }> {
  const ctx = await resolveAuthenticatedTenant(req, options.tenantId);
  if (!ctx.ok || !ctx.user || !ctx.tenantId) {
    return { ok: false, status: ctx.status || 401, code: ctx.code, error: ctx.error };
  }

  if (isUserRateLimited(`wa:${ctx.tenantId}:${ctx.user.uid}`, 20, 10 * 60 * 1000)) {
    return {
      ok: false,
      status: 429,
      code: 'USER_RATE_LIMITED',
      error: 'Terlalu banyak pengiriman WhatsApp dalam waktu singkat. Coba lagi nanti.',
    };
  }

  const message = String(options.message || '').trim();
  if (!message) {
    return { ok: false, status: 400, code: 'EMPTY_MESSAGE', error: 'Isi pesan WhatsApp tidak boleh kosong.' };
  }

  const pool = getDbPool();
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT fonnte_token_enc, fonnte_group_id FROM tenant_integrations WHERE tenant_id = ? LIMIT 1`,
    [ctx.tenantId]
  );

  const token = rows.length > 0 ? decryptSecret(rows[0].fonnte_token_enc) : null;
  const defaultGroup = rows.length > 0 && rows[0].fonnte_group_id ? String(rows[0].fonnte_group_id) : '';
  const actualTarget = String(options.target || defaultGroup || '').trim();

  if (!token) {
    return {
      ok: false,
      status: 422,
      code: 'WA_TOKEN_NOT_CONFIGURED',
      error:
        'WhatsApp Gateway sekolah belum dihubungkan. Minta Admin Sekolah mengisi Token Fonnte sekolah di menu Pengaturan → Integrasi AI & WhatsApp.',
    };
  }

  if (!actualTarget) {
    return {
      ok: false,
      status: 400,
      code: 'WA_TARGET_REQUIRED',
      error: 'Nomor tujuan atau ID Grup Laporan WhatsApp belum diatur oleh Admin Sekolah.',
    };
  }

  try {
    const response = await fetch('https://api.fonnte.com/send', {
      method: 'POST',
      headers: {
        Authorization: token,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        target: actualTarget,
        message,
        delay: '1',
      }),
    });

    const data = await response.json().catch(() => ({}));
    if (!response.ok || data?.status === false) {
      return {
        ok: false,
        status: 502,
        code: 'WA_PROVIDER_ERROR',
        error: data?.reason || 'Gagal mengirim pesan melalui Fonnte. Periksa Token Fonnte & nomor/grup tujuan.',
      };
    }

    return { ok: true, data };
  } catch (err: any) {
    console.error('[aiGateway:send-wa] Error:', err);
    return {
      ok: false,
      status: 502,
      code: 'WA_NETWORK_ERROR',
      error: 'Gagal menghubungi server Fonnte WhatsApp Gateway.',
    };
  }
}
