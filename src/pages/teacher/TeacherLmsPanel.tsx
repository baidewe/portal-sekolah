import React, { Suspense, useEffect, useState } from 'react';
import {
  BookOpen,
  ClipboardList,
  Users,
  Plus,
  ArrowLeft,
  FileText,
  ExternalLink,
  Trash2,
  CheckCircle2,
  Clock,
  Award,
  AlertCircle,
  RefreshCw,
  Upload,
  X,
  Send,
  Layers,
  Eye,
  Sparkles,
} from 'lucide-react';
import { useTenant } from '../../foundation/tenant/TenantContext';
import { getTeacherDocumentsResult } from '../../domains/teacher/services';
import type { BookSummary } from '../../components/lms-book/types';
import { collection, getDocs, query, where } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { extractProtaTpOptions } from '../../domains/academic/raportUtils';
import {
  DEFAULT_PROJECT_RUBRIC,
  computeRubricTotal,
  isGoogleDriveUrl,
  type LmsAssignmentMetadata,
  type LmsAssignmentType,
  type LmsRubricCriterion,
  type LmsSubmissionMode,
  type LmsWorkMode,
} from '../../domains/academic/lmsAssignmentUtils';

const BookEditorStudioModal = React.lazy(
  () => import('../../components/lms-book/BookEditorStudioModal')
);
const FlipbookReaderModal = React.lazy(
  () => import('../../components/lms-book/FlipbookReaderModal')
);

interface TeacherLmsPanelProps {
  profile: any;
  frozen?: boolean;
}

interface LmsRoomSummary {
  id: string;
  className: string;
  subject: string;
  title: string;
  description: string;
  studentCount: number;
  materialCount: number;
  assignmentCount: number;
  pendingGradingCount: number;
}

interface QuestionDraft {
  questionType: 'multiple_choice' | 'short_answer' | 'essay';
  prompt: string;
  options: string[];
  correctAnswer: string;
  points: number;
}

