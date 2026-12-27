import React, { useEffect, useMemo, useState } from 'react';
import { useVirtualMode } from '../contexts/VirtualModeContext';
import { useTenant } from '../foundation/tenant/TenantContext';
import { useAuth, UserRole } from '../contexts/AuthContext';
import { virtualDatabase } from '../foundation/sandbox/VirtualDatabase';
import {
  canImpersonateSandboxPersona,
  isExplicitPrincipalOrPlatform,
  normalizeRoleList,
} from '../foundation/security/executiveRbac';
import {
  Database,
  RotateCcw,
  Download,
  Upload,
  X,
  Terminal,
  CheckCircle2,
  Activity,
  CloudDownload,
  ShieldCheck,
  Users,
  UserCheck,
  Search,
  UserPlus,
  CalendarCheck,
  GraduationCap,
} from 'lucide-react';

type PersonaFilter =
  | 'ALL'
  | 'teacher'
  | 'student'
  | 'parent'
  | 'curriculum'
  | 'admin'
  | 'tu'
  | 'bendahara'
  | 'alumni';

function getRoleDisplayLabel(role?: string, status?: string): string {
  if (role === 'student' && String(status || '').toLowerCase() === 'graduated') return 'Alumni';
  switch (role) {
    case 'super_admin':
      return 'Admin Sekolah';
    case 'admin':
      return 'Kepala Sekolah';
    case 'curriculum':
      return 'Waka Kurikulum';
    case 'teacher':
      return 'Guru';
    case 'student':
      return 'Siswa';
    case 'parent':
      return 'Orang Tua';
    case 'tu':
      return 'Tata Usaha';
    case 'bendahara':
      return 'Bendahara';
    case 'admission_staff':
      return 'Panitia PPDB';
    default:
      return role || 'Pengguna';
  }
}

