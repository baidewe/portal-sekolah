import React, { createContext, useContext, useState, useEffect, ReactNode, useCallback } from 'react';
import {
  virtualDatabase,
  VirtualMutationLog,
  MockNetworkLog,
  VirtualSnapshotMeta,
} from '../foundation/sandbox/VirtualDatabase';

interface VirtualContextType {
  isVirtualMode: boolean;
  toggleVirtualMode: (status: boolean, tenantId?: string) => Promise<void>;
  resetVirtualSandbox: () => Promise<void>;
  resetVirtualDatabase: () => Promise<void>;
  syncFromLiveDatabase: (tenantId?: string) => Promise<void>;
  exportVirtualScenario: () => void;
  exportSandbox: () => Promise<string>;
  importVirtualScenario: (jsonStr: string) => Promise<void>;
  importSandbox: (jsonStr: string) => Promise<void>;
  clearMutationLogs: () => void;
  clearNetworkLogs: () => void;
  isVirtualLoading: boolean;
  loadingProgress: string;
  isQuotaExceeded: boolean;
  quotaErrorMessage: string;
  snapshotMeta: VirtualSnapshotMeta | null;
  mutationLogs: VirtualMutationLog[];
  networkLogs: MockNetworkLog[];
  sandboxedTables: Record<string, Record<string, any>>;
  impersonatedUid: string | null;
  impersonatedUser: any | null;
  setImpersonatedAccount: (uid: string | null) => Promise<void>;
  vMaster: any;
  setVMaster: (data: any) => void;
  vUsers: any[];
  setVUsers: (data: any[]) => void;
  vSchedules: any[];
  setVSchedules: (data: any[]) => void;
}

const VirtualModeContext = createContext<VirtualContextType | null>(null);

function resolvePrimaryCurriculumDoc(tables: Record<string, Record<string, any>>): { docId: string; data: any } | null {
  const currTable = tables['curriculum_data'];
  if (!currTable) return null;
  const yearsTable = tables['academic_years'] || {};
  const activeYear = Object.values(yearsTable).find((y: any) => y?.isActive || y?.status === 'active');
  if (activeYear?.id && currTable[activeYear.id]) {
    return { docId: activeYear.id, data: currTable[activeYear.id] };
  }
  const nonCalendarEntry = Object.entries(currTable).find(([id]) => !id.startsWith('academic_calendar'));
  if (nonCalendarEntry) {
    return { docId: nonCalendarEntry[0], data: nonCalendarEntry[1] };
  }
  if (currTable['master']) {
    return { docId: 'master', data: currTable['master'] };
  }
  return null;
}