export default function TeacherLmsPanel({ profile, frozen }: TeacherLmsPanelProps) {
  const { activeTenant } = useTenant();
  const tenantId = activeTenant?.id || '';

  const [rooms, setRooms] = useState<LmsRoomSummary[]>([]);
  const [loadingRooms, setLoadingRooms] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');

  const [activeRoomId, setActiveRoomId] = useState<string | null>(null);
  const [roomDetail, setRoomDetail] = useState<any>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [roomSubTab, setRoomSubTab] = useState<'materials' | 'books' | 'assignments' | 'progress'>('materials');

  // Phase 2 Interactive Books state (Personal Library + Room-Linked)
  const [myBooks, setMyBooks] = useState<BookSummary[]>([]);
  const [loadingMyBooks, setLoadingMyBooks] = useState(false);
  const [roomBooks, setRoomBooks] = useState<BookSummary[]>([]);
  const [loadingBooks, setLoadingBooks] = useState(false);
  const [showCreateBookModal, setShowCreateBookModal] = useState(false);
  const [newBookTitle, setNewBookTitle] = useState('');
  const [newBookDesc, setNewBookDesc] = useState('');
  const [newBookRoomId, setNewBookRoomId] = useState('');
  const [creatingBook, setCreatingBook] = useState(false);
  const [editingBookId, setEditingBookId] = useState<string | null>(null);
  const [previewBookId, setPreviewBookId] = useState<string | null>(null);
  const [assigningBookId, setAssigningBookId] = useState<string | null>(null);
  const [assignTargetRoomId, setAssignTargetRoomId] = useState('');
  const [assignPublishNow, setAssignPublishNow] = useState(true);
  const [savingAssign, setSavingAssign] = useState(false);

  // Publish Material modal
  const [showMaterialModal, setShowMaterialModal] = useState(false);
  const [myTeacherDocs, setMyTeacherDocs] = useState<any[]>([]);
  const [matForm, setMatForm] = useState({
    sourceType: 'teacher_doc' as 'teacher_doc' | 'link' | 'file',
    sourceRefId: '',
    title: '',
    description: '',
    fileUrl: '',
    pertemuan: '',
  });
  const [uploadingMat, setUploadingMat] = useState(false);
  const [savingMat, setSavingMat] = useState(false);

  // Create Assignment / Quiz modal
  const [showAssignmentModal, setShowAssignmentModal] = useState(false);
  const [assForm, setAssForm] = useState({
    title: '',
    description: '',
    assignmentType: 'quiz' as LmsAssignmentType,
    dueDate: '',
    maxScore: 100,
    submissionMode: 'drive_link' as LmsSubmissionMode,
    workMode: 'individual' as LmsWorkMode,
    lksReference: '',
    promptAttachmentUrl: '',
    promptAttachmentType: 'drive' as 'drive' | 'image' | 'link',
    selectedTpId: '',
  });
  const [rubricCriteria, setRubricCriteria] = useState<LmsRubricCriterion[]>(DEFAULT_PROJECT_RUBRIC);
  const [roomTpOptions, setRoomTpOptions] = useState<
    Array<{ id: string; bab: string; tp: string; jp: number; label: string }>
  >([]);
  const [uploadingPromptImg, setUploadingPromptImg] = useState(false);
  const [questions, setQuestions] = useState<QuestionDraft[]>([]);
  const [savingAss, setSavingAss] = useState(false);

  // Submissions & Grading modal
  const [gradingAssId, setGradingAssId] = useState<string | null>(null);
  const [gradingData, setGradingData] = useState<any>(null);
  const [loadingSubs, setLoadingSubs] = useState(false);
  const [gradeInputs, setGradeInputs] = useState<
    Record<string, { score: string; feedback: string; rubricScores?: Record<string, number> }>
  >({});
  const [savingGradeId, setSavingGradeId] = useState<string | null>(null);
  const [promotingSubId, setPromotingSubId] = useState<string | null>(null);
  const [verifyingPhysicalBusy, setVerifyingPhysicalBusy] = useState(false);
  const [syncingAssId, setSyncingAssId] = useState<string | null>(null);

  const loadRooms = async () => {
    setLoadingRooms(true);
    setErrorMsg('');
    try {
      const res = await fetch(`/api/lms/teacher/rooms?tenantId=${encodeURIComponent(tenantId)}`, {
        credentials: 'include',
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        setErrorMsg(json?.error || 'Gagal memuat daftar ruang kelas LMS.');
        setRooms([]);
      } else {
        setRooms(json.rooms || []);
      }
    } catch {
      setErrorMsg('Gagal terhubung ke server LMS.');
    } finally {
      setLoadingRooms(false);
    }
  };

  const loadMyBooks = async () => {
    setLoadingMyBooks(true);
    try {
      const res = await fetch(`/api/lms/books/mine?tenantId=${encodeURIComponent(tenantId)}`, {
        credentials: 'include',
      });
      const json = await res.json().catch(() => null);
      if (res.ok && json?.success) {
        setMyBooks(json.books || []);
      }
    } finally {
      setLoadingMyBooks(false);
    }
  };

  useEffect(() => {
    if (profile?.uid) {
      loadRooms();
      loadMyBooks();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile?.uid, tenantId]);

  const loadRoomDetail = async (roomId: string) => {
    setLoadingDetail(true);
    try {
      const res = await fetch(
        `/api/lms/rooms/${encodeURIComponent(roomId)}/detail?tenantId=${encodeURIComponent(tenantId)}`,
        { credentials: 'include' }
      );
      const json = await res.json().catch(() => null);
      if (res.ok && json?.success) {
        setRoomDetail(json);
      } else {
        alert(json?.error || 'Gagal memuat detail kelas LMS.');
      }
    } catch {
      alert('Gagal memuat detail kelas.');
    } finally {
      setLoadingDetail(false);
    }
  };

  const loadRoomBooks = async (roomId: string) => {
    setLoadingBooks(true);
    try {
      const res = await fetch(
        `/api/lms/books/room/${encodeURIComponent(roomId)}?tenantId=${encodeURIComponent(tenantId)}`,
        { credentials: 'include' }
      );
      const json = await res.json().catch(() => null);
      if (res.ok && json?.success) {
        setRoomBooks(json.books || []);
      }
    } finally {
      setLoadingBooks(false);
    }
  };

  const openRoom = async (roomId: string) => {
    setActiveRoomId(roomId);
    setRoomSubTab('materials');
    await Promise.all([loadRoomDetail(roomId), loadRoomBooks(roomId)]);
  };

  const handleCreateBook = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newBookTitle.trim()) return;
    setCreatingBook(true);
    try {
      const targetRoom = activeRoomId || newBookRoomId;
      const endpoint = targetRoom
        ? `/api/lms/books/room/${encodeURIComponent(targetRoom)}`
        : `/api/lms/books/mine`;
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          tenantId,
          title: newBookTitle.trim(),
          description: newBookDesc.trim(),
          roomId: targetRoom || undefined,
          pageCount: 1,
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        alert(json?.error || 'Gagal membuat buku interaktif.');
        return;
      }
      setShowCreateBookModal(false);
      setNewBookTitle('');
      setNewBookDesc('');
      setNewBookRoomId('');
      await loadMyBooks();
      if (activeRoomId) await loadRoomBooks(activeRoomId);
      setEditingBookId(json.id);
    } finally {
      setCreatingBook(false);
    }
  };

  const handleAssignBookToRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assigningBookId || !assignTargetRoomId) return;
    setSavingAssign(true);
    try {
      const res = await fetch(`/api/lms/books/${encodeURIComponent(assigningBookId)}/assign-room`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          tenantId,
          roomId: assignTargetRoomId,
          publishNow: assignPublishNow,
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        alert(json?.error || 'Gagal menautkan buku ke ruang kelas.');
        return;
      }
      setAssigningBookId(null);
      setAssignTargetRoomId('');
      await Promise.all([loadMyBooks(), loadRooms()]);
      if (activeRoomId) {
        await Promise.all([loadRoomBooks(activeRoomId), loadRoomDetail(activeRoomId)]);
      }
    } finally {
      setSavingAssign(false);
    }
  };

  const handleDeleteBook = async (bookId: string) => {
    if (!window.confirm('Hapus buku interaktif ini beserta seluruh halaman & objeknya?')) return;
    const res = await fetch(
      `/api/lms/books/${encodeURIComponent(bookId)}?tenantId=${encodeURIComponent(tenantId)}`,
      { method: 'DELETE', credentials: 'include' }
    );
    if (res.ok) {
      await loadMyBooks();
      if (activeRoomId) {
        await Promise.all([loadRoomBooks(activeRoomId), loadRoomDetail(activeRoomId)]);
      }
    } else {
      const json = await res.json().catch(() => null);
      alert(json?.error || 'Gagal menghapus buku.');
    }
  };

  const openMaterialModal = async () => {
    setShowMaterialModal(true);
    setMatForm({ sourceType: 'teacher_doc', sourceRefId: '', title: '', description: '', fileUrl: '', pertemuan: '' });
    if (profile?.uid && roomDetail?.room) {
      const docRes = await getTeacherDocumentsResult(profile.uid);
      if (docRes.isSuccess) {
        const normCls = String(roomDetail.room.className || '').trim().toLowerCase();
        const normSubj = String(roomDetail.room.subject || '').trim().toLowerCase();
        const filtered = (docRes.getValue() || []).filter((d: any) => {
          const isSameRoom =
            String(d.className || '').trim().toLowerCase() === normCls &&
            String(d.subject || '').trim().toLowerCase() === normSubj;
          const jenisLower = String(d.jenis || '').trim().toLowerCase();
          // Strict domain boundary: RPP is private to teacher/curriculum, never published to student LMS
          const isTeacherOnlyRpp = jenisLower === 'rpp' || jenisLower.includes('modul ajar');
          return isSameRoom && !isTeacherOnlyRpp;
        });
        setMyTeacherDocs(filtered);
        if (filtered.length === 0) {
          setMatForm((p) => ({ ...p, sourceType: 'link' }));
        }
      }
    }
  };

  const handleMaterialFileUpload = async (file: File | undefined) => {
    if (!file || !profile?.uid) return;
    setUploadingMat(true);
    try {
      const safeName = file.name.replace(/[^a-zA-Z0-9._\-]/g, '_');
      const formData = new FormData();
      formData.append('file', file);
      formData.append('path', `lms-materials/${tenantId || 'default'}/${profile.uid}/${Date.now()}_${safeName}`);
      const res = await fetch('/api/storage/upload', {
        method: 'POST',
        credentials: 'include',
        body: formData,
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success || !json?.url) {
        throw new Error(json?.error || 'Gagal mengunggah file materi.');
      }
      setMatForm((p) => ({
        ...p,
        fileUrl: json.url,
        title: p.title || file.name.replace(/\.[^.]+$/, ''),
      }));
    } catch (err: any) {
      alert(err?.message || 'Gagal mengunggah file.');
    } finally {
      setUploadingMat(false);
    }
  };

  const handleSaveMaterial = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeRoomId || !matForm.title.trim()) return;
    setSavingMat(true);
    try {
      const res = await fetch(`/api/lms/rooms/${encodeURIComponent(activeRoomId)}/materials`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ tenantId, ...matForm }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        alert(json?.error || 'Gagal menambahkan materi.');
        return;
      }
      setShowMaterialModal(false);
      await loadRoomDetail(activeRoomId);
      loadRooms();
    } finally {
      setSavingMat(false);
    }
  };

  const handleDeleteMaterial = async (materialId: string) => {
    if (!activeRoomId || frozen) return;
    if (!confirm('Hapus materi ini dari ruang kelas siswa?')) return;
    const res = await fetch(
      `/api/lms/materials/${encodeURIComponent(materialId)}?tenantId=${encodeURIComponent(tenantId)}`,
      { method: 'DELETE', credentials: 'include' }
    );
    const json = await res.json().catch(() => null);
    if (!res.ok || !json?.success) {
      alert(json?.error || 'Gagal menghapus materi.');
      return;
    }
    await loadRoomDetail(activeRoomId);
    loadRooms();
  };

  const addQuestionDraft = (type: 'multiple_choice' | 'essay' | 'short_answer') => {
    setQuestions((prev) => [
      ...prev,
      {
        questionType: type,
        prompt: '',
        options: type === 'multiple_choice' ? ['', '', '', ''] : [],
        correctAnswer: '',
        points: 10,
      },
    ]);
  };

  // Load Prota/Promes TP options when opening the Create Assignment modal for the active room
  useEffect(() => {
    if (!showAssignmentModal || !roomDetail?.room) return;
    let active = true;
    const loadTps = async () => {
      try {
        const cls = String(roomDetail.room.className || '').trim();
        const subj = String(roomDetail.room.subject || '').trim().toLowerCase();
        const snap = await getDocs(
          query(collection(db, 'prota_promes'), where('className', '==', cls))
        ).catch(() => null);
        if (!active || !snap) return;
        const matchedDoc = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as any) }))
          .find(
            (p) =>
              (!tenantId || !p.tenantId || p.tenantId === tenantId) &&
              String(p.subject || '').trim().toLowerCase() === subj
          );
        const opts = matchedDoc ? extractProtaTpOptions(matchedDoc) : [];
        setRoomTpOptions(opts);
      } catch {
        if (active) setRoomTpOptions([]);
      }
    };
    loadTps();
    return () => {
      active = false;
    };
  }, [showAssignmentModal, roomDetail?.room?.className, roomDetail?.room?.subject, tenantId]);

  // Client-side image compression (< 150 KB JPEG) for teacher prompt screenshot/LKS photo
  const compressAndUploadPromptImage = async (file: File) => {
    if (!file || !file.type.startsWith('image/')) {
      alert('Pilih file gambar (PNG/JPG/WebP) untuk lampiran foto soal.');
      return;
    }
    setUploadingPromptImg(true);
    try {
      const dataUrl: string = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
        reader.readAsDataURL(file);
      });
      const blob: Blob = await new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => {
          const maxDim = 1280;
          let w = img.width;
          let h = img.height;
          if (w > maxDim || h > maxDim) {
            if (w >= h) {
              h = Math.round((h * maxDim) / w);
              w = maxDim;
            } else {
              w = Math.round((w * maxDim) / h);
              h = maxDim;
            }
          }
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          ctx?.drawImage(img, 0, 0, w, h);
          canvas.toBlob(
            (b) => (b ? resolve(b) : reject(new Error('Gagal kompresi gambar.'))),
            'image/jpeg',
            0.78
          );
        };
        img.onerror = () => reject(new Error('Gambar tidak valid.'));
        img.src = dataUrl;
      });
      const formData = new FormData();
      formData.append('file', blob, `soal_${Date.now()}.jpg`);
      formData.append('path', `lms-prompts/${tenantId || 'default'}/${profile?.uid || 'teacher'}/${Date.now()}.jpg`);
      const res = await fetch('/api/storage/upload', {
        method: 'POST',
        credentials: 'include',
        body: formData,
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success || !json?.url) {
        throw new Error(json?.error || 'Gagal mengunggah foto soal.');
      }
      setAssForm((p) => ({
        ...p,
        promptAttachmentUrl: json.url,
        promptAttachmentType: 'image',
      }));
    } catch (err: any) {
      alert(err?.message || 'Gagal mengunggah gambar soal.');
    } finally {
      setUploadingPromptImg(false);
    }
  };

  const handlePromptPaste = (e: React.ClipboardEvent) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (let i = 0; i < items.length; i++) {
      if (items[i].type.startsWith('image/')) {
        const file = items[i].getAsFile();
        if (file) {
          e.preventDefault();
          void compressAndUploadPromptImage(file);
        }
        break;
      }
    }
  };

  const handleSaveAssignment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeRoomId || !assForm.title.trim()) return;
    setSavingAss(true);
    try {
      const chosenTp = roomTpOptions.find((t) => t.id === assForm.selectedTpId);
      const metadata: LmsAssignmentMetadata = {
        ...(assForm.assignmentType === 'task' || assForm.assignmentType === 'project'
          ? {
              submissionMode: assForm.submissionMode,
              workMode: assForm.assignmentType === 'project' ? assForm.workMode : 'individual',
            }
          : {}),
        ...(assForm.lksReference.trim() ? { lksReference: assForm.lksReference.trim() } : {}),
        ...(assForm.promptAttachmentUrl.trim()
          ? {
              promptAttachmentUrl: assForm.promptAttachmentUrl.trim(),
              promptAttachmentType: isGoogleDriveUrl(assForm.promptAttachmentUrl)
                ? 'drive'
                : assForm.promptAttachmentType,
            }
          : {}),
        ...(assForm.assignmentType === 'project' && rubricCriteria.length > 0
          ? { rubricCriteria }
          : {}),
        ...(chosenTp
          ? {
              tpId: chosenTp.id,
              tpText: chosenTp.tp,
              tpBab: chosenTp.bab,
              jpWeight: chosenTp.jp,
            }
          : {}),
      };

      const isQuestionBased = assForm.assignmentType === 'quiz' || assForm.assignmentType === 'mixed';
      const res = await fetch(`/api/lms/rooms/${encodeURIComponent(activeRoomId)}/assignments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          tenantId,
          title: assForm.title,
          description: assForm.description,
          assignmentType: assForm.assignmentType,
          maxScore: assForm.maxScore,
          dueDate: assForm.dueDate ? new Date(`${assForm.dueDate}T23:59:00`).getTime() : null,
          questions: isQuestionBased ? questions : [],
          metadata,
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        alert(json?.error || 'Gagal membuat tugas/kuis.');
        return;
      }
      setShowAssignmentModal(false);
      setAssForm({
        title: '',
        description: '',
        assignmentType: 'quiz',
        dueDate: '',
        maxScore: 100,
        submissionMode: 'drive_link',
        workMode: 'individual',
        lksReference: '',
        promptAttachmentUrl: '',
        promptAttachmentType: 'drive',
        selectedTpId: '',
      });
      setRubricCriteria(DEFAULT_PROJECT_RUBRIC);
      setQuestions([]);
      await loadRoomDetail(activeRoomId);
      loadRooms();
    } finally {
      setSavingAss(false);
    }
  };

  const handleDeleteAssignment = async (assId: string) => {
    if (!activeRoomId || frozen) return;
    if (!confirm('Hapus tugas/kuis beserta seluruh pengumpulan siswa di dalamnya?')) return;
    const res = await fetch(
      `/api/lms/assignments/${encodeURIComponent(assId)}?tenantId=${encodeURIComponent(tenantId)}`,
      { method: 'DELETE', credentials: 'include' }
    );
    const json = await res.json().catch(() => null);
    if (!res.ok || !json?.success) {
      alert(json?.error || 'Gagal menghapus tugas.');
      return;
    }
    await loadRoomDetail(activeRoomId);
    loadRooms();
  };

  const openGradingModal = async (assId: string) => {
    setGradingAssId(assId);
    setLoadingSubs(true);
    try {
      const res = await fetch(
        `/api/lms/assignments/${encodeURIComponent(assId)}/submissions?tenantId=${encodeURIComponent(tenantId)}`,
        { credentials: 'include' }
      );
      const json = await res.json().catch(() => null);
      if (res.ok && json?.success) {
        setGradingData(json);
        const initInputs: Record<
          string,
          { score: string; feedback: string; rubricScores?: Record<string, number> }
        > = {};
        (json.submissions || []).forEach((s: any) => {
          initInputs[s.id] = {
            score: s.finalScore != null ? String(s.finalScore) : String(s.autoScore || 0),
            feedback: s.teacherFeedback || '',
            rubricScores: s.metadata?.rubricScores || {},
          };
        });
        setGradeInputs(initInputs);
      } else {
        alert(json?.error || 'Gagal memuat daftar pengumpulan.');
        setGradingAssId(null);
      }
    } finally {
      setLoadingSubs(false);
    }
  };

  const handleGradeSubmission = async (subId: string) => {
    const inp = gradeInputs[subId];
    if (!inp) return;
    setSavingGradeId(subId);
    try {
      const res = await fetch(`/api/lms/submissions/${encodeURIComponent(subId)}/grade`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          tenantId,
          finalScore: Number(inp.score),
          teacherFeedback: inp.feedback,
          rubricScores: inp.rubricScores,
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        alert(json?.error || 'Gagal menyimpan nilai.');
        return;
      }
      if (gradingAssId) await openGradingModal(gradingAssId);
      if (activeRoomId) await loadRoomDetail(activeRoomId);
      loadRooms();
    } finally {
      setSavingGradeId(null);
    }
  };

  const handlePromoteToPortfolio = async (subId: string) => {
    if (frozen || promotingSubId) return;
    setPromotingSubId(subId);
    try {
      const res = await fetch(
        `/api/lms/submissions/${encodeURIComponent(subId)}/promote-portfolio`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({ tenantId }),
        }
      );
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        alert(json?.error || 'Gagal menambahkan ke portofolio siswa.');
        return;
      }
      alert(json.message || 'Karya berhasil masuk ke Portofolio Terverifikasi siswa!');
      if (gradingAssId) await openGradingModal(gradingAssId);
    } finally {
      setPromotingSubId(null);
    }
  };

  const handleVerifyPhysical = async (
    action: 'confirm' | 'reject',
    studentIds: string[]
  ) => {
    if (!gradingAssId || studentIds.length === 0 || frozen) return;
    setVerifyingPhysicalBusy(true);
    try {
      const res = await fetch(
        `/api/lms/assignments/${encodeURIComponent(gradingAssId)}/verify-physical`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({ tenantId, action, studentIds }),
        }
      );
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        alert(json?.error || 'Gagal memverifikasi pengumpulan fisik.');
        return;
      }
      await openGradingModal(gradingAssId);
      if (activeRoomId) await loadRoomDetail(activeRoomId);
    } finally {
      setVerifyingPhysicalBusy(false);
    }
  };

  const handleSyncToGradebook = async (assId: string) => {
    if (frozen) {
      alert('Periode akademik sedang dikunci (Frozen).');
      return;
    }
    setSyncingAssId(assId);
    try {
      const res = await fetch(`/api/lms/assignments/${encodeURIComponent(assId)}/sync-grades`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ tenantId }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        alert(json?.error || 'Gagal sinkronisasi nilai ke Buku Nilai.');
        return;
      }
      alert(json.message || 'Nilai berhasil disinkronkan ke Buku Nilai Formatif!');
      if (activeRoomId) await loadRoomDetail(activeRoomId);
    } finally {
      setSyncingAssId(null);
    }
  };

  // Shared Interactive Book Modals (accessible from BOTH Personal Library landing & Room Detail)
  const bookModals = (
    <>
      {showCreateBookModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleCreateBook}
            className="bg-white rounded-2xl shadow-xl max-w-md w-full overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-gray-100 flex items-center justify-between">
              <h3 className="font-bold text-gray-900 text-sm flex items-center gap-2">
                <Layers className="w-4 h-4 text-violet-600" />
                Buat Buku Digital Interaktif Baru
              </h3>
              <button
                type="button"
                onClick={() => setShowCreateBookModal(false)}
                className="p-1 rounded-lg hover:bg-gray-100 text-gray-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Judul Buku / Modul Interaktif *
                </label>
                <input
                  type="text"
                  required
                  value={newBookTitle}
                  onChange={(e) => setNewBookTitle(e.target.value)}
                  placeholder="Contoh: Modul Interaktif Bab 2 Hukum Newton"
                  className="w-full px-3 py-2 text-sm border border-gray-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-violet-500"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Deskripsi Singkat (Opsional)
                </label>
                <textarea
                  rows={3}
                  value={newBookDesc}
                  onChange={(e) => setNewBookDesc(e.target.value)}
                  placeholder="Ringkasan materi atau petunjuk belajar untuk siswa..."
                  className="w-full px-3 py-2 text-sm border border-gray-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-violet-500"
                />
              </div>
              {!activeRoomId && rooms.length > 0 && (
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">
                    Tautkan Langsung ke Ruang Kelas (Opsional)
                  </label>
                  <select
                    value={newBookRoomId}
                    onChange={(e) => setNewBookRoomId(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-gray-300 rounded-xl bg-white"
                  >
                    <option value="">Simpan sebagai Draf Mandiri dulu</option>
                    {rooms.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.subject} — Kelas {r.className}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <p className="text-[11px] text-gray-500 bg-violet-50 p-3 rounded-xl border border-violet-100">
                Setelah klik buat, <strong>Studio Editor</strong> akan langsung terbuka agar Anda bisa mengunggah file PDF dan memasang objek interaktif / simulasi / AI BYOK.
              </p>
            </div>
            <div className="px-5 py-3.5 bg-gray-50 border-t border-gray-100 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowCreateBookModal(false)}
                className="px-4 py-2 rounded-xl border border-gray-200 text-xs font-semibold text-gray-700 hover:bg-white"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={creatingBook || !newBookTitle.trim()}
                className="px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-700 disabled:opacity-50 text-white text-xs font-bold"
              >
                {creatingBook ? 'Membuat...' : 'Buat & Buka Studio'}
              </button>
            </div>
          </form>
        </div>
      )}

      {assigningBookId && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleAssignBookToRoom}
            className="bg-white rounded-2xl shadow-xl max-w-md w-full overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-gray-100 flex items-center justify-between">
              <h3 className="font-bold text-gray-900 text-sm">Pasang Buku ke Ruang Kelas</h3>
              <button
                type="button"
                onClick={() => setAssigningBookId(null)}
                className="p-1 rounded-lg hover:bg-gray-100 text-gray-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Pilih Ruang Kelas Tujuan *
                </label>
                <select
                  required
                  value={assignTargetRoomId}
                  onChange={(e) => setAssignTargetRoomId(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-gray-300 rounded-xl bg-white"
                >
                  <option value="">-- Pilih Kelas &amp; Mapel Anda --</option>
                  {rooms.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.subject} — Kelas {r.className}
                    </option>
                  ))}
                </select>
              </div>
              <label className="flex items-center gap-2 text-xs text-gray-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={assignPublishNow}
                  onChange={(e) => setAssignPublishNow(e.target.checked)}
                  className="rounded accent-violet-600"
                />
                Langsung terbitkan ke daftar materi siswa di kelas tersebut
              </label>
            </div>
            <div className="px-5 py-3.5 bg-gray-50 border-t border-gray-100 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setAssigningBookId(null)}
                className="px-4 py-2 rounded-xl border border-gray-200 text-xs font-semibold text-gray-700"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={savingAssign || !assignTargetRoomId}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold"
              >
                {savingAssign ? 'Memasang...' : 'Pasang Buku'}
              </button>
            </div>
          </form>
        </div>
      )}

      <Suspense
        fallback={
          editingBookId || previewBookId ? (
            <div className="fixed inset-0 z-50 bg-slate-900/70 flex items-center justify-center text-white text-sm">
              Memuat Studio Buku Interaktif...
            </div>
          ) : null
        }
      >
        {editingBookId && (
          <BookEditorStudioModal
            bookId={editingBookId}
            tenantId={tenantId}
            onClose={() => setEditingBookId(null)}
            onSaved={() => {
              loadMyBooks();
              if (activeRoomId) {
                loadRoomBooks(activeRoomId);
                loadRoomDetail(activeRoomId);
              }
            }}
          />
        )}
        {previewBookId && (
          <FlipbookReaderModal
            bookId={previewBookId}
            tenantId={tenantId}
            viewAs="teacher"
            onClose={() => setPreviewBookId(null)}
          />
        )}
      </Suspense>
    </>
  );

  // --- ROOM LIST VIEW ---
  if (!activeRoomId) {
    const publishedCount = myBooks.filter((b) => b.status === 'published').length;
    return (
      <div className="space-y-8">
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-lg font-bold text-gray-900 flex items-center gap-2">
                <BookOpen className="w-5 h-5 text-blue-600" />
                Kelas Digital (LMS) — Ruang Belajar &amp; Penugasan
              </h3>
              <p className="text-xs text-gray-500 mt-0.5">
                Ruang kelas otomatis disiapkan sesuai penugasan resmi Waka Kurikulum. Nilai tugas dapat disinkronkan 1-klik ke tab Input Nilai.
              </p>
            </div>
            <button
              type="button"
              onClick={() => { loadRooms(); loadMyBooks(); }}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-gray-200 bg-white text-xs font-semibold text-gray-700 hover:bg-gray-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingRooms || loadingMyBooks ? 'animate-spin' : ''}`} /> Segarkan
            </button>
          </div>

          {errorMsg && (
            <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-red-800 text-sm flex items-center gap-2">
              <AlertCircle className="w-5 h-5 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {loadingRooms ? (
            <div className="p-10 flex justify-center">
              <div className="animate-spin h-8 w-8 border-4 border-blue-500 rounded-full border-t-transparent" />
            </div>
          ) : rooms.length === 0 ? (
            <div className="bg-amber-50 border border-amber-200 rounded-xl p-5 flex items-start gap-3 text-sm text-amber-900">
              <AlertCircle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
              <div>
                <p className="font-bold">Belum Ada Ruang Kelas Digital yang Ditugaskan</p>
                <p className="text-xs text-amber-800 mt-1">
                  Sesuai kebijakan RBAC, ruang kelas LMS otomatis terbentuk dari penugasan Kelas &amp; Mata Pelajaran Anda di <strong>Waka Kurikulum (Beban Mengajar / Jadwal KBM)</strong>. Sambil menunggu jadwal, Anda sudah dapat menyusun <strong>Buku Digital Interaktif</strong> di bawah ini!
                </p>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {rooms.map((r) => (
                <div
                  key={r.id}
                  onClick={() => openRoom(r.id)}
                  className="group cursor-pointer bg-white border border-gray-200 hover:border-blue-400 rounded-2xl p-5 shadow-xs hover:shadow-md transition-all flex flex-col justify-between"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2 mb-3">
                      <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-blue-50 text-blue-700 border border-blue-200">
                        Kelas {r.className}
                      </span>
                      {r.pendingGradingCount > 0 && (
                        <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-rose-100 text-rose-700">
                          {r.pendingGradingCount} Perlu Dinilai
                        </span>
                      )}
                    </div>
                    <h4 className="font-bold text-gray-900 text-base group-hover:text-blue-700 transition-colors">
                      {r.subject}
                    </h4>
                    <p className="text-xs text-gray-500 mt-1 line-clamp-2">{r.description}</p>
                  </div>

                  <div className="mt-5 pt-3.5 border-t border-gray-100 grid grid-cols-3 gap-2 text-center text-xs">
                    <div className="bg-gray-50 rounded-lg py-1.5">
                      <div className="font-bold text-gray-900">{r.studentCount}</div>
                      <div className="text-[10px] text-gray-500">Siswa</div>
                    </div>
                    <div className="bg-gray-50 rounded-lg py-1.5">
                      <div className="font-bold text-blue-700">{r.materialCount}</div>
                      <div className="text-[10px] text-gray-500">Materi</div>
                    </div>
                    <div className="bg-gray-50 rounded-lg py-1.5">
                      <div className="font-bold text-indigo-700">{r.assignmentCount}</div>
                      <div className="text-[10px] text-gray-500">Tugas/Kuis</div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* PERSONAL INTERACTIVE BOOK LIBRARY & STUDIO (Always available for Teacher productivity!) */}
        <div className="pt-6 border-t border-gray-200 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h4 className="text-base font-bold text-gray-900 flex items-center gap-2">
                <Sparkles className="w-5 h-5 text-violet-600" />
                Perpustakaan &amp; Studio Buku Interaktif Saya
                <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-violet-100 text-violet-800">
                  {myBooks.length} Karya • {publishedCount} Terbit
                </span>
              </h4>
              <p className="text-xs text-gray-500 mt-0.5">
                Susun modul interaktif (PDF Flipbook, Simulasi, &amp; AI BYOK) kapan saja sebagai portofolio ajar Anda, lalu pasang ke ruang kelas kapan pun siap.
              </p>
            </div>
            {!frozen && (
              <button
                type="button"
                onClick={() => {
                  setNewBookRoomId('');
                  setShowCreateBookModal(true);
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-bold shadow-xs"
              >
                <Plus className="w-4 h-4" /> Buat Buku Interaktif
              </button>
            )}
          </div>

          {loadingMyBooks ? (
            <div className="p-8 flex justify-center">
              <div className="animate-spin h-7 w-7 border-4 border-violet-500 rounded-full border-t-transparent" />
            </div>
          ) : myBooks.length === 0 ? (
            <div className="bg-gradient-to-br from-violet-50/60 to-indigo-50/40 border border-dashed border-violet-200 rounded-2xl p-8 text-center space-y-2">
              <Layers className="w-9 h-9 text-violet-400 mx-auto" />
              <p className="text-sm font-bold text-gray-800">Mulai Susun Buku Digital Interaktif Pertama Anda</p>
              <p className="text-xs text-gray-500 max-w-lg mx-auto">
                Tidak perlu menunggu jadwal KBM terbit. Unggah PDF modul ajar, tambahkan catatan, video, simulasi fisika interaktif, atau minta bantuan Asisten AI sekolah (BYOK).
              </p>
              {!frozen && (
                <button
                  type="button"
                  onClick={() => setShowCreateBookModal(true)}
                  className="mt-2 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-bold"
                >
                  <Plus className="w-4 h-4" /> Buka Studio Buku Sekarang
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {myBooks.map((b) => (
                <div
                  key={b.id}
                  className="bg-white border border-gray-200 hover:border-violet-300 rounded-2xl p-4 flex flex-col justify-between gap-3 shadow-2xs transition"
                >
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <span
                        className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full ${
                          b.status === 'published'
                            ? 'bg-emerald-100 text-emerald-700'
                            : !b.roomId
                              ? 'bg-violet-100 text-violet-800'
                              : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {b.status === 'published'
                          ? `Terbit • ${b.className || 'Kelas'}`
                          : !b.roomId
                            ? 'Draf Mandiri'
                            : `Draf • ${b.className || 'Kelas'}`}
                      </span>
                      <span className="text-[11px] text-gray-400">
                        {b.pageCount} hal • {b.objectCount} obj
                      </span>
                    </div>
                    <h5 className="font-bold text-gray-900 text-sm line-clamp-2">{b.title}</h5>
                    {b.subject && (
                      <p className="text-[11px] font-medium text-indigo-600">
                        {b.subject} {b.className ? `— Kelas ${b.className}` : ''}
                      </p>
                    )}
                    {b.description && (
                      <p className="text-xs text-gray-500 line-clamp-2">{b.description}</p>
                    )}
                  </div>

                  <div className="pt-3 border-t border-gray-100 flex flex-wrap items-center justify-between gap-1.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {!frozen && (
                        <button
                          type="button"
                          onClick={() => setEditingBookId(b.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-700 text-white text-xs font-semibold"
                        >
                          <Layers className="w-3.5 h-3.5" /> Studio
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setPreviewBookId(b.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-gray-100 hover:bg-gray-200 text-gray-700 text-xs font-semibold"
                      >
                        <Eye className="w-3.5 h-3.5" /> Lihat
                      </button>
                      {!frozen && rooms.length > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            setAssigningBookId(b.id);
                            setAssignTargetRoomId(b.roomId || rooms[0].id);
                            setAssignPublishNow(true);
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 text-xs font-semibold"
                        >
                          {b.roomId ? 'Pindah Kelas' : 'Pasang ke Kelas'}
                        </button>
                      )}
                    </div>
                    {!frozen && (
                      <button
                        type="button"
                        onClick={() => handleDeleteBook(b.id)}
                        className="p-1.5 rounded-lg text-gray-400 hover:text-red-600 hover:bg-red-50"
                        title="Hapus buku"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {bookModals}
      </div>
    );
  }

  // --- ROOM DETAIL VIEW ---
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-100 pb-4">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => {
              setActiveRoomId(null);
              setRoomDetail(null);
            }}
            className="p-2 rounded-lg border border-gray-200 hover:bg-gray-50 text-gray-600"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div>
            <h3 className="text-lg font-bold text-gray-900">
              {roomDetail?.room?.subject || 'Memuat...'} — Kelas {roomDetail?.room?.className || '-'}
            </h3>
            <p className="text-xs text-gray-500">
              {roomDetail?.roster?.length || 0} siswa terdaftar otomatis • Terhubung ke Buku Nilai &amp; Orang Tua
            </p>
          </div>
        </div>

        <div className="inline-flex flex-wrap bg-gray-100 p-1 rounded-xl gap-0.5">
          {[
            { id: 'materials', label: `Materi (${roomDetail?.materials?.length || 0})` },
            { id: 'books', label: `Buku Interaktif (${roomBooks.length})` },
            { id: 'assignments', label: `Tugas & Kuis (${roomDetail?.assignments?.length || 0})` },
            { id: 'progress', label: `Progres Siswa (${roomDetail?.roster?.length || 0})` },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setRoomSubTab(t.id as any)}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                roomSubTab === t.id ? 'bg-white text-blue-700 shadow-2xs' : 'text-gray-600 hover:text-gray-900'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {loadingDetail || !roomDetail ? (
        <div className="p-12 flex justify-center">
          <div className="animate-spin h-8 w-8 border-4 border-blue-500 rounded-full border-t-transparent" />
        </div>
      ) : (
        <>
          {/* SUB-TAB 1: MATERIALS */}
          {roomSubTab === 'materials' && (
            <div className="space-y-4">
              <div className="flex justify-between items-center">
                <p className="text-xs text-gray-500">
                  Terbitkan materi langsung dari arsip <strong>LKPD (Versi Siswa) &amp; Materi</strong> Anda atau tautan/file baru agar dapat dibaca siswa.
                </p>
                {!frozen && (
                  <button
                    type="button"
                    onClick={openMaterialModal}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-xs"
                  >
                    <Plus className="w-4 h-4" /> Tambah Materi Kelas
                  </button>
                )}
              </div>

              {(roomDetail.materials || []).length === 0 ? (
                <div className="bg-gray-50 border border-dashed border-gray-200 rounded-xl p-10 text-center text-sm text-gray-500">
                  Belum ada materi diterbitkan ke kelas ini.
                </div>
              ) : (
                <div className="space-y-3">
                  {roomDetail.materials.map((m: any) => (
                    <div
                      key={m.id}
                      className="bg-white border border-gray-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded border ${
                            m.sourceType === 'interactive_book'
                              ? 'bg-violet-50 text-violet-700 border-violet-200'
                              : 'bg-blue-50 text-blue-700 border-blue-200'
                          }`}>
                            {m.sourceType === 'interactive_book'
                              ? 'Buku Interaktif'
                              : m.sourceType === 'teacher_doc'
                                ? 'LKPD / Materi'
                                : m.sourceType === 'file'
                                  ? 'Berkas'
                                  : 'Tautan'}
                          </span>
                          {m.pertemuan && (
                            <span className="text-[11px] text-gray-500 font-medium">Pertemuan {m.pertemuan}</span>
                          )}
                          <span className="text-[11px] text-emerald-700 font-semibold">
                            Dibaca: {m.readCount || 0} / {roomDetail.roster?.length || 0} siswa
                          </span>
                        </div>
                        <h4 className="font-bold text-gray-900 text-sm">{m.title}</h4>
                        {m.description && <p className="text-xs text-gray-600">{m.description}</p>}
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        {m.sourceType === 'interactive_book' && m.sourceRefId && (
                          <button
                            type="button"
                            onClick={() => setPreviewBookId(m.sourceRefId)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-violet-50 text-violet-700 hover:bg-violet-100 text-xs font-semibold"
                          >
                            <BookOpen className="w-3.5 h-3.5" /> Buka Flipbook
                          </button>
                        )}
                        {m.fileUrl && (
                          <a
                            href={m.fileUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-blue-50 text-blue-700 hover:bg-blue-100 text-xs font-semibold"
                          >
                            <ExternalLink className="w-3.5 h-3.5" /> Buka
                          </a>
                        )}
                        {!frozen && (
                          <button
                            type="button"
                            onClick={() => handleDeleteMaterial(m.id)}
                            className="p-2 rounded-lg text-gray-400 hover:text-red-600 hover:bg-red-50"
                            title="Hapus materi"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* SUB-TAB 1B: INTERACTIVE BOOKS (PHASE 2 ENGINE) */}
          {roomSubTab === 'books' && (
            <div className="space-y-4">
              <div className="flex flex-wrap justify-between items-center gap-3">
                <p className="text-xs text-gray-500">
                  Buat <strong>Buku Digital Interaktif (Flipbook PDF)</strong> lengkap dengan simulasi fisika, media, tombol kuis, dan <strong>Asisten AI (BYOK)</strong>.
                </p>
                {!frozen && (
                  <button
                    type="button"
                    onClick={() => setShowCreateBookModal(true)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-bold shadow-xs"
                  >
                    <Plus className="w-4 h-4" /> Buat Buku Interaktif
                  </button>
                )}
              </div>

              {loadingBooks ? (
                <div className="p-10 flex justify-center">
                  <div className="animate-spin h-7 w-7 border-4 border-violet-500 rounded-full border-t-transparent" />
                </div>
              ) : roomBooks.length === 0 ? (
                <div className="bg-violet-50/40 border border-dashed border-violet-200 rounded-xl p-10 text-center space-y-2">
                  <Sparkles className="w-8 h-8 text-violet-400 mx-auto" />
                  <p className="text-sm font-bold text-gray-800">Belum Ada Buku Digital Interaktif</p>
                  <p className="text-xs text-gray-500 max-w-md mx-auto">
                    Unggah PDF modul ajar Anda lalu tambahkan catatan interaktif, video, simulasi fisika, atau manfaatkan Asisten AI sekolah untuk membuat materi yang hidup.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {roomBooks.map((b) => (
                    <div
                      key={b.id}
                      className="bg-white border border-gray-200 rounded-xl p-4 flex flex-col justify-between gap-3 hover:border-violet-300 transition shadow-2xs"
                    >
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full ${
                              b.status === 'published'
                                ? 'bg-emerald-100 text-emerald-700'
                                : 'bg-amber-100 text-amber-800'
                            }`}
                          >
                            {b.status === 'published' ? 'Terbit di Kelas' : 'Draf'}
                          </span>
                          <span className="text-[11px] text-gray-400">
                            {b.pageCount} halaman • {b.objectCount} objek interaktif
                          </span>
                        </div>
                        <h4 className="font-bold text-gray-900 text-sm">{b.title}</h4>
                        {b.description && (
                          <p className="text-xs text-gray-600 line-clamp-2">{b.description}</p>
                        )}
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-3 border-t border-gray-100">
                        <div className="flex items-center gap-2">
                          {!frozen && (
                            <button
                              type="button"
                              onClick={() => setEditingBookId(b.id)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-700 text-white text-xs font-semibold"
                            >
                              <Layers className="w-3.5 h-3.5" /> Buka Studio Editor
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setPreviewBookId(b.id)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-gray-100 hover:bg-gray-200 text-gray-700 text-xs font-semibold"
                          >
                            <Eye className="w-3.5 h-3.5" /> Pratinjau
                          </button>
                        </div>
                        {!frozen && (
                          <button
                            type="button"
                            onClick={() => handleDeleteBook(b.id)}
                            className="p-1.5 rounded-lg text-gray-400 hover:text-red-600 hover:bg-red-50"
                            title="Hapus buku"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* SUB-TAB 2: ASSIGNMENTS & QUIZZES */}
          {roomSubTab === 'assignments' && (
            <div className="space-y-4">
              <div className="flex justify-between items-center">
                <p className="text-xs text-gray-500">
                  Buat tugas pengumpulan atau kuis pilihan ganda (otomatis ternilai) dan sinkronkan nilainya langsung ke <strong>Input Nilai</strong>.
                </p>
                {!frozen && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowAssignmentModal(true);
                      setQuestions([]);
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-xs"
                  >
                    <Plus className="w-4 h-4" /> Buat Tugas / Kuis
                  </button>
                )}
              </div>

              {(roomDetail.assignments || []).length === 0 ? (
                <div className="bg-gray-50 border border-dashed border-gray-200 rounded-xl p-10 text-center text-sm text-gray-500">
                  Belum ada tugas atau kuis pada kelas ini.
                </div>
              ) : (
                <div className="space-y-3">
                  {roomDetail.assignments.map((a: any) => (
                    <div
                      key={a.id}
                      className="bg-white border border-gray-200 rounded-xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-4"
                    >
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200">
                            {a.assignmentType === 'task' ? 'Tugas' : a.assignmentType === 'quiz' ? 'Kuis' : 'Campuran'}
                          </span>
                          {a.questionCount > 0 && (
                            <span className="text-[11px] font-medium text-gray-600">{a.questionCount} soal</span>
                          )}
                          <span className="text-[11px] font-medium text-gray-500">Skor Maks: {a.maxScore}</span>
                          {a.dueDate && (
                            <span className="text-[11px] text-amber-700 font-semibold flex items-center gap-1">
                              <Clock className="w-3 h-3" /> Tenggat:{' '}
                              {new Date(a.dueDate).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' })}
                            </span>
                          )}
                          {a.syncedAssessmentId && (
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700">
                              ✓ Tersinkron ke Buku Nilai
                            </span>
                          )}
                        </div>
                        <h4 className="font-bold text-gray-900 text-sm">{a.title}</h4>
                        {a.description && <p className="text-xs text-gray-600">{a.description}</p>}
                        <p className="text-xs text-gray-500">
                          Terkumpul: <strong>{a.submittedCount}</strong> / {roomDetail.roster?.length || 0} siswa • Dinilai:{' '}
                          <strong className="text-emerald-700">{a.gradedCount}</strong>
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => openGradingModal(a.id)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-50 text-blue-700 hover:bg-blue-100 text-xs font-bold"
                        >
                          <ClipboardList className="w-3.5 h-3.5" /> Periksa ({a.submittedCount})
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSyncToGradebook(a.id)}
                          disabled={syncingAssId === a.id || a.gradedCount === 0 || frozen}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold disabled:opacity-40"
                          title="Kirim semua nilai yang sudah dinilai ke tab Input Nilai (Formatif)"
                        >
                          <Award className="w-3.5 h-3.5" />
                          {syncingAssId === a.id ? 'Menyinkron...' : 'Sinkron ke Nilai'}
                        </button>
                        {!frozen && (
                          <button
                            type="button"
                            onClick={() => handleDeleteAssignment(a.id)}
                            className="p-1.5 rounded-lg text-gray-400 hover:text-red-600 hover:bg-red-50"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* SUB-TAB 3: STUDENT PROGRESS */}
          {roomSubTab === 'progress' && (
            <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-gray-50 border-b border-gray-200 text-xs uppercase text-gray-500">
                    <tr>
                      <th className="px-4 py-3 font-semibold">Nama Siswa</th>
                      <th className="px-4 py-3 font-semibold text-center">Materi Dibaca</th>
                      <th className="px-4 py-3 font-semibold text-center">Tugas Terkumpul</th>
                      <th className="px-4 py-3 font-semibold text-center">Rata-rata Nilai LMS</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {(roomDetail.roster || []).length === 0 ? (
                      <tr>
                        <td colSpan={4} className="px-4 py-8 text-center text-gray-500">
                          Belum ada siswa terdaftar di kelas {roomDetail.room.className}.
                        </td>
                      </tr>
                    ) : (
                      roomDetail.roster.map((st: any) => (
                        <tr key={st.uid} className="hover:bg-gray-50">
                          <td className="px-4 py-3">
                            <div className="font-semibold text-gray-900">{st.name}</div>
                            <div className="text-xs text-gray-500">NISN: {st.nisn || '-'}</div>
                          </td>
                          <td className="px-4 py-3 text-center text-xs font-semibold text-blue-700">
                            {st.materialsRead} / {st.totalMaterials}
                          </td>
                          <td className="px-4 py-3 text-center text-xs font-semibold text-indigo-700">
                            {st.assignmentsSubmitted} / {st.totalAssignments}
                          </td>
                          <td className="px-4 py-3 text-center font-bold text-gray-900">
                            {st.averageScore != null ? st.averageScore : '-'}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}

      {/* MODAL TAMBAH MATERI */}
      {showMaterialModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-gray-100 flex items-center justify-between">
              <h4 className="font-bold text-gray-900">Tambah Materi ke Kelas</h4>
              <button onClick={() => setShowMaterialModal(false)} className="text-gray-400 hover:text-gray-600 p-1">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveMaterial} className="p-5 space-y-4">
              <div className="flex gap-2">
                {[
                  { id: 'teacher_doc', label: 'Dari LKPD & Materi Saya' },
                  { id: 'file', label: 'Upload Berkas' },
                  { id: 'link', label: 'Tautan / YouTube' },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setMatForm((p) => ({ ...p, sourceType: opt.id as any }))}
                    className={`flex-1 py-2 px-2 rounded-lg text-xs font-bold border ${
                      matForm.sourceType === opt.id
                        ? 'bg-blue-50 border-blue-400 text-blue-700'
                        : 'bg-white border-gray-200 text-gray-600'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              {matForm.sourceType === 'teacher_doc' && (
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">
                    Pilih dari Arsip LKPD (Versi Siswa) &amp; Materi
                  </label>
                  <select
                    value={matForm.sourceRefId}
                    onChange={(e) => {
                      const docItem = myTeacherDocs.find((d) => d.id === e.target.value);
                      if (docItem) {
                        setMatForm((p) => ({
                          ...p,
                          sourceRefId: docItem.id,
                          title: `[${docItem.jenis}] ${docItem.judul}`,
                          fileUrl: docItem.fileUrl || docItem.link || '',
                          pertemuan: docItem.pertemuanAkhir && Number(docItem.pertemuanAkhir) > Number(docItem.pertemuan)
                            ? `${docItem.pertemuan}–${docItem.pertemuanAkhir}`
                            : String(docItem.pertemuan || ''),
                        }));
                      }
                    }}
                    className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm bg-white"
                  >
                    <option value="">-- Pilih Dokumen LKPD / Materi --</option>
                    {myTeacherDocs.map((d) => (
                      <option key={d.id} value={d.id}>
                        [{d.jenis}] {d.judul} (Pertemuan {d.pertemuan})
                      </option>
                    ))}
                  </select>
                  <p className="mt-1 text-[11px] text-gray-500">
                    Dokumen RPP otomatis disembunyikan karena merupakan domain privat guru. LKPD yang diterbitkan adalah versi siswa tanpa kunci jawaban.
                  </p>
                </div>
              )}

              {matForm.sourceType === 'file' && (
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Upload PDF / Slide / Gambar</label>
                  <input
                    type="file"
                    accept=".pdf,.doc,.docx,.ppt,.pptx,.jpg,.jpeg,.png"
                    onChange={(e) => handleMaterialFileUpload(e.target.files?.[0])}
                    className="w-full border border-gray-300 rounded-lg px-3 py-2 text-xs"
                  />
                  {uploadingMat && <p className="text-xs text-blue-600 mt-1">Mengunggah berkas...</p>}
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">Judul Materi *</label>
                <input
                  type="text"
                  required
                  value={matForm.title}
                  onChange={(e) => setMatForm((p) => ({ ...p, title: e.target.value }))}
                  placeholder="Contoh: Bab 2 Hukum Newton — Slide & LKPD"
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm"
                />
              </div>

              {matForm.sourceType !== 'teacher_doc' && (
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">URL / Tautan Materi</label>
                  <input
                    type="text"
                    value={matForm.fileUrl}
                    onChange={(e) => setMatForm((p) => ({ ...p, fileUrl: e.target.value }))}
                    placeholder="https://..."
                    className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">Catatan / Petunjuk Belajar</label>
                <textarea
                  rows={2}
                  value={matForm.description}
                  onChange={(e) => setMatForm((p) => ({ ...p, description: e.target.value }))}
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm resize-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowMaterialModal(false)}
                  className="px-4 py-2 rounded-lg border border-gray-300 text-xs font-semibold text-gray-700"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingMat || uploadingMat}
                  className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold disabled:opacity-50"
                >
                  {savingMat ? 'Menyimpan...' : 'Terbitkan Materi'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL BUAT TUGAS / KUIS */}
      {showAssignmentModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b border-gray-100 flex items-center justify-between">
              <h4 className="font-bold text-gray-900">Buat Tugas / Kuis Baru</h4>
              <button onClick={() => setShowAssignmentModal(false)} className="text-gray-400 hover:text-gray-600 p-1">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveAssignment} onPaste={handlePromptPaste} className="p-5 overflow-y-auto space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Judul Tugas / Kuis *</label>
                  <input
                    type="text"
                    required
                    value={assForm.title}
                    onChange={(e) => setAssForm((p) => ({ ...p, title: e.target.value }))}
                    placeholder={
                      assForm.assignmentType === 'project'
                        ? 'Contoh: Proyek Roket Air / Jembatan Archimedes'
                        : assForm.assignmentType === 'task'
                          ? 'Contoh: Latihan LKS Bab 2 Hal. 24'
                          : 'Contoh: Kuis Formatif Bab 2'
                    }
                    className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Tipe</label>
                  <select
                    value={assForm.assignmentType}
                    onChange={(e) => {
                      const nextType = e.target.value as LmsAssignmentType;
                      setAssForm((p) => ({
                        ...p,
                        assignmentType: nextType,
                        submissionMode:
                          nextType === 'project' ? 'drive_link' : p.submissionMode,
                      }));
                    }}
                    className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm bg-white"
                  >
                    <option value="quiz">Kuis Soal (Auto-Nilai PG)</option>
                    <option value="mixed">Campuran (PG + Esai)</option>
                    <option value="task">Tugas Cepat / LKS / Foto Soal</option>
                    <option value="project">Tugas Proyek / Praktik (PjBL)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Tenggat Waktu (Opsional)</label>
                  <input
                    type="date"
                    value={assForm.dueDate}
                    onChange={(e) => setAssForm((p) => ({ ...p, dueDate: e.target.value }))}
                    className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">
                    Tautkan ke TP (Prota/Promes — untuk E-Raport)
                  </label>
                  <select
                    value={assForm.selectedTpId}
                    onChange={(e) => setAssForm((p) => ({ ...p, selectedTpId: e.target.value }))}
                    className="w-full border border-gray-300 rounded-lg px-3 py-2 text-xs bg-white"
                  >
                    <option value="">-- Opsional (Tanpa Tautan TP) --</option>
                    {roomTpOptions.map((tp) => (
                      <option key={tp.id} value={tp.id}>
                        {tp.label.slice(0, 95)}
                      </option>
                    ))}
                  </select>
                </div>
                {assForm.assignmentType === 'task' && (
                  <>
                    <div>
                      <label className="block text-xs font-semibold text-gray-700 mb-1">
                        Referensi LKS / Buku (Opsional)
                      </label>
                      <input
                        type="text"
                        value={assForm.lksReference}
                        onChange={(e) => setAssForm((p) => ({ ...p, lksReference: e.target.value }))}
                        placeholder="Mis: LKS Fisika Hal. 24 No. 1–5"
                        className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-gray-700 mb-1">
                        Cara Pengumpulan Siswa
                      </label>
                      <select
                        value={assForm.submissionMode}
                        onChange={(e) =>
                          setAssForm((p) => ({ ...p, submissionMode: e.target.value as LmsSubmissionMode }))
                        }
                        className="w-full border border-gray-300 rounded-lg px-3 py-2 text-xs bg-white"
                      >
                        <option value="drive_link">Wajib Link Google Drive (Foto/PDF)</option>
                        <option value="text_or_drive">Teks Singkat atau Link Google Drive</option>
                        <option value="offline_class">Kumpulkan Fisik di Kelas (Tanpa Upload)</option>
                      </select>
                    </div>
                  </>
                )}
                {assForm.assignmentType === 'project' && (
                  <>
                    <div>
                      <label className="block text-xs font-semibold text-gray-700 mb-1">Mode Kerja Proyek</label>
                      <select
                        value={assForm.workMode}
                        onChange={(e) =>
                          setAssForm((p) => ({ ...p, workMode: e.target.value as LmsWorkMode }))
                        }
                        className="w-full border border-gray-300 rounded-lg px-3 py-2 text-xs bg-white"
                      >
                        <option value="group">Berkelompok (Siswa tulis nama anggota)</option>
                        <option value="individual">Individu</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-gray-700 mb-1">
                        Bukti Pengumpulan Proyek
                      </label>
                      <select
                        value={assForm.submissionMode}
                        onChange={(e) =>
                          setAssForm((p) => ({ ...p, submissionMode: e.target.value as LmsSubmissionMode }))
                        }
                        className="w-full border border-gray-300 rounded-lg px-3 py-2 text-xs bg-white"
                      >
                        <option value="drive_link">Wajib Link Google Drive (Foto/Video Uji Coba)</option>
                        <option value="offline_class">Demonstrasi Langsung di Kelas (Tanpa Upload)</option>
                      </select>
                    </div>
                  </>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">Petunjuk / Instruksi</label>
                <textarea
                  rows={2}
                  value={assForm.description}
                  onChange={(e) => setAssForm((p) => ({ ...p, description: e.target.value }))}
                  placeholder={
                    assForm.assignmentType === 'project'
                      ? 'Jelaskan alat/bahan, target uji coba (mis: jarak luncur roket air / beban jembatan), dan hal yang difoto/divideokan...'
                      : 'Tuliskan instruksi pengerjaan bagi siswa...'
                  }
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm resize-none"
                />
              </div>

              {/* Prompt attachment (Google Drive link OR Ctrl+V Screenshot / Image Upload) */}
              {(assForm.assignmentType === 'task' || assForm.assignmentType === 'project') && (
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-700">
                      Lampiran Soal / Panduan (Opsional — Tempel Ctrl+V Screenshot atau Link Drive)
                    </span>
                    <label className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-slate-300 hover:bg-slate-100 text-[11px] font-bold text-slate-700 cursor-pointer">
                      <Upload className="w-3.5 h-3.5" />
                      {uploadingPromptImg ? 'Mengompres...' : 'Unggah Foto Soal'}
                      <input
                        type="file"
                        accept="image/*"
                        disabled={uploadingPromptImg}
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) void compressAndUploadPromptImage(f);
                        }}
                        className="hidden"
                      />
                    </label>
                  </div>
                  <input
                    type="text"
                    value={assForm.promptAttachmentUrl}
                    onChange={(e) =>
                      setAssForm((p) => ({
                        ...p,
                        promptAttachmentUrl: e.target.value,
                        promptAttachmentType: isGoogleDriveUrl(e.target.value) ? 'drive' : 'link',
                      }))
                    }
                    placeholder="Tempel link Google Drive PDF/Foto soal, atau tekan Ctrl+V screenshot di modal ini..."
                    className="w-full border border-gray-300 rounded-lg px-3 py-1.5 text-xs bg-white"
                  />
                  {assForm.promptAttachmentUrl && assForm.promptAttachmentType === 'image' && (
                    <div className="relative inline-block">
                      <img
                        src={assForm.promptAttachmentUrl}
                        alt="Pratinjau foto soal"
                        className="max-h-36 rounded-lg border border-slate-200"
                      />
                      <button
                        type="button"
                        onClick={() => setAssForm((p) => ({ ...p, promptAttachmentUrl: '' }))}
                        className="absolute -top-2 -right-2 bg-rose-600 text-white rounded-full p-0.5"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* Project Rubric Builder */}
              {assForm.assignmentType === 'project' && (
                <div className="rounded-xl border border-indigo-200 bg-indigo-50/40 p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-indigo-900">
                      Rubrik Penilaian Proyek (Total: {rubricCriteria.reduce((s, c) => s + Number(c.maxPoints || 0), 0)} poin)
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setRubricCriteria((prev) => [
                          ...prev,
                          { id: `crit_${Date.now()}`, label: 'Kriteria Tambahan', maxPoints: 10 },
                        ])
                      }
                      className="text-[11px] font-bold text-indigo-700 hover:underline"
                    >
                      + Tambah Kriteria
                    </button>
                  </div>
                  <div className="space-y-2">
                    {rubricCriteria.map((c, idx) => (
                      <div key={c.id} className="flex items-center gap-2">
                        <input
                          type="text"
                          value={c.label}
                          onChange={(e) =>
                            setRubricCriteria((prev) =>
                              prev.map((x, i) => (i === idx ? { ...x, label: e.target.value } : x))
                            )
                          }
                          className="flex-1 border border-gray-300 rounded-lg px-2.5 py-1.5 text-xs bg-white"
                        />
                        <input
                          type="number"
                          min={1}
                          max={100}
                          value={c.maxPoints}
                          onChange={(e) =>
                            setRubricCriteria((prev) =>
                              prev.map((x, i) =>
                                i === idx ? { ...x, maxPoints: Math.max(1, Number(e.target.value) || 1) } : x
                              )
                            )
                          }
                          className="w-20 border border-gray-300 rounded-lg px-2 py-1.5 text-xs bg-white text-center font-bold"
                        />
                        {rubricCriteria.length > 1 && (
                          <button
                            type="button"
                            onClick={() => setRubricCriteria((prev) => prev.filter((_, i) => i !== idx))}
                            className="text-gray-400 hover:text-rose-600 p-1"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {(assForm.assignmentType === 'quiz' || assForm.assignmentType === 'mixed') && (
                <div className="space-y-3 pt-2 border-t border-gray-100">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold uppercase text-gray-700">Daftar Soal ({questions.length})</span>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => addQuestionDraft('multiple_choice')}
                        className="px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-700 hover:bg-indigo-100 text-xs font-bold"
                      >
                        + Pilihan Ganda
                      </button>
                      <button
                        type="button"
                        onClick={() => addQuestionDraft('essay')}
                        className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 hover:bg-emerald-100 text-xs font-bold"
                      >
                        + Esai
                      </button>
                    </div>
                  </div>

                  {questions.map((q, qIdx) => (
                    <div key={qIdx} className="p-3.5 rounded-xl border border-gray-200 bg-gray-50 space-y-2.5">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-gray-800">
                          Soal #{qIdx + 1} ({q.questionType === 'multiple_choice' ? 'Pilihan Ganda' : 'Esai'})
                        </span>
                        <div className="flex items-center gap-2">
                          <label className="text-xs text-gray-600 flex items-center gap-1">
                            Poin:
                            <input
                              type="number"
                              min={1}
                              value={q.points}
                              onChange={(e) => {
                                const next = [...questions];
                                next[qIdx].points = Number(e.target.value) || 10;
                                setQuestions(next);
                              }}
                              className="w-16 border border-gray-300 rounded px-2 py-0.5 text-xs bg-white"
                            />
                          </label>
                          <button
                            type="button"
                            onClick={() => setQuestions(questions.filter((_, idx) => idx !== qIdx))}
                            className="text-red-500 hover:text-red-700"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                      <input
                        type="text"
                        required
                        value={q.prompt}
                        onChange={(e) => {
                          const next = [...questions];
                          next[qIdx].prompt = e.target.value;
                          setQuestions(next);
                        }}
                        placeholder="Tulis pertanyaan..."
                        className="w-full border border-gray-300 rounded-lg px-3 py-1.5 text-sm bg-white"
                      />
                      {q.questionType === 'multiple_choice' && (
                        <div className="space-y-1.5">
                          {q.options.map((opt, oIdx) => (
                            <div key={oIdx} className="flex items-center gap-2">
                              <input
                                type="radio"
                                name={`correct_${qIdx}`}
                                checked={Boolean(opt) && q.correctAnswer === opt}
                                onChange={() => {
                                  const next = [...questions];
                                  next[qIdx].correctAnswer = opt;
                                  setQuestions(next);
                                }}
                                title="Tandai sebagai kunci jawaban"
                              />
                              <input
                                type="text"
                                required
                                value={opt}
                                onChange={(e) => {
                                  const next = [...questions];
                                  const prevVal = next[qIdx].options[oIdx];
                                  next[qIdx].options[oIdx] = e.target.value;
                                  if (next[qIdx].correctAnswer === prevVal) {
                                    next[qIdx].correctAnswer = e.target.value;
                                  }
                                  setQuestions(next);
                                }}
                                placeholder={`Opsi ${String.fromCharCode(65 + oIdx)}`}
                                className="flex-1 border border-gray-300 rounded-lg px-2.5 py-1 text-xs bg-white"
                              />
                            </div>
                          ))}
                          <p className="text-[11px] text-gray-500">Pilih bulatan radio di kiri untuk menandai kunci jawaban benar (auto-nilai).</p>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-3 border-t border-gray-100">
                <button
                  type="button"
                  onClick={() => setShowAssignmentModal(false)}
                  className="px-4 py-2 rounded-lg border border-gray-300 text-xs font-semibold text-gray-700"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingAss}
                  className="px-5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold disabled:opacity-50"
                >
                  {savingAss ? 'Menyimpan...' : 'Terbitkan ke Siswa'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL PERIKSA & NILAI PENGUMPULAN SISWA */}
      {gradingAssId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-gray-100 flex items-center justify-between">
              <div>
                <h4 className="font-bold text-gray-900">
                  Pengumpulan &amp; Penilaian — {gradingData?.assignment?.title || '...'}
                </h4>
                <p className="text-xs text-gray-500">
                  Skor Maksimal: {gradingData?.assignment?.maxScore || 100}
                </p>
              </div>
              <button onClick={() => setGradingAssId(null)} className="text-gray-400 hover:text-gray-600 p-1">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-4">
              {loadingSubs ? (
                <div className="py-10 text-center text-sm text-gray-500">Memuat pengumpulan siswa...</div>
              ) : (
                <>
                  {/* PANEL VERIFIKASI CEPAT TUGAS FISIK / LKS / LISAN */}
                  {gradingData?.assignment?.metadata?.submissionMode === 'offline_class' && (() => {
                    const subsList: any[] = gradingData.submissions || [];
                    const rosterList: any[] = gradingData.roster || [];
                    const subByUid = new Map(subsList.map((s) => [s.studentId, s]));
                    const pendingSubs = subsList.filter(
                      (s) =>
                        s.metadata?.physicalVerification === 'pending_teacher_check' ||
                        (!s.metadata?.physicalVerification && s.status !== 'returned')
                    );
                    const confirmedSubs = subsList.filter(
                      (s) => s.metadata?.physicalVerification === 'confirmed'
                    );
                    const unreportedStudents = rosterList.filter((st) => {
                      const s = subByUid.get(st.uid);
                      return !s || s.metadata?.physicalVerification === 'rejected';
                    });
                    const dueMs = gradingData.assignment.dueDate ? Number(gradingData.assignment.dueDate) : null;

                    return (
                      <div className="rounded-xl border border-teal-200 bg-teal-50/60 p-4 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <h5 className="text-xs font-extrabold text-teal-950 uppercase tracking-wide">
                              Verifikasi Cepat Tugas Fisik / LKS (Poin Disiplin Otomatis)
                            </h5>
                            <p className="text-[11px] text-teal-800 mt-0.5">
                              Menunggu Cek: <strong>{pendingSubs.length}</strong> • Diterima:{' '}
                              <strong>{confirmedSubs.length}</strong> • Belum Lapor:{' '}
                              <strong>{unreportedStudents.length}</strong>
                              {dueMs ? ` • Tenggat: ${new Date(dueMs).toLocaleString('id-ID')}` : ''}
                            </p>
                          </div>
                          {pendingSubs.length > 0 && !frozen && (
                            <button
                              type="button"
                              disabled={verifyingPhysicalBusy}
                              onClick={() =>
                                handleVerifyPhysical(
                                  'confirm',
                                  pendingSubs.map((s) => s.studentId)
                                )
                              }
                              className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold shadow-xs"
                            >
                              ✓ Konfirmasi Semua ({pendingSubs.length})
                            </button>
                          )}
                        </div>

                        {pendingSubs.length > 0 && (
                          <div className="space-y-1.5">
                            <p className="text-[11px] font-bold text-amber-800">
                              Menunggu Pengecekan Meja Guru:
                            </p>
                            {pendingSubs.map((s) => {
                              const isOnTime = !dueMs || Number(s.submittedAt) <= dueMs;
                              return (
                                <div
                                  key={s.id}
                                  className="flex flex-wrap items-center justify-between gap-2 bg-white border border-amber-200 rounded-lg px-3 py-2 text-xs"
                                >
                                  <div className="min-w-0">
                                    <span className="font-bold text-gray-900">{s.studentName}</span>
                                    <span className="ml-2 text-[11px] text-gray-500">
                                      Lapor: {new Date(s.submittedAt).toLocaleString('id-ID')}
                                    </span>
                                    <span
                                      className={`ml-2 text-[10px] font-bold px-2 py-0.5 rounded-full ${
                                        isOnTime
                                          ? 'bg-emerald-100 text-emerald-800'
                                          : 'bg-amber-100 text-amber-800'
                                      }`}
                                    >
                                      {isOnTime ? 'Tepat Waktu (+5 Poin)' : 'Terlambat (+2 Poin)'}
                                    </span>
                                  </div>
                                  {!frozen && (
                                    <div className="flex items-center gap-1.5 shrink-0">
                                      <button
                                        type="button"
                                        disabled={verifyingPhysicalBusy}
                                        onClick={() => handleVerifyPhysical('confirm', [s.studentId])}
                                        className="px-2.5 py-1 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold disabled:opacity-50"
                                      >
                                        ✓ Terima
                                      </button>
                                      <button
                                        type="button"
                                        disabled={verifyingPhysicalBusy}
                                        onClick={() => handleVerifyPhysical('reject', [s.studentId])}
                                        className="px-2.5 py-1 rounded-md bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-[11px] font-bold disabled:opacity-50"
                                      >
                                        ✕ Belum Ada
                                      </button>
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )}

                        {unreportedStudents.length > 0 && !frozen && (
                          <details className="text-xs">
                            <summary className="cursor-pointer font-semibold text-teal-900 hover:underline">
                              Siswa Belum Melapor di HP ({unreportedStudents.length}) — klik untuk Terima Langsung jika bukunya sudah di meja
                            </summary>
                            <div className="mt-2 grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-44 overflow-y-auto pr-1">
                              {unreportedStudents.map((st: any) => (
                                <div
                                  key={st.uid}
                                  className="flex items-center justify-between gap-2 bg-white border border-gray-200 rounded-lg px-2.5 py-1.5"
                                >
                                  <span className="truncate font-medium text-gray-800">{st.name}</span>
                                  <button
                                    type="button"
                                    disabled={verifyingPhysicalBusy}
                                    onClick={() => handleVerifyPhysical('confirm', [st.uid])}
                                    className="px-2 py-0.5 rounded bg-teal-600 hover:bg-teal-700 text-white text-[10px] font-bold shrink-0 disabled:opacity-50"
                                  >
                                    ✓ Terima Langsung
                                  </button>
                                </div>
                              ))}
                            </div>
                          </details>
                        )}
                      </div>
                    );
                  })()}

                  {(gradingData?.submissions || []).length === 0 ? (
                    <div className="py-10 text-center text-sm text-gray-500">Belum ada siswa yang mengumpulkan tugas ini.</div>
                  ) : (
                    gradingData.submissions.map((sub: any) => {
                  const inp = gradeInputs[sub.id] || { score: '', feedback: '' };
                  return (
                    <div key={sub.id} className="border border-gray-200 rounded-xl p-4 space-y-3 bg-gray-50/50">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <span className="font-bold text-gray-900 text-sm">{sub.studentName}</span>
                          <span className="ml-2 text-xs text-gray-500">
                            Dikumpulkan: {new Date(sub.submittedAt).toLocaleString('id-ID')}
                          </span>
                        </div>
                        <span
                          className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full ${
                            sub.status === 'graded'
                              ? 'bg-emerald-100 text-emerald-700'
                              : sub.metadata?.physicalVerification === 'confirmed'
                                ? 'bg-teal-100 text-teal-800'
                                : sub.metadata?.physicalVerification === 'rejected'
                                  ? 'bg-rose-100 text-rose-700'
                                  : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {sub.status === 'graded'
                            ? `Dinilai: ${sub.finalScore}/${sub.maxScore}`
                            : sub.metadata?.physicalVerification === 'confirmed'
                              ? `✓ Diterima (+${sub.metadata?.disciplinePointsAwarded ?? 5} Poin)`
                              : sub.metadata?.physicalVerification === 'rejected'
                                ? '✕ Belum Diterima'
                                : 'Menunggu Nilai'}
                        </span>
                      </div>

                      {sub.metadata?.groupMembers && (
                        <p className="text-xs text-indigo-800 bg-indigo-50 border border-indigo-200 rounded-lg px-3 py-1.5">
                          <strong>Anggota Kelompok:</strong> {sub.metadata.groupMembers}
                        </p>
                      )}
                      {sub.textResponse && (
                        <div className="bg-white border border-gray-200 rounded-lg p-3 text-xs text-gray-800 whitespace-pre-wrap">
                          {sub.textResponse}
                        </div>
                      )}
                      {sub.metadata?.reflectionNote && (
                        <div className="bg-amber-50/70 border border-amber-200 rounded-lg p-3 text-xs text-amber-950 whitespace-pre-wrap">
                          <strong className="block mb-0.5 text-amber-800">Refleksi Proyek Siswa:</strong>
                          {sub.metadata.reflectionNote}
                        </div>
                      )}
                      <div className="flex flex-wrap items-center gap-3">
                        {sub.attachmentUrl && (
                          <a
                            href={sub.attachmentUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-50 border border-blue-200 text-xs font-bold text-blue-700 hover:bg-blue-100"
                          >
                            <ExternalLink className="w-3.5 h-3.5" /> Buka Link Google Drive Karya
                          </a>
                        )}
                        {sub.metadata?.videoLinkUrl && (
                          <a
                            href={sub.metadata.videoLinkUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-violet-50 border border-violet-200 text-xs font-bold text-violet-700 hover:bg-violet-100"
                          >
                            <ExternalLink className="w-3.5 h-3.5" /> Tonton Video Uji Coba
                          </a>
                        )}
                      </div>

                      {/* Rubric Grading Helper (for PjBL projects with rubricCriteria) */}
                      {Array.isArray(gradingData?.assignment?.metadata?.rubricCriteria) &&
                        gradingData.assignment.metadata.rubricCriteria.length > 0 && (
                          <div className="rounded-lg bg-white border border-indigo-200 p-3 space-y-2">
                            <p className="text-[11px] font-bold uppercase text-indigo-700">
                              Penilaian Rubrik Proyek (Otomatis Menjumlah Nilai)
                            </p>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                              {gradingData.assignment.metadata.rubricCriteria.map((crit: LmsRubricCriterion) => {
                                const rScores = inp.rubricScores || {};
                                return (
                                  <div key={crit.id} className="flex items-center justify-between gap-2 text-xs">
                                    <span className="text-gray-700 truncate">
                                      {crit.label} (maks {crit.maxPoints})
                                    </span>
                                    <input
                                      type="number"
                                      min={0}
                                      max={crit.maxPoints}
                                      value={rScores[crit.id] ?? ''}
                                      onChange={(e) => {
                                        const val = Math.max(0, Math.min(crit.maxPoints, Number(e.target.value) || 0));
                                        const nextRubric = { ...rScores, [crit.id]: val };
                                        const sum = computeRubricTotal(
                                          gradingData.assignment.metadata.rubricCriteria,
                                          nextRubric
                                        );
                                        setGradeInputs((p) => ({
                                          ...p,
                                          [sub.id]: {
                                            ...inp,
                                            rubricScores: nextRubric,
                                            score: String(sum.earned),
                                          },
                                        }));
                                      }}
                                      className="w-16 border border-gray-300 rounded px-2 py-1 text-center font-bold"
                                    />
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        )}

                      {Array.isArray(sub.answers) && sub.answers.length > 0 && (
                        <div className="space-y-1.5">
                          {sub.answers.map((ans: any, idx: number) => {
                            const q = (gradingData.questions || []).find((qq: any) => qq.id === ans.questionId);
                            return (
                              <div key={idx} className="bg-white border border-gray-200 rounded-lg p-2.5 text-xs">
                                <div className="font-semibold text-gray-700">
                                  {idx + 1}. {q?.prompt || 'Soal'}
                                </div>
                                <div className="mt-1 flex items-center justify-between gap-2">
                                  <span className="text-gray-900">Jawaban: {ans.answerText || '-'}</span>
                                  {ans.isCorrect !== null && (
                                    <span
                                      className={`font-bold ${
                                        ans.isCorrect ? 'text-emerald-600' : 'text-rose-600'
                                      }`}
                                    >
                                      {ans.isCorrect ? `✓ Benar (+${ans.earnedPoints})` : '✗ Salah (0)'}
                                    </span>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}

                      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-2 border-t border-gray-200">
                        <input
                          type="number"
                          min={0}
                          max={sub.maxScore}
                          value={inp.score}
                          onChange={(e) =>
                            setGradeInputs((p) => ({ ...p, [sub.id]: { ...inp, score: e.target.value } }))
                          }
                          placeholder={`Nilai (0-${sub.maxScore})`}
                          className="w-full sm:w-28 border border-gray-300 rounded-lg px-3 py-1.5 text-xs bg-white font-bold"
                        />
                        <input
                          type="text"
                          value={inp.feedback}
                          onChange={(e) =>
                            setGradeInputs((p) => ({ ...p, [sub.id]: { ...inp, feedback: e.target.value } }))
                          }
                          placeholder="Komentar / feedback untuk siswa..."
                          className="flex-1 border border-gray-300 rounded-lg px-3 py-1.5 text-xs bg-white"
                        />
                        <button
                          type="button"
                          onClick={() => handleGradeSubmission(sub.id)}
                          disabled={savingGradeId === sub.id || frozen}
                          className="inline-flex items-center justify-center gap-1 px-4 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold disabled:opacity-50"
                        >
                          <Send className="w-3.5 h-3.5" />
                          {savingGradeId === sub.id ? 'Menyimpan...' : 'Simpan Nilai'}
                        </button>
                      </div>

                      {sub.status === 'graded' &&
                        (gradingData?.assignment?.assignmentType === 'project' ||
                          gradingData?.assignment?.assignmentType === 'task') && (
                          <div className="flex justify-end pt-1">
                            {sub.metadata?.promotedToPortfolio ? (
                              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-full">
                                <Award className="w-3.5 h-3.5" /> Sudah Masuk Portofolio Siswa
                              </span>
                            ) : (
                              <button
                                type="button"
                                disabled={promotingSubId === sub.id || frozen}
                                onClick={() => handlePromoteToPortfolio(sub.id)}
                                className="inline-flex items-center gap-1 text-[11px] font-bold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 px-3 py-1 rounded-lg disabled:opacity-50"
                              >
                                <Sparkles className="w-3.5 h-3.5" />
                                {promotingSubId === sub.id ? 'Menyimpan...' : 'Jadikan Portofolio Siswa'}
                              </button>
                            )}
                          </div>
                        )}
                    </div>
                  );
                })
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {bookModals}
    </div>
  );
}