export default function VirtualModeBanner() {
  const { activeTenant } = useTenant();
  const { profile, realProfile, isImpersonating, impersonateUser } = useAuth();
  const {
    isVirtualMode,
    toggleVirtualMode,
    mutationLogs,
    networkLogs,
    clearMutationLogs,
    clearNetworkLogs,
    resetVirtualDatabase,
    syncFromLiveDatabase,
    exportSandbox,
    importSandbox,
    snapshotMeta,
    sandboxedTables,
    isVirtualLoading,
  } = useVirtualMode();

  const [isOpen, setIsOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<'personas' | 'mutations' | 'network' | 'manage'>('personas');
  const [importText, setImportText] = useState('');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  // Persona Switcher UI state
  const [personaFilter, setPersonaFilter] = useState<PersonaFilter>('ALL');
  const [personaSearch, setPersonaSearch] = useState('');
  const [showQuickCreate, setShowQuickCreate] = useState(false);
  const [quickRole, setQuickRole] = useState<UserRole>('teacher');
  const [quickName, setQuickName] = useState('');
  const [quickClass, setQuickClass] = useState('');
  const [quickLinkedStudentId, setQuickLinkedStudentId] = useState('');

  const canSimulateAccounts = realProfile?.role === 'super_admin';
  const realOperatorRoles = useMemo(
    () => normalizeRoleList(realProfile?.role, realProfile?.additionalRoles),
    [realProfile?.role, realProfile?.additionalRoles]
  );
  const actorCanAccessPrincipal = useMemo(
    () => isExplicitPrincipalOrPlatform(realOperatorRoles),
    [realOperatorRoles]
  );

  useEffect(() => {
    const handler = () => {
      if (!canSimulateAccounts) return;
      setActiveTab('personas');
      setIsOpen(true);
    };
    window.addEventListener('open-virtual-persona-picker', handler);
    return () => window.removeEventListener('open-virtual-persona-picker', handler);
  }, [canSimulateAccounts]);

  const activeTenantId = activeTenant?.id || snapshotMeta?.tenantId || '';

  // Compute enriched tenant-scoped accounts with live Sandbox schedule, homeroom, class & parent-child correlations
  const enrichedPersonas = useMemo(() => {
    if (!isVirtualMode || !canSimulateAccounts) return [];

    const usersMap = sandboxedTables['users'] || {};
    const schedulesList = Object.values(sandboxedTables['schedules'] || {});
    const currMap = sandboxedTables['curriculum_data'] || {};
    const membershipsList = Object.values(sandboxedTables['tenant_memberships'] || {});

    // Collect membership userIds for activeTenantId
    const tenantMemberIds = new Set<string>();
    const otherTenantOnlyIds = new Set<string>();
    membershipsList.forEach((m: any) => {
      if (!m?.userId) return;
      if (!activeTenantId || m.tenantId === activeTenantId) {
        tenantMemberIds.add(String(m.userId));
      } else {
        otherTenantOnlyIds.add(String(m.userId));
      }
    });

    // Map teacherId -> subjects, classes, schedule slot count, homeroom class
    const teacherSubjectsMap = new Map<string, Set<string>>();
    const teacherSlotCount = new Map<string, number>();
    const homeroomByTeacher = new Map<string, string>();

    schedulesList.forEach((s: any) => {
      if (!s?.teacherId) return;
      if (activeTenantId && s.tenantId && s.tenantId !== 'default' && s.tenantId !== activeTenantId) return;
      const tid = String(s.teacherId);
      teacherSlotCount.set(tid, (teacherSlotCount.get(tid) || 0) + 1);
      if (s.subject) {
        if (!teacherSubjectsMap.has(tid)) teacherSubjectsMap.set(tid, new Set());
        teacherSubjectsMap.get(tid)!.add(s.className ? `${s.subject} (${s.className})` : String(s.subject));
      }
    });

    // Prefer active academic year curriculum_data doc for homeroomTeachers so old 'master' docs never conflict
    const yearsTable = sandboxedTables['academic_years'] || {};
    const activeYearDoc: any = Object.values(yearsTable).find((y: any) => y?.isActive || y?.status === 'active');
    const primaryCurrDoc =
      (activeYearDoc?.id && currMap[activeYearDoc.id]) ||
      currMap['master'] ||
      Object.entries(currMap).find(([id]) => !id.startsWith('academic_calendar'))?.[1];

    if (primaryCurrDoc && Array.isArray(primaryCurrDoc.homeroomTeachers)) {
      primaryCurrDoc.homeroomTeachers.forEach((h: any) => {
        if (h?.teacherId && h?.className) {
          homeroomByTeacher.set(String(h.teacherId), String(h.className));
        }
      });
    }

    Object.entries(currMap).forEach(([docId, d]: [string, any]) => {
      if (docId.startsWith('academic_calendar') || !d) return;
      if (activeTenantId && d.tenantId && d.tenantId !== 'default' && d.tenantId !== activeTenantId) return;
      if (Array.isArray(d.teachingLoads)) {
        d.teachingLoads.forEach((l: any) => {
          if (!l?.teacherId || !l?.subject) return;
          const tid = String(l.teacherId);
          if (!teacherSubjectsMap.has(tid)) teacherSubjectsMap.set(tid, new Set());
          teacherSubjectsMap.get(tid)!.add(l.className ? `${l.subject} (${l.className})` : String(l.subject));
        });
      }
    });

    // Map parentId -> linked children summary
    const parentChildrenMap = new Map<string, string[]>();
    const parentProfileToUser = new Map<string, string>();
    Object.entries(sandboxedTables['parents'] || {}).forEach(([docId, p]: [string, any]) => {
      if (p?.userId) parentProfileToUser.set(docId, String(p.userId));
    });
    ['parent_student_relations', 'parent_student_links', 'parent_links'].forEach((col) => {
      Object.values(sandboxedTables[col] || {}).forEach((rel: any) => {
        if (!rel || rel.status === 'REVOKED') return;
        const rawPid = String(rel.parentId || rel.parentUid || '');
        const pUid = parentProfileToUser.get(rawPid) || rawPid;
        const sUid = String(rel.studentId || rel.studentUid || '');
        if (!pUid || !sUid) return;
        const st =
          usersMap[sUid] ||
          Object.values(usersMap).find((u: any) => u && (u.uid === sUid || u.id === sUid));
        const stLabel = st
          ? `${st.name || 'Siswa'}${st.className ? ` (${st.className})` : ''}`
          : sUid;
        if (!parentChildrenMap.has(pUid)) parentChildrenMap.set(pUid, []);
        if (!parentChildrenMap.get(pUid)!.includes(stLabel)) {
          parentChildrenMap.get(pUid)!.push(stLabel);
        }
      });
    });

    const list: {
      uid: string;
      name: string;
      email: string;
      role: string;
      additionalRoles: string[];
      className: string;
      nisn: string;
      status: string;
      isGraduated: boolean;
      isRealAdminSelf: boolean;
      slotCount: number;
      teachingBadges: string[];
      homeroomClass: string;
      linkedChildren: string[];
    }[] = [];

    Object.entries(usersMap).forEach(([docId, raw]: [string, any]) => {
      if (!raw || typeof raw !== 'object') return;
      const uid = String(raw.uid || raw.id || docId);
      const role = String(raw.role || '');
      if (!role || role === 'platform_admin' || role === 'platform_support' || role === 'platform_engineer' || role === 'applicant') {
        return;
      }
      const targetRoles = normalizeRoleList(role, raw.additionalRoles);
      if (uid !== realProfile?.uid && !canImpersonateSandboxPersona(realOperatorRoles, targetRoles)) {
        return;
      }
      // Enforce strict tenant isolation
      if (activeTenantId) {
        if (raw.tenantId && raw.tenantId !== 'default' && raw.tenantId !== activeTenantId) return;
        if (!raw.tenantId && otherTenantOnlyIds.has(uid) && !tenantMemberIds.has(uid)) return;
      }

      const status = String(raw.status || 'active');
      const isGraduated = role === 'student' && status.toLowerCase() === 'graduated';
      const slots = teacherSlotCount.get(uid) || 0;
      const subjects = Array.from(teacherSubjectsMap.get(uid) || []);

      list.push({
        uid,
        name: String(raw.name || raw.displayName || raw.email || uid),
        email: String(raw.email || ''),
        role,
        additionalRoles: Array.isArray(raw.additionalRoles) ? raw.additionalRoles.map(String) : [],
        className: String(raw.className || ''),
        nisn: String(raw.nisn || raw.nis || ''),
        status,
        isGraduated,
        isRealAdminSelf: uid === realProfile?.uid,
        slotCount: slots,
        teachingBadges: subjects,
        homeroomClass: homeroomByTeacher.get(uid) || '',
        linkedChildren: parentChildrenMap.get(uid) || [],
      });
    });

    // Sort: teachers with active schedules first, then by role priority & name
    return list.sort((a, b) => {
      if (a.isRealAdminSelf !== b.isRealAdminSelf) return a.isRealAdminSelf ? 1 : -1;
      if (b.slotCount !== a.slotCount) return b.slotCount - a.slotCount;
      if (b.teachingBadges.length !== a.teachingBadges.length) {
        return b.teachingBadges.length - a.teachingBadges.length;
      }
      return a.name.localeCompare(b.name);
    });
  }, [isVirtualMode, canSimulateAccounts, sandboxedTables, activeTenantId, realProfile?.uid, realOperatorRoles]);

  const filteredPersonas = useMemo(() => {
    const q = personaSearch.trim().toLowerCase();
    return enrichedPersonas.filter((p) => {
      if (p.isRealAdminSelf) return false;
      if (personaFilter === 'alumni') {
        if (!p.isGraduated) return false;
      } else if (personaFilter !== 'ALL') {
        const hasRole = p.role === personaFilter || p.additionalRoles.includes(personaFilter);
        if (!hasRole) return false;
        if (personaFilter === 'student' && p.isGraduated) return false;
      }

      if (!q) return true;
      const haystack = [
        p.name,
        p.email,
        p.className,
        p.nisn,
        p.homeroomClass,
        ...p.teachingBadges,
        ...p.linkedChildren,
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [enrichedPersonas, personaFilter, personaSearch]);

  const studentOptionsForParent = useMemo(
    () => enrichedPersonas.filter((p) => p.role === 'student' && !p.isGraduated),
    [enrichedPersonas]
  );

  if (!isVirtualMode) return null;

  const handleSelectPersona = async (uid: string | null) => {
    await impersonateUser(uid);
    if (uid) {
      const chosen = enrichedPersonas.find((p) => p.uid === uid);
      setStatusMsg(`Simulasi akun aktif: ${chosen?.name || uid}`);
      setTimeout(() => setStatusMsg(null), 2500);
      setIsOpen(false);
    } else {
      setStatusMsg('Kembali ke identitas asli Admin Sekolah.');
      setTimeout(() => setStatusMsg(null), 2500);
    }
  };

  const handleQuickCreateSandboxUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickName.trim() || !quickRole) return;
    const uid = `vuser_${quickRole}_${Date.now()}`;
    const cleanName = quickName.trim();
    const newDoc: Record<string, any> = {
      uid,
      id: uid,
      tenantId: activeTenantId || 'default',
      name: cleanName,
      email: `${cleanName.toLowerCase().replace(/[^a-z0-9]+/g, '.')}@sandbox.local`,
      role: quickRole,
      status: 'active',
      createdAt: Date.now(),
      isVirtualTestAccount: true,
    };
    if (quickRole === 'student' && quickClass.trim()) {
      newDoc.className = quickClass.trim();
      newDoc.nisn = String(Date.now()).slice(-10);
    }
    await virtualDatabase.setDoc('users', uid, newDoc);

    if (quickRole === 'parent' && quickLinkedStudentId) {
      const relId = `vrel_${uid}_${quickLinkedStudentId}`;
      await virtualDatabase.setDoc('parent_student_relations', relId, {
        id: relId,
        tenantId: activeTenantId || 'default',
        parentId: uid,
        studentId: quickLinkedStudentId,
        relationshipType: 'Wali',
        status: 'ACTIVE',
        isPrimary: true,
        createdAt: Date.now(),
      });
    }

    setQuickName('');
    setQuickClass('');
    setQuickLinkedStudentId('');
    setShowQuickCreate(false);
    await impersonateUser(uid);
    setIsOpen(false);
  };

  const handleExport = async () => {
    try {
      const data = await exportSandbox();
      const slug = (snapshotMeta?.tenantId || activeTenant?.id || 'school')
        .toLowerCase()
        .replace(/[^a-z0-9\-]+/g, '-');
      const blob = new Blob([data], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${slug}-sandbox-snapshot-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      setStatusMsg('Snapshot sandbox berhasil diunduh!');
      setTimeout(() => setStatusMsg(null), 3000);
    } catch (e: any) {
      setStatusMsg(`Gagal export: ${e.message}`);
    }
  };

  const handleImport = async () => {
    try {
      if (!importText.trim()) return;
      await importSandbox(importText.trim());
      setImportText('');
      setStatusMsg('Skenario sandbox berhasil diimpor!');
      setTimeout(() => setStatusMsg(null), 3000);
    } catch (e: any) {
      setStatusMsg(`Gagal impor: ${e.message}`);
    }
  };

  const handleReset = async () => {
    if (
      window.confirm(
        'Reset sandbox? Seluruh perubahan uji coba lokal akan dihapus dan diganti dengan salinan bersih terbaru dari database Live MySQL.'
      )
    ) {
      await resetVirtualDatabase();
      setStatusMsg('Sandbox berhasil di-reset ulang ke kondisi bersih Live MySQL!');
      setTimeout(() => setStatusMsg(null), 3000);
    }
  };

  const handleSyncLive = async () => {
    if (
      window.confirm(
        'Ambil ulang snapshot terbaru dari database Live MySQL? Semua modifikasi uji coba di sandbox saat ini akan digantikan oleh kondisi Live terbaru.'
      )
    ) {
      await syncFromLiveDatabase(activeTenant?.id);
      setStatusMsg('Sandbox berhasil disinkronkan ulang dengan seluruh data Live MySQL!');
      setTimeout(() => setStatusMsg(null), 3000);
    }
  };

  const snapshotLabel =
    snapshotMeta?.source === 'live_mysql'
      ? `Kloning Live MySQL: ${snapshotMeta.collectionCount} koleksi • ${snapshotMeta.docCount} dokumen`
      : snapshotMeta?.source === 'imported'
        ? `Skenario Impor: ${snapshotMeta.collectionCount} koleksi • ${snapshotMeta.docCount} dokumen`
        : 'Data Simulasi Fallback Lokal';

  return (
    <>
      {/* Top sticky banner */}
      <div
        id="virtual-mode-banner"
        className="bg-purple-900 border-purple-800 text-purple-100 px-4 py-2 text-xs sm:text-sm flex flex-wrap items-center justify-between gap-2 shadow-inner print:hidden border-b"
      >
        <div className="flex items-center space-x-2.5 overflow-hidden">
          <span className="flex h-2.5 w-2.5 relative shrink-0">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full opacity-75 bg-emerald-400"></span>
            <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-300"></span>
          </span>
          <span className="font-bold text-white flex items-center gap-1.5 whitespace-nowrap">
            <ShieldCheck className="w-4 h-4 text-emerald-300 inline" />
            MODE VIRTUAL AKTIF (ZERO-LEAK)
          </span>
          <span className="hidden xl:inline truncate text-purple-200">
            {snapshotLabel} — Perubahan tersimpan di memori browser &amp; tidak menyentuh database Live.
          </span>
        </div>

        <div className="flex items-center flex-wrap gap-2 flex-shrink-0">
          {canSimulateAccounts && (
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => {
                  setActiveTab('personas');
                  setIsOpen(true);
                }}
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-semibold border transition-colors ${
                  isImpersonating
                    ? 'bg-amber-400 hover:bg-amber-300 text-slate-950 border-amber-300 shadow-xs'
                    : 'bg-emerald-700 hover:bg-emerald-600 text-white border-emerald-500'
                }`}
                title="Pilih akun Guru, Siswa, Wali Murid, atau Staf tertentu untuk menguji korelasi jadwal & fitur di Sandbox"
              >
                {isImpersonating ? (
                  <>
                    <UserCheck className="w-3.5 h-3.5 shrink-0" />
                    <span className="max-w-[220px] truncate">
                      Akun Uji: {profile?.name} ({getRoleDisplayLabel(profile?.role || '', profile?.status)}
                      {profile?.className ? ` • ${profile.className}` : ''})
                    </span>
                  </>
                ) : (
                  <>
                    <Users className="w-3.5 h-3.5 shrink-0" />
                    <span>Pilih Akun Uji</span>
                  </>
                )}
              </button>
              {isImpersonating && (
                <button
                  type="button"
                  onClick={() => impersonateUser(null)}
                  title="Keluar dari simulasi akun & kembali ke akun asli Admin Sekolah"
                  className="bg-amber-950/80 hover:bg-amber-900 text-amber-200 border border-amber-700 px-2 py-1 rounded text-xs font-semibold transition-colors"
                >
                  Reset Akun
                </button>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={() => {
              setActiveTab('mutations');
              setIsOpen(true);
            }}
            className="flex items-center gap-1.5 bg-purple-800 hover:bg-purple-700 text-purple-100 px-2.5 py-1 rounded text-xs border border-purple-600 transition-colors"
          >
            <Terminal className="w-3.5 h-3.5 text-purple-300" />
            <span>Inspector</span>
            <span className="bg-purple-600 text-white font-mono px-1.5 py-0.2 rounded-full text-[10px]">
              {mutationLogs.length + networkLogs.length}
            </span>
          </button>

          <button
            type="button"
            disabled={isVirtualLoading}
            onClick={() => toggleVirtualMode(false)}
            className="bg-purple-700 hover:bg-purple-600 disabled:opacity-50 text-white font-semibold px-2.5 py-1 rounded text-xs transition-colors"
          >
            Kembali ke Live
          </button>
        </div>
      </div>

      {/* Modal / Inspector & Persona Switcher Dialog */}
      {isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-4xl max-h-[88vh] flex flex-col overflow-hidden border border-gray-200">
            {/* Header */}
            <div className="bg-purple-950 text-white px-6 py-4 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <Database className="w-5 h-5 text-emerald-400" />
                <div>
                  <h3 className="font-bold text-base">Virtual Sandbox Engine &amp; Simulasi Akun (Zero-Leak)</h3>
                  <p className="text-xs text-purple-300">
                    {snapshotMeta?.schoolName || activeTenant?.name || 'Sekolah'} • {snapshotLabel}
                    {snapshotMeta?.snapshotAt
                      ? ` • Disalin ${new Date(snapshotMeta.snapshotAt).toLocaleTimeString('id-ID')}`
                      : ''}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="text-purple-300 hover:text-white p-1 rounded-lg hover:bg-purple-900 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Sub-nav */}
            <div className="flex items-center justify-between border-b border-gray-200 px-6 bg-gray-50 overflow-x-auto">
              <div className="flex space-x-4">
                {canSimulateAccounts && (
                  <button
                    type="button"
                    onClick={() => setActiveTab('personas')}
                    className={`py-3 text-xs font-semibold uppercase tracking-wider border-b-2 transition-colors flex items-center gap-1.5 whitespace-nowrap ${
                      activeTab === 'personas'
                        ? 'border-purple-600 text-purple-700'
                        : 'border-transparent text-gray-500 hover:text-gray-700'
                    }`}
                  >
                    <Users className="w-4 h-4" />
                    Simulasi Akun Uji ({enrichedPersonas.filter((p) => !p.isRealAdminSelf).length})
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setActiveTab('mutations')}
                  className={`py-3 text-xs font-semibold uppercase tracking-wider border-b-2 transition-colors flex items-center gap-1.5 whitespace-nowrap ${
                    activeTab === 'mutations'
                      ? 'border-purple-600 text-purple-700'
                      : 'border-transparent text-gray-500 hover:text-gray-700'
                  }`}
                >
                  <Activity className="w-4 h-4" />
                  Mutasi Lokal ({mutationLogs.length})
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('network')}
                  className={`py-3 text-xs font-semibold uppercase tracking-wider border-b-2 transition-colors flex items-center gap-1.5 whitespace-nowrap ${
                    activeTab === 'network'
                      ? 'border-purple-600 text-purple-700'
                      : 'border-transparent text-gray-500 hover:text-gray-700'
                  }`}
                >
                  <Terminal className="w-4 h-4" />
                  API Dicegat ({networkLogs.length})
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('manage')}
                  className={`py-3 text-xs font-semibold uppercase tracking-wider border-b-2 transition-colors flex items-center gap-1.5 whitespace-nowrap ${
                    activeTab === 'manage'
                      ? 'border-purple-600 text-purple-700'
                      : 'border-transparent text-gray-500 hover:text-gray-700'
                  }`}
                >
                  <RotateCcw className="w-4 h-4" />
                  Manajemen Sandbox
                </button>
              </div>

              {activeTab === 'mutations' && mutationLogs.length > 0 && (
                <button
                  type="button"
                  onClick={clearMutationLogs}
                  className="text-xs text-red-600 hover:text-red-800 font-medium py-1 px-2 rounded hover:bg-red-50 shrink-0"
                >
                  Bersihkan Log
                </button>
              )}
              {activeTab === 'network' && networkLogs.length > 0 && (
                <button
                  type="button"
                  onClick={clearNetworkLogs}
                  className="text-xs text-red-600 hover:text-red-800 font-medium py-1 px-2 rounded hover:bg-red-50 shrink-0"
                >
                  Bersihkan Log
                </button>
              )}
            </div>

            {/* Status message */}
            {statusMsg && (
              <div className="bg-green-50 border-b border-green-200 text-green-800 px-6 py-2 text-xs flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-green-600 flex-shrink-0" />
                <span>{statusMsg}</span>
              </div>
            )}

            {/* Content Body */}
            <div
              className={`flex-1 overflow-y-auto p-6 ${
                activeTab === 'personas' ? 'bg-slate-50 text-slate-900 font-sans' : 'bg-slate-900 text-slate-100 font-mono text-xs'
              }`}
            >
              {activeTab === 'personas' && canSimulateAccounts && (
                <div className="space-y-4">
                  {/* Active Identity Banner */}
                  <div className="bg-white border border-purple-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs">
                    <div className="text-xs space-y-1">
                      <div className="font-bold text-slate-900 text-sm flex items-center gap-2">
                        <UserCheck className="w-4 h-4 text-purple-600" />
                        {isImpersonating ? (
                          <span>
                            Sedang Menguji Sebagai:{' '}
                            <span className="text-purple-700">{profile?.name}</span> (
                            {getRoleDisplayLabel(profile?.role || '', profile?.status)})
                          </span>
                        ) : (
                          <span>Identitas Saat Ini: Akun Asli Admin Sekolah ({realProfile?.name})</span>
                        )}
                      </div>
                      <p className="text-slate-600">
                        Pilih akun spesifik di bawah untuk menguji hasil otomasi jadwal, absensi kelas, input nilai, Prota/Promes, LMS, tagihan SPP, hingga tampilan Wali Murid secara utuh di Sandbox.
                      </p>
                      {!actorCanAccessPrincipal && (
                        <p className="text-[11px] font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-2.5 py-1.5 mt-1.5 inline-flex items-center gap-1.5">
                          <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                          <span>
                            Pemisahan Wewenang Aktif: Akun &amp; data sensitif Kepala Sekolah (refleksi siswa, supervisi, rapor kinerja, AI eksekutif) dikecualikan dari Sandbox.
                          </span>
                        </p>
                      )}
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {isImpersonating && (
                        <button
                          type="button"
                          onClick={() => handleSelectPersona(null)}
                          className="px-3 py-1.5 rounded-lg bg-amber-100 hover:bg-amber-200 text-amber-900 font-semibold text-xs border border-amber-300 transition-colors"
                        >
                          Kembali ke Admin Asli
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setShowQuickCreate(!showQuickCreate)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-purple-50 hover:bg-purple-100 text-purple-700 font-semibold text-xs border border-purple-200 transition-colors"
                      >
                        <UserPlus className="w-3.5 h-3.5" />
                        <span>+ Akun Uji Virtual</span>
                      </button>
                    </div>
                  </div>

                  {/* Optional Quick Virtual Test User Creator (Sandbox Only) */}
                  {showQuickCreate && (
                    <form
                      onSubmit={handleQuickCreateSandboxUser}
                      className="bg-purple-50/70 border border-purple-200 rounded-xl p-4 space-y-3"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-purple-950">
                          Buat Akun Uji Sementara (100% Hanya di Memori Sandbox, Tidak Masuk MySQL Live)
                        </span>
                        <button
                          type="button"
                          onClick={() => setShowQuickCreate(false)}
                          className="text-xs text-purple-700 hover:underline"
                        >
                          Tutup
                        </button>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-700 mb-1">Peran (Role)</label>
                          <select
                            value={quickRole || 'teacher'}
                            onChange={(e) => setQuickRole(e.target.value as UserRole)}
                            className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs bg-white"
                          >
                            <option value="teacher">Guru</option>
                            <option value="student">Siswa</option>
                            <option value="parent">Orang Tua</option>
                            <option value="curriculum">Waka Kurikulum</option>
                            {actorCanAccessPrincipal && <option value="admin">Kepala Sekolah</option>}
                            <option value="tu">Tata Usaha</option>
                            <option value="bendahara">Bendahara</option>
                          </select>
                        </div>
                        <div className="sm:col-span-2">
                          <label className="block text-[11px] font-semibold text-slate-700 mb-1">Nama Akun Uji</label>
                          <input
                            type="text"
                            required
                            value={quickName}
                            onChange={(e) => setQuickName(e.target.value)}
                            placeholder="Contoh: Guru Matematika Uji / Siswa Uji X-1"
                            className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs bg-white"
                          />
                        </div>
                        {quickRole === 'student' && (
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-700 mb-1">Kelas Siswa</label>
                            <input
                              type="text"
                              value={quickClass}
                              onChange={(e) => setQuickClass(e.target.value)}
                              placeholder="Contoh: X-1 / XI-IPA"
                              className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs bg-white"
                            />
                          </div>
                        )}
                        {quickRole === 'parent' && (
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-700 mb-1">Hubungkan ke Anak</label>
                            <select
                              value={quickLinkedStudentId}
                              onChange={(e) => setQuickLinkedStudentId(e.target.value)}
                              className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs bg-white"
                            >
                              <option value="">-- Pilih Siswa --</option>
                              {studentOptionsForParent.map((st) => (
                                <option key={st.uid} value={st.uid}>
                                  {st.name} {st.className ? `(${st.className})` : ''}
                                </option>
                              ))}
                            </select>
                          </div>
                        )}
                      </div>
                      <div className="flex justify-end">
                        <button
                          type="submit"
                          className="px-3.5 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-700 text-white text-xs font-bold"
                        >
                          Buat &amp; Langsung Gunakan Akun Ini
                        </button>
                      </div>
                    </form>
                  )}

                  {/* Filter Pills & Search */}
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                    <div className="flex flex-wrap gap-1.5">
                      {(
                        [
                          { id: 'ALL', label: 'Semua' },
                          { id: 'teacher', label: 'Guru' },
                          { id: 'student', label: 'Siswa' },
                          { id: 'parent', label: 'Orang Tua' },
                          { id: 'curriculum', label: 'Kurikulum' },
                          ...(actorCanAccessPrincipal ? [{ id: 'admin' as PersonaFilter, label: 'Kepala Sekolah' }] : []),
                          { id: 'tu', label: 'TU' },
                          { id: 'bendahara', label: 'Bendahara' },
                          { id: 'alumni', label: 'Alumni' },
                        ] as { id: PersonaFilter; label: string }[]
                      ).map((tab) => (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => setPersonaFilter(tab.id)}
                          className={`px-2.5 py-1 rounded-full text-xs font-semibold transition-colors ${
                            personaFilter === tab.id
                              ? 'bg-purple-700 text-white shadow-xs'
                              : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-100'
                          }`}
                        >
                          {tab.label}
                        </button>
                      ))}
                    </div>

                    <div className="relative w-full md:w-64 shrink-0">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={personaSearch}
                        onChange={(e) => setPersonaSearch(e.target.value)}
                        placeholder="Cari nama, mapel, kelas, NISN..."
                        className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-purple-500"
                      />
                    </div>
                  </div>

                  {/* Account Cards List */}
                  {filteredPersonas.length === 0 ? (
                    <div className="bg-white border border-dashed border-slate-300 rounded-xl p-8 text-center text-xs text-slate-500">
                      Tidak ditemukan akun pada filter ini di Sandbox sekolah Anda. Anda dapat menekan tombol{' '}
                      <strong>+ Akun Uji Virtual</strong> di atas untuk membuat akun simulasi instan.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      {filteredPersonas.map((u) => {
                        const isCurrent = isImpersonating && profile?.uid === u.uid;
                        return (
                          <div
                            key={u.uid}
                            className={`rounded-xl border p-3.5 bg-white flex items-start justify-between gap-3 transition-all ${
                              isCurrent
                                ? 'border-purple-500 ring-2 ring-purple-200 bg-purple-50/30'
                                : 'border-slate-200 hover:border-purple-300 shadow-2xs'
                            }`}
                          >
                            <div className="min-w-0 flex-1 space-y-1.5">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="font-bold text-sm text-slate-900 truncate">{u.name}</span>
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-700 border border-slate-200">
                                  {getRoleDisplayLabel(u.role, u.status)}
                                </span>
                                {u.additionalRoles.map((ar) => (
                                  <span
                                    key={ar}
                                    className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200"
                                  >
                                    +{getRoleDisplayLabel(ar)}
                                  </span>
                                ))}
                                {u.slotCount > 0 && (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                                    <CalendarCheck className="w-3 h-3" />
                                    {u.slotCount} Slot Jadwal
                                  </span>
                                )}
                              </div>

                              <div className="text-[11px] text-slate-500 truncate">
                                {u.email || `UID: ${u.uid}`}
                                {u.nisn ? ` • NISN: ${u.nisn}` : ''}
                              </div>

                              {/* Relational Context Pills */}
                              <div className="flex flex-wrap gap-1 pt-0.5">
                                {u.className && (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-blue-50 text-blue-700 text-[11px] font-semibold">
                                    <GraduationCap className="w-3 h-3" />
                                    Kelas {u.className}
                                  </span>
                                )}
                                {u.homeroomClass && (
                                  <span className="px-2 py-0.5 rounded bg-amber-50 text-amber-800 text-[11px] font-semibold border border-amber-200">
                                    Wali Kelas {u.homeroomClass}
                                  </span>
                                )}
                                {u.teachingBadges.slice(0, 4).map((tb) => (
                                  <span
                                    key={tb}
                                    className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 text-[11px] font-medium"
                                  >
                                    {tb}
                                  </span>
                                ))}
                                {u.teachingBadges.length > 4 && (
                                  <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px] font-medium">
                                    +{u.teachingBadges.length - 4} lainnya
                                  </span>
                                )}
                                {u.linkedChildren.map((ch) => (
                                  <span
                                    key={ch}
                                    className="px-2 py-0.5 rounded bg-teal-50 text-teal-800 text-[11px] font-medium"
                                  >
                                    Wali dari: {ch}
                                  </span>
                                ))}
                              </div>
                            </div>

                            <div className="shrink-0">
                              {isCurrent ? (
                                <span className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-100 text-emerald-800 text-xs font-bold border border-emerald-300">
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  Aktif
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => handleSelectPersona(u.uid)}
                                  className="px-3 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-700 text-white text-xs font-bold shadow-2xs transition-colors"
                                >
                                  Uji Akun Ini
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {activeTab === 'mutations' && (
                <div className="space-y-3">
                  {mutationLogs.length === 0 ? (
                    <div className="text-center py-12 text-slate-500">
                      Belum ada operasi tulis/ubah yang dilakukan di Mode Virtual.
                    </div>
                  ) : (
                    mutationLogs.map((log) => (
                      <div key={log.id} className="bg-slate-800 border border-slate-700 rounded-lg p-3 space-y-1.5">
                        <div className="flex items-center justify-between text-slate-400 text-[11px]">
                          <div className="flex items-center gap-2">
                            <span
                              className={`px-1.5 py-0.5 rounded font-bold uppercase text-[10px] ${
                                log.operation === 'CREATE' || log.type === 'CREATE'
                                  ? 'bg-emerald-950 text-emerald-400 border border-emerald-800'
                                  : log.operation === 'UPDATE' || log.type === 'UPDATE'
                                    ? 'bg-amber-950 text-amber-400 border border-amber-800'
                                    : log.operation === 'DELETE' || log.type === 'DELETE'
                                      ? 'bg-rose-950 text-rose-400 border border-rose-800'
                                      : 'bg-purple-950 text-purple-400 border border-purple-800'
                              }`}
                            >
                              {log.operation || log.type}
                            </span>
                            <span className="text-purple-300 font-semibold">{log.collection}</span>
                            {log.docId && <span className="text-slate-400">#{log.docId}</span>}
                          </div>
                          <span>{log.timestamp}</span>
                        </div>
                        {log.summary && <div className="text-slate-300 text-xs font-sans">{log.summary}</div>}
                        {(log.data || log.payload) && (
                          <pre className="bg-slate-950 p-2 rounded text-[11px] text-slate-300 overflow-x-auto border border-slate-800 max-h-40">
                            {JSON.stringify(log.data || log.payload, null, 2)}
                          </pre>
                        )}
                      </div>
                    ))
                  )}
                </div>
              )}

              {activeTab === 'network' && (
                <div className="space-y-3">
                  {networkLogs.length === 0 ? (
                    <div className="text-center py-12 text-slate-500">
                      Belum ada permintaan mutasi API / WhatsApp / Upload yang dicegat.
                    </div>
                  ) : (
                    networkLogs.map((req) => (
                      <div key={req.id} className="bg-slate-800 border border-slate-700 rounded-lg p-3 space-y-1.5">
                        <div className="flex items-center justify-between text-slate-400 text-[11px]">
                          <div className="flex items-center gap-2">
                            <span className="bg-blue-950 text-blue-400 border border-blue-800 px-1.5 py-0.5 rounded font-bold uppercase text-[10px]">
                              {req.method || req.service}
                            </span>
                            <span className="text-slate-200 font-semibold">{req.url || req.target}</span>
                            <span className="bg-emerald-900 text-emerald-300 px-1.5 rounded text-[10px]">SIMULATED</span>
                          </div>
                          <span>{req.timestamp}</span>
                        </div>
                        {req.message && <div className="text-slate-300 text-xs font-sans">{req.message}</div>}
                        {req.payload && (
                          <pre className="bg-slate-950 p-2 rounded text-[11px] text-slate-300 overflow-x-auto border border-slate-800 max-h-40">
                            {JSON.stringify(req.payload, null, 2)}
                          </pre>
                        )}
                      </div>
                    ))
                  )}
                </div>
              )}

              {activeTab === 'manage' && (
                <div className="space-y-5 text-slate-300 font-sans text-sm">
                  <div className="bg-emerald-950/40 border border-emerald-800/60 p-4 rounded-lg space-y-2">
                    <h4 className="font-bold text-emerald-300 flex items-center gap-2">
                      <CloudDownload className="w-4 h-4 text-emerald-400" />
                      Sync Ulang dari Database Live MySQL (Auto-Discovery)
                    </h4>
                    <p className="text-xs text-emerald-200/80">
                      Mengambil ulang snapshot terbaru seluruh koleksi sekolah Anda secara dinamis dari MySQL (read-only) ke memori lokal browser.
                    </p>
                    <button
                      type="button"
                      onClick={handleSyncLive}
                      disabled={isVirtualLoading}
                      className="mt-2 bg-emerald-700 hover:bg-emerald-600 disabled:opacity-50 text-white font-medium px-3 py-1.5 rounded text-xs transition-colors"
                    >
                      Sync Sekarang
                    </button>
                  </div>

                  <div className="bg-slate-800 border border-slate-700 p-4 rounded-lg space-y-2">
                    <h4 className="font-bold text-white flex items-center gap-2">
                      <Download className="w-4 h-4 text-purple-400" />
                      Export Skenario Sandbox (.json)
                    </h4>
                    <p className="text-xs text-slate-400">
                      Unduh seluruh data uji coba &amp; log mutasi saat ini untuk disimpan atau dibagikan.
                    </p>
                    <button
                      type="button"
                      onClick={handleExport}
                      className="mt-2 bg-purple-600 hover:bg-purple-500 text-white font-medium px-3 py-1.5 rounded text-xs transition-colors"
                    >
                      Download Snapshot (.json)
                    </button>
                  </div>

                  <div className="bg-slate-800 border border-slate-700 p-4 rounded-lg space-y-2">
                    <h4 className="font-bold text-white flex items-center gap-2">
                      <Upload className="w-4 h-4 text-purple-400" />
                      Impor Skenario Sandbox
                    </h4>
                    <textarea
                      rows={3}
                      value={importText}
                      onChange={(e) => setImportText(e.target.value)}
                      placeholder="Tempel isi file JSON skenario sandbox di sini..."
                      className="w-full bg-slate-950 border border-slate-800 rounded p-2 text-xs font-mono text-slate-200 focus:outline-none focus:border-purple-500"
                    />
                    <button
                      type="button"
                      onClick={handleImport}
                      disabled={!importText.trim()}
                      className="mt-1 bg-purple-600 hover:bg-purple-500 disabled:opacity-50 text-white font-medium px-3 py-1.5 rounded text-xs transition-colors"
                    >
                      Terapkan Skenario
                    </button>
                  </div>

                  <div className="bg-rose-950/40 border border-rose-800/60 p-4 rounded-lg space-y-2">
                    <h4 className="font-bold text-rose-300 flex items-center gap-2">
                      <RotateCcw className="w-4 h-4 text-rose-400" />
                      Reset Sandbox ke Kondisi Bersih Live
                    </h4>
                    <p className="text-xs text-rose-200/80">
                      Hapus seluruh perubahan uji coba di browser &amp; muat ulang kloning bersih terbaru dari MySQL Live.
                    </p>
                    <button
                      type="button"
                      onClick={handleReset}
                      disabled={isVirtualLoading}
                      className="mt-2 bg-rose-700 hover:bg-rose-600 disabled:opacity-50 text-white font-medium px-3 py-1.5 rounded text-xs transition-colors"
                    >
                      Reset Sandbox
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Footer */}
            <div className="bg-gray-100 px-6 py-3 border-t border-gray-200 flex justify-end">
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="bg-gray-200 hover:bg-gray-300 text-gray-800 font-medium px-4 py-1.5 rounded-lg text-xs transition-colors"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
