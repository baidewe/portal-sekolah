import React, { useEffect, useState } from 'react';
import { ShieldCheck, KeyRound, Clock, AlertCircle } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useTenant } from '../../foundation/tenant/TenantContext';
import { useVirtualMode } from '../../contexts/VirtualModeContext';
import ExamManagementPanel from './ExamManagementPanel';
import type { CbtCapabilities } from '../../domains/cbt/cbtTypes';

export default function ExamCommitteeDashboard() {
  const { profile, cbtCapabilities, refreshCbtAccess } = useAuth();
  const { activeTenant } = useTenant();
  const { isVirtualMode } = useVirtualMode();
  const [localCaps, setLocalCaps] = useState<CbtCapabilities | null>(cbtCapabilities);
  const [loading, setLoading] = useState(!cbtCapabilities && !isVirtualMode);

  useEffect(() => {
    setLocalCaps(cbtCapabilities);
  }, [cbtCapabilities]);

  useEffect(() => {
    if (isVirtualMode) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    refreshCbtAccess(activeTenant?.id)
      .then((caps) => {
        if (!cancelled && caps) setLocalCaps(caps);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTenant?.id, isVirtualMode, profile?.uid]);

  const effectiveCaps = localCaps || cbtCapabilities;
  const isCommittee = Boolean(
    effectiveCaps?.canManageRoomsAndSchedules ||
      profile?.role === 'exam_committee' ||
      profile?.additionalRoles?.includes('exam_committee') ||
      profile?.role === 'super_admin' ||
      profile?.role === 'curriculum'
  );
  const isOperator = Boolean(!isCommittee && effectiveCaps?.canControlTokensAndStatus);
  const accessMode: 'full' | 'committee' | 'operator' = isCommittee
    ? 'committee'
    : isOperator
      ? 'operator'
      : 'operator';

  if (loading) {
    return (
      <div className="max-w-6xl mx-auto p-10 text-center text-sm text-gray-500 bg-white rounded-2xl border border-gray-200">
        Memuat hak akses Panitia &amp; Operator Ujian...
      </div>
    );
  }

  if (!isCommittee && !isOperator && !isVirtualMode) {
    return (
      <div className="max-w-xl mx-auto my-12 bg-white rounded-2xl border border-amber-200 p-8 text-center space-y-3 shadow-xs">
        <AlertCircle className="w-10 h-10 text-amber-500 mx-auto" />
        <h2 className="text-lg font-bold text-gray-900">Pelimpahan Wewenang Ujian Tidak Aktif</h2>
        <p className="text-sm text-gray-600">
          Masa berlaku penugasan Panitia / Operator CBT Anda telah berakhir atau telah dicabut oleh Waka Kurikulum.
          Hubungi Waka Kurikulum apabila Anda masih bertugas pada sesi ujian aktif.
        </p>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto space-y-5">
      <div className="bg-gradient-to-r from-indigo-700 via-blue-700 to-blue-800 rounded-2xl p-6 text-white shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider bg-white/15 px-2.5 py-1 rounded-full">
            {isCommittee ? <ShieldCheck className="w-3.5 h-3.5 text-emerald-300" /> : <KeyRound className="w-3.5 h-3.5 text-amber-300" />}
            <span>
              {isCommittee
                ? 'Pelimpahan Panitia Ujian (Akses Penuh Ujian)'
                : 'Pelimpahan Operator CBT (Token, Kartu & Proktor)'}
            </span>
          </div>
          <h2 className="text-2xl font-extrabold">Dashboard Panitia &amp; Operator Ujian (CBT)</h2>
          <p className="text-xs sm:text-sm text-blue-100">
            {isCommittee
              ? 'Kelola pemetaan ruang ujian, jadwal & pengawas, kontrol sesi & token CBT, serta cetak Kartu Peserta & Berita Acara.'
              : 'Operasional lapangan ujian: sinkronisasi & cetak Kartu Peserta, kontrol buka/tutup sesi CBT, dan pemutaran Token 6-karakter.'}
          </p>
        </div>

        {effectiveCaps?.delegationExpiresAt && (
          <div className="bg-white/15 border border-white/20 rounded-xl px-4 py-2.5 text-xs shrink-0">
            <div className="flex items-center gap-1.5 text-blue-100 font-semibold">
              <Clock className="w-3.5 h-3.5" />
              <span>Masa Tugas Aktif Hingga:</span>
            </div>
            <div className="font-bold text-white mt-0.5">
              {new Date(effectiveCaps.delegationExpiresAt).toLocaleDateString('id-ID', {
                weekday: 'long',
                day: 'numeric',
                month: 'long',
                year: 'numeric',
              })}
            </div>
          </div>
        )}
      </div>

      <ExamManagementPanel accessMode={accessMode} />
    </div>
  );
}
