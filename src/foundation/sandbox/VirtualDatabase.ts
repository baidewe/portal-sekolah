import { get, set, del } from 'idb-keyval';
import { DEFAULT_FALLBACK_SANDBOX_DATA } from './defaultSandboxData';
import { handleVirtualLmsRequest } from './virtualLmsEngine';
import {
  buildPrincipalExecutiveSnapshot,
  serializeExecutiveSnapshotForAi,
} from '../../domains/academic/principalExecutiveAnalytics';
import {
  VALID_PRINCIPAL_SKILLS,
  buildVirtualPrincipalAiResult,
  type PrincipalAiReportRecord,
  type PrincipalAiSkillId,
} from '../../domains/academic/principalSkillEngine';

export interface VirtualMutationLog {
  id: string;
  timestamp: string;
  type?: 'CREATE' | 'UPDATE' | 'DELETE';
  operation?: 'CREATE' | 'UPDATE' | 'DELETE';
  collection: string;
  docId: string;
  summary?: string;
  payload?: any;
  data?: any;
}

export interface MockNetworkLog {
  id: string;
  timestamp: string;
  service?: 'WHATSAPP' | 'EMAIL' | 'SMS' | 'WEBHOOK' | 'STORAGE' | 'API';
  method?: string;
  url?: string;
  target?: string;
  message?: string;
  payload?: any;
  status: 'MOCKED_INTERCEPTED';
}

export interface VirtualSnapshotMeta {
  tenantId: string;
  schoolName: string;
  snapshotAt: number;
  collectionCount: number;
  docCount: number;
  source: 'live_mysql' | 'fallback' | 'imported';
}

const IDB_MODE_KEY = 'virtualMode';
const IDB_TABLES_KEY = 'virtual_db_tables';
const IDB_MUTATIONS_KEY = 'virtual_mutation_logs';
const IDB_NETWORK_KEY = 'virtual_network_logs';
const IDB_QUOTA_KEY = 'virtual_quota_warning';
const IDB_META_KEY = 'virtual_snapshot_meta';
const IDB_IMPERSONATED_UID_KEY = 'virtual_impersonated_uid';

export interface VirtualActorSnapshot {
  uid: string;
  name: string;
  email: string;
  role: string;
  additionalRoles: string[];
  className: string;
  status: string;
}

type ChangeListener = (collection: string, action: string, data?: any) => void;

// --- Firestore-Parity Sentinel & Query Helpers ---

function makeVirtualServerTimestamp() {
  const now = Date.now();
  return {
    __firestoreTimestamp: true,
    seconds: Math.floor(now / 1000),
    nanoseconds: (now % 1000) * 1_000_000,
  };
}

function resolveSentinelsForCreate(obj: any): any {
  if (obj === null || obj === undefined) return obj;
  if (Array.isArray(obj)) return obj.map(resolveSentinelsForCreate);
  if (typeof obj === 'object') {
    if (obj.__firestoreSentinel === 'serverTimestamp') {
      return makeVirtualServerTimestamp();
    }
    if (obj.__firestoreSentinel === 'deleteField') {
      return undefined;
    }
    const out: Record<string, any> = {};
    for (const [k, v] of Object.entries(obj)) {
      const resolved = resolveSentinelsForCreate(v);
      if (resolved !== undefined) {
        out[k] = resolved;
      }
    }
    return out;
  }
  return obj;
}

function setNestedField(target: Record<string, any>, keyPath: string, value: any) {
  const parts = keyPath.split('.');
  let current = target;
  for (let i = 0; i < parts.length - 1; i++) {
    const part = parts[i];
    if (!current[part] || typeof current[part] !== 'object' || Array.isArray(current[part])) {
      current[part] = {};
    }
    current = current[part];
  }
  const last = parts[parts.length - 1];
  if (value && typeof value === 'object' && value.__firestoreSentinel === 'deleteField') {
    delete current[last];
  } else {
    const resolved = resolveSentinelsForCreate(value);
    if (resolved !== undefined) {
      current[last] = resolved;
    }
  }
}

function applyVirtualMergeOrUpdate(
  existing: Record<string, any>,
  patch: Record<string, any>,
  isDotNotationUpdate: boolean
): Record<string, any> {
  const clone = JSON.parse(JSON.stringify(existing || {}));
  for (const [key, val] of Object.entries(patch || {})) {
    if (val && typeof val === 'object' && val.__firestoreSentinel === 'deleteField') {
      if (isDotNotationUpdate && key.includes('.')) {
        setNestedField(clone, key, val);
      } else {
        delete clone[key];
      }
    } else if (isDotNotationUpdate && key.includes('.')) {
      setNestedField(clone, key, val);
    } else {
      const resolved = resolveSentinelsForCreate(val);
      if (resolved !== undefined) {
        clone[key] = resolved;
      }
    }
  }
  return clone;
}

function getFieldValue(docObj: Record<string, any>, docId: string, fieldPath: string): any {
  if (fieldPath === '__name__') return docId;
  const parts = fieldPath.split('.');
  let cur: any = docObj;
  for (const part of parts) {
    if (cur === null || cur === undefined) return undefined;
    cur = cur[part];
  }
  return cur;
}

function normalizeComparable(val: any): any {
  if (val && typeof val === 'object') {
    if (val.__firestoreTimestamp && typeof val.seconds === 'number') {
      return val.seconds * 1000 + Math.floor((val.nanoseconds || 0) / 1_000_000);
    }
    if (typeof val.seconds === 'number' && typeof val.nanoseconds === 'number') {
      return val.seconds * 1000 + Math.floor(val.nanoseconds / 1_000_000);
    }
  }
  return val;
}

function matchesWhere(docObj: Record<string, any>, docId: string, field: string, op: string, target: any): boolean {
  const rawVal = getFieldValue(docObj, docId, field);
  const val = normalizeComparable(rawVal);
  const cmpTarget = normalizeComparable(target);

  switch (op) {
    case '==':
      return val === cmpTarget;
    case '!=':
      return val !== cmpTarget;
    case '<':
      return val !== undefined && val !== null && val < cmpTarget;
    case '<=':
      return val !== undefined && val !== null && val <= cmpTarget;
    case '>':
      return val !== undefined && val !== null && val > cmpTarget;
    case '>=':
      return val !== undefined && val !== null && val >= cmpTarget;
    case 'in':
      return Array.isArray(target) && target.map(normalizeComparable).includes(val);
    case 'not-in':
      return Array.isArray(target) && !target.map(normalizeComparable).includes(val);
    case 'array-contains':
      return Array.isArray(rawVal) && rawVal.map(normalizeComparable).includes(cmpTarget);
    case 'array-contains-any':
      return (
        Array.isArray(rawVal) &&
        Array.isArray(target) &&
        rawVal.map(normalizeComparable).some((item) => target.map(normalizeComparable).includes(item))
      );
    default:
      return true;
  }
}

export function applyVirtualQueryConstraints(
  entries: { id: string; data: Record<string, any> }[],
  constraints: any[] = []
): { id: string; data: Record<string, any> }[] {
  let docs = [...entries];
  const whereList = constraints.filter((c) => c?.type === 'where');
  const orderList = constraints.filter((c) => c?.type === 'orderBy');
  const limitClause = constraints.find((c) => c?.type === 'limit');

  for (const w of whereList) {
    docs = docs.filter((d) => matchesWhere(d.data, d.id, w.field, w.op, w.value));
  }

  if (orderList.length > 0) {
    docs.sort((a, b) => {
      for (const ord of orderList) {
        const av = normalizeComparable(getFieldValue(a.data, a.id, ord.field));
        const bv = normalizeComparable(getFieldValue(b.data, b.id, ord.field));
        if (av === bv) continue;
        if (av === undefined || av === null) return ord.direction === 'desc' ? 1 : -1;
        if (bv === undefined || bv === null) return ord.direction === 'desc' ? -1 : 1;
        const cmp = av < bv ? -1 : 1;
        return ord.direction === 'desc' ? -cmp : cmp;
      }
      return 0;
    });
  }

  if (limitClause && typeof limitClause.value === 'number' && limitClause.value >= 0) {
    docs = docs.slice(0, limitClause.value);
  }

  return docs;
}

// Read-only POST endpoints allowed to pass through in Virtual Mode
const ALLOWED_READONLY_POST_PATHS = [
  '/api/auth/',
  '/api/curriculum-kb/effective-jp',
  '/api/tenant-integrations/ai/test',
  '/api/tenant-integrations/personal-ai/test',
  '/api/ai/',
  '/api/analyze-calendar',
  '/api/generate-template',
  '/api/db/get-doc',
  '/api/db/query',
];

class VirtualDatabaseEngine {
  private active: boolean = false;
  private tables: Record<string, Record<string, any>> = {};
  private mutationLogs: VirtualMutationLog[] = [];
  private networkLogs: MockNetworkLog[] = [];
  private snapshotMeta: VirtualSnapshotMeta | null = null;
  private listeners: Set<ChangeListener> = new Set();
  private originalFetch: typeof window.fetch | null = null;
  private initialized: boolean = false;
  private quotaExceeded: boolean = false;
  private quotaErrorMessage: string = '';
  private impersonatedUid: string | null = null;
  private fallbackRealActor: VirtualActorSnapshot | null = null;
  private publicDemoActive: boolean = false;

