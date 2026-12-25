import React, { useState, useEffect } from 'react';
import { collection, query, where, getDocs, doc, getDoc } from 'firebase/firestore';
import { db } from '../../../lib/firebase';
import { virtualDatabase } from '../../../foundation/sandbox/VirtualDatabase';
import { admissionWaveService } from '../../../domains/admission/services/AdmissionWaveService';
import { admissionSelectionService } from '../../../domains/admission/services/AdmissionSelectionService';
import { ppdbSettingsService } from '../../../domains/admission/services/PpdbSettingsService';
import {
  computeNextPpdbAcademicYear,
  syncWaveNameAcademicYear,
  resolveEffectivePpdbWaveDisplay,
  collectAdmissionStaffWaRecipients,
  type AdmissionStaffWaRecipient,
} from '../../../domains/admission/ppdbUtils';
import { AdmissionWave, WaveStatus } from '../../../domains/admission/entities/AdmissionWave';
import { useAuth } from '../../../contexts/AuthContext';
import { useTenant } from '../../../foundation/tenant/TenantContext';
import { usePeriod } from '../../../contexts/PeriodContext';
import { Settings, Play, CheckCircle2, Plus, MessageCircle, Ticket, CalendarClock, Save, Users, AlertTriangle, Phone } from 'lucide-react';

