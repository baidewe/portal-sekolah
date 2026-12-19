import React, { useState, useEffect } from 'react';
import { CheckCircle2, Lock, Unlock, Save, ShieldCheck, FileText, AlertCircle } from 'lucide-react';
import { doc, setDoc } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import {
  computeStudentBiodataCompleteness,
  extractStudentBiodataFromUser,
  type StudentRaportBiodata,
} from '../../domains/academic/raportUtils';

const RELIGION_OPTIONS = [
  'Islam',
  'Kristen Protestan',
  'Katolik',
  'Hindu',
  'Buddha',
  'Khonghucu',
];

interface StudentBiodataFormCardProps {
  student: any;
  mode: 'student' | 'verifier';
  verifierName?: string;
  frozen?: boolean;
  onSaved?: (updatedFields: Record<string, any>) => Promise<void> | void;
}

export default function StudentBiodataFormCard({
  student,
  mode,
  verifierName,
  frozen = false,
  onSaved,
}: StudentBiodataFormCardProps) {
  const [form, setForm] = useState<StudentRaportBiodata>(() => extractStudentBiodataFromUser(student));
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    setForm(extractStudentBiodataFromUser(student));
    setFeedback(null);
  }, [student?.uid, student?.id, student?.biodataStatus, student?.biodataLocked]);

  const completeness = computeStudentBiodataCompleteness({ ...student, ...form });
  const isLockedForStudent = mode === 'student' && Boolean(form.biodataLocked);
  const isDisabled = frozen || isLockedForStudent || saving;

  const updateField = <K extends keyof StudentRaportBiodata>(key: K, val: StudentRaportBiodata[K]) => {
    setForm((prev) => ({ ...prev, [key]: val }));
  };

  const persistBiodata = async (nextStatus: 'PENDING_VERIFICATION' | 'VERIFIED', nextLocked: boolean) => {
    const uid = student?.uid || student?.id;
    if (!uid) return;
    setSaving(true);
    setFeedback(null);
    try {
      const payload: Record<string, any> = {
        birthPlace: (form.birthPlace || '').trim(),
        birthDate: (form.birthDate || '').trim(),
        gender: form.gender || '',
        religion: (form.religion || '').trim(),
        previousEducation: (form.previousEducation || '').trim(),
        address: (form.address || '').trim(),
        fatherName: (form.fatherName || '').trim(),
        motherName: (form.motherName || '').trim(),
        fatherJob: (form.fatherJob || '').trim(),
        motherJob: (form.motherJob || '').trim(),
        parentAddressStreet: (form.parentAddressStreet || '').trim(),
        parentAddressVillage: (form.parentAddressVillage || '').trim(),
        parentAddressDistrict: (form.parentAddressDistrict || '').trim(),
        parentAddressCity: (form.parentAddressCity || '').trim(),
        parentAddressProvince: (form.parentAddressProvince || '').trim(),
        guardianName: (form.guardianName || '').trim(),
        guardianJob: (form.guardianJob || '').trim(),
        guardianAddress: (form.guardianAddress || '').trim(),
        biodataStatus: nextStatus,
        biodataLocked: nextLocked,
        updatedAt: Date.now(),
      };

      if (nextStatus === 'VERIFIED') {
        payload.biodataVerifiedBy = verifierName || 'Wali Kelas';
        payload.biodataVerifiedAt = Date.now();
      }

      await setDoc(doc(db, 'users', uid), payload, { merge: true });
      setForm((prev) => ({ ...prev, ...payload }));
      if (onSaved) await onSaved(payload);

      setFeedback({
        type: 'success',
        text:
          nextStatus === 'VERIFIED'
            ? 'Biodata resmi rapor terverifikasi & dikunci.'
            : mode === 'verifier'
              ? 'Kunci biodata dibuka — siswa dapat memperbarui datanya kembali.'
              : 'Biodata rapor tersimpan dan dikirim untuk verifikasi Wali Kelas.',
      });
    } catch (err) {
      console.error('Failed to save student biodata:', err);
      setFeedback({ type: 'error', text: 'Gagal menyimpan biodata rapor.' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="bg-white rounded-2xl shadow-sm border border-gray-200 overflow-hidden">
      <div className="px-5 py-4 bg-slate-50 border-b border-gray-200 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <FileText className="w-5 h-5 text-indigo-600" />
          <div>
            <h3 className="font-bold text-gray-900 text-sm sm:text-base">
              Biodata Resmi Identitas Rapor
            </h3>
            <p className="text-xs text-gray-500">
              Kelengkapan: <strong>{completeness.filled}/{completeness.total}</strong> ({completeness.percent}%)
              {mode === 'student' && ' • Nama, NIS/NISN, & Kelas dikelola sekolah (read-only).'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {completeness.status === 'VERIFIED' ? (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
              <CheckCircle2 className="w-3.5 h-3.5" />
              Terverifikasi {form.biodataLocked ? '(Terkunci)' : ''}
            </span>
          ) : completeness.status === 'PENDING_VERIFICATION' ? (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-50 text-amber-800 border border-amber-200">
              Menunggu Verifikasi Wali Kelas
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-gray-100 text-gray-600 border border-gray-200">
              Belum Lengkap
            </span>
          )}
        </div>
      </div>

      <div className="p-5 space-y-5">
        {isLockedForStudent && (
          <div className="flex items-center gap-2.5 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900">
            <Lock className="w-4 h-4 text-emerald-700 shrink-0" />
            <span>
              Biodata rapor Anda telah diverifikasi &amp; dikunci oleh <strong>{form.biodataVerifiedBy || 'Wali Kelas'}</strong>. Hubungi Wali Kelas atau TU bila ada perubahan data KK/akta.
            </span>
          </div>
        )}

        {feedback && (
          <div
            className={`flex items-center gap-2 p-3 rounded-xl border text-xs font-medium ${
              feedback.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-rose-50 border-rose-200 text-rose-800'
            }`}
          >
            {feedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            <span>{feedback.text}</span>
          </div>
        )}

        {/* Section 1: Data Pribadi Siswa */}
        <div className="space-y-3">
          <h4 className="text-xs font-bold uppercase tracking-wider text-gray-500 border-b pb-1.5">
            1. Data Pribadi Peserta Didik
          </h4>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-gray-600 mb-1">Tempat Lahir</label>
              <input
                type="text"
                disabled={isDisabled}
                value={form.birthPlace || ''}
                onChange={(e) => updateField('birthPlace', e.target.value)}
                placeholder="Contoh: Malang"
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm bg-white disabled:bg-gray-50"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-600 mb-1">Tanggal Lahir</label>
              <input
                type="date"
                disabled={isDisabled}
                value={form.birthDate || ''}
                onChange={(e) => updateField('birthDate', e.target.value)}
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm bg-white disabled:bg-gray-50"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-600 mb-1">Jenis Kelamin</label>
              <select
                disabled={isDisabled}
                value={form.gender || ''}
                onChange={(e) => updateField('gender', e.target.value as any)}
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm bg-white disabled:bg-gray-50"
              >
                <option value="">-- Pilih --</option>
                <option value="Laki-Laki">Laki-Laki</option>
                <option value="Perempuan">Perempuan</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-600 mb-1">Agama</label>
              <select
                disabled={isDisabled}
                value={form.religion || ''}
                onChange={(e) => updateField('religion', e.target.value)}
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm bg-white disabled:bg-gray-50"
              >
                <option value="">-- Pilih Agama --</option>
                {RELIGION_OPTIONS.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-gray-600 mb-1">
                Pendidikan Sebelumnya (SMP / MTs / SD Asal)
              </label>
              <input
                type="text"
                disabled={isDisabled}
                value={form.previousEducation || ''}
                onChange={(e) => updateField('previousEducation', e.target.value)}
                placeholder="Contoh: SMP Negeri 1 Wagir"
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm bg-white disabled:bg-gray-50"
              />
            </div>
            <div className="sm:col-span-2 lg:col-span-3">
              <label className="block text-xs font-semibold text-gray-600 mb-1">Alamat Lengkap Peserta Didik</label>
              <input
                type="text"
                disabled={isDisabled}
                value={form.address || ''}
                onChange={(e) => updateField('address', e.target.value)}
                placeholder="Jl. / RT / RW / Dusun / Desa / Kecamatan"
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm bg-white disabled:bg-gray-50"
              />
            </div>
          </div>
        </div>

        {/* Section 2: Data Orang Tua */}
        <div className="space-y-3">
          <h4 className="text-xs font-bold uppercase tracking-wider text-gray-500 border-b pb-1.5">
            2. Data Orang Tua
          </h4>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-gray-600 mb-1">Nama Ayah</label>
              <input
                type="text"
                disabled={isDisabled}
                value={form.fatherName || ''}
                onChange={(e) => updateField('fatherName', e.target.value)}
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm bg-white disabled:bg-gray-50"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-600 mb-1">Pekerjaan Ayah</label>
              <input
                type="text"
                disabled={isDisabled}
                value={form.fatherJob || ''}
                onChange={(e) => updateField('fatherJob', e.target.value)}
                placeholder="Contoh: Wiraswasta / Petani / PNS"
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm bg-white disabled:bg-gray-50"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-600 mb-1">Nama Ibu</label>
              <input
                type="text"
                disabled={isDisabled}
                value={form.motherName || ''}
                onChange={(e) => updateField('motherName', e.target.value)}
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm bg-white disabled:bg-gray-50"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-600 mb-1">Pekerjaan Ibu</label>
              <input
                type="text"
                disabled={isDisabled}
                value={form.motherJob || ''}
                onChange={(e) => updateField('motherJob', e.target.value)}
                placeholder="Contoh: Ibu Rumah Tangga / Guru / Karyawan"
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm bg-white disabled:bg-gray-50"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 pt-1">
            <div className="sm:col-span-2 lg:col-span-3">
              <label className="block text-xs font-semibold text-gray-600 mb-1">Alamat Orang Tua — Jalan / RT-RW</label>
              <input
                type="text"
                disabled={isDisabled}
                value={form.parentAddressStreet || ''}
                onChange={(e) => updateField('parentAddressStreet', e.target.value)}
                placeholder="Contoh: Jl. Raya Gondowangi RT 02 RW 01"
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm bg-white disabled:bg-gray-50"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-600 mb-1">Kelurahan / Desa</label>
              <input
                type="text"
                disabled={isDisabled}
                value={form.parentAddressVillage || ''}
                onChange={(e) => updateField('parentAddressVillage', e.target.value)}
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm bg-white disabled:bg-gray-50"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-600 mb-1">Kecamatan</label>
              <input
                type="text"
                disabled={isDisabled}
                value={form.parentAddressDistrict || ''}
                onChange={(e) => updateField('parentAddressDistrict', e.target.value)}
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm bg-white disabled:bg-gray-50"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-600 mb-1">Kabupaten / Kota</label>
              <input
                type="text"
                disabled={isDisabled}
                value={form.parentAddressCity || ''}
                onChange={(e) => updateField('parentAddressCity', e.target.value)}
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm bg-white disabled:bg-gray-50"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-600 mb-1">Provinsi</label>
              <input
                type="text"
                disabled={isDisabled}
                value={form.parentAddressProvince || ''}
                onChange={(e) => updateField('parentAddressProvince', e.target.value)}
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm bg-white disabled:bg-gray-50"
              />
            </div>
          </div>
        </div>

        {/* Section 3: Wali Peserta Didik (Opsional) */}
        <div className="space-y-3">
          <h4 className="text-xs font-bold uppercase tracking-wider text-gray-500 border-b pb-1.5">
            3. Wali Peserta Didik (Opsional — diisi bila tinggal bersama wali)
          </h4>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-gray-600 mb-1">Nama Wali</label>
              <input
                type="text"
                disabled={isDisabled}
                value={form.guardianName || ''}
                onChange={(e) => updateField('guardianName', e.target.value)}
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm bg-white disabled:bg-gray-50"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-600 mb-1">Pekerjaan Wali</label>
              <input
                type="text"
                disabled={isDisabled}
                value={form.guardianJob || ''}
                onChange={(e) => updateField('guardianJob', e.target.value)}
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm bg-white disabled:bg-gray-50"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-600 mb-1">Alamat Wali</label>
              <input
                type="text"
                disabled={isDisabled}
                value={form.guardianAddress || ''}
                onChange={(e) => updateField('guardianAddress', e.target.value)}
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm bg-white disabled:bg-gray-50"
              />
            </div>
          </div>
        </div>

        {/* Action Buttons */}
        {!frozen && (
          <div className="pt-3 border-t border-gray-100 flex flex-wrap justify-end gap-2.5">
            {mode === 'student' && !isLockedForStudent && (
              <button
                type="button"
                disabled={saving}
                onClick={() => persistBiodata('PENDING_VERIFICATION', false)}
                className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-sm font-bold transition-colors"
              >
                <Save className="w-4 h-4" />
                <span>{saving ? 'Menyimpan...' : 'Simpan & Ajukan Verifikasi'}</span>
              </button>
            )}

            {mode === 'verifier' && (
              <>
                {form.biodataLocked && (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => persistBiodata('PENDING_VERIFICATION', false)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-xs font-bold transition-colors"
                  >
                    <Unlock className="w-4 h-4" />
                    <span>Buka Kunci (Izinkan Siswa Edit)</span>
                  </button>
                )}
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => persistBiodata('VERIFIED', true)}
                  className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs sm:text-sm font-bold transition-colors"
                >
                  <ShieldCheck className="w-4 h-4" />
                  <span>{saving ? 'Menyimpan...' : 'Simpan, Verifikasi & Kunci Biodata'}</span>
                </button>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
