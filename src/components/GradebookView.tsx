import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  BookOpenCheck,
  CheckCircle2,
  ChevronDown,
  Download,
  FileDown,
  FileSpreadsheet,
  Lock,
  Pencil,
  Plus,
  Printer,
  Save,
  Search,
  SlidersHorizontal,
  Trash2,
  Unlock,
  Upload,
  X,
} from 'lucide-react';
import type {
  AssessmentColumn,
  AssessmentType,
  DatabaseState,
  UserAccount,
} from '../types/curriculum.ts';
import { buildSupervisionReviewId } from '../services/firestoreSync.ts';
import {
  calculateStudentSubjectSummary,
  exportToCSV,
  formatNipLabel,
  formatPrintDateDMY,
} from '../utils/calculations.ts';
import { exportGradesXLSX } from '../utils/gradeExcel.ts';
import { exportGradebookPDF } from '../utils/gradebookPrintPdf.ts';
import { getStudentsForClass } from '../utils/studentOrder.ts';
import {
  canUserAccessClassSubject,
  getAllowedClassesForUserSubject,
  getAllowedSubjectsForUser,
  resolveTeacherForClassSubject,
  resolveValidClassSubjectPair,
} from '../utils/teachingAssignments.ts';
import {
  getMergedTpBankOptions,
  loadBankTpFromStorage,
  normalizeTingkatDigit,
} from '../utils/tpBankStorage.ts';
import { GradeImportModal } from './GradeImportModal.tsx';
import { KopSuratHeader } from './KopSuratHeader.tsx';
import { PrintPreviewModal } from './PrintPreviewModal.tsx';
import { ConfirmDialog, Modal } from './UiPrimitives.tsx';

interface GradebookViewProps {
  db: DatabaseState;
  currentUser?: UserAccount | null;
  selectedClassId: string;
  selectedSubjectId: string;
  onChangeClass: (classId: string) => void;
  onChangeSubject: (subjectId: string) => void;
  onSaveGrades: (
    classId: string,
    subjectId: string,
    records: Array<{
      studentId: string;
      scores: Record<string, number | null>;
      catatanGuru?: string;
    }>,
    options?: { silent?: boolean },
  ) => Promise<void>;
  onAddAssessment: (
    payload: Omit<AssessmentColumn, 'id'> & { applyToAllClasses?: boolean },
  ) => Promise<void>;
  onApplyDefaultAssessments: (payload: {
    classId?: string;
    subjectId?: string;
    applyAllEmpty?: boolean;
  }) => Promise<void>;
  onUpdateAssessment: (
    id: string,
    payload: Partial<AssessmentColumn>,
  ) => Promise<void>;
  onDeleteAssessment: (id: string) => Promise<void>;
  onToggleSubmit: (
    subjectId: string,
    classId: string,
    submitted: boolean,
  ) => Promise<void>;
  onUpdateSubjectWeights: (
    subjectId: string,
    weights: {
      kktp: number;
      bobotFormatif: number;
      bobotSumatifLM: number;
      bobotSumatifTengah: number;
      bobotSumatifAkhir: number;
    },
  ) => Promise<void>;
}

const JENIS_LABEL: Record<AssessmentType, string> = {
  formatif: 'Formatif (TP)',
  sumatif_lm: 'Sumatif LM',
  sumatif_tengah: 'PTS / STS',
  sumatif_akhir: 'Sumatif Akhir',
};