export default function SelectionConfigTab() {
  const { user } = useAuth();
  const { activeTenant } = useTenant();
  const { activeYear } = usePeriod();
  const nextPpdbAcademicYear = computeNextPpdbAcademicYear(activeYear?.name);

  const [waves, setWaves] = useState<AdmissionWave[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedWaveId, setSelectedWaveId] = useState('');
  const [waveName, setWaveName] = useState('');
  const [waveAcademicYear, setWaveAcademicYear] = useState(nextPpdbAcademicYear);
  const [quota, setQuota] = useState('');
  const [method, setMethod] = useState<'MANUAL' | 'RULE_BASED'>('MANUAL');
  const [running, setRunning] = useState(false);
  const [message, setMessage] = useState('');

  // Tenant-level PPDB WA & Benefit Voucher settings
  const [committeeWaPhone, setCommitteeWaPhone] = useState('');
  const [committeeName, setCommitteeName] = useState('');
  const [defaultVoucherTitle, setDefaultVoucherTitle] = useState('');
  const [defaultAcceptanceMessage, setDefaultAcceptanceMessage] = useState('');
  const [defaultVoucherValidityDays, setDefaultVoucherValidityDays] = useState('');
  const [savingSettings, setSavingSettings] = useState(false);
  const [settingsMessage, setSettingsMessage] = useState('');
  const [staffRecipients, setStaffRecipients] = useState<AdmissionStaffWaRecipient[]>([]);
  const [loadingStaff, setLoadingStaff] = useState(false);

  useEffect(() => {
    let cancelled = false;
    if (activeTenant?.id) {
      fetchWaves();
      fetchPpdbSettings();
      fetchAdmissionStaff(() => cancelled);
    }
    return () => {
      cancelled = true;
    };
  }, [activeTenant?.id]);

  const fetchAdmissionStaff = async (isCancelled: () => boolean = () => false) => {
    if (!activeTenant?.id) return;
    setLoadingStaff(true);
    try {
      const targetTenantLower = activeTenant.id.trim().toLowerCase();
      let usersList: Array<Record<string, any>> = [];
      let membershipsList: Array<Record<string, any>> = [];

      if (virtualDatabase.isActive()) {
        usersList = await virtualDatabase.getDocs('users');
        membershipsList = await virtualDatabase.getDocs(
          'tenant_memberships',
          (m: any) => String(m?.tenantId || '').trim().toLowerCase() === targetTenantLower
        );
      } else {
        const [usersSnap, memSnap] = await Promise.all([
          getDocs(query(collection(db, 'users'), where('tenantId', '==', activeTenant.id))).catch(() => null),
          getDocs(query(collection(db, 'tenant_memberships'), where('tenantId', '==', activeTenant.id))).catch(() => null),
        ]);
        const loadedUserIds = new Set<string>();
        if (usersSnap) {
          usersSnap.docs.forEach((d) => {
            const data = d.data() as Record<string, any>;
            const uid = String(data.uid || d.id);
            loadedUserIds.add(d.id);
            loadedUserIds.add(uid);
            usersList.push({ ...data, uid });
          });
        }
        const extraUserIds = new Set<string>();
        if (memSnap) {
          memSnap.docs.forEach((d) => {
            const m = d.data() as Record<string, any>;
            membershipsList.push(m);
            const mRoles = [m.role, ...(Array.isArray(m.roles) ? m.roles : [])].map((r) => String(r || '').trim());
            if (
              String(m.status || '').trim().toUpperCase() === 'ACTIVE' &&
              mRoles.includes('admission_staff') &&
              m.userId &&
              !loadedUserIds.has(String(m.userId))
            ) {
              extraUserIds.add(String(m.userId));
            }
          });
        }
        if (extraUserIds.size > 0) {
          const extraSnaps = await Promise.all(
            Array.from(extraUserIds)
              .slice(0, 50)
              .map((uid) => getDoc(doc(db, 'users', uid)).catch(() => null))
          );
          extraSnaps.forEach((snap) => {
            if (snap && snap.exists()) {
              const data = snap.data() as Record<string, any>;
              usersList.push({ ...data, uid: String(data.uid || snap.id) });
            }
          });
        }
      }

      if (isCancelled()) return;
      const resolved = collectAdmissionStaffWaRecipients({
        targetTenantId: activeTenant.id,
        users: usersList,
        memberships: membershipsList,
      });
      setStaffRecipients(resolved);
    } catch {
      if (!isCancelled()) setStaffRecipients([]);
    } finally {
      if (!isCancelled()) setLoadingStaff(false);
    }
  };

  const fetchPpdbSettings = async () => {
    if (!activeTenant?.id) return;
    const res = await ppdbSettingsService.getByTenant(activeTenant.id);
    if (res.isSuccess && res.getValue()) {
      const s = res.getValue()!;
      setCommitteeWaPhone(s.committeeWaPhone || '');
      setCommitteeName(s.committeeName || '');
      setDefaultVoucherTitle(s.defaultVoucherTitle || '');
      setDefaultAcceptanceMessage(s.defaultAcceptanceMessage || '');
      setDefaultVoucherValidityDays(
        s.defaultVoucherValidityDays ? String(s.defaultVoucherValidityDays) : ''
      );
    }
  };

  const fetchWaves = async () => {
    if (!activeTenant?.id) return;
    setLoading(true);
    const res = await admissionWaveService.getAllByTenantResult(activeTenant.id);
    if (res.isSuccess) {
      const list = res.getValue()!;
      setWaves(list);
      if (list.length > 0) {
        const w = list.find((item) => item.id === selectedWaveId) || list[0];
        setSelectedWaveId(w.id!);
        setWaveName(w.name || '');
        setWaveAcademicYear(w.academicYear || nextPpdbAcademicYear);
        setQuota(w.quota.toString());
        setMethod(w.selectionConfig?.method || 'MANUAL');
      }
    }
    setLoading(false);
  };

  const handleCreateDefaultWave = async () => {
    if (!activeTenant?.id) return;
    const now = Date.now();
    const res = await admissionWaveService.createResult({
      tenantId: activeTenant.id,
      name: `Gelombang 1 PPDB ${nextPpdbAcademicYear}`,
      academicYear: nextPpdbAcademicYear,
      startDate: now,
      endDate: now + 90 * 24 * 60 * 60 * 1000,
      quota: 150,
      paths: ['Reguler', 'Prestasi', 'Afirmasi'],
      status: WaveStatus.OPEN,
      selectionConfig: { method: 'MANUAL' },
      createdAt: now,
      updatedAt: now,
    });
    if (res.isSuccess) {
      setMessage(`Gelombang PPDB baru untuk TA ${nextPpdbAcademicYear} berhasil dibuat dan dibuka.`);
      fetchWaves();
    }
  };

  const handleWaveChange = (id: string) => {
    setSelectedWaveId(id);
    const w = waves.find(w => w.id === id);
    if (w) {
      setWaveName(w.name || '');
      setWaveAcademicYear(w.academicYear || nextPpdbAcademicYear);
      setQuota(w.quota.toString());
      setMethod(w.selectionConfig?.method || 'MANUAL');
    }
  };

  const handleSyncWaveToNextAcademicYear = async () => {
    if (!selectedWaveId) return;
    const updatedName = syncWaveNameAcademicYear(waveName, nextPpdbAcademicYear);
    setWaveName(updatedName);
    setWaveAcademicYear(nextPpdbAcademicYear);
    const res = await admissionWaveService.updateResult(selectedWaveId, {
      name: updatedName,
      academicYear: nextPpdbAcademicYear,
    });
    if (res.isSuccess) {
      setMessage(`Nama & tahun ajaran gelombang disesuaikan otomatis ke ${nextPpdbAcademicYear}.`);
      setTimeout(() => setMessage(''), 4000);
      fetchWaves();
    }
  };

  const handleSaveConfig = async () => {
    if (!selectedWaveId) return;
    const resolved = resolveEffectivePpdbWaveDisplay({
      waveName,
      waveAcademicYear: waveAcademicYear.trim() || nextPpdbAcademicYear,
      activeAcademicYear: activeYear?.name,
    });
    setWaveName(resolved.effectiveWaveName);
    setWaveAcademicYear(resolved.effectiveAcademicYear);
    const res = await admissionWaveService.updateResult(selectedWaveId, {
      name: resolved.effectiveWaveName,
      academicYear: resolved.effectiveAcademicYear,
      quota: parseInt(quota) || 0,
      selectionConfig: {
        method,
      }
    });
    if (res.isSuccess) {
       setMessage('Konfigurasi gelombang berhasil disimpan.');
       setTimeout(() => setMessage(''), 3000);
       fetchWaves();
    }
  };

  const handleSavePpdbSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTenant?.id) return;
    setSavingSettings(true);
    setSettingsMessage('');
    const parsedDays = parseInt(defaultVoucherValidityDays, 10);
    const res = await ppdbSettingsService.saveForTenant(
      activeTenant.id,
      {
        committeeWaPhone,
        committeeName,
        defaultVoucherTitle,
        defaultAcceptanceMessage,
        defaultVoucherValidityDays: Number.isFinite(parsedDays) && parsedDays > 0 ? parsedDays : null,
      },
      user?.uid
    );
    setSavingSettings(false);
    if (res.isSuccess) {
      setSettingsMessage('Pengaturan WA Panitia & template kupon diterima berhasil disimpan.');
      setTimeout(() => setSettingsMessage(''), 4000);
    } else if (res.isFailure) {
      setSettingsMessage(`Gagal menyimpan: ${res.getError()}`);
    }
  };

  const handleRunSelection = async () => {
    if (!user) return;
    if (method !== 'RULE_BASED') {
       setMessage('Metode seleksi saat ini MANUAL. Anda dapat memilih pendaftar secara manual melalui tab Daftar Calon Siswa.');
       return;
    }
    setRunning(true);
    setMessage('');
    const res = await admissionSelectionService.runRuleBasedSelection(selectedWaveId, user.uid);
    setRunning(false);
    if (res.isFailure) {
       setMessage('Gagal: ' + res.getError());
    } else {
       setMessage('Seleksi otomatis berhasil dijalankan!');
    }
  };

  if (loading) return <div className="p-6">Memuat konfigurasi...</div>;

  return (
    <div className="space-y-6 max-w-4xl">
      {/* Card 1: Pengaturan WA Panitia PPDB & Template Kupon Diterima */}
      <form
        onSubmit={handleSavePpdbSettings}
        className="bg-white p-6 rounded-xl shadow-sm border border-gray-100 space-y-5"
      >
        <div className="flex items-center justify-between border-b border-gray-100 pb-4">
          <div className="flex items-center gap-2.5">
            <MessageCircle className="w-5 h-5 text-emerald-600" />
            <div>
              <h3 className="text-base font-bold text-gray-900">
                WhatsApp Panitia PPDB &amp; Kupon Manfaat Diterima
              </h3>
              <p className="text-xs text-gray-500">
                Notifikasi pendaftar baru &amp; revisi berkas otomatis dikirim ke semua Panitia PPDB aktif dari menu Kelola Peran. Template kupon bersifat opsional dan dapat diubah per siswa saat meluluskan.
              </p>
            </div>
          </div>
        </div>

        {/* Auto-resolved Panitia PPDB from Kelola Peran */}
        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Users className="w-4 h-4 text-emerald-700" />
              <span className="text-sm font-semibold text-gray-900">
                Panitia PPDB Aktif (Otomatis dari Kelola Peran)
              </span>
            </div>
            {!loadingStaff && (
              <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
                {staffRecipients.filter((r) => r.hasValidWa).length} siap WA / {staffRecipients.length} panitia
              </span>
            )}
          </div>

          {loadingStaff ? (
            <p className="text-xs text-gray-500">Memuat daftar Panitia PPDB...</p>
          ) : staffRecipients.length === 0 ? (
            <div className="flex items-start gap-2 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-3">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
              <span>
                Belum ada guru/pegawai yang diberi peran <strong>Panitia PPDB</strong> di menu <em>Kelola Peran</em>. Notifikasi WA saat ini hanya mengandalkan Nomor Hotline Tambahan di bawah (jika diisi).
              </span>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {staffRecipients.map((staff) => (
                <div
                  key={staff.uid}
                  className="flex items-center justify-between gap-2 bg-white border border-gray-200 rounded-lg px-3 py-2 text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-semibold text-gray-900 truncate">{staff.name}</p>
                    {staff.email && <p className="text-[11px] text-gray-500 truncate">{staff.email}</p>}
                  </div>
                  {staff.hasValidWa ? (
                    <span className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 font-medium shrink-0">
                      <Phone className="w-3 h-3" />
                      {staff.waNumber}
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-amber-50 text-amber-700 border border-amber-200 font-medium shrink-0">
                      <AlertTriangle className="w-3 h-3" />
                      Belum isi No. WA
                    </span>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        {settingsMessage && (
          <div className="p-3.5 bg-emerald-50 text-emerald-800 border border-emerald-200 rounded-lg text-sm flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{settingsMessage}</span>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1.5">
              Nomor WA Hotline Tambahan (Opsional)
            </label>
            <input
              type="tel"
              value={committeeWaPhone}
              onChange={(e) => setCommitteeWaPhone(e.target.value)}
              placeholder="Contoh: 081234567890 (kosongkan jika cukup WA Panitia di atas)"
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
            />
            <p className="text-[11px] text-gray-500 mt-1">
              Notifikasi pendaftar baru &amp; revisi otomatis terkirim ke semua Panitia PPDB di atas. Jika kolom ini dikosongkan, tombol WA pada bukti pendaftaran siswa otomatis mengarah ke Panitia PPDB pertama yang memiliki nomor WA aktif.
            </p>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1.5">
              Nama / Label Hotline (Opsional)
            </label>
            <input
              type="text"
              value={committeeName}
              onChange={(e) => setCommitteeName(e.target.value)}
              placeholder="Contoh: Sekretariat PPDB / Hotline TU"
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
            />
          </div>
        </div>

        <div className="pt-2 border-t border-gray-100 space-y-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-gray-800">
            <Ticket className="w-4 h-4 text-indigo-600" />
            <span>Template Pesan Khusus &amp; Kupon Diterima (Opsional — 1 Kupon/Siswa)</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="md:col-span-2">
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Judul Kupon Manfaat Default
              </label>
              <input
                type="text"
                value={defaultVoucherTitle}
                onChange={(e) => setDefaultVoucherTitle(e.target.value)}
                placeholder="Contoh: Gratis 1 Stel Seragam Sekolah"
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Masa Berlaku (Hari)
              </label>
              <input
                type="number"
                min={1}
                max={365}
                value={defaultVoucherValidityDays}
                onChange={(e) => setDefaultVoucherValidityDays(e.target.value)}
                placeholder="Contoh: 14"
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-gray-700 mb-1">
              Pesan Khusus Diterima Default
            </label>
            <textarea
              rows={3}
              value={defaultAcceptanceMessage}
              onChange={(e) => setDefaultAcceptanceMessage(e.target.value)}
              placeholder="Contoh: Selamat! Anda berhak mendapatkan GRATIS 1 Stel Seragam. Tunjukkan kupon digital ini ke ruang TU saat daftar ulang."
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500"
            />
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={savingSettings}
            className="inline-flex items-center gap-2 px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-sm font-semibold disabled:opacity-50 transition-colors cursor-pointer"
          >
            <Save className="w-4 h-4" />
            <span>{savingSettings ? 'Menyimpan...' : 'Simpan Pengaturan WA & Kupon'}</span>
          </button>
        </div>
      </form>

      {/* Card 2: Konfigurasi Gelombang & Tahun Ajaran PPDB Berikutnya */}
      <div className="bg-white p-6 rounded-xl shadow-sm border border-gray-100">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
          <div className="flex items-center space-x-2">
            <Settings className="w-6 h-6 text-gray-700" />
            <div>
              <h3 className="text-lg font-bold text-gray-900">Konfigurasi Gelombang &amp; Seleksi</h3>
              <p className="text-xs text-gray-500">
                Tahun Ajaran tujuan PPDB otomatis: <strong className="text-indigo-700">{nextPpdbAcademicYear}</strong>
                {activeYear?.name ? ` (mengikuti TA berjalan ${activeYear.name})` : ''}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleCreateDefaultWave}
            className="px-3.5 py-2 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" /> Tambah Gelombang TA {nextPpdbAcademicYear}
          </button>
        </div>

        {message && (
          <div className="mb-6 p-4 bg-blue-50 text-blue-700 rounded-lg flex items-center text-sm">
            <CheckCircle2 className="w-5 h-5 mr-2 shrink-0" />
            <span>{message}</span>
          </div>
        )}

        {waves.length > 0 && (
          <div className="space-y-5">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">Pilih Gelombang</label>
              <select
                value={selectedWaveId}
                onChange={e => handleWaveChange(e.target.value)}
                className="w-full md:w-2/3 border border-gray-300 rounded-lg p-2.5 text-sm outline-none focus:border-blue-500"
              >
                {waves.map(w => (
                  <option key={w.id} value={w.id}>{w.name} ({w.academicYear})</option>
                ))}
              </select>
            </div>

            {(() => {
              const previewCheck = resolveEffectivePpdbWaveDisplay({
                waveName,
                waveAcademicYear,
                activeAcademicYear: activeYear?.name,
              });
              if (!previewCheck.wasAdjusted) return null;
              return (
              <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-xs text-amber-900">
                  <CalendarClock className="w-4 h-4 text-amber-600 shrink-0" />
                  <span>
                    Nama/tahun ajaran gelombang masih memuat tahun lama (<strong>{waveName || waveAcademicYear}</strong>), sedangkan PPDB periode ini seharusnya untuk TA berikutnya <strong>{previewCheck.effectiveAcademicYear}</strong>.
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleSyncWaveToNextAcademicYear}
                  className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold shrink-0 cursor-pointer"
                >
                  Sesuaikan ke {nextPpdbAcademicYear}
                </button>
              </div>
              );
            })()}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1.5">Nama Gelombang</label>
                <input
                  type="text"
                  value={waveName}
                  onChange={e => setWaveName(e.target.value)}
                  className="w-full border border-gray-300 rounded-lg p-2.5 text-sm outline-none focus:border-blue-500"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1.5">Tahun Ajaran Tujuan</label>
                <input
                  type="text"
                  value={waveAcademicYear}
                  onChange={e => {
                    const nextVal = e.target.value;
                    setWaveAcademicYear(nextVal);
                    if (/^\d{4}\/\d{4}$/.test(nextVal.trim())) {
                      setWaveName((prev) => syncWaveNameAcademicYear(prev, nextVal.trim()));
                    }
                  }}
                  placeholder={nextPpdbAcademicYear}
                  className="w-full border border-gray-300 rounded-lg p-2.5 text-sm outline-none focus:border-blue-500"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1.5">Kuota Penerimaan</label>
                <input
                  type="number"
                  value={quota}
                  onChange={e => setQuota(e.target.value)}
                  className="w-full border border-gray-300 rounded-lg p-2.5 text-sm outline-none focus:border-blue-500"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1.5">Metode Seleksi</label>
                <select
                  value={method}
                  onChange={e => setMethod(e.target.value as any)}
                  className="w-full border border-gray-300 rounded-lg p-2.5 text-sm outline-none focus:border-blue-500"
                >
                  <option value="MANUAL">Manual (Satu per satu)</option>
                  <option value="RULE_BASED">Rule-Based (Otomatis berdasarkan kriteria)</option>
                </select>
              </div>
            </div>

            <div className="pt-2 flex justify-start space-x-4">
              <button
                type="button"
                onClick={handleSaveConfig}
                className="px-6 py-2 bg-gray-800 text-white rounded-lg text-sm font-medium hover:bg-gray-900 transition-colors cursor-pointer"
              >
                Simpan Konfigurasi Gelombang
              </button>
            </div>
          </div>
        )}

        <div className="mt-10 pt-6 border-t border-gray-200">
          <h3 className="text-base font-bold text-gray-900 mb-1.5">Jalankan Proses Seleksi</h3>
          <p className="text-xs text-gray-500 mb-4">Proses ini akan menyeleksi semua pendaftar berstatus VERIFIED pada gelombang ini sesuai dengan metode seleksi yang dipilih.</p>

          <button
            type="button"
            onClick={handleRunSelection}
            disabled={running || !selectedWaveId}
            className="px-5 py-2.5 bg-blue-600 text-white rounded-lg text-sm font-medium hover:bg-blue-700 transition-colors flex items-center disabled:opacity-50 cursor-pointer"
          >
            <Play className="w-4 h-4 mr-2" />
            {running ? 'Memproses...' : 'Mulai Seleksi Otomatis'}
          </button>
        </div>
      </div>
    </div>
  );
}
