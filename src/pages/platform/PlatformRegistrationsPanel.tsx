import React, { useState, useEffect, useMemo } from 'react';
import {
  UserCheck,
  MessageCircle,
  KeyRound,
  CheckCircle2,
  XCircle,
  RefreshCw,
  Search,
  Copy,
  Check,
  Phone,
  Save,
  X,
  ExternalLink,
  Clock,
  Handshake,
} from 'lucide-react';
import {
  DEFAULT_ADMIN_WA_DISPLAY,
  RegistrationStatus,
  SchoolRegistrationRequest,
  ServerSharingStatus,
  schoolRegistrationService,
} from '../../foundation/registration/SchoolRegistrationService';

const STATUS_BADGE: Record<RegistrationStatus, { label: string; cls: string }> = {
  PENDING: { label: 'Menunggu Verifikasi', cls: 'bg-amber-100 text-amber-800 border-amber-300' },
  CODE_SENT: { label: 'Kode Terkirim (WA)', cls: 'bg-blue-100 text-blue-800 border-blue-200' },
  ACTIVATED: { label: 'Aktif', cls: 'bg-emerald-100 text-emerald-800 border-emerald-200' },
  REJECTED: { label: 'Ditolak', cls: 'bg-red-100 text-red-800 border-red-200' },
};

const SHARING_OPTIONS: { value: ServerSharingStatus; label: string }[] = [
  { value: 'PENDING', label: 'Belum Dibahas' },
  { value: 'DISCUSSED', label: 'Sedang Komunikasi WA' },
  { value: 'CONTRIBUTED', label: 'Sudah Sharing Server' },
  { value: 'EXEMPT', label: 'Dibebaskan / Perintis' },
];