export function GradebookView({
  db,
  currentUser,
  selectedClassId,
  selectedSubjectId,
  onChangeClass,
  onChangeSubject,
  onSaveGrades,
  onAddAssessment,
  onApplyDefaultAssessments,
  onUpdateAssessment,
  onDeleteAssessment,
  onToggleSubmit,
  onUpdateSubjectWeights,
}: GradebookViewProps) {
  const isGuruUser = currentUser?.role === 'guru';

  const allowedSubjects = useMemo(
    () => getAllowedSubjectsForUser(currentUser, db.subjects),
    [currentUser, db.subjects],
  );

  const allowedClasses = useMemo(
    () => getAllowedClassesForUserSubject(currentUser, db.classes),
    [currentUser, db.classes],
  );

  // Ensure guru always lands on a valid (classId, subjectId) teaching pair
  useEffect(() => {
    if (!isGuruUser || !currentUser) return;
    if (allowedSubjects.length === 0 || allowedClasses.length === 0) return;
    if (canUserAccessClassSubject(currentUser, selectedClassId, selectedSubjectId)) {
      return;
    }
    const pair = resolveValidClassSubjectPair(
      currentUser,
      db.classes,
      db.subjects,
      selectedClassId,
      selectedSubjectId,
    );
    if (pair.classId && pair.classId !== selectedClassId) {
      onChangeClass(pair.classId);
    }
    if (pair.subjectId && pair.subjectId !== selectedSubjectId) {
      onChangeSubject(pair.subjectId);
    }
  }, [
    isGuruUser,
    currentUser,
    allowedSubjects.length,
    allowedClasses.length,
    db.classes,
    db.subjects,
    selectedClassId,
    selectedSubjectId,
    onChangeClass,
    onChangeSubject,
  ]);

  const handleSelectClass = (nextClassId: string) => {
    onChangeClass(nextClassId);
    if (
      isGuruUser &&
      currentUser &&
      !canUserAccessClassSubject(currentUser, nextClassId, selectedSubjectId)
    ) {
      const pair = resolveValidClassSubjectPair(
        currentUser,
        db.classes,
        db.subjects,
        nextClassId,
        undefined,
      );
      if (pair.subjectId) onChangeSubject(pair.subjectId);
    }
  };

  const handleSelectSubject = (nextSubjectId: string) => {
    onChangeSubject(nextSubjectId);
    if (
      isGuruUser &&
      currentUser &&
      !canUserAccessClassSubject(currentUser, selectedClassId, nextSubjectId)
    ) {
      const pair = resolveValidClassSubjectPair(
        currentUser,
        db.classes,
        db.subjects,
        undefined,
        nextSubjectId,
      );
      if (pair.classId) onChangeClass(pair.classId);
    }
  };

  const currentClass = (isGuruUser ? allowedClasses : db.classes).find(
    (c) => c.id === selectedClassId,
  );
  const currentSubject = allowedSubjects.find((s) => s.id === selectedSubjectId);
  const assignedTeacher = useMemo(() => {
    if (!currentSubject || !currentClass) return null;
    return resolveTeacherForClassSubject(db, currentSubject, currentClass.id);
  }, [db, currentSubject, currentClass]);

  const classStudents = useMemo(
    () => getStudentsForClass(db.students, selectedClassId),
    [db.students, selectedClassId],
  );

  const classAssessments = useMemo(() => {
    const order: Record<AssessmentType, number> = {
      formatif: 1,
      sumatif_lm: 2,
      sumatif_tengah: 3,
      sumatif_akhir: 4,
    };
    return db.assessments
      .filter(
        (a) =>
          a.classId === selectedClassId && a.subjectId === selectedSubjectId,
      )
      .sort((a, b) => order[a.jenis] - order[b.jenis]);
  }, [db.assessments, selectedClassId, selectedSubjectId]);

  const formatifCols = classAssessments.filter((a) => a.jenis === 'formatif');
  const sumatifLmCols = classAssessments.filter(
    (a) => a.jenis === 'sumatif_lm',
  );
  const sumatifTengahCols = classAssessments.filter(
    (a) => a.jenis === 'sumatif_tengah',
  );
  const sumatifAkhirCols = classAssessments.filter(
    (a) => a.jenis === 'sumatif_akhir',
  );

  // Local editable draft scores keyed by studentId -> assessmentId -> string value
  const [draftScores, setDraftScores] = useState<
    Record<string, Record<string, string>>
  >({});
  const [draftNotes, setDraftNotes] = useState<Record<string, string>>({});
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [saving, setSaving] = useState(false);
  const [showDeskripsi, setShowDeskripsi] = useState(true);

  const activeContextKey = `${selectedClassId}__${selectedSubjectId}`;
  const hydratedContextRef = useRef<string>('');
  const hasUnsavedRef = useRef(false);
  const savingRef = useRef(false);
  const draftVersionRef = useRef(0);
  const pendingFlushRef = useRef<{
    contextKey: string;
    classId: string;
    subjectId: string;
    records: Array<{
      studentId: string;
      scores: Record<string, number | null>;
      catatanGuru?: string;
    }>;
  } | null>(null);
  const onSaveGradesRef = useRef(onSaveGrades);
  onSaveGradesRef.current = onSaveGrades;

  // Keep latest flush payload synced whenever drafts change
  useEffect(() => {
    if (!hasUnsavedChanges || !selectedClassId || !selectedSubjectId) {
      pendingFlushRef.current = null;
      return;
    }
    const records = classStudents.map((stu) => {
      const stuDraft = draftScores[stu.id] ?? {};
      const scores: Record<string, number | null> = {};
      for (const col of classAssessments) {
        const raw = stuDraft[col.id];
        if (raw === undefined || raw.trim() === '') {
          scores[col.id] = null;
        } else {
          const num = Number(raw);
          scores[col.id] = Number.isNaN(num)
            ? null
            : Math.max(0, Math.min(100, num));
        }
      }
      return {
        studentId: stu.id,
        scores,
        catatanGuru: draftNotes[stu.id] ?? '',
      };
    });
    pendingFlushRef.current = {
      contextKey: activeContextKey,
      classId: selectedClassId,
      subjectId: selectedSubjectId,
      records,
    };
  }, [
    activeContextKey,
    classAssessments,
    classStudents,
    draftNotes,
    draftScores,
    hasUnsavedChanges,
    selectedClassId,
    selectedSubjectId,
  ]);

  // Flush any pending unsaved changes on unmount
  useEffect(() => {
    return () => {
      const pending = pendingFlushRef.current;
      if (pending && hasUnsavedRef.current) {
        void onSaveGradesRef
          .current(pending.classId, pending.subjectId, pending.records, {
            silent: true,
          })
          .catch(() => {});
      }
    };
  }, []);

  // Sync draft state when class, subject, or db.grades changes (never clobber active typing)
  useEffect(() => {
    const contextChanged = hydratedContextRef.current !== activeContextKey;
    if (contextChanged) {
      const pending = pendingFlushRef.current;
      if (
        pending &&
        pending.contextKey !== activeContextKey &&
        hasUnsavedRef.current
      ) {
        void onSaveGradesRef
          .current(pending.classId, pending.subjectId, pending.records, {
            silent: true,
          })
          .catch(() => {});
      }
      hydratedContextRef.current = activeContextKey;
      hasUnsavedRef.current = false;
      setHasUnsavedChanges(false);
    } else if (hasUnsavedRef.current || savingRef.current) {
      // Preserve in-flight drafts; only ensure newly added students/columns have keys
      setDraftScores((prev) => {
        let changed = false;
        const next = { ...prev };
        for (const stu of classStudents) {
          if (!next[stu.id]) {
            next[stu.id] = {};
            changed = true;
          }
          for (const col of classAssessments) {
            if (next[stu.id][col.id] === undefined) {
              next[stu.id] = { ...next[stu.id], [col.id]: '' };
              changed = true;
            }
          }
        }
        return changed ? next : prev;
      });
      return;
    }

    const nextScores: Record<string, Record<string, string>> = {};
    const nextNotes: Record<string, string> = {};

    for (const stu of classStudents) {
      const rec = db.grades.find(
        (g) =>
          g.classId === selectedClassId &&
          g.subjectId === selectedSubjectId &&
          g.studentId === stu.id,
      );
      nextScores[stu.id] = {};
      for (const col of classAssessments) {
        const val = rec?.scores?.[col.id];
        nextScores[stu.id][col.id] =
          typeof val === 'number' && !Number.isNaN(val) ? String(val) : '';
      }
      nextNotes[stu.id] = rec?.catatanGuru ?? '';
    }
    setDraftScores(nextScores);
    setDraftNotes(nextNotes);
    hasUnsavedRef.current = false;
    setHasUnsavedChanges(false);
  }, [
    activeContextKey,
    classStudents,
    classAssessments,
    db.grades,
    selectedClassId,
    selectedSubjectId,
  ]);

  // Add / Edit Assessment Modal state
  const [assessmentModalOpen, setAssessmentModalOpen] = useState(false);
  const [editingAssessment, setEditingAssessment] =
    useState<AssessmentColumn | null>(null);
  const [formJenis, setFormJenis] = useState<AssessmentType>('formatif');
  const [formNama, setFormNama] = useState('');
  const [formDeskripsiTp, setFormDeskripsiTp] = useState('');
  const [formTanggal, setFormTanggal] = useState(
    new Date().toISOString().slice(0, 10),
  );
  const [formApplyAllClasses, setFormApplyAllClasses] = useState(false);
  const [applyingTemplate, setApplyingTemplate] = useState(false);

  // Delete Assessment confirmation
  const [deleteTarget, setDeleteTarget] = useState<AssessmentColumn | null>(
    null,
  );

  // Import Excel Modal
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [importFeedback, setImportFeedback] = useState<string | null>(null);

  // Subject KKTP & Weights Modal
  const [weightsModalOpen, setWeightsModalOpen] = useState(false);
  const [wKktp, setWKktp] = useState(75);
  const [wFormatif, setWFormatif] = useState(30);
  const [wLm, setWLm] = useState(30);
  const [wPts, setWPts] = useState(20);
  const [wSas, setWSas] = useState(20);
  const [savingWeights, setSavingWeights] = useState(false);

  // Mobile-friendly entry mode & controls
  const [mobileEntryMode, setMobileEntryMode] = useState<'all' | 'focus'>('all');
  const [mobileFocusColId, setMobileFocusColId] = useState('');
  const [mobileStudentSearch, setMobileStudentSearch] = useState('');
  const [mobileActionsOpen, setMobileActionsOpen] = useState(false);
  const [printPreviewOpen, setPrintPreviewOpen] = useState(false);
  const mobileActionsRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!mobileActionsOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (
        mobileActionsRef.current &&
        !mobileActionsRef.current.contains(e.target as Node)
      ) {
        setMobileActionsOpen(false);
      }
    };
    window.addEventListener('mousedown', handleOutside);
    return () => window.removeEventListener('mousedown', handleOutside);
  }, [mobileActionsOpen]);

  const isSubmitted =
    currentSubject?.submittedClassIds.includes(selectedClassId) ?? false;

  const currentSupervisionReview = useMemo(() => {
    if (!selectedClassId || !selectedSubjectId) return undefined;
    const targetId = `${selectedClassId}__${selectedSubjectId}`;
    const reviewId = buildSupervisionReviewId('nilai', targetId);
    return (db.supervisionReviews ?? []).find((rv) => rv.id === reviewId);
  }, [db.supervisionReviews, selectedClassId, selectedSubjectId]);

  const handleScoreChange = (
    studentId: string,
    assessmentId: string,
    raw: string,
  ) => {
    if (raw !== '' && !/^\d{0,3}(\.\d?)?$/.test(raw)) return;
    if (raw !== '' && Number(raw) > 100) return;

    draftVersionRef.current += 1;
    hasUnsavedRef.current = true;
    setDraftScores((prev) => ({
      ...prev,
      [studentId]: {
        ...(prev[studentId] ?? {}),
        [assessmentId]: raw,
      },
    }));
    setHasUnsavedChanges(true);
  };

  const handleKeyDownCell = (
    e: React.KeyboardEvent<HTMLInputElement>,
    rowIndex: number,
    colId: string,
  ) => {
    if (e.key === 'Enter' || e.key === 'ArrowDown') {
      e.preventDefault();
      const next = document.querySelector<HTMLInputElement>(
        `input[data-cell="${rowIndex + 1}__${colId}"]`,
      );
      next?.focus();
      next?.select();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      const prev = document.querySelector<HTMLInputElement>(
        `input[data-cell="${rowIndex - 1}__${colId}"]`,
      );
      prev?.focus();
      prev?.select();
    }
  };

  const handleKeyDownMobileFocus = (
    e: React.KeyboardEvent<HTMLInputElement>,
    rowIndex: number,
  ) => {
    if (e.key === 'Enter' || e.key === 'ArrowDown') {
      e.preventDefault();
      const next = document.querySelector<HTMLInputElement>(
        `input[data-mobile-focus-row="${rowIndex + 1}"]`,
      );
      next?.focus();
      next?.select();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      const prev = document.querySelector<HTMLInputElement>(
        `input[data-mobile-focus-row="${rowIndex - 1}"]`,
      );
      prev?.focus();
      prev?.select();
    }
  };

  const parsedRecordsForSave = () => {
    return classStudents.map((stu) => {
      const stuDraft = draftScores[stu.id] ?? {};
      const scores: Record<string, number | null> = {};
      for (const col of classAssessments) {
        const raw = stuDraft[col.id];
        if (raw === undefined || raw.trim() === '') {
          scores[col.id] = null;
        } else {
          const num = Number(raw);
          scores[col.id] = Number.isNaN(num)
            ? null
            : Math.max(0, Math.min(100, num));
        }
      }
      return {
        studentId: stu.id,
        scores,
        catatanGuru: draftNotes[stu.id] ?? '',
      };
    });
  };

  const handleSave = async (silent = false) => {
    if (!selectedClassId || !selectedSubjectId || savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    const saveVersion = draftVersionRef.current;
    try {
      await onSaveGrades(
        selectedClassId,
        selectedSubjectId,
        parsedRecordsForSave(),
        { silent },
      );
      if (draftVersionRef.current === saveVersion) {
        hasUnsavedRef.current = false;
        setHasUnsavedChanges(false);
        pendingFlushRef.current = null;
      }
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  // Debounced auto-save after 1.2s of inactivity
  useEffect(() => {
    if (!hasUnsavedChanges || saving || !selectedClassId || !selectedSubjectId) {
      return;
    }
    const timer = window.setTimeout(() => {
      void handleSave(true).catch(() => {});
    }, 1200);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasUnsavedChanges, saving, selectedClassId, selectedSubjectId, draftScores, draftNotes]);

  const handleOpenNewAssessment = () => {
    setEditingAssessment(null);
    setFormJenis('formatif');
    setFormNama('');
    setFormDeskripsiTp('');
    setFormTanggal(new Date().toISOString().slice(0, 10));
    setFormApplyAllClasses(false);
    setAssessmentModalOpen(true);
  };

  const handleOpenEditAssessment = (col: AssessmentColumn) => {
    setEditingAssessment(col);
    setFormJenis(col.jenis);
    setFormNama(col.nama);
    setFormDeskripsiTp(col.deskripsiTp);
    setFormTanggal(col.tanggal);
    setAssessmentModalOpen(true);
  };

  const handleSubmitAssessmentModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formNama.trim()) return;
    if (editingAssessment) {
      await onUpdateAssessment(editingAssessment.id, {
        jenis: formJenis,
        nama: formNama.trim(),
        deskripsiTp: formDeskripsiTp.trim() || formNama.trim(),
        tanggal: formTanggal,
      });
    } else {
      await onAddAssessment({
        classId: selectedClassId,
        subjectId: selectedSubjectId,
        jenis: formJenis,
        nama: formNama.trim(),
        deskripsiTp: formDeskripsiTp.trim() || formNama.trim(),
        tanggal: formTanggal,
        applyToAllClasses: formApplyAllClasses,
      });
    }
    setAssessmentModalOpen(false);
  };

  const handleApplyExcelImport = async (
    updates: Array<{
      studentId: string;
      scores: Record<string, string>;
      catatanGuru?: string;
    }>,
    stats: { matchedStudents: number; updatedCells: number },
  ) => {
    if (!selectedClassId || !selectedSubjectId) return;

    const nextScores: Record<string, Record<string, string>> = {
      ...draftScores,
    };
    const nextNotes: Record<string, string> = { ...draftNotes };

    for (const upd of updates) {
      nextScores[upd.studentId] = {
        ...(nextScores[upd.studentId] ?? {}),
        ...upd.scores,
      };
      if (upd.catatanGuru !== undefined) {
        nextNotes[upd.studentId] = upd.catatanGuru;
      }
    }

    const recordsToSave = classStudents.map((stu) => {
      const stuDraft = nextScores[stu.id] ?? {};
      const scores: Record<string, number | null> = {};
      for (const col of classAssessments) {
        const raw = stuDraft[col.id];
        if (raw === undefined || raw.trim() === '') {
          scores[col.id] = null;
        } else {
          const num = Number(raw);
          scores[col.id] = Number.isNaN(num)
            ? null
            : Math.max(0, Math.min(100, num));
        }
      }
      return {
        studentId: stu.id,
        scores,
        catatanGuru: nextNotes[stu.id] ?? '',
      };
    });

    draftVersionRef.current += 1;
    const saveVersion = draftVersionRef.current;
    hasUnsavedRef.current = true;
    setDraftScores(nextScores);
    setDraftNotes(nextNotes);
    setHasUnsavedChanges(true);

    savingRef.current = true;
    setSaving(true);
    try {
      await onSaveGrades(selectedClassId, selectedSubjectId, recordsToSave, {
        silent: false,
      });
      if (draftVersionRef.current === saveVersion) {
        hasUnsavedRef.current = false;
        setHasUnsavedChanges(false);
        pendingFlushRef.current = null;
      }
      setImportFeedback(
        `Impor Excel berhasil: ${stats.matchedStudents} siswa (${stats.updatedCells} nilai) diterapkan & disimpan ke cloud.`,
      );
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  // Compute live summaries from draftScores
  const liveSummaries = useMemo(() => {
    if (!currentSubject) return [];
    return classStudents.map((stu, idx) => {
      const existingRec = db.grades.find(
        (g) =>
          g.classId === selectedClassId &&
          g.subjectId === selectedSubjectId &&
          g.studentId === stu.id,
      );
      const stuDraft = draftScores[stu.id] ?? {};
      const liveScores: Record<string, number | null> = {};
      for (const col of classAssessments) {
        const raw = stuDraft[col.id];
        if (raw !== undefined && raw.trim() !== '' && !Number.isNaN(Number(raw))) {
          liveScores[col.id] = Number(raw);
        } else {
          liveScores[col.id] = null;
        }
      }
      const simulatedRecord = existingRec
        ? { ...existingRec, scores: liveScores }
        : {
            id: `${selectedClassId}__${selectedSubjectId}__${stu.id}`,
            classId: selectedClassId,
            subjectId: selectedSubjectId,
            studentId: stu.id,
            scores: liveScores,
            katrolScore: null,
            catatanGuru: '',
            updatedAt: '',
          };

      return {
        absenNo: stu.noAbsen ?? idx + 1,
        student: stu,
        summary: calculateStudentSubjectSummary(
          stu,
          currentSubject,
          classAssessments,
          simulatedRecord,
        ),
      };
    });
  }, [
    classStudents,
    classAssessments,
    currentSubject,
    db.grades,
    draftScores,
    selectedClassId,
    selectedSubjectId,
  ]);

  const classStats = useMemo(() => {
    const valid = liveSummaries
      .map((r) => r.summary.nilaiAkhir)
      .filter((v): v is number => v !== null);
    const avg =
      valid.length > 0
        ? Math.round((valid.reduce((a, b) => a + b, 0) / valid.length) * 10) /
          10
        : null;
    const tuntas = liveSummaries.filter(
      (r) => r.summary.tuntasKKTP === true,
    ).length;
    const hasKatrol = liveSummaries.some(
      (r) => r.summary.katrolScore !== null,
    );
    return { avg, tuntas, filled: valid.length, hasKatrol };
  }, [liveSummaries]);

  const handleExportCSV = () => {
    if (!currentClass || !currentSubject) return;
    const headers = [
      'No',
      'NIS',
      'NISN',
      'Nama Siswa',
      'L/P',
      ...classAssessments.map((a) => `${a.nama} (${JENIS_LABEL[a.jenis]})`),
      'Rata Formatif',
      'Rata Sumatif LM',
      'Rata PTS/STS',
      'Sumatif Akhir',
      'Nilai Murni',
      'Nilai Katrol',
      'Nilai Akhir',
      'Status KKTP',
      'Deskripsi Capaian Kompetensi',
    ];

    const rows = liveSummaries.map(({ absenNo, student, summary }) => {
      const stuDraft = draftScores[student.id] ?? {};
      return [
        absenNo,
        student.nis,
        student.nisn,
        student.nama,
        student.jenisKelamin,
        ...classAssessments.map((a) => stuDraft[a.id] ?? ''),
        summary.avgFormatif ?? '',
        summary.avgSumatifLM ?? '',
        summary.avgSumatifTengah ?? '',
        summary.avgSumatifAkhir ?? '',
        summary.nilaiMurni ?? '',
        summary.katrolScore ?? '',
        summary.nilaiAkhir ?? '',
        summary.tuntasKKTP === null
          ? '-'
          : summary.tuntasKKTP
            ? 'Tuntas'
            : 'Perlu Bimbingan',
        summary.deskripsiCapaian,
      ];
    });

    exportToCSV(
      `Nilai_${currentSubject.kode}_${currentClass.nama}.csv`,
      headers,
      rows,
    );
  };

  const filteredMobileSummaries = useMemo(() => {
    const q = mobileStudentSearch.trim().toLowerCase();
    if (!q) return liveSummaries;
    return liveSummaries.filter(
      ({ student }) =>
        student.nama.toLowerCase().includes(q) ||
        student.nis.toLowerCase().includes(q),
    );
  }, [liveSummaries, mobileStudentSearch]);

  if (isGuruUser && (allowedSubjects.length === 0 || allowedClasses.length === 0)) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 text-center space-y-2">
        <p className="text-sm font-medium text-slate-900">
          Belum Ada Mata Pelajaran &amp; Kelas yang Ditugaskan
        </p>
        <p className="text-xs text-slate-500">
          Hubungi Urusan Kurikulum agar mata pelajaran per kelas Anda ditambahkan pada akun @{currentUser.username} di menu Master Data → Akun Guru.
        </p>
      </div>
    );
  }

  if (!currentClass || !currentSubject) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 text-center">
        <p className="text-sm text-slate-600">
          Tambahkan minimal satu kelas dan satu mata pelajaran di Master Data untuk mulai mengisi nilai.
        </p>
      </div>
    );
  }

  const orderedCols = [
    ...formatifCols,
    ...sumatifLmCols,
    ...sumatifTengahCols,
    ...sumatifAkhirCols,
  ];

  const activeMobileFocusCol =
    orderedCols.find((c) => c.id === mobileFocusColId) ?? orderedCols[0] ?? null;

  const effectiveTeacherName =
    assignedTeacher?.nama || currentSubject.guruPengampu;
  const effectiveTeacherNip =
    assignedTeacher?.nip ?? currentSubject.nipGuru;

  const handleExportExcel = (mode: 'full' | 'template' = 'full') => {
    if (!currentClass || !currentSubject) return;
    exportGradesXLSX({
      config: db.config,
      classroom: currentClass,
      subject: currentSubject,
      teacherName: effectiveTeacherName,
      orderedCols,
      rows: liveSummaries.map(({ absenNo, student, summary }) => ({
        absenNo,
        student,
        summary,
        draftRow: draftScores[student.id] ?? {},
        catatanGuru: draftNotes[student.id] ?? '',
      })),
      hasKatrol: classStats.hasKatrol,
      mode,
      includeExistingScores: mode === 'full',
    });
  };

  const handleExportPDF = () => {
    if (!currentClass || !currentSubject) return;
    exportGradebookPDF({
      config: db.config,
      classroom: currentClass,
      subject: {
        ...currentSubject,
        guruPengampu: effectiveTeacherName,
        nipGuru: effectiveTeacherNip,
      },
      orderedCols,
      rows: liveSummaries.map(({ student, summary }) => ({
        student,
        summary,
        draftRow: draftScores[student.id] ?? {},
      })),
      hasKatrol: classStats.hasKatrol,
      showDeskripsi,
    });
  };

  const handleOpenWeightsModal = () => {
    if (!currentSubject) return;
    setWKktp(currentSubject.kktp);
    setWFormatif(currentSubject.bobotFormatif);
    setWLm(currentSubject.bobotSumatifLM);
    setWPts(currentSubject.bobotSumatifTengah ?? 0);
    setWSas(currentSubject.bobotSumatifAkhir);
    setWeightsModalOpen(true);
  };

  const handleSubmitWeightsModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentSubject) return;
    const clampW = (v: number) =>
      Math.max(0, Math.min(100, Number.isFinite(v) ? v : 0));
    const clean = {
      kktp: Math.round(clampW(wKktp)),
      bobotFormatif: clampW(wFormatif),
      bobotSumatifLM: clampW(wLm),
      bobotSumatifTengah: clampW(wPts),
      bobotSumatifAkhir: clampW(wSas),
    };
    if (
      clean.bobotFormatif +
        clean.bobotSumatifLM +
        clean.bobotSumatifTengah +
        clean.bobotSumatifAkhir <=
      0
    ) {
      return;
    }
    setSavingWeights(true);
    try {
      await onUpdateSubjectWeights(currentSubject.id, clean);
      setWeightsModalOpen(false);
    } finally {
      setSavingWeights(false);
    }
  };

  const handlePrintGradebook = () => {
    let didPrint = false;
    const onBeforePrint = () => {
      didPrint = true;
    };
    window.addEventListener('beforeprint', onBeforePrint, { once: true });
    window.print();
    window.setTimeout(() => {
      window.removeEventListener('beforeprint', onBeforePrint);
      if (!didPrint) {
        handleExportPDF();
      }
    }, 350);
  };

  const gradebookPrintContent = (
    <div className="bg-white text-black">
      <KopSuratHeader config={db.config} compact />
      <div className="pb-2.5 mb-3 text-center">
        <h2 className="text-sm sm:text-base font-bold text-slate-900">
          DAFTAR NILAI FORMATIF &amp; SUMATIF KURIKULUM MERDEKA
        </h2>
        <p className="text-xs text-slate-700 mt-1">
          Tahun Ajaran {db.config.tahunAjaran} · Semester {db.config.semester} · Kelas{' '}
          {currentClass.nama} · Mata Pelajaran: {currentSubject.nama} · Guru Pengampu:{' '}
          {effectiveTeacherName}
          {effectiveTeacherNip ? ` (${formatNipLabel(effectiveTeacherNip)})` : ''}
        </p>
      </div>

      {classStudents.length > 0 ? (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse border border-slate-400 text-[10px] text-slate-900">
            <thead>
              <tr className="bg-slate-100 font-semibold">
                <th className="border border-slate-400 py-1.5 px-1.5 text-center w-7">
                  No
                </th>
                <th className="border border-slate-400 py-1.5 px-1.5 text-center w-14">
                  NIS
                </th>
                <th className="border border-slate-400 py-1.5 px-2 text-left">
                  Nama Siswa
                </th>
                {orderedCols.map((col) => (
                  <th
                    key={col.id}
                    className="border border-slate-400 py-1.5 px-1.5 text-center"
                  >
                    {col.nama}
                  </th>
                ))}
                <th className="border border-slate-400 py-1.5 px-1.5 text-right">
                  Rata F
                </th>
                <th className="border border-slate-400 py-1.5 px-1.5 text-right">
                  Rata S
                </th>
                <th className="border border-slate-400 py-1.5 px-1.5 text-right">
                  Murni
                </th>
                {classStats.hasKatrol && (
                  <th className="border border-slate-400 py-1.5 px-1.5 text-right">
                    Katrol
                  </th>
                )}
                <th className="border border-slate-400 py-1.5 px-1.5 text-right font-bold">
                  Akhir
                </th>
                <th className="border border-slate-400 py-1.5 px-1.5 text-center">
                  KKTP
                </th>
                {showDeskripsi && (
                  <th className="border border-slate-400 py-1.5 px-2 text-left">
                    Deskripsi Capaian
                  </th>
                )}
              </tr>
            </thead>
            <tbody>
              {liveSummaries.map(({ absenNo, student, summary }) => {
                const stuDraft = draftScores[student.id] ?? {};
                const sumatifParts = [
                  summary.avgSumatifLM,
                  (currentSubject.bobotSumatifTengah ?? 0) > 0
                    ? summary.avgSumatifTengah
                    : null,
                  summary.avgSumatifAkhir,
                ].filter((v): v is number => v !== null);
                const avgSumatifCombined =
                  sumatifParts.length > 0
                    ? Math.round(
                        (sumatifParts.reduce((a, b) => a + b, 0) /
                          sumatifParts.length) *
                          10,
                      ) / 10
                    : null;

                return (
                  <tr key={student.id}>
                    <td className="border border-slate-400 py-1 px-1.5 text-center font-mono tabular-nums">
                      {absenNo}
                    </td>
                    <td className="border border-slate-400 py-1 px-1.5 text-center font-mono tabular-nums">
                      {student.nis || '-'}
                    </td>
                    <td className="border border-slate-400 py-1 px-2 font-medium">
                      {student.nama}
                    </td>
                    {orderedCols.map((col) => (
                      <td
                        key={col.id}
                        className="border border-slate-400 py-1 px-1.5 text-right font-mono tabular-nums"
                      >
                        {stuDraft[col.id] || '—'}
                      </td>
                    ))}
                    <td className="border border-slate-400 py-1 px-1.5 text-right font-mono tabular-nums">
                      {summary.avgFormatif !== null
                        ? summary.avgFormatif.toFixed(1)
                        : '—'}
                    </td>
                    <td className="border border-slate-400 py-1 px-1.5 text-right font-mono tabular-nums">
                      {avgSumatifCombined !== null
                        ? avgSumatifCombined.toFixed(1)
                        : '—'}
                    </td>
                    <td className="border border-slate-400 py-1 px-1.5 text-right font-mono tabular-nums">
                      {summary.nilaiMurni !== null
                        ? summary.nilaiMurni.toFixed(1)
                        : '—'}
                    </td>
                    {classStats.hasKatrol && (
                      <td className="border border-slate-400 py-1 px-1.5 text-right font-mono tabular-nums">
                        {summary.katrolScore !== null
                          ? summary.katrolScore.toFixed(1)
                          : '—'}
                      </td>
                    )}
                    <td className="border border-slate-400 py-1 px-1.5 text-right font-mono font-bold tabular-nums">
                      {summary.nilaiAkhir !== null
                        ? summary.nilaiAkhir.toFixed(1)
                        : '—'}
                    </td>
                    <td className="border border-slate-400 py-1 px-1.5 text-center">
                      {summary.tuntasKKTP === null
                        ? 'Belum'
                        : summary.tuntasKKTP
                          ? 'Tuntas'
                          : 'Bimbingan'}
                    </td>
                    {showDeskripsi && (
                      <td className="border border-slate-400 py-1 px-2 leading-snug">
                        {summary.deskripsiCapaian || '—'}
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="text-xs text-slate-500 py-4 text-center border border-slate-300 rounded">
          Belum ada data siswa di kelas ini.
        </p>
      )}

      <div className="grid grid-cols-2 gap-12 pt-8 text-xs text-slate-800">
        <div>
          <p>Mengetahui,</p>
          <p>Kepala Sekolah</p>
          <div className="h-16" />
          <p className="font-semibold underline">{db.config.kepalaSekolah}</p>
          <p className="text-[11px] font-mono mt-0.5">
            {formatNipLabel(db.config.nipKepalaSekolah)}
          </p>
        </div>
        <div>
          <p>
            {db.config.kota ? `${db.config.kota}, ` : ''}
            {formatPrintDateDMY()}
          </p>
          <p>Guru Mata Pelajaran {currentSubject.nama}</p>
          <div className="h-16" />
          <p className="font-semibold underline">{effectiveTeacherName}</p>
          <p className="text-[11px] font-mono mt-0.5">
            {formatNipLabel(effectiveTeacherNip)}
          </p>
        </div>
      </div>
    </div>
  );

  return (
    <div className="space-y-4 sm:space-y-6">

      {/* Header & Actions */}
      <div className="flex flex-col xl:flex-row xl:items-end justify-between gap-4 no-print">
        <div className="flex items-start gap-3">
          <div className="hidden sm:flex w-11 h-11 rounded-xl bg-gradient-to-br from-sky-600 to-cyan-600 text-white shadow-xs items-center justify-center shrink-0">
            <BookOpenCheck className="w-5 h-5" />
          </div>
          <div>
            <h1 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
              Input Nilai Formatif &amp; Sumatif
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 mt-1">
              Guru pengampu tinggal mengisi nilai berdasarkan daftar siswa resmi per kelas.
            </p>
          </div>
        </div>

        {/* Mobile Compact Actions */}
        <div className="grid grid-cols-2 gap-2 sm:hidden">
          <button
            type="button"
            onClick={handleOpenNewAssessment}
            className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-sky-800 bg-sky-50 border border-sky-200 rounded-xl active:bg-sky-100 whitespace-nowrap"
          >
            <Plus className="w-4 h-4 shrink-0" />
            <span>Tambah Asesmen</span>
          </button>

          <button
            type="button"
            onClick={() => void handleSave(false)}
            disabled={saving || !hasUnsavedChanges}
            className={`min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-xl transition-all whitespace-nowrap ${
              hasUnsavedChanges
                ? 'bg-gradient-to-r from-teal-600 to-sky-600 text-white shadow-xs active:opacity-90'
                : 'bg-emerald-50 text-emerald-700 border border-emerald-200 cursor-default'
            }`}
          >
            <Save className="w-4 h-4 shrink-0" />
            <span>
              {saving
                ? 'Menyimpan...'
                : hasUnsavedChanges
                  ? 'Simpan Nilai'
                  : 'Tersimpan'}
            </span>
          </button>

          <button
            type="button"
            onClick={async () => {
              if (hasUnsavedChanges) {
                await handleSave(true);
              }
              await onToggleSubmit(
                selectedSubjectId,
                selectedClassId,
                !isSubmitted,
              );
            }}
            className={`min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-xl border transition-colors whitespace-nowrap ${
              isSubmitted
                ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                : 'bg-gradient-to-r from-indigo-600 to-violet-600 border-transparent text-white shadow-xs'
            }`}
          >
            {isSubmitted ? (
              <>
                <Unlock className="w-3.5 h-3.5 shrink-0" />
                <span>Terkumpul</span>
              </>
            ) : (
              <>
                <Lock className="w-3.5 h-3.5 shrink-0" />
                <span>Setor Nilai</span>
              </>
            )}
          </button>

          <div className="relative" ref={mobileActionsRef}>
            <button
              type="button"
              onClick={() => setMobileActionsOpen((prev) => !prev)}
              className="w-full min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg active:bg-slate-50 whitespace-nowrap"
            >
              <span>Ekspor &amp; Lainnya</span>
              <ChevronDown className="w-3.5 h-3.5 text-slate-500 shrink-0" />
            </button>

            {mobileActionsOpen && (
              <div className="absolute right-0 mt-1.5 w-52 bg-white border border-slate-200 rounded-xl shadow-lg py-1.5 z-30">
                <button
                  type="button"
                  onClick={() => {
                    setMobileActionsOpen(false);
                    handleOpenWeightsModal();
                  }}
                  className="w-full min-h-[44px] px-3.5 py-2 text-left text-xs font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-2.5"
                >
                  <SlidersHorizontal className="w-4 h-4 text-teal-700 shrink-0" />
                  <span>Atur KKTP &amp; Bobot</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMobileActionsOpen(false);
                    setImportModalOpen(true);
                  }}
                  className="w-full min-h-[44px] px-3.5 py-2 text-left text-xs font-medium text-teal-800 hover:bg-teal-50 flex items-center gap-2.5"
                >
                  <Upload className="w-4 h-4 text-teal-700 shrink-0" />
                  <span>Impor Excel (.xlsx / .csv)</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMobileActionsOpen(false);
                    handleExportExcel('full');
                  }}
                  className="w-full min-h-[44px] px-3.5 py-2 text-left text-xs font-medium text-emerald-800 hover:bg-emerald-50 flex items-center gap-2.5"
                >
                  <FileSpreadsheet className="w-4 h-4 text-emerald-700 shrink-0" />
                  <span>Ekspor Excel (.xlsx)</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMobileActionsOpen(false);
                    handleExportExcel('template');
                  }}
                  className="w-full min-h-[44px] px-3.5 py-2 text-left text-xs font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-2.5"
                >
                  <Download className="w-4 h-4 text-slate-500 shrink-0" />
                  <span>Unduh Template Nilai (.xlsx)</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMobileActionsOpen(false);
                    handleExportPDF();
                  }}
                  className="w-full min-h-[44px] px-3.5 py-2 text-left text-xs font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-2.5"
                >
                  <FileDown className="w-4 h-4 text-slate-500 shrink-0" />
                  <span>Unduh PDF</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMobileActionsOpen(false);
                    handleExportCSV();
                  }}
                  className="w-full min-h-[44px] px-3.5 py-2 text-left text-xs font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-2.5"
                >
                  <Download className="w-4 h-4 text-slate-500 shrink-0" />
                  <span>Ekspor CSV</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMobileActionsOpen(false);
                    setPrintPreviewOpen(true);
                  }}
                  className="w-full min-h-[44px] px-3.5 py-2 text-left text-xs font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-2.5"
                >
                  <Printer className="w-4 h-4 text-slate-500 shrink-0" />
                  <span>Pratinjau &amp; Cetak</span>
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Desktop Actions */}
        <div className="hidden sm:flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleOpenNewAssessment}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-sky-800 bg-sky-50 border border-sky-200 rounded-xl hover:bg-sky-100 transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>Tambah Asesmen</span>
          </button>

          <button
            type="button"
            onClick={() => setImportModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-teal-800 bg-teal-50 border border-teal-200 rounded-xl hover:bg-teal-100 transition-colors whitespace-nowrap shrink-0"
          >
            <Upload className="w-4 h-4 text-teal-700" />
            <span>Impor Excel</span>
          </button>

          <button
            type="button"
            onClick={() => handleExportExcel('full')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-xl hover:bg-emerald-100 transition-colors whitespace-nowrap shrink-0"
          >
            <FileSpreadsheet className="w-4 h-4 text-emerald-700" />
            <span>Ekspor Excel (.xlsx)</span>
          </button>

          <button
            type="button"
            onClick={() => setPrintPreviewOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-xl hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
          >
            <Printer className="w-4 h-4 text-slate-500" />
            <span>Pratinjau &amp; Cetak</span>
          </button>

          <button
            type="button"
            onClick={handleExportPDF}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded-xl hover:bg-rose-100 transition-colors whitespace-nowrap shrink-0"
          >
            <FileDown className="w-4 h-4" />
            <span>Unduh PDF</span>
          </button>

          <button
            type="button"
            onClick={handleExportCSV}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-xl hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
            title="Ekspor format CSV"
          >
            <Download className="w-4 h-4 text-slate-500" />
            <span>CSV</span>
          </button>

          <button
            type="button"
            onClick={() => void handleSave(false)}
            disabled={saving || !hasUnsavedChanges}
            className={`inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold rounded-xl transition-all whitespace-nowrap shrink-0 ${
              hasUnsavedChanges
                ? 'bg-gradient-to-r from-teal-600 to-sky-600 text-white hover:from-teal-700 hover:to-sky-700 shadow-xs'
                : 'bg-emerald-50 text-emerald-700 border border-emerald-200 cursor-default'
            }`}
          >
            <Save className="w-4 h-4" />
            <span>
              {saving
                ? 'Menyimpan...'
                : hasUnsavedChanges
                  ? 'Simpan Nilai'
                  : 'Tersimpan Otomatis'}
            </span>
          </button>

          <button
            type="button"
            onClick={async () => {
              if (hasUnsavedChanges) {
                await handleSave(true);
              }
              await onToggleSubmit(
                selectedSubjectId,
                selectedClassId,
                !isSubmitted,
              );
            }}
            className={`inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold rounded-xl border transition-colors whitespace-nowrap shrink-0 ${
              isSubmitted
                ? 'bg-emerald-50 border-emerald-300 text-emerald-800 hover:bg-emerald-100'
                : 'bg-gradient-to-r from-indigo-600 to-violet-600 border-transparent text-white hover:from-indigo-700 hover:to-violet-700 shadow-xs'
            }`}
          >
            {isSubmitted ? (
              <>
                <Unlock className="w-4 h-4" />
                <span>Terkumpul (Buka Draf)</span>
              </>
            ) : (
              <>
                <Lock className="w-4 h-4" />
                <span>Setor ke Kurikulum</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Selector Bar */}
      <div className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden shadow-2xs no-print">
        <div
          aria-hidden="true"
          className="h-1 w-full bg-gradient-to-r from-sky-500 via-cyan-500 to-emerald-500"
        />
        <div className="p-3.5 sm:p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3.5 sm:gap-4">
        <div className="flex flex-col sm:flex-row sm:items-center gap-3 flex-1">
          <div className="sm:w-48">
            <label
              htmlFor="gradebook-class"
              className="block text-xs font-medium text-slate-500 mb-1"
            >
              Pilih Kelas
            </label>
            <select
              id="gradebook-class"
              value={selectedClassId}
              onChange={(e) => handleSelectClass(e.target.value)}
              className="w-full min-h-[44px] sm:min-h-0 px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600"
            >
              {(isGuruUser ? allowedClasses : db.classes).map((cls) => {
                const taughtHere =
                  !isGuruUser ||
                  canUserAccessClassSubject(currentUser, cls.id, selectedSubjectId);
                return (
                  <option key={cls.id} value={cls.id}>
                    Kelas {cls.nama} ({cls.fase})
                    {isGuruUser && !taughtHere ? ' · Ganti Mapel' : ''}
                  </option>
                );
              })}
            </select>
          </div>

          <div className="sm:flex-1 sm:max-w-md">
            <label
              htmlFor="gradebook-subject"
              className="block text-xs font-medium text-slate-500 mb-1"
            >
              Pilih Mata Pelajaran
            </label>
            <select
              id="gradebook-subject"
              value={selectedSubjectId}
              onChange={(e) => handleSelectSubject(e.target.value)}
              className="w-full min-h-[44px] sm:min-h-0 px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600"
            >
              {allowedSubjects.map((sub) => {
                const teacherInfo = currentClass
                  ? resolveTeacherForClassSubject(db, sub, currentClass.id)
                  : { nama: sub.guruPengampu, nip: sub.nipGuru };
                return (
                  <option key={sub.id} value={sub.id}>
                    {sub.nama} — {teacherInfo.nama}
                  </option>
                );
              })}
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-x-3 sm:gap-x-4 gap-y-1.5 text-xs text-slate-600 tabular-nums">
          <span>
            Guru: <strong className="text-slate-900">{effectiveTeacherName}</strong>
            {effectiveTeacherNip ? (
              <span className="font-mono text-[11px] text-slate-500 ml-1">
                ({formatNipLabel(effectiveTeacherNip)})
              </span>
            ) : null}
          </span>
          <span aria-hidden="true">·</span>
          <button
            type="button"
            onClick={handleOpenWeightsModal}
            className="min-h-[36px] sm:min-h-0 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 transition-colors cursor-pointer font-medium"
            title="Klik untuk mengedit KKTP mata pelajaran ini"
          >
            <span>
              KKTP: <strong className="font-mono text-amber-950">{currentSubject.kktp}</strong>
            </span>
            <Pencil className="w-3 h-3 text-amber-700 shrink-0" />
          </button>
          <span aria-hidden="true">·</span>
          <button
            type="button"
            onClick={handleOpenWeightsModal}
            className="min-h-[36px] sm:min-h-0 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-sky-50 hover:bg-sky-100 text-sky-900 border border-sky-200 transition-colors cursor-pointer font-medium"
            title="Klik untuk mengatur bobot Formatif, LM, PTS, dan SAS mata pelajaran ini"
          >
            <span>
              Bobot: F {currentSubject.bobotFormatif}% / LM{' '}
              {currentSubject.bobotSumatifLM}% / PTS{' '}
              {currentSubject.bobotSumatifTengah ?? 0}% / SAS{' '}
              {currentSubject.bobotSumatifAkhir}%
            </span>
            <SlidersHorizontal className="w-3.5 h-3.5 text-sky-700 shrink-0" />
          </button>
          <span aria-hidden="true">·</span>
          <span>
            Rata Kelas:{' '}
            <strong className="font-mono text-slate-900">
              {classStats.avg !== null ? classStats.avg.toFixed(1) : '—'}
            </strong>
          </span>
          <span aria-hidden="true">·</span>
          <span>
            Tuntas: <strong className="text-emerald-700">{classStats.tuntas}/{classStudents.length}</strong>
          </span>
          <label className="inline-flex items-center gap-1.5 sm:ml-2 cursor-pointer select-none min-h-[36px] sm:min-h-0">
            <input
              type="checkbox"
              checked={showDeskripsi}
              onChange={(e) => setShowDeskripsi(e.target.checked)}
              className="rounded border-slate-300 text-teal-700 focus:ring-teal-600"
            />
            <span>Deskripsi TP</span>
          </label>
        </div>
        </div>
      </div>

      {currentSupervisionReview && (
        <div
          role="status"
          className={`flex items-start gap-2.5 px-4 py-3 rounded-xl border text-xs sm:text-sm no-print ${
            currentSupervisionReview.status === 'disetujui'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-amber-50 border-amber-200 text-amber-900'
          }`}
        >
          {currentSupervisionReview.status === 'disetujui' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
          ) : (
            <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          )}
          <div className="min-w-0 space-y-0.5">
            <p className="font-semibold">
              {currentSupervisionReview.status === 'disetujui'
                ? 'Penilaian Disetujui'
                : 'Penilaian Perlu Revisi'}{' '}
              <span className="font-normal opacity-80">
                · {currentSupervisionReview.reviewerNama}
              </span>
            </p>
            {currentSupervisionReview.catatan && (
              <p className="leading-relaxed">
                {currentSupervisionReview.catatan}
              </p>
            )}
          </div>
        </div>
      )}

      {importFeedback && (
        <div
          role="status"
          className="flex items-center justify-between gap-3 px-4 py-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs sm:text-sm text-emerald-900 no-print"
        >
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
            <span>{importFeedback}</span>
          </div>
          <button
            type="button"
            onClick={() => setImportFeedback(null)}
            className="p-1 rounded-md text-emerald-700 hover:bg-emerald-100 shrink-0"
            aria-label="Tutup pemberitahuan impor"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Mobile Student-by-Student & Focus-1-Column Input (Screen < md) */}
      <div className="md:hidden space-y-3 print:hidden">
        {classStudents.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-500">
            Belum ada siswa di Kelas {currentClass.nama}. Tambahkan siswa melalui menu Master Data.
          </div>
        ) : orderedCols.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl p-6 text-center space-y-3">
            <p className="text-sm font-medium text-slate-800">
              Belum ada kolom asesmen untuk {currentSubject.nama}
            </p>
            <p className="text-xs text-slate-500">
              Buat kolom penilaian standar Kurikulum Merdeka atau tambah manual per tujuan pembelajaran.
            </p>
            <div className="flex flex-col gap-2 pt-1">
              <button
                type="button"
                disabled={applyingTemplate}
                onClick={async () => {
                  setApplyingTemplate(true);
                  try {
                    await onApplyDefaultAssessments({
                      classId: selectedClassId,
                      subjectId: selectedSubjectId,
                    });
                  } finally {
                    setApplyingTemplate(false);
                  }
                }}
                className="w-full min-h-[44px] px-4 py-2.5 text-xs font-semibold text-white bg-teal-700 rounded-lg active:bg-teal-800 disabled:opacity-60"
              >
                {applyingTemplate
                  ? 'Membuat Kolom...'
                  : 'Buat Penilaian Standar (TP, LM, PTS, SAS)'}
              </button>
              <button
                type="button"
                onClick={handleOpenNewAssessment}
                className="w-full min-h-[44px] px-4 py-2.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg active:bg-slate-50"
              >
                + Tambah Kolom Manual
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* Mobile Search & Input Mode Switcher */}
            <div className="bg-white border border-slate-200 rounded-xl p-3 space-y-2.5">
              <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => setMobileEntryMode('all')}
                  className={`min-h-[40px] px-2 text-xs font-medium rounded-md transition-colors ${
                    mobileEntryMode === 'all'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600'
                  }`}
                >
                  Semua Kolom ({orderedCols.length})
                </button>
                <button
                  type="button"
                  onClick={() => setMobileEntryMode('focus')}
                  className={`min-h-[40px] px-2 text-xs font-medium rounded-md transition-colors ${
                    mobileEntryMode === 'focus'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600'
                  }`}
                >
                  Fokus 1 Kolom
                </button>
              </div>

              {mobileEntryMode === 'focus' && activeMobileFocusCol && (
                <div className="flex items-center gap-1.5">
                  <select
                    value={activeMobileFocusCol.id}
                    onChange={(e) => setMobileFocusColId(e.target.value)}
                    aria-label="Pilih kolom asesmen"
                    className="flex-1 min-w-0 min-h-[44px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600"
                  >
                    {orderedCols.map((col) => (
                      <option key={col.id} value={col.id}>
                        {col.nama} ({JENIS_LABEL[col.jenis]})
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => handleOpenEditAssessment(activeMobileFocusCol)}
                    className="min-w-[44px] min-h-[44px] flex items-center justify-center border border-slate-300 rounded-lg text-slate-600 bg-white active:bg-slate-50 shrink-0"
                    title="Edit kolom"
                    aria-label="Edit komponen penilaian"
                  >
                    <Pencil className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(activeMobileFocusCol)}
                    className="min-w-[44px] min-h-[44px] flex items-center justify-center border border-slate-300 rounded-lg text-red-600 bg-white active:bg-red-50 shrink-0"
                    title="Hapus kolom"
                    aria-label="Hapus komponen penilaian"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              )}

              {mobileEntryMode === 'all' && (
                <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pt-0.5">
                  {orderedCols.map((col) => (
                    <div
                      key={col.id}
                      className="inline-flex items-center gap-1 pl-2.5 pr-1 py-1 bg-slate-50 border border-slate-200 rounded-lg shrink-0"
                    >
                      <span className="text-xs font-medium text-slate-800 whitespace-nowrap">
                        {col.nama}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleOpenEditAssessment(col)}
                        className="p-1.5 text-slate-500 hover:text-slate-800"
                        aria-label={`Edit ${col.nama}`}
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(col)}
                        className="p-1.5 text-slate-400 hover:text-red-600"
                        aria-label={`Hapus ${col.nama}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={mobileStudentSearch}
                  onChange={(e) => setMobileStudentSearch(e.target.value)}
                  placeholder={`Cari dari ${classStudents.length} siswa...`}
                  className="w-full min-h-[44px] pl-9 pr-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>
            </div>

            {/* Mobile Cards List */}
            {filteredMobileSummaries.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-xl p-6 text-center text-sm text-slate-500">
                Tidak ada siswa yang sesuai pencarian.
              </div>
            ) : mobileEntryMode === 'focus' && activeMobileFocusCol ? (
              <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200 overflow-hidden">
                {filteredMobileSummaries.map(({ absenNo, student, summary }, rowIdx) => {
                  const valStr =
                    draftScores[student.id]?.[activeMobileFocusCol.id] ?? '';
                  const numVal =
                    valStr !== '' && !Number.isNaN(Number(valStr))
                      ? Number(valStr)
                      : null;
                  const belowKktp =
                    numVal !== null && numVal < currentSubject.kktp;

                  return (
                    <div
                      key={student.id}
                      className="px-3.5 py-2.5 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium text-slate-900 truncate">
                          <span className="font-mono text-xs text-slate-400 mr-1.5 tabular-nums">
                            {absenNo}.
                          </span>
                          {student.nama}
                        </p>
                        <p className="text-[11px] text-slate-500 tabular-nums mt-0.5">
                          NIS {student.nis || '-'} · Akhir:{' '}
                          <strong
                            className={
                              summary.tuntasKKTP === false
                                ? 'text-amber-700'
                                : summary.tuntasKKTP
                                  ? 'text-teal-700'
                                  : 'text-slate-700'
                            }
                          >
                            {summary.nilaiAkhir !== null
                              ? summary.nilaiAkhir.toFixed(1)
                              : '—'}
                          </strong>
                        </p>
                      </div>

                      <input
                        type="text"
                        inputMode="decimal"
                        enterKeyHint="next"
                        data-mobile-focus-row={rowIdx}
                        value={valStr}
                        onFocus={(e) => e.target.select()}
                        onKeyDown={(e) => handleKeyDownMobileFocus(e, rowIdx)}
                        onChange={(e) =>
                          handleScoreChange(
                            student.id,
                            activeMobileFocusCol.id,
                            e.target.value,
                          )
                        }
                        placeholder="—"
                        aria-label={`Nilai ${activeMobileFocusCol.nama} untuk ${student.nama}`}
                        className={`w-24 min-h-[44px] px-3 py-2 text-center font-mono text-base font-medium rounded-lg border tabular-nums focus:outline-none focus:ring-2 focus:ring-teal-600 shrink-0 ${
                          belowKktp
                            ? 'border-amber-300 bg-amber-50/60 text-amber-800'
                            : 'border-slate-300 bg-white text-slate-900'
                        }`}
                      />
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="space-y-3">
                {filteredMobileSummaries.map(({ absenNo, student, summary }) => {
                  const stuDraft = draftScores[student.id] ?? {};
                  return (
                    <div
                      key={student.id}
                      className="bg-white border border-slate-200 rounded-xl p-3.5 space-y-3"
                    >
                      <div className="flex items-start justify-between gap-2 pb-2.5 border-b border-slate-100">
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-slate-900 leading-snug">
                            <span className="font-mono text-xs font-normal text-slate-400 mr-1.5 tabular-nums">
                              {absenNo}.
                            </span>
                            {student.nama}
                          </p>
                          <p className="text-xs text-slate-500 mt-0.5 font-mono tabular-nums">
                            NIS {student.nis || '-'} · {student.jenisKelamin}
                          </p>
                        </div>

                        <div className="text-right shrink-0">
                          <p className="font-mono text-base font-bold text-slate-900 tabular-nums">
                            {summary.nilaiAkhir !== null
                              ? summary.nilaiAkhir.toFixed(1)
                              : '—'}
                          </p>
                          <p
                            className={`text-[11px] font-medium ${
                              summary.tuntasKKTP === null
                                ? 'text-slate-400'
                                : summary.tuntasKKTP
                                  ? 'text-teal-700'
                                  : 'text-amber-700'
                            }`}
                          >
                            {summary.tuntasKKTP === null
                              ? 'Belum dinilai'
                              : summary.tuntasKKTP
                                ? 'Tuntas'
                                : 'Perlu Bimbingan'}
                          </p>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2.5">
                        {orderedCols.map((col) => {
                          const valStr = stuDraft[col.id] ?? '';
                          const numVal =
                            valStr !== '' && !Number.isNaN(Number(valStr))
                              ? Number(valStr)
                              : null;
                          const belowKktp =
                            numVal !== null && numVal < currentSubject.kktp;

                          return (
                            <div key={col.id}>
                              <label className="block text-[11px] font-medium text-slate-600 mb-1 truncate">
                                {col.nama}
                              </label>
                              <input
                                type="text"
                                inputMode="decimal"
                                value={valStr}
                                onFocus={(e) => e.target.select()}
                                onChange={(e) =>
                                  handleScoreChange(
                                    student.id,
                                    col.id,
                                    e.target.value,
                                  )
                                }
                                placeholder="—"
                                aria-label={`Nilai ${col.nama} untuk ${student.nama}`}
                                className={`w-full min-h-[44px] px-3 py-2 text-center font-mono text-base rounded-lg border tabular-nums focus:outline-none focus:ring-2 focus:ring-teal-600 ${
                                  belowKktp
                                    ? 'border-amber-300 bg-amber-50/60 text-amber-800'
                                    : 'border-slate-300 bg-white text-slate-900'
                                }`}
                              />
                            </div>
                          );
                        })}
                      </div>

                      {showDeskripsi && summary.deskripsiCapaian && (
                        <p className="text-[11px] text-slate-500 leading-relaxed pt-1 border-t border-slate-100">
                          {summary.deskripsiCapaian}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}
      </div>

      {/* Floating Mobile Auto-Save Bar while changes are queued */}
      {hasUnsavedChanges && (
        <div className="md:hidden fixed bottom-16 inset-x-3 z-20 no-print">
          <div className="bg-gradient-to-r from-slate-900 to-sky-950 text-white rounded-xl shadow-lg px-3.5 py-2.5 flex items-center justify-between gap-3">
            <span className="text-xs font-medium leading-snug">
              {saving
                ? 'Menyimpan otomatis ke cloud...'
                : 'Menyimpan perubahan otomatis...'}
            </span>
            <button
              type="button"
              onClick={() => void handleSave(false)}
              disabled={saving}
              className="min-h-[40px] px-4 py-1.5 text-xs font-semibold bg-sky-500 hover:bg-sky-400 text-white rounded-lg whitespace-nowrap shrink-0"
            >
              {saving ? 'Menyimpan...' : 'Simpan Sekarang'}
            </button>
          </div>
        </div>
      )}

      {/* Spreadsheet Gradebook (Desktop Interactive Screen) */}
      <div className="hidden md:block bg-white border border-slate-200/90 rounded-2xl overflow-hidden shadow-2xs print:hidden">
        {classStudents.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            Belum ada siswa di Kelas {currentClass.nama}. Tambahkan siswa melalui menu Master Data.
          </div>
        ) : (
          <div className="overflow-x-auto gradebook-scroll">
            <table className="w-full text-left border-collapse">
              <thead>
                {/* Group Header Row */}
                <tr className="bg-slate-100/80 border-b border-slate-200 text-xs font-semibold text-slate-700">
                  <th
                    colSpan={3}
                    className="py-2.5 px-4 border-r border-slate-200 sticky left-0 z-20 bg-slate-100"
                  >
                    Data Siswa · Kelas {currentClass.nama}
                  </th>
                  {formatifCols.length > 0 && (
                    <th
                      colSpan={formatifCols.length}
                      className="py-2.5 px-3 text-center border-r border-emerald-200 text-emerald-900 bg-emerald-50"
                    >
                      Asesmen Formatif ({currentSubject.bobotFormatif}%)
                    </th>
                  )}
                  {sumatifLmCols.length > 0 && (
                    <th
                      colSpan={sumatifLmCols.length}
                      className="py-2.5 px-3 text-center border-r border-sky-200 text-sky-900 bg-sky-50"
                    >
                      Sumatif Lingkup Materi ({currentSubject.bobotSumatifLM}%)
                    </th>
                  )}
                  {sumatifTengahCols.length > 0 && (
                    <th
                      colSpan={sumatifTengahCols.length}
                      className="py-2.5 px-3 text-center border-r border-amber-200 text-amber-900 bg-amber-50"
                    >
                      Tengah Semester / PTS ({currentSubject.bobotSumatifTengah ?? 0}%)
                    </th>
                  )}
                  {sumatifAkhirCols.length > 0 && (
                    <th
                      colSpan={sumatifAkhirCols.length}
                      className="py-2.5 px-3 text-center border-r border-indigo-200 text-indigo-900 bg-indigo-50"
                    >
                      Sumatif Akhir ({currentSubject.bobotSumatifAkhir}%)
                    </th>
                  )}
                  {orderedCols.length === 0 && (
                    <th className="py-2.5 px-4 text-center border-r border-slate-200 text-slate-500">
                      Belum ada kolom asesmen
                    </th>
                  )}
                  <th
                    colSpan={classStats.hasKatrol ? 6 : 5}
                    className="py-2.5 px-4 text-center bg-teal-50/80 text-teal-900"
                  >
                    Rekap & Capaian Kurikulum Merdeka
                  </th>
                  {showDeskripsi && (
                    <th className="py-2.5 px-4 bg-teal-50/80 text-teal-900 border-l border-teal-200 min-w-[260px]">
                      Deskripsi Capaian Kompetensi
                    </th>
                  )}
                </tr>

                {/* Individual Column Header Row */}
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-600">
                  <th className="py-2.5 px-3 w-10 text-center sticky left-0 z-20 bg-slate-50 border-r border-slate-200">
                    No
                  </th>
                  <th className="py-2.5 px-3 w-24 sticky left-10 z-20 bg-slate-50 border-r border-slate-200">
                    NIS
                  </th>
                  <th className="py-2.5 px-3 min-w-[200px] sticky left-[136px] z-20 bg-slate-50 border-r border-slate-200">
                    Nama Siswa
                  </th>

                  {orderedCols.map((col) => (
                    <th
                      key={col.id}
                      className="py-2 px-2.5 min-w-[118px] border-r border-slate-200 align-top"
                    >
                      <div className="flex items-start justify-between gap-1">
                        <span className="font-semibold text-slate-800 leading-tight">
                          {col.nama}
                        </span>
                        <div className="flex items-center gap-0.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleOpenEditAssessment(col)}
                            className="p-0.5 text-slate-400 hover:text-slate-700 rounded"
                            title="Edit komponen penilaian"
                          >
                            <Pencil className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(col)}
                            className="p-0.5 text-slate-400 hover:text-red-600 rounded"
                            title="Hapus komponen penilaian"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                      <p className="text-[11px] font-normal text-slate-400 mt-0.5 truncate max-w-[115px]">
                        {JENIS_LABEL[col.jenis]}
                      </p>
                    </th>
                  ))}

                  {orderedCols.length === 0 && (
                    <th className="py-2.5 px-4 text-center border-r border-slate-200 min-w-[230px]">
                      <div className="flex flex-col items-center gap-1.5">
                        <button
                          type="button"
                          disabled={applyingTemplate}
                          onClick={async () => {
                            setApplyingTemplate(true);
                            try {
                              await onApplyDefaultAssessments({
                                classId: selectedClassId,
                                subjectId: selectedSubjectId,
                              });
                            } finally {
                              setApplyingTemplate(false);
                            }
                          }}
                          className="px-3 py-1.5 text-xs font-medium text-white bg-teal-700 rounded-md hover:bg-teal-800 disabled:opacity-60 whitespace-nowrap"
                        >
                          {applyingTemplate
                            ? 'Membuat Kolom...'
                            : 'Buat Penilaian Standar (TP, LM, PTS, SAS)'}
                        </button>
                        <button
                          type="button"
                          onClick={handleOpenNewAssessment}
                          className="text-[11px] font-medium text-slate-600 hover:text-teal-700 hover:underline"
                        >
                          + Tambah Kolom Manual
                        </button>
                      </div>
                    </th>
                  )}

                  <th className="py-2.5 px-3 text-right whitespace-nowrap">
                    Rata F
                  </th>
                  <th className="py-2.5 px-3 text-right whitespace-nowrap">
                    Rata S
                  </th>
                  <th className="py-2.5 px-3 text-right whitespace-nowrap">
                    Murni
                  </th>
                  {classStats.hasKatrol && (
                    <th className="py-2.5 px-3 text-right whitespace-nowrap text-teal-700">
                      Katrol
                    </th>
                  )}
                  <th className="py-2.5 px-3 text-right whitespace-nowrap font-semibold text-slate-900">
                    Nilai Akhir
                  </th>
                  <th className="py-2.5 px-3 whitespace-nowrap">Status KKTP</th>
                  {showDeskripsi && (
                    <th className="py-2.5 px-4 border-l border-slate-200">
                      Otomatis dari TP Tertinggi & Terendah
                    </th>
                  )}
                </tr>
              </thead>

              <tbody className="divide-y divide-slate-200 text-sm">
                {liveSummaries.map(({ absenNo, student, summary }, rowIdx) => {
                  const stuDraft = draftScores[student.id] ?? {};
                  const sumatifParts = [
                    summary.avgSumatifLM,
                    (currentSubject.bobotSumatifTengah ?? 0) > 0
                      ? summary.avgSumatifTengah
                      : null,
                    summary.avgSumatifAkhir,
                  ].filter((v): v is number => v !== null);
                  const avgSumatifCombined =
                    sumatifParts.length > 0
                      ? Math.round(
                          (sumatifParts.reduce((a, b) => a + b, 0) /
                            sumatifParts.length) *
                            10,
                        ) / 10
                      : null;

                  return (
                    <tr
                      key={student.id}
                      className="hover:bg-slate-50/70 transition-colors"
                    >
                      <td className="py-2 px-3 text-center font-mono text-xs text-slate-500 sticky left-0 z-10 bg-white border-r border-slate-200 tabular-nums">
                        {absenNo}
                      </td>
                      <td className="py-2 px-3 font-mono text-xs text-slate-500 sticky left-10 z-10 bg-white border-r border-slate-200 tabular-nums">
                        {student.nis || '-'}
                      </td>
                      <td className="py-2 px-3 font-medium text-slate-900 sticky left-[136px] z-10 bg-white border-r border-slate-200 whitespace-nowrap">
                        {student.nama}
                      </td>

                      {orderedCols.map((col) => {
                        const valStr = stuDraft[col.id] ?? '';
                        const numVal =
                          valStr !== '' && !Number.isNaN(Number(valStr))
                            ? Number(valStr)
                            : null;
                        const belowKktp =
                          numVal !== null && numVal < currentSubject.kktp;

                        return (
                          <td
                            key={col.id}
                            className="p-1.5 border-r border-slate-200"
                          >
                            <input
                              type="text"
                              inputMode="decimal"
                              data-cell={`${rowIdx}__${col.id}`}
                              value={valStr}
                              onChange={(e) =>
                                handleScoreChange(
                                  student.id,
                                  col.id,
                                  e.target.value,
                                )
                              }
                              onKeyDown={(e) =>
                                handleKeyDownCell(e, rowIdx, col.id)
                              }
                              placeholder="—"
                              aria-label={`Nilai ${col.nama} untuk ${student.nama}`}
                              className={`w-full px-2 py-1.5 text-right font-mono text-sm rounded border transition-colors tabular-nums focus:outline-none focus:ring-2 focus:ring-teal-600 ${
                                belowKktp
                                  ? 'border-amber-300 bg-amber-50/50 text-amber-800'
                                  : 'border-slate-200 bg-white text-slate-900 hover:border-slate-300'
                              }`}
                            />
                          </td>
                        );
                      })}

                      {orderedCols.length === 0 && (
                        <td className="py-2 px-4 text-center text-xs text-slate-400 border-r border-slate-200">
                          —
                        </td>
                      )}

                      <td className="py-2 px-3 text-right font-mono text-xs text-slate-600 tabular-nums">
                        {summary.avgFormatif !== null
                          ? summary.avgFormatif.toFixed(1)
                          : '—'}
                      </td>
                      <td className="py-2 px-3 text-right font-mono text-xs text-slate-600 tabular-nums">
                        {avgSumatifCombined !== null
                          ? avgSumatifCombined.toFixed(1)
                          : '—'}
                      </td>
                      <td className="py-2 px-3 text-right font-mono text-xs text-slate-700 tabular-nums">
                        {summary.nilaiMurni !== null
                          ? summary.nilaiMurni.toFixed(1)
                          : '—'}
                      </td>
                      {classStats.hasKatrol && (
                        <td className="py-2 px-3 text-right font-mono text-xs font-medium text-teal-700 tabular-nums">
                          {summary.katrolScore !== null
                            ? summary.katrolScore.toFixed(1)
                            : '—'}
                        </td>
                      )}
                      <td className="py-2 px-3 text-right font-mono text-sm font-semibold text-slate-900 tabular-nums">
                        {summary.nilaiAkhir !== null
                          ? summary.nilaiAkhir.toFixed(1)
                          : '—'}
                      </td>
                      <td className="py-2 px-3 whitespace-nowrap text-xs font-medium">
                        {summary.tuntasKKTP === null ? (
                          <span className="text-slate-400">Belum dinilai</span>
                        ) : summary.tuntasKKTP ? (
                          <span className="inline-flex items-center gap-1 text-teal-700">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Tuntas</span>
                          </span>
                        ) : (
                          <span className="text-amber-700">
                            Perlu Bimbingan
                          </span>
                        )}
                      </td>

                      {showDeskripsi && (
                        <td className="py-2 px-4 text-xs text-slate-600 border-l border-slate-200 leading-relaxed min-w-[260px]">
                          {summary.deskripsiCapaian || '—'}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Print-only Clean Sheet (reused in PrintPreviewModal) */}
      <div className="hidden print:block">{gradebookPrintContent}</div>

      {/* Add / Edit Assessment Modal */}
      <Modal
        open={assessmentModalOpen}
        onClose={() => setAssessmentModalOpen(false)}
        title={
          editingAssessment
            ? 'Edit Komponen Penilaian'
            : 'Tambah Komponen Penilaian Kurikulum Merdeka'
        }
        subtitle={`Kelas ${currentClass.nama} · ${currentSubject.nama}`}
      >
        <form onSubmit={handleSubmitAssessmentModal} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Jenis Asesmen
            </label>
            <select
              value={formJenis}
              onChange={(e) => setFormJenis(e.target.value as AssessmentType)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
            >
              <option value="formatif">
                Asesmen Formatif (Tujuan Pembelajaran / Tugas / Kuis)
              </option>
              <option value="sumatif_lm">
                Sumatif Lingkup Materi (LM / Ulangan Bab)
              </option>
              <option value="sumatif_tengah">
                Penilaian Tengah Semester (PTS / STS)
              </option>
              <option value="sumatif_akhir">
                Sumatif Akhir Semester (SAS / ASAS)
              </option>
            </select>
          </div>

          {(() => {
            const quickTpList = getMergedTpBankOptions({
              localItems: loadBankTpFromStorage(),
              teachingModules: db.teachingModules ?? [],
              subjectNameById: { [currentSubject.id]: currentSubject.nama },
              subjectId: currentSubject.id,
              tingkat: normalizeTingkatDigit(currentClass.tingkat),
            });
            if (quickTpList.length === 0) return null;
            return (
              <div className="bg-teal-50/70 border border-teal-200 rounded-lg p-2.5">
                <label className="block text-[11px] font-semibold text-teal-900 mb-1">
                  Ambil Cepat dari Bank TP ({quickTpList.length} TP tersedia)
                </label>
                <select
                  defaultValue=""
                  onChange={(e) => {
                    const picked = quickTpList.find((x) => x.id === e.target.value);
                    if (!picked) return;
                    const labelPrefix = picked.kodeTp ? `${picked.kodeTp}: ` : '';
                    setFormNama(`${labelPrefix}${picked.materi}`.slice(0, 60));
                    setFormDeskripsiTp(picked.tp.slice(0, 140));
                  }}
                  className="w-full px-2.5 py-1.5 text-xs bg-white border border-teal-300 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-600"
                >
                  <option value="">— Pilih TP untuk mengisi Nama &amp; Deskripsi otomatis —</option>
                  {quickTpList.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.kodeTp ? `[${item.kodeTp}] ` : ''}
                      {item.materi} ({item.semester})
                    </option>
                  ))}
                </select>
              </div>
            );
          })()}

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Nama Kolom Asesmen
            </label>
            <input
              type="text"
              required
              value={formNama}
              onChange={(e) => setFormNama(e.target.value)}
              placeholder="Contoh: TP 3: Persamaan Linear"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Deskripsi Capaian Tujuan Pembelajaran (untuk narasi rapor)
            </label>
            <input
              type="text"
              value={formDeskripsiTp}
              onChange={(e) => setFormDeskripsiTp(e.target.value)}
              placeholder="Contoh: menyelesaikan persamaan linear satu variabel"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Tanggal Penilaian
            </label>
            <input
              type="date"
              value={formTanggal}
              onChange={(e) => setFormTanggal(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
            />
          </div>

          {!editingAssessment && db.classes.length > 1 && (
            <label className="flex items-start gap-2.5 p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-700 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={formApplyAllClasses}
                onChange={(e) => setFormApplyAllClasses(e.target.checked)}
                className="mt-0.5 rounded border-slate-300 text-teal-700 focus:ring-teal-600"
              />
              <span>
                Terapkan komponen penilaian ini ke seluruh kelas ({db.classes.length} kelas) pada mata pelajaran <strong>{currentSubject.nama}</strong>.
              </span>
            </label>
          )}

          <div className="pt-2 flex flex-col-reverse sm:flex-row sm:items-center justify-end gap-2.5 sm:gap-3">
            <button
              type="button"
              onClick={() => setAssessmentModalOpen(false)}
              className="w-full sm:w-auto min-h-[44px] sm:min-h-0 px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
            >
              Batal
            </button>
            <button
              type="submit"
              className="w-full sm:w-auto min-h-[44px] sm:min-h-0 px-4 py-2 text-sm font-medium text-white bg-teal-700 rounded-lg hover:bg-teal-800"
            >
              {editingAssessment ? 'Simpan Perubahan' : 'Tambahkan Kolom'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Import Nilai Excel Modal */}
      <GradeImportModal
        open={importModalOpen}
        onClose={() => setImportModalOpen(false)}
        config={db.config}
        classroom={currentClass}
        subject={currentSubject}
        teacherName={effectiveTeacherName}
        students={liveSummaries.map(({ absenNo, student, summary }) => ({
          absenNo,
          student,
          summary,
          draftRow: draftScores[student.id] ?? {},
          catatanGuru: draftNotes[student.id] ?? '',
        }))}
        orderedCols={orderedCols}
        hasKatrol={classStats.hasKatrol}
        onCreateDefaultAssessments={() =>
          onApplyDefaultAssessments({
            classId: selectedClassId,
            subjectId: selectedSubjectId,
          })
        }
        onApplyImport={handleApplyExcelImport}
      />

      {/* Subject KKTP & Weights Modal */}
      <Modal
        open={weightsModalOpen}
        onClose={() => setWeightsModalOpen(false)}
        title="Atur KKTP & Bobot Penilaian"
        subtitle={`${currentSubject.nama} · KKTP saat ini ${currentSubject.kktp}`}
      >
        <form onSubmit={handleSubmitWeightsModal} className="space-y-4">
          <p className="text-xs text-slate-600 leading-relaxed">
            Atur nilai batas ketuntasan (KKTP) dan persentase bobot penilaian untuk mata pelajaran{' '}
            <strong className="text-slate-900">{currentSubject.nama}</strong>.
            Pengaturan ini berlaku untuk seluruh kelas pada mapel ini.
          </p>

          <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-2">
            <label
              htmlFor="gradebook-kktp-input"
              className="block text-xs font-semibold text-slate-700"
            >
              KKTP (Kriteria Ketercapaian Tujuan Pembelajaran)
            </label>
            <div className="flex items-center gap-3">
              <input
                id="gradebook-kktp-input"
                type="number"
                inputMode="numeric"
                min={0}
                max={100}
                required
                value={wKktp}
                onChange={(e) => setWKktp(Number(e.target.value))}
                className="w-28 min-h-[44px] sm:min-h-0 px-3 py-2 text-sm font-mono font-semibold bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
              <span className="text-[11px] text-slate-500 leading-snug">
                Rentang 0–100. Siswa dengan nilai di bawah KKTP ditandai Perlu Bimbingan.
              </span>
            </div>
          </div>

          <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-700">
                Bobot Komponen (%)
              </span>
              <div className="flex items-center gap-2 text-xs">
                <span
                  className={`font-mono font-semibold tabular-nums ${
                    wFormatif + wLm + wPts + wSas === 100
                      ? 'text-teal-700'
                      : wFormatif + wLm + wPts + wSas <= 0
                        ? 'text-red-600'
                        : 'text-amber-700'
                  }`}
                >
                  Total: {wFormatif + wLm + wPts + wSas}%
                </span>
                {(wFormatif + wLm + wPts + wSas !== 100 || wPts === 0) && (
                  <button
                    type="button"
                    onClick={() => {
                      setWFormatif(30);
                      setWLm(30);
                      setWPts(20);
                      setWSas(20);
                    }}
                    className="text-[11px] font-medium text-teal-700 hover:underline"
                  >
                    Set 30/30/20/20
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Formatif (%)
                </label>
                <input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={100}
                  value={wFormatif}
                  onChange={(e) => setWFormatif(Number(e.target.value))}
                  className="w-full min-h-[44px] sm:min-h-0 px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Sumatif LM (%)
                </label>
                <input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={100}
                  value={wLm}
                  onChange={(e) => setWLm(Number(e.target.value))}
                  className="w-full min-h-[44px] sm:min-h-0 px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  PTS / STS (%)
                </label>
                <input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={100}
                  value={wPts}
                  onChange={(e) => setWPts(Number(e.target.value))}
                  className="w-full min-h-[44px] sm:min-h-0 px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  SAS (%)
                </label>
                <input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={100}
                  value={wSas}
                  onChange={(e) => setWSas(Number(e.target.value))}
                  className="w-full min-h-[44px] sm:min-h-0 px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>
            </div>

            {wFormatif + wLm + wPts + wSas <= 0 ? (
              <p className="text-[11px] text-red-600 leading-snug">
                Total bobot harus lebih dari 0%.
              </p>
            ) : (
              wFormatif + wLm + wPts + wSas !== 100 && (
                <p className="text-[11px] text-amber-700 leading-snug">
                  Disarankan total bobot 100%. Jika berbeda, nilai akhir otomatis dinormalisasi secara proporsional.
                </p>
              )
            )}
          </div>

          <div className="pt-1 flex flex-col-reverse sm:flex-row sm:items-center justify-end gap-2.5 sm:gap-3">
            <button
              type="button"
              onClick={() => setWeightsModalOpen(false)}
              className="w-full sm:w-auto min-h-[44px] sm:min-h-0 px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={savingWeights || wFormatif + wLm + wPts + wSas <= 0}
              className="w-full sm:w-auto min-h-[44px] sm:min-h-0 px-4 py-2 text-sm font-medium text-white bg-teal-700 rounded-lg hover:bg-teal-800 disabled:opacity-50"
            >
              {savingWeights ? 'Menyimpan...' : 'Simpan KKTP & Bobot'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Hapus Komponen Penilaian"
        message={`Komponen "${deleteTarget?.nama ?? ''}" dan seluruh skor siswa di kolom ini akan dihapus permanen. Lanjutkan?`}
        confirmLabel="Hapus Kolom"
        danger
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (deleteTarget) {
            await onDeleteAssessment(deleteTarget.id);
            setDeleteTarget(null);
          }
        }}
      />

      {/* Print Preview Modal */}
      <PrintPreviewModal
        open={printPreviewOpen}
        onClose={() => setPrintPreviewOpen(false)}
        title={`Pratinjau Cetak — Daftar Nilai ${currentSubject.nama}`}
        subtitle={`Kelas ${currentClass.nama} · ${classStudents.length} siswa · ${orderedCols.length} kolom asesmen`}
        paperOrientation="landscape"
        onPrintNow={handlePrintGradebook}
        onDownloadPdf={handleExportPDF}
      >
        {gradebookPrintContent}
      </PrintPreviewModal>
    </div>
  );
}