export const VirtualModeProvider = ({ children }: { children: ReactNode }) => {
  const [isVirtualMode, setIsVirtualMode] = useState(false);
  const [isVirtualLoading, setIsVirtualLoading] = useState(false);
  const [loadingProgress, setLoadingProgress] = useState('');
  const [isQuotaExceeded, setIsQuotaExceeded] = useState(false);
  const [quotaErrorMessage, setQuotaErrorMessage] = useState('');
  const [snapshotMeta, setSnapshotMeta] = useState<VirtualSnapshotMeta | null>(null);
  const [mutationLogs, setMutationLogs] = useState<VirtualMutationLog[]>([]);
  const [networkLogs, setNetworkLogs] = useState<MockNetworkLog[]>([]);
  const [sandboxedTables, setSandboxedTables] = useState<Record<string, Record<string, any>>>({});
  const [impersonatedUid, setImpersonatedUidState] = useState<string | null>(null);
  const [impersonatedUser, setImpersonatedUserState] = useState<any | null>(null);

  // Backward-compatible state mirrors for existing components
  const [vMasterDocId, setVMasterDocId] = useState<string>('master');
  const [vMaster, setVMasterState] = useState<any>(null);
  const [vUsers, setVUsersState] = useState<any[]>([]);
  const [vSchedules, setVSchedulesState] = useState<any[]>([]);

  const refreshStateFromEngine = useCallback(() => {
    const active = virtualDatabase.isActive();
    setIsVirtualMode(active);
    setIsQuotaExceeded(virtualDatabase.isQuotaExceeded());
    setQuotaErrorMessage(virtualDatabase.getQuotaErrorMessage());
    setSnapshotMeta(virtualDatabase.getSnapshotMeta());

    if (active) {
      const tables = virtualDatabase.getTables();
      setSandboxedTables({ ...tables });
      setMutationLogs(virtualDatabase.getMutationLogs());
      setNetworkLogs(virtualDatabase.getNetworkLogs());

      const primaryCurr = resolvePrimaryCurriculumDoc(tables);
      if (primaryCurr) {
        setVMasterDocId(primaryCurr.docId);
        setVMasterState(primaryCurr.data);
      }
      if (tables['users']) {
        setVUsersState(Object.entries(tables['users']).map(([docId, u]) => ({ ...u, uid: u?.uid || docId })));
      }
      if (tables['schedules']) {
        setVSchedulesState(Object.values(tables['schedules']));
      }
      setImpersonatedUidState(virtualDatabase.getImpersonatedUid());
      setImpersonatedUserState(virtualDatabase.getImpersonatedUser());
    } else {
      setSandboxedTables({});
      setMutationLogs([]);
      setNetworkLogs([]);
      setVMasterState(null);
      setVUsersState([]);
      setVSchedulesState([]);
      setImpersonatedUidState(null);
      setImpersonatedUserState(null);
    }
  }, []);

  useEffect(() => {
    const initEngine = async () => {
      setIsVirtualLoading(true);
      setLoadingProgress('Memeriksa status Mode Virtual...');
      try {
        await virtualDatabase.init();
        refreshStateFromEngine();
      } catch (e) {
        console.error('Error initializing virtual database:', e);
      } finally {
        setIsVirtualLoading(false);
        setLoadingProgress('');
      }
    };
    initEngine();

    const unsubscribe = virtualDatabase.subscribe(() => {
      refreshStateFromEngine();
    });

    return () => {
      unsubscribe();
    };
  }, [refreshStateFromEngine]);

  const toggleVirtualMode = async (status: boolean, tenantId?: string) => {
    setIsVirtualLoading(true);
    try {
      if (status) {
        setLoadingProgress('Mengkloning data & setup Live sekolah ke memori browser...');
        await virtualDatabase.enable((msg) => setLoadingProgress(msg), tenantId);
        refreshStateFromEngine();
      } else {
        setLoadingProgress('Menonaktifkan Mode Virtual & kembali ke database Live...');
        await virtualDatabase.disable();
        refreshStateFromEngine();
      }
    } catch (e: any) {
      console.error('Error toggling virtual mode:', e);
    } finally {
      setIsVirtualLoading(false);
      setLoadingProgress('');
    }
  };

  const resetVirtualSandbox = async () => {
    setIsVirtualLoading(true);
    setLoadingProgress('Mereset Sandbox ke Snapshot Live Terbaru...');
    try {
      await virtualDatabase.reset((msg) => setLoadingProgress(msg));
      refreshStateFromEngine();
    } catch (e: any) {
      console.error('Error resetting sandbox:', e);
    } finally {
      setIsVirtualLoading(false);
      setLoadingProgress('');
    }
  };

  const syncFromLiveDatabase = async (tenantId?: string) => {
    setIsVirtualLoading(true);
    setLoadingProgress('Menyinkronkan Sandbox dengan Data Live MySQL...');
    try {
      await virtualDatabase.syncFromLiveData((msg) => setLoadingProgress(msg), tenantId);
      refreshStateFromEngine();
    } catch (e: any) {
      console.error('Error syncing sandbox from live database:', e);
    } finally {
      setIsVirtualLoading(false);
      setLoadingProgress('');
    }
  };

  const exportVirtualScenario = () => {
    try {
      const json = virtualDatabase.exportScenario();
      const slug = (virtualDatabase.getSnapshotMeta()?.tenantId || 'school')
        .toLowerCase()
        .replace(/[^a-z0-9\-]+/g, '-');
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${slug}-sandbox-scenario-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (e: any) {
      console.error('Gagal mengekspor skenario:', e);
    }
  };

  const exportSandbox = async (): Promise<string> => {
    return virtualDatabase.exportScenario();
  };

  const importVirtualScenario = async (jsonStr: string) => {
    setIsVirtualLoading(true);
    setLoadingProgress('Mengimpor skenario simulasi...');
    try {
      await virtualDatabase.importScenario(jsonStr);
      refreshStateFromEngine();
    } catch (e: any) {
      console.error('Import error:', e);
      throw e;
    } finally {
      setIsVirtualLoading(false);
      setLoadingProgress('');
    }
  };

  const clearMutationLogs = () => {
    virtualDatabase.clearMutationLogs();
    refreshStateFromEngine();
  };

  const clearNetworkLogs = () => {
    virtualDatabase.clearNetworkLogs();
    refreshStateFromEngine();
  };

  const setImpersonatedAccount = async (uid: string | null) => {
    await virtualDatabase.setImpersonatedUid(uid);
    refreshStateFromEngine();
  };

  const setVMaster = (data: any) => {
    setVMasterState(data);
    if (virtualDatabase.isActive()) {
      virtualDatabase.setDoc('curriculum_data', vMasterDocId || 'master', data, { merge: true });
    }
  };

  const setVUsers = (data: any[]) => {
    setVUsersState(data);
    if (virtualDatabase.isActive()) {
      data.forEach((u) => {
        const docId = u.uid || u.id;
        if (docId) {
          virtualDatabase.setDoc('users', docId, u, { merge: true });
        }
      });
    }
  };

  const setVSchedules = (data: any[]) => {
    setVSchedulesState(data);
    if (virtualDatabase.isActive()) {
      const ops = data
        .filter((s) => s?.id)
        .map((s) => ({
          type: 'set' as const,
          collectionPath: 'schedules',
          docId: String(s.id),
          data: s,
        }));
      if (ops.length > 0) {
        virtualDatabase.runBatch(ops);
      }
    }
  };

  return (
    <VirtualModeContext.Provider
      value={{
        isVirtualMode,
        toggleVirtualMode,
        resetVirtualSandbox,
        resetVirtualDatabase: resetVirtualSandbox,
        syncFromLiveDatabase,
        exportVirtualScenario,
        exportSandbox,
        importVirtualScenario,
        importSandbox: importVirtualScenario,
        clearMutationLogs,
        clearNetworkLogs,
        isVirtualLoading,
        loadingProgress,
        isQuotaExceeded,
        quotaErrorMessage,
        snapshotMeta,
        mutationLogs,
        networkLogs,
        sandboxedTables,
        impersonatedUid,
        impersonatedUser,
        setImpersonatedAccount,
        vMaster,
        setVMaster,
        vUsers,
        setVUsers,
        vSchedules,
        setVSchedules,
      }}
    >
      {children}
    </VirtualModeContext.Provider>
  );
};

export const useVirtualMode = () => {
  const context = useContext(VirtualModeContext);
  if (!context) throw new Error('Must be used within VirtualModeProvider');
  return context;
};
