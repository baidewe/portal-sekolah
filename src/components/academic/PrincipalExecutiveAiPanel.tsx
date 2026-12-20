import React, { useState, useEffect, useCallback } from 'react';
import {
  Sparkles,
  FileCheck2,
  ClipboardList,
  Mail,
  MessageSquare,
  Send,
  Copy,
  Check,
  History,
  Trash2,
  Loader2,
  AlertCircle,
  X,
} from 'lucide-react';
import {
  PRINCIPAL_AI_SKILLS,
  VALID_ACTION_ROLES,
  type PrincipalAiSkillId,
  type PrincipalAiResult,
  type PrincipalAiReportRecord,
  type PrincipalAiActionItem,
} from '../../domains/academic/principalSkillEngine';

interface PrincipalExecutiveAiPanelProps {
  tenantId?: string;
  monthYm: string;
}

const SKILL_ICON: Record<PrincipalAiSkillId, React.ReactNode> = {
  executive_audit: <FileCheck2 className="w-3.5 h-3.5" />,
  role_action_plan: <ClipboardList className="w-3.5 h-3.5" />,
  coaching_memo: <Mail className="w-3.5 h-3.5" />,
  executive_qa: <MessageSquare className="w-3.5 h-3.5" />,
};

const QUICK_QUESTIONS = [
  'Siapa guru yang perlu pembinaan prioritas bulan ini?',
  'Apa penyebab utama penurunan kehadiran atau nilai siswa?',
  'Bagaimana kesiapan Prota, biodata rapor, dan SPP saat ini?',
];

function priorityBadge(p: PrincipalAiActionItem['priority']): string {
  if (p === 'tinggi') return 'bg-rose-100 text-rose-800 border-rose-200';
  if (p === 'sedang') return 'bg-amber-100 text-amber-800 border-amber-200';
  return 'bg-slate-100 text-slate-700 border-slate-200';
}

function skillShortName(id: PrincipalAiSkillId): string {
  return PRINCIPAL_AI_SKILLS.find((s) => s.id === id)?.shortLabel || id;
}