  private async rawFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
    if (this.originalFetch) {
      return this.originalFetch.call(window, input, init);
    }
    return window.fetch(input, init);
  }

  async init(): Promise<boolean> {
    if (this.initialized) return this.active;
    try {
      const savedMode = await get(IDB_MODE_KEY);
      if (savedMode === 'true') {
        this.active = true;
        const savedTables = await get(IDB_TABLES_KEY);
        if (savedTables && typeof savedTables === 'object') {
          this.tables = savedTables;
        } else {
          this.tables = JSON.parse(JSON.stringify(DEFAULT_FALLBACK_SANDBOX_DATA));
        }
        const savedMutations = await get(IDB_MUTATIONS_KEY);
        if (Array.isArray(savedMutations)) {
          this.mutationLogs = savedMutations;
        }
        const savedNetwork = await get(IDB_NETWORK_KEY);
        if (Array.isArray(savedNetwork)) {
          this.networkLogs = savedNetwork;
        }
        const savedMeta = await get(IDB_META_KEY);
        if (savedMeta && typeof savedMeta === 'object') {
          this.snapshotMeta = savedMeta;
        }
        const savedQuota = await get(IDB_QUOTA_KEY);
        if (savedQuota) {
          this.quotaExceeded = true;
          this.quotaErrorMessage = String(savedQuota);
        }
        const savedImpersonated = await get(IDB_IMPERSONATED_UID_KEY);
        if (typeof savedImpersonated === 'string' && savedImpersonated.trim()) {
          this.impersonatedUid = savedImpersonated.trim();
        }
        this.setupNetworkInterceptor();
      }
    } catch (e) {
      console.error('[VirtualDB] Init error:', e);
      this.tables = JSON.parse(JSON.stringify(DEFAULT_FALLBACK_SANDBOX_DATA));
    }
    this.initialized = true;
    return this.active;
  }

  isActive(): boolean {
    return this.active;
  }

  isPublicDemo(): boolean {
    return this.active && this.publicDemoActive;
  }

  isQuotaExceeded(): boolean {
    return this.quotaExceeded;
  }

  getQuotaErrorMessage(): string {
    return this.quotaErrorMessage;
  }

  getSnapshotMeta(): VirtualSnapshotMeta | null {
    return this.snapshotMeta;
  }

  getTables(): Record<string, Record<string, any>> {
    return this.tables;
  }

  setFallbackRealActor(actor: VirtualActorSnapshot | null): void {
    this.fallbackRealActor = actor;
  }

  getImpersonatedUid(): string | null {
    return this.active ? this.impersonatedUid : null;
  }

  getImpersonatedUser(): any | null {
    if (!this.active || !this.impersonatedUid) return null;
    const usersTable = this.tables['users'] || {};
    if (usersTable[this.impersonatedUid]) {
      const u = usersTable[this.impersonatedUid];
      return { ...u, uid: u.uid || this.impersonatedUid };
    }
    for (const [docId, u] of Object.entries(usersTable)) {
      if (u && (u.uid === this.impersonatedUid || u.id === this.impersonatedUid)) {
        return { ...u, uid: u.uid || docId };
      }
    }
    return null;
  }

  getEffectiveActor(): VirtualActorSnapshot | null {
    if (!this.active) return null;
    const sim = this.getImpersonatedUser();
    if (sim) {
      return {
        uid: String(sim.uid || sim.id || ''),
        name: String(sim.name || sim.displayName || 'Akun Uji'),
        email: String(sim.email || ''),
        role: String(sim.role || ''),
        additionalRoles: Array.isArray(sim.additionalRoles) ? sim.additionalRoles.map(String) : [],
        className: String(sim.className || ''),
        status: String(sim.status || 'active'),
      };
    }
    return this.fallbackRealActor;
  }

  async setImpersonatedUid(uid: string | null): Promise<void> {
    if (!this.active) {
      this.impersonatedUid = null;
      await del(IDB_IMPERSONATED_UID_KEY).catch(() => {});
      return;
    }
    const nextUid = uid ? String(uid).trim() : '';
    this.impersonatedUid = nextUid || null;
    if (this.impersonatedUid) {
      if (!this.publicDemoActive) {
        await set(IDB_IMPERSONATED_UID_KEY, this.impersonatedUid).catch(() => {});
      }
      const simUser = this.getImpersonatedUser();
      this.logMutation({
        type: 'UPDATE',
        operation: 'UPDATE',
        collection: 'sandbox_persona',
        docId: this.impersonatedUid,
        summary: `Simulasi Akun Aktif: ${simUser?.name || this.impersonatedUid} (Role: ${simUser?.role || '-'}${simUser?.className ? `, Kelas ${simUser.className}` : ''})`,
      });
    } else {
      if (!this.publicDemoActive) {
        await del(IDB_IMPERSONATED_UID_KEY).catch(() => {});
      }
      this.logMutation({
        type: 'UPDATE',
        operation: 'UPDATE',
        collection: 'sandbox_persona',
        docId: 'real_admin',
        summary: 'Simulasi Akun Dihentikan: Kembali ke identitas asli Admin Sekolah.',
      });
    }
    this.notifyListeners('sandbox_persona', 'IMPERSONATE', { uid: this.impersonatedUid });
  }

  getMutationLogs(): VirtualMutationLog[] {
    return [...this.mutationLogs];
  }

  getNetworkLogs(): MockNetworkLog[] {
    return [...this.networkLogs];
  }

  clearMutationLogs(): void {
    this.mutationLogs = [];
    this.persistLogs();
    this.notifyListeners('*', 'CLEAR_LOGS');
  }

  clearNetworkLogs(): void {
    this.networkLogs = [];
    this.persistLogs();
    this.notifyListeners('*', 'CLEAR_NETWORK');
  }

  subscribe(listener: ChangeListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notifyListeners(collection: string, action: string, data?: any) {
    this.listeners.forEach((fn) => {
      try {
        fn(collection, action, data);
      } catch (err) {
        console.error('[VirtualDB] Listener notification error:', err);
      }
    });
  }

  private async persistTables() {
    if (this.publicDemoActive) return;
    try {
      await set(IDB_TABLES_KEY, this.tables);
      if (this.snapshotMeta) {
        await set(IDB_META_KEY, this.snapshotMeta);
      }
    } catch (e) {
      console.error('[VirtualDB] Persist error:', e);
    }
  }

  private async persistLogs() {
    if (this.publicDemoActive) return;
    try {
      await set(IDB_MUTATIONS_KEY, this.mutationLogs.slice(0, 300));
      await set(IDB_NETWORK_KEY, this.networkLogs.slice(0, 300));
    } catch (e) {
      console.error('[VirtualDB] Log persist error:', e);
    }
  }

  /**
   * Safe-by-Default Network Interceptor:
   * - Allows read-only GETs & whitelisted compute POSTs
   * - Simulates PUT/GET /api/curriculum-kb & POST /api/storage/upload inside local sandbox memory
   * - AUTOMATICALLY intercepts & mocks ALL other mutating POST/PUT/PATCH/DELETE calls to /api/*
   *   (including any future endpoints!) so ZERO mutations can ever leak to live MySQL or disk.
   */
  private setupNetworkInterceptor() {
    if (typeof window === 'undefined') return;
    if (!this.originalFetch) {
      this.originalFetch = window.fetch.bind(window);
    }

    const self = this;
    window.fetch = async function (input: RequestInfo | URL, init?: RequestInit) {
      const urlString = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      const method = String(init?.method || (typeof input !== 'string' && !(input instanceof URL) ? input.method : 'GET') || 'GET').toUpperCase();

      if (!self.active) {
        return self.rawFetch(input, init);
      }

      // Normalize pathname & query params for /api/* matching
      let pathname = urlString;
      let searchParams = new URLSearchParams();
      try {
        const parsedUrl = new URL(urlString, window.location.origin);
        pathname = parsedUrl.pathname;
        searchParams = parsedUrl.searchParams;
      } catch {
        // relative string fallback
      }

      // 0. Public Demo Mode guards (never hit live auth-protected curriculum/AI endpoints as guest)
      if (self.publicDemoActive) {
        if (method === 'GET' && pathname === '/api/curriculum-kb') {
          const tid = self.snapshotMeta?.tenantId || 'demo-nusantara';
          const defaultDemoSchoolKb = {
            tenantId: tid,
            curriculumFramework: 'KURIKULUM_MERDEKA',
            schoolLevel: 'SMA',
            visionMissionValues:
              'Terwujudnya lulusan berkarakter mulia, bernalar kritis, menguasai literasi digital, dan berwawasan lingkungan.',
            defaultKktp: 75,
            p5Themes: 'Gaya Hidup Berkelanjutan, Kearifan Lokal, Rekayasa dan Teknologi',
            localContentNotes: 'Literasi Digital, Bahasa Daerah, & Riset Karya Ilmiah Remaja',
            subjectAtpOverrides: [
              {
                subject: 'Matematika',
                phase: 'F',
                kktp: 78,
                atpNotes:
                  'Semester Ganjil fokus Komposisi & Invers Fungsi, Lingkaran, dan Statistika Bivariat; Semester Genap fokus Matriks, Transformasi Geometri, dan Turunan Fungsi Aljabar.',
                customCp: '',
              },
              {
                subject: 'Informatika',
                phase: 'F',
                kktp: 76,
                atpNotes:
                  'Prioritaskan proyek berpikir komputasional, analisis data spreadsheet/Python dasar, dan etika AI sekolah.',
                customCp: '',
              },
            ],
            updatedAt: Date.now() - 86400_000,
            updatedBy: 'Dewi Kartika, S.Pd., M.M.',
          };
          const storedKb = self.tables['curriculum_kb']?.[tid];
          const schoolKb = storedKb
            ? {
                ...defaultDemoSchoolKb,
                ...storedKb,
                subjectAtpOverrides: Array.isArray(storedKb.subjectAtpOverrides)
                  ? storedKb.subjectAtpOverrides
                  : defaultDemoSchoolKb.subjectAtpOverrides,
              }
            : defaultDemoSchoolKb;

          return new Response(
            JSON.stringify({
              success: true,
              tenantId: tid,
              virtualMode: true,
              schoolKb,
              nationalCatalog: [
                {
                  subjectKey: 'matematika',
                  subjectName: 'Matematika',
                  aliases: ['MTK', 'Matematika Wajib', 'Matematika Tingkat Lanjut'],
                  phases: {
                    E: {
                      elements: ['Bilangan', 'Aljabar dan Fungsi', 'Pengukuran', 'Geometri', 'Analisis Data dan Peluang'],
                      coreScope: ['Eksponen & Logaritma', 'Barisan & Deret', 'Trigonometri Dasar', 'Statistika & Peluang'],
                      cpSummary:
                        'Peserta didik mampu menggeneralisasi sifat bilangan berpangkat, memodelkan masalah kontekstual dengan fungsi/persamaan, dan menganalisis data secara kritis.',
                    },
                    F: {
                      elements: ['Aljabar dan Fungsi', 'Geometri', 'Analisis Data dan Peluang', 'Kalkulus'],
                      coreScope: ['Komposisi & Invers Fungsi', 'Lingkaran & Garis Singgung', 'Statistika Bivariat', 'Matriks & Transformasi', 'Turunan'],
                      cpSummary:
                        'Peserta didik mampu memodelkan fenomena menggunakan fungsi komposisi/invers, teorema lingkaran, matriks, regresi linear, serta konsep turunan.',
                    },
                  },
                },
                {
                  subjectKey: 'fisika',
                  subjectName: 'Fisika',
                  aliases: ['IPA Fisika', 'FIS'],
                  phases: {
                    F: {
                      elements: ['Pemahaman Fisika', 'Keterampilan Proses'],
                      coreScope: ['Vektor & Kinematika', 'Dinamika Gerak', 'Fluida', 'Gelombang & Optik', 'Termodinamika'],
                      cpSummary:
                        'Peserta didik mampu menerapkan konsep dan prinsip vektor, kinematika, dinamika, fluida, dan termodinamika melalui penyelidikan ilmiah.',
                    },
                  },
                },
                {
                  subjectKey: 'ekonomi',
                  subjectName: 'Ekonomi',
                  aliases: ['IPS Ekonomi', 'EKO'],
                  phases: {
                    F: {
                      elements: ['Pemahaman Konsep', 'Keterampilan Proses'],
                      coreScope: ['Badan Usaha & Koperasi', 'Pendapatan Nasional', 'Ketenagakerjaan & Inflasi', 'Kebijakan Moneter & Fiskal'],
                      cpSummary:
                        'Peserta didik mampu memahami dan menganalisis struktur badan usaha, perhitungan pendapatan nasional, inflasi, serta kebijakan ekonomi makro.',
                    },
                  },
                },
                {
                  subjectKey: 'informatika',
                  subjectName: 'Informatika',
                  aliases: ['TIK', 'Komputer', 'Coding'],
                  phases: {
                    E: {
                      elements: ['Berpikir Komputasional', 'Literasi Digital', 'Analisis Data', 'Algoritma & Pemrograman'],
                      coreScope: ['Dekomposisi & Abstraksi', 'Pengolahan Data', 'Keamanan & Etika Digital', 'Dasar Pemrograman'],
                      cpSummary:
                        'Peserta didik mampu menerapkan strategi algoritmik standar, memanfaatkan perangkat TIK secara etis, dan membangun solusi komputasional sederhana.',
                    },
                    F: {
                      elements: ['Berpikir Komputasional', 'Jaringan Komputer', 'Analisis Data', 'Dampak Sosial Informatika'],
                      coreScope: ['Struktur Data & Algoritma', 'Pemodelan Data', 'Keamanan Informasi', 'Etika Kecerdasan Artifisial'],
                      cpSummary:
                        'Peserta didik mampu merancang solusi perangkat lunak dan analisis data terstruktur dengan mempertimbangkan keamanan serta etika digital.',
                    },
                  },
                },
              ],
              mandatoryModulAjarRules: [
                'Mengacu pada CP BSKAP 046/H/KR/2025 & prinsip Deep Learning (Berkesadaran, Bermakna, Menggembirakan).',
                'Wajib memuat Identitas Modul, Tujuan Pembelajaran (TP), Pemahaman Bermakna, Langkah Kegiatan Inti, dan Asesmen Formatif/Sumatif.',
                'Menyelaraskan alokasi JP dengan Kalender Akademik & Minggu Efektif sekolah.',
              ],
              mandatoryRaportRules: [
                'Deskripsi capaian kompetensi wajib konstruktif, spesifik pada TP yang dikuasai dan yang perlu pendampingan.',
                'Nilai akhir dan ketuntasan mengacu pada KKTP sekolah/mapel yang ditetapkan Waka Kurikulum.',
              ],
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }

        if (method === 'POST' && pathname === '/api/curriculum-kb/effective-jp') {
          let reqBody: any = {};
          try {
            if (typeof init?.body === 'string') reqBody = JSON.parse(init.body);
          } catch {}
          const normStr = (v: unknown) => String(v || '').trim().toLowerCase();
          const targetSubj = normStr(reqBody.subject);
          const targetCls = normStr(reqBody.className);
          let jpPerWeek = 4;
          for (const d of Object.values(self.tables['curriculum_data'] || {})) {
            if (d && Array.isArray((d as any).teachingLoads)) {
              const found = (d as any).teachingLoads.find(
                (l: any) => normStr(l.subject) === targetSubj && normStr(l.className) === targetCls
              );
              if (found) {
                jpPerWeek = Number(found.hours || 4);
                break;
              }
            }
          }
          const effectiveWeeks = 18;
          const availableJP = jpPerWeek * effectiveWeeks;
          return new Response(
            JSON.stringify({
              success: true,
              virtualMode: true,
              jpCalc: {
                jpPerWeek,
                effectiveWeeks,
                effectiveMeetings: effectiveWeeks,
                holidayDeductedJP: jpPerWeek,
                availableJP,
                ganjilJP: availableJP,
                genapJP: availableJP,
                totalYearJP: availableJP * 2,
                deductedDates: [],
              },
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }

        if (method === 'POST' && pathname === '/api/ai/teacher/generate-rpp-structured') {
          let body: any = {};
          try {
            if (typeof init?.body === 'string') body = JSON.parse(init.body);
          } catch {}
          const subj = String(body.subject || 'Matematika');
          const cls = String(body.className || 'XI-IPA');
          const topic = String(body.topic || 'Penerapan Konsep dalam Masalah Nyata');
          const jpCount = Math.max(1, Math.min(8, Number(body.jpCount || 2)));
          const totalMenit = jpCount * 45;
          const m1 = Math.max(10, Math.round(totalMenit * 0.12));
          const m2 = Math.max(15, Math.round(totalMenit * 0.28));
          const m4 = Math.max(10, Math.round(totalMenit * 0.15));
          const m5 = Math.max(5, Math.round(totalMenit * 0.10));
          const m3 = Math.max(15, totalMenit - m1 - m2 - m4 - m5);
          const fase = /^X\b|^10\b/i.test(cls) ? 'E' : 'F';
          return new Response(
            JSON.stringify({
              success: true,
              virtualMode: true,
              model: 'Mode Demo (Preview Struktur PPA 2025)',
              grounding: { phase: fase, kktp: 75, verbatimCpMatched: true },
              rpp: {
                judulRpp: `Perencanaan Pembelajaran Mendalam: ${topic}`,
                format: body.format === 'rpp_ringkas' ? 'rpp_ringkas' : 'rpm_deep_learning',
                identitas: {
                  satuanPendidikan: 'SMA Nusantara Mandiri',
                  mataPelajaran: subj,
                  fase,
                  kelas: cls,
                  semester: String(body.semester || 'Ganjil'),
                  tahunPelajaran: String(body.academicYear || '2026/2027'),
                  pertemuanKe: Number(body.pertemuan || 1),
                  alokasiWaktuLabel: `${jpCount} JP × 45 menit (${totalMenit} menit)`,
                  totalMenit,
                  jpCount,
                  namaGuru: String(body.teacherNameOverride || 'Rizal Pratama, S.Pd.'),
                  kepalaSekolah: 'Drs. H. Ahmad Fauzi, M.Pd.',
                  modelPembelajaranLabel:
                    body.pedagogicalModel === 'pjbl'
                      ? 'Project-Based Learning (PjBL)'
                      : body.pedagogicalModel === 'discovery'
                        ? 'Discovery / Inquiry Learning'
                        : body.pedagogicalModel === 'praktikum'
                          ? 'Praktikum / Eksperimen Ilmiah'
                          : body.pedagogicalModel === 'kolaboratif'
                            ? 'Diskusi Kolaboratif & Studi Kasus'
                            : 'Problem-Based Learning (PBL)',
                },
                identifikasi: {
                  kesiapanMurid: `Murid kelas ${cls} telah mengenal konsep prasyarat ${subj}, namun memiliki variasi kecepatan analisis masalah kontekstual.`,
                  asesmenAwal: `2 pertanyaan diagnostik cepat (5 menit) untuk memetakan pemahaman dasar tentang ${topic}.`,
                  tindakLanjutSiap: 'Jika >60% murid menjawab benar minimal 1 dari 2 soal awal, pembelajaran berlanjut langsung ke tahap Memahami & Mengaplikasi.',
                  tindakLanjutBelumSiap: 'Jika <=60% murid belum siap, guru mengulas singkat konsep prasyarat menggunakan contoh konkret sebelum diskusi kelompok.',
                  karakteristikMateri: `Materi ${topic} mencakup pengetahuan esensial, aplikatif pada situasi nyata, serta penguatan penalaran kritis dan kolaborasi.`,
                  dimensiProfilLulusan: ['Penalaran Kritis', 'Kolaborasi', 'Kemandirian', 'Komunikasi'],
                },
                desainPembelajaran: {
                  capaianPembelajaran: `Mengacu pada KepKa BSKAP No. 046/H/KR/2025 mata pelajaran ${subj} Fase ${fase}.`,
                  tujuanPembelajaran: body.selectedTp
                    ? [String(body.selectedTp)]
                    : [
                        `Menganalisis konsep inti ${topic} secara mendalam (Taksonomi SOLO: Relasional).`,
                        `Menerapkan pemahaman ${topic} untuk menyelesaikan permasalahan kontekstual nyata dan mempresentasikan argumennya.`,
                      ],
                  pemahamanBermakna: `Pemahaman terhadap ${topic} membantu murid memecahkan persoalan nyata secara sistematis dan berbasis bukti.`,
                  pertanyaanPemantik: [
                    `Fenomena nyata apa di sekitar kita yang melibatkan konsep ${topic}?`,
                    `Bagaimana kita membuktikan solusi yang kita pilih adalah yang paling tepat?`,
                  ],
                  praktikPedagogis: 'Pembelajaran berpusat pada murid dengan prinsip Berkesadaran, Bermakna, dan Menggembirakan (Deep Learning PPA 2025).',
                  kemitraanPembelajaran: 'Kolaborasi kelompok heterogen di kelas dan refleksi penerapan bersama orang tua di rumah.',
                  lingkunganPembelajaran: 'Suasana belajar aman, inklusif, saling memuliakan, serta terbuka terhadap pertanyaan kritis murid.',
                  pemanfaatanDigital: 'Integrasi Buku Digital Interaktif EduOS dan media visual/simulasi kontekstual sesuai ketersediaan sarana.',
                },
                pengalamanBelajar: [
                  {
                    tahap: 'Pendahuluan',
                    prinsip: ['Berkesadaran', 'Menggembirakan'],
                    levelSolo: 'Unistruktural',
                    durasiMenit: m1,
                    aktivitasGuru: ['Membuka kelas dengan salam, doa, cek kesiapan emosi/fokus, dan menyampaikan tujuan belajar.', 'Melaksanakan asesmen awal diagnostik singkat.'],
                    aktivitasMurid: ['Menjawab pertanyaan pemantik dan memetakan pengetahuan awal yang sudah dimiliki.'],
                  },
                  {
                    tahap: 'Memahami',
                    prinsip: ['Berkesadaran', 'Bermakna'],
                    levelSolo: 'Multistruktural',
                    durasiMenit: m2,
                    aktivitasGuru: [`Menyajikan kasus kontekstual tentang ${topic} dan memfasilitasi konstruksi konsep esensial.`],
                    aktivitasMurid: ['Mengeksplorasi sumber belajar, mengidentifikasi konsep inti, dan merumuskan pertanyaan kritis.'],
                  },
                  {
                    tahap: 'Mengaplikasi',
                    prinsip: ['Bermakna', 'Menggembirakan'],
                    levelSolo: 'Relasional',
                    durasiMenit: m3,
                    aktivitasGuru: ['Membimbing diskusi kelompok heterogen (diferensiasi scaffolding) dan melakukan observasi asesmen formatif.'],
                    aktivitasMurid: [`Menyelesaikan studi kasus / tantangan nyata ${topic} dalam kelompok lalu mempresentasikan hasilnya.`],
                  },
                  {
                    tahap: 'Merefleksi',
                    prinsip: ['Berkesadaran', 'Bermakna'],
                    levelSolo: 'Abstrak yang Diperluas',
                    durasiMenit: m4,
                    aktivitasGuru: ['Memandu refleksi metakognitif: strategi belajar apa yang berhasil dan bagaimana menerapkan konsep di konteks lain.'],
                    aktivitasMurid: ['Menilai diri & memberi umpan balik sejawat, lalu menuliskan rencana tindak lanjut belajar mandiri.'],
                  },
                  {
                    tahap: 'Penutup',
                    prinsip: ['Berkesadaran'],
                    levelSolo: '-',
                    durasiMenit: m5,
                    aktivitasGuru: ['Menyimpulkan poin esensial bersama murid, memberi apresiasi, dan menyampaikan agenda pertemuan berikutnya.'],
                    aktivitasMurid: ['Mencatat simpulan akhir dan menutup pembelajaran dengan doa.'],
                  },
                ],
                diferensiasi: {
                  perluBimbingan: 'Diberikan lembar kerja bertahap (scaffolding), contoh terbimbing, dan bimbingan langsung guru saat diskusi.',
                  cukup: 'Mengerjakan tantangan inti pemecahan masalah secara berkelompok sesuai rubrik KKTP.',
                  mahir: 'Diberikan kasus perluasan kontekstual (SOLO Abstrak yang Diperluas) serta berperan sebagai tutor sebaya.',
                },
                asesmen: {
                  assessmentAsLearning: 'Penilaian diri (lembar refleksi metakognitif) dan umpan balik antarteman saat presentasi kelompok.',
                  assessmentForLearning: 'Observasi keaktifan diskusi, cek pemahaman berkala, dan umpan balik lisan langsung selama proses belajar.',
                  assessmentOfLearning: `Tugas pemecahan masalah autentik tentang ${topic} yang dinilai dengan rubrik KKTP (Tuntas minimal kriteria Cakap / 75).`,
                  contohSoalAtauTugas: [
                    `Identifikasi unsur utama konsep ${topic} dari kasus yang disajikan.`,
                    `Analisis dan susun langkah penyelesaian untuk permasalahan kontekstual terkait ${topic}.`,
                    `Evaluasi hasil solusi kelompok lain dan rumuskan penerapan baru di kehidupan sehari-hari.`,
                  ],
                  rubrikKktp: [
                    {
                      aspek: `Pemahaman & Analisis Konsep ${topic}`,
                      baruMemulai: 'Mengidentifikasi satu unsur dasar dengan bimbingan penuh (Unistruktural).',
                      berkembang: 'Menyebutkan beberapa konsep namun belum menghubungkan keterkaitannya (Multistruktural).',
                      cakap: 'Menganalisis hubungan antar konsep dan menerapkannya dengan tepat (Relasional — Tuntas).',
                      mahir: 'Mengevaluasi kritis dan mentransfer konsep ke konteks masalah baru (Abstrak Diperluas).',
                    },
                    {
                      aspek: 'Kolaborasi & Komunikasi Argumen',
                      baruMemulai: 'Masih pasif dalam diskusi kelompok dan belum menyampaikan argumen.',
                      berkembang: 'Berpartisipasi saat diminta namun penjelasan belum runtut.',
                      cakap: 'Aktif berkolaborasi dan memaparkan argumen berbasis bukti secara jelas.',
                      mahir: 'Memimpin diskusi inklusif, menanggapi kritis argumen lain dengan santun & reflektif.',
                    },
                  ],
                },
                remedialPengayaan: {
                  remedial: 'Bimbingan ulang konsep prasyarat dan latihan soal bertahap bagi murid pada kriteria Baru Memulai/Berkembang.',
                  pengayaan: 'Proyek mini riset/aplikasi lanjutan bagi murid yang telah mencapai kriteria Mahir.',
                },
                referensiRegulasi: [
                  'Permendikdasmen No. 10 & No. 13 Tahun 2025 (8 Dimensi Profil Lulusan & Pembelajaran Mendalam)',
                  'Keputusan Kepala BSKAP No. 046/H/KR/2025 (Capaian Pembelajaran Resmi)',
                  'Panduan Pembelajaran dan Asesmen (PPA) BSKAP Edisi Revisi Ke-3, Juli 2025',
                ],
              },
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }

        if (
          method === 'POST' &&
          (pathname.startsWith('/api/ai/') ||
            pathname.startsWith('/api/gemini/') ||
            pathname.includes('/ai-generate') ||
            pathname.includes('/generate-prota'))
        ) {
          return new Response(
            JSON.stringify({
              success: false,
              demoRestricted: true,
              error:
                'Mode Demo: Hasil Prota/Promes & Buku Interaktif sudah tersedia untuk dicoba & diedit. Generator AI aktif penuh dengan API Key (BYOK) sekolah setelah mendaftar gratis.',
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }
      }

      // 1. Virtualize GET /api/curriculum-kb (merge local sandbox overrides over live national catalog)
      if (method === 'GET' && pathname === '/api/curriculum-kb') {
        const liveRes = await self.rawFetch(input, init);
        try {
          const liveJson = await liveRes.clone().json();
          const tid = liveJson?.tenantId || self.snapshotMeta?.tenantId || '';
          const localKb = tid ? self.tables['curriculum_kb']?.[tid] : null;
          if (liveJson?.success && localKb) {
            return new Response(JSON.stringify({ ...liveJson, schoolKb: localKb, virtualMode: true }), {
              status: 200,
              headers: { 'Content-Type': 'application/json' },
            });
          }
        } catch {
          // fallback to live response
        }
        return liveRes;
      }

      // 2. Virtualize PUT /api/curriculum-kb into local IndexedDB table
      if (method === 'PUT' && pathname === '/api/curriculum-kb') {
        let payload: any = {};
        try {
          if (init?.body) payload = JSON.parse(String(init.body));
        } catch {
          // ignore
        }
        const tid = String(payload.tenantId || self.snapshotMeta?.tenantId || 'default');
        const updatedKb = { ...payload, tenantId: tid, updatedAt: Date.now(), updatedBy: 'Mode Virtual (Lokal)' };
        await self.setDoc('curriculum_kb', tid, updatedKb);
        self.logNetworkCall({
          service: 'API',
          method: 'PUT',
          url: pathname,
          target: `curriculum_kb/${tid}`,
          message: 'Mode Virtual: Perubahan Basis Pengetahuan Kurikulum (KOSP & ATP) disimpan ke IndexedDB lokal.',
          payload: updatedKb,
        });
        return new Response(JSON.stringify({ success: true, virtualMode: true, schoolKb: updatedKb }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      // 3. Virtualize POST /api/storage/upload -> local browser object URL (never writes to server disk)
      if (method === 'POST' && pathname.startsWith('/api/storage/upload')) {
        let localUrl = 'data:text/plain;charset=utf-8,Mode%20Virtual%20Simulated%20File';
        let fileName = 'virtual_file';
        if (init?.body instanceof FormData) {
          const f = init.body.get('file');
          if (f instanceof File) {
            fileName = f.name;
            localUrl = URL.createObjectURL(f);
          }
        }
        self.logNetworkCall({
          service: 'STORAGE',
          method: 'POST',
          url: pathname,
          target: fileName,
          message: `Mode Virtual: Upload berkas "${fileName}" disimulasikan di memori browser tanpa menyentuh server.`,
        });
        return new Response(
          JSON.stringify({
            success: true,
            mocked: true,
            virtualMode: true,
            url: localUrl,
            fileName,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      // 3b. Virtualize POST /api/curriculum-kb/effective-jp so newly generated Sandbox schedules reflect exact JP
      if (method === 'POST' && pathname === '/api/curriculum-kb/effective-jp') {
        let reqBody: any = {};
        try {
          if (typeof init?.body === 'string') reqBody = JSON.parse(init.body);
        } catch {
          // ignore
        }
        const liveRes = await self.rawFetch(input, init);
        try {
          const liveJson = await liveRes.clone().json();
          if (liveJson?.success && liveJson.jpCalc && reqBody?.subject && reqBody?.className) {
            const normStr = (v: unknown) => String(v || '').trim().toLowerCase();
            const targetTeacher = String(reqBody.teacherId || '');
            const targetSubj = normStr(reqBody.subject);
            const targetCls = normStr(reqBody.className);

            const matchedScheds = Object.values(self.tables['schedules'] || {}).filter(
              (s: any) =>
                s &&
                (!targetTeacher || s.teacherId === targetTeacher) &&
                normStr(s.subject) === targetSubj &&
                normStr(s.className) === targetCls
            );

            let sandboxJpPerWeek = matchedScheds.length;
            if (sandboxJpPerWeek === 0) {
              for (const [docId, d] of Object.entries(self.tables['curriculum_data'] || {})) {
                if (docId.startsWith('academic_calendar') || !d || !Array.isArray(d.teachingLoads)) continue;
                const found = d.teachingLoads.find(
                  (l: any) =>
                    l &&
                    (!targetTeacher || l.teacherId === targetTeacher) &&
                    normStr(l.subject) === targetSubj &&
                    normStr(l.className) === targetCls
                );
                if (found) {
                  sandboxJpPerWeek = Number(found.hours || 2);
                  break;
                }
              }
            }

            if (sandboxJpPerWeek > 0 && sandboxJpPerWeek !== Number(liveJson.jpCalc.jpPerWeek)) {
              const effWeeks = Number(liveJson.jpCalc.effectiveWeeks || 18);
              const gross = sandboxJpPerWeek * effWeeks;
              const prevPerWeek = Math.max(1, Number(liveJson.jpCalc.jpPerWeek || sandboxJpPerWeek));
              const scaledHoliday = Math.min(
                Math.floor(gross * 0.25),
                Math.round((Number(liveJson.jpCalc.holidayDeductedJP || 0) * sandboxJpPerWeek) / prevPerWeek)
              );
              const updatedCalc = {
                ...liveJson.jpCalc,
                jpPerWeek: sandboxJpPerWeek,
                holidayDeductedJP: scaledHoliday,
                availableJP: Math.max(sandboxJpPerWeek, gross - scaledHoliday),
              };
              return new Response(JSON.stringify({ ...liveJson, jpCalc: updatedCalc, virtualMode: true }), {
                status: 200,
                headers: { 'Content-Type': 'application/json' },
              });
            }
          }
        } catch {
          // fallback to live response
        }
        return liveRes;
      }

      // 3c. Virtualize /api/lms/* against Sandbox schedules, users, and virtual LMS tables (supports Persona Impersonation)
      if (pathname.startsWith('/api/lms/')) {
        let parsedBody: any = {};
        try {
          if (typeof init?.body === 'string') parsedBody = JSON.parse(init.body);
        } catch {
          // ignore
        }
        const lmsRes = await handleVirtualLmsRequest(
          {
            getTables: () => self.tables,
            getSnapshotTenantId: () => self.snapshotMeta?.tenantId || '',
            getEffectiveActor: () => self.getEffectiveActor(),
            setDoc: (col, id, data, opts) => self.setDoc(col, id, data, opts),
            deleteDoc: (col, id) => self.deleteDoc(col, id),
            logNetworkCall: (l) => self.logNetworkCall(l),
          },
          method,
          pathname,
          searchParams,
          parsedBody
        );
        if (lmsRes) return lmsRes;
      }

      // 3e. Virtualize /api/tenant-integrations/personal-ai* (BYOK Tier-2 Personal Teacher AI Key)
      if (pathname.startsWith('/api/tenant-integrations/personal-ai')) {
        let parsedBody: any = {};
        try {
          if (typeof init?.body === 'string') parsedBody = JSON.parse(init.body);
        } catch {
          // ignore
        }
        const actor = self.getEffectiveActor();
        const tid = String(
          searchParams.get('tenantId') || parsedBody?.tenantId || self.snapshotMeta?.tenantId || 'demo-sma-nusantara'
        );
        const uid = String(actor?.uid || 'virtual_teacher');
        const keyDocId = `${tid}__${uid}`;
        const defaultModels = [
          { id: 'auto', label: 'Otomatis Pintar (Disarankan — Pro/Flash untuk RPP & LKPD, Flash-Lite untuk ringan)' },
          { id: 'gemini-2.5-pro', label: 'Gemini 2.5 Pro (Penalaran Tertinggi — SVG, HOTS & MIPA)' },
          { id: 'gemini-pro-latest', label: 'Gemini Pro Terbaru (Alias Resmi Google)' },
          { id: 'gemini-2.5-flash', label: 'Gemini 2.5 Flash (Cepat & Akurat)' },
          { id: 'gemini-flash-latest', label: 'Gemini Flash Terbaru (Alias Resmi Google)' },
          { id: 'gemini-2.5-flash-lite', label: 'Gemini 2.5 Flash-Lite (Paling Hemat Kuota)' },
          { id: 'gemini-flash-lite-latest', label: 'Gemini Flash-Lite Terbaru (Alias Resmi Google)' },
        ];
        const maskKey = (raw: string) =>
          raw.length <= 8 ? '••••' : `${raw.slice(0, 4)}••••${raw.slice(-4)}`;
        const jsonResp = (data: any, status = 200) =>
          new Response(JSON.stringify({ ...data, virtualMode: true }), {
            status,
            headers: { 'Content-Type': 'application/json' },
          });

        if (method === 'GET' && pathname === '/api/tenant-integrations/personal-ai') {
          const localRec = self.tables['user_ai_integrations']?.[keyDocId] || null;
          let liveData: any = null;
          if (!self.publicDemoActive) {
            try {
              const liveRes = await self.rawFetch(input, init);
              const parsed = await liveRes.clone().json().catch(() => null);
              if (liveRes.ok && parsed?.success) liveData = parsed;
            } catch {
              // ignore
            }
          }
          const schoolConfigured = liveData ? Boolean(liveData.schoolAi?.configured) : true;
          const schoolModel = liveData?.schoolAi?.model || 'auto';
          const monthKey = new Date().toISOString().slice(0, 7);

          if (localRec) {
            const personalConfigured = !localRec._deleted && Boolean(localRec.maskedKey);
            return jsonResp({
              success: true,
              supportedModels: liveData?.supportedModels || defaultModels,
              personalAi: {
                configured: personalConfigured,
                maskedKey: personalConfigured ? localRec.maskedKey : null,
                model: localRec.model || 'auto',
                updatedAt: localRec.updatedAt ? new Date(Number(localRec.updatedAt)).toISOString() : null,
              },
              schoolAi: { configured: schoolConfigured, model: schoolModel },
              activeSource: personalConfigured ? 'personal' : schoolConfigured ? 'school' : 'none',
              usageThisMonth: liveData?.usageThisMonth || {
                monthKey,
                personalRequests: personalConfigured ? 2 : 0,
                schoolRequests: 5,
              },
            });
          }

          if (liveData) {
            return new Response(JSON.stringify({ ...liveData, virtualMode: true }), {
              status: 200,
              headers: { 'Content-Type': 'application/json' },
            });
          }

          return jsonResp({
            success: true,
            supportedModels: defaultModels,
            personalAi: { configured: false, maskedKey: null, model: 'auto', updatedAt: null },
            schoolAi: { configured: schoolConfigured, model: schoolModel },
            activeSource: schoolConfigured ? 'school' : 'none',
            usageThisMonth: { monthKey, personalRequests: 0, schoolRequests: 5 },
          });
        }

        if (method === 'PUT' && pathname === '/api/tenant-integrations/personal-ai') {
          const rawKey =
            typeof parsedBody?.geminiApiKey === 'string'
              ? parsedBody.geminiApiKey.replace(/['"\s]/g, '').trim()
              : '';
          const model = typeof parsedBody?.model === 'string' && parsedBody.model.trim() ? parsedBody.model.trim() : 'auto';
          const existing = self.tables['user_ai_integrations']?.[keyDocId];
          const hasExisting = Boolean(existing && !existing._deleted && existing.maskedKey);
          if (!rawKey && !hasExisting) {
            return jsonResp({ success: false, error: 'Masukkan Gemini API Key pribadi Anda terlebih dahulu.' }, 400);
          }
          if (rawKey && (rawKey.length < 20 || /\s/.test(rawKey))) {
            return jsonResp(
              { success: false, error: 'Format Gemini API Key tidak valid (minimal 20 karakter tanpa spasi).' },
              400
            );
          }
          const maskedKey = rawKey ? maskKey(rawKey) : existing.maskedKey;
          const record = {
            id: keyDocId,
            tenantId: tid,
            userUid: uid,
            model,
            maskedKey,
            _deleted: false,
            updatedAt: Date.now(),
          };
          await self.setDoc('user_ai_integrations', keyDocId, record);
          self.logNetworkCall({
            service: 'API',
            method: 'PUT',
            url: pathname,
            target: `user_ai_integrations/${keyDocId}`,
            message: 'Mode Virtual: API Key AI pribadi disimpan ke sandbox lokal (tidak mengubah DB asli).',
            payload: { model, maskedKey },
          });
          return jsonResp({
            success: true,
            maskedKey,
            model,
            message: self.publicDemoActive
              ? 'Mode Demo: API Key pribadi tersimpan secara simulasi di sesi demo.'
              : 'Mode Virtual: API Key AI pribadi disimpan di sandbox lokal.',
          });
        }

        if (method === 'DELETE' && pathname === '/api/tenant-integrations/personal-ai') {
          await self.setDoc('user_ai_integrations', keyDocId, {
            id: keyDocId,
            tenantId: tid,
            userUid: uid,
            maskedKey: null,
            model: 'auto',
            _deleted: true,
            updatedAt: Date.now(),
          });
          return jsonResp({
            success: true,
            message: 'API Key pribadi dihapus (sandbox). Fitur AI kembali menggunakan API Key sekolah.',
          });
        }

        if (method === 'POST' && pathname === '/api/tenant-integrations/personal-ai/test') {
          if (self.publicDemoActive) {
            const rawKey =
              typeof parsedBody?.geminiApiKey === 'string'
                ? parsedBody.geminiApiKey.replace(/['"\s]/g, '').trim()
                : '';
            const existing = self.tables['user_ai_integrations']?.[keyDocId];
            if (!rawKey && !(existing && !existing._deleted && existing.maskedKey)) {
              return jsonResp(
                { success: false, error: 'Masukkan Gemini API Key pribadi terlebih dahulu sebelum menguji koneksi.' },
                400
              );
            }
            if (rawKey && rawKey.length < 20) {
              return jsonResp(
                { success: false, error: 'Format Gemini API Key tidak valid (minimal 20 karakter).' },
                400
              );
            }
            return jsonResp({
              success: true,
              model: parsedBody?.model && parsedBody.model !== 'auto' ? parsedBody.model : 'gemini-2.5-flash-lite',
              latencyMs: 145,
              reply: 'OK',
              message: 'Mode Demo: Format valid & simulasi tes koneksi Gemini AI pribadi berhasil.',
            });
          }
          // Authenticated Virtual Mode: let live test endpoint run (read-only)
          return self.rawFetch(input, init);
        }
      }

      // 3d. Virtualize /api/parent-link/* against Sandbox users & parent_student_relations
      if (pathname.startsWith('/api/parent-link/')) {
        let parsedBody: any = {};
        try {
          if (typeof init?.body === 'string') parsedBody = JSON.parse(init.body);
        } catch {
          // ignore
        }
        const jsonResp = (data: any, status = 200) =>
          new Response(JSON.stringify({ ...data, virtualMode: true }), {
            status,
            headers: { 'Content-Type': 'application/json' },
          });

        const actor = self.getEffectiveActor();
        if (!actor?.uid) {
          return jsonResp({ success: false, error: 'Autentikasi diperlukan (Mode Virtual).' }, 401);
        }
        const usersTable = self.tables['users'] || {};
        let actorDocId = actor.uid;
        let actorDoc: any = usersTable[actor.uid] || null;
        if (!actorDoc) {
          for (const [docId, u] of Object.entries(usersTable)) {
            if (u && (u.uid === actor.uid || u.id === actor.uid)) {
              actorDocId = docId;
              actorDoc = u;
              break;
            }
          }
        }
        const roles = new Set<string>(
          [actor.role, ...(Array.isArray(actor.additionalRoles) ? actor.additionalRoles : [])]
            .filter(Boolean)
            .map(String)
        );
        const tenantId = String(
          parsedBody?.tenantId ||
            searchParams.get('tenantId') ||
            actorDoc?.tenantId ||
            self.snapshotMeta?.tenantId ||
            'default'
        ).trim();
        const TTL_MS = 24 * 60 * 60 * 1000;
        const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
        const genCode = () => {
          const buf = new Uint8Array(8);
          crypto.getRandomValues(buf);
          let out = '';
          for (let i = 0; i < buf.length; i++) out += ALPHABET[buf[i] % ALPHABET.length];
          return out;
        };
        const extractCode = (raw: string) => {
          const trimmed = String(raw || '').trim();
          if (!trimmed) return '';
          try {
            if (/^https?:\/\//i.test(trimmed) || trimmed.includes('linkParent=')) {
              const u = new URL(trimmed, 'https://eduos.local');
              const p = u.searchParams.get('linkParent');
              if (p) return p.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
            }
          } catch {
            // fallback
          }
          return trimmed.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
        };

        if (method === 'POST' && pathname === '/api/parent-link/student/generate') {
          const isAllowed =
            roles.has('student') || roles.has('super_admin') || roles.has('admin') || roles.has('tu');
          if (!isAllowed) {
            return jsonResp({ success: false, error: 'Akses ditolak (RBAC): Khusus akun Siswa.' }, 403);
          }
          const now = Date.now();
          const force = Boolean(parsedBody?.force);
          const existingCode = String(actorDoc?.parentLinkCode || '').trim();
          const existingExp = Number(actorDoc?.parentLinkCodeExpiresAt || 0);
          if (!force && existingCode && existingExp > now) {
            return jsonResp({
              success: true,
              code: existingCode,
              expiresAt: existingExp,
              ttlMs: existingExp - now,
              tenantId,
            });
          }
          const newCode = genCode();
          const expiresAt = now + TTL_MS;
          await self.setDoc(
            'users',
            actorDocId,
            {
              ...(actorDoc || { uid: actor.uid, name: actor.name, role: actor.role || 'student' }),
              parentLinkCode: newCode,
              parentLinkCodeIssuedAt: now,
              parentLinkCodeExpiresAt: expiresAt,
              parentLinkCodeTenantId: tenantId,
              updatedAt: now,
            },
            { merge: true }
          );
          return jsonResp({ success: true, code: newCode, expiresAt, ttlMs: TTL_MS, tenantId });
        }

        if (method === 'GET' && pathname === '/api/parent-link/student/connections') {
          const relTable = self.tables['parent_student_relations'] || {};
          const studentIds = new Set([actor.uid, actorDocId]);
          const connections: any[] = [];
          for (const [docId, rel] of Object.entries(relTable)) {
            if (!rel || rel.status === 'REVOKED') continue;
            const relStuId = String(rel.studentId || rel.studentUid || '');
            if (!studentIds.has(relStuId)) continue;
            const relTenant = String(rel.tenantId || '').trim();
            if (tenantId && tenantId !== 'default' && relTenant && relTenant !== 'default' && relTenant !== tenantId) {
              continue;
            }
            const parentId = String(rel.parentId || rel.parentUid || '');
            const pUser =
              usersTable[parentId] ||
              Object.values(usersTable).find((u: any) => u && (u.uid === parentId || u.id === parentId));
            connections.push({
              id: docId,
              parentId,
              name: rel.parentName || pUser?.name || pUser?.displayName || 'Orang Tua / Wali',
              email: rel.parentEmail || pUser?.email || '',
              phone: rel.parentPhone || pUser?.waNumber || pUser?.phone || '',
              relationRole: rel.relationRole || 'Orang Tua / Wali',
              linkedAt: Number(rel.linkedAt || rel.createdAt || 0) || null,
            });
          }
          connections.sort((a, b) => Number(b.linkedAt || 0) - Number(a.linkedAt || 0));
          return jsonResp({ success: true, connections });
        }

        if (method === 'DELETE' && pathname.startsWith('/api/parent-link/student/connections/')) {
          const relationId = decodeURIComponent(pathname.slice('/api/parent-link/student/connections/'.length)).trim();
          const relTable = self.tables['parent_student_relations'] || {};
          const rel = relTable[relationId];
          if (!rel) {
            return jsonResp({ success: false, error: 'Koneksi tidak ditemukan.' }, 404);
          }
          const relStuId = String(rel.studentId || '');
          const isOwner = relStuId === actor.uid || relStuId === actorDocId;
          const isAdmin = roles.has('super_admin') || roles.has('admin') || roles.has('tu');
          if (!isOwner && !isAdmin) {
            return jsonResp({ success: false, error: 'Akses ditolak (RBAC).' }, 403);
          }
          const now = Date.now();
          await self.setDoc(
            'parent_student_relations',
            relationId,
            { ...rel, status: 'REVOKED', revokedAt: now, revokedBy: actor.uid, updatedAt: now },
            { merge: true }
          );
          return jsonResp({ success: true });
        }

        if (method === 'POST' && pathname === '/api/parent-link/redeem') {
          if (!roles.has('parent') && !roles.has('super_admin')) {
            return jsonResp(
              { success: false, error: 'Akses ditolak (RBAC): Hanya akun Orang Tua yang dapat menautkan profil siswa.' },
              403
            );
          }
          const cleanCode = extractCode(String(parsedBody?.code || ''));
          if (!cleanCode || cleanCode.length < 6) {
            return jsonResp({ success: false, error: 'Format kode sambungan tidak valid.' }, 400);
          }
          let matchedDocId = '';
          let matchedStudent: any = null;
          for (const [docId, u] of Object.entries(usersTable)) {
            if (!u || u.role !== 'student') continue;
            const stored = String(u.parentLinkCode || '').trim().toUpperCase();
            if (!stored || stored !== cleanCode) continue;
            const stuTenant = String(u.parentLinkCodeTenantId || u.tenantId || '').trim();
            const tenantMatches =
              !tenantId || tenantId === 'default' || !stuTenant || stuTenant === 'default' || stuTenant === tenantId;
            if (!tenantMatches) continue;
            matchedDocId = docId;
            matchedStudent = u;
            break;
          }
          if (!matchedStudent) {
            return jsonResp(
              {
                success: false,
                error: 'Kode tidak valid, sudah digunakan, atau bukan milik siswa di sekolah Anda.',
              },
              404
            );
          }
          const now = Date.now();
          const exp = Number(matchedStudent.parentLinkCodeExpiresAt || 0);
          if (!exp || now > exp) {
            return jsonResp(
              {
                success: false,
                error: 'Kode sambungan sudah kedaluwarsa (berlaku 15 menit). Minta siswa menekan tombol Buat Kode Baru.',
              },
              410
            );
          }
          const studentId = String(matchedStudent.uid || matchedDocId);
          const studentName = String(matchedStudent.name || matchedStudent.displayName || 'Siswa');
          // Single-use invalidation
          await self.setDoc(
            'users',
            matchedDocId,
            {
              ...matchedStudent,
              parentLinkCode: null,
              parentLinkCodeExpiresAt: null,
              parentLinkCodeUsedAt: now,
              updatedAt: now,
            },
            { merge: true }
          );
          const parentDoc = (self.tables['parents'] || {})[actor.uid] || {};
          await self.setDoc(
            'parents',
            actor.uid,
            {
              ...parentDoc,
              id: actor.uid,
              userId: actor.uid,
              tenantId,
              name: actor.name || parentDoc.name || 'Orang Tua / Wali',
              email: actor.email || parentDoc.email || '',
              updatedAt: now,
            },
            { merge: true }
          );
          const relationId = `rel_${actor.uid}_${studentId}`;
          await self.setDoc(
            'parent_student_relations',
            relationId,
            {
              id: relationId,
              tenantId,
              parentId: actor.uid,
              studentId,
              studentName,
              parentName: actor.name || 'Orang Tua / Wali',
              parentEmail: actor.email || '',
              parentPhone: actorDoc?.waNumber || actorDoc?.phone || '',
              relationRole: 'Orang Tua / Wali',
              status: 'ACTIVE',
              linkedAt: now,
              updatedAt: now,
            },
            { merge: true }
          );
          return jsonResp({
            success: true,
            studentId,
            studentName,
            relationId,
            tenantId,
          });
        }

        if (method === 'POST' && pathname === '/api/parent-link/link-by-identity') {
          const normPhone = (raw: unknown) => {
            const d = String(raw || '').replace(/\D+/g, '');
            if (!d) return '';
            if (d.startsWith('0')) return `62${d.slice(1)}`;
            if (d.startsWith('8')) return `62${d}`;
            return d;
          };
          const normDate = (raw: unknown) => {
            const s = String(raw || '').trim();
            if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
            const m = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
            if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
            return '';
          };
          const nisn = String(parsedBody?.nisn || '').replace(/\s+/g, '').trim();
          const bDate = normDate(parsedBody?.birthDate);
          const pWa = normPhone(parsedBody?.parentPhone || actorDoc?.waNumber || actorDoc?.phone || '');
          if (!nisn || !bDate || !pWa) {
            return jsonResp({ success: false, error: 'NISN, Tanggal Lahir, dan No. WA Orang Tua wajib diisi.' }, 400);
          }
          let foundId = '';
          let foundStu: any = null;
          for (const [docId, u] of Object.entries(usersTable)) {
            if (!u || u.role !== 'student') continue;
            if (String(u.nisn || '').trim() === nisn || String(u.nis || '').trim() === nisn) {
              foundId = docId;
              foundStu = u;
              break;
            }
          }
          if (!foundStu) {
            return jsonResp({ success: false, error: 'Siswa dengan NISN tersebut tidak ditemukan.' }, 404);
          }
          const stuDate = normDate(foundStu.birthDate || foundStu.tanggalLahir);
          if (!stuDate || stuDate !== bDate) {
            return jsonResp({ success: false, error: 'Tanggal lahir tidak cocok dengan biodata siswa.' }, 400);
          }
          const stuPhones = [
            foundStu.waParentNumber,
            foundStu.parentPhone,
            foundStu.fatherPhone,
            foundStu.motherPhone,
            foundStu.guardianPhone,
          ]
            .map(normPhone)
            .filter(Boolean);
          if (!stuPhones.includes(pWa)) {
            return jsonResp({ success: false, error: 'Nomor WA belum cocok dengan data Orang Tua di biodata sekolah.' }, 403);
          }
          const now = Date.now();
          const stuUid = String(foundStu.uid || foundId);
          const relationId = `rel_${actor.uid}_${stuUid}`;
          await self.setDoc(
            'parent_student_relations',
            relationId,
            {
              id: relationId,
              tenantId,
              parentId: actor.uid,
              studentId: stuUid,
              studentName: foundStu.name || foundStu.displayName || 'Siswa',
              parentName: actor.name || 'Orang Tua / Wali',
              parentEmail: actor.email || '',
              parentPhone: pWa,
              relationRole: 'Orang Tua / Wali',
              status: 'ACTIVE',
              linkedMethod: 'nisn_birth_wa_verified',
              linkedAt: now,
              updatedAt: now,
            },
            { merge: true }
          );
          return jsonResp({
            success: true,
            studentId: stuUid,
            studentName: foundStu.name || foundStu.displayName || 'Siswa',
            relationId,
            tenantId,
          });
        }
      }

      // 3e. Virtualize /api/principal/analytics/* against Sandbox tables (Mode Virtual & /demo parity — Lapis 1 & Lapis 2)
      if (pathname.startsWith('/api/principal/analytics/')) {
        const jsonResp = (data: any, status = 200) =>
          new Response(JSON.stringify({ ...data, virtualMode: true }), {
            status,
            headers: { 'Content-Type': 'application/json' },
          });

        const actor = self.getEffectiveActor();
        const actorRoles = new Set<string>(
          [actor?.role, ...(Array.isArray(actor?.additionalRoles) ? actor.additionalRoles : [])]
            .filter(Boolean)
            .map(String)
        );
        const isExecutive =
          self.publicDemoActive ||
          actorRoles.has('super_admin') ||
          actorRoles.has('admin') ||
          actorRoles.has('principal') ||
          actorRoles.has('platform_admin') ||
          actorRoles.has('platform_engineer');
        if (!isExecutive) {
          return jsonResp(
            {
              success: false,
              code: 'FORBIDDEN',
              error: 'Akses ditolak: Ringkasan & Asisten Eksekutif khusus Kepala Sekolah / Admin Sekolah.',
            },
            403
          );
        }

        const toList = (col: string): any[] =>
          Object.entries(self.tables[col] || {}).map(([docId, doc]) => ({
            id: docId,
            ...(doc || {}),
          }));

        const buildSandboxSnapshot = (tid: string, rawM?: string) => {
          const monthYm = rawM && /^\d{4}-\d{2}$/.test(rawM) ? rawM : undefined;
          const curriculumDocs = toList('curriculum_data');
          const calDoc =
            curriculumDocs.find(
              (d) =>
                d.id === `academic_calendar_${tid}` ||
                (String(d.id || '').startsWith('academic_calendar') && d.tenantId === tid)
            ) ||
            curriculumDocs.find((d) => String(d.id || '').startsWith('academic_calendar'));
          const calendarEvents = calDoc && Array.isArray(calDoc.events) ? calDoc.events : [];

          const classesList = toList('classes');
          let classesCount = classesList.length;
          if (classesCount === 0) {
            const masterCfg = curriculumDocs.find(
              (d) => !String(d.id || '').startsWith('academic_calendar') && Array.isArray(d.classes)
            );
            if (masterCfg) classesCount = masterCfg.classes.length;
          }

          const kbList = toList('curriculum_kb');
          const kbDoc = kbList.find((d) => d.id === tid || d.tenantId === tid) || kbList[0];
          const kktpVal = Number(kbDoc?.defaultKktp);
          const kktpDefault = Number.isFinite(kktpVal) && kktpVal >= 50 && kktpVal <= 100 ? kktpVal : 75;

          const profiles = toList('school_profiles');
          const tenants = toList('tenants');
          const schoolProfile =
            profiles.find((p) => p.id === tid || p.tenantId === tid) || profiles[0];
          const tenantDoc = tenants.find((t) => t.id === tid || t.tenantId === tid);
          const schoolName = String(
            schoolProfile?.schoolName ||
              schoolProfile?.name ||
              tenantDoc?.name ||
              self.snapshotMeta?.schoolName ||
              'Sekolah Virtual'
          );

          const snapshot = buildPrincipalExecutiveSnapshot({
            tenantId: tid,
            schoolName,
            monthYm,
            kktpDefault,
            users: toList('users'),
            classesCount,
            schedules: toList('schedules'),
            calendarEvents,
            attendanceLogs: toList('attendance_logs'),
            teacherDocs: toList('teacher_documents'),
            teacherAbsences: toList('teacher_absences'),
            piketLogs: toList('piket_logs'),
            protaPromes: toList('prota_promes'),
            lmsBooks: toList('lms_books'),
            academicAssessments: toList('academic_assessments'),
            academicGrades: toList('academic_grades'),
            studentCases: toList('student_cases'),
            supervisions: [...toList('supervisions'), ...toList('supervision_sessions')],
            supervisionFollowUps: toList('supervision_follow_ups'),
            examSchedules: toList('exam_schedules'),
            payments: toList('payments'),
            legalDocs: toList('teacher_legal_docs'),
            admissionRegistrations: toList('admission_registrations'),
            lessonReflections: toList('lesson_reflections'),
            studentConsultations: toList('student_consultations'),
          });
          const promptPacket = serializeExecutiveSnapshotForAi(snapshot);
          return {
            snapshot,
            promptPacket,
            promptPacketChars: promptPacket.length,
            promptPacketTokensEstimate: Math.ceil(promptPacket.length / 4),
          };
        };

        if (method === 'GET' && pathname === '/api/principal/analytics/snapshot') {
          const tenantId = String(
            searchParams.get('tenantId') || self.snapshotMeta?.tenantId || 'default'
          ).trim();
          const rawMonth = String(searchParams.get('month') || '').trim();
          const computed = buildSandboxSnapshot(tenantId, rawMonth);
          return jsonResp({ success: true, ...computed });
        }

        if (method === 'POST' && pathname === '/api/principal/analytics/ai/run') {
          let body: any = {};
          try {
            if (typeof init?.body === 'string') body = JSON.parse(init.body);
          } catch {
            // ignore
          }
          const skillId = String(body.skillId || '') as PrincipalAiSkillId;
          if (!VALID_PRINCIPAL_SKILLS.has(skillId)) {
            return jsonResp({ success: false, error: 'Jenis skill AI Kepala Sekolah tidak valid.' }, 400);
          }
          if (skillId === 'executive_qa' && !String(body.question || '').trim()) {
            return jsonResp({ success: false, error: 'Pertanyaan untuk Asisten Eksekutif wajib diisi.' }, 400);
          }

          const tenantId = String(body.tenantId || self.snapshotMeta?.tenantId || 'default').trim();
          const computed = buildSandboxSnapshot(tenantId, String(body.month || '').trim());
          const result = buildVirtualPrincipalAiResult({
            snapshot: computed.snapshot,
            skillId,
            targetRole: body.targetRole ? String(body.targetRole) : undefined,
            question: body.question ? String(body.question) : undefined,
          });

          const reportId = `par_v_${computed.snapshot.meta.monthYm}_${skillId}_${Date.now()}`;
          const record: PrincipalAiReportRecord = {
            id: reportId,
            tenantId,
            monthYm: computed.snapshot.meta.monthYm,
            skillId,
            createdByUid: actor?.uid || 'virtual-principal',
            createdByName: actor?.name || 'Kepala Sekolah',
            createdAt: Date.now(),
            overallHealthScore: computed.snapshot.overallHealthScore,
            result,
          };
          await self.setDoc('principal_ai_reports', reportId, record);

          return jsonResp({
            success: true,
            reportId,
            report: record,
            result,
            model: result.model,
            promptPacketTokensEstimate: computed.promptPacketTokensEstimate,
          });
        }

        if (method === 'GET' && pathname === '/api/principal/analytics/ai/history') {
          const tenantId = String(
            searchParams.get('tenantId') || self.snapshotMeta?.tenantId || 'default'
          ).trim();
          const filterMonth = String(searchParams.get('month') || '').trim();
          const list = toList('principal_ai_reports')
            .filter((r) => {
              if (!r) return false;
              if (tenantId && tenantId !== 'default' && r.tenantId && r.tenantId !== tenantId) {
                return false;
              }
              if (filterMonth && /^\d{4}-\d{2}$/.test(filterMonth) && r.monthYm !== filterMonth) {
                return false;
              }
              return true;
            })
            .sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0))
            .slice(0, 20);
          return jsonResp({ success: true, reports: list });
        }

        if (method === 'DELETE' && pathname.startsWith('/api/principal/analytics/ai/history/')) {
          const reportId = decodeURIComponent(
            pathname.slice('/api/principal/analytics/ai/history/'.length)
          );
          if (reportId && self.tables['principal_ai_reports']?.[reportId]) {
            await self.deleteDoc('principal_ai_reports', reportId);
          }
          return jsonResp({ success: true, deletedId: reportId });
        }
      }

      // 4. Allow read-only GET requests & explicitly whitelisted read-only POST paths
      if (method === 'GET' || method === 'HEAD') {
        return self.rawFetch(input, init);
      }
      if (ALLOWED_READONLY_POST_PATHS.some((prefix) => pathname.startsWith(prefix))) {
        return self.rawFetch(input, init);
      }

      // 5. SAFE-BY-DEFAULT CATCH-ALL: intercept ALL other mutating /api/* calls (including future endpoints!)
      if (pathname.startsWith('/api/')) {
        let payload: any = {};
        try {
          if (typeof init?.body === 'string') payload = JSON.parse(init.body);
        } catch {
          payload = { raw: '[non-json payload]' };
        }
        const isWa = pathname.includes('/send-wa') || pathname.includes('/notify') || pathname.includes('/monthly-wa');
        self.logNetworkCall({
          service: isWa ? 'WHATSAPP' : 'API',
          method,
          url: pathname,
          target: payload?.target || payload?.phone || payload?.recipient || pathname,
          message: isWa
            ? payload?.message || payload?.text || 'Mode Virtual: Pengiriman WhatsApp/Notifikasi disimulasikan.'
            : `Mode Virtual (Safe-by-Default): Mutasi ${method} ${pathname} dicegat agar tidak mengubah database Live.`,
          payload,
        });
        return new Response(
          JSON.stringify({
            success: true,
            mocked: true,
            virtualMode: true,
            status: 'virtual_mode_intercepted',
            message: `Mode Virtual Aktif: Permintaan ${method} ${pathname} berhasil disimulasikan di browser tanpa mengubah database Live.`,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      return self.rawFetch(input, init);
    };
  }

  private restoreNetwork() {
    if (this.originalFetch && typeof window !== 'undefined') {
      window.fetch = this.originalFetch;
      this.originalFetch = null;
    }
  }

  logMutation(log: {
    type?: 'CREATE' | 'UPDATE' | 'DELETE';
    operation?: 'CREATE' | 'UPDATE' | 'DELETE';
    collection: string;
    docId: string;
    summary?: string;
    payload?: any;
    data?: any;
  }) {
    const op = log.operation || log.type || 'UPDATE';
    const entry: VirtualMutationLog = {
      id: 'mut_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6),
      timestamp: new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
      type: op,
      operation: op,
      collection: log.collection,
      docId: log.docId,
      summary: log.summary,
      payload: log.payload || log.data,
      data: log.data || log.payload,
    };
    this.mutationLogs.unshift(entry);
    if (this.mutationLogs.length > 300) this.mutationLogs.pop();
    this.persistLogs();
  }

  logNetworkCall(log: {
    service?: 'WHATSAPP' | 'EMAIL' | 'SMS' | 'WEBHOOK' | 'STORAGE' | 'API';
    method?: string;
    url?: string;
    target?: string;
    message?: string;
    payload?: any;
  }) {
    const entry: MockNetworkLog = {
      id: 'net_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6),
      timestamp: new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
      status: 'MOCKED_INTERCEPTED',
      service: log.service || 'API',
      method: log.method || 'POST',
      url: log.url || '/api/send-wa',
      target: log.target || 'Endpoint',
      message: log.message,
      payload: log.payload,
    };
    this.networkLogs.unshift(entry);
    if (this.networkLogs.length > 300) this.networkLogs.pop();
    this.persistLogs();
  }

  /**
   * Enables Virtual Mode and IMMEDIATELY auto-clones all live school data & setup from MySQL
   * into browser IndexedDB via dynamic auto-discovery snapshot.
   */
  async enable(onProgress?: (msg: string) => void, tenantId?: string): Promise<void> {
    this.active = true;
    await set(IDB_MODE_KEY, 'true');
    this.setupNetworkInterceptor();

    onProgress?.('Mengkloning seluruh data & setup Live sekolah ke memori lokal browser...');
    await this.snapshotLiveDatabase(onProgress, tenantId);

    this.logMutation({
      type: 'CREATE',
      operation: 'CREATE',
      collection: 'system',
      docId: 'sandbox_session',
      summary:
        this.snapshotMeta?.source === 'live_mysql'
          ? `Mode Virtual aktif dengan kloning Live MySQL (${this.snapshotMeta.collectionCount} koleksi, ${this.snapshotMeta.docCount} dokumen).`
          : 'Mode Virtual aktif dengan data simulasi fallback.',
    });
    this.notifyListeners('*', 'ENABLE');
  }

  async syncFromLiveData(onProgress?: (msg: string) => void, tenantId?: string): Promise<void> {
    onProgress?.('Menyinkronkan ulang seluruh data terbaru dari MySQL Live...');
    await this.snapshotLiveDatabase(onProgress, tenantId || this.snapshotMeta?.tenantId);
    this.logMutation({
      type: 'UPDATE',
      operation: 'UPDATE',
      collection: 'system',
      docId: 'sandbox_sync',
      summary: `Sandbox disinkronkan ulang dari Live MySQL (${this.snapshotMeta?.collectionCount || 0} koleksi, ${this.snapshotMeta?.docCount || 0} dokumen).`,
    });
  }

  async enterPublicDemo(
    tables: Record<string, Record<string, any>>,
    tenantId: string,
    schoolName: string,
    initialActorUid: string
  ): Promise<void> {
    this.publicDemoActive = true;
    this.active = true;
    this.tables = JSON.parse(JSON.stringify(tables || {}));
    this.impersonatedUid = initialActorUid;
    this.mutationLogs = [];
    this.networkLogs = [];
    const docCount = Object.values(this.tables).reduce(
      (sum, col) => sum + Object.keys(col || {}).length,
      0
    );
    this.snapshotMeta = {
      tenantId,
      schoolName,
      snapshotAt: Date.now(),
      collectionCount: Object.keys(this.tables).length,
      docCount,
      source: 'fallback',
    };
    this.quotaExceeded = false;
    this.quotaErrorMessage = '';
    this.setupNetworkInterceptor();
    this.notifyListeners('*', 'ENABLE');
  }

  async exitPublicDemo(): Promise<void> {
    if (!this.publicDemoActive) return;
    this.publicDemoActive = false;
    this.active = false;
    this.impersonatedUid = null;
    this.tables = {};
    this.mutationLogs = [];
    this.networkLogs = [];
    this.snapshotMeta = null;
    this.quotaExceeded = false;
    this.quotaErrorMessage = '';
    this.restoreNetwork();
    this.notifyListeners('*', 'DISABLE');
  }

  async disable(): Promise<void> {
    if (this.publicDemoActive) {
      await this.exitPublicDemo();
      return;
    }
    this.active = false;
    this.impersonatedUid = null;
    this.restoreNetwork();
    await del(IDB_MODE_KEY);
    await del(IDB_TABLES_KEY);
    await del(IDB_MUTATIONS_KEY);
    await del(IDB_NETWORK_KEY);
    await del(IDB_QUOTA_KEY);
    await del(IDB_META_KEY);
    await del(IDB_IMPERSONATED_UID_KEY);
    await del('vMaster');
    await del('vUsers');
    await del('vSchedules');
    this.tables = {};
    this.mutationLogs = [];
    this.networkLogs = [];
    this.snapshotMeta = null;
    this.quotaExceeded = false;
    this.quotaErrorMessage = '';
    this.notifyListeners('*', 'DISABLE');
  }

  async reset(onProgress?: (msg: string) => void): Promise<void> {
    onProgress?.('Mereset Sandbox ke Snapshot Live Terbaru...');
    this.mutationLogs = [];
    this.networkLogs = [];
    await this.snapshotLiveDatabase(onProgress, this.snapshotMeta?.tenantId);
    if (this.impersonatedUid && !this.getImpersonatedUser()) {
      this.impersonatedUid = null;
      await del(IDB_IMPERSONATED_UID_KEY).catch(() => {});
    }
    await this.persistLogs();

    this.logMutation({
      type: 'UPDATE',
      operation: 'UPDATE',
      collection: 'system',
      docId: 'sandbox_reset',
      summary: 'Sandbox di-reset ulang ke kondisi bersih dari database Live.',
    });
    this.notifyListeners('*', 'RESET');
  }

  async snapshotLiveDatabase(onProgress?: (msg: string) => void, tenantId?: string): Promise<void> {
    try {
      const qs = tenantId ? `?tenantId=${encodeURIComponent(tenantId)}` : '';
      onProgress?.('Mengunduh snapshot dinamis semua koleksi sekolah dari MySQL...');
      const res = await this.rawFetch(`/api/backup/virtual-snapshot${qs}`, {
        method: 'GET',
        credentials: 'include',
      });
      const json = await res.json().catch(() => null);

      if (res.ok && json?.success && json.tables && typeof json.tables === 'object') {
        this.tables = json.tables;
        this.snapshotMeta = {
          tenantId: json.tenantId || tenantId || '',
          schoolName: json.schoolName || 'Sekolah',
          snapshotAt: Number(json.snapshotAt || Date.now()),
          collectionCount: Number(json.collectionCount || Object.keys(json.tables).length),
          docCount: Number(json.docCount || 0),
          source: 'live_mysql',
        };
        this.quotaExceeded = false;
        this.quotaErrorMessage = '';
        await del(IDB_QUOTA_KEY);
        await this.persistTables();
        this.notifyListeners('*', 'SNAPSHOT');
        return;
      }
      throw new Error(json?.error || `HTTP ${res.status}`);
    } catch (err: any) {
      console.warn('[VirtualDB] Dynamic snapshot failed, falling back to default sandbox data:', err);
      this.tables = JSON.parse(JSON.stringify(DEFAULT_FALLBACK_SANDBOX_DATA));
      const colCount = Object.keys(this.tables).length;
      const docCount = Object.values(this.tables).reduce((s, t) => s + Object.keys(t).length, 0);
      this.snapshotMeta = {
        tenantId: tenantId || 'default',
        schoolName: 'Mode Simulasi Fallback',
        snapshotAt: Date.now(),
        collectionCount: colCount,
        docCount,
        source: 'fallback',
      };
      await this.persistTables();
      this.notifyListeners('*', 'SNAPSHOT');
    }
  }

  // --- Lazy Read-Only Copy Helper (never mutates Live!) ---
  private async lazyLoadCollectionFromLive(colName: string): Promise<void> {
    if (this.tables[colName]) return;
    try {
      const res = await this.rawFetch('/api/db/query', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ collectionPath: colName, constraints: [] }),
      });
      const json = await res.json().catch(() => null);
      this.tables[colName] = {};
      if (res.ok && json?.success && Array.isArray(json.docs)) {
        const tid = this.snapshotMeta?.tenantId;
        for (const item of json.docs) {
          const docTenant = item?.data?.tenantId;
          if (tid && docTenant && docTenant !== tid) continue;
          this.tables[colName][item.id] = { ...item.data, id: item.data?.id || item.id };
        }
      }
      await this.persistTables();
    } catch {
      this.tables[colName] = {};
    }
  }

  // --- CRUD & Query Operations in Virtual Sandbox ---

  async getDoc(colName: string, docId: string): Promise<any | null> {
    if (!this.tables[colName]) {
      await this.lazyLoadCollectionFromLive(colName);
    }
    const found = this.tables[colName]?.[docId];
    return found ? JSON.parse(JSON.stringify(found)) : null;
  }

  async getDocs(colName: string, filterFn?: (item: any) => boolean): Promise<any[]> {
    if (!this.tables[colName]) {
      await this.lazyLoadCollectionFromLive(colName);
    }
    const items = Object.values(this.tables[colName] || {}).map((item) => JSON.parse(JSON.stringify(item)));
    if (filterFn) {
      return items.filter(filterFn);
    }
    return items;
  }

  async queryCollection(colName: string, constraints: any[] = []): Promise<{ id: string; data: Record<string, any> }[]> {
    if (!this.tables[colName]) {
      await this.lazyLoadCollectionFromLive(colName);
    }
    const entries = Object.entries(this.tables[colName] || {}).map(([id, data]) => ({
      id,
      data: JSON.parse(JSON.stringify(data || {})),
    }));
    return applyVirtualQueryConstraints(entries, constraints);
  }

  async setDoc(colName: string, docId: string, data: any, options?: { merge?: boolean }): Promise<void> {
    if (!this.tables[colName]) {
      await this.lazyLoadCollectionFromLive(colName);
    }
    this.tables[colName] = this.tables[colName] || {};
    const existing = this.tables[colName][docId];
    const finalData = options?.merge
      ? applyVirtualMergeOrUpdate(existing || {}, data || {}, false)
      : resolveSentinelsForCreate(data || {});
    this.tables[colName][docId] = { ...finalData, id: finalData?.id || docId };

    this.logMutation({
      type: existing ? 'UPDATE' : 'CREATE',
      operation: existing ? 'UPDATE' : 'CREATE',
      collection: colName,
      docId,
      summary: `Set dokumen [${colName}/${docId}]`,
      payload: data,
      data,
    });

    await this.persistTables();
    this.notifyListeners(colName, 'SET', this.tables[colName][docId]);
  }

  async addDoc(colName: string, data: any): Promise<string> {
    if (!this.tables[colName]) {
      await this.lazyLoadCollectionFromLive(colName);
    }
    this.tables[colName] = this.tables[colName] || {};
    const newId = 'v_' + Date.now().toString(36) + '_' + Math.random().toString(36).substring(2, 7);
    const resolved = resolveSentinelsForCreate(data || {});
    const item = { ...resolved, id: newId, createdAt: resolved.createdAt || Date.now() };
    this.tables[colName][newId] = item;

    this.logMutation({
      type: 'CREATE',
      operation: 'CREATE',
      collection: colName,
      docId: newId,
      summary: `Tambah dokumen baru ke [${colName}]`,
      payload: data,
      data,
    });

    await this.persistTables();
    this.notifyListeners(colName, 'ADD', item);
    return newId;
  }

  async updateDoc(colName: string, docId: string, data: any): Promise<void> {
    if (!this.tables[colName]) {
      await this.lazyLoadCollectionFromLive(colName);
    }
    this.tables[colName] = this.tables[colName] || {};
    const existing = this.tables[colName][docId] || { id: docId };
    const updated = applyVirtualMergeOrUpdate(existing, data || {}, true);
    this.tables[colName][docId] = { ...updated, id: updated?.id || docId };

    this.logMutation({
      type: 'UPDATE',
      operation: 'UPDATE',
      collection: colName,
      docId,
      summary: `Update dokumen [${colName}/${docId}]`,
      payload: data,
      data,
    });

    await this.persistTables();
    this.notifyListeners(colName, 'UPDATE', this.tables[colName][docId]);
  }

  async deleteDoc(colName: string, docId: string): Promise<void> {
    if (!this.tables[colName]) {
      await this.lazyLoadCollectionFromLive(colName);
    }
    if (this.tables[colName] && this.tables[colName][docId]) {
      const deletedData = this.tables[colName][docId];
      delete this.tables[colName][docId];

      this.logMutation({
        type: 'DELETE',
        operation: 'DELETE',
        collection: colName,
        docId,
        summary: `Hapus dokumen [${colName}/${docId}]`,
        payload: deletedData,
        data: deletedData,
      });

      await this.persistTables();
      this.notifyListeners(colName, 'DELETE', { id: docId });
    }
  }

  async runBatch(
    operations: { type: 'set' | 'update' | 'delete'; collectionPath: string; docId: string; data?: any; merge?: boolean }[]
  ): Promise<void> {
    const touched = new Set<string>();
    for (const op of operations) {
      const { type, collectionPath, docId, data, merge } = op;
      if (!this.tables[collectionPath]) {
        await this.lazyLoadCollectionFromLive(collectionPath);
      }
      this.tables[collectionPath] = this.tables[collectionPath] || {};
      touched.add(collectionPath);

      if (type === 'set') {
        const existing = this.tables[collectionPath][docId];
        const finalData = merge
          ? applyVirtualMergeOrUpdate(existing || {}, data || {}, false)
          : resolveSentinelsForCreate(data || {});
        this.tables[collectionPath][docId] = { ...finalData, id: finalData?.id || docId };
        this.logMutation({
          type: existing ? 'UPDATE' : 'CREATE',
          collection: collectionPath,
          docId,
          summary: `Batch set [${collectionPath}/${docId}]`,
          data,
        });
      } else if (type === 'update') {
        const existing = this.tables[collectionPath][docId] || { id: docId };
        const updated = applyVirtualMergeOrUpdate(existing, data || {}, true);
        this.tables[collectionPath][docId] = { ...updated, id: updated?.id || docId };
        this.logMutation({
          type: 'UPDATE',
          collection: collectionPath,
          docId,
          summary: `Batch update [${collectionPath}/${docId}]`,
          data,
        });
      } else if (type === 'delete') {
        const deletedData = this.tables[collectionPath][docId];
        delete this.tables[collectionPath][docId];
        this.logMutation({
          type: 'DELETE',
          collection: collectionPath,
          docId,
          summary: `Batch delete [${collectionPath}/${docId}]`,
          data: deletedData,
        });
      }
    }

    await this.persistTables();
    touched.forEach((col) => this.notifyListeners(col, 'BATCH'));
  }

  exportScenario(): string {
    const payload = {
      app: `${this.snapshotMeta?.schoolName || 'EduOS Portal Sekolah'} - Sandbox State`,
      tenantId: this.snapshotMeta?.tenantId || '',
      version: '3.0.0',
      exportedAt: new Date().toISOString(),
      snapshotMeta: this.snapshotMeta,
      tables: this.tables,
      mutationLogs: this.mutationLogs,
      networkLogs: this.networkLogs,
    };
    return JSON.stringify(payload, null, 2);
  }

  async importScenario(jsonStr: string): Promise<void> {
    try {
      const data = JSON.parse(jsonStr);
      if (data.tables && typeof data.tables === 'object') {
        this.tables = data.tables;
        this.mutationLogs = Array.isArray(data.mutationLogs) ? data.mutationLogs : [];
        this.networkLogs = Array.isArray(data.networkLogs) ? data.networkLogs : [];
        const colCount = Object.keys(this.tables).length;
        const docCount = Object.values(this.tables).reduce(
          (sum, t) => sum + (t && typeof t === 'object' ? Object.keys(t).length : 0),
          0
        );
        this.snapshotMeta = {
          tenantId: data.tenantId || this.snapshotMeta?.tenantId || '',
          schoolName: data.snapshotMeta?.schoolName || this.snapshotMeta?.schoolName || 'Skenario Impor',
          snapshotAt: Date.now(),
          collectionCount: colCount,
          docCount,
          source: 'imported',
        };
        await this.persistTables();
        await this.persistLogs();
        this.logMutation({
          type: 'UPDATE',
          operation: 'UPDATE',
          collection: 'system',
          docId: 'scenario_imported',
          summary: `Skenario simulasi berhasil diimpor (${colCount} koleksi, ${docCount} dokumen).`,
        });
        this.notifyListeners('*', 'IMPORT');
      } else {
        throw new Error('Format skenario JSON tidak valid.');
      }
    } catch (err: any) {
      console.error('[VirtualDB] Import error:', err);
      throw new Error('Gagal mengimpor file skenario: ' + (err.message || 'File tidak valid'));
    }
  }
}

export const virtualDatabase = new VirtualDatabaseEngine();
