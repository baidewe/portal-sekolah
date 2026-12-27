import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Plus,
  Upload,
  Sparkles,
  Layers,
  Search,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  Trash2,
  Edit3,
  Download,
  FileText,
  RefreshCw,
  GitBranch,
  X,
  Check,
  Image as ImageIcon,
  Sigma,
  FolderOpen,
  ArrowLeft,
  LayoutGrid,
  List,
  BarChart3,
} from 'lucide-react';
const CbtAnalyticsAndGradingPanel = React.lazy(() => import('./CbtAnalyticsAndGradingPanel'));
import { collection, getDocs } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { useAuth } from '../../contexts/AuthContext';
import { useTenant } from '../../foundation/tenant/TenantContext';
import { useVirtualMode } from '../../contexts/VirtualModeContext';
import ScienceRichText from '../shared/ScienceRichText';
import { extractProtaTpOptions } from '../../domains/academic/raportUtils';
import { getMasterCurriculumConfig } from '../../domains/academic/services';
import {
  CBT_CURATION_STATUS_META,
  CBT_DIFFICULTY_LEVEL_META,
  CBT_QUESTION_TYPE_META,
  type CbtAnswerKey,
  type CbtCognitiveLevel,
  type CbtCurationStatus,
  type CbtDifficultyLevel,
  type CbtExamSession,
  type CbtPackageEquivalenceReport,
  type CbtPackageItemDetail,
  type CbtQuestionBankItem,
  type CbtQuestionContent,
  type CbtQuestionType,
} from '../../domains/cbt/cbtTypes';
import {
  convertSmadipParsedQuestions,
  groupQuestionsIntoTpModules,
  isItemInCooldown,
  parseTaggedBulkQuestions,
  type CbtQuestionModuleShelf,
  type ParsedDraftQuestion,
} from '../../domains/cbt/cbtQuestionBankUtils';
import {
  MIPA_FORMULA_TOOLBAR_GROUPS,
  compressImageToDataUrl,
  convertWordClipboardHtmlToKatex,
} from '../../domains/cbt/scienceWordEquationAdapter';

interface CbtQuestionBankStudioProps {
  mode: 'teacher' | 'committee';
  defaultSubject?: string;
  availableSubjects?: string[];
}

interface SessionPackageWithItems {
  id: string;
  tenantId: string;
  sessionId: string;
  packageCode: string;
  title: string;
  subject: string;
  targetClass: string;
  totalWeight: number;
  questionCount: number;
  equivalenceStatus: 'VALID' | 'MISMATCH';
  items: CbtPackageItemDetail[];
}

const SAMPLE_BULK_TEXT = `[PG] [LEVEL: MOTS] [KESULITAN: SEDANG] [BOBOT: 2]
[STIMULUS]
Sebuah benda bermassa $2\\text{ kg}$ ditarik dengan gaya $6\\text{ N}$ pada bidang datar licin.
[/STIMULUS]
Berapakah percepatan yang dialami benda tersebut?
A. $2\\text{ m/s}^2$
B. $3\\text{ m/s}^2$ *
C. $4\\text{ m/s}^2$
D. $6\\text{ m/s}^2$
PEMBAHASAN: Berdasarkan Hukum II Newton, $a = \\frac{F}{m} = \\frac{6}{2} = 3\\text{ m/s}^2$.

[PGK] [LEVEL: HOTS] [KESULITAN: SUKAR] [BOBOT: 4]
Pilih semua pernyataan yang benar tentang bilangan prima:
A. 2 adalah bilangan prima genap satu-satunya
B. 9 adalah bilangan prima
C. 13 adalah bilangan prima
D. 1 adalah bilangan prima
KUNCI: A, C

[BS] [LEVEL: MOTS] [BOBOT: 3]
Tentukan Benar atau Salah untuk pernyataan berikut:
1. Fotosintesis menghasilkan oksigen | Benar
2. Mitokondria hanya ditemukan pada sel tumbuhan | Salah

[ESAI] [LEVEL: HOTS] [BOBOT: 10]
Jelaskan dampak pemanasan global terhadap ekosistem pesisir beserta dua upaya mitigasinya!
KUNCI: Kenaikan muka air laut dan pemutihan terumbu karang; mitigasi dengan restorasi mangrove dan pengurangan emisi karbon.
RUBRIK: 4 poin dampak ekologis, 6 poin solusi mitigasi konkret.`;

