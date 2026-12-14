import React, { useEffect, useState } from 'react';
import { ShieldCheck, KeyRound, CheckCircle2, AlertCircle, Link2, Eye, EyeOff } from 'lucide-react';
import { linkGoogleWithCurrentAccount } from '../../lib/firebase';

interface AccountSecurityCardProps {
  onLinked?: () => void;
}

interface SecurityStatus {
  email: string;
  username: string;
  hasPassword: boolean;
  hasGoogleLinked: boolean;
  mustChangePassword: boolean;
  isGraduated: boolean;
}

export const AccountSecurityCard: React.FC<AccountSecurityCardProps> = ({ onLinked }) => {
  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState<SecurityStatus | null>(null);
  const [linkingGoogle, setLinkingGoogle] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [savingPass, setSavingPass] = useState(false);

  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const loadStatus = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/auth/password-status', { credentials: 'include' });
      const json = await res.json().catch(() => null);
      if (res.ok && json?.success) {
        setStatus(json);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadStatus();
  }, []);

  const handleLinkGoogle = async () => {
    setLinkingGoogle(true);
    setFeedback(null);
    try {
      await linkGoogleWithCurrentAccount();
      setFeedback({ type: 'ok', text: 'Akun Google pribadi berhasil ditautkan!' });
      await loadStatus();
      onLinked?.();
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Gagal menautkan akun Google.' });
    } finally {
      setLinkingGoogle(false);
    }
  };

  const handleSavePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    if (newPassword.length < 6) {
      setFeedback({ type: 'err', text: 'Password baru minimal 6 karakter.' });
      return;
    }
    if (newPassword !== confirmPassword) {
      setFeedback({ type: 'err', text: 'Konfirmasi password tidak cocok.' });
      return;
    }

    setSavingPass(true);
    try {
      const res = await fetch('/api/auth/set-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          currentPassword: currentPassword || undefined,
          newPassword,
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        setFeedback({ type: 'err', text: json?.error || 'Gagal menyimpan password.' });
      } else {
        setFeedback({ type: 'ok', text: json.message || 'Password berhasil disimpan.' });
        setCurrentPassword('');
        setNewPassword('');
        setConfirmPassword('');
        await loadStatus();
      }
    } catch {
      setFeedback({ type: 'err', text: 'Gagal terhubung ke server autentikasi.' });
    } finally {
      setSavingPass(false);
    }
  };

  if (loading) {
    return (
      <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-6 text-sm text-gray-500">
        Memuat status keamanan akun...
      </div>
    );
  }

  return (
    <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-6 space-y-5">
      <div className="flex items-center gap-2">
        <ShieldCheck className="w-5 h-5 text-indigo-600" />
        <h3 className="text-lg font-bold text-gray-900">Keamanan &amp; Metode Login</h3>
      </div>

      {feedback && (
        <div
          className={`p-3.5 rounded-xl text-xs sm:text-sm flex items-start gap-2 border ${
            feedback.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-red-50 border-red-200 text-red-800'
          }`}
        >
          {feedback.type === 'ok' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* 1. Google Account Link */}
      <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <span className="text-sm font-bold text-slate-900">Akun Google Pribadi</span>
            {status?.hasGoogleLinked ? (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-100 text-emerald-700">
                <CheckCircle2 className="w-3 h-3" /> Tertaut
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-100 text-amber-800">
                Belum Tertaut
              </span>
            )}
          </div>
          <p className="text-xs text-slate-600">
            {status?.hasGoogleLinked
              ? `Terhubung ke ${status.email}. Akses buku digital berlisensi Anda aman terbawa hingga lulus (Alumni).`
              : 'Tautkan akun Google pribadi Anda agar tetap dapat membuka buku digital berlisensi setelah lulus nanti.'}
          </p>
        </div>
        {!status?.hasGoogleLinked && (
          <button
            type="button"
            disabled={linkingGoogle}
            onClick={handleLinkGoogle}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-bold shrink-0 cursor-pointer"
          >
            <Link2 className="w-3.5 h-3.5" />
            {linkingGoogle ? 'Menautkan...' : 'Tautkan Google'}
          </button>
        )}
      </div>

      {/* 2. Hybrid Password Control (Locked for Alumni) */}
      {status?.isGraduated ? (
        <div className="p-4 rounded-xl bg-violet-50 border border-violet-200 text-xs text-violet-900 leading-relaxed">
          <strong>Mode Keamanan Alumni (Google-Only):</strong> Demi melindungi hak cipta &amp; lisensi buku digital pribadi Anda agar tidak disalahgunakan, akun Alumni hanya menggunakan autentikasi Google dan tidak memakai login password.
        </div>
      ) : (
        <form onSubmit={handleSavePassword} className="p-4 rounded-xl border border-slate-200 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-slate-600" />
              <span className="text-sm font-bold text-slate-900">
                {status?.hasPassword ? 'Ubah Password Login Hybrid' : 'Atur Password Login Hybrid'}
              </span>
            </div>
            {status?.username && (
              <span className="text-[11px] font-mono bg-slate-100 px-2 py-0.5 rounded text-slate-600">
                ID: {status.username}
              </span>
            )}
          </div>
          <p className="text-xs text-slate-500">
            Memungkinkan Anda masuk dengan Email / NISN + Password di komputer sekolah tanpa perlu login Gmail di perangkat bersama.
          </p>

          {status?.hasPassword && !status.mustChangePassword && (
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Password Saat Ini</label>
              <input
                type={showPass ? 'text' : 'password'}
                required
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300"
              />
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Password Baru</label>
              <div className="relative">
                <input
                  type={showPass ? 'text' : 'password'}
                  required
                  minLength={6}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Minimal 6 karakter"
                  className="w-full px-3 pr-9 py-2 text-sm rounded-lg border border-slate-300"
                />
                <button
                  type="button"
                  onClick={() => setShowPass((v) => !v)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                >
                  {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Konfirmasi Password Baru</label>
              <input
                type={showPass ? 'text' : 'password'}
                required
                minLength={6}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Ulangi password baru"
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300"
              />
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={savingPass || !newPassword || !confirmPassword}
              className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
            >
              {savingPass ? 'Menyimpan...' : status?.hasPassword ? 'Perbarui Password' : 'Simpan Password'}
            </button>
          </div>
        </form>
      )}
    </div>
  );
};

export default AccountSecurityCard;