function formatShortTime(ts: number): string {
  if (!ts) return '';
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function PrincipalExecutiveAiPanel({
  tenantId,
  monthYm,
}: PrincipalExecutiveAiPanelProps) {
  const [selectedSkill, setSelectedSkill] = useState<PrincipalAiSkillId>('executive_audit');
  const [targetRole, setTargetRole] = useState<string>('ALL');
  const [question, setQuestion] = useState<string>('');
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeResult, setActiveResult] = useState<PrincipalAiResult | null>(null);
  const [history, setHistory] = useState<PrincipalAiReportRecord[]>([]);
  const [showHistory, setShowHistory] = useState(false);
  const [copiedMemo, setCopiedMemo] = useState(false);

  const loadHistory = useCallback(async () => {
    try {
      const qs = new URLSearchParams();
      if (tenantId) qs.set('tenantId', tenantId);
      if (monthYm) qs.set('month', monthYm);
      const res = await fetch(`/api/principal/analytics/ai/history?${qs.toString()}`, {
        credentials: 'include',
      });
      const json = await res.json();
      if (res.ok && json?.success && Array.isArray(json.reports)) {
        setHistory(json.reports);
      }
    } catch {
      // non-blocking
    }
  }, [tenantId, monthYm]);

  useEffect(() => {
    setActiveResult(null);
    setError(null);
    loadHistory();
  }, [loadHistory]);

  const handleRunSkill = async (overrideSkill?: PrincipalAiSkillId, overrideQuestion?: string) => {
    const skillToRun = overrideSkill || selectedSkill;
    const qToSend = overrideQuestion !== undefined ? overrideQuestion : question;

    if (skillToRun === 'executive_qa' && !qToSend.trim()) {
      setError('Tulis pertanyaan terlebih dahulu.');
      return;
    }
    if (running) return;

    setRunning(true);
    setError(null);
    try {
      const res = await fetch('/api/principal/analytics/ai/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          tenantId,
          month: monthYm,
          skillId: skillToRun,
          targetRole:
            skillToRun === 'role_action_plan' || skillToRun === 'coaching_memo'
              ? targetRole
              : undefined,
          question: skillToRun === 'executive_qa' ? qToSend.trim() : undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json?.success || !json?.result) {
        if (json?.code === 'AI_KEY_MISSING') {
          throw new Error(
            'API Key Gemini (BYOK) sekolah belum diatur. Buka menu Integrasi AI & WA di Dashboard Admin untuk mengaktifkannya.'
          );
        }
        throw new Error(json?.error || 'Gagal menjalankan Asisten AI Eksekutif.');
      }
      setActiveResult(json.result);
      setShowHistory(false);
      if (json.report) {
        setHistory((prev) => [json.report, ...prev.filter((r) => r.id !== json.report.id)].slice(0, 20));
      } else {
        loadHistory();
      }
    } catch (err: any) {
      setError(err?.message || 'Gagal menjalankan Asisten AI Eksekutif.');
    } finally {
      setRunning(false);
    }
  };

  const handleDeleteArchive = async (reportId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      const qs = tenantId ? `?tenantId=${encodeURIComponent(tenantId)}` : '';
      const res = await fetch(
        `/api/principal/analytics/ai/history/${encodeURIComponent(reportId)}${qs}`,
        { method: 'DELETE', credentials: 'include' }
      );
      if (res.ok) {
        setHistory((prev) => prev.filter((r) => r.id !== reportId));
      }
    } catch {
      // ignore
    }
  };

  const handleCopyMemo = async () => {
    if (!activeResult?.memoDraft) return;
    const text = `Perihal: ${activeResult.memoDraft.subject}\nKepada: ${activeResult.memoDraft.recipient}\n\n${activeResult.memoDraft.body}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedMemo(true);
      setTimeout(() => setCopiedMemo(false), 2000);
    } catch {
      // ignore
    }
  };

  return (
    <div className="mt-5 pt-4 border-t border-gray-100">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center justify-center w-6 h-6 rounded-lg bg-indigo-600 text-white">
            <Sparkles className="w-3.5 h-3.5" />
          </span>
          <h4 className="text-xs font-bold uppercase tracking-wider text-gray-800">
            Asisten AI Eksekutif Kepala Sekolah
          </h4>
        </div>

        {history.length > 0 && (
          <button
            type="button"
            onClick={() => setShowHistory((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold border transition-colors ${
              showHistory
                ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
                : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            <span>Arsip Bulan Ini ({history.length})</span>
          </button>
        )}
      </div>

      {/* 4 Skill Selector Tabs */}
      <div className="flex flex-wrap gap-2">
        {PRINCIPAL_AI_SKILLS.map((skill) => {
          const isSelected = selectedSkill === skill.id;
          return (
            <button
              key={skill.id}
              type="button"
              onClick={() => {
                setSelectedSkill(skill.id);
                setError(null);
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                isSelected
                  ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                  : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50'
              }`}
              title={skill.description}
            >
              {SKILL_ICON[skill.id]}
              <span>{skill.shortLabel}</span>
            </button>
          );
        })}
      </div>

      {/* On-Demand Action Controls */}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {(selectedSkill === 'role_action_plan' || selectedSkill === 'coaching_memo') && (
          <select
            value={targetRole}
            onChange={(e) => setTargetRole(e.target.value)}
            disabled={running}
            className="border border-gray-300 rounded-lg px-2.5 py-1.5 text-xs font-medium text-gray-700 bg-white outline-none focus:border-indigo-500"
            aria-label="Target role tindak lanjut atau memo"
          >
            <option value="ALL">Semua Role Sekolah</option>
            {VALID_ACTION_ROLES.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
        )}

        {selectedSkill === 'executive_qa' ? (
          <div className="flex-1 min-w-[240px] flex flex-col gap-2">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleRunSkill('executive_qa');
              }}
              className="flex items-center gap-2"
            >
              <input
                type="text"
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                disabled={running}
                placeholder="Tanyakan kondisi KBM, absensi siswa, Prota, supervisi, atau SPP..."
                className="flex-1 border border-gray-300 rounded-lg px-3 py-1.5 text-xs text-gray-900 bg-white outline-none focus:border-indigo-500"
              />
              <button
                type="submit"
                disabled={running || !question.trim()}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold transition-colors disabled:opacity-50 shrink-0"
              >
                {running ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                <span>{running ? 'Menganalisis...' : 'Tanya AI'}</span>
              </button>
            </form>
            <div className="flex flex-wrap gap-1.5">
              {QUICK_QUESTIONS.map((q) => (
                <button
                  key={q}
                  type="button"
                  disabled={running}
                  onClick={() => {
                    setQuestion(q);
                    handleRunSkill('executive_qa', q);
                  }}
                  className="text-[11px] px-2.5 py-1 rounded-full bg-gray-100 hover:bg-indigo-50 text-gray-600 hover:text-indigo-700 transition-colors"
                >
                  {q}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => handleRunSkill()}
            disabled={running}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold transition-colors disabled:opacity-50"
          >
            {running ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
            <span>
              {running
                ? 'Menyusun Analisis...'
                : selectedSkill === 'executive_audit'
                  ? 'Jalankan Audit 4 Pilar'
                  : selectedSkill === 'role_action_plan'
                    ? 'Susun Matriks RTL'
                    : 'Buat Draft Memo'}
            </span>
          </button>
        )}
      </div>

      {/* Error Notice */}
      {error && (
        <div className="mt-3 px-3.5 py-2.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {/* Archived Reports Drawer (0 AI Token Re-Read) */}
      {showHistory && history.length > 0 && (
        <div className="mt-3 rounded-xl border border-gray-200 bg-gray-50/70 p-3">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-gray-600">
              Arsip Analisis Tersimpan ({monthYm})
            </span>
            <button
              type="button"
              onClick={() => setShowHistory(false)}
              className="text-gray-400 hover:text-gray-600"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
            {history.map((rec) => (
              <div
                key={rec.id}
                onClick={() => {
                  setActiveResult(rec.result);
                  setShowHistory(false);
                }}
                className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-white border border-gray-200/80 hover:border-indigo-300 cursor-pointer transition-colors"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 text-[10px] font-bold">
                      {skillShortName(rec.skillId)}
                    </span>
                    <span className="text-xs font-semibold text-gray-900 truncate">
                      {rec.result.headline}
                    </span>
                  </div>
                  <p className="text-[11px] text-gray-500 mt-0.5">
                    {formatShortTime(rec.createdAt)} · {rec.result.model}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={(e) => handleDeleteArchive(rec.id, e)}
                  className="p-1 text-gray-400 hover:text-rose-600 shrink-0"
                  title="Hapus arsip"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Active Structured Result */}
      {activeResult && (
        <div className="mt-4 rounded-xl border border-indigo-200/80 bg-indigo-50/30 p-4 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-2 pb-3 border-b border-indigo-100">
            <div>
              <div className="flex flex-wrap items-center gap-1.5 mb-1">
                <span className="px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-800 text-[11px] font-bold">
                  {skillShortName(activeResult.skillId)}
                </span>
                <span className="text-[11px] text-gray-500">
                  {formatShortTime(activeResult.generatedAt)} · {activeResult.model}
                </span>
              </div>
              <h5 className="text-sm font-bold text-gray-900">{activeResult.headline}</h5>
              {activeResult.question && (
                <p className="text-xs text-indigo-700 mt-0.5 italic">
                  &ldquo;{activeResult.question}&rdquo;
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => setActiveResult(null)}
              className="p-1 rounded-lg text-gray-400 hover:text-gray-700 hover:bg-white"
              title="Tutup hasil"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Direct Answer (Q&A) or Executive Summary */}
          {activeResult.directAnswer ? (
            <div className="rounded-lg bg-white border border-indigo-100 p-3.5 text-xs text-gray-800 leading-relaxed whitespace-pre-line">
              {activeResult.directAnswer}
            </div>
          ) : (
            <p className="text-xs text-gray-800 leading-relaxed">{activeResult.executiveSummary}</p>
          )}

          {/* Key Findings */}
          {activeResult.keyFindings.length > 0 && (
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-gray-600 mb-1.5">
                Temuan Berbasis Data
              </p>
              <ul className="space-y-1 text-xs text-gray-700 list-disc pl-4">
                {activeResult.keyFindings.map((f, i) => (
                  <li key={i}>{f}</li>
                ))}
              </ul>
            </div>
          )}

          {/* Memo Draft (Skill 3) */}
          {activeResult.memoDraft && (
            <div className="rounded-xl bg-white border border-gray-200 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 mb-2.5 border-b border-gray-100">
                <div>
                  <p className="text-xs font-bold text-gray-900">
                    Perihal: {activeResult.memoDraft.subject}
                  </p>
                  <p className="text-[11px] text-gray-500">
                    Kepada: {activeResult.memoDraft.recipient}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleCopyMemo}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-semibold transition-colors"
                >
                  {copiedMemo ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedMemo ? 'Tersalin' : 'Salin Memo'}</span>
                </button>
              </div>
              <pre className="text-xs text-gray-800 font-sans whitespace-pre-wrap leading-relaxed">
                {activeResult.memoDraft.body}
              </pre>
            </div>
          )}

          {/* Action Plan Matrix */}
          {activeResult.actionPlan.length > 0 && (
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-gray-600 mb-2">
                Rencana Tindak Lanjut Lintas Role ({activeResult.actionPlan.length})
              </p>
              <div className="space-y-2">
                {activeResult.actionPlan.map((item, idx) => (
                  <div
                    key={idx}
                    className="rounded-lg bg-white border border-gray-200/80 p-3 flex flex-col gap-1.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <span className="px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-800 text-[11px] font-bold">
                        {item.targetRole}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase border ${priorityBadge(
                            item.priority
                          )}`}
                        >
                          {item.priority}
                        </span>
                        <span className="text-[11px] font-medium text-gray-500">{item.deadline}</span>
                      </div>
                    </div>
                    <p className="text-xs font-medium text-gray-900">{item.action}</p>
                    <p className="text-[11px] text-emerald-700">
                      <span className="font-semibold">KPI:</span> {item.kpi}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