export default function CbtQuestionBankStudio({
  mode,
  defaultSubject = '',
  availableSubjects = [],
}: CbtQuestionBankStudioProps) {
  const { profile } = useAuth();
  const { activeTenant } = useTenant();
  const { isVirtualMode } = useVirtualMode();
  const tenantId = activeTenant?.id || '';

  const [subView, setSubView] = useState<'bank' | 'author' | 'packages' | 'analytics'>('bank');
  const [authorMode, setAuthorMode] = useState<'manual' | 'import' | 'ai'>('manual');

  // Living Item Bank state
  const [questions, setQuestions] = useState<CbtQuestionBankItem[]>([]);
  const [loadingBank, setLoadingBank] = useState(true);
  const [filterSubject, setFilterSubject] = useState(defaultSubject);
  const [filterType, setFilterType] = useState<string>('');
  const [filterDifficulty, setFilterDifficulty] = useState<string>('');
  const [filterStatus, setFilterStatus] = useState<string>('');
  const [searchText, setSearchText] = useState('');
  const [mineOnly, setMineOnly] = useState(mode === 'teacher');
  const [bankViewMode, setBankViewMode] = useState<'library' | 'list'>('library');
  const [selectedShelfKey, setSelectedShelfKey] = useState<string | null>(null);
  const [manualTpMode, setManualTpMode] = useState(false);
  const [bulkAssignTpId, setBulkAssignTpId] = useState('');
  const [bulkAssignTpText, setBulkAssignTpText] = useState('');
  const [bulkAssigningTp, setBulkAssigningTp] = useState(false);
  const [pkgFilterShelfKey, setPkgFilterShelfKey] = useState('');
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Curriculum teachingLoads (Single Source of Truth for Subjects & Classes) + Prota/Promes TPs
  const [curriculumLoads, setCurriculumLoads] = useState<
    Array<{ subject: string; className: string; teacherId?: string }>
  >([]);
  const [protaTps, setProtaTps] = useState<
    Array<{ id: string; label: string; subject: string; className: string }>
  >([]);
  const [manualSubjectMode, setManualSubjectMode] = useState(false);

  // Shared metadata for authoring / import / AI (auto-populated from Kurikulum teachingLoads)
  const [metaSubject, setMetaSubject] = useState(defaultSubject || availableSubjects[0] || '');
  const [metaClassLevel, setMetaClassLevel] = useState('X');
  const [metaPhase, setMetaPhase] = useState('E');
  const [metaTpId, setMetaTpId] = useState('');
  const [metaTpText, setMetaTpText] = useState('');

  // Manual Editor state (6 AKM types)
  const [editingItem, setEditingItem] = useState<CbtQuestionBankItem | null>(null);
  const [qType, setQType] = useState<CbtQuestionType>('pg');
  const [cogLevel, setCogLevel] = useState<CbtCognitiveLevel>('MOTS');
  const [difficultyLevel, setDifficultyLevel] = useState<CbtDifficultyLevel>('MEDIUM');
  const [defaultWeight, setDefaultWeight] = useState<number>(2);
  const [curationStatus, setCurationStatus] = useState<CbtCurationStatus>('SIAP_UJI');
  const [stimulusText, setStimulusText] = useState('');
  const [stimulusImages, setStimulusImages] = useState<string[]>([]);
  const [questionText, setQuestionText] = useState('');
  const [questionImages, setQuestionImages] = useState<string[]>([]);
  const [explanation, setExplanation] = useState('');
  // MIPA Formula Toolbar & Smart Word Paste helper state
  const [mipaTab, setMipaTab] = useState<'mat' | 'fis' | 'kim' | 'bio'>('mat');
  const [pasteNotice, setPasteNotice] = useState<string | null>(null);
  const activeFieldRef = useRef<{
    el: HTMLTextAreaElement | HTMLInputElement | null;
    getValue: () => string;
    setValue: (v: string) => void;
    imageTarget?: 'stimulus' | 'question';
  } | null>(null);
  // PG / PGK options
  const [options, setOptions] = useState([
    { id: 'A', text: '' },
    { id: 'B', text: '' },
    { id: 'C', text: '' },
    { id: 'D', text: '' },
    { id: 'E', text: '' },
  ]);
  const [correctOptId, setCorrectOptId] = useState('A');
  const [correctOptIds, setCorrectOptIds] = useState<string[]>(['A', 'B']);
  // BS statements
  const [bsRows, setBsRows] = useState<Array<{ id: string; statement: string; answer: 'Benar' | 'Salah' }>>([
    { id: 'S1', statement: '', answer: 'Benar' },
    { id: 'S2', statement: '', answer: 'Salah' },
    { id: 'S3', statement: '', answer: 'Benar' },
  ]);
  // Matching pairs
  const [matchRows, setMatchRows] = useState<Array<{ id: string; premise: string; response: string }>>([
    { id: '1', premise: '', response: '' },
    { id: '2', premise: '', response: '' },
    { id: '3', premise: '', response: '' },
  ]);
  // Short answer & Essay
  const [shortAnswersText, setShortAnswersText] = useState('');
  const [essaySample, setEssaySample] = useState('');
  const [essayRubric, setEssayRubric] = useState('');
  const [createNewVersion, setCreateNewVersion] = useState(false);
  const [savingManual, setSavingManual] = useState(false);

  // Bulk Import state (Word .docx / PDF / Tagged Text)
  const [bulkText, setBulkText] = useState('');
  const [importDrafts, setImportDrafts] = useState<ParsedDraftQuestion[]>([]);
  const [parsingFile, setParsingFile] = useState(false);
  const [savingImport, setSavingImport] = useState(false);

  // AI Generator state
  const [aiType, setAiType] = useState<CbtQuestionType>('pg');
  const [aiCog, setAiCog] = useState<CbtCognitiveLevel>('HOTS');
  const [aiDifficulty, setAiDifficulty] = useState<CbtDifficultyLevel | 'MIXED'>('MIXED');
  const [aiCount, setAiCount] = useState(5);
  const [aiTopicHint, setAiTopicHint] = useState('');
  const [generatingAi, setGeneratingAi] = useState(false);
  const [aiDrafts, setAiDrafts] = useState<ParsedDraftQuestion[]>([]);
  const [savingAiDrafts, setSavingAiDrafts] = useState(false);

  // Multi-Package Studio state
  const [sessions, setSessions] = useState<CbtExamSession[]>([]);
  const [selectedSessionId, setSelectedSessionId] = useState('');
  const [sessionPackages, setSessionPackages] = useState<SessionPackageWithItems[]>([]);
  const [equivalence, setEquivalence] = useState<CbtPackageEquivalenceReport | null>(null);
  const [activePackageId, setActivePackageId] = useState('');
  const [loadingPackages, setLoadingPackages] = useState(false);
  const [savingPackage, setSavingPackage] = useState(false);

  const loadQuestions = async () => {
    if (isVirtualMode) {
      setLoadingBank(false);
      return;
    }
    setLoadingBank(true);
    try {
      const qs = new URLSearchParams();
      if (tenantId) qs.set('tenantId', tenantId);
      if (filterSubject) qs.set('subject', filterSubject);
      if (filterType) qs.set('type', filterType);
      if (filterDifficulty) qs.set('difficulty', filterDifficulty);
      if (filterStatus) qs.set('status', filterStatus);
      if (mineOnly) qs.set('mineOnly', '1');
      if (searchText.trim()) qs.set('search', searchText.trim());
      const res = await fetch(`/api/cbt/bank/questions?${qs.toString()}`, { credentials: 'include' });
      const json = await res.json().catch(() => null);
      if (res.ok && json?.success) {
        setQuestions(json.questions || []);
      }
    } catch (err) {
      console.error('[CbtQuestionBankStudio] loadQuestions error:', err);
    } finally {
      setLoadingBank(false);
    }
  };

  const loadSessions = async () => {
    if (isVirtualMode) return;
    try {
      const qs = tenantId ? `?tenantId=${encodeURIComponent(tenantId)}` : '';
      const res = await fetch(`/api/cbt/overview${qs}`, { credentials: 'include' });
      const json = await res.json().catch(() => null);
      if (res.ok && json?.success && Array.isArray(json.sessions)) {
        setSessions(json.sessions);
        if (!selectedSessionId && json.sessions.length > 0) {
          setSelectedSessionId(json.sessions[0].id);
        }
      }
    } catch {
      // ignore
    }
  };

  const loadCurriculumAndProta = async () => {
    if (isVirtualMode) return;
    // 1. Load official Kurikulum teachingLoads (Teacher sees own loads; Kurikulum/Panitia sees all school loads)
    try {
      const masterRes = await getMasterCurriculumConfig();
      const masterVal = masterRes.isSuccess ? (masterRes.getValue() as any) : null;
      const rawLoads = Array.isArray(masterVal?.teachingLoads) ? masterVal.teachingLoads : [];
      const scopedLoads: Array<{ subject: string; className: string; teacherId?: string }> = [];
      for (const ld of rawLoads) {
        const subj = String(ld?.subject || '').trim();
        const cls = String(ld?.className || '').trim();
        const tid = ld?.teacherId ? String(ld.teacherId) : '';
        if (!subj) continue;
        if (mode === 'teacher' && profile?.uid && tid && tid !== profile.uid) continue;
        scopedLoads.push({ subject: subj, className: cls, teacherId: tid });
      }
      setCurriculumLoads(scopedLoads);
      if (scopedLoads.length > 0) {
        setMetaSubject((prev) => prev || scopedLoads[0].subject);
        const firstCls = scopedLoads[0].className || '';
        const firstGrade = firstCls.split(/[-\s]/)[0]?.toUpperCase();
        if (firstGrade === 'X' || firstGrade === 'XI' || firstGrade === 'XII') {
          setMetaClassLevel(firstGrade);
          setMetaPhase(firstGrade === 'X' ? 'E' : 'F');
        }
      }
    } catch {
      // ignore
    }

    // 2. Load Prota/Promes TP catalog
    try {
      const snap = await getDocs(collection(db, 'prota_promes'));
      const out: Array<{ id: string; label: string; subject: string; className: string }> = [];
      snap.forEach((docSnap) => {
        const d = docSnap.data() as any;
        if (tenantId && d.tenantId && d.tenantId !== tenantId) return;
        if (mode === 'teacher' && d.teacherId && profile?.uid && d.teacherId !== profile.uid) return;
        const opts = extractProtaTpOptions(d);
        for (const o of opts) {
          out.push({
            id: o.id,
            label: o.label,
            subject: String(d.subject || ''),
            className: String(d.className || ''),
          });
        }
      });
      setProtaTps(out);
      if (out.length > 0) {
        setMetaSubject((prev) => prev || out[0].subject);
      }
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    void loadQuestions();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tenantId, filterSubject, filterType, filterDifficulty, filterStatus, mineOnly, isVirtualMode]);

  useEffect(() => {
    void loadSessions();
    void loadCurriculumAndProta();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tenantId, profile?.uid, isVirtualMode]);

  const loadPackagesForSession = async (sessId: string) => {
    if (!sessId || isVirtualMode) return;
    setLoadingPackages(true);
    try {
      const qs = tenantId ? `?tenantId=${encodeURIComponent(tenantId)}` : '';
      const res = await fetch(`/api/cbt/bank/packages/${encodeURIComponent(sessId)}${qs}`, {
        credentials: 'include',
      });
      const json = await res.json().catch(() => null);
      if (res.ok && json?.success) {
        setSessionPackages(json.packages || []);
        setEquivalence(json.equivalence || null);
        if (json.packages?.length > 0) {
          setActivePackageId((prev) =>
            json.packages.some((p: any) => p.id === prev) ? prev : json.packages[0].id
          );
        }
      }
    } finally {
      setLoadingPackages(false);
    }
  };

  useEffect(() => {
    if (subView === 'packages' && selectedSessionId) {
      void loadPackagesForSession(selectedSessionId);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [subView, selectedSessionId]);

  // Case-insensitive deduplicated subject list prioritized by official Kurikulum teachingLoads
  const subjectChoices = useMemo(() => {
    const map = new Map<string, string>();
    const add = (raw?: string | null) => {
      const clean = String(raw || '').trim();
      if (!clean) return;
      const key = clean.toLowerCase();
      if (!map.has(key)) map.set(key, clean);
    };
    // Priority 1: Kurikulum teachingLoads (canonical spelling, e.g. MATEMATIKA)
    for (const ld of curriculumLoads) add(ld.subject);
    // Priority 2: Explicit availableSubjects prop & Prota/Promes
    for (const s of availableSubjects) add(s);
    for (const t of protaTps) add(t.subject);
    // Priority 3: Existing questions (only if subject wasn't already added in canonical casing)
    for (const q of questions) add(q.subject);
    if (metaSubject) add(metaSubject);
    return Array.from(map.values()).sort((a, b) => a.localeCompare(b, 'id'));
  }, [curriculumLoads, availableSubjects, questions, protaTps, metaSubject]);

  const resetManualEditor = () => {
    setEditingItem(null);
    setCreateNewVersion(false);
    setStimulusText('');
    setStimulusImages([]);
    setQuestionText('');
    setQuestionImages([]);
    setExplanation('');
    setPasteNotice(null);
    setOptions([
      { id: 'A', text: '' },
      { id: 'B', text: '' },
      { id: 'C', text: '' },
      { id: 'D', text: '' },
      { id: 'E', text: '' },
    ]);
    setCorrectOptId('A');
    setCorrectOptIds(['A', 'B']);
    setBsRows([
      { id: 'S1', statement: '', answer: 'Benar' },
      { id: 'S2', statement: '', answer: 'Salah' },
      { id: 'S3', statement: '', answer: 'Benar' },
    ]);
    setMatchRows([
      { id: '1', premise: '', response: '' },
      { id: '2', premise: '', response: '' },
      { id: '3', premise: '', response: '' },
    ]);
    setShortAnswersText('');
    setEssaySample('');
    setEssayRubric('');
  };

  const openEditQuestion = (item: CbtQuestionBankItem, forkVersion = false) => {
    setEditingItem(item);
    setCreateNewVersion(forkVersion || item.usageCount > 0);
    setMetaSubject(item.subject || metaSubject);
    setMetaClassLevel(item.classLevel || 'X');
    setMetaPhase(item.phase || 'E');
    setMetaTpId(item.tpId || '');
    setMetaTpText(item.tpText || '');
    setManualTpMode(Boolean(item.tpText && !item.tpId));
    setQType(item.questionType);
    setCogLevel(item.cognitiveLevel);
    setDifficultyLevel(item.difficultyLevel || 'MEDIUM');
    setDefaultWeight(item.defaultWeight);
    setCurationStatus(item.curationStatus);
    setStimulusText(item.content.stimulusText || '');
    setStimulusImages(Array.isArray(item.content.stimulusImages) ? item.content.stimulusImages : []);
    setQuestionText(item.content.questionText || '');
    setQuestionImages(Array.isArray(item.content.questionImages) ? item.content.questionImages : []);
    setExplanation(item.content.explanation || '');

    if (item.questionType === 'pg' || item.questionType === 'pgk') {
      const existing = item.content.options || [];
      setOptions(
        ['A', 'B', 'C', 'D', 'E'].map((id) => ({
          id,
          text: existing.find((o) => o.id === id)?.text || '',
        }))
      );
      setCorrectOptId(item.answerKey.correctOptionId || 'A');
      setCorrectOptIds(item.answerKey.correctOptionIds || ['A', 'B']);
    } else if (item.questionType === 'bs') {
      const st = item.content.statements || [];
      setBsRows(
        st.length > 0
          ? st.map((s) => ({
              id: s.id,
              statement: s.statement,
              answer: item.answerKey.statementAnswers?.[s.id] === 'Salah' ? 'Salah' : 'Benar',
            }))
          : [{ id: 'S1', statement: '', answer: 'Benar' }]
      );
    } else if (item.questionType === 'matching') {
      const prem = item.content.premises || [];
      const resp = item.content.responses || [];
      const pairs = item.answerKey.correctPairs || {};
      setMatchRows(
        prem.length > 0
          ? prem.map((p, idx) => {
              const rId = pairs[p.id];
              const matchedR = resp.find((r) => r.id === rId) || resp[idx];
              return { id: String(idx + 1), premise: p.text, response: matchedR?.text || '' };
            })
          : [{ id: '1', premise: '', response: '' }]
      );
    } else if (item.questionType === 'short') {
      setShortAnswersText((item.answerKey.acceptedShortAnswers || []).join(' | '));
    } else if (item.questionType === 'essay') {
      setEssaySample(item.answerKey.essaySampleAnswer || '');
      setEssayRubric(item.answerKey.essayRubric || '');
    }

    setAuthorMode('manual');
    setSubView('author');
  };

  const showPasteToast = (msg: string) => {
    setPasteNotice(msg);
    window.setTimeout(() => {
      setPasteNotice((cur) => (cur === msg ? null : cur));
    }, 4500);
  };

  useEffect(() => {
    const s = metaSubject.toLowerCase();
    if (s.includes('fisika') || s.includes('fis')) setMipaTab('fis');
    else if (s.includes('kimia') || s.includes('kim')) setMipaTab('kim');
    else if (s.includes('biologi') || s.includes('bio') || s.includes('ipa')) setMipaTab('bio');
    else setMipaTab('mat');
  }, [metaSubject]);

  const insertTextAtCursor = (
    el: HTMLTextAreaElement | HTMLInputElement | null,
    currentVal: string,
    setVal: (next: string) => void,
    snippet: string
  ) => {
    if (!el) {
      setVal(currentVal ? `${currentVal} ${snippet}` : snippet);
      return;
    }
    const start = el.selectionStart ?? currentVal.length;
    const end = el.selectionEnd ?? currentVal.length;
    const next = currentVal.slice(0, start) + snippet + currentVal.slice(end);
    setVal(next);
    window.requestAnimationFrame(() => {
      try {
        el.focus();
        const pos = start + snippet.length;
        el.setSelectionRange(pos, pos);
      } catch {
        // ignore
      }
    });
  };

  const handleInsertFormulaSnippet = (snippet: string) => {
    const target = activeFieldRef.current;
    if (target) {
      insertTextAtCursor(target.el, target.getValue(), target.setValue, snippet);
    } else {
      setQuestionText((prev) => (prev ? `${prev} ${snippet}` : snippet));
    }
  };

  const handleAttachImageFile = async (file: File | null, target: 'stimulus' | 'question') => {
    if (!file) return;
    try {
      const dataUrl = await compressImageToDataUrl(file);
      if (target === 'stimulus') {
        setStimulusImages((prev) => [...prev.slice(0, 2), dataUrl]);
      } else {
        setQuestionImages((prev) => [...prev.slice(0, 2), dataUrl]);
      }
      showPasteToast(`Gambar berhasil dilampirkan & dikompresi ringan ke ${target === 'stimulus' ? 'Stimulus' : 'Soal'}.`);
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Gagal memproses gambar.' });
    }
  };

  const makeSmartWordPasteHandler =
    (
      getValue: () => string,
      setValue: (next: string) => void,
      imageTarget: 'stimulus' | 'question' = 'question'
    ) =>
    async (e: React.ClipboardEvent<HTMLTextAreaElement | HTMLInputElement>) => {
      const el = e.currentTarget;
      const dt = e.clipboardData;
      if (!dt) return;

      // 1. Direct screenshot / diagram paste (Ctrl+V image)
      if (dt.items && dt.items.length > 0) {
        for (let i = 0; i < dt.items.length; i++) {
          const item = dt.items[i];
          if (item.type && item.type.startsWith('image/')) {
            const imgFile = item.getAsFile();
            if (imgFile) {
              e.preventDefault();
              await handleAttachImageFile(imgFile, imageTarget);
              return;
            }
          }
        }
      }

      // 2. Smart Word / Google Docs / LibreOffice HTML equation & sub/sup paste
      const html = dt.getData('text/html');
      if (
        html &&
        /(?:msEquation|m:oMath|<math\b|<sub\b|<sup\b|vertical-align\s*:\s*(?:super|sub))/i.test(html)
      ) {
        const converted = convertWordClipboardHtmlToKatex(html);
        if (converted.hasRichScience && converted.text) {
          e.preventDefault();
          insertTextAtCursor(el, getValue(), setValue, converted.text);
          const parts: string[] = [];
          if (converted.convertedEquations > 0) parts.push(`${converted.convertedEquations} equation Word`);
          if (converted.convertedScripts > 0) parts.push(`${converted.convertedScripts} pangkat/indeks`);
          showPasteToast(`Otomatis mengonversi ${parts.join(' & ')} dari Word ke rumus KaTeX!`);
        }
      }
    };

  const handleSaveManual = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!metaTpText.trim() && !metaTpId.trim()) {
      setFeedback({
        type: 'err',
        text: 'Tujuan Pembelajaran (TP) / Nama Modul wajib dipilih atau diisi agar soal tertata di Perpustakaan Modul & terhubung ke E-Raport.',
      });
      return;
    }
    setSavingManual(true);
    setFeedback(null);
    try {
      const content: CbtQuestionContent = {
        ...(stimulusText.trim() ? { stimulusText: stimulusText.trim() } : {}),
        ...(stimulusImages.length > 0 ? { stimulusImages } : {}),
        questionText: questionText.trim(),
        ...(questionImages.length > 0 ? { questionImages } : {}),
        ...(explanation.trim() ? { explanation: explanation.trim() } : {}),
      };
      const answerKey: CbtAnswerKey = {};

      if (qType === 'pg') {
        content.options = options.filter((o) => o.text.trim());
        answerKey.correctOptionId = correctOptId;
      } else if (qType === 'pgk') {
        content.options = options.filter((o) => o.text.trim());
        answerKey.correctOptionIds = correctOptIds;
      } else if (qType === 'bs') {
        const cleanRows = bsRows.filter((r) => r.statement.trim());
        content.statements = cleanRows.map((r, i) => ({ id: `S${i + 1}`, statement: r.statement.trim() }));
        content.trueLabel = 'Benar';
        content.falseLabel = 'Salah';
        answerKey.statementAnswers = Object.fromEntries(
          cleanRows.map((r, i) => [`S${i + 1}`, r.answer])
        );
      } else if (qType === 'matching') {
        const cleanRows = matchRows.filter((r) => r.premise.trim() && r.response.trim());
        content.premises = cleanRows.map((r, i) => ({ id: `P${i + 1}`, text: r.premise.trim() }));
        content.responses = cleanRows.map((r, i) => ({ id: `R${i + 1}`, text: r.response.trim() }));
        answerKey.correctPairs = Object.fromEntries(
          cleanRows.map((_, i) => [`P${i + 1}`, `R${i + 1}`])
        );
      } else if (qType === 'short') {
        answerKey.acceptedShortAnswers = shortAnswersText
          .split(/[|;,]/)
          .map((s) => s.trim())
          .filter(Boolean);
      } else if (qType === 'essay') {
        answerKey.essaySampleAnswer = essaySample.trim();
        answerKey.essayRubric = essayRubric.trim();
      }

      const res = await fetch('/api/cbt/bank/questions/save', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          id: editingItem?.id,
          tenantId,
          subject: metaSubject,
          phase: metaPhase,
          classLevel: metaClassLevel,
          tpId: metaTpId || null,
          tpText: metaTpText || null,
          questionType: qType,
          cognitiveLevel: cogLevel,
          difficultyLevel,
          defaultWeight,
          curationStatus,
          content,
          answerKey,
          createNewVersion,
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        throw new Error(json?.error || 'Gagal menyimpan butir soal.');
      }
      setFeedback({
        type: 'ok',
        text: json.versioned
          ? `Versi baru ${json.question.itemCode} (v${json.question.version}) tersimpan tanpa mengubah arsip ujian lama.`
          : `Butir soal ${json.question.itemCode} berhasil disimpan ke Bank Soal Hidup.`,
      });
      resetManualEditor();
      setSubView('bank');
      await loadQuestions();
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Gagal menyimpan soal.' });
    } finally {
      setSavingManual(false);
    }
  };

  const handleUploadWordOrPdf = async (file: File | null) => {
    if (!file) return;
    setParsingFile(true);
    setFeedback(null);
    try {
      // Dynamic import keeps wordQuestionImporter (4,900 lines) out of main bundle!
      const mod = await import('../../domains/cbt/wordQuestionImporter');
      const parsed = await mod.parseWordQuestions(file, 'pilihan_ganda', 1, metaSubject || 'Sumatif Akhir Semester');
      const converted = convertSmadipParsedQuestions(parsed.questions || []);
      setImportDrafts(converted);
      const redHint =
        parsed.redDetectedCount > 0
          ? ` (${parsed.redDetectedCount} kunci jawaban otomatis terdeteksi dari teks merah)`
          : '';
      setFeedback({
        type: converted.length > 0 ? 'ok' : 'err',
        text:
          converted.length > 0
            ? `Berhasil mendeteksi ${converted.length} soal dari "${file.name}"${redHint}. Periksa pratinjau KaTeX di bawah lalu klik Simpan Semua.`
            : 'Tidak ada soal yang terdeteksi dari file tersebut. Gunakan Template Word resmi atau format teks bertag.',
      });
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Gagal membaca file Word/PDF.' });
    } finally {
      setParsingFile(false);
    }
  };

  const handleDownloadWordTemplate = async () => {
    const mod = await import('../../domains/cbt/wordQuestionImporter');
    mod.downloadWordQuestionTemplate(metaSubject || 'Mata Pelajaran');
  };

  const handleParseBulkText = () => {
    const parsed = parseTaggedBulkQuestions(bulkText);
    setImportDrafts(parsed);
    setFeedback({
      type: parsed.length > 0 ? 'ok' : 'err',
      text:
        parsed.length > 0
          ? `Berhasil memparsing ${parsed.length} butir soal dari teks bertag.`
          : 'Format teks belum terdeteksi. Mulai tiap soal dengan tag [PG], [PGK], [BS], [JODOH], [ISIAN], atau [ESAI].',
    });
  };

  const handleCommitBulkImport = async (draftList: ParsedDraftQuestion[], sourceLabel: string) => {
    if (draftList.length === 0) return;
    if (!metaTpText.trim() && !metaTpId.trim()) {
      setFeedback({
        type: 'err',
        text: 'Pilih TP Prota/Promes atau tulis Nama Modul terlebih dahulu di bagian atas sebelum menyimpan soal massal.',
      });
      return;
    }
    setSavingImport(true);
    setSavingAiDrafts(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/cbt/bank/questions/bulk-import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          tenantId,
          subject: metaSubject,
          phase: metaPhase,
          classLevel: metaClassLevel,
          tpId: metaTpId || null,
          tpText: metaTpText || null,
          curationStatus: 'SIAP_UJI',
          questions: draftList,
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        throw new Error(json?.error || 'Gagal menyimpan hasil impor.');
      }
      setFeedback({
        type: 'ok',
        text: `${json.importedCount} butir soal dari ${sourceLabel} berhasil masuk Bank Soal Hidup (${metaSubject}).`,
      });
      setImportDrafts([]);
      setAiDrafts([]);
      setBulkText('');
      setSubView('bank');
      await loadQuestions();
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Gagal menyimpan soal massal.' });
    } finally {
      setSavingImport(false);
      setSavingAiDrafts(false);
    }
  };

  const handleGenerateAiQuestions = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!metaTpText.trim() && !metaTpId.trim()) {
      setFeedback({
        type: 'err',
        text: 'Tujuan Pembelajaran (TP) / Nama Modul wajib dipilih atau diisi terlebih dahulu sebelum menghasilkan soal AI agar butir soal presisi dan kuota AI tidak terbuang.',
      });
      return;
    }
    setGeneratingAi(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/cbt/bank/ai-generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          tenantId,
          subject: metaSubject,
          classLevel: metaClassLevel,
          phase: metaPhase,
          tpText: metaTpText,
          topicHint: aiTopicHint,
          questionType: aiType,
          cognitiveLevel: aiCog,
          difficultyLevel: aiDifficulty,
          count: aiCount,
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        throw new Error(json?.error || 'Gagal menghasilkan draf soal AI.');
      }
      setAiDrafts(json.drafts || []);
      const diffLabel =
        aiDifficulty === 'MIXED'
          ? 'Campuran Proporsional'
          : CBT_DIFFICULTY_LEVEL_META[aiDifficulty].label;
      setFeedback({
        type: 'ok',
        text: `AI (${json.model}) menghasilkan ${json.drafts?.length || 0} draf soal ${CBT_QUESTION_TYPE_META[aiType].shortLabel} (${aiCog} • ${diffLabel}). Silakan kurasi lalu klik Simpan ke Bank Soal.`,
      });
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Gagal memanggil AI Generator.' });
    } finally {
      setGeneratingAi(false);
    }
  };

  const handleQuickStatus = async (item: CbtQuestionBankItem, nextStatus: CbtCurationStatus) => {
    const res = await fetch(`/api/cbt/bank/questions/${encodeURIComponent(item.id)}/status`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ tenantId, status: nextStatus }),
    });
    if (res.ok) {
      setQuestions((prev) =>
        prev.map((q) => (q.id === item.id ? { ...q, curationStatus: nextStatus } : q))
      );
    }
  };

  const handleDeleteQuestion = async (item: CbtQuestionBankItem) => {
    if (!window.confirm(`Hapus butir soal ${item.itemCode}?`)) return;
    const qs = tenantId ? `?tenantId=${encodeURIComponent(tenantId)}` : '';
    const res = await fetch(`/api/cbt/bank/questions/${encodeURIComponent(item.id)}${qs}`, {
      method: 'DELETE',
      credentials: 'include',
    });
    const json = await res.json().catch(() => null);
    if (!res.ok || !json?.success) {
      setFeedback({ type: 'err', text: json?.error || 'Gagal menghapus soal.' });
      return;
    }
    setQuestions((prev) => prev.filter((q) => q.id !== item.id));
  };

  const moduleShelves = useMemo(() => groupQuestionsIntoTpModules(questions), [questions]);
  const selectedShelf: CbtQuestionModuleShelf | null = useMemo(
    () => moduleShelves.find((s) => s.key === selectedShelfKey) || null,
    [moduleShelves, selectedShelfKey]
  );

  const visibleBankQuestions = useMemo(() => {
    if (bankViewMode === 'library' && selectedShelf) {
      return selectedShelf.questions;
    }
    return questions;
  }, [bankViewMode, selectedShelf, questions]);

  const packagePickerQuestions = useMemo(() => {
    if (!pkgFilterShelfKey) return questions;
    const shelf = moduleShelves.find((s) => s.key === pkgFilterShelfKey);
    return shelf ? shelf.questions : questions;
  }, [pkgFilterShelfKey, moduleShelves, questions]);

  const matchingProtaTps = useMemo(() => {
    const subL = metaSubject.trim().toLowerCase();
    const clsL = metaClassLevel.trim().toLowerCase();
    return protaTps.filter((tp) => {
      const subMatch = !subL || !tp.subject || tp.subject.toLowerCase().includes(subL) || subL.includes(tp.subject.toLowerCase());
      const clsMatch = !clsL || !tp.className || tp.className.toLowerCase().startsWith(clsL);
      return subMatch && clsMatch;
    });
  }, [protaTps, metaSubject, metaClassLevel]);

  const otherProtaTps = useMemo(() => {
    const matchIds = new Set(matchingProtaTps.map((t) => t.id));
    return protaTps.filter((t) => !matchIds.has(t.id));
  }, [protaTps, matchingProtaTps]);

  const handleOpenAddInShelf = (shelf: CbtQuestionModuleShelf) => {
    resetManualEditor();
    setMetaSubject(shelf.subject);
    setMetaClassLevel(shelf.classLevel || 'X');
    setMetaPhase(shelf.phase || 'E');
    if (!shelf.isUnlinkedTp) {
      setMetaTpId(shelf.tpId || '');
      setMetaTpText(shelf.tpLabel);
      setManualTpMode(!shelf.tpId);
    }
    setAuthorMode('manual');
    setSubView('author');
  };

  const handleAssignUnlinkedShelfTp = async (shelf: CbtQuestionModuleShelf) => {
    const targetText = bulkAssignTpText.trim();
    if (!targetText) {
      setFeedback({ type: 'err', text: 'Pilih TP Prota atau ketik nama Modul terlebih dahulu.' });
      return;
    }
    setBulkAssigningTp(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/cbt/bank/questions/assign-tp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          tenantId,
          questionIds: shelf.questions.map((q) => q.id),
          tpId: bulkAssignTpId || null,
          tpText: targetText,
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        throw new Error(json?.error || 'Gagal menautkan TP ke soal.');
      }
      setFeedback({
        type: 'ok',
        text: `${json.updatedCount} soal berhasil dirapikan ke Rak Modul "${targetText}".`,
      });
      setBulkAssignTpId('');
      setBulkAssignTpText('');
      setSelectedShelfKey(null);
      await loadQuestions();
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Gagal menautkan TP.' });
    } finally {
      setBulkAssigningTp(false);
    }
  };

  // Multi-Package actions
  const activePkg = sessionPackages.find((p) => p.id === activePackageId) || null;
  const activePkgQuestionIds = useMemo(
    () => new Set((activePkg?.items || []).map((i) => i.questionId)),
    [activePkg]
  );

  const handleAddPackage = async () => {
    if (!selectedSessionId) return;
    setSavingPackage(true);
    try {
      const res = await fetch(`/api/cbt/bank/packages/${encodeURIComponent(selectedSessionId)}/add-package`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ tenantId }),
      });
      const json = await res.json().catch(() => null);
      if (res.ok && json?.success) {
        setSessionPackages(json.packages || []);
        setEquivalence(json.equivalence || null);
      } else {
        setFeedback({ type: 'err', text: json?.error || 'Gagal menambah paket.' });
      }
    } finally {
      setSavingPackage(false);
    }
  };

  const handleToggleQuestionInActivePackage = async (q: CbtQuestionBankItem) => {
    if (!selectedSessionId || !activePkg) return;
    setSavingPackage(true);
    try {
      const exists = activePkg.items.some((i) => i.questionId === q.id);
      const nextItems = exists
        ? activePkg.items
            .filter((i) => i.questionId !== q.id)
            .map((i) => ({ questionId: i.questionId, weightOverride: i.weightOverride }))
        : [
            ...activePkg.items.map((i) => ({ questionId: i.questionId, weightOverride: i.weightOverride })),
            { questionId: q.id, weightOverride: null },
          ];
      const res = await fetch(`/api/cbt/bank/packages/${encodeURIComponent(selectedSessionId)}/save-items`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ tenantId, packageId: activePkg.id, items: nextItems }),
      });
      const json = await res.json().catch(() => null);
      if (res.ok && json?.success) {
        setSessionPackages(json.packages || []);
        setEquivalence(json.equivalence || null);
      }
    } finally {
      setSavingPackage(false);
    }
  };

  const renderDraftPreviewCard = (d: ParsedDraftQuestion, idx: number) => {
    const dMeta = CBT_DIFFICULTY_LEVEL_META[d.difficultyLevel || 'MEDIUM'];
    return (
    <div key={idx} className="p-3.5 rounded-xl border border-gray-200 bg-white space-y-2 text-xs">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="font-black text-gray-800">#{idx + 1}</span>
        <span className={`px-2 py-0.5 rounded-full border font-bold text-[10px] ${CBT_QUESTION_TYPE_META[d.questionType].badgeClass}`}>
          {CBT_QUESTION_TYPE_META[d.questionType].label}
        </span>
        <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 font-bold text-[10px]">
          {d.cognitiveLevel} • Bobot {d.defaultWeight}
        </span>
        <span className={`px-2 py-0.5 rounded-full border font-bold text-[10px] ${dMeta.badgeClass}`}>
          {dMeta.label}
        </span>
      </div>
      {d.content.stimulusText && (
        <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-slate-700">
          <ScienceRichText text={d.content.stimulusText} />
        </div>
      )}
      <div className="font-semibold text-gray-900">
        <ScienceRichText text={d.content.questionText} />
      </div>
      {d.content.options && d.content.options.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1 pt-1">
          {d.content.options.map((o) => {
            const isKey =
              d.questionType === 'pg'
                ? d.answerKey.correctOptionId === o.id
                : (d.answerKey.correctOptionIds || []).includes(o.id);
            return (
              <div
                key={o.id}
                className={`px-2.5 py-1 rounded-lg border flex items-start gap-1.5 ${
                  isKey ? 'bg-emerald-50 border-emerald-300 text-emerald-900 font-semibold' : 'bg-gray-50 border-gray-200'
                }`}
              >
                <span className="font-bold">{o.id}.</span>
                <ScienceRichText text={o.text} />
              </div>
            );
          })}
        </div>
      )}
      {d.content.statements && d.content.statements.length > 0 && (
        <div className="space-y-1 pt-1">
          {d.content.statements.map((st) => (
            <div key={st.id} className="flex items-center justify-between bg-gray-50 px-2.5 py-1 rounded border border-gray-200">
              <ScienceRichText text={st.statement} />
              <span className="font-bold text-emerald-700 ml-2 shrink-0">
                {d.answerKey.statementAnswers?.[st.id] || 'Benar'}
              </span>
            </div>
          ))}
        </div>
      )}
      {d.questionType === 'short' && (
        <div className="text-emerald-800 font-semibold">
          Kunci Diterima: {(d.answerKey.acceptedShortAnswers || []).join(' / ') || '-'}
        </div>
      )}
      {d.questionType === 'essay' && (
        <div className="text-slate-700 bg-rose-50/50 border border-rose-200 rounded p-2">
          <strong>Rubrik Esai:</strong> {d.answerKey.essayRubric || '-'}
        </div>
      )}
    </div>
    );
  };

  return (
    <div className="space-y-5">
      {isVirtualMode && (
        <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 text-amber-600" />
          <span>Bank Soal Hidup CBT tersimpan di MySQL Live (`cbt_question_bank`). Nonaktifkan Sandbox untuk menyimpan data nyata.</span>
        </div>
      )}

      {/* Top Sub-Navigation */}
      <div className="bg-white rounded-2xl border border-neutral-900/[0.08] p-4 flex flex-col md:flex-row md:items-center justify-between gap-3 shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
        <div>
          <h3 className="text-base sm:text-lg font-semibold text-neutral-900 flex items-center gap-2">
            <BookOpen className="w-4 h-4 text-neutral-500" strokeWidth={1.5} />
            Bank Soal Hidup &amp; Studio Multi-Paket CBT
          </h3>
          <p className="text-xs text-neutral-500 mt-0.5">
            6 tipe soal AKM, rumus KaTeX, impor Word, AI berbasis TP, dan penyusunan Multi-Paket A/B/C
          </p>
        </div>
        <div className="flex bg-neutral-100 border border-neutral-900/[0.06] p-1 rounded-lg gap-1 self-start md:self-auto overflow-x-auto">
          <button
            type="button"
            onClick={() => setSubView('bank')}
            className={`px-3 py-1.5 rounded-md text-xs font-medium flex items-center gap-1.5 whitespace-nowrap transition-colors duration-150 ${
              subView === 'bank' ? 'bg-white text-neutral-900 shadow-[0_1px_2px_rgba(0,0,0,0.05)]' : 'text-neutral-600 hover:text-neutral-900'
            }`}
          >
            <BookOpen className={`w-3.5 h-3.5 ${subView === 'bank' ? 'text-blue-700' : 'text-neutral-500'}`} strokeWidth={1.5} />
            <span>Bank soal <span className="font-mono tabular-nums">({questions.length})</span></span>
          </button>
          <button
            type="button"
            onClick={() => {
              resetManualEditor();
              setSubView('author');
            }}
            className={`px-3 py-1.5 rounded-md text-xs font-medium flex items-center gap-1.5 whitespace-nowrap transition-colors duration-150 ${
              subView === 'author' ? 'bg-neutral-900 text-white' : 'text-neutral-600 hover:text-neutral-900'
            }`}
          >
            <Plus className="w-3.5 h-3.5" strokeWidth={1.5} />
            Buat / Impor / AI
          </button>
          <button
            type="button"
            onClick={() => setSubView('packages')}
            className={`px-3 py-1.5 rounded-md text-xs font-medium flex items-center gap-1.5 whitespace-nowrap transition-colors duration-150 ${
              subView === 'packages' ? 'bg-neutral-900 text-white' : 'text-neutral-600 hover:text-neutral-900'
            }`}
          >
            <Layers className="w-3.5 h-3.5" strokeWidth={1.5} />
            Multi-Paket A/B/C
          </button>
          <button
            type="button"
            onClick={() => setSubView('analytics')}
            className={`px-3 py-1.5 rounded-md text-xs font-medium flex items-center gap-1.5 whitespace-nowrap transition-colors duration-150 ${
              subView === 'analytics' ? 'bg-neutral-900 text-white' : 'text-neutral-600 hover:text-neutral-900'
            }`}
          >
            <BarChart3 className="w-3.5 h-3.5" strokeWidth={1.5} />
            Hasil &amp; Psikometri
          </button>
        </div>
      </div>

      {feedback && (
        <div
          className={`p-3.5 rounded-xl border text-xs font-medium flex items-start justify-between gap-2 ${
            feedback.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200/80 text-emerald-900'
              : 'bg-red-50 border-red-200/80 text-red-900'
          }`}
        >
          <div className="flex items-start gap-2">
            {feedback.type === 'ok' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-700" strokeWidth={1.5} />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-700" strokeWidth={1.5} />
            )}
            <span>{feedback.text}</span>
          </div>
          <button type="button" onClick={() => setFeedback(null)} className="opacity-60 hover:opacity-100" aria-label="Tutup pesan">
            <X className="w-4 h-4" strokeWidth={1.5} />
          </button>
        </div>
      )}

      {/* =================================================================
          VIEW 1: LIVING ITEM BANK LIST
         ================================================================= */}
      {subView === 'bank' && (
        <div className="bg-white rounded-2xl border border-neutral-900/[0.08] overflow-hidden shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
          <div className="p-4 border-b border-neutral-900/[0.06] flex flex-wrap items-center gap-2 bg-neutral-50/70">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" strokeWidth={1.5} />
              <input
                type="text"
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && void loadQuestions()}
                placeholder="Cari kode soal, pertanyaan, TP, atau guru"
                className="w-full pl-9 pr-3 py-2 border border-neutral-300 rounded-lg text-xs bg-white focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
            </div>
            <select
              value={filterSubject}
              onChange={(e) => setFilterSubject(e.target.value)}
              className="border border-neutral-300 rounded-lg px-3 py-2 text-xs bg-white text-neutral-800"
            >
              <option value="">Semua mapel</option>
              {subjectChoices.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
            <select
              value={filterType}
              onChange={(e) => setFilterType(e.target.value)}
              className="border border-neutral-300 rounded-lg px-3 py-2 text-xs bg-white text-neutral-800"
            >
              <option value="">Semua tipe (6 AKM)</option>
              {Object.entries(CBT_QUESTION_TYPE_META).map(([k, m]) => (
                <option key={k} value={k}>{m.code} {m.shortLabel}</option>
              ))}
            </select>
            <select
              value={filterDifficulty}
              onChange={(e) => setFilterDifficulty(e.target.value)}
              className="border border-neutral-300 rounded-lg px-3 py-2 text-xs bg-white text-neutral-800"
            >
              <option value="">Semua kesulitan</option>
              <option value="EASY">Mudah</option>
              <option value="MEDIUM">Sedang</option>
              <option value="HARD">Sukar</option>
            </select>
            <select
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value)}
              className="border border-neutral-300 rounded-lg px-3 py-2 text-xs bg-white text-neutral-800"
            >
              <option value="">Semua status</option>
              {Object.entries(CBT_CURATION_STATUS_META).map(([k, m]) => (
                <option key={k} value={k}>{m.label}</option>
              ))}
            </select>
            {mode === 'committee' && (
              <label className="inline-flex items-center gap-1.5 text-xs font-medium text-neutral-700 px-2">
                <input
                  type="checkbox"
                  checked={mineOnly}
                  onChange={(e) => setMineOnly(e.target.checked)}
                  className="rounded border-neutral-300 text-blue-700"
                />
                Soal saya saja
              </label>
            )}
            <div className="flex items-center bg-white border border-neutral-300 rounded-lg p-0.5 text-xs font-medium">
              <button
                type="button"
                onClick={() => {
                  setBankViewMode('library');
                  setSelectedShelfKey(null);
                }}
                className={`px-2.5 py-1.5 rounded-md inline-flex items-center gap-1.5 transition-colors duration-150 ${
                  bankViewMode === 'library'
                    ? 'bg-neutral-900 text-white'
                    : 'text-neutral-600 hover:text-neutral-900'
                }`}
                title="Tampilan Perpustakaan Rak Modul / TP"
              >
                <LayoutGrid className="w-3.5 h-3.5" strokeWidth={1.5} />
                <span>Rak modul <span className="font-mono tabular-nums">({moduleShelves.length})</span></span>
              </button>
              <button
                type="button"
                onClick={() => setBankViewMode('list')}
                className={`px-2.5 py-1.5 rounded-md inline-flex items-center gap-1.5 transition-colors duration-150 ${
                  bankViewMode === 'list'
                    ? 'bg-neutral-900 text-white'
                    : 'text-neutral-600 hover:text-neutral-900'
                }`}
                title="Daftar semua butir soal sekaligus"
              >
                <List className="w-3.5 h-3.5" strokeWidth={1.5} />
                <span>Semua</span>
              </button>
            </div>
            <button
              type="button"
              onClick={() => void loadQuestions()}
              className="p-2 rounded-lg border border-neutral-300 bg-white hover:bg-neutral-50 text-neutral-600 transition-colors duration-150"
              title="Muat ulang"
              aria-label="Muat ulang daftar soal"
            >
              <RefreshCw className={`w-4 h-4 ${loadingBank ? 'animate-spin' : ''}`} strokeWidth={1.5} />
            </button>
          </div>

          {loadingBank ? (
            <div className="p-10 text-center text-sm text-gray-500">Memuat Perpustakaan Bank Soal Hidup...</div>
          ) : questions.length === 0 ? (
            <div className="p-12 text-center space-y-3">
              <BookOpen className="w-10 h-10 text-gray-300 mx-auto" />
              <p className="text-sm font-bold text-gray-700">Bank Soal Masih Kosong</p>
              <p className="text-xs text-gray-500 max-w-md mx-auto">
                Mulai susun soal manual 6 tipe AKM, impor file Word (`.docx`) soal lama Anda, atau gunakan Generator
                Soal AI berbasis TP Prota/Promes.
              </p>
              <button
                type="button"
                onClick={() => setSubView('author')}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold"
              >
                <Plus className="w-4 h-4" />
                Buat atau Impor Soal Pertama
              </button>
            </div>
          ) : bankViewMode === 'library' && !selectedShelf ? (
            <div className="p-4 sm:p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-gray-600">
                <span>
                  Menampilkan <strong>{moduleShelves.length} Rak Modul / TP</strong> ({questions.length} total butir soal).
                  Klik salah satu kartu modul untuk melihat &amp; mengelola isi soalnya.
                </span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                {moduleShelves.map((shelf) => (
                  <div
                    key={shelf.key}
                    onClick={() => setSelectedShelfKey(shelf.key)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setSelectedShelfKey(shelf.key);
                      }
                    }}
                    className={`group rounded-2xl border p-4 text-left cursor-pointer transition-all hover:shadow-md flex flex-col justify-between gap-3 ${
                      shelf.isUnlinkedTp
                        ? 'bg-amber-50/60 border-amber-300 hover:border-amber-400'
                        : 'bg-white border-gray-200 hover:border-indigo-400'
                    }`}
                  >
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <div
                            className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                              shelf.isUnlinkedTp
                                ? 'bg-amber-100 text-amber-700'
                                : 'bg-indigo-50 text-indigo-600 group-hover:bg-indigo-600 group-hover:text-white transition-colors'
                            }`}
                          >
                            <FolderOpen className="w-4 h-4" />
                          </div>
                          <div className="min-w-0">
                            <div className="text-[11px] font-extrabold text-indigo-700 truncate">
                              {shelf.subject} • Kelas {shelf.classLevel} (Fase {shelf.phase})
                            </div>
                            <div className="text-[10px] text-gray-500">
                              Update {shelf.updatedAt ? new Date(shelf.updatedAt).toLocaleDateString('id-ID') : '-'}
                            </div>
                          </div>
                        </div>
                        <span className="px-2.5 py-1 rounded-full bg-slate-900 text-white text-[11px] font-black shrink-0">
                          {shelf.questionCount} soal
                        </span>
                      </div>

                      <h4
                        className={`text-sm font-extrabold leading-snug line-clamp-2 ${
                          shelf.isUnlinkedTp ? 'text-amber-950' : 'text-gray-900 group-hover:text-indigo-700'
                        }`}
                      >
                        {shelf.tpLabel}
                      </h4>
                    </div>

                    <div className="space-y-1.5 pt-2 border-t border-gray-100 text-[10px] font-bold">
                      <div className="flex flex-wrap gap-1">
                        <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                          LOTS {shelf.lotsCount} • MOTS {shelf.motsCount} • HOTS {shelf.hotsCount}
                        </span>
                        <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200">
                          Mudah {shelf.easyCount} • Sedang {shelf.mediumCount} • Sukar {shelf.hardCount}
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-[11px] pt-1">
                        <span className="text-gray-500">
                          Siap Uji: <strong className="text-blue-700">{shelf.readyCount}</strong>
                          {shelf.goldCount > 0 && (
                            <> • Emas: <strong className="text-emerald-700">{shelf.goldCount}</strong></>
                          )}
                          {shelf.cooldownCount > 0 && (
                            <> • Cooldown: <strong className="text-amber-700">{shelf.cooldownCount}</strong></>
                          )}
                        </span>
                        <span className="text-indigo-600 font-extrabold group-hover:translate-x-0.5 transition-transform">
                          Buka Isi →
                        </span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div>
              {bankViewMode === 'library' && selectedShelf && (
                <div className="p-4 border-b border-indigo-100 bg-indigo-50/50 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <button
                        type="button"
                        onClick={() => setSelectedShelfKey(null)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-white border border-gray-300 hover:bg-gray-50 text-xs font-bold text-gray-700 shrink-0"
                      >
                        <ArrowLeft className="w-3.5 h-3.5" />
                        Perpustakaan Modul
                      </button>
                      <div className="min-w-0">
                        <div className="text-[11px] font-extrabold text-indigo-700">
                          {selectedShelf.subject} • Kelas {selectedShelf.classLevel} • {selectedShelf.questionCount} Butir Soal
                        </div>
                        <h4 className="text-sm font-black text-gray-900 truncate">{selectedShelf.tpLabel}</h4>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleOpenAddInShelf(selectedShelf)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-xs shrink-0"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Tambah Soal ke Modul Ini
                    </button>
                  </div>

                  {selectedShelf.isUnlinkedTp && (
                    <div className="p-3 rounded-xl bg-amber-50 border border-amber-300 flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-bold text-amber-950">
                        Rapikan {selectedShelf.questionCount} soal ini ke Modul / TP:
                      </span>
                      <select
                        value={bulkAssignTpId}
                        onChange={(e) => {
                          const id = e.target.value;
                          setBulkAssignTpId(id);
                          const found = protaTps.find((t) => t.id === id);
                          if (found) setBulkAssignTpText(found.label);
                        }}
                        className="border border-amber-300 rounded-lg px-2.5 py-1.5 text-xs bg-white max-w-xs"
                      >
                        <option value="">-- Pilih dari TP Prota (Opsional) --</option>
                        {protaTps.map((tp) => (
                          <option key={tp.id} value={tp.id}>
                            [{tp.subject} {tp.className}] {tp.label.slice(0, 80)}
                          </option>
                        ))}
                      </select>
                      <input
                        type="text"
                        value={bulkAssignTpText}
                        onChange={(e) => {
                          setBulkAssignTpId('');
                          setBulkAssignTpText(e.target.value);
                        }}
                        placeholder="Atau ketik nama Modul / TP..."
                        className="flex-1 min-w-[180px] border border-amber-300 rounded-lg px-2.5 py-1.5 text-xs bg-white"
                      />
                      <button
                        type="button"
                        disabled={bulkAssigningTp || !bulkAssignTpText.trim()}
                        onClick={() => void handleAssignUnlinkedShelfTp(selectedShelf)}
                        className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white font-bold"
                      >
                        {bulkAssigningTp ? 'Menautkan...' : 'Tautkan Semua'}
                      </button>
                    </div>
                  )}
                </div>
              )}

              <div className="divide-y divide-gray-100">
              {visibleBankQuestions.map((q) => {
                const tMeta = CBT_QUESTION_TYPE_META[q.questionType];
                const sMeta = CBT_CURATION_STATUS_META[q.curationStatus];
                const cooldown = isItemInCooldown(q);
                return (
                  <div key={q.id} className="p-4 sm:p-5 hover:bg-slate-50/60 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono text-xs font-black text-slate-800 bg-slate-100 border border-slate-200 px-2 py-0.5 rounded">
                          {q.itemCode} • v{q.version}
                        </span>
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${tMeta.badgeClass}`}>
                          {tMeta.code} {tMeta.shortLabel}
                        </span>
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-gray-100 text-gray-700 border border-gray-200">
                          {q.subject} • Kls {q.classLevel} • {q.cognitiveLevel} • Bobot {q.defaultWeight}
                        </span>
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${CBT_DIFFICULTY_LEVEL_META[q.difficultyLevel || 'MEDIUM'].badgeClass}`}>
                          {CBT_DIFFICULTY_LEVEL_META[q.difficultyLevel || 'MEDIUM'].label}
                        </span>
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${sMeta.badgeClass}`}>
                          {sMeta.label}
                        </span>
                        {cooldown && (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-300 inline-flex items-center gap-1">
                            <AlertTriangle className="w-3 h-3" />
                            Dipakai {q.usageCount}× (Cooldown)
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5">
                        {q.curationStatus !== 'SIAP_UJI' && q.curationStatus !== 'SOAL_EMAS' && (
                          <button
                            type="button"
                            onClick={() => void handleQuickStatus(q, 'SIAP_UJI')}
                            className="px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 text-[11px] font-bold"
                          >
                            Tandai Siap Uji
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => openEditQuestion(q, false)}
                          className="p-1.5 rounded-lg border border-gray-200 hover:bg-blue-50 text-blue-700"
                          title={q.usageCount > 0 ? 'Revisi sebagai Versi Baru' : 'Edit Soal'}
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditQuestion(q, true)}
                          className="p-1.5 rounded-lg border border-gray-200 hover:bg-indigo-50 text-indigo-700"
                          title="Buat Versi Baru (v+1)"
                        >
                          <GitBranch className="w-3.5 h-3.5" />
                        </button>
                        {q.usageCount === 0 && (
                          <button
                            type="button"
                            onClick={() => void handleDeleteQuestion(q)}
                            className="p-1.5 rounded-lg border border-gray-200 hover:bg-rose-50 text-rose-600"
                            title="Hapus Draft"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    {q.tpText && (
                      <div className="text-[11px] text-indigo-700 bg-indigo-50/60 border border-indigo-100 rounded-lg px-2.5 py-1">
                        <strong>TP:</strong> {q.tpText}
                      </div>
                    )}

                    {q.content.stimulusText && (
                      <div className="text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-2">
                        <ScienceRichText text={q.content.stimulusText} />
                        {q.content.stimulusImages && q.content.stimulusImages.length > 0 && (
                          <div className="flex flex-wrap gap-2">
                            {q.content.stimulusImages.map((src, i) => (
                              <img key={i} src={src} alt="Stimulus" className="max-h-36 rounded-lg border border-slate-200 bg-white" />
                            ))}
                          </div>
                        )}
                      </div>
                    )}

                    <div className="text-sm font-medium text-gray-900 space-y-2">
                      <ScienceRichText text={q.content.questionText} />
                      {q.content.questionImages && q.content.questionImages.length > 0 && (
                        <div className="flex flex-wrap gap-2">
                          {q.content.questionImages.map((src, i) => (
                            <img key={i} src={src} alt="Gambar Soal" className="max-h-40 rounded-lg border border-gray-200 bg-white" />
                          ))}
                        </div>
                      )}
                    </div>

                    {q.content.options && q.content.options.length > 0 && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs">
                        {q.content.options.map((o) => {
                          const isKey =
                            q.questionType === 'pg'
                              ? q.answerKey.correctOptionId === o.id
                              : (q.answerKey.correctOptionIds || []).includes(o.id);
                          return (
                            <div
                              key={o.id}
                              className={`px-2.5 py-1.5 rounded-lg border flex items-start gap-1.5 ${
                                isKey
                                  ? 'bg-emerald-50 border-emerald-300 text-emerald-900 font-semibold'
                                  : 'bg-white border-gray-200 text-gray-700'
                              }`}
                            >
                              <span className="font-bold">{o.id}.</span>
                              <ScienceRichText text={o.text} />
                            </div>
                          );
                        })}
                      </div>
                    )}

                    <div className="text-[11px] text-gray-400 flex items-center justify-between pt-1">
                      <span>Penyusun: {q.createdByName || '-'}</span>
                      <span>Terakhir diubah: {new Date(q.updatedAt).toLocaleDateString('id-ID')}</span>
                    </div>
                  </div>
                );
              })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* =================================================================
          VIEW 2: 3 INPUT CHANNELS (MANUAL 6 AKM + WORD/TEXT IMPORT + AI TP)
         ================================================================= */}
      {subView === 'author' && (
        <div className="bg-white rounded-2xl border border-gray-200 overflow-hidden shadow-xs">
          {/* Shared Metadata Header */}
          <div className="p-4 border-b border-gray-100 bg-slate-50 grid grid-cols-1 sm:grid-cols-4 gap-3">
            <div>
              <div className="flex items-center justify-between gap-1 mb-1">
                <label className="block text-[11px] font-bold text-gray-700">
                  Mata Pelajaran {curriculumLoads.length > 0 && <span className="text-emerald-700">(Kurikulum)</span>}
                </label>
                {subjectChoices.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setManualSubjectMode((v) => !v)}
                    className="text-[10px] font-bold text-indigo-600 hover:underline"
                  >
                    {manualSubjectMode ? 'Pilih Daftar' : 'Ketik Lain'}
                  </button>
                )}
              </div>
              {manualSubjectMode || subjectChoices.length === 0 ? (
                <input
                  type="text"
                  value={metaSubject}
                  onChange={(e) => setMetaSubject(e.target.value)}
                  className="w-full border border-gray-300 rounded-xl px-3 py-2 text-xs font-semibold bg-white"
                  placeholder="Mis. MATEMATIKA"
                />
              ) : (
                <select
                  value={
                    subjectChoices.find((s) => s.toLowerCase() === metaSubject.trim().toLowerCase()) ||
                    metaSubject
                  }
                  onChange={(e) => setMetaSubject(e.target.value)}
                  className="w-full border border-gray-300 rounded-xl px-3 py-2 text-xs font-bold bg-white text-gray-900"
                >
                  <option value="">-- Pilih Mapel Kurikulum --</option>
                  {subjectChoices.map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
              )}
            </div>
            <div>
              <label className="block text-[11px] font-bold text-gray-700 mb-1">Kelas &amp; Fase</label>
              <div className="flex gap-1.5">
                <select
                  value={metaClassLevel}
                  onChange={(e) => {
                    const cls = e.target.value;
                    setMetaClassLevel(cls);
                    setMetaPhase(cls === 'X' ? 'E' : 'F');
                  }}
                  className="flex-1 border border-gray-300 rounded-xl px-2.5 py-2 text-xs font-semibold bg-white"
                >
                  <option value="X">Kelas X</option>
                  <option value="XI">Kelas XI</option>
                  <option value="XII">Kelas XII</option>
                </select>
                <select
                  value={metaPhase}
                  onChange={(e) => setMetaPhase(e.target.value)}
                  className="w-20 border border-gray-300 rounded-xl px-2 py-2 text-xs font-semibold bg-white"
                >
                  {['A', 'B', 'C', 'D', 'E', 'F'].map((ph) => (
                    <option key={ph} value={ph}>Fase {ph}</option>
                  ))}
                </select>
              </div>
            </div>
            <div className="sm:col-span-2">
              <div className="flex items-center justify-between gap-2 mb-1">
                <label className="block text-[11px] font-bold text-gray-700">
                  Tujuan Pembelajaran (TP) / Modul <span className="text-rose-600">* Wajib (Rak Library &amp; E-Raport)</span>
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setManualTpMode((v) => !v);
                    setMetaTpId('');
                  }}
                  className="text-[10px] font-bold text-indigo-600 hover:underline"
                >
                  {manualTpMode ? 'Pilih dari Prota/Promes' : '+ Tulis Modul/TP Manual'}
                </button>
              </div>
              {manualTpMode ? (
                <input
                  type="text"
                  required
                  value={metaTpText}
                  onChange={(e) => {
                    setMetaTpId('');
                    setMetaTpText(e.target.value);
                  }}
                  placeholder="Contoh: Bab 4 Trigonometri — Perbandingan Trigonometri Sudut Lancip"
                  className="w-full border border-indigo-300 rounded-xl px-3 py-2 text-xs font-semibold bg-white"
                />
              ) : (
                <select
                  required
                  value={metaTpId}
                  onChange={(e) => {
                    const id = e.target.value;
                    if (id === '__MANUAL__') {
                      setManualTpMode(true);
                      setMetaTpId('');
                      return;
                    }
                    setMetaTpId(id);
                    const found = protaTps.find((t) => t.id === id);
                    setMetaTpText(found?.label || '');
                  }}
                  className={`w-full border rounded-xl px-3 py-2 text-xs font-semibold bg-white ${
                    metaTpText ? 'border-emerald-300' : 'border-amber-300'
                  }`}
                >
                  <option value="">-- Wajib Pilih TP dari Prota/Promes --</option>
                  {matchingProtaTps.length > 0 && (
                    <optgroup label={`TP Prota ${metaSubject} Kelas ${metaClassLevel} (${matchingProtaTps.length})`}>
                      {matchingProtaTps.map((tp) => (
                        <option key={tp.id} value={tp.id}>
                          {tp.label.slice(0, 120)}
                        </option>
                      ))}
                    </optgroup>
                  )}
                  {otherProtaTps.length > 0 && (
                    <optgroup label="TP Prota Mapel / Kelas Lainnya">
                      {otherProtaTps.map((tp) => (
                        <option key={tp.id} value={tp.id}>
                          [{tp.subject} {tp.className}] {tp.label.slice(0, 100)}
                        </option>
                      ))}
                    </optgroup>
                  )}
                  <option value="__MANUAL__">+ Prota belum ada? Tulis Nama Modul / TP Manual...</option>
                </select>
              )}
            </div>
          </div>

          {/* 3 Input Channel Tabs */}
          <div className="flex border-b border-gray-200 px-4 pt-2 gap-1 bg-white">
            {[
              { id: 'manual', icon: <Edit3 className="w-3.5 h-3.5" />, label: editingItem ? `Edit ${editingItem.itemCode}` : '1. Editor Manual (6 Tipe AKM)' },
              { id: 'import', icon: <Upload className="w-3.5 h-3.5" />, label: '2. Impor Word (.docx) / PDF / Teks Tag' },
              { id: 'ai', icon: <Sparkles className="w-3.5 h-3.5" />, label: '3. Generator Soal AI (BYOK + TP)' },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setAuthorMode(t.id as any)}
                className={`px-4 py-2.5 text-xs font-bold border-b-2 flex items-center gap-1.5 transition-colors ${
                  authorMode === t.id
                    ? 'border-blue-600 text-blue-700'
                    : 'border-transparent text-gray-500 hover:text-gray-800'
                }`}
              >
                {t.icon}
                <span>{t.label}</span>
              </button>
            ))}
          </div>

          {/* CHANNEL 1: MANUAL EDITOR */}
          {authorMode === 'manual' && (
            <form onSubmit={handleSaveManual} className="p-5 space-y-4">
              {editingItem && (
                <div className="p-3 rounded-xl bg-indigo-50 border border-indigo-200 text-xs text-indigo-900 flex flex-wrap items-center justify-between gap-2">
                  <span>
                    Mengedit <strong>{editingItem.itemCode} (v{editingItem.version})</strong>
                    {editingItem.usageCount > 0 && ' — sudah pernah diujikan, perubahan otomatis disimpan sebagai versi baru.'}
                  </span>
                  <label className="inline-flex items-center gap-1.5 font-bold">
                    <input
                      type="checkbox"
                      checked={createNewVersion}
                      disabled={editingItem.usageCount > 0}
                      onChange={(e) => setCreateNewVersion(e.target.checked)}
                      className="rounded border-indigo-300 text-indigo-600"
                    />
                    Simpan sebagai Versi Baru (v{editingItem.version + 1})
                  </label>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-5 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-bold text-gray-700 mb-1">Tipe Soal (6 Standar AKM)</label>
                  <select
                    value={qType}
                    onChange={(e) => {
                      const next = e.target.value as CbtQuestionType;
                      setQType(next);
                      if (!editingItem) setDefaultWeight(next === 'essay' ? 10 : next === 'pgk' || next === 'matching' ? 4 : 2);
                    }}
                    className="w-full border border-gray-300 rounded-xl px-3 py-2 text-xs font-bold bg-white"
                  >
                    {Object.entries(CBT_QUESTION_TYPE_META).map(([k, m]) => (
                      <option key={k} value={k}>{m.code} {m.label}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-gray-700 mb-1">Level Kognitif</label>
                  <select
                    value={cogLevel}
                    onChange={(e) => setCogLevel(e.target.value as CbtCognitiveLevel)}
                    className="w-full border border-gray-300 rounded-xl px-3 py-2 text-xs font-bold bg-white"
                  >
                    <option value="LOTS">LOTS (C1–C2)</option>
                    <option value="MOTS">MOTS (C3 Aplikasi)</option>
                    <option value="HOTS">HOTS (C4–C6)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-gray-700 mb-1">Tingkat Kesulitan</label>
                  <select
                    value={difficultyLevel}
                    onChange={(e) => setDifficultyLevel(e.target.value as CbtDifficultyLevel)}
                    className="w-full border border-gray-300 rounded-xl px-3 py-2 text-xs font-bold bg-white"
                  >
                    <option value="EASY">Mudah (P &gt; 0,70)</option>
                    <option value="MEDIUM">Sedang (P 0,30–0,70)</option>
                    <option value="HARD">Sukar (P &lt; 0,30)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-gray-700 mb-1">Bobot &amp; Status</label>
                  <div className="flex gap-1.5">
                    <input
                      type="number"
                      step="0.5"
                      min="0.5"
                      max="100"
                      value={defaultWeight}
                      onChange={(e) => setDefaultWeight(Number(e.target.value) || 2)}
                      className="w-20 border border-gray-300 rounded-xl px-2.5 py-2 text-xs font-bold"
                    />
                    <select
                      value={curationStatus}
                      onChange={(e) => setCurationStatus(e.target.value as CbtCurationStatus)}
                      className="flex-1 border border-gray-300 rounded-xl px-2 py-2 text-xs font-semibold bg-white"
                    >
                      <option value="SIAP_UJI">Siap Uji</option>
                      <option value="DRAFT">Draft</option>
                      <option value="SOAL_EMAS">Soal Emas</option>
                    </select>
                  </div>
                </div>
              </div>

              {/* Compact MIPA 1-Click Formula Toolbar + Smart Word Paste Hint */}
              <div className="rounded-xl border border-indigo-100 bg-indigo-50/40 p-3 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="inline-flex items-center gap-1 text-[11px] font-bold text-indigo-800 mr-1">
                      <Sigma className="w-3.5 h-3.5" />
                      Rumus Cepat MIPA:
                    </span>
                    {MIPA_FORMULA_TOOLBAR_GROUPS.map((grp) => (
                      <button
                        key={grp.id}
                        type="button"
                        onClick={() => setMipaTab(grp.id)}
                        className={`px-2.5 py-0.5 rounded-lg text-[11px] font-bold transition-colors ${
                          mipaTab === grp.id
                            ? 'bg-indigo-600 text-white shadow-xs'
                            : 'bg-white text-indigo-700 border border-indigo-200 hover:bg-indigo-100'
                        }`}
                      >
                        {grp.label}
                      </button>
                    ))}
                  </div>
                  <span className="text-[10px] text-indigo-700 font-medium">
                    Tip: <strong>Ctrl+V</strong> langsung dari Word (Equation, H₂SO₄, Fe³⁺, x²) atau screenshot grafik akan terkonversi otomatis!
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {(MIPA_FORMULA_TOOLBAR_GROUPS.find((g) => g.id === mipaTab)?.items || []).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => handleInsertFormulaSnippet(item.snippet)}
                      title={`${item.title} — sisipkan ${item.snippet}`}
                      className="px-2.5 py-1 rounded-lg bg-white border border-indigo-200 hover:border-indigo-400 hover:bg-indigo-50 text-xs font-semibold text-slate-800 shadow-2xs transition-colors"
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
                {pasteNotice && (
                  <div className="text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-2.5 py-1 flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    <span>{pasteNotice}</span>
                  </div>
                )}
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-[11px] font-bold text-gray-700">
                    Wacana / Stimulus AKM (Opsional — dukung Copy–Paste Word &amp; KaTeX)
                  </label>
                  <label className="inline-flex items-center gap-1 text-[11px] font-bold text-indigo-600 hover:text-indigo-800 cursor-pointer">
                    <ImageIcon className="w-3.5 h-3.5" />
                    <span>+ Gambar Stimulus</span>
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        void handleAttachImageFile(e.target.files?.[0] || null, 'stimulus');
                        e.target.value = '';
                      }}
                    />
                  </label>
                </div>
                <textarea
                  rows={2}
                  value={stimulusText}
                  onFocus={(e) => {
                    activeFieldRef.current = {
                      el: e.currentTarget,
                      getValue: () => stimulusText,
                      setValue: setStimulusText,
                      imageTarget: 'stimulus',
                    };
                  }}
                  onPaste={makeSmartWordPasteHandler(() => stimulusText, setStimulusText, 'stimulus')}
                  onChange={(e) => setStimulusText(e.target.value)}
                  placeholder="Tulis atau Ctrl+V kutipan berita, data percobaan, tabel reaksi, atau screenshot grafik..."
                  className="w-full border border-gray-300 rounded-xl px-3 py-2 text-xs"
                />
                {stimulusImages.length > 0 && (
                  <div className="flex flex-wrap gap-2 mt-2">
                    {stimulusImages.map((src, i) => (
                      <div key={i} className="relative group">
                        <img src={src} alt="Stimulus" className="h-20 rounded-lg border border-gray-200 bg-white" />
                        <button
                          type="button"
                          onClick={() => setStimulusImages((prev) => prev.filter((_, idx) => idx !== i))}
                          className="absolute -top-1.5 -right-1.5 bg-rose-600 text-white rounded-full p-0.5 shadow"
                          title="Hapus gambar"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-[11px] font-bold text-gray-700">
                      Teks Pertanyaan (Wajib — dukung Copy–Paste Word &amp; KaTeX)
                    </label>
                    <label className="inline-flex items-center gap-1 text-[11px] font-bold text-indigo-600 hover:text-indigo-800 cursor-pointer">
                      <ImageIcon className="w-3.5 h-3.5" />
                      <span>+ Gambar Soal</span>
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => {
                          void handleAttachImageFile(e.target.files?.[0] || null, 'question');
                          e.target.value = '';
                        }}
                      />
                    </label>
                  </div>
                  <textarea
                    required
                    rows={5}
                    value={questionText}
                    onFocus={(e) => {
                      activeFieldRef.current = {
                        el: e.currentTarget,
                        getValue: () => questionText,
                        setValue: setQuestionText,
                        imageTarget: 'question',
                      };
                    }}
                    onPaste={makeSmartWordPasteHandler(() => questionText, setQuestionText, 'question')}
                    onChange={(e) => setQuestionText(e.target.value)}
                    placeholder="Contoh: Tentukan nilai $x$ dari persamaan $2x + 4 = 10$, atau langsung Ctrl+V dari Microsoft Word!"
                    className="w-full border border-gray-300 rounded-xl px-3 py-2 text-xs font-medium"
                  />
                  {questionImages.length > 0 && (
                    <div className="flex flex-wrap gap-2 mt-2">
                      {questionImages.map((src, i) => (
                        <div key={i} className="relative group">
                          <img src={src} alt="Gambar Soal" className="h-20 rounded-lg border border-gray-200 bg-white" />
                          <button
                            type="button"
                            onClick={() => setQuestionImages((prev) => prev.filter((_, idx) => idx !== i))}
                            className="absolute -top-1.5 -right-1.5 bg-rose-600 text-white rounded-full p-0.5 shadow"
                            title="Hapus gambar"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5 max-h-80 overflow-y-auto">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                    Pratinjau Live KaTeX (Persis Tampilan Siswa)
                  </div>
                  {(stimulusText.trim() || stimulusImages.length > 0) && (
                    <div className="p-2.5 rounded-lg bg-white border border-slate-200 text-xs text-slate-700 space-y-2">
                      {stimulusText.trim() && <ScienceRichText text={stimulusText} />}
                      {stimulusImages.map((src, i) => (
                        <img key={i} src={src} alt="Stimulus" className="max-h-32 rounded border border-slate-100" />
                      ))}
                    </div>
                  )}
                  <div className="text-sm text-slate-900 space-y-2">
                    {questionText.trim() ? (
                      <ScienceRichText text={questionText} />
                    ) : (
                      <span className="text-slate-400 italic text-xs">
                        Ketik atau paste soal dari Word untuk melihat pratinjau rumus KaTeX...
                      </span>
                    )}
                    {questionImages.map((src, i) => (
                      <img key={i} src={src} alt="Soal" className="max-h-36 rounded border border-slate-200 bg-white" />
                    ))}
                  </div>
                  {(qType === 'pg' || qType === 'pgk') && options.some((o) => o.text.trim()) && (
                    <div className="space-y-1 pt-1 border-t border-slate-200">
                      {options
                        .filter((o) => o.text.trim())
                        .map((o) => {
                          const isKey =
                            qType === 'pg' ? correctOptId === o.id : correctOptIds.includes(o.id);
                          return (
                            <div
                              key={o.id}
                              className={`px-2 py-1 rounded text-xs flex items-start gap-1.5 ${
                                isKey
                                  ? 'bg-emerald-50 border border-emerald-300 text-emerald-900 font-semibold'
                                  : 'bg-white border border-slate-200 text-slate-700'
                              }`}
                            >
                              <span className="font-bold">{o.id}.</span>
                              <ScienceRichText text={o.text} />
                            </div>
                          );
                        })}
                    </div>
                  )}
                </div>
              </div>

              {/* Type-specific Answer Editors */}
              {(qType === 'pg' || qType === 'pgk') && (
                <div className="space-y-2">
                  <label className="block text-[11px] font-bold text-gray-700">
                    Opsi Jawaban &amp; Kunci ({qType === 'pg' ? 'Pilih 1 Kunci Benar' : 'Centang Semua Kunci Benar — All-or-Nothing'}) — dukung Copy–Paste Word &amp; Rumus Cepat
                  </label>
                  <div className="space-y-2">
                    {options.map((o, idx) => {
                      const isKey =
                        qType === 'pg' ? correctOptId === o.id : correctOptIds.includes(o.id);
                      const setOptVal = (val: string) => {
                        setOptions((prev) => prev.map((item, i) => (i === idx ? { ...item, text: val } : item)));
                      };
                      return (
                        <div key={o.id} className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              if (qType === 'pg') {
                                setCorrectOptId(o.id);
                              } else {
                                setCorrectOptIds((prev) =>
                                  prev.includes(o.id) ? prev.filter((x) => x !== o.id) : [...prev, o.id].sort()
                                );
                              }
                            }}
                            className={`w-9 h-9 rounded-xl font-black text-xs border flex items-center justify-center shrink-0 transition-colors ${
                              isKey
                                ? 'bg-emerald-600 text-white border-emerald-700'
                                : 'bg-white text-gray-600 border-gray-300 hover:bg-gray-100'
                            }`}
                            title="Klik untuk tandai kunci jawaban benar"
                          >
                            {o.id}
                          </button>
                          <input
                            type="text"
                            value={o.text}
                            onFocus={(e) => {
                              activeFieldRef.current = {
                                el: e.currentTarget,
                                getValue: () => o.text,
                                setValue: setOptVal,
                                imageTarget: 'question',
                              };
                            }}
                            onPaste={makeSmartWordPasteHandler(() => o.text, setOptVal, 'question')}
                            onChange={(e) => setOptVal(e.target.value)}
                            placeholder={`Teks opsi ${o.id} — ketik rumus atau Ctrl+V dari Word (kosongkan E jika hanya 4 opsi A–D)`}
                            className="flex-1 border border-gray-300 rounded-xl px-3 py-2 text-xs"
                          />
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {qType === 'bs' && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-[11px] font-bold text-gray-700">Pernyataan Benar / Salah Majemuk</label>
                    <button
                      type="button"
                      onClick={() =>
                        setBsRows((prev) => [...prev, { id: `S${prev.length + 1}`, statement: '', answer: 'Benar' }])
                      }
                      className="text-xs font-bold text-blue-600 hover:underline"
                    >
                      + Tambah Pernyataan
                    </button>
                  </div>
                  {bsRows.map((row, idx) => {
                    const setRowStmt = (val: string) => {
                      setBsRows((prev) => prev.map((r, i) => (i === idx ? { ...r, statement: val } : r)));
                    };
                    return (
                    <div key={row.id} className="flex items-center gap-2">
                      <input
                        type="text"
                        value={row.statement}
                        onFocus={(e) => {
                          activeFieldRef.current = {
                            el: e.currentTarget,
                            getValue: () => row.statement,
                            setValue: setRowStmt,
                          };
                        }}
                        onPaste={makeSmartWordPasteHandler(() => row.statement, setRowStmt)}
                        onChange={(e) => setRowStmt(e.target.value)}
                        placeholder={`Pernyataan ${idx + 1}...`}
                        className="flex-1 border border-gray-300 rounded-xl px-3 py-2 text-xs"
                      />
                      <select
                        value={row.answer}
                        onChange={(e) => {
                          const next = [...bsRows];
                          next[idx] = { ...row, answer: e.target.value as 'Benar' | 'Salah' };
                          setBsRows(next);
                        }}
                        className="border border-gray-300 rounded-xl px-3 py-2 text-xs font-bold bg-white"
                      >
                        <option value="Benar">Benar</option>
                        <option value="Salah">Salah</option>
                      </select>
                    </div>
                    );
                  })}
                </div>
              )}

              {qType === 'matching' && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-[11px] font-bold text-gray-700">Pasangan Menjodohkan (Premis Kiri → Jawaban Kanan)</label>
                    <button
                      type="button"
                      onClick={() =>
                        setMatchRows((prev) => [...prev, { id: String(prev.length + 1), premise: '', response: '' }])
                      }
                      className="text-xs font-bold text-blue-600 hover:underline"
                    >
                      + Tambah Pasangan
                    </button>
                  </div>
                  {matchRows.map((row, idx) => {
                    const setPremise = (val: string) => {
                      setMatchRows((prev) => prev.map((r, i) => (i === idx ? { ...r, premise: val } : r)));
                    };
                    const setResponse = (val: string) => {
                      setMatchRows((prev) => prev.map((r, i) => (i === idx ? { ...r, response: val } : r)));
                    };
                    return (
                    <div key={row.id} className="grid grid-cols-2 gap-2">
                      <input
                        type="text"
                        value={row.premise}
                        onFocus={(e) => {
                          activeFieldRef.current = {
                            el: e.currentTarget,
                            getValue: () => row.premise,
                            setValue: setPremise,
                          };
                        }}
                        onPaste={makeSmartWordPasteHandler(() => row.premise, setPremise)}
                        onChange={(e) => setPremise(e.target.value)}
                        placeholder={`Premis Kiri ${idx + 1}...`}
                        className="border border-gray-300 rounded-xl px-3 py-2 text-xs"
                      />
                      <input
                        type="text"
                        value={row.response}
                        onFocus={(e) => {
                          activeFieldRef.current = {
                            el: e.currentTarget,
                            getValue: () => row.response,
                            setValue: setResponse,
                          };
                        }}
                        onPaste={makeSmartWordPasteHandler(() => row.response, setResponse)}
                        onChange={(e) => setResponse(e.target.value)}
                        placeholder={`Pasangan Kanan ${idx + 1}...`}
                        className="border border-gray-300 rounded-xl px-3 py-2 text-xs"
                      />
                    </div>
                    );
                  })}
                </div>
              )}

              {qType === 'short' && (
                <div>
                  <label className="block text-[11px] font-bold text-gray-700 mb-1">
                    Daftar Jawaban Benar (pisahkan variasi sinonim dengan tanda <code>|</code>, tidak peka huruf besar/kecil)
                  </label>
                  <input
                    type="text"
                    value={shortAnswersText}
                    onChange={(e) => setShortAnswersText(e.target.value)}
                    placeholder="Contoh: Surabaya | Kota Surabaya"
                    className="w-full border border-gray-300 rounded-xl px-3 py-2 text-xs font-semibold"
                  />
                </div>
              )}

              {qType === 'essay' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold text-gray-700 mb-1">Contoh Jawaban Ideal</label>
                    <textarea
                      rows={3}
                      value={essaySample}
                      onChange={(e) => setEssaySample(e.target.value)}
                      placeholder="Jawaban referensi untuk acuan koreksi cepat..."
                      className="w-full border border-gray-300 rounded-xl px-3 py-2 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-gray-700 mb-1">Rubrik Penskoran Esai</label>
                    <textarea
                      rows={3}
                      value={essayRubric}
                      onChange={(e) => setEssayRubric(e.target.value)}
                      placeholder="Mis. 5 poin konsep tepat, 5 poin langkah perhitungan benar..."
                      className="w-full border border-gray-300 rounded-xl px-3 py-2 text-xs"
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="block text-[11px] font-bold text-gray-700 mb-1">Pembahasan Ringkas (Opsional — dukung Copy–Paste Word &amp; KaTeX)</label>
                <input
                  type="text"
                  value={explanation}
                  onFocus={(e) => {
                    activeFieldRef.current = {
                      el: e.currentTarget,
                      getValue: () => explanation,
                      setValue: setExplanation,
                    };
                  }}
                  onPaste={makeSmartWordPasteHandler(() => explanation, setExplanation)}
                  onChange={(e) => setExplanation(e.target.value)}
                  placeholder="Catatan pembahasan untuk arsip bank soal..."
                  className="w-full border border-gray-300 rounded-xl px-3 py-2 text-xs"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-gray-100">
                <button
                  type="button"
                  onClick={() => {
                    resetManualEditor();
                    setSubView('bank');
                  }}
                  className="px-4 py-2 rounded-xl border border-gray-300 text-xs font-semibold text-gray-700 hover:bg-gray-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingManual}
                  className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-bold shadow-xs"
                >
                  {savingManual ? 'Menyimpan...' : editingItem ? 'Simpan Perubahan Soal' : 'Simpan ke Bank Soal'}
                </button>
              </div>
            </form>
          )}

          {/* CHANNEL 2: WORD (.docx) / PDF / TAGGED BULK IMPORT */}
          {authorMode === 'import' && (
            <div className="p-5 space-y-5">
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {/* Word / PDF Dropzone */}
                <div className="p-4 rounded-2xl border-2 border-dashed border-blue-200 bg-blue-50/40 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h4 className="text-sm font-bold text-blue-950 flex items-center gap-1.5">
                        <FileText className="w-4 h-4 text-blue-600" />
                        Upload File Word (<code>.docx</code>) atau PDF
                      </h4>
                      <p className="text-[11px] text-blue-900/80 mt-0.5">
                        Mendukung parser <code>cbt-smadip</code>: otomatis baca penomoran, gambar, tabel, serta{' '}
                        <strong>teks berwarna merah sebagai kunci jawaban</strong>.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleDownloadWordTemplate()}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-blue-200 text-blue-700 text-[11px] font-bold hover:bg-blue-50 shrink-0"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Template Word
                    </button>
                  </div>
                  <input
                    type="file"
                    accept=".docx,.pdf"
                    disabled={parsingFile}
                    onChange={(e) => void handleUploadWordOrPdf(e.target.files?.[0] || null)}
                    className="block w-full text-xs text-slate-600 file:mr-3 file:py-2 file:px-4 file:rounded-xl file:border-0 file:text-xs file:font-bold file:bg-blue-600 file:text-white hover:file:bg-blue-700"
                  />
                  {parsingFile && (
                    <p className="text-xs font-semibold text-blue-700">Membedah struktur dokumen &amp; kunci merah...</p>
                  )}
                </div>

                {/* Fast Tagged Text Importer */}
                <div className="p-4 rounded-2xl border border-gray-200 bg-slate-50 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-sm font-bold text-gray-900">
                      Tempel Teks Bertag (<code>[PG] [PGK] [BS] [JODOH] [ISIAN] [ESAI]</code>)
                    </h4>
                    <button
                      type="button"
                      onClick={() => setBulkText(SAMPLE_BULK_TEXT)}
                      className="text-[11px] font-bold text-indigo-600 hover:underline"
                    >
                      Isi Contoh Format
                    </button>
                  </div>
                  <textarea
                    rows={5}
                    value={bulkText}
                    onChange={(e) => setBulkText(e.target.value)}
                    placeholder="Tempel kumpulan soal bertag [PG], [PGK], [BS], [JODOH], [ISIAN], [ESAI] di sini..."
                    className="w-full border border-gray-300 rounded-xl px-3 py-2 text-xs font-mono bg-white"
                  />
                  <button
                    type="button"
                    onClick={handleParseBulkText}
                    disabled={!bulkText.trim()}
                    className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-xs font-bold"
                  >
                    Deteksi &amp; Pratinjau Soal
                  </button>
                </div>
              </div>

              {importDrafts.length > 0 && (
                <div className="space-y-3 pt-2 border-t border-gray-200">
                  <div className="flex items-center justify-between">
                    <h4 className="text-sm font-extrabold text-gray-900">
                      Pratinjau Hasil Deteksi ({importDrafts.length} Butir Soal)
                    </h4>
                    <button
                      type="button"
                      disabled={savingImport}
                      onClick={() => void handleCommitBulkImport(importDrafts, 'Impor Massal')}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold shadow-xs"
                    >
                      <Check className="w-4 h-4" />
                      {savingImport ? 'Menyimpan...' : `Simpan Semua (${importDrafts.length} Soal) ke Bank Soal`}
                    </button>
                  </div>
                  <div className="space-y-2.5 max-h-[420px] overflow-y-auto pr-1">
                    {importDrafts.map((d, idx) => renderDraftPreviewCard(d, idx))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* CHANNEL 3: PURE-BYOK AI QUESTION GENERATOR */}
          {authorMode === 'ai' && (
            <div className="p-5 space-y-5">
              <form onSubmit={handleGenerateAiQuestions} className="grid grid-cols-1 sm:grid-cols-5 gap-3 bg-indigo-50/50 p-4 rounded-2xl border border-indigo-200">
                <div>
                  <label className="block text-[11px] font-bold text-indigo-950 mb-1">Tipe Soal AKM</label>
                  <select
                    value={aiType}
                    onChange={(e) => setAiType(e.target.value as CbtQuestionType)}
                    className="w-full border border-indigo-200 rounded-xl px-3 py-2 text-xs font-bold bg-white"
                  >
                    {Object.entries(CBT_QUESTION_TYPE_META).map(([k, m]) => (
                      <option key={k} value={k}>{m.code} {m.shortLabel}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-indigo-950 mb-1">Level Kognitif</label>
                  <select
                    value={aiCog}
                    onChange={(e) => setAiCog(e.target.value as CbtCognitiveLevel)}
                    className="w-full border border-indigo-200 rounded-xl px-3 py-2 text-xs font-bold bg-white"
                  >
                    <option value="LOTS">LOTS (C1–C2)</option>
                    <option value="MOTS">MOTS (C3 Aplikasi)</option>
                    <option value="HOTS">HOTS (C4–C6 Penalaran)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-indigo-950 mb-1">Tingkat Kesulitan</label>
                  <select
                    value={aiDifficulty}
                    onChange={(e) => setAiDifficulty(e.target.value as CbtDifficultyLevel | 'MIXED')}
                    className="w-full border border-indigo-200 rounded-xl px-3 py-2 text-xs font-bold bg-white"
                  >
                    <option value="MIXED">Campuran (30% Mudah • 50% Sedang • 20% Sukar)</option>
                    <option value="EASY">Mudah (P &gt; 0,70)</option>
                    <option value="MEDIUM">Sedang (P 0,30–0,70)</option>
                    <option value="HARD">Sukar (P &lt; 0,30)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-indigo-950 mb-1">Jumlah Soal (1–10)</label>
                  <input
                    type="number"
                    min={1}
                    max={10}
                    value={aiCount}
                    onChange={(e) => setAiCount(Number(e.target.value) || 5)}
                    className="w-full border border-indigo-200 rounded-xl px-3 py-2 text-xs font-bold bg-white"
                  />
                </div>
                <div className="flex items-end">
                  <button
                    type="submit"
                    disabled={generatingAi || (!metaTpText.trim() && !metaTpId.trim())}
                    title={
                      !metaTpText.trim() && !metaTpId.trim()
                        ? 'Pilih atau isi Tujuan Pembelajaran (TP) / Modul di atas terlebih dahulu'
                        : 'Hasilkan draf soal AI berbasis TP yang dipilih'
                    }
                    className="w-full py-2 px-4 rounded-xl bg-blue-700 hover:bg-blue-800 disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-medium inline-flex items-center justify-center gap-1.5 h-[34px] transition-colors duration-150"
                  >
                    <Sparkles className="w-3.5 h-3.5" strokeWidth={1.5} />
                    {generatingAi ? 'Menyusun soal...' : 'Generate draf AI'}
                  </button>
                </div>
                {!metaTpText.trim() && !metaTpId.trim() && (
                  <div className="sm:col-span-5 px-3 py-2 rounded-lg bg-amber-50 border border-amber-200/90 text-xs text-amber-900 flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 text-amber-700 shrink-0" strokeWidth={1.5} />
                    <span>
                      Pilih <strong>Tujuan Pembelajaran (TP) / Modul</strong> pada kolom wajib di atas terlebih dahulu untuk mengaktifkan tombol Generate draf AI.
                    </span>
                  </div>
                )}
                <div className="sm:col-span-5">
                  <label className="block text-[11px] font-bold text-indigo-950 mb-1">
                    Topik / Konteks Tambahan (opsional bila TP Prota sudah dipilih di atas)
                  </label>
                  <input
                    type="text"
                    value={aiTopicHint}
                    onChange={(e) => setAiTopicHint(e.target.value)}
                    placeholder="Contoh: Perbandingan trigonometri segitiga siku-siku dengan studi kasus tinggi menara..."
                    className="w-full border border-indigo-200 rounded-xl px-3 py-2 text-xs bg-white"
                  />
                </div>
              </form>

              {aiDrafts.length > 0 && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h4 className="text-sm font-extrabold text-gray-900">
                      Pratinjau Draf AI ({aiDrafts.length} Soal) — Siap Dikurasi Guru
                    </h4>
                    <button
                      type="button"
                      disabled={savingAiDrafts}
                      onClick={() => void handleCommitBulkImport(aiDrafts, 'Generator AI')}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold shadow-xs"
                    >
                      <Check className="w-4 h-4" />
                      {savingAiDrafts ? 'Menyimpan...' : `Simpan Semua (${aiDrafts.length}) ke Bank Soal`}
                    </button>
                  </div>
                  <div className="space-y-2.5 max-h-[420px] overflow-y-auto pr-1">
                    {aiDrafts.map((d, idx) => renderDraftPreviewCard(d, idx))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* =================================================================
          VIEW 3: MULTI-PACKAGE STUDIO (PAKET A / B / C) + EQUIVALENCE GUARD
         ================================================================= */}
      {subView === 'packages' && (
        <div className="space-y-4">
          <div className="bg-white rounded-2xl border border-gray-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex-1 min-w-0">
              <label className="block text-[11px] font-bold text-gray-600 uppercase mb-1">
                Pilih Sesi Ujian CBT (dari Jadwal Kurikulum)
              </label>
              <select
                value={selectedSessionId}
                onChange={(e) => setSelectedSessionId(e.target.value)}
                className="w-full border border-gray-300 rounded-xl px-3 py-2 text-xs font-bold bg-white"
              >
                <option value="">-- Pilih Sesi Ujian CBT ({sessions.length}) --</option>
                {sessions.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.title} ({s.examDate} • {s.status})
                  </option>
                ))}
              </select>
            </div>
            {selectedSessionId && (
              <button
                type="button"
                disabled={savingPackage || sessionPackages.length >= 5}
                onClick={() => void handleAddPackage()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-bold self-end h-[36px]"
              >
                <Plus className="w-4 h-4" />
                Tambah Paket Setara ({['A', 'B', 'C', 'D', 'E'][sessionPackages.length] || 'Maks'})
              </button>
            )}
          </div>

          {!selectedSessionId ? (
            <div className="bg-white rounded-2xl border border-dashed border-gray-300 p-10 text-center text-xs text-gray-500">
              Belum ada sesi CBT dipilih. Aktifkan Mode CBT pada jadwal ujian di tab <strong>CBT &amp; Token Ujian</strong> terlebih dahulu.
            </div>
          ) : loadingPackages ? (
            <div className="bg-white rounded-2xl border border-gray-200 p-10 text-center text-xs text-gray-500">
              Memuat Multi-Paket &amp; Equivalence Guard...
            </div>
          ) : (
            <>
              {/* 0-Token Equivalence Guard Table */}
              {equivalence && (
                <div
                  className={`rounded-2xl border p-4 space-y-3 ${
                    equivalence.overallStatus === 'VALID'
                      ? 'bg-emerald-50/70 border-emerald-200'
                      : 'bg-amber-50/80 border-amber-300'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-extrabold">
                      {equivalence.overallStatus === 'VALID' ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                      ) : (
                        <AlertTriangle className="w-4 h-4 text-amber-600" />
                      )}
                      <span className={equivalence.overallStatus === 'VALID' ? 'text-emerald-900' : 'text-amber-900'}>
                        Equivalence Guard (0 Token):{' '}
                        {equivalence.overallStatus === 'VALID'
                          ? `SETARA & SIAP UJIAN (Bobot Acuan: ${equivalence.referenceWeight})`
                          : 'PERLU PENYESUAIAN KESETARAAN PAKET'}
                      </span>
                    </div>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-xs bg-white rounded-xl overflow-hidden border border-gray-200">
                      <thead className="bg-slate-50 text-slate-600">
                        <tr>
                          <th className="p-2 text-left">Paket</th>
                          <th className="p-2 text-center">Jml Soal</th>
                          <th className="p-2 text-center">Total Bobot</th>
                          <th className="p-2 text-center">LOTS / MOTS / HOTS</th>
                          <th className="p-2 text-center">Mudah / Sedang / Sukar</th>
                          <th className="p-2 text-center">TP</th>
                          <th className="p-2 text-center">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-100">
                        {equivalence.packages.map((p) => (
                          <tr key={p.packageId}>
                            <td className="p-2 font-bold text-gray-900">{p.title}</td>
                            <td className="p-2 text-center font-semibold">{p.questionCount}</td>
                            <td className="p-2 text-center font-mono font-black">{p.totalWeight}</td>
                            <td className="p-2 text-center font-mono">
                              {p.lotsCount} / {p.motsCount} / {p.hotsCount}
                            </td>
                            <td className="p-2 text-center font-mono">
                              {p.easyCount} / {p.mediumCount} / {p.hardCount}
                            </td>
                            <td className="p-2 text-center">{p.tpCount}</td>
                            <td className="p-2 text-center">
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                                  p.weightMatchesReference && p.questionCount > 0
                                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                    : 'bg-rose-50 text-rose-700 border-rose-200'
                                }`}
                              >
                                {p.weightMatchesReference && p.questionCount > 0 ? 'VALID' : 'MISMATCH'}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {equivalence.warnings.length > 0 && (
                    <ul className="text-[11px] text-amber-900 space-y-0.5 list-disc pl-5">
                      {equivalence.warnings.map((w, idx) => (
                        <li key={idx}>{w}</li>
                      ))}
                    </ul>
                  )}
                </div>
              )}

              {/* Package Selector Tabs + Dual-Pane Picker */}
              <div className="bg-white rounded-2xl border border-gray-200 overflow-hidden shadow-xs">
                <div className="px-4 pt-3 border-b border-gray-200 flex items-center gap-1 overflow-x-auto">
                  {sessionPackages.map((pkg) => (
                    <button
                      key={pkg.id}
                      type="button"
                      onClick={() => setActivePackageId(pkg.id)}
                      className={`px-4 py-2 text-xs font-bold border-b-2 transition-colors whitespace-nowrap ${
                        activePackageId === pkg.id
                          ? 'border-indigo-600 text-indigo-700 bg-indigo-50/40'
                          : 'border-transparent text-gray-500 hover:text-gray-800'
                      }`}
                    >
                      {pkg.title} ({pkg.questionCount} soal • {pkg.totalWeight} pt)
                    </button>
                  ))}
                </div>

                {activePkg && (
                  <div className="p-4 grid grid-cols-1 lg:grid-cols-2 gap-4">
                    {/* Left: Available Bank Soal (Filterable by Library Module / TP) */}
                    <div className="space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="text-xs font-bold text-gray-800">
                          Pilih Butir dari Perpustakaan ({packagePickerQuestions.length} tersedia)
                        </div>
                        <select
                          value={pkgFilterShelfKey}
                          onChange={(e) => setPkgFilterShelfKey(e.target.value)}
                          className="border border-gray-300 rounded-lg px-2.5 py-1 text-[11px] font-semibold bg-white max-w-[240px]"
                        >
                          <option value="">Semua Rak Modul ({moduleShelves.length})</option>
                          {moduleShelves.map((sh) => (
                            <option key={sh.key} value={sh.key}>
                              [{sh.subject} {sh.classLevel}] {sh.tpLabel.slice(0, 48)} ({sh.questionCount})
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="space-y-2 max-h-[420px] overflow-y-auto pr-1">
                        {packagePickerQuestions.map((q) => {
                          const included = activePkgQuestionIds.has(q.id);
                          const cooldown = isItemInCooldown(q);
                          return (
                            <div
                              key={q.id}
                              className={`p-3 rounded-xl border text-xs flex items-start justify-between gap-2 ${
                                included ? 'bg-indigo-50/70 border-indigo-300' : 'bg-white border-gray-200'
                              }`}
                            >
                              <div className="min-w-0 space-y-1">
                                <div className="flex flex-wrap items-center gap-1">
                                  <span className="font-mono font-bold text-[10px] bg-slate-100 px-1.5 py-0.5 rounded">
                                    {q.itemCode} v{q.version}
                                  </span>
                                  <span className="text-[10px] font-bold text-blue-700">
                                    {CBT_QUESTION_TYPE_META[q.questionType].shortLabel} • {q.cognitiveLevel} • {q.defaultWeight}pt
                                  </span>
                                  {cooldown && (
                                    <span className="text-[10px] font-bold text-amber-700">⚠ Cooldown</span>
                                  )}
                                </div>
                                <div className="text-gray-800 line-clamp-2">
                                  <ScienceRichText text={q.content.questionText} />
                                </div>
                              </div>
                              <button
                                type="button"
                                disabled={savingPackage}
                                onClick={() => void handleToggleQuestionInActivePackage(q)}
                                className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold shrink-0 ${
                                  included
                                    ? 'bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200'
                                    : 'bg-indigo-600 hover:bg-indigo-700 text-white'
                                }`}
                              >
                                {included ? 'Keluarkan' : '+ Masukkan'}
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    {/* Right: Selected Questions in Active Package */}
                    <div className="space-y-2.5">
                      <div className="text-xs font-bold text-indigo-900">
                        Isi {activePkg.title} ({activePkg.items.length} soal • Total Bobot {activePkg.totalWeight})
                      </div>
                      {activePkg.items.length === 0 ? (
                        <div className="p-8 rounded-xl border border-dashed border-gray-300 text-center text-xs text-gray-500">
                          Klik <strong>+ Masukkan</strong> di kolom kiri untuk merakit soal ke {activePkg.title}.
                        </div>
                      ) : (
                        <div className="space-y-2 max-h-[420px] overflow-y-auto pr-1">
                          {activePkg.items.map((it, idx) => (
                            <div
                              key={it.packageItemId}
                              className="p-3 rounded-xl border border-indigo-200 bg-indigo-50/30 text-xs flex items-start justify-between gap-2"
                            >
                              <div className="min-w-0 space-y-1">
                                <div className="font-bold text-indigo-900">
                                  #{idx + 1} • {it.question.itemCode} ({CBT_QUESTION_TYPE_META[it.question.questionType].shortLabel} • {it.effectiveWeight}pt)
                                </div>
                                <div className="text-gray-800 line-clamp-2">
                                  <ScienceRichText text={it.question.content.questionText} />
                                </div>
                              </div>
                              <button
                                type="button"
                                disabled={savingPackage}
                                onClick={() => void handleToggleQuestionInActivePackage(it.question)}
                                className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 shrink-0"
                                title="Keluarkan dari paket"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      )}

      {/* =================================================================
          VIEW 4: PHASE 4 — PSYCHOMETRICS, ESSAY GRADING & E-RAPORT SYNC
         ================================================================= */}
      {subView === 'analytics' && (
        <React.Suspense
          fallback={
            <div className="py-12 text-center text-sm text-gray-500">
              Memuat Analisis Psikometri, Koreksi Esai &amp; Sinkronisasi E-Raport...
            </div>
          }
        >
          <CbtAnalyticsAndGradingPanel />
        </React.Suspense>
      )}
    </div>
  );
}
