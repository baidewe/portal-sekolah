import { getCurriculumMasterResult, getTeacherProfileDataResult, updateTeacherProfileResult } from "../../domains/teacher/services";
import React, { useState, useEffect } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { Clock, CheckCircle, Moon } from 'lucide-react';
import {
  resolveEffectiveBellConfig,
  getPeriodClockRange,
  type MasterBellConfigInput,
} from '../../lib/bellScheduleUtils';

export default function KetersediaanPanel() {
  const { profile } = useAuth();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  
  // Master data
  const [isOpen, setIsOpen] = useState(false);
  const [daysPerWeek, setDaysPerWeek] = useState(5);
  const [periodsPerDay, setPeriodsPerDay] = useState(8);
  const [masterBellConfig, setMasterBellConfig] = useState<MasterBellConfigInput | null>(null);
  
  // Teacher data
  const [timeOff, setTimeOff] = useState<string[]>([]);
  
  const days = ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'].slice(0, daysPerWeek);

  const effectiveBell = resolveEffectiveBellConfig(masterBellConfig);

  const getTimeRange = (dayName: string, periodIdx: number) =>
    getPeriodClockRange(effectiveBell.bell, {
      isFriday: dayName === 'Jumat',
      startPeriodIndex: periodIdx,
    });

  useEffect(() => {
    const fetchData = async () => {
      if (!profile?.uid) return;
      try {
        const [currRes, userRes] = await Promise.all([
            getCurriculumMasterResult(),
            getTeacherProfileDataResult(profile.uid)
          ]);

        if (currRes.isSuccess) {
          const m = currRes.getValue();
          if (m) {
            setIsOpen(!!m.isTimeOffSubmissionOpen);
            if (m.daysPerWeek) setDaysPerWeek(m.daysPerWeek);
            if (m.periodsPerDay) setPeriodsPerDay(m.periodsPerDay);
            setMasterBellConfig(m);
          }
        }
        
        if (userRes.isSuccess) {
          const u = userRes.getValue();
          setTimeOff(u.timeOff || []);
        }
      } catch (error) {
        console.error("Error fetching timeoff data", error);
      } finally {
        setLoading(false);
      }
    };
    fetchData();
  }, [profile?.uid]);

  const toggleTimeOff = (dayIdx: number, periodIdx: number) => {
    if (!isOpen) return; // Read-only if closed
    const key = `${dayIdx}-${periodIdx}`;
    if (timeOff.includes(key)) {
      setTimeOff(timeOff.filter(k => k !== key));
    } else {
      setTimeOff([...timeOff, key]);
    }
  };

  const handleSave = async () => {
    if (!profile?.uid) return;
    setSaving(true);
    try {
      const res = await updateTeacherProfileResult(profile.uid, { timeOff: timeOff });
      if (res.isFailure) throw new Error(res.getError());
      alert('Ketersediaan berhasil disimpan!');
    } catch (error) {
      console.error(error);
      alert('Gagal menyimpan.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return <div className="text-center py-10"><div className="animate-spin w-8 h-8 border-4 border-blue-500 border-t-transparent rounded-full mx-auto"></div></div>;
  }

  return (
    <div className="space-y-6">
      <div className="bg-blue-50 rounded-xl p-5 border border-blue-100 flex items-start space-x-4">
        <Clock className="w-8 h-8 text-blue-500 mt-1" />
        <div>
          <h3 className="text-lg font-bold text-gray-900">Ketersediaan Waktu (Time-Off)</h3>
          <p className="text-gray-600 text-sm mt-1">
            Klik kotak pada grid di bawah ini untuk menandai waktu di mana Anda <strong>TIDAK BISA</strong> mengajar (Warna Merah = Diblokir).
          </p>
          {effectiveBell.isSpecialActive && (
            <div className="mt-2 inline-flex items-center gap-1.5 bg-emerald-100 border border-emerald-300 text-emerald-900 text-xs px-3 py-1 rounded-lg font-semibold">
              <Moon className="w-3.5 h-3.5 text-emerald-700" />
              <span>
                {effectiveBell.activeLabel} Aktif (Reguler {effectiveBell.bell.periodDuration} mnt/JP • Jumat {effectiveBell.bell.fridayPeriodDuration} mnt/JP)
              </span>
            </div>
          )}
          {!isOpen && (
            <div className="mt-3 inline-block bg-yellow-100 border border-yellow-300 text-yellow-800 text-xs px-3 py-1.5 rounded-lg font-medium">
              Sesi pengisian saat ini ditutup. Anda hanya dapat melihat ketersediaan Anda.
            </div>
          )}
        </div>
      </div>

      <div className="bg-white border border-gray-200 rounded-xl p-4 overflow-x-auto">
        <table className="w-full text-center text-sm">
          <thead className="bg-gray-50 border-b border-gray-200">
            <tr>
              <th className="py-2 px-1 border-r border-gray-200 font-semibold w-24 text-gray-600">Jam Ke-</th>
              {days.map(d => <th key={d} className="py-2 border-r border-gray-200 font-semibold text-gray-600">{d}</th>)}
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: periodsPerDay }).map((_, periodIdx) => (
              <tr key={periodIdx} className="border-b border-gray-200">
                <td className="py-2 px-1 border-r border-gray-200 font-medium bg-gray-50 align-top">
                  <div className="flex flex-col items-center justify-center space-y-1 h-full pt-1">
                    <span>Jam {periodIdx + 1}</span>
                    <span className="text-[11px] text-blue-600 font-bold tracking-tight">{getTimeRange('Senin', periodIdx)}</span>
                  </div>
                </td>
                {days.map((dayName, dayIdx) => {
                  const isOff = timeOff.includes(`${dayIdx}-${periodIdx}`);
                  return (
                    <td 
                      key={dayIdx} 
                      onClick={() => toggleTimeOff(dayIdx, periodIdx)}
                      className={`border-r border-gray-200 p-1 align-top transition-colors ${isOpen ? 'cursor-pointer hover:bg-gray-50' : 'cursor-default'} ${isOff ? 'bg-red-50 hover:bg-red-100' : 'bg-white'}`}
                    >
                      <div className="flex flex-col space-y-1 h-full">
                        {dayName === 'Jumat' && (
                          <span className="text-[10px] text-gray-500 font-mono tracking-tighter">{getTimeRange('Jumat', periodIdx)}</span>
                        )}
                        <div className={`w-full h-12 rounded flex flex-col items-center justify-center transition-all ${isOff ? 'bg-red-500 text-white shadow-inner scale-95' : 'border border-gray-200 text-gray-300'}`}>
                          {isOff && <span className="text-xs font-bold">BLOKIR</span>}
                        </div>
                      </div>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {isOpen && (
        <div className="flex justify-end">
          <button
            onClick={handleSave}
            disabled={saving}
            className="bg-blue-600 text-white px-6 py-2.5 rounded-lg font-bold hover:bg-blue-700 transition-colors flex items-center shadow-sm disabled:opacity-50"
          >
            {saving ? (
              <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin mr-2"></div>
            ) : (
              <CheckCircle className="w-5 h-5 mr-2" />
            )}
            Simpan Ketersediaan
          </button>
        </div>
      )}
    </div>
  );
}