export default function PlatformRegistrationsPanel() {
  const [requests, setRequests] = useState<SchoolRegistrationRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [adminWa, setAdminWa] = useState(DEFAULT_ADMIN_WA_DISPLAY);
  const [savingWa, setSavingWa] = useState(false);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');

  const loadData = async () => {
    setLoading(true);
    const [reqRes, wa] = await Promise.all([
      schoolRegistrationService.getAllRegistrations(),
      schoolRegistrationService.getAdminWhatsApp(),
    ]);
    if (reqRes.isFailure) {
      setFeedback({ type: 'error', text: reqRes.getError() });
    } else {
      setRequests(reqRes.getValue());
    }
    setAdminWa(wa);
    setLoading(false);
  };

  useEffect(() => {
    loadData();
  }, []);

  const stats = useMemo(() => {
    return {
      pending: requests.filter((r) => r.status === 'PENDING').length,
      codeSent: requests.filter((r) => r.status === 'CODE_SENT').length,
      activated: requests.filter((r) => r.status === 'ACTIVATED').length,
      contributed: requests.filter((r) => r.serverSharingStatus === 'CONTRIBUTED').length,
    };
  }, [requests]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return requests.filter((r) => {
      if (statusFilter !== 'ALL' && r.status !== statusFilter) return false;
      if (!q) return true;
      return (
        r.schoolName.toLowerCase().includes(q) ||
        r.picName.toLowerCase().includes(q) ||
        r.picWa.toLowerCase().includes(q) ||
        r.email.toLowerCase().includes(q) ||
        r.tenantId.toLowerCase().includes(q) ||
        r.region.toLowerCase().includes(q)
      );
    });
  }, [requests, search, statusFilter]);

  const handleSaveAdminWa = async () => {
    setSavingWa(true);
    setFeedback(null);
    const res = await schoolRegistrationService.saveAdminWhatsApp(adminWa);
    if (res.isFailure) {
      setFeedback({ type: 'error', text: res.getError() });
    } else {
      setFeedback({ type: 'success', text: `Nomor WhatsApp Admin EduOS disimpan: ${adminWa}` });
    }
    setSavingWa(false);
  };

  const handleGenerateAndOpenWa = async (req: SchoolRegistrationRequest) => {
    setBusyId(req.id);
    setFeedback(null);
    const res = await schoolRegistrationService.generateActivationCode(req.id);
    if (res.isFailure) {
      setFeedback({ type: 'error', text: res.getError() });
    } else {
      const updated = res.getValue();
      setRequests((prev) => prev.map((r) => (r.id === req.id ? updated : r)));
      const waUrl = schoolRegistrationService.buildActivationWaLink(updated);
      setFeedback({
        type: 'success',
        text: `Kode aktivasi ${updated.activationCode} dibuat untuk ${updated.schoolName}. Membuka WhatsApp...`,
      });
      window.open(waUrl, '_blank', 'noopener,noreferrer');
    }
    setBusyId(null);
  };

  const handleDirectActivate = async (req: SchoolRegistrationRequest) => {
    if (
      !window.confirm(
        `Aktifkan langsung portal sekolah "${req.schoolName}" (/s/${req.tenantId}) sekarang tanpa menunggu sekolah memasukkan kode?`
      )
    ) {
      return;
    }
    setBusyId(req.id);
    setFeedback(null);
    const res = await schoolRegistrationService.activateDirectlyByAdmin(req.id);
    if (res.isFailure) {
      setFeedback({ type: 'error', text: res.getError() });
    } else {
      const info = res.getValue();
      setFeedback({
        type: 'success',
        text: `Sekolah "${info.schoolName}" aktif di ${info.websiteUrl} (login: ${info.loginUrl}).`,
      });
      await loadData();
    }
    setBusyId(null);
  };

  const handleReject = async (req: SchoolRegistrationRequest) => {
    if (!window.confirm(`Tolak pendaftaran "${req.schoolName}"?`)) return;
    setBusyId(req.id);
    const res = await schoolRegistrationService.updateRequestMeta(req.id, { status: 'REJECTED' });
    if (res.isFailure) {
      setFeedback({ type: 'error', text: res.getError() });
    } else {
      setRequests((prev) => prev.map((r) => (r.id === req.id ? { ...r, status: 'REJECTED' } : r)));
    }
    setBusyId(null);
  };

  const handleSharingStatusChange = async (req: SchoolRegistrationRequest, status: ServerSharingStatus) => {
    setBusyId(req.id);
    const res = await schoolRegistrationService.updateRequestMeta(req.id, { serverSharingStatus: status });
    if (res.isFailure) {
      setFeedback({ type: 'error', text: res.getError() });
    } else {
      setRequests((prev) => prev.map((r) => (r.id === req.id ? { ...r, serverSharingStatus: status } : r)));
    }
    setBusyId(null);
  };

  const handleCopyCode = (id: string, code: string) => {
    navigator.clipboard?.writeText(code);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-gray-900 flex items-center">
            <UserCheck className="w-6 h-6 mr-2 text-indigo-600" />
            Pendaftaran Sekolah & Aktivasi WhatsApp
          </h2>
          <p className="text-sm text-gray-500 mt-1">
            Verifikasi pendaftar sekolah baru, kirim Kode Aktivasi personal via WhatsApp, dan pantau koordinasi sharing beban server bersama.
          </p>
        </div>

        {/* Configurable Admin WA Number */}
        <div className="flex flex-wrap items-center gap-2 bg-white border border-gray-200 rounded-xl px-3.5 py-2 shadow-sm">
          <Phone className="w-4 h-4 text-emerald-600 flex-shrink-0" />
          <span className="text-xs font-semibold text-gray-600">WA Admin EduOS:</span>
          <input
            type="tel"
            value={adminWa}
            onChange={(e) => setAdminWa(e.target.value)}
            className="w-36 border border-gray-300 rounded-lg px-2.5 py-1 text-xs font-mono focus:outline-none focus:border-indigo-500"
          />
          <button
            type="button"
            disabled={savingWa}
            onClick={handleSaveAdminWa}
            className="px-2.5 py-1 text-xs font-semibold bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 inline-flex items-center gap-1 disabled:opacity-50"
          >
            <Save className="w-3.5 h-3.5" /> {savingWa ? '...' : 'Simpan'}
          </button>
        </div>
      </div>

      {/* Feedback */}
      {feedback && (
        <div
          className={`flex items-center justify-between px-4 py-3 rounded-xl border text-sm ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-red-50 border-red-200 text-red-800'
          }`}
        >
          <span>{feedback.text}</span>
          <button type="button" onClick={() => setFeedback(null)} className="ml-4 opacity-70 hover:opacity-100">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-gray-500">
            <span>Menunggu Verifikasi</span>
            <Clock className="w-4 h-4 text-amber-500" />
          </div>
          <div className="text-2xl font-bold text-amber-700 mt-1">{stats.pending}</div>
          <div className="text-xs text-gray-500 mt-1">Perlu dihubungi via WA</div>
        </div>

        <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-gray-500">
            <span>Kode Terkirim</span>
            <KeyRound className="w-4 h-4 text-blue-500" />
          </div>
          <div className="text-2xl font-bold text-blue-700 mt-1">{stats.codeSent}</div>
          <div className="text-xs text-gray-500 mt-1">Menunggu sekolah aktivasi</div>
        </div>

        <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-gray-500">
            <span>Sekolah Aktif</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-500" />
          </div>
          <div className="text-2xl font-bold text-emerald-700 mt-1">{stats.activated}</div>
          <div className="text-xs text-gray-500 mt-1">Sudah ter-provision</div>
        </div>

        <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-gray-500">
            <span>Sharing Server</span>
            <Handshake className="w-4 h-4 text-indigo-500" />
          </div>
          <div className="text-2xl font-bold text-indigo-700 mt-1">{stats.contributed}</div>
          <div className="text-xs text-gray-500 mt-1">Sekolah berkontribusi server</div>
        </div>
      </div>

      {/* Filters & List */}
      <div className="bg-white border border-gray-200 rounded-xl shadow-sm overflow-hidden">
        <div className="p-4 border-b border-gray-200 bg-gray-50/70 flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nama sekolah, PIC, No. WA, atau email..."
              className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-gray-300 rounded-lg focus:outline-none focus:border-indigo-500"
            />
          </div>
          <div className="flex items-center gap-2">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="text-sm bg-white border border-gray-300 rounded-lg px-3 py-2 focus:outline-none focus:border-indigo-500"
            >
              <option value="ALL">Semua Status</option>
              <option value="PENDING">Menunggu Verifikasi</option>
              <option value="CODE_SENT">Kode Terkirim</option>
              <option value="ACTIVATED">Aktif</option>
              <option value="REJECTED">Ditolak</option>
            </select>
            <button
              type="button"
              onClick={loadData}
              disabled={loading}
              className="p-2 bg-white border border-gray-300 text-gray-600 rounded-lg hover:bg-gray-50 disabled:opacity-50"
              title="Refresh"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        <div className="divide-y divide-gray-100">
          {loading ? (
            <div className="py-10 text-center text-gray-500 text-sm">Memuat daftar pendaftar sekolah...</div>
          ) : filtered.length === 0 ? (
            <div className="py-12 px-6 text-center text-gray-500 text-sm">
              {requests.length === 0
                ? 'Belum ada sekolah yang mendaftar lewat halaman /subscribe.'
                : 'Tidak ada pendaftar yang cocok dengan filter.'}
            </div>
          ) : (
            filtered.map((req) => {
              const badge = STATUS_BADGE[req.status] || STATUS_BADGE.PENDING;
              const isBusy = busyId === req.id;
              return (
                <div key={req.id} className="p-5 hover:bg-gray-50/70 transition-colors">
                  <div className="flex flex-col xl:flex-row xl:items-start justify-between gap-4">
                    <div className="space-y-1.5 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h4 className="font-bold text-gray-900 text-base">{req.schoolName}</h4>
                        <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-100">
                          {req.schoolLevel}
                        </span>
                        <span className={`px-2.5 py-0.5 text-[11px] font-semibold rounded-full border ${badge.cls}`}>
                          {badge.label}
                        </span>
                        <span className="font-mono text-xs text-gray-500 bg-gray-100 px-2 py-0.5 rounded">
                          /s/{req.tenantId}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-gray-600">
                        <span>PIC: <strong className="text-gray-900">{req.picName}</strong></span>
                        <span>WA: <strong className="text-emerald-700 font-mono">{req.picWa || '-'}</strong></span>
                        <span>Email: <strong className="text-gray-800">{req.email}</strong></span>
                        {req.region && <span>Wilayah: <strong>{req.region}</strong></span>}
                      </div>

                      <div className="flex flex-wrap items-center gap-3 pt-1">
                        {req.activationCode && (
                          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-blue-50 border border-blue-200 text-xs">
                            <KeyRound className="w-3.5 h-3.5 text-blue-600" />
                            <span className="font-mono font-bold text-blue-900">{req.activationCode}</span>
                            <button
                              type="button"
                              onClick={() => handleCopyCode(req.id, req.activationCode!)}
                              className="text-blue-600 hover:text-blue-900 ml-1"
                              title="Salin kode"
                            >
                              {copiedId === req.id ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                            </button>
                          </div>
                        )}

                        <div className="inline-flex items-center gap-1.5 text-xs">
                          <span className="text-gray-500">Sharing Server:</span>
                          <select
                            value={req.serverSharingStatus || 'PENDING'}
                            disabled={isBusy}
                            onChange={(e) => handleSharingStatusChange(req, e.target.value as ServerSharingStatus)}
                            className="text-xs border border-gray-300 rounded-md px-2 py-1 bg-white font-medium text-gray-700"
                          >
                            {SHARING_OPTIONS.map((opt) => (
                              <option key={opt.value} value={opt.value}>
                                {opt.label}
                              </option>
                            ))}
                          </select>
                        </div>

                        <span className="text-[11px] text-gray-400">
                          Daftar: {new Date(req.createdAt).toLocaleString('id-ID')}
                        </span>
                      </div>
                    </div>

                    {/* Action Buttons */}
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {req.status !== 'ACTIVATED' && req.status !== 'REJECTED' && (
                        <>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleGenerateAndOpenWa(req)}
                            className="px-3 py-1.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg inline-flex items-center gap-1.5 shadow-sm disabled:opacity-50"
                          >
                            <MessageCircle className="w-3.5 h-3.5" />
                            {req.activationCode ? 'Buat Kode Baru & WA' : 'Buat Kode & Kirim WA'}
                          </button>

                          {req.activationCode && (
                            <a
                              href={schoolRegistrationService.buildActivationWaLink(req)}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="px-3 py-1.5 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-300 rounded-lg inline-flex items-center gap-1"
                            >
                              <ExternalLink className="w-3.5 h-3.5" /> Buka WA
                            </a>
                          )}

                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleDirectActivate(req)}
                            className="px-3 py-1.5 text-xs font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 rounded-lg inline-flex items-center gap-1 disabled:opacity-50"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" /> Aktifkan Langsung
                          </button>

                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleReject(req)}
                            className="px-2.5 py-1.5 text-xs font-semibold text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-lg inline-flex items-center gap-1 disabled:opacity-50"
                          >
                            <XCircle className="w-3.5 h-3.5" /> Tolak
                          </button>
                        </>
                      )}

                      {req.status === 'ACTIVATED' && req.provisionedTenantId && (
                        <a
                          href={`/s/${req.provisionedTenantId}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-3 py-1.5 text-xs font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg inline-flex items-center gap-1"
                        >
                          <ExternalLink className="w-3.5 h-3.5" /> Buka Portal /s/{req.provisionedTenantId}
                        </a>
                      )}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
